// Einstellungen für RegioNews
window.REGIONEWS_CONFIG = {
  // Standard-Ort. Ein anderer Ort gilt nur vorübergehend (?ort=… bzw. „Ort ändern“).
  DEFAULT_ORT: "Machern",
  // Umkreis für „Im Umkreis“ und die LVZ-Lokalfeeds (km, Luftlinie)
  UMKREIS_KM: 50,
  // Orte, die im Umkreis NICHT mitgesucht werden (Großstadt-Meldungen würden alles überfluten)
  UMKREIS_OHNE: ["Leipzig"],
  // Außerhalb der LVZ-Region: Städte ab so vielen Einwohnern im Umkreis auslassen
  UMKREIS_MAX_EINW: 200000,

  // Meldungen direkt aus dem Ort (3–5)
  NEWS_COUNT: 4,
  // Meldungen aus dem Umkreis
  UMKREIS_COUNT: 6,
  // Wie weit zurück Nachrichten gesucht werden (Google-News-Syntax: 1d, 2d, 7d …)
  NEWS_ZEITRAUM: "2d",
  // Tage Wetterprognose (ab morgen)
  FORECAST_DAYS: 5,

  // Der Barock-Schwan mit Helikopterhals (der war schon immer so).
  // ACHSEN: beliebige Kombination aus "x" (Überschlag), "y" (Helikopter, um die senkrechte Achse)
  //         und "z" (Propeller, im Kreis). Beispiele: "z", "y", "xy", "xyz". Leer = Hals steht still.
  // UMDREHUNG_S: Sekunden pro Umdrehung.
  // NEIGUNG: nur wenn genau EINE Achse gewählt ist – diese Achse wird um so viele Grad angewinkelt (0–85).
  // Zum Ausprobieren ohne Bearbeiten: ?schwan=xyz an die Adresse hängen.
  SCHWAN: { ACHSEN: "z", UMDREHUNG_S: 0.9, NEIGUNG: 60 },

  // Orte der Region: Name → [Breite, Länge, LVZ-Lokalressort oder null]
  // Feed: https://www.lvz.de/arc/outboundfeeds/rss/category/lokales/<ressort>/
  ORTE: {
    "Leipzig":       [51.340, 12.375, "leipzig"],
    // Landkreis Leipzig – Wurzener Land
    "Machern":       [51.367, 12.633, "leipzig-lk/wurzen"],
    "Wurzen":        [51.371, 12.739, "leipzig-lk/wurzen"],
    "Brandis":       [51.336, 12.610, "leipzig-lk/wurzen"],
    "Borsdorf":      [51.350, 12.533, "leipzig-lk/wurzen"],
    "Bennewitz":     [51.361, 12.714, "leipzig-lk/wurzen"],
    "Thallwitz":     [51.433, 12.683, "leipzig-lk/wurzen"],
    "Lossatal":      [51.400, 12.830, "leipzig-lk/wurzen"],
    "Trebsen":       [51.289, 12.755, "leipzig-lk/wurzen"],
    // Muldental
    "Grimma":        [51.234, 12.720, "leipzig-lk/grimma"],
    "Naunhof":       [51.288, 12.577, "leipzig-lk/grimma"],
    "Parthenstein":  [51.270, 12.650, "leipzig-lk/grimma"],
    "Belgershain":   [51.233, 12.550, "leipzig-lk/grimma"],
    "Otterwisch":    [51.200, 12.617, "leipzig-lk/grimma"],
    "Colditz":       [51.133, 12.783, "leipzig-lk/grimma"],
    // Borna, Geithain, Markkleeberg
    "Borna":         [51.124, 12.496, "leipzig-lk/borna"],
    "Böhlen":        [51.201, 12.387, "leipzig-lk/borna"],
    "Rötha":         [51.198, 12.414, "leipzig-lk/borna"],
    "Kitzscher":     [51.164, 12.553, "leipzig-lk/borna"],
    "Neukieritzsch": [51.150, 12.411, "leipzig-lk/borna"],
    "Pegau":         [51.167, 12.251, "leipzig-lk/borna"],
    "Bad Lausick":   [51.145, 12.644, "leipzig-lk/geithain"],
    "Geithain":      [51.055, 12.697, "leipzig-lk/geithain"],
    "Frohburg":      [51.057, 12.557, "leipzig-lk/geithain"],
    "Markkleeberg":  [51.283, 12.367, "leipzig-lk/markkleeberg"],
    "Großpösna":     [51.267, 12.500, "leipzig-lk/markkleeberg"],
    "Zwenkau":       [51.219, 12.330, "leipzig-lk/markkleeberg"],
    "Markranstädt":  [51.301, 12.220, "leipzig-lk"],
    // Nordsachsen
    "Taucha":        [51.400, 12.533, "nordsachsen"],
    "Jesewitz":      [51.418, 12.563, "nordsachsen/eilenburg"],
    "Eilenburg":     [51.460, 12.633, "nordsachsen/eilenburg"],
    "Doberschütz":   [51.499, 12.748, "nordsachsen/eilenburg"],
    "Mockrehna":     [51.508, 12.814, "nordsachsen/eilenburg"],
    "Laußig":        [51.547, 12.629, "nordsachsen/bad-dueben"],
    "Bad Düben":     [51.592, 12.585, "nordsachsen/bad-dueben"],
    "Krostitz":      [51.462, 12.454, "nordsachsen/delitzsch"],
    "Rackwitz":      [51.433, 12.383, "nordsachsen/delitzsch"],
    "Delitzsch":     [51.525, 12.343, "nordsachsen/delitzsch"],
    "Wiedemar":      [51.467, 12.200, "nordsachsen/delitzsch"],
    "Schkeuditz":    [51.397, 12.221, "nordsachsen/schkeuditz"],
    "Torgau":        [51.560, 12.996, "nordsachsen/torgau"],
    "Dommitzsch":    [51.641, 12.879, "nordsachsen/torgau"],
    "Arzberg":       [51.510, 13.128, "nordsachsen/torgau"],
    "Oschatz":       [51.283, 13.067, "nordsachsen/oschatz"],
    "Dahlen":        [51.365, 12.999, "nordsachsen/oschatz"],
    "Mügeln":        [51.236, 13.046, "nordsachsen/oschatz"],
    "Cavertitz":     [51.383, 13.133, "nordsachsen/oschatz"],
    // Mittelsachsen (LVZ-Feed dort leer → nur Google News)
    "Leisnig":       [51.183, 12.900, null],
    "Döbeln":        [51.125, 13.070, null]
  },

  // Fallback für Orte außerhalb der Liste: Landkreis aus der Ortssuche → LVZ-Ressort
  LVZ_KREISE: {
    "landkreis leipzig": "leipzig-lk",
    "nordsachsen": "nordsachsen",
    "altenburger land": "altenburger-land"
  }
};
