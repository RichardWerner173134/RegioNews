# 🏰 RegioNews

> Was ist neu in **Machern**? Wetter, Ortsnachrichten und das Geschehen im Umkreis von 50 km – auf einer Seite.

Plain HTML, CSS und JavaScript. Kein Framework, kein Build, kein Server.

| ☁️ Himmel & Wetter | 📰 Aus dem Ort | 🗺️ Im Umkreis |
|---|---|---|
| Jetzt + 5 Tage | Artikel, die den Ort nennen | Artikel, die einen Ort bis 50 km nennen |

Quellen: **LVZ** · **MDR** · **tagesschau** (Regionalmeldungen aller ARD-Sender) · Wetter von **Open-Meteo**.
Einsortiert wird nach den Orten im Artikel, nicht nach der Quelle.

Drei Designs: **Schlicht** · **Park** (nach dem Schlosspark Machern) · **Barock** (mit Helikopterschwan 🦢).

## Benutzen

- **Online:** den ganzen Ordner zum Webhoster mit PHP hochladen (z. B. all-inkl). Die Nachrichten holt `proxy.php`.
- **Lokal:** `php -S localhost:8000` im Ordner, dann http://localhost:8000 öffnen. Per Doppelklick gibt es nur das Wetter.
- **Test:** `deineseite.de/proxy.php?test` zeigt, was beim Hoster geht und was nicht.

## Einstellen

Alles in [`config.js`](config.js): Standardort, Umkreis, Anzahl der Meldungen, Quellen, Schwan.
`orte.js` enthält alle Gemeinden Deutschlands (Wikidata, CC0) für die Umkreissuche.

