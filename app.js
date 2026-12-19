(function () {
  "use strict";

  const CFG = Object.assign(
    { DEFAULT_ORT: "Machern", NEWS_COUNT: 5, NEWS_ZEITRAUM: "2d", FORECAST_DAYS: 5 },
    window.REGIONEWS_CONFIG || {}
  );

  const $ = (id) => document.getElementById(id);

  // ---------- Hilfsfunktionen ----------

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function safeUrl(u) {
    try {
      const url = new URL(u);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "#";
    } catch (e) { return "#"; }
  }

  // Läuft die Seite über server.js, gehen alle externen Abrufe über den eigenen Server.
  const VIA_SERVER = location.protocol === "http:" || location.protocol === "https:";
  function api(url) {
    return VIA_SERVER ? "/api/proxy?url=" + encodeURIComponent(url) : url;
  }

  async function fetchWithTimeout(url, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 12000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res;
    } finally { clearTimeout(t); }
  }

  function relTime(date) {
    const diff = (Date.now() - date.getTime()) / 60000;
    if (diff < 1) return "gerade eben";
    if (diff < 60) return "vor " + Math.round(diff) + " Min.";
    if (diff < 60 * 24) return "vor " + Math.round(diff / 60) + " Std.";
    const d = Math.round(diff / 1440);
    return d === 1 ? "gestern" : "vor " + d + " Tagen";
  }

  // ---------- Ort ----------

  // Standard ist immer DEFAULT_ORT. Ein anderer Ort gilt nur über ?ort=… und wird nicht gespeichert.
  try { localStorage.removeItem("regionews.ort"); } catch (e) { /* Altlast früherer Versionen */ }

  const isDefault = (ort) => ort.toLowerCase() === CFG.DEFAULT_ORT.toLowerCase();

  function getOrt() {
    const p = new URLSearchParams(location.search).get("ort");
    return p && p.trim() ? p.trim() : CFG.DEFAULT_ORT;
  }

  function setOrt(ort) {
    const url = new URL(location.href);
    if (isDefault(ort)) url.searchParams.delete("ort");
    else url.searchParams.set("ort", ort);
    history.replaceState(null, "", url);
  }

  // ---------- Umkreis ----------

  function distKm(a, b) {
    const rad = (x) => x * Math.PI / 180;
    const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  function findOrt(name) {
    const orte = CFG.ORTE || {};
    const key = Object.keys(orte).find((n) => n.toLowerCase() === String(name || "").toLowerCase());
    return key ? { name: key, lat: orte[key][0], lon: orte[key][1], lvz: orte[key][2] } : null;
  }

  // Orte aus CFG.ORTE im Umkreis um den gewählten Ort, nach Entfernung sortiert (ohne den Ort selbst)
  function umkreisOrte(ort, place) {
    const self = findOrt(ort) || (place && findOrt(place.name));
    const center = self ? [self.lat, self.lon] : place ? [place.latitude, place.longitude] : null;
    if (!center) return [];
    const ohne = new Set((CFG.UMKREIS_OHNE || []).map((s) => s.toLowerCase()));
    return Object.keys(CFG.ORTE || {})
      .map((n) => findOrt(n))
      .filter((o) => o.name.toLowerCase() !== ort.toLowerCase() && (!self || o.name !== self.name))
      .filter((o) => !ohne.has(o.name.toLowerCase()))
      .map((o) => Object.assign(o, { km: distKm(center, [o.lat, o.lon]) }))
      .filter((o) => o.km <= (CFG.UMKREIS_KM || 50))
      .sort((a, b) => a.km - b.km);
  }

  // Erster Umkreis-Ort, der im Text als Ort vorkommt („Wurzen“, „Wurzener …“)
  function matchUmkreis(text, orte) {
    return orte.find((o) => scanPlace(text, o.name, true) === 2) || null;
  }

  const kmText = (km) => (km < 1 ? "" : " · " + Math.round(km) + " km");

  // ---------- Kopfzeile ----------

  function renderHeader(ort) {
    const now = new Date();
    $("today").textContent = now.toLocaleDateString("de-DE", {
      weekday: "long", day: "numeric", month: "long", year: "numeric"
    });
    const h = now.getHours();
    $("greeting").textContent =
      h < 5 ? "Gute Nacht" : h < 11 ? "Guten Morgen" : h < 18 ? "Guten Tag" : "Guten Abend";
    $("ortName").textContent = ort;
    $("ortInput").value = isDefault(ort) ? "" : ort;
    $("ortHome").hidden = isDefault(ort);
    $("ortHome").textContent = "← zurück zu " + CFG.DEFAULT_ORT;
    $("newsOrt").textContent = "Aus " + ort;
    document.title = "RegioNews – " + ort;
  }

  // ---------- Wetter (Open-Meteo, ohne API-Key) ----------

  const WMO = {
    0: ["Klar", "☀️", "🌙"], 1: ["Überwiegend klar", "🌤️", "🌙"], 2: ["Teilweise bewölkt", "⛅", "☁️"],
    3: ["Bedeckt", "☁️"], 45: ["Nebel", "🌫️"], 48: ["Reifnebel", "🌫️"],
    51: ["Leichter Niesel", "🌦️"], 53: ["Nieselregen", "🌦️"], 55: ["Starker Niesel", "🌧️"],
    56: ["Gefrierender Niesel", "🌧️"], 57: ["Gefrierender Niesel", "🌧️"],
    61: ["Leichter Regen", "🌦️"], 63: ["Regen", "🌧️"], 65: ["Starker Regen", "🌧️"],
    66: ["Gefrierender Regen", "🌧️"], 67: ["Gefrierender Regen", "🌧️"],
    71: ["Leichter Schneefall", "🌨️"], 73: ["Schneefall", "🌨️"], 75: ["Starker Schneefall", "❄️"],
    77: ["Schneegriesel", "🌨️"], 80: ["Leichte Schauer", "🌦️"], 81: ["Schauer", "🌧️"],
    82: ["Heftige Schauer", "⛈️"], 85: ["Schneeschauer", "🌨️"], 86: ["Starke Schneeschauer", "❄️"],
    95: ["Gewitter", "⛈️"], 96: ["Gewitter mit Hagel", "⛈️"], 99: ["Schweres Gewitter", "⛈️"]
  };
  function wmo(code, isDay) {
    const e = WMO[code] || ["Unbekannt", "🌡️"];
    return { text: e[0], icon: isDay === 0 && e[2] ? e[2] : e[1] };
  }

  function windDir(deg) {
    const dirs = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
  }

  async function geocode(ort) {
    const url = "https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&format=json&name=" +
      encodeURIComponent(ort);
    const data = await (await fetchWithTimeout(api(url))).json();
    if (!data.results || !data.results.length) throw new Error("Ort „" + ort + "“ nicht gefunden");
    return data.results[0];
  }

  async function loadWeather(placePromise) {
    const nowEl = $("weatherNow");
    const fcEl = $("forecast");
    nowEl.innerHTML = '<p class="muted">Lade Wetter …</p>';
    fcEl.innerHTML = "";
    try {
      const place = await placePromise;
      const params = new URLSearchParams({
        latitude: place.latitude,
        longitude: place.longitude,
        timezone: "auto",
        forecast_days: String(CFG.FORECAST_DAYS + 1),
        current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day,precipitation",
        daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset"
      });
      const w = await (await fetchWithTimeout(api("https://api.open-meteo.com/v1/forecast?" + params))).json();
      renderWeather(place, w);
      setSky(w.current.weather_code, w.current.is_day);
    } catch (err) {
      nowEl.innerHTML = '<p class="error">Wetter konnte nicht geladen werden: ' + esc(err.message) + "</p>";
    }
  }

  // Himmel im Panorama passend zum Wetter einfärben
  function setSky(code, isDay) {
    let sky = "clear";
    if (isDay === 0) sky = "night";
    else if ([71, 73, 75, 77, 85, 86].includes(code)) sky = "snow";
    else if (code >= 51) sky = "rain";
    else if (code >= 2) sky = "cloudy";
    else if (new Date().getHours() < 9) sky = "dawn";
    document.documentElement.dataset.sky = sky;
  }

  function renderWeather(place, w) {
    const c = w.current;
    const d = w.daily;
    const now = wmo(c.weather_code, c.is_day);
    const t = (v) => Math.round(v) + "°";
    const time = (iso) => iso.slice(11, 16);
    const region = [place.admin1, place.country].filter(Boolean).join(", ");

    $("weatherNow").innerHTML =
      '<div class="now-main">' +
        '<span class="icon" aria-hidden="true">' + now.icon + "</span>" +
        "<div>" +
          '<div class="temp">' + t(c.temperature_2m) + "</div>" +
          '<div class="desc">' + esc(now.text) + "</div>" +
        "</div>" +
      "</div>" +
      '<p class="muted small" style="margin-top:.5rem">' + esc(place.name) + (region ? " · " + esc(region) : "") + "</p>" +
      "<dl>" +
        "<div><dt>Gefühlt</dt><dd>" + t(c.apparent_temperature) + "</dd></div>" +
        "<div><dt>Heute</dt><dd>" + t(d.temperature_2m_max[0]) + " / " + t(d.temperature_2m_min[0]) + "</dd></div>" +
        "<div><dt>Wind</dt><dd>" + Math.round(c.wind_speed_10m) + " km/h " + windDir(c.wind_direction_10m) + "</dd></div>" +
        "<div><dt>Luftfeuchte</dt><dd>" + Math.round(c.relative_humidity_2m) + " %</dd></div>" +
        "<div><dt>Regenrisiko heute</dt><dd>" + (d.precipitation_probability_max[0] ?? "–") + " %</dd></div>" +
        "<div><dt>Sonne</dt><dd>" + time(d.sunrise[0]) + " – " + time(d.sunset[0]) + "</dd></div>" +
      "</dl>";

    let html = "";
    for (let i = 1; i < d.time.length; i++) {
      const date = new Date(d.time[i] + "T12:00:00");
      const info = wmo(d.weather_code[i], 1);
      const name = i === 1 ? "Morgen" : date.toLocaleDateString("de-DE", { weekday: "short" });
      html +=
        '<div class="day" title="' + esc(info.text) + '">' +
          '<span class="name">' + esc(name) +
            "<small>" + date.toLocaleDateString("de-DE", { day: "numeric", month: "numeric" }) + "</small></span>" +
          '<span class="icon" aria-hidden="true">' + info.icon + "</span>" +
          '<span><span class="desc">' + esc(info.text) + '</span><br><span class="rain">💧 ' +
            (d.precipitation_probability_max[i] ?? "–") + " % · " + (d.precipitation_sum[i] ?? 0).toFixed(1) + " mm</span></span>" +
          '<span class="temps"><strong>' + t(d.temperature_2m_max[i]) + '</strong><span class="min">' +
            t(d.temperature_2m_min[i]) + "</span></span>" +
        "</div>";
    }
    $("forecast").innerHTML = html;
  }

  // ---------- Nachrichten (Google News RSS, gruppiert nach Thema) ----------

  // Kleine Orte heißen oft wie normale Wörter („Machern“, „Essen“, „Hagen“ …).
  // Deshalb wird die Suche bei Orten unter 100.000 Einwohnern an die Region gebunden:
  // "Machern" (Leipzig OR Sachsen)
  function regionTerms(place) {
    if (!place) return [];
    if (place.population && place.population >= 100000) return [];
    const strip = (s) => (s || "").replace(/^(Landkreis|Kreis|Regierungsbezirk|Stadtkreis|Verwaltungsgemeinschaft|Gemeinde)\s+/i, "").trim();
    const name = place.name.toLowerCase();
    const terms = [];
    [place.admin2, place.admin3, place.admin1].map(strip).forEach((t) => {
      if (t && t.toLowerCase() !== name && !terms.includes(t)) terms.push(t);
    });
    return terms;
  }

  function newsFeedUrl(ort, terms, zeitraum) {
    const quote = (s) => (/\s/.test(s) ? '"' + s + '"' : s);
    let q = '"' + ort + '"';
    if (terms.length) q += " (" + terms.map(quote).join(" OR ") + ")";
    q += " when:" + zeitraum;
    return "https://news.google.com/rss/search?hl=de&gl=DE&ceid=DE:de&q=" + encodeURIComponent(q);
  }

  // Wörter vor dem Ortsnamen, die zeigen, dass er als normales Wort benutzt wird
  // („von den Machern“, „neuen Machern“, „Dark-Machern“).
  const NON_PLACE_BEFORE = new Set((
    "den die der des dem das ein eine einen einem einer unsere unseren ihren seinen " +
    "neuen jungen alten echten wahren großen kleinen vielen"
  ).split(" "));

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  // 0 = Name kommt nicht vor, 1 = nur als normales Wort („von den Machern“), 2 = als Ort.
  // adjektiv: auch „Wurzener“, „Grimmaer“ zählen.
  function scanPlace(title, ort, adjektiv) {
    let found = false, m;
    const reWord = new RegExp("(?<![\\p{L}])(" + escapeRe(ort) + (adjektiv ? "(?:er)?" : "") + ")(?![\\p{L}])", "giu");
    while ((m = reWord.exec(title))) {
      found = true;
      if (title[m.index - 1] === "-") continue;                // „Dark-Machern“ → kein Ort
      if (title[m.index + m[1].length] === "-") return 2;      // „Leipzig-Trainer“ → Ort
      const before = title.slice(0, m.index).trim().split(/\s+/).pop() || "";
      const prev = before.toLowerCase().replace(/[^\p{L}]/gu, "");
      if (!NON_PLACE_BEFORE.has(prev)) return 2;               // mindestens ein echtes Vorkommen
    }
    return found ? 1 : 0;
  }

  // Ort steht gar nicht im Titel → Region-Suche hat ihn gefunden, behalten
  function mentionsPlace(title, ort) { return scanPlace(title, ort) !== 1; }

  // Über server.js: nur der eigene Server wird kontaktiert (keine Drittanbieter im Browser).
  // Nur wenn die Seite als Datei (file://) geöffnet ist, werden öffentliche CORS-Proxys
  // als Notlösung genutzt – das ist für die rein lokale Nutzung gedacht.
  async function fetchFeedItems(feedUrl, defaultSource) {
    const attempts = [];
    if (VIA_SERVER) {
      attempts.push(async () => parseRss(await (await fetchWithTimeout(api(feedUrl), 15000)).text(), defaultSource));
    } else {
      attempts.push(async () => {
        const j = await (await fetchWithTimeout("https://api.allorigins.win/get?url=" + encodeURIComponent(feedUrl), 15000)).json();
        return parseRss(j.contents, defaultSource);
      });
      attempts.push(async () => {
        const j = await (await fetchWithTimeout("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(feedUrl), 15000)).json();
        if (j.status !== "ok") throw new Error(j.message || "rss2json Fehler");
        return j.items.map((it) => Object.assign(
          normalizeItem(it.title, it.link, it.pubDate, defaultSource || it.author || "", ""),
          { description: stripHtml(it.description) }));
      });
    }

    let lastErr;
    for (const attempt of attempts) {
      try {
        const items = await attempt();
        if (items && items.length) return items;
        lastErr = new Error("Keine Artikel gefunden");
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error("Feed nicht erreichbar");
  }

  function stripHtml(s) {
    return new DOMParser().parseFromString(s || "", "text/html").body.textContent.trim();
  }

  function parseRss(xmlText, defaultSource) {
    const doc = new DOMParser().parseFromString(xmlText, "text/xml");
    if (doc.querySelector("parsererror")) throw new Error("Feed nicht lesbar");
    return Array.from(doc.querySelectorAll("item")).map((it) => {
      const get = (sel) => (it.querySelector(sel) || {}).textContent || "";
      const srcEl = it.querySelector("source");
      const item = normalizeItem(get("title"), get("link"), get("pubDate"),
        srcEl ? srcEl.textContent : (defaultSource || ""), srcEl ? srcEl.getAttribute("url") : "");
      item.description = stripHtml(get("description"));
      return item;
    });
  }

  function normalizeItem(title, link, pubDate, source, sourceUrl) {
    title = (title || "").trim();
    // Google News hängt " - Quelle" an den Titel an
    // Quellnamen können selbst Bindestriche enthalten ("LVZ - Leipziger Volkszeitung")
    const src = (source || "").trim();
    const tail = src && title.match(new RegExp("^(.*?)\\s+[-–|]\\s+" + escapeRe(src) + "$"));
    if (tail) {
      title = tail[1].trim();
    } else if (!src) {
      const m = title.match(/^(.*)\s+[-–]\s+([^-–]+)$/);
      if (m) { title = m[1].trim(); source = m[2].trim(); }
    }
    const date = new Date(pubDate);
    return {
      title: title,
      link: link,
      date: isNaN(date) ? new Date(0) : date,
      source: (source || "Unbekannte Quelle").trim(),
      sourceUrl: sourceUrl || ""
    };
  }

  const STOP = new Set((
    "aber alle allem allen aller alles also auch auf aus bei beim bereits bis bisher dabei damit dann darf darum " +
    "dass davon dein denn der des dessen die dies diese diesem diesen dieser doch dort durch eine einem einen " +
    "einer eines einige erst etwa euch fast für gegen geht gibt haben hatte hier hinter ihre ihrem ihren immer " +
    "jetzt kann kein keine können mehr mein mit nach neue neuen neuer neues nicht noch nur oder ohne schon sehr " +
    "seid sein seine sich sind soll sollen sowie über unter viel vom von vor wann war waren warum was weil " +
    "weiter wenn werden wie wieder will wird wo zum zur zwei drei heute morgen gestern live ticker news " +
    "aktuell aktuelle video fotos bilder stadt region woche jahr jahre jahren tage update"
  ).split(" "));

  function tokens(title, ortTokens) {
    const words = title.toLowerCase().normalize("NFC").split(/[^a-zäöüß0-9]+/);
    const set = new Set();
    for (const w of words) {
      if (w.length < 4 || STOP.has(w) || ortTokens.has(w) || /^\d+$/.test(w)) continue;
      set.add(w.slice(0, 6)); // grober Wortstamm: "Bürgermeister" ≈ "Bürgermeisterin"
    }
    return set;
  }

  function similar(a, b) {
    let shared = 0;
    for (const t of a) if (b.has(t)) shared++;
    const min = Math.min(a.size, b.size);
    return shared >= 2 && min > 0 && shared / min >= 0.4;
  }

  function clusterStories(items, ort) {
    const ortTokens = new Set(ort.toLowerCase().split(/[^a-zäöüß0-9]+/).filter(Boolean));
    const clusters = [];
    items.forEach((item, idx) => {
      item.rank = idx;
      item.tokens = tokens(item.title, ortTokens);
      const hit = clusters.find((c) => c.items.some((o) => similar(o.tokens, item.tokens)));
      if (hit) hit.items.push(item);
      else clusters.push({ items: [item] });
    });

    clusters.forEach((c) => {
      // pro Quelle nur ein Artikel
      const seen = new Set();
      c.items = c.items.filter((it) => {
        const k = isLvz(it.source) ? "lvz" : it.source.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      c.lead = c.items[0];
      c.sources = c.items.length;
      c.newest = new Date(Math.max.apply(null, c.items.map((i) => i.date.getTime())));
    });

    clusters.sort((a, b) =>
      b.sources - a.sources || a.lead.rank - b.lead.rank || b.newest - a.newest);
    return clusters;
  }

  // ---------- Kontext: LVZ-Region oder irgendwo sonst ----------
  // In der LVZ-Region (Leipzig, Muldental, Nordsachsen …) ist die LVZ die beste Quelle:
  // ihre Lokalfeeds fließen in „Aus <Ort>“ und „Im Umkreis“ ein und haben Vorrang.
  // Überall sonst zählen nur frei zugängliche Quellen (Google News), die Nachbarstädte
  // kommen dann aus Wikidata.

  const isLvz = (source) => /^lvz\b|leipziger volkszeitung/i.test(source || "");

  async function getContext(ort, placePromise) {
    let place = null;
    try { place = await placePromise; } catch (e) { /* ohne Geodaten weiter */ }
    const ressort = lvzRessort(ort, place);
    if (ressort) {
      return { place, lvz: true, ressort, orte: umkreisOrte(ort, place), region: "(Sachsen OR Leipzig)" };
    }
    let orte = [];
    try { orte = await wikidataUmkreis(ort, place); } catch (e) { orte = []; }
    const strip = (s) => (s || "").replace(/^(Landkreis|Kreis)\s+/i, "").trim();
    const terms = place ? [place.admin1, strip(place.admin2)].filter((t, i, a) => t && a.indexOf(t) === i) : [];
    const region = terms.length ? "(" + terms.map((t) => (/\s/.test(t) ? '"' + t + '"' : t)).join(" OR ") + ")" : "";
    return { place, lvz: false, ressort: null, orte, region };
  }

  // Städte im Umkreis aus Wikidata (alle Orte mit Stadtrecht, nach Einwohnern).
  // Großstädte ab UMKREIS_MAX_EINW werden ausgelassen, sonst überfluten sie alles.
  async function wikidataUmkreis(ort, place) {
    if (!place) return [];
    const km = CFG.UMKREIS_KM || 50;
    const lat = place.latitude.toFixed(2), lon = place.longitude.toFixed(2);
    const q =
      'SELECT ?p (SAMPLE(?n) AS ?name) (MAX(?pop) AS ?einw) (SAMPLE(?coord) AS ?c) WHERE { ' +
      "SERVICE wikibase:around { ?p wdt:P625 ?coord. " +
      'bd:serviceParam wikibase:center "Point(' + lon + " " + lat + ')"^^geo:wktLiteral. ' +
      'bd:serviceParam wikibase:radius "' + km + '". } ' +
      "?p wdt:P31 wd:Q42744322; wdt:P1082 ?pop. " +
      '?p rdfs:label ?n FILTER(lang(?n)="de") } GROUP BY ?p ORDER BY DESC(?einw) LIMIT 60';
    const url = "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q);
    const j = await (await fetchWithTimeout(api(url), 45000)).json();
    const max = CFG.UMKREIS_MAX_EINW || 200000;
    const self = [ort.toLowerCase(), place.name.toLowerCase()];
    const seen = new Set();
    return j.results.bindings
      .map((b) => {
        const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.c.value);
        // „Forst (Lausitz)“ → „Forst“, „Lübbenau/Spreewald“ → „Lübbenau“
        const name = b.name.value.replace(/\s*\(.*\)$/, "").split("/")[0].trim();
        return m && { name, einw: Number(b.einw.value), km: distKm([place.latitude, place.longitude], [+m[2], +m[1]]) };
      })
      .filter((o) => o && o.einw < max && !self.includes(o.name.toLowerCase()) && !seen.has(o.name) && seen.add(o.name))
      .slice(0, 32)
      .sort((a, b) => a.km - b.km);
  }

  // Frisches zuerst (≤ 2 Tage, ≤ 7 Tage, älter), dann mehr Quellen, dann LVZ, dann neuer, dann näher.
  function rankClusters(clusters, preferLvz) {
    const now = Date.now();
    const bucket = (c) => { const d = (now - c.newest) / 864e5; return d <= 2 ? 0 : d <= 7 ? 1 : 2; };
    const lvz = (c) => (preferLvz && c.items.some((i) => isLvz(i.source)) ? 0 : 1);
    if (preferLvz) clusters.forEach((c) => { c.lead = c.items.find((i) => isLvz(i.source)) || c.lead; });
    const day = (d) => Math.floor(d.getTime() / 864e5);
    return clusters.sort((a, b) =>
      bucket(a) - bucket(b) || b.sources - a.sources || lvz(a) - lvz(b) ||
      day(b.newest) - day(a.newest) || (a.lead.km || 999) - (b.lead.km || 999));
  }

  // ---------- Aus <Ort> ----------

  async function loadNews(ort, ctxPromise, lvzPromise) {
    const el = $("news");
    el.innerHTML = '<p class="muted">Lade Nachrichten …</p>';
    const count = Math.max(3, Math.min(5, CFG.NEWS_COUNT));
    const ctx = await ctxPromise;
    const terms = regionTerms(ctx.place);
    const lvzOwn = ctx.lvz ? (await lvzPromise).filter((it) => it.mentions) : [];
    // Bei kleinen Orten gibt es selten täglich Meldungen → Zeitraum schrittweise erweitern
    const zeitraeume = [CFG.NEWS_ZEITRAUM, "7d", "30d"].filter((z, i, a) => a.indexOf(z) === i);
    let clusters = [], used = zeitraeume[0], lastErr = null;
    for (const z of zeitraeume) {
      used = z;
      let google = [];
      try {
        google = (await fetchFeedItems(newsFeedUrl(ort, terms, z))).filter((it) => mentionsPlace(it.title, ort));
        lastErr = null;
      } catch (e) { lastErr = e; }
      clusters = rankClusters(clusterStories(lvzOwn.concat(google), ort), ctx.lvz);
      if (clusters.length >= count) break;
    }
    if (!clusters.length && lastErr) {
      el.innerHTML =
        '<div class="card"><p class="error">Nachrichten konnten nicht geladen werden: ' + esc(lastErr.message) + "</p>" +
        '<p class="muted small" style="margin-top:.5rem">Tipp: Starte die Seite über <code>node server.js</code>.</p></div>';
      return [];
    }
    const shown = clusters.slice(0, count);
    renderNews(el, shown, "Keine Meldungen zu " + ort + " in den letzten " + zeitraumText(used) + ".");
    $("newsHint").textContent = "Zeitraum: letzte " + zeitraumText(used) +
      " · Quellen: " + (ctx.lvz ? "LVZ + Google News" : "Google News (frei zugänglich)") + ".";
    return shown;
  }

  // ---------- Im Umkreis ----------
  // Google News: ein Abruf je 8 Nachbarorte, parallel. Es zählen nur Meldungen,
  // deren Überschrift einen der Orte nennt. In der LVZ-Region kommen die
  // LVZ-Lokalmeldungen aus den Nachbarressorts dazu.

  async function loadUmkreis(ort, ctxPromise, ownPromise, lvzPromise) {
    const el = $("umkreis");
    el.innerHTML = '<p class="muted">Lade Umkreis …</p>';
    $("umkreisKm").textContent = CFG.UMKREIS_KM || 50;
    const ctx = await ctxPromise;
    const orte = ctx.orte;
    const lvzUm = ctx.lvz ? (await lvzPromise).filter((it) => !it.mentions) : [];
    if (!orte.length && !lvzUm.length) {
      el.innerHTML = '<p class="muted">Keine Nachbarorte gefunden.</p>';
      $("umkreisHint").textContent = "";
      return;
    }

    const count = CFG.UMKREIS_COUNT || 6;
    const chunks = [];
    for (let i = 0; i < orte.length; i += 8) chunks.push(orte.slice(i, i + 8));
    const url = (names, z) => "https://news.google.com/rss/search?hl=de&gl=DE&ceid=DE:de&q=" + encodeURIComponent(
      "(" + names.map((n) => '"' + n + '"').join(" OR ") + ")" + (ctx.region ? " " + ctx.region : "") + " when:" + z);

    const own = await ownPromise;
    const ownLinks = new Set(own.flatMap((c) => c.items.map((i) => i.link)));
    let clusters = [], used = CFG.NEWS_ZEITRAUM;
    for (const z of [CFG.NEWS_ZEITRAUM, "7d"].filter((v, i, a) => a.indexOf(v) === i)) {
      used = z;
      const results = await Promise.allSettled(chunks.map((c) => fetchFeedItems(url(c.map((o) => o.name), z))));
      const seen = new Set(), items = [];
      results.forEach((r) => (r.status === "fulfilled" ? r.value : []).forEach((it) => {
        const key = it.link + "|" + it.title.toLowerCase();
        if (seen.has(key) || scanPlace(it.title, ort) === 2) return; // Ort selbst steht in der Spalte davor
        const hit = matchUmkreis(it.title, orte);
        if (!hit) return;
        seen.add(key);
        it.ort = hit.name; it.km = hit.km;
        items.push(it);
      }));
      clusters = clusterStories(lvzUm.concat(items), "")
        .filter((c) => !c.items.some((i) => ownLinks.has(i.link)));
      if (clusters.length >= count) break;
      if (chunks.length && results.every((r) => r.status === "rejected")) break;
    }
    renderNews(el, rankClusters(clusters, ctx.lvz).slice(0, count), "Keine Meldungen aus dem Umkreis gefunden.");
    const ohne = ctx.lvz ? (CFG.UMKREIS_OHNE || []) : [];
    $("umkreisHint").textContent = "Zeitraum: letzte " + zeitraumText(used) + " · " + orte.length + " Orte bis " +
      (CFG.UMKREIS_KM || 50) + " km" + (ohne.length ? " (ohne " + ohne.join(", ") + ")" : "") +
      (ctx.lvz ? " · mit LVZ-Lokalteil" : "") + ".";
  }

  function zeitraumText(z) {
    const n = parseInt(z, 10);
    if (/h$/.test(z)) return n + " Stunden";
    return n === 1 ? "24 Stunden" : n + " Tage";
  }

  function renderNews(el, clusters, emptyText) {
    if (!clusters.length) {
      el.innerHTML = '<p class="muted">' + esc(emptyText || "Keine aktuellen Meldungen gefunden.") + "</p>";
      return;
    }
    el.innerHTML = clusters.map((c, i) => {
      const lead = c.lead;
      const badge = (lead.ort ? '<span class="ortbadge">' + esc(lead.ort + kmText(lead.km)) + "</span>" : "") +
        (c.sources > 1 ? '<span class="badge">' + c.sources + " Quellen</span>" : "");
      const rest = c.items.filter((it) => it !== lead);
      const others = rest.length
        ? '<p class="also">Auch berichtet:</p><ul class="sources">' + rest.map((it) =>
            '<li><span class="src">' + esc(it.source) + '</span><a href="' + esc(safeUrl(it.link)) +
            '" target="_blank" rel="noopener">' + esc(it.title) + "</a></li>").join("") + "</ul>"
        : "";
      return (
        '<article class="story card' + (i === 0 ? " lead" : "") + '">' +
          '<div class="meta">' + badge + "<span>" + esc(lead.source) + "</span><span>·</span><span>" +
            esc(relTime(c.newest)) + "</span></div>" +
          '<h3><a href="' + esc(safeUrl(lead.link)) + '" target="_blank" rel="noopener">' + esc(lead.title) + "</a></h3>" +
          others +
        "</article>"
      );
    }).join("");
  }

  // ---------- LVZ-Lokalfeeds ----------
  // Aus urheberrechtlichen Gründen werden nur Überschrift und Link angezeigt
  // (kein Teaser-Text, keine Bilder). Der Teaser wird nur intern genutzt, um
  // Meldungen zum Ort zu erkennen.

  // Ressort des Ortes selbst (aus CFG.ORTE, sonst über den Landkreis)
  function lvzRessort(ort, place) {
    const self = findOrt(ort) || (place && findOrt(place.name));
    if (self) return self.lvz;
    const kreise = CFG.LVZ_KREISE || {};
    for (const k of place ? [place.admin2, place.admin3] : []) {
      if (k && kreise[k.toLowerCase()]) return kreise[k.toLowerCase()];
    }
    return null;
  }

  // Alle Lokalressorts im Umkreis laden. mentions: 2 = Ort im Titel, 1 = nur im Teaser, 0 = Umkreis.
  async function loadLvzItems(ort, ctxPromise) {
    const ctx = await ctxPromise;
    if (!ctx.lvz) return [];
    const ressorts = [ctx.ressort].concat(ctx.orte.map((o) => o.lvz)).filter((r, i, a) => r && a.indexOf(r) === i);
    const results = await Promise.allSettled(ressorts.map((r) =>
      fetchFeedItems("https://www.lvz.de/arc/outboundfeeds/rss/category/lokales/" + r + "/", "LVZ")));
    const ohne = (CFG.UMKREIS_OHNE || []).filter((o) => o.toLowerCase() !== ort.toLowerCase());
    const seen = new Set(), items = [];
    results.forEach((r) => (r.status === "fulfilled" ? r.value : []).forEach((it) => {
      if (seen.has(it.link)) return;
      seen.add(it.link);
      it.mentions = scanPlace(it.title, ort, true) === 2 ? 2 : scanPlace(it.description || "", ort, true) === 2 ? 1 : 0;
      if (!it.mentions) {
        const hit = matchUmkreis(it.title, ctx.orte);
        if (hit) { it.ort = hit.name; it.km = hit.km; }
        // Großstadt-Meldungen („Staus in Leipzig“) gehören nicht in den Umkreis
        else if (ohne.some((o) => scanPlace(it.title, o, true) === 2)) return;
      }
      items.push(it);
    }));
    return items;
  }

  // ---------- Start ----------

  function load(ort) {
    renderHeader(ort);
    const placePromise = geocode(ort);
    placePromise.catch(() => {}); // Fehler wird in loadWeather behandelt
    loadWeather(placePromise);
    const ctx = getContext(ort, placePromise);
    const lvz = loadLvzItems(ort, ctx).catch(() => []);
    const own = loadNews(ort, ctx, lvz).catch(() => []);
    loadUmkreis(ort, ctx, own, lvz).catch((e) => {
      $("umkreis").innerHTML = '<p class="error">Umkreis konnte nicht geladen werden: ' + esc(e.message) + "</p>";
    });
    $("updated").textContent = "Stand: " + new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  }

  // Ortswechsel ist die Ausnahme: Formular erst nach Klick auf „Ort ändern“
  $("ortToggle").addEventListener("click", () => {
    const form = $("ortForm");
    form.hidden = !form.hidden;
    $("ortToggle").setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) $("ortInput").focus();
  });

  function switchOrt(ort) {
    setOrt(ort);
    $("ortForm").hidden = true;
    $("ortToggle").setAttribute("aria-expanded", "false");
    load(ort);
  }

  $("ortForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const ort = $("ortInput").value.trim();
    if (ort) switchOrt(ort);
  });

  $("ortHome").addEventListener("click", (e) => {
    e.preventDefault();
    switchOrt(CFG.DEFAULT_ORT);
  });

  // ---------- Helikopterschwan ----------
  // Der Hals dreht sich in 3D um den Halsansatz; gezeichnet wird die Parallelprojektion
  // auf die Bildebene (2×2-Matrix), bei jedem Frame neu berechnet – auch während er schwimmt.
  // Mehrere Achsen: die Drehungen werden hintereinander ausgeführt.
  // Genau eine Achse: sie lässt sich um NEIGUNG Grad anwinkeln.
  // Achsen: ?schwan=… in der Adresse > Knöpfe (im Browser gespeichert) > config.js
  const SWAN_KEY = "regionews.schwan";
  function swanAxes() {
    const param = new URLSearchParams(location.search).get("schwan");
    if (param !== null) return param.toLowerCase();
    let saved = null;
    try { saved = localStorage.getItem(SWAN_KEY); } catch (e) { /* privater Modus */ }
    return (saved !== null ? saved : String((CFG.SCHWAN || {}).ACHSEN ?? "z")).toLowerCase();
  }

  const TILT_KEY = "regionews.schwanNeigung";
  function swanTilt() {
    let saved = null;
    try { saved = localStorage.getItem(TILT_KEY); } catch (e) { /* privater Modus */ }
    const cfg = CFG.SCHWAN || {};
    const v = Number(saved !== null ? saved : cfg.NEIGUNG ?? cfg.Z_NEIGUNG ?? 0);
    return Math.max(0, Math.min(85, isFinite(v) ? v : 0));
  }

  const AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  // Achse um deg anwinkeln: z kippt nach hinten, y und x zum Betrachter hin
  function tiltedAxis(a, deg) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return a === "z" ? [0, s, c] : a === "y" ? [0, c, s] : [c, 0, s];
  }
  // Drehmatrix um Einheitsvektor n (Rodrigues)
  function rot(n, th) {
    const [x, y, z] = n, c = Math.cos(th), s = Math.sin(th), k = 1 - c;
    return [[c + k * x * x, k * x * y - s * z, k * x * z + s * y],
            [k * x * y + s * z, c + k * y * y, k * y * z - s * x],
            [k * x * z - s * y, k * y * z + s * x, c + k * z * z]];
  }
  const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));

  let swanFrame = 0;
  function setupHeliSwan(achsen) {
    const neck = document.querySelector(".heli-neck");
    if (!neck) return;
    const cfg = CFG.SCHWAN || {};
    const list = ["x", "y", "z"].filter((a) => achsen.includes(a));
    const single = list.length === 1;
    const tilt = single ? swanTilt() : 0;
    const axes = list.map((a) => (single ? tiltedAxis(a, tilt) : AXIS[a]));

    document.querySelectorAll("[data-achse]").forEach((b) =>
      b.setAttribute("aria-pressed", String(list.includes(b.dataset.achse))));
    const range = $("swanTilt");
    if (range) {
      range.value = swanTilt();
      range.disabled = !single;
      range.title = single ? "Neigung der " + list[0] + "-Achse" : "Neigung nur bei genau einer Achse";
      $("swanTiltOut").textContent = single ? swanTilt() + "°" : "–";
    }

    // Rotorscheibe = Drehebene der einzigen Achse, projiziert als Ellipse
    const disk = document.querySelector(".heli-disk");
    if (disk) {
      if (single) {
        const [nx, ny, nz] = axes[0];
        const ry = 21 * Math.abs(nz);
        disk.setAttribute("ry", ry.toFixed(2));
        disk.setAttribute("transform", "rotate(" + (Math.atan2(-nx, ny) * 180 / Math.PI).toFixed(1) + ")");
        disk.style.display = ry < 0.8 ? "none" : "";
      } else {
        disk.style.display = "none";
      }
    }
    const tiltEl = document.querySelector(".heli-tilt");
    if (tiltEl) tiltEl.removeAttribute("transform");

    cancelAnimationFrame(swanFrame);
    neck.querySelectorAll("animateTransform").forEach((a) => a.remove());
    if (!axes.length) { neck.removeAttribute("transform"); return; }
    const period = Math.max(0.1, Number(cfg.UMDREHUNG_S) || 0.9) * 1000;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = (now) => {
      if (document.documentElement.dataset.theme === "barock" || still) {
        const th = still ? 0 : (now % period) / period * 2 * Math.PI;
        let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
        axes.forEach((n) => { R = mul(R, rot(n, th)); });
        neck.setAttribute("transform", "matrix(" + [R[0][0], R[1][0], R[0][1], R[1][1]].map((v) => v.toFixed(4)).join(" ") + " 0 0)");
      }
      if (!still) swanFrame = requestAnimationFrame(draw);
    };
    swanFrame = requestAnimationFrame(draw);
  }

  document.querySelectorAll("[data-achse]").forEach((b) => b.addEventListener("click", () => {
    const now = swanAxes(), a = b.dataset.achse;
    const next = ["x", "y", "z"].filter((k) => (k === a ? !now.includes(k) : now.includes(k))).join("");
    try { localStorage.setItem(SWAN_KEY, next); } catch (e) { /* egal */ }
    // ein ?schwan=… in der Adresse würde die Knöpfe überstimmen → entfernen
    const url = new URL(location.href);
    if (url.searchParams.has("schwan")) { url.searchParams.delete("schwan"); history.replaceState(null, "", url); }
    setupHeliSwan(next);
  }));

  $("swanTilt").addEventListener("input", (e) => {
    try { localStorage.setItem(TILT_KEY, e.target.value); } catch (err) { /* egal */ }
    setupHeliSwan(swanAxes());
  });

  setupHeliSwan(swanAxes());
  load(getOrt());
})();
