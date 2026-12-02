<?php
/**
 * Live "Render on my figure" for the status page (/status/), while the site is on Hostinger hosting
 * (temporary, docs/DEPLOY.md). Takes a picture of the visitor's 3D figure (a render built from slider values, never a
 * photo of a person: AGENTS.md rule 1) and the id of one of the page's garments, and returns a photo-real estimate:
 *   1. fal.ai Z-Image-Turbo image to image: the 3D figure made photo-real, same pose and body (D22).
 *   2. fal.ai FASHN try-on: the garment from the shop's product photo, print 1:1, onto that figure.
 * Nothing is stored or logged: the figure picture lives in memory for the two calls only.
 *
 * The key is NOT in this file or the repository. Put it on the server, outside public_html:
 *   <domain folder>/curtain-private/fal.key     (one line: the fal.ai key)
 * Without that file the endpoint answers {"ready": false} and the page keeps the button hidden.
 * Caps (cost): RENDER_DAY_CAP renders per day for the whole site, RENDER_HOUR_CAP per visitor per hour.
 */
declare(strict_types=1);

const RENDER_DAY_CAP = 120;
const RENDER_HOUR_CAP = 6;
const GARMENTS = [
    'palm-babydoll' => 'one-pieces',
    'coral-maxi' => 'one-pieces',
    'paisley-tiered' => 'one-pieces',
    'mirror-maxi' => 'one-pieces',
    'wildflower-skirt' => 'bottoms',
    'rose-palazzo' => 'bottoms',
];
// Tested on a full figure (2 Dec 2026): above 0.4 the model slims the waist and arms; the prompt also says not to.
const STRENGTH = 0.4;
const PROMPT = 'Photorealistic full-length studio photograph of a real woman, exactly the body drawn here: same width of waist, hips, thighs and arms, same weight, '
    . 'standing in exactly this pose with arms slightly away from her body, wearing a plain stone-grey fitted tank top and plain stone-grey briefs, barefoot, '
    . 'plain cream backdrop with a soft floor, soft even studio light, natural skin texture, the same skin tone, hair colour and hairstyle as drawn. '
    . 'Do not slim the body. No logos, no text.';

header('Content-Type: application/json');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

$private = dirname(__DIR__, 2) . '/curtain-private';
$keyFile = $private . '/fal.key';
// The first line that is not empty, not a comment (#) and not the template's placeholder (infra/hostinger/fal.key.example).
$key = '';
foreach (is_readable($keyFile) ? (file($keyFile, FILE_IGNORE_NEW_LINES) ?: []) : [] as $line) {
    $line = trim(str_replace("\u{FEFF}", '', $line));
    if ($line === '' || str_starts_with($line, '#') || str_contains($line, 'PLAK-HIER')) continue;
    $key = $line;
    break;
}

function reply(int $code, array $body): never
{
    http_response_code($code);
    echo json_encode($body);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // Why it is not ready, in words only: no path, no part of the key.
    $why = !is_dir($private) ? 'folder curtain-private not found next to public_html'
        : (!file_exists($keyFile) ? 'file curtain-private/fal.key not found'
        : (!is_readable($keyFile) ? 'fal.key cannot be read (permissions)'
        : ($key === '' ? 'fal.key has no key line (still the placeholder?)'
        : (!function_exists('curl_init') ? 'PHP curl is off' : null))));
    reply(200, $why === null ? ['ready' => true] : ['ready' => false, 'reason' => $why]);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(405, ['error' => 'method']);
if ($key === '') reply(503, ['error' => 'not configured']);
if (($_SERVER['CONTENT_LENGTH'] ?? 0) > 2_500_000) reply(413, ['error' => 'too large']);
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$o = $origin === '' ? null : parse_url($origin);
if (is_array($o) && (($o['host'] ?? '') . (isset($o['port']) ? ':' . $o['port'] : '')) !== ($_SERVER['HTTP_HOST'] ?? '')) reply(403, ['error' => 'origin']);

$in = json_decode((string) file_get_contents('php://input'), true);
$garment = is_array($in) ? ($in['garment'] ?? '') : '';
$image = is_array($in) ? ($in['image'] ?? '') : '';
if (!is_string($garment) || !isset(GARMENTS[$garment])) reply(400, ['error' => 'garment']);
if (!is_string($image) || !preg_match('#^data:image/jpeg;base64,[A-Za-z0-9+/=]+$#', $image) || strlen($image) > 2_000_000) reply(400, ['error' => 'image']);
$raw = base64_decode(substr($image, strlen('data:image/jpeg;base64,')), true);
$size = $raw === false ? false : @getimagesizefromstring($raw);
if (!$size || $size[2] !== IMAGETYPE_JPEG || $size[0] > 1600 || $size[1] > 2400) reply(400, ['error' => 'image']);
unset($raw);

// Caps: a small JSON counter next to the key, under a lock. Visitors are kept as a salted hash of the address, per hour only.
$capFile = $private . '/render-caps.json';
$fh = fopen($capFile, 'c+');
if (!$fh) reply(503, ['error' => 'busy']);
flock($fh, LOCK_EX);
$caps = json_decode((string) stream_get_contents($fh), true) ?: [];
$day = gmdate('Y-m-d');
$hour = gmdate('Y-m-d\TH');
if (($caps['day'] ?? '') !== $day) $caps = ['day' => $day, 'n' => 0, 'hour' => $hour, 'who' => []];
if (($caps['hour'] ?? '') !== $hour) {
    $caps['hour'] = $hour;
    $caps['who'] = [];
}
$who = substr(hash('sha256', $day . ($_SERVER['REMOTE_ADDR'] ?? '') . $key), 0, 16);
if ($caps['n'] >= RENDER_DAY_CAP || ($caps['who'][$who] ?? 0) >= RENDER_HOUR_CAP) {
    flock($fh, LOCK_UN);
    reply(429, ['error' => 'busy']);
}
$caps['n']++;
$caps['who'][$who] = ($caps['who'][$who] ?? 0) + 1;
ftruncate($fh, 0);
rewind($fh);
fwrite($fh, json_encode($caps));
flock($fh, LOCK_UN);
fclose($fh);

@set_time_limit(150);

function fal(string $key, string $model, array $body): ?string
{
    $ch = curl_init('https://fal.run/' . $model);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($body),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Key ' . $key, 'X-Fal-Store-IO: 0'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 70,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $res = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if (!is_string($res) || $code !== 200) return null;
    $url = json_decode($res, true)['images'][0]['url'] ?? null;
    if (!is_string($url)) return null;
    if (str_starts_with($url, 'data:image/')) return $url;
    if (!str_starts_with($url, 'https://')) return null;
    $img = @file_get_contents($url);
    return $img === false ? null : 'data:image/png;base64,' . base64_encode($img);
}

$real = fal($key, 'fal-ai/z-image/turbo/image-to-image', [
    'prompt' => PROMPT,
    'image_url' => $image,
    'strength' => STRENGTH,
    'num_inference_steps' => 8,
    'image_size' => ['width' => 768, 'height' => 1152],
    'enable_safety_checker' => true,
    'sync_mode' => true,
    'seed' => 7,
]);
if ($real === null) reply(502, ['error' => 'render']);

$garmentFile = dirname(__DIR__) . '/img/tryon/' . $garment . '-garment.jpg';
if (!is_readable($garmentFile)) reply(500, ['error' => 'garment file']);
$out = fal($key, 'fal-ai/fashn/tryon/v1.6', [
    'model_image' => $real,
    'garment_image' => 'data:image/jpeg;base64,' . base64_encode((string) file_get_contents($garmentFile)),
    'category' => GARMENTS[$garment],
    'mode' => 'quality',
    'garment_photo_type' => 'model',
    'num_samples' => 1,
    'seed' => 42,
    'output_format' => 'jpeg',
    'sync_mode' => true,
]);
if ($out === null) reply(502, ['error' => 'render']);
reply(200, ['image' => $out]);
