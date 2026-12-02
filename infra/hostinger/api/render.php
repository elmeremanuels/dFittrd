<?php
/**
 * Live "Render on my figure" for the status page (/status/), while the site is on Hostinger hosting (temporary,
 * docs/DEPLOY.md). A whitelisted proxy to fal.ai: the browser runs the steps and checks the result; this file only
 * holds the key, fixes the models and prompts, and counts calls. Pipeline v2 (docs/reports/claude/photo-real-finish-test.md):
 *   op "portrait" Nano Banana edit: the snapshot, a real photo of the shopper in the base layer, from the 3D figure (and the
 *                face crop, opt-in); the page keeps it on the device and puts each garment on it with "tryon".
 *   op "tryon"   FASHN try-on: the shop's garment (print 1:1) onto the visitor's 3D figure (a render from slider values).
 *   op "skin"    Nano Banana edit: real skin on arms, neck and legs, the same colour as the face; nothing else changes.
 *   op "segment" BiRefNet: the person's outline, so the browser can check the body was not slimmed.
 * Never a photo of a body (AGENTS.md rule 1): "image" is the 3D figure or a result of these steps; "face" is checked to
 * be a small head crop. Requests go to fal with storage of inputs and outputs off (X-Fal-Store-IO: 0).
 *
 * The key is NOT in this file or the repository. Put it on the server, outside public_html:
 *   <domain folder>/curtain-private/fal.key   (see infra/hostinger/fal.key.example)
 * Without it the endpoint answers {"ready": false, "reason": …} and the page keeps the button hidden.
 * Caps (cost), per call: CALL_DAY_CAP for the whole site per day, CALL_HOUR_CAP per visitor per hour.
 * A snapshot costs about 0.10 USD (two photos, three outlines), a garment on it about 0.08 USD; both are kept on the
 * visitor's device, so neither is made twice.
 */
declare(strict_types=1);

// A snapshot is 6 to 8 calls (two photos at once, their outlines), a garment 2 to 4. The day cap bounds the cost at
// roughly 15 USD a day; the hour cap is one visitor's snapshot and a rail of garments, with retries.
const CALL_DAY_CAP = 300;
const CALL_HOUR_CAP = 45;
const GARMENTS = [
    'palm-babydoll' => 'one-pieces',
    'coral-maxi' => 'one-pieces',
    'paisley-tiered' => 'one-pieces',
    'mirror-maxi' => 'one-pieces',
    'wildflower-skirt' => 'bottoms',
    'rose-palazzo' => 'bottoms',
];
// The snapshot (op "portrait"): a real photo of the shopper in the base layer, from the 3D figure; garments go on it later.
// A covered base garment: with a real face, a fitted top and shorts were refused by the model's content check (3 Dec 2026);
// a plain knee-length t-shirt dress passes and still shows the figure. The shop's garment replaces it in "tryon".
const BASE = 'She wears a plain stone-grey knee-length t-shirt dress with short sleeves. ';
// Wording of 3 Dec 2026: "use image 1 only for her face and hair" and the head's size, after the first snapshots came
// out with the shopper's own collar and a head 15 to 25 % too large (measured: spikes/realism-v2/headratio.py).
const PORTRAIT_FACE = 'A real full-length studio photograph of the woman in image 1: exactly her face and identity, her face shape and full cheeks, her smile, '
    . 'her hair as in image 1 (%s); do not beautify or slim her face. Use image 1 only for her face and hair: ignore any clothing, hands or background in it. '
    . 'Her head is upright, facing the camera, and small against her body like the head of the figure in image 2: her whole head is about one eighth of her height. '
    . BASE . 'She stands exactly like the figure in image 2: same pose with arms slightly away from the body, same body shape and width, same proportions, '
    . 'barefoot, plain cream studio backdrop with a soft floor, full body in frame from head to both feet. Real skin on her arms and legs with natural texture, '
    . 'soft even light, one coherent photograph taken with one camera.';
const PORTRAIT_TEXT = 'A real full-length studio photograph of a woman with %s. ' . BASE . 'She stands exactly like the figure in image 1: same pose with arms '
    . 'slightly away from the body, same body shape and width, same proportions, barefoot, plain cream studio backdrop with a soft floor, full body in frame '
    . 'from head to both feet. Natural skin texture, soft even light.';
const SKIN = 'Make this one coherent real photograph of one real woman, taken with one camera in one soft studio light. Keep her face, identity, '
    . 'expression and hair exactly. Her head is in natural proportion to her full figure. Re-photograph her neck, shoulders, chest, arms, hands, legs '
    . 'and feet as real human skin with exactly the same %s, texture and lighting as her face: natural shadows under the chin, at the collarbones, '
    . 'under the bust and at the elbows, real hands with knuckles and nails. Keep the garment with its exact print, colours, cut and length, her body '
    . 'outline and width, the pose with arms slightly away from the body, both feet on the floor, and the cream backdrop exactly. Do not slim or reshape her.';
const SKIN_FACE = ' Image 2 shows her real face and skin, for the skin tone and texture only.';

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
    reply(200, $why === null ? ['ready' => true, 'v' => 2] : ['ready' => false, 'reason' => $why]);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(405, ['error' => 'method']);
if ($key === '') reply(503, ['error' => 'not configured']);
if (($_SERVER['CONTENT_LENGTH'] ?? 0) > 4_000_000) reply(413, ['error' => 'too large']);
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$o = $origin === '' ? null : parse_url($origin);
if (is_array($o) && (($o['host'] ?? '') . (isset($o['port']) ? ':' . $o['port'] : '')) !== ($_SERVER['HTTP_HOST'] ?? '')) reply(403, ['error' => 'origin']);

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) reply(400, ['error' => 'body']);
$op = $in['op'] ?? 'tryon';
if (!in_array($op, ['portrait', 'tryon', 'skin', 'segment'], true)) reply(400, ['error' => 'op']);

/** A JPEG or PNG data URL within limits, or null. */
function picture(mixed $v, int $maxBytes, int $maxSide): ?string
{
    if (!is_string($v) || strlen($v) > $maxBytes * 1.4 || !preg_match('#^data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)$#', $v, $m)) return null;
    $raw = base64_decode($m[2], true);
    $size = $raw === false ? false : @getimagesizefromstring($raw);
    if (!$size || !in_array($size[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG], true) || $size[0] > $maxSide || $size[1] > $maxSide) return null;
    return $v;
}

$image = picture($in['image'] ?? null, 2_600_000, 2048);
if ($image === null) reply(400, ['error' => 'image']);
$face = null;
if (in_array($op, ['portrait', 'skin'], true) && isset($in['face'])) {
    // Head and neck only: a small crop, never a full photo.
    $face = picture($in['face'], 300_000, 700);
    if ($face === null) reply(400, ['error' => 'face']);
}
$garment = $in['garment'] ?? '';
if ($op === 'tryon' && (!is_string($garment) || !isset(GARMENTS[$garment]))) reply(400, ['error' => 'garment']);
$description = is_string($in['description'] ?? null) ? (string) preg_replace('/[^A-Za-z ,\-]/', '', substr($in['description'], 0, 300)) : '';
if ($description === '') $description = 'a natural look';

// Caps: a small JSON counter next to the key, under a lock. Visitors are kept as a salted hash of the address, per hour only.
$fh = fopen($private . '/render-caps.json', 'c+');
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
if ($caps['n'] >= CALL_DAY_CAP || ($caps['who'][$who] ?? 0) >= CALL_HOUR_CAP) {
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

@set_time_limit(120);

/** One fal call; the first image (or mask) of the answer as a data URL, or null. */
function fal(string $key, string $model, array $body, string $field = 'images'): ?string
{
    $ch = curl_init('https://fal.run/' . $model);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($body),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Key ' . $key, 'X-Fal-Store-IO: 0'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 100,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $res = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if (!is_string($res) || $code !== 200) {
        // The provider's status and its short error type only (no prompt, no image), for the page and the operator.
        $GLOBALS['falStatus'] = $code;
        $GLOBALS['falType'] = is_string($res) ? substr((string) (json_decode($res, true)['detail'][0]['type'] ?? json_decode($res, true)['type'] ?? ''), 0, 60) : '';
        return null;
    }
    $j = json_decode($res, true);
    $url = $field === 'images' ? ($j['images'][0]['url'] ?? null) : ($j[$field]['url'] ?? null);
    if (!is_string($url)) return null;
    if (str_starts_with($url, 'data:image/')) return $url;
    if (!str_starts_with($url, 'https://')) return null;
    $img = @file_get_contents($url);
    if ($img === false) return null;
    $type = (new finfo(FILEINFO_MIME_TYPE))->buffer($img) ?: 'image/png';
    return 'data:' . $type . ';base64,' . base64_encode($img);
}

if ($op === 'tryon') {
    $garmentFile = dirname(__DIR__) . '/img/tryon/' . $garment . '-garment.jpg';
    if (!is_readable($garmentFile)) reply(500, ['error' => 'garment file']);
    $out = fal($key, 'fal-ai/fashn/tryon/v1.6', [
        'model_image' => $image,
        'garment_image' => 'data:image/jpeg;base64,' . base64_encode((string) file_get_contents($garmentFile)),
        'category' => GARMENTS[$garment],
        'mode' => 'quality',
        'garment_photo_type' => 'model',
        'num_samples' => 1,
        'seed' => is_int($in['seed'] ?? null) && $in['seed'] >= 0 && $in['seed'] < 10000 ? $in['seed'] : 42,
        'output_format' => 'jpeg',
        'sync_mode' => true,
    ]);
} elseif ($op === 'portrait') {
    $out = fal($key, 'fal-ai/nano-banana/edit', [
        'prompt' => sprintf($face !== null ? PORTRAIT_FACE : PORTRAIT_TEXT, $description),
        'image_urls' => $face !== null ? [$face, $image] : [$image],
        'num_images' => 1,
        'output_format' => 'jpeg',
        'sync_mode' => true,
    ]);
    if ($out === null && ($GLOBALS['falType'] ?? '') === 'content_policy_violation') reply(422, ['error' => 'refused']);
} elseif ($op === 'skin') {
    $skinWords = preg_match('/^([a-z ,\-]*skin with [a-z ,\-]*undertone)/', $description, $mm) ? preg_replace('/ skin with /', ' skin tone with ', $mm[1]) : 'skin tone';
    $out = fal($key, 'fal-ai/nano-banana/edit', [
        'prompt' => sprintf(SKIN, $skinWords) . ($face !== null ? SKIN_FACE : ''),
        'image_urls' => $face !== null ? [$image, $face] : [$image],
        'num_images' => 1,
        'output_format' => 'jpeg',
        'sync_mode' => true,
    ]);
} else {
    $out = fal($key, 'fal-ai/birefnet/v2', ['image_url' => $image, 'model' => 'General Use (Light)', 'operating_resolution' => '1024x1024', 'output_format' => 'png', 'output_mask' => true, 'sync_mode' => true], 'mask_image');
}
unset($image, $face);
if ($out === null) reply(502, ['error' => ($GLOBALS['falStatus'] ?? 0) === 403 ? 'balance' : 'render', 'status' => $GLOBALS['falStatus'] ?? 0, 'type' => $GLOBALS['falType'] ?? '']);
reply(200, ['image' => $out]);
