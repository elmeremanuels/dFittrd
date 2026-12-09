<?php
/**
 * A local stand-in for infra/hostinger/.htaccess, for `php -S` (which does not read .htaccess):
 *
 *   php -S 127.0.0.1:8080 -t <dir>/public_html infra/hostinger/tools/local-router.php
 *
 * It applies the same three rules that send the prospect addresses to api/gate.php (decision D33), serves the built
 * site like the host does (folder → index.html, the site's own 404 page) and sends the response headers given in
 * CURTAIN_TEST_HEADERS (JSON), so a browser test runs under the site's security policy. Used by
 * scripts/site-gate-check.mjs. It is a test tool: it is not uploaded to the host.
 */
declare(strict_types=1);

$root = rtrim((string) $_SERVER['DOCUMENT_ROOT'], '/');
$path = (string) parse_url((string) $_SERVER['REQUEST_URI'], PHP_URL_PATH);
foreach ((array) json_decode((string) getenv('CURTAIN_TEST_HEADERS'), true) as $k => $v) header("{$k}: {$v}");

const SLUG = '[a-z0-9][a-z0-9-]{1,39}';
if (preg_match('#^/(nl|en)/' . SLUG . '/$#', $path) && !is_dir($root . $path)) {
    header('Location: ' . rtrim($path, '/'), true, 302);
    return true;
}
$page = preg_match('#^/(nl|en)/' . SLUG . '$#', $path) && !file_exists($root . $path);
$file = preg_match('#^/p/' . SLUG . '/[a-z0-9][a-z0-9._-]{0,79}$#', $path);
if ($page || $file) {
    $_GET = []; // the rule's "?" drops the query string
    require $root . '/api/gate.php';
    return true;
}

$types = ['html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'js' => 'text/javascript; charset=utf-8', 'json' => 'application/json', 'svg' => 'image/svg+xml',
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'webp' => 'image/webp', 'avif' => 'image/avif', 'woff2' => 'font/woff2', 'xml' => 'application/xml', 'txt' => 'text/plain; charset=utf-8', 'wasm' => 'application/wasm'];
$real = realpath($root . $path);
if ($real !== false && str_starts_with($real, $root . '/') || $real === $root) {
    if (is_dir($real)) {
        if (!str_ends_with($path, '/')) {
            header('Location: ' . $path . '/', true, 301);
            return true;
        }
        $real .= '/index.html';
    }
    if (is_file($real)) {
        if (str_ends_with($real, '.php')) {
            require $real;
            return true;
        }
        header('Content-Type: ' . ($types[strtolower(pathinfo($real, PATHINFO_EXTENSION))] ?? 'application/octet-stream'));
        readfile($real);
        return true;
    }
}
http_response_code(404);
header('Content-Type: text/html; charset=utf-8');
if (is_file($root . '/404.html')) readfile($root . '/404.html');
return true;
