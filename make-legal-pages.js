/* Erzeugt aus den Rechtstexten der App die Fassungen fuer das Web.
 *
 *   node make-legal-pages.js
 *
 * Ziel ist docs/rechtliches/fairmix/. Dieser Ordner wird von Hand in das
 * oeffentliche Repo simaehlmann-cloud.github.io kopiert (gleicher Pfad
 * rechtliches/fairmix/). Das FairMix-Repo selbst ist privat und liefert
 * keine Pages mehr aus – im kostenlosen Konto geht das nur aus
 * oeffentlichen Repos.
 *
 *   https://simaehlmann-cloud.github.io/rechtliches/fairmix/                    Support-URL
 *   https://simaehlmann-cloud.github.io/rechtliches/fairmix/datenschutz.html    Datenschutz-URL
 *
 * Die Dateien im Wurzelverzeichnis sind die einzige Quelle. In der App
 * zeigt "Zurueck zur App" auf die index.html der App. Im Web liegt unter
 * diesem Namen die Uebersichtsseite von FairMix – der Verweis bleibt also
 * auf index.html stehen, nur die Beschriftung wird "Zur Uebersicht".
 *
 * validate.js fuehrt dieselbe Umformung im Speicher aus und vergleicht.
 * Wer einen Rechtstext aendert und dieses Skript vergisst, faellt durch –
 * genau das soll es verhindern: eine Datenschutzerklaerung, die im Store
 * anders lautet als in der App.
 */
const fs = require('fs');
const path = require('path');

const ZIEL = path.join('docs', 'rechtliches', 'fairmix');
const WEB_URL = 'https://simaehlmann-cloud.github.io/rechtliches/fairmix/';

/* Muss zu PRO_STORE_URL in der index.html passen. validate.js prueft das.
   Auf den Webseiten selbst steht kein Store-Link: Die Datenschutzseite ist
   auch die Adresse im App Store, und Apples Richtlinie 2.3.10 untersagt
   Verweise auf andere mobile Plattformen in den Metadaten. */
const STORE_URL = 'https://play.google.com/store/apps/details?id=de.fairmix.app';

/* Einzige Umformung: die Beschriftung des Rueckverweises. Alles andere –
   Text, Gestaltung, Kopfzeile – bleibt Zeichen fuer Zeichen gleich. */
function fuerWeb(html) {
  return html
    .replace(/href="index\.html">Zurück zur App</g,
             'href="index.html">Zur Übersicht<')
    .replace(/href="index\.html">Back to the app</g,
             'href="index.html">Overview<')
    .replace(/<title>([^<]*)<\/title>/,
             '<title>$1</title>\n<meta name="robots" content="index, follow">');
}

/* Uebersichtsseite, gleich aufgebaut wie bei Zirkelwerk und Blattwerk.
   Farben aus den Rechtstexten der App. */
const UEBERSICHT = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>FairMix – Rechtliches</title>
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#003366">
<style>
  :root { --bg:#bcdcff; --card:#fff; --text:#003366; --border:#0055aa; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#121220; --card:#1e1e30; --text:#e6e6ee; --border:#5b9ce6; }
  }
  body { margin:0; padding:24px 16px; background:var(--bg); color:var(--text);
         font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; line-height:1.5; }
  main { max-width:640px; margin:0 auto; background:var(--card);
         border:2px solid var(--border); border-radius:14px; padding:24px; }
  h1 { font-size:24px; margin:0 0 8px; }
  h2 { font-size:18px; margin:24px 0 8px; }
  ul { margin:0; padding-left:20px; }
  li { margin:6px 0; }
  a { color:var(--border); }
</style>
</head>
<body>
<main>
  <h1>FairMix</h1>
  <p>Rechtliche Angaben und Support zur App von Wisdompeak Apps – Simon Mählmann.</p>

  <h2>Deutsch</h2>
  <ul>
    <li><a href="datenschutz.html">Datenschutzerklärung</a></li>
    <li><a href="impressum.html">Impressum</a></li>
  </ul>

  <h2>English</h2>
  <ul>
    <li><a href="datenschutz-en.html">Privacy policy</a></li>
    <li><a href="impressum-en.html">Legal notice</a></li>
  </ul>

  <h2>Support</h2>
  <p>Fragen, Fehler, Wünsche / Questions, bugs, requests:
     <a href="mailto:smaehlmann.appdev@gmail.com">smaehlmann.appdev@gmail.com</a></p>
</main>
</body>
</html>
`;

/* Wird auch von validate.js benutzt: dieselbe Umformung, dieselben Ziele. */
function erwarteteDateien() {
  return {
    [path.join(ZIEL, 'index.html')]: UEBERSICHT,
    [path.join(ZIEL, 'datenschutz.html')]:
      fuerWeb(fs.readFileSync('datenschutz.html', 'utf8')),
    [path.join(ZIEL, 'impressum.html')]:
      fuerWeb(fs.readFileSync('impressum.html', 'utf8')),
    [path.join(ZIEL, 'datenschutz-en.html')]:
      fuerWeb(fs.readFileSync('datenschutz-en.html', 'utf8')),
    [path.join(ZIEL, 'impressum-en.html')]:
      fuerWeb(fs.readFileSync('impressum-en.html', 'utf8'))
  };
}

module.exports = { erwarteteDateien, STORE_URL, ZIEL, WEB_URL };

if (require.main === module) {
  const dateien = erwarteteDateien();
  for (const [ziel, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.writeFileSync(ziel, inhalt);
    console.log('  ' + ziel);
  }
  console.log(Object.keys(dateien).length + ' Dateien geschrieben.');
  console.log('Den Ordner ' + ZIEL + ' ins Repo simaehlmann-cloud.github.io');
  console.log('nach rechtliches/fairmix/ kopieren. Adresse danach:');
  console.log('  ' + WEB_URL);
}
