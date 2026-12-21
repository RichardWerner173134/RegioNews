// Einstellungen für RegioNews
window.REGIONEWS_CONFIG = {
  // Standard-Ort. Ein anderer Ort gilt nur vorübergehend (?ort=… bzw. „Ort ändern“).
  DEFAULT_ORT: "Machern",
  // Umkreis für die rechte Spalte (km, Luftlinie)
  UMKREIS_KM: 50,

  // Anzahl Meldungen links (Ort) und rechts (Umkreis)
  ORT_COUNT: 6,
  UMKREIS_COUNT: 8,
  // Ältere Meldungen werden nicht angezeigt (Tage)
  MAX_ALTER_TAGE: 30,
  // Tage Wetterprognose (ab morgen)
  FORECAST_DAYS: 5,

  // Nachrichtenquellen. Einsortiert wird nach den Orten, die im Artikel vorkommen – nicht nach der Quelle.
  // Alle werden über proxy.php geholt – neue Quellen dort in ERLAUBT eintragen.
  // Test: deineseite.de/proxy.php?test
  // Google News sucht zusätzlich im Volltext nach dem gewählten Ort (linke Spalte).
  QUELLEN: {
    // LVZ: die rund 100 neuesten Artikel aller Ressorts
    LVZ_SITEMAP: "https://www.lvz.de/arc/outboundfeeds/news-sitemap/",
    // MDR: Sachsen, Leipzig und Umland, Sachsen-Anhalt, Thüringen
    MDR: [
      "https://www.mdr.de/nachrichten/sachsen/index~rss2.xml",
      "https://www.mdr.de/nachrichten/sachsen/leipzig/index~rss2.xml",
      "https://www.mdr.de/nachrichten/sachsen/leipzig/leipzig-leipzig-land/index~rss2.xml",
      "https://www.mdr.de/nachrichten/sachsen-anhalt/index~rss2.xml",
      "https://www.mdr.de/nachrichten/thueringen/index~rss2.xml"
    ],
    // tagesschau: Regionalnachrichten aller ARD-Sender, je Bundesland im Umkreis
    TAGESSCHAU: "https://www.tagesschau.de/api2u/news/?regions="
  },

  // Der Barock-Schwan mit Helikopterhals (der war schon immer so).
  // ACHSEN: beliebige Kombination aus "x" (Überschlag), "y" (Helikopter, um die senkrechte Achse)
  //         und "z" (Propeller, im Kreis). Beispiele: "z", "y", "xy", "xyz". Leer = Hals steht still.
  // UMDREHUNG_S: Sekunden pro Umdrehung.
  // NEIGUNG: nur wenn genau EINE Achse gewählt ist – diese Achse wird um so viele Grad angewinkelt (0–85).
  // Zum Ausprobieren ohne Bearbeiten: ?schwan=xyz an die Adresse hängen.
  SCHWAN: { ACHSEN: "z", UMDREHUNG_S: 0.9, NEIGUNG: 60 }
};
