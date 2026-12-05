<?php
/**
 * The gate in front of the private prospect pages of curtain.fit (decision D33).
 *
 *   /nl/<slug>, /en/<slug>     one page per prospect and language, behind that prospect's password
 *   /p/<slug>/<file>           that prospect's pictures and pitch deck, behind the same password
 *   /nl/founding, /en/founding the founding offer: an open page, served to anyone (whatever is built into open/)
 *
 * infra/hostinger/.htaccess sends those addresses here. Nothing private is in the web root: the pages, the files,
 * the password hashes and the signing secret live in `curtain-private/`, next to `public_html` (the same place as
 * the render script's key).
 *
 *   curtain-private/prospects/…        built by apps/site (dist-private/), unpacked here by the founder
 *   curtain-private/prospect-access.json   { "<slug>": "<password_hash() output>" }, from tools/prospect-access.php
 *   curtain-private/gate.secret        made here on first use; never leaves the server
 *   curtain-private/gate-limits.json   tries per connection, for the limits below (no address is stored, only a hash)
 *   curtain-private/gate-opens.log     one line per unlock and per opened page: time, slug, event. No address.
 *
 * What it holds to:
 *  - a wrong or missing cookie, an unknown slug and a known slug all get the same password screen, at the same
 *    speed, so the list of prospects cannot be read from outside;
 *  - the cookie is signed: its value cannot be made up, it opens one prospect only, and a new password ends it;
 *  - at most TRIES_PER_IP tries per connection per quarter of an hour, and VERIFIES_PER_MINUTE in total;
 *  - if anything it needs is missing or cannot be written, it answers 503 and opens nothing.
 */
declare(strict_types=1);

const TRIES_PER_IP = 5;
const TRY_WINDOW = 900;
const VERIFIES_PER_MINUTE = 60;
const COOKIE_DAYS = 30;
const BCRYPT_COST = 11;
const TYPES = ['webp' => 'image/webp', 'avif' => 'image/avif', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'pdf' => 'application/pdf'];

header('Cache-Control: private, no-store');
header('X-Robots-Tag: noindex, nofollow');

$private = dirname(__DIR__, 2) . '/curtain-private';
$base = $private . '/prospects';

function unavailable(string $why): never
{
    // In words only: no path, nothing of a secret.
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    header('Retry-After: 300');
    echo "This page is not available right now ({$why}).";
    exit;
}

function notFound(): never
{
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    $page = dirname(__DIR__) . '/404.html';
    if (is_readable($page)) readfile($page);
    else echo 'Not found';
    exit;
}

/** The signing secret: read, or made once with an exclusive create so that two first visitors cannot make two. */
function secret(string $private): ?string
{
    $file = $private . '/gate.secret';
    for ($i = 0; $i < 3; $i++) {
        $s = @file_get_contents($file);
        if (is_string($s) && preg_match('/^[0-9a-f]{64}$/', $s)) return $s;
        $h = @fopen($file, 'x');
        if ($h !== false) {
            $s = bin2hex(random_bytes(32));
            $ok = fwrite($h, $s) === 64;
            fclose($h);
            @chmod($file, 0600);
            if ($ok) return $s;
            @unlink($file);
            return null;
        }
        usleep(60000); // another request is writing it
    }
    return null;
}

function cookieName(string $slug): string
{
    return '__Host-curtain_' . $slug;
}

function sign(string $secret, string $slug, int $expires, string $hash): string
{
    // The hash of the whole password hash is part of the signature: a new password ends every cookie of the old one.
    return hash_hmac('sha256', $slug . '|' . $expires . '|' . hash('sha256', $hash), $secret);
}

function hasAccess(string $secret, string $slug, ?string $hash): bool
{
    if ($hash === null) return false;
    $parts = explode('.', (string) ($_COOKIE[cookieName($slug)] ?? ''));
    if (count($parts) !== 2 || !ctype_digit($parts[0]) || strlen($parts[0]) > 12) return false;
    $expires = (int) $parts[0];
    if ($expires < time() || $expires > time() + (COOKIE_DAYS + 1) * 86400) return false;
    return hash_equals(sign($secret, $slug, $expires, $hash), $parts[1]);
}

/** One line per event: time (UTC), slug, event. Best effort: a full disk must not close the page. */
function note(string $private, string $slug, string $event): void
{
    @file_put_contents($private . '/gate-opens.log', gmdate('Y-m-d H:i') . " {$slug} {$event}\n", FILE_APPEND | LOCK_EX);
}

/** The connection this request came from, as a hash: IPv6 by its /64, so one phone is one connection. */
function connection(string $secret): string
{
    $addr = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $bin = @inet_pton($addr);
    $key = $bin === false ? $addr : (strlen($bin) === 16 ? substr($bin, 0, 8) : $bin);
    return substr(hash_hmac('sha256', $key, $secret), 0, 24);
}

/**
 * Counts this try and says how many seconds to wait (0: go on). Counted under a lock, before the slow password
 * check, so that many requests at once cannot all slip under the limit.
 */
function limit(string $private, string $who): int
{
    $h = @fopen($private . '/gate-limits.json', 'c+');
    if ($h === false || !flock($h, LOCK_EX)) unavailable('the try counter cannot be opened');
    $state = json_decode((string) stream_get_contents($h), true);
    if (!is_array($state)) $state = [];
    $now = time();
    $ips = is_array($state['ip'] ?? null) ? $state['ip'] : [];
    $all = array_values(array_filter(is_array($state['all'] ?? null) ? $state['all'] : [], fn($t) => is_int($t) && $t > $now - 60));
    foreach ($ips as $k => $times) {
        $ips[$k] = array_values(array_filter(is_array($times) ? $times : [], fn($t) => is_int($t) && $t > $now - TRY_WINDOW));
        if (!$ips[$k]) unset($ips[$k]);
    }
    $mine = $ips[$who] ?? [];
    $wait = 0;
    if (count($mine) >= TRIES_PER_IP) $wait = max(1, $mine[0] + TRY_WINDOW - $now);
    elseif (count($all) >= VERIFIES_PER_MINUTE) $wait = max(1, $all[0] + 60 - $now);
    else {
        $mine[] = $now;
        $all[] = $now;
        $ips[$who] = $mine;
    }
    // A flood of connections must not grow the file without end: keep the newest.
    if (count($ips) > 4000) $ips = array_slice($ips, -4000, null, true);
    $json = json_encode(['ip' => $ips, 'all' => $all]);
    rewind($h);
    $ok = ftruncate($h, 0) && fwrite($h, $json) === strlen($json);
    fflush($h);
    flock($h, LOCK_UN);
    fclose($h);
    if (!$ok) unavailable('the try counter cannot be written');
    return $wait;
}

/** A built page with the current names of the site's stylesheet and script, and for the password screen the two language addresses. */
function show(string $file, int $status, array $extra = []): never
{
    $page = @file_get_contents($file);
    if (!is_string($page)) unavailable('a page is missing');
    $current = json_decode((string) @file_get_contents(dirname(__DIR__) . '/assets/current.json'), true);
    if (!is_array($current) || !is_string($current['css'] ?? null) || !is_string($current['js'] ?? null)) unavailable('the site assets are not listed');
    http_response_code($status);
    header('Content-Type: text/html; charset=utf-8');
    echo strtr($page, ['%CSS%' => $current['css'], '%JS%' => $current['js']] + $extra);
    exit;
}

$path = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH);
$isPage = preg_match('#^/(nl|en)/([a-z0-9][a-z0-9-]{1,39})$#', $path, $m) === 1;
$isFile = !$isPage && preg_match('#^/p/([a-z0-9][a-z0-9-]{1,39})/([a-z0-9][a-z0-9._-]{0,79})$#', $path, $f) === 1;
if (!$isPage && !$isFile) notFound();

if (!is_dir($base)) unavailable('the private pages are not on the server');

// An open page: built into open/ and served without a password. It is not in the web root because it shows prices,
// which are kept with the rest of the private content; the name matched the pattern above, so it cannot be a path.
if ($isPage && is_file($base . '/open/' . $m[2] . '.' . $m[1] . '.html')) {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($method !== 'GET' && $method !== 'HEAD') {
        http_response_code(405);
        header('Allow: GET, HEAD');
        exit;
    }
    note($private, $m[2], 'open');
    show($base . '/open/' . $m[2] . '.' . $m[1] . '.html', 200);
}
$access = json_decode((string) @file_get_contents($private . '/prospect-access.json'), true);
if (!is_array($access)) unavailable('the password list is missing');
$key = secret($private);
if ($key === null) unavailable('the signing secret cannot be made');

if ($isFile) {
    [, $slug, $name] = $f;
    $hash = is_string($access[$slug] ?? null) ? $access[$slug] : null;
    $manifest = json_decode((string) @file_get_contents($base . '/manifest.json'), true);
    $listed = is_array($manifest) && is_array($manifest[$slug] ?? null) && in_array($name, $manifest[$slug], true);
    $type = TYPES[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? null;
    $file = $base . '/files/' . $slug . '/' . $name;
    // One answer for "no such prospect", "no such file" and "no password yet".
    if (!$listed || $type === null || !hasAccess($key, $slug, $hash) || !is_file($file)) notFound();
    header('Content-Type: ' . $type);
    header('Content-Length: ' . filesize($file));
    header('Cache-Control: private, max-age=3600');
    if ($type === 'application/pdf') header('Content-Disposition: inline; filename="' . $name . '"');
    readfile($file);
    exit;
}

[, $lang, $slug] = $m;
$hash = is_string($access[$slug] ?? null) ? $access[$slug] : null;
$page = $base . '/pages/' . $slug . '.' . $lang . '.html';
$known = $hash !== null && is_file($page);
$switch = ['%NL%' => '/nl/' . $slug, '%EN%' => '/en/' . $slug]; // the slug matched the pattern above: letters, digits, hyphens
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' || $method === 'HEAD') {
    if ($known && hasAccess($key, $slug, $hash)) {
        note($private, $slug, 'open');
        show($page, 200);
    }
    show($base . '/gate/form.' . $lang . '.html', 200, $switch);
}
if ($method !== 'POST') {
    http_response_code(405);
    header('Allow: GET, HEAD, POST');
    exit;
}

// A form on another site must not be able to try passwords through a visitor's browser.
$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
$o = $origin === '' ? null : parse_url($origin);
if ($origin !== '' && (!is_array($o) || (($o['host'] ?? '') . (isset($o['port']) ? ':' . $o['port'] : '')) !== ($_SERVER['HTTP_HOST'] ?? ''))) {
    http_response_code(403);
    exit;
}
$password = $_POST['password'] ?? '';
if (!is_string($password) || strlen($password) > 200) $password = '';

$wait = limit($private, connection($key));
if ($wait > 0) {
    header('Retry-After: ' . $wait);
    show($base . '/gate/wait.' . $lang . '.html', 429, $switch);
}
// An unknown slug costs the same time as a known one.
$ok = $known ? password_verify($password, (string) $hash) : (password_hash($password, PASSWORD_BCRYPT, ['cost' => BCRYPT_COST]) === '');
if (!$ok) show($base . '/gate/wrong.' . $lang . '.html', 401, $switch);

$expires = time() + COOKIE_DAYS * 86400;
setcookie(cookieName($slug), $expires . '.' . sign($key, $slug, $expires, (string) $hash), ['expires' => $expires, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax']);
note($private, $slug, 'unlock');
// Back to the page with a GET, so that a reload does not send the password again.
header('Location: ' . $path, true, 303);
exit;
