<?php
/**
 * Live "Render on my figure" for the status page (/status/), while the site is on Hostinger hosting (temporary,
 * docs/DEPLOY.md). A whitelisted proxy to fal.ai: the browser runs the steps and checks the result; this file only
 * holds the key, fixes the models and prompts, and counts calls. Avatar v3 (docs/reports/claude/photo-real-finish-test.md):
 *   op "portrait" Nano Banana 2 edit: the avatar, one photo-real picture of the shopper in a plain dress, from the 3D figure and the
 *                head cut-out of the face scan; the page keeps it on the device and puts each garment on it with "tryon".
 *   op "tryon"   Nano Banana 2 edit: the shop's garment, from its product photo, onto the avatar; her body stays as it is.
 *   op "skin"    Nano Banana edit: real skin on arms, neck and legs (the earlier pipeline; the page no longer calls it).
 *   op "segment" BiRefNet: the person's outline, so the browser can check the body was not slimmed.
 * Never a photo of a body (AGENTS.md rule 1): "image" is the 3D figure or a result of these steps; "face" is checked to
 * be a small head crop. Requests go to fal with storage of inputs and outputs off (X-Fal-Store-IO: 0).
 *
 * The key is NOT in this file or the repository. Put it on the server, outside public_html:
 *   <domain folder>/curtain-private/fal.key   (see infra/hostinger/fal.key.example)
 * Without it the endpoint answers {"ready": false, "reason": …} and the page keeps the button hidden.
 * Caps (cost), per call: CALL_DAY_CAP for the whole site per day, CALL_HOUR_CAP per visitor per hour.
 * An avatar costs about 0.09 USD (one photo, two outlines), a garment on it about 0.08 USD; both are kept on the
 * visitor's device, so neither is made twice.
 */
declare(strict_types=1);

// An avatar is 3 to 7 calls (the photo, its outline and the figure's; again on each retry), a garment 2 to 6. A full
// run is 15 calls. People in one room share one address, so the hour cap is per room, not per person: 300 is a table
// of about ten people each building an avatar and trying the rail. The day cap bounds the cost at roughly 55 USD a
// day (the photo calls cost 0.08 USD each, the outline calls nothing). Set for the demo of 5 Dec 2026; lower both after it.
const CALL_DAY_CAP = 1200;
const CALL_HOUR_CAP = 300;
const GARMENTS = [
    'palm-babydoll' => 'dress',
    'coral-maxi' => 'dress',
    'paisley-tiered' => 'dress',
    'mirror-maxi' => 'dress',
    'wildflower-skirt' => 'skirt',
    'rose-palazzo' => 'trousers',
];
// A bottom with a tucked-in t-shirt: the model drew the waist 9 to 15 % narrower than the figure, three times of three, and
// the page's check refused all three (3 Dec 2026); the waist is now named in the wording.
// The garment (op "tryon"), wording of 3 Dec 2026 (spikes/realism-v3): image 1 is the avatar, image 2 the shop's product
// photo. The same model as the avatar keeps her body as it is; the try-on model used before enlarged the bust in one
// dress and slimmed the body in another (hips 0.89 of the figure against 0.98 to 1.04 here).
const WEAR_KEEP = 'Keep the {person} of image 1 exactly as {she} is: {her} face, head, hair, skin, {her} body shape and width at the {bust}, waist and hips, '
    . '{her} pose with the arms slightly away from the body, bare feet, the plain cream backdrop, the framing and the light. The garment follows {her} '
    . 'body as it is: do not slim {herobj}, do not enlarge or reshape {her} {bust}.{bustline} Take nothing else from image 2: not the model, her pose, '
    . 'her body or bust, her jewellery, bag, shoes or the background. One real photograph.';
// The bust follows the 3D figure (founder, 3 Dec 2026: a photo drew a far larger bust than the figure; a front outline cannot
// measure that, so it is said in words). The page sends one word from the measurements, never a number. Tried 3 Dec 2026 on
// a figure with chest and waist both 100 cm: the old wording drew a full bust in the avatar and under the white t-shirt, this
// wording a flat one, twice each.
const BUST = [
    'small' => ' {Her} bust is small and nearly flat: keep it that small under the garment, do not give {herobj} a fuller bust.',
    'medium' => ' {Her} bust is of modest size: keep it modest under the garment, do not give {herobj} a fuller bust.',
    'full' => ' {Her} bust is full: keep it as it is, not larger.',
];
const WEAR_DRESS = 'Dress the {person} in image 1 in the dress worn by the model in image 2: exactly that dress, with its exact print, colours, fabric, '
    . 'cut, neckline, sleeves and length; it replaces {her} {base}. ' . WEAR_KEEP;
const WEAR_BOTTOM = 'Dress the {person} in image 1 in the {kind} worn by the model in image 2: exactly that garment, with its exact print, colours, fabric, '
    . 'cut and length, worn with a plain white t-shirt tucked in; together they replace {her} {base}. {Her} waist stays exactly as wide as in '
    . 'image 1: the waistband sits around {her} waist as it is and does not cinch {herobj} in, and the t-shirt does not narrow {her} waist. ' . WEAR_KEEP;
// The avatar (op "portrait"): a photo-real picture of the shopper in a plain dress, from the 3D figure; garments go on it later.
// A covered base garment: with a real face, a fitted top and shorts were refused by the model's content check (3 Dec 2026);
// a plain knee-length t-shirt dress passes and still shows the figure. The shop's garment replaces it in "tryon".
const BASE = 'She wears a plain stone-grey knee-length t-shirt dress with short sleeves. ';
// A man (3 Dec 2026): the same photograph worded for him, in a t-shirt and shorts, from the men's figure.
const BASE_MAN = 'He wears a plain stone-grey crew-neck t-shirt and plain dark-grey knee-length shorts. ';
const WORDS = [
    'female' => ['{person}' => 'woman', '{her}' => 'her', '{herobj}' => 'her', '{She}' => 'She', '{she}' => 'she', '{Her}' => 'Her', '{bust}' => 'bust', '{base}' => 'grey dress',
        '{wears}' => BASE, '{hair}' => 'the same colour, the same hairline (a fringe only if image 1 shows one, a bare forehead stays bare), the same length and worn the same way (hair tied up stays tied up)'],
    'male' => ['{person}' => 'man', '{her}' => 'his', '{herobj}' => 'him', '{She}' => 'He', '{she}' => 'he', '{Her}' => 'His', '{bust}' => 'chest', '{base}' => 'grey t-shirt and shorts',
        '{wears}' => BASE_MAN, '{hair}' => 'the same colour, length and hairline (a bald or shaved head stays bald), and his beard, moustache or stubble exactly as in image 1'],
];
// Wording of 3 Dec 2026, from the bake-off of spikes/realism-v3 (docs/reports/claude/photo-real-finish-test.md): with
// Nano Banana 2 the head cut-out and the figure give one coherent photograph, where the first Nano Banana copied the
// cut-out in like a sticker. "Match the head of the figure" keeps the head from growing (measured 1.09 to 1.12 against
// 1.10 to 1.17 without it); the page sets the rest to size.
// The hair is pointed at, not described: the scan once read "chin-length wavy hair" for a bun, and the model followed the
// words. %s is the scan's skin and eye words only.
// "The same fringe" gave a woman without one a fringe, twice (3 Dec 2026): the hairline is now named either way.
const PORTRAIT_FACE = 'A real full-length studio photograph of the {person} in image 1: exactly {her} face, identity and skin ({skin}), not beautified, '
    . 'and {her} hair exactly as in image 1: {hair}. '
    . 'Use image 1 only for {her} head. {wears}{She} stands exactly like the figure in image 2: same pose with arms slightly away from the body, '
    . 'the same body shape, width and proportions, the same framing with the full body in frame from head to both bare feet.{bustline2} '
    . '{Her} head is upright, facing the camera. Match the head of the figure in image 2 in size and position exactly: the same distance from chin to '
    . 'crown, the same width; do not enlarge the head. Seamless plain cream studio backdrop: the wall and the floor are the same cream colour with no visible '
    . 'line between them (do not copy the grey floor of image 2), only a soft shadow under {her} feet; soft even light. One coherent photograph taken '
    . 'with one camera: the same light and skin on {her} face, neck, arms and legs, natural skin texture, do not slim {herobj}.';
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
    // Today's count, numbers only (founder, 3 Dec 2026: "the credits seem to run down while nothing is generated"): per kind
    // of call how many were asked and how many the provider delivered. Only delivered photos are paid (0.08 USD each at 1K
    // on 3 Dec 2026; the outline calls are free). Asked far above delivered means calls that failed or were cut off.
    $c = json_decode((string) @file_get_contents($private . '/render-caps.json'), true) ?: [];
    $today = ($c['day'] ?? '') === gmdate('Y-m-d') ? ($c['ops'] ?? []) : [];
    $photos = ($today['portrait'][1] ?? 0) + ($today['tryon'][1] ?? 0) + ($today['skin'][1] ?? 0);
    reply(200, $why === null ? ['ready' => true, 'v' => 5, 'day' => gmdate('Y-m-d'), 'asked_delivered' => (object) $today, 'photos_paid' => $photos, 'about_usd' => round($photos * 0.08, 2)]
        : ['ready' => false, 'reason' => $why]);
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
// Whose avatar: a woman's unless the page says a man's (the figure and the wording differ, nothing else).
$man = ($in['family'] ?? '') === 'male';
$words = WORDS[$man ? 'male' : 'female'];
// The bust, one word from the page's measurements (women only): the photo follows the 3D figure there too.
$bust = !$man && isset(BUST[$in['bust'] ?? '']) ? $in['bust'] : null;
$words['{bustline}'] = $bust === null ? '' : strtr(BUST[$bust], $words);
$words['{bustline2}'] = $bust === null ? '' : ' ' . strtr(['small' => '{Her} bust is small and nearly flat, exactly as on the figure in image 2: do not enlarge it.',
    'medium' => '{Her} bust is of modest size, exactly as on the figure in image 2: do not enlarge it.',
    'full' => '{Her} bust is full, as on the figure in image 2, not larger.'][$bust], $words);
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
$caps['ops'][$op][0] = ($caps['ops'][$op][0] ?? 0) + 1;
$caps['ops'][$op][1] = $caps['ops'][$op][1] ?? 0;
ftruncate($fh, 0);
rewind($fh);
fwrite($fh, json_encode($caps));
flock($fh, LOCK_UN);
fclose($fh);

@set_time_limit(120);

/** The skin and eye words of the scan's description: everything before its first part about hair. */
function skinWords(string $description, bool $man = false): string
{
    $keep = [];
    foreach (explode(', ', $description) as $part) {
        if (str_contains($part, 'hair')) break;
        $keep[] = $part;
    }
    return $keep ? implode(', ', $keep) : ($man ? 'his' : 'her') . ' natural skin tone';
}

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
    $kind = GARMENTS[$garment];
    $out = fal($key, 'fal-ai/nano-banana-2/edit', [
        'prompt' => strtr($kind === 'dress' ? WEAR_DRESS : WEAR_BOTTOM, ['{kind}' => $kind] + $words),
        'image_urls' => [$image, 'data:image/jpeg;base64,' . base64_encode((string) file_get_contents($garmentFile))],
        'num_images' => 1,
        'aspect_ratio' => '2:3',
        'resolution' => '1K',
        'seed' => is_int($in['seed'] ?? null) && $in['seed'] >= 0 && $in['seed'] < 10000 ? $in['seed'] : 42,
        'output_format' => 'jpeg',
        'sync_mode' => true,
    ]);
    if ($out === null && ($GLOBALS['falType'] ?? '') === 'content_policy_violation') reply(422, ['error' => 'refused']);
} elseif ($op === 'portrait') {
    $out = fal($key, 'fal-ai/nano-banana-2/edit', [
        'prompt' => $face !== null ? strtr(PORTRAIT_FACE, ['{skin}' => skinWords($description, $man)] + $words) : sprintf(PORTRAIT_TEXT, $description),
        'image_urls' => $face !== null ? [$face, $image] : [$image],
        'num_images' => 1,
        'aspect_ratio' => '2:3',
        'resolution' => '1K',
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
if ($out !== null) {
    // Delivered: counted for the day's tally that ?ping=1 shows.
    $fh = fopen($private . '/render-caps.json', 'c+');
    if ($fh) {
        flock($fh, LOCK_EX);
        $caps = json_decode((string) stream_get_contents($fh), true) ?: [];
        if (($caps['day'] ?? '') === gmdate('Y-m-d')) {
            $caps['ops'][$op][1] = ($caps['ops'][$op][1] ?? 0) + 1;
            ftruncate($fh, 0);
            rewind($fh);
            fwrite($fh, json_encode($caps));
        }
        flock($fh, LOCK_UN);
        fclose($fh);
    }
}
if ($out === null) reply(502, ['error' => ($GLOBALS['falStatus'] ?? 0) === 403 ? 'balance' : 'render', 'status' => $GLOBALS['falStatus'] ?? 0, 'type' => $GLOBALS['falType'] ?? '']);
reply(200, ['image' => $out]);
