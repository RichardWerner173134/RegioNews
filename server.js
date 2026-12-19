// Mini-Server ohne Abhängigkeiten.
// - liefert die Dateien der Seite aus
// - holt Wetter- und Nachrichtendaten serverseitig ab (/api/proxy?url=…), damit
//   der Browser der Besucher keine Drittanbieter kontaktiert (keine IP-Weitergabe)
//   und CORS kein Problem ist.
// - schreibt keine Zugriffsprotokolle.
// Start: node server.js   →   http://localhost:8080
"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;
// Nur diese Adressen dürfen über den Proxy abgerufen werden
const ALLOWED_HOSTS = new Set([
  "news.google.com",
  "www.lvz.de",
  "api.open-meteo.com",
  "geocoding-api.open-meteo.com",
  "query.wikidata.org"            // Nachbarstädte für den Umkreis (außerhalb der LVZ-Region)
]);
// Zwischenspeicher im Arbeitsspeicher: Nachrichten 5 Minuten, Nachbarstädte 24 Stunden
const CACHE = new Map();
const cacheMs = (host) => (host === "query.wikidata.org" ? 24 * 3600e3 : 5 * 60e3);
const PRIVATE_FILES = new Set(["server.js", "README.md"]);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'"
};

function proxy(target, res) {
  let url;
  try { url = new URL(target); } catch (e) { url = null; }
  if (!url || url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Adresse nicht erlaubt");
  }
  const key = url.href;
  const hit = CACHE.get(key);
  if (hit && hit.until > Date.now()) {
    res.writeHead(200, { "Content-Type": hit.type, "Cache-Control": "max-age=300" });
    return res.end(hit.body);
  }
  const headers = { "User-Agent": "Mozilla/5.0 RegioNews", "Accept-Encoding": "identity" };
  if (url.hostname === "query.wikidata.org") headers.Accept = "application/sparql-results+json";
  const req = https.get(url, { headers }, (up) => {
    const chunks = [];
    up.on("data", (c) => chunks.push(c));
    up.on("end", () => {
      const body = Buffer.concat(chunks);
      const type = up.headers["content-type"] || "application/octet-stream";
      const status = up.statusCode || 502;
      if (status === 200) {
        if (CACHE.size > 500) CACHE.clear();
        CACHE.set(key, { body, type, until: Date.now() + cacheMs(url.hostname) });
      }
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "max-age=300" });
      res.end(body);
    });
  });
  req.setTimeout(url.hostname === "query.wikidata.org" ? 40000 : 15000, () => req.destroy(new Error("Zeitüberschreitung")));
  req.on("error", (err) => {
    if (res.headersSent) return res.end();
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Quelle nicht erreichbar: " + err.message);
  });
}

http.createServer((req, res) => {
  const reqUrl = new URL(req.url, "http://localhost");
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);

  if (reqUrl.pathname === "/api/proxy") {
    return proxy(reqUrl.searchParams.get("url") || "", res);
  }

  let rel;
  try { rel = decodeURIComponent(reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname); }
  catch (e) { res.writeHead(400); return res.end(); }
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep) || PRIVATE_FILES.has(path.basename(file)) || rel.includes("/.")) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Nicht gefunden");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log("RegioNews läuft auf http://localhost:" + PORT);
});
