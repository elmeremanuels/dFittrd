<?php
/**
 * Makes the passwords of the prospect pages (decision D33). Run by hand, on a computer, never on the web:
 *
 *   php infra/hostinger/tools/prospect-access.php <content dir> <out dir> [--only <slug>[,<slug>…]]
 *
 *   <content dir>   the private content (its prospects/<slug>.json files give the slugs and names)
 *   <out dir>       where the two files are written; it must NOT be inside a git checkout
 *
 * Writes
 *   prospect-access.json   slug → password hash. Goes to the host, into curtain-private/. Holds no password.
 *   passwords.txt          slug, address and password, for the founder to send to each prospect. Goes nowhere else:
 *                          not into git, not into a chat, not onto the host.
 *
 * With --only, the passwords of the named prospects are made anew and every other line of an existing
 * prospect-access.json in <out dir> is kept, so one password can be replaced without touching the others. A new
 * password ends every open visit of the old one.
 *
 * A password looks like Curtain.<Name>.<10 characters>-2026: recognisable to the reader, and the ten characters come
 * from the system's random source (no 0, O, 1, l or I, so it can be read out loud).
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const BCRYPT_COST = 11;

$args = array_slice($argv, 1);
$only = null;
if (($i = array_search('--only', $args, true)) !== false) {
    $only = array_filter(explode(',', (string) ($args[$i + 1] ?? '')));
    array_splice($args, $i, 2);
}
if (count($args) !== 2) {
    fwrite(STDERR, "usage: php prospect-access.php <content dir> <out dir> [--only slug,slug]\n");
    exit(2);
}
[$content, $out] = $args;
if (!is_dir($content . '/prospects')) {
    fwrite(STDERR, "no prospects/ folder in {$content}\n");
    exit(2);
}
if (!is_dir($out) && !mkdir($out, 0700, true)) {
    fwrite(STDERR, "cannot make {$out}\n");
    exit(2);
}
// Never into a repository: a passwords file must not be one `git add` away from being published.
for ($d = realpath($out); $d !== false && $d !== dirname($d); $d = dirname($d)) {
    if (file_exists($d . '/.git')) {
        fwrite(STDERR, "{$out} is inside a git checkout ({$d}); choose a folder outside it\n");
        exit(2);
    }
}

$accessFile = $out . '/prospect-access.json';
$access = $only !== null && is_file($accessFile) ? (json_decode((string) file_get_contents($accessFile), true) ?: []) : [];
$lines = [];
foreach (glob($content . '/prospects/*.json') ?: [] as $file) {
    $c = json_decode((string) file_get_contents($file), true);
    $slug = basename($file, '.json');
    if (!is_array($c) || ($c['slug'] ?? null) !== $slug || !preg_match('/^[a-z0-9][a-z0-9-]{1,39}$/', $slug)) {
        fwrite(STDERR, "skipped {$file}: not a prospect file\n");
        continue;
    }
    if ($only !== null && !in_array($slug, $only, true)) continue;
    $name = preg_replace('/[^A-Za-z0-9]/', '', ucwords((string) ($c['name'] ?? $slug))) ?: 'Guest';
    $random = '';
    for ($k = 0; $k < 10; $k++) $random .= ALPHABET[random_int(0, strlen(ALPHABET) - 1)];
    $password = "Curtain.{$name}.{$random}-2026";
    $access[$slug] = password_hash($password, PASSWORD_BCRYPT, ['cost' => BCRYPT_COST]);
    $lines[] = "{$slug}\thttps://curtain.fit/nl/{$slug}\thttps://curtain.fit/en/{$slug}\t{$password}";
}
if (!$lines) {
    fwrite(STDERR, "no prospect matched\n");
    exit(1);
}
ksort($access);
file_put_contents($accessFile, json_encode($access, JSON_PRETTY_PRINT) . "\n");
$passwords = $out . '/passwords.txt';
file_put_contents($passwords, "# Curtain prospect pages. Keep this file to yourself; it is not stored anywhere else.\n# slug\tDutch address\tEnglish address\tpassword\n" . implode("\n", $lines) . "\n", $only !== null && is_file($passwords) ? FILE_APPEND : 0);
chmod($passwords, 0600);
echo count($lines) . " password(s) made. Hashes: {$accessFile}. Passwords: {$passwords}\n";
