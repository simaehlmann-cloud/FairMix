# FairMix

Faire Gruppen und Teams für Schule, Sport und Freizeit. Android und iOS (Cordova) sowie PWA. Die Gruppeneinteilung funktioniert offline, ohne Konto, Werbung oder Tracking. Nur Kauf- und Bewertungsfunktionen nutzen die offiziellen Store-Dienste.

**FairMix 2.1.0 (Build 20101): Siehe [TESTFLIGHT-2.1.md](TESTFLIGHT-2.1.md). Die Kaufmigration ist in [TESTFLIGHT-2.0.md](TESTFLIGHT-2.0.md) dokumentiert.**

Das Repo ist privat. Datenschutzerklärung und Impressum stehen öffentlich unter
<https://simaehlmann-cloud.github.io/rechtliches/fairmix/> (Repo `simaehlmann-cloud.github.io`).
Quelle dafür ist `docs/rechtliches/fairmix/`, erzeugt mit `node make-legal-pages.js`
und von Hand dorthin kopiert.

## Dateistruktur

```
index.html                     komplette App (HTML, CSS, Logik)
manifest.json                  PWA-Manifest
sw.js                          Service Worker v7 (Offline-Cache + Update-Hinweis)
datenschutz.html               Datenschutzerklärung
impressum.html                 Impressum (§ 5 DDG)
icon.png                       512×512
icon-192.png                   192×192
icon-maskable-512.png          512×512, maskable (PWA)
config.xml                     Cordova-Konfiguration
res/android/                   adaptive Icons je Bildschirmdichte + colors.xml
.github/workflows/android.yml  Android-Build Pro, nur von Hand (signiertes APK + AAB)
.github/workflows/ios.yml      iOS-Build + Upload zu App Store Connect, nur von Hand
.github/workflows/store-bilder.yml  Store-Screenshots, nur von Hand
plugins/fairmix-store/         natives Plugin (StoreKit, Bewertung, Zwischenablage)
make-legal-pages.js            Webfassung der Rechtstexte -> docs/rechtliches/fairmix/
validate.js                    statische Prüfung
smoketest.js                   Ablauftest gegen eine DOM-Nachbildung
```

## Prüfen

```bash
node validate.js     # Syntax, i18n-Vollständigkeit, IDs, Handler, Manifest, config.xml
node smoketest.js    # Pro, Lite und simulierter iOS-Kaufstatus
node stresstest.js   # 4.000 algorithmische Belastungsfälle
```

## Bauen

Der iOS-Workflow nutzt Xcode 27, Cordova iOS 8.2.0 und das lokale Plugin `plugins/fairmix-store`. Der App-Store-Build aktiviert `IOS_FREEMIUM` ausschließlich im erzeugten iOS-Paket. Die Android-Builds bleiben unverändert im Kauf-/Lite-Modell.

### Android

Alle Workflows laufen nur von Hand: **Actions → Workflow wählen → Run workflow**.
Gebaut wird nur, wenn ein Update in die Play Console bzw. zu App Store Connect geht
(privates Repo: Freikontingent 12 $/Monat ≈ 2.000 Linux- oder ≈ 190 macOS-Minuten,
Artefaktspeicher 500 MB – deshalb kurze Aufbewahrung, APK 3 Tage, AAB 7 Tage, IPA 3 Tage).

Mit den vier Secrets entstehen signiertes APK und AAB; ohne Keystore nur ein Debug-APK:

| Secret | Inhalt |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 fairmix.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | Passwort des Keystores |
| `ANDROID_KEY_ALIAS` | Alias des Schlüssels |
| `ANDROID_KEY_PASSWORD` | Passwort des Schlüssels |

Keystore anlegen (einmalig, gut sichern – ohne ihn sind keine Updates mehr möglich):

```bash
keytool -genkey -v -keystore fairmix.keystore -alias fairmix \
        -keyalg RSA -keysize 2048 -validity 10000
```

## Aufs eigene Gerät spielen

Es entstehen zwei installierbare Dateien:

| Artefakt | Zweck |
|---|---|
| `FairMix-release-apk` | Testen auf dem eigenen Gerät |
| `FairMix-release-aab` | Upload in die Play Console |
| `FairMix-debug-apk` | Notlösung, solange kein Keystore hinterlegt ist |

**Zum Testen immer das Release-APK nehmen.** Debug-APKs werden bei jedem Lauf
mit einem frisch erzeugten Schlüssel signiert. Android lässt ein Update nur zu,
wenn die Signatur zur installierten Fassung passt – deshalb verlangt jedes neue
Debug-APK vorher eine Deinstallation, und dabei geht der lokale Speicher verloren.
Das signierte Release-APK nutzt immer denselben Keystore und lässt sich schlicht
darüberlegen.

Falls doch einmal deinstalliert werden muss: vorher in der App unter
*Namen verwalten → Backup als Datei* eine Sicherung erstellen und teilen.

## Vor der geschlossenen Testphase

- [ ] Impressum-URL und Datenschutz-URL im Play-Store-Eintrag hinterlegen
- [ ] GitHub Pages aktivieren, damit die Datenschutz-URL öffentlich erreichbar ist
- [ ] Diese URL im Play-Store-Eintrag hinterlegen
- [ ] Data-Safety-Formular: keine Datenerhebung, keine Weitergabe
- [ ] Inhaltseinstufung ausfüllen
- [ ] Screenshots (Handy und Tablet), Feature-Grafik 1024×500, Store-Icon 512×512
- [ ] Bei jedem Upload `version` **und** `android-versionCode` in `config.xml` erhöhen
- [ ] Bei einer neuen Funktion: Absatz in `aboutP2`/`aboutP4` ergänzen (de **und** en).
      Kein Test merkt das – die Aufzählung im Lite-Hinweis kommt dagegen aus
      `FEATURES` und pflegt sich selbst.
- [ ] Bei einer neuen gespeicherten Datenart: `datenschutz.html` Abschnitt 3 ergänzen

## Lite und Pro

Beide Play-Store-Einträge entstehen aus demselben Commit. Im Wurzelverzeichnis
liegt immer die Pro-Fassung (`const IS_LITE = false;`).

    ./build-lite.sh          # erzeugt lite/ und prüft es
    ./build-lite.sh --ohne-icons

Das Skript legt den Schalter um und ändert Paketkennung (`de.fairmix.lite`),
Anzeigename, Service-Worker-Cache und Icons. Alles andere wird kopiert.
`make-lite-icons.py` setzt das LITE-Band auf die vorhandenen Icons – es braucht
Pillow (`pip install Pillow`).

Lite ist nicht veröffentlicht und seit 2.1.0 (Build 20101) aus dem Android-Workflow
genommen. `build-lite.sh`, die Secrets `ANDROID_LITE_…` und der Lite-Lauf des
Smoketests bleiben. Für eine spätere Veröffentlichung den Matrix-Zweig aus der
Git-Historie (Stand Build 20100) zurückholen.

**Reihenfolge:** Erst Pro veröffentlichen, dann Lite. Der Umstiegsknopf in
Lite öffnet den Store-Eintrag von Pro – vorher zeigt er ins Leere.

## Version

2.1.0 (versionCode 20101)
