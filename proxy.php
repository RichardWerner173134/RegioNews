<?php
// RegioNews – holt die Nachrichten-Feeds auf dem Server, damit der Browser sie lesen darf (CORS).
//   proxy.php?url=…  → Feed abrufen (nur Adressen aus ERLAUBT)
//   proxy.php?test   → Testseite: kommt der Server an alle Quellen?
// Keine Protokollierung. Antworten werden 10 Minuten im temporären Ordner zwischengespeichert.

const CACHE_S = 600;
const MAX_BYTES = 4000000;
const ERLAUBT = [
  'https://www.lvz.de/arc/outboundfeeds/',
  'https://www.mdr.de/nachrichten/',
  'https://www.tagesschau.de/api2u/news/?',
  'https://news.google.com/rss/search?',
];

ini_set('display_errors', '0');   // Warnungen nie in die Feeds schreiben
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function erlaubt($url) {
  if (preg_match('#[\s\\\\@]#', $url)) return false;
  foreach (ERLAUBT as $p) if (strncmp($url, $p, strlen($p)) === 0) return true;
  return false;
}

// Liefert [HTTP-Status, Inhalt, Fehlertext]
function abrufen($url) {
  $c = curl_init($url);
  curl_setopt_array($c, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_TIMEOUT => 12, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_ENCODING => '',
    CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; RegioNews/1.0; privates Projekt)',
  ]);
  $body = curl_exec($c);
  $code = (int) curl_getinfo($c, CURLINFO_HTTP_CODE);
  $err = curl_error($c);
  return [$code, $body === false ? '' : $body, $err];
}

// ---------- ?url=… ----------
if (isset($_GET['url'])) {
  $url = (string) $_GET['url'];
  if (!erlaubt($url)) { http_response_code(403); exit('nicht erlaubt'); }

  $datei = sys_get_temp_dir() . '/regionews_' . sha1($url);
  $alter = is_file($datei) ? time() - filemtime($datei) : PHP_INT_MAX;
  if ($alter < CACHE_S) {
    $body = file_get_contents($datei);
  } else {
    [$code, $body, $err] = abrufen($url);
    if ($code === 200 && $body !== '' && strlen($body) <= MAX_BYTES) {
      @file_put_contents($datei, $body, LOCK_EX);
    } elseif ($alter !== PHP_INT_MAX) {
      $body = file_get_contents($datei);   // lieber eine ältere Kopie als gar nichts
    } else {
      http_response_code(502);
      exit('Quelle nicht erreichbar (' . ($err ?: 'HTTP ' . $code) . ')');
    }
  }
  header('Content-Type: text/plain; charset=utf-8');
  header('Cache-Control: max-age=300');
  echo $body;
  exit;
}

// ---------- ?test ----------
if (!isset($_GET['test'])) { http_response_code(400); exit('?url=… oder ?test'); }
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');

$tests = [
  'LVZ'                   => ['https://www.lvz.de/arc/outboundfeeds/news-sitemap/', '<url>'],
  'MDR Sachsen'           => ['https://www.mdr.de/nachrichten/sachsen/index~rss2.xml', '<item>'],
  'tagesschau Sachsen'    => ['https://www.tagesschau.de/api2u/news/?regions=13', '"title"'],
  'Google News „Machern“' => ['https://news.google.com/rss/search?hl=de&gl=DE&ceid=DE:de&q=' . rawurlencode('"Machern" when:30d'), '<item>'],
];
$zeilen = [['PHP ' . PHP_VERSION . ' mit curl', function_exists('curl_init'), '']];
if (function_exists('curl_init')) {
  foreach ($tests as $name => [$u, $tag]) {
    $t = microtime(true);
    [$code, $body, $err] = abrufen($u);
    $n = substr_count($body, $tag);
    $zeilen[] = [$name, $code === 200 && $n > 0,
      ($err ?: 'HTTP ' . $code) . ' · ' . $n . ' Einträge · ' . round((microtime(true) - $t) * 1000) . ' ms'];
  }
}
$h = fn($s) => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
?>
<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>RegioNews – Test</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem; color: #222; }
  table { border-collapse: collapse; width: 100%; }
  td { padding: .4rem .6rem; border-bottom: 1px solid #ddd; }
  td:first-child { width: 2rem; }
  small { color: #666; }
</style>
</head>
<body>
<h1>RegioNews – kommt der Server an die Quellen?</h1>
<table>
<?php foreach ($zeilen as [$was, $ok, $info]): ?>
  <tr><td><?= $ok ? '✅' : '❌' ?></td><td><?= $h($was) ?><br><small><?= $h($info) ?></small></td></tr>
<?php endforeach; ?>
</table>
</body>
</html>
