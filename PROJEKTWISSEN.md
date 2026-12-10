# FairMix – Projektwissen, Stand 2.1.0 (Build 20101)

Das ist der **Pro-Stand**. Die Lite-Fassung wird daraus erzeugt und nie
getrennt gepflegt (`build-lite.sh`).

## Wo die Dateien im Repo liegen

Das Projektwissen kennt keine Ordner. Im Repo `simaehlmann-cloud/FairMix`
sieht es so aus:

    index.html            Wurzelverzeichnis – die gesamte App
    manifest.json         Wurzelverzeichnis
    sw.js                 Wurzelverzeichnis
    datenschutz.html      Wurzelverzeichnis
    impressum.html        Wurzelverzeichnis
    config.xml            Wurzelverzeichnis
    README.md             Wurzelverzeichnis
    AENDERUNGEN.md        Wurzelverzeichnis
    validate.js           Wurzelverzeichnis
    smoketest.js          Wurzelverzeichnis
    stresstest.js         Wurzelverzeichnis
    mutate.sh             Wurzelverzeichnis
    build-lite.sh         Wurzelverzeichnis
    make-lite-icons.py    Wurzelverzeichnis

    android.yml       -> .github/workflows/android.yml
    colors.xml        -> res/android/colors.xml

## Was hier bewusst fehlt

**Alle PNG-Dateien.** Beim Hochladen ins Projektwissen werden Bilder neu
kodiert: Maße ändern sich, der Alphakanal geht verloren, es kommen weiße
Ränder dazu. Als Vorlage sind sie damit unbrauchbar, und sie sähen
trotzdem echt aus – das ist die gefährlichere Variante.

Im Repo liegen:

    icon.png                       512x512, PWA und Play-Store-Eintrag
    icon-192.png                   192x192
    icon-maskable-512.png          512x512, purpose "maskable"
    res/android/icon_{ldpi,mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}.png
    res/android/icon_fg_{ldpi,mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}.png

Die Lite-Icons entstehen aus genau diesen Dateien über
`python3 make-lite-icons.py`. Der Hintergrund des adaptiven Icons kommt
aus `colors.xml` (`fairmix_icon_background`, #f4f8fc).

## Stand

- Version 2.1.0, versionCode 20101, ios-CFBundleVersion 20101, Service-Worker-Cache `fairmix-2.1.0`
- iOS ab 2.1.0: kostenloser Download, Vollversion per In-App-Kauf `de.fairmix.app.pro`
  (nicht verbrauchbar). Altkäufer: ursprünglicher Build < 20000 (`firstFreeBuild`)
  oder Download vor `legacyCutoff` (18.12.2026, 00:00 UTC). Google Play bleibt Kauf-App.
- Builds nur von Hand (Actions → Run workflow); Lite nicht im Workflow
  (Der Cache-Name trägt die Version; validate.js erzwingt das.)
- Paketkennung Pro: `de.fairmix.app`   Lite: `de.fairmix.lite`
- 259 Smoketests (Pro und Lite aus einer Quelle), Validator, Stresstest
- Prüfkette: `node make-legal-pages.js`, `timeout 60 node validate.js`,
  `timeout 120 node smoketest.js`, `timeout 180 node stresstest.js`,
  `./mutate.sh` nach einer eingebauten Mutation, `./build-lite.sh`
- CI: Node 22, Actions auf Node-24-Laufzeit (Stand August 2026)

## Rechtstexte im Web

Seit 2.1.0 (Build 20101) ist das FairMix-Repo privat; GitHub Pages läuft im
kostenlosen Konto nur aus öffentlichen Repos. Die Webfassung liegt deshalb im
öffentlichen Repo `simaehlmann-cloud.github.io` unter `rechtliches/fairmix/`
(Wurzel-`index.html`, `.well-known/` und `.nojekyll` dort nie anfassen):

    https://simaehlmann-cloud.github.io/rechtliches/fairmix/                  Support-URL / Website
    https://simaehlmann-cloud.github.io/rechtliches/fairmix/datenschutz.html  Datenschutz-URL

`node make-legal-pages.js` erzeugt den Ordner `docs/rechtliches/fairmix/` aus
den Rechtstexten der App (einzige Quelle); er wird von Hand ins Startseiten-Repo
kopiert. `validate.js` erzeugt dieselben Dateien im Speicher und vergleicht.
Wer einen Rechtstext ändert und das Skript oder das Kopieren vergisst, zeigt
im Store etwas anderes als in der App.

Alte Adresse (bis alle Stores umgestellt sind): `…github.io/FairMix/fairmix/…`
aus `docs/fairmix/`. Danach löschen und Pages abschalten.

## Offen

- Data-Safety-Formular: Partnerhistorie und gezogene Namen fehlen noch
- Zahlungsprofil für Pro – ohne das kein Preis, und kostenlos →
  kostenpflichtig geht später nicht mehr
- Reihenfolge: erst Pro veröffentlichen, dann Lite
