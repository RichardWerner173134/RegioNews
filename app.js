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

  // ---------- Entfernung ----------

  function distKm(a, b) {
    const rad = (x) => x * Math.PI / 180;
    const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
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
    const data = await (await fetchWithTimeout((url))).json();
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
      const w = await (await fetchWithTimeout(("https://api.open-meteo.com/v1/forecast?" + params))).json();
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

  // ---------- Ortsnamen im Text erkennen ----------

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
      // pro Quelle nur ein Artikel; direkt geladene vor Google-News-Kopien
      c.items.sort((x, y) => (x.google ? 1 : 0) - (y.google ? 1 : 0));
      const seen = new Set();
      c.items = c.items.filter((it) => {
        const k = it.source.toLowerCase();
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

  // ---------- Nachrichtenquellen ----------
  // Alle Feeds laufen über proxy.php auf dem eigenen Webserver (keine CORS-Probleme, 10 Min. Zwischenspeicher).
  // Angezeigt werden nur Überschrift und Link; Teaser und Schlagworte dienen nur der Ortserkennung.

  async function holen(url) {
    return (await fetchWithTimeout("proxy.php?url=" + encodeURIComponent(url), 15000)).text();
  }

  function xml(text) {
    const doc = new DOMParser().parseFromString(text, "text/xml");
    if (doc.querySelector("parsererror")) throw new Error("Feed nicht lesbar");
    return doc;
  }

  function datum(s) {
    const d = new Date(s);
    return isNaN(d) ? new Date(0) : d;
  }

  function quellName(s) {
    if (/^lvz\b|leipziger volkszeitung/i.test(s)) return "LVZ";
    if (/^mdr/i.test(s)) return "MDR";
    return s;
  }

  // RSS: MDR und Google News (Google hängt „ - Quelle“ an den Titel und nennt die Quelle in <source>)
  async function rss(url, quelle) {
    return Array.from(xml(await holen(url)).querySelectorAll("item")).map((it) => {
      const get = (sel) => ((it.querySelector(sel) || {}).textContent || "").trim();
      const src = get("source");
      let title = get("title");
      if (src && title.endsWith(" - " + src)) title = title.slice(0, -(src.length + 3)).trim();
      return {
        title, link: get("link"), date: datum(get("pubDate")),
        source: src ? quellName(src) : quelle,
        description: src ? "" : get("description").replace(/<[^>]*>/g, " "),
        google: !!src
      };
    });
  }

  // LVZ-News-Sitemap: die rund 100 neuesten Artikel, mit Schlagworten
  async function lvz(url) {
    return Array.from(xml(await holen(url)).getElementsByTagNameNS("*", "url")).map((u) => {
      const tag = (name) => ((u.getElementsByTagNameNS("*", name)[0] || {}).textContent || "").trim();
      return { title: tag("title"), link: tag("loc"), date: datum(tag("publication_date")), source: "LVZ", description: tag("keywords") };
    });
  }

  // tagesschau: Regionalmeldungen aller ARD-Sender für ein Bundesland
  // Amtlicher Gemeindeschlüssel (Bundesland) → Regionsnummer der tagesschau-API
  const TS_REGION = { 1: 15, 2: 6, 3: 9, 4: 5, 5: 10, 6: 7, 7: 11, 8: 1, 9: 2, 10: 12, 11: 3, 12: 4, 13: 8, 14: 13, 15: 14, 16: 16 };
  const SENDER = { "mdr.de": "MDR", "rbb24.de": "rbb24", "ndr.de": "NDR", "br.de": "BR", "swr.de": "SWR",
    "wdr.de": "WDR", "www1.wdr.de": "WDR", "hessenschau.de": "hessenschau", "sr.de": "SR",
    "butenunbinnen.de": "buten un binnen", "tagesschau.de": "tagesschau" };

  async function tagesschau(region) {
    const j = JSON.parse(await holen(CFG.QUELLEN.TAGESSCHAU + region));
    return (j.news || []).map((n) => {
      const link = n.shareURL || n.detailsweb || "";
      let sender = "tagesschau";
      try { const h = new URL(link).hostname.replace(/^www\./, ""); sender = SENDER[h] || h; } catch (e) { /* bleibt tagesschau */ }
      const extra = [n.topline, n.firstSentence].concat((n.geotags || []).map((g) => g.tag), (n.tags || []).map((t) => t.tag));
      return { title: (n.title || "").trim(), link, date: datum(n.date), source: sender, description: extra.filter(Boolean).join(" · ") };
    });
  }

  // Google News: Volltextsuche nach dem Ort. Kleine Orte heißen oft wie normale Wörter („Machern“),
  // deshalb an die Region gebunden: "Machern" (Leipzig OR Sachsen)
  function googleUrl(name, place) {
    const strip = (s) => (s || "").replace(/^(Landkreis|Kreis|Stadtkreis|Regierungsbezirk)\s+/i, "").trim();
    const region = place.population >= 100000 ? [] :
      [place.admin2, place.admin1].map(strip).filter((t, i, arr) => t && t !== name && arr.indexOf(t) === i);
    const quote = (s) => (/\s/.test(s) ? "\"" + s + "\"" : s);
    const q = "\"" + name + "\"" + (region.length ? " (" + region.map(quote).join(" OR ") + ")" : "") +
      " when:" + (CFG.MAX_ALTER_TAGE || 30) + "d";
    return "https://news.google.com/rss/search?hl=de&gl=DE&ceid=DE:de&q=" + encodeURIComponent(q);
  }

  // Alle Quellen parallel laden. Liefert die Artikel und die Namen nicht erreichbarer Quellen.
  async function loadArticles(laender, name, place) {
    const Q = CFG.QUELLEN;
    const jobs = [["LVZ", lvz(Q.LVZ_SITEMAP)], ["Google News", rss(googleUrl(name, place), "Google News")]]
      .concat(Q.MDR.map((u) => ["MDR", rss(u, "MDR")]))
      .concat(laender.filter((l) => TS_REGION[l]).map((l) => ["tagesschau", tagesschau(TS_REGION[l])]));
    const results = await Promise.allSettled(jobs.map((j) => j[1]));
    const ok = {}, seen = new Set(), items = [];
    const minDate = Date.now() - (CFG.MAX_ALTER_TAGE || 30) * 864e5;
    results.forEach((r, i) => {
      const quelle = jobs[i][0];
      ok[quelle] = ok[quelle] || r.status === "fulfilled";
      (r.status === "fulfilled" ? r.value : []).forEach((it) => {
        if (!it.title || !it.link || seen.has(it.link) || it.date.getTime() < minDate) return;
        if (it.source === "MDR" && /^(Sachsen|Region\s.+)$/.test(it.title)) return; // Rubrik-Einträge
        seen.add(it.link);
        items.push(it);
      });
    });
    return { items, fehlt: Object.keys(ok).filter((k) => !ok[k]) };
  }

  // ---------- Orte ----------
  // Alle Gemeinden Deutschlands aus orte.js. „Werder (Havel)“ wird als „Werder“ gesucht.

  let ORTE = null;
  function alleOrte() {
    if (!ORTE) {
      ORTE = (window.REGIONEWS_ORTE || "").trim().split("\n").map((line) => {
        const [name, lat, lon, land] = line.split("|");
        return { name, such: name.replace(/\s*\(.*\)$/, "").split("/")[0].trim(), lat: +lat, lon: +lon, land: +land };
      }).filter((o) => o.such.length >= 3);
    }
    return ORTE;
  }

  const grundform = (s) => s.replace(/\s*\(.*\)$/, "").split("/")[0].trim();

  // Nachschlagetabelle: kleingeschriebener Suchname → true
  let NAMEN = null;
  function namen() {
    if (!NAMEN) { NAMEN = new Set(); alleOrte().forEach((o) => NAMEN.add(o.such.toLowerCase())); }
    return NAMEN;
  }

  // Alle Gemeindenamen in einem Text, in Reihenfolge des Auftretens.
  // Erkennt Mehrwort-Namen („Bad Düben“), Bindestrich-Teile („Potsdam-Golm“) und Adjektive („Wurzener“).
  // Stehen zwei Ortsnamen direkt hintereinander („Werder Bremen“), zählt nur der zweite.
  function orteImText(text, extra) {
    const set = namen();
    const has = (s) => set.has(s) || s === extra;
    const words = text.match(/\p{L}+(?:-\p{L}+)*/gu) || [];
    const found = [];
    for (let i = 0; i < words.length; i++) {
      let hit = null, len = 1;
      for (let n = 4; n >= 2 && !hit; n--) {                 // längste Mehrwort-Namen zuerst
        const g = words.slice(i, i + n).join(" ").toLowerCase();
        if (i + n <= words.length && has(g)) { hit = g; len = n; }
      }
      if (!hit) {
        const w = words[i].toLowerCase();
        const kandidaten = [w].concat(w.includes("-") ? w.split("-") : []);
        for (const k of kandidaten) {
          if (has(k)) { hit = k; break; }
          if (k.length > 5 && k.endsWith("er") && has(k.slice(0, -2))) { hit = k.slice(0, -2); break; }
        }
      }
      if (!hit || !/^\p{Lu}/u.test(words[i])) continue;        // Ortsnamen beginnen groß
      found.push({ name: hit, pos: i, len });
      i += len - 1;
    }
    return found
      .filter((f, k) => !(found[k + 1] && found[k + 1].pos === f.pos + f.len))   // „Werder Bremen“ → Bremen
      .map((f) => f.name)
      .filter((name, k, arr) => arr.indexOf(name) === k && scanPlace(text, name, true) === 2);
  }

  // Mittelpunkt, Bundesland und alle Gemeinden im Umkreis (ohne den Ort selbst), nächste zuerst.
  function umkreis(ort, place) {
    const center = [place.latitude, place.longitude];
    const selbst = [grundform(ort).toLowerCase(), grundform(place.name).toLowerCase()];
    const best = new Map();
    let land = null, landKm = Infinity;
    alleOrte().forEach((o) => {
      const km = distKm(center, [o.lat, o.lon]);
      if (km < landKm) { landKm = km; land = o.land; }
      if (km > (CFG.UMKREIS_KM || 50) || selbst.includes(o.such.toLowerCase())) return;
      const vorher = best.get(o.such);
      if (!vorher || km < vorher.km) best.set(o.such, { name: o.such, km, land: o.land });
    });
    const orte = [...best.values()].sort((a, b) => a.km - b.km);
    const laender = [...new Set([land].concat(orte.map((o) => o.land)).filter(Boolean))];
    return { orte, laender };
  }

  // ---------- Einsortieren: nach Orten im Artikel ----------

  async function loadNewsAll(ort, placePromise) {
    const own = $("news"), um = $("umkreis");
    own.innerHTML = '<p class="muted">Lade Nachrichten …</p>';
    um.innerHTML = '<p class="muted">Lade Umkreis …</p>';
    $("umkreisKm").textContent = CFG.UMKREIS_KM || 50;
    let place;
    try { place = await placePromise; }
    catch (e) {
      own.innerHTML = um.innerHTML = '<p class="error">' + esc(e.message) + "</p>";
      return;
    }
    const { orte, laender } = umkreis(ort, place);
    const name = grundform(ort);
    const { items, fehlt } = await loadArticles(laender, name, place);

    // Zuordnung: Orte aus der Überschrift; nur wenn dort keiner steht, aus Teaser und Schlagworten.
    // Gewählter Ort genannt → links. Sonst nächster genannter Ort im Umkreis → rechts. Sonst weg.
    const eigen = name.toLowerCase();
    const imUmkreis = new Map(orte.map((o) => [o.name.toLowerCase(), o]));
    const links = [], rechts = [];
    items.sort((a, b) => b.date - a.date).forEach((it) => {
      let genannt = orteImText(it.title, eigen);
      if (!genannt.length) genannt = orteImText(it.description || "", eigen);
      if (genannt.includes(eigen)) { links.push(it); return; }
      // Google hat den Ort im Artikeltext gefunden – nur „von den Machern …“ in der Überschrift zählt nicht
      if (it.google) { if (scanPlace(it.title, name, true) !== 1) links.push(it); return; }
      const hit = genannt.map((n) => imUmkreis.get(n)).filter(Boolean).sort((x, y) => x.km - y.km)[0];
      if (hit) { it.ort = hit.name; it.km = hit.km; rechts.push(it); }
    });

    const cluster = (list, ortName) => clusterStories(list, ortName).sort((a, b) => b.newest - a.newest);
    const quellen = "LVZ, MDR, tagesschau, Google News";
    const warnung = fehlt.length ? " · nicht erreichbar: " + fehlt.join(", ") : "";
    const zeit = "letzte " + (CFG.MAX_ALTER_TAGE || 30) + " Tage";

    renderNews(own, cluster(links, name).slice(0, CFG.ORT_COUNT || 6),
      "Derzeit keine Meldungen über " + name + " in " + quellen + ".");
    $("newsHint").textContent = "Artikel, die " + name + " nennen · " + quellen + " · " + zeit + warnung;

    renderNews(um, cluster(rechts, "").slice(0, CFG.UMKREIS_COUNT || 8),
      "Keine Meldungen aus dem Umkreis gefunden.");
    $("umkreisHint").textContent = "Artikel, die einen von " + orte.length + " Orten bis " +
      (CFG.UMKREIS_KM || 50) + " km nennen · " + quellen + warnung;
  }

  function renderNews(el, clusters, emptyText) {
    if (!clusters.length) {
      el.innerHTML = '<p class="muted">' + esc(emptyText) + "</p>";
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

  // ---------- Start ----------

  function load(ort) {
    renderHeader(ort);
    const placePromise = geocode(ort);
    placePromise.catch(() => {}); // Fehler wird in loadWeather/loadNewsAll angezeigt
    loadWeather(placePromise);
    loadNewsAll(ort, placePromise).catch((e) => {
      $("news").innerHTML = '<p class="error">Nachrichten konnten nicht geladen werden: ' + esc(e.message) + "</p>";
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
