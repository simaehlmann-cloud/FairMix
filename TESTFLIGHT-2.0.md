# FairMix 2.0.0 – TestFlight-Kandidat

## 1. Dateien übernehmen

Das Update-Archiv enthält nur neue und geänderte Dateien, mit Pfaden relativ zum Repository-Stamm. In eine lokale Kopie von FairMix entpacken und vorhandene Dateien ersetzen. Versteckte Dateien/Ordner (insbesondere `.github/workflows`) unbedingt mit übernehmen. Alternativ enthält das Komplettarchiv den gesamten Quellstand. Keine Secrets oder Zertifikate im Archiv. Vor dem Commit einen Sicherungsbranch anlegen. `main` erst nach Prüfung aktualisieren.

Die Bundle-ID bleibt `de.fairmix.app`. Marketing-Version 2.0.0, Buildnummer 20000. Vor dem Upload prüfen, ob diese Buildnummer noch nicht verwendet wurde; bei Bedarf eine höhere freie Buildnummer in config.xml vergeben. Die Grenze `firstFreeBuild = 20000` in der Swift-Datei ist dagegen eine Migrationsgrenze und darf bei späteren Builds nicht einfach mit erhöht werden. Vor Veröffentlichung in App Store Connect prüfen, ob wirklich alle früher bezahlten iOS-Builds unter dieser Grenze liegen.

## 2. Prüfungen und In-App-Kauf vorbereiten

- `node validate.js`, `node smoketest.js`, `node stresstest.js` ausführen.
- App Store Connect: bestehende App öffnen, KEINE neue App anlegen. Verträge für kostenpflichtige Apps, Steuer-/Bankdaten und Berechtigungen prüfen.
- In-App-Kauf anlegen: Typ **Nicht verbrauchbar**, Produkt-ID exakt `de.fairmix.app.pro`, Referenzname FairMix Pro, lokalisierter Anzeigename „FairMix Pro – Vollversion“. Preis z. B. 1,99 EUR, Beschreibungen und Prüfscreenshot hinterlegen. Familienfreigabe gesondert prüfen und bewusst entscheiden; eine Aktivierung ist nicht ohne Weiteres rückgängig zu machen.
- Version 2.0.0 vorbereiten. Den Downloadpreis noch nicht auf kostenlos stellen. Für TestFlight ist eine Preisumstellung der öffentlich verfügbaren App nicht nötig.
- Erster In-App-Kauf und neue App-Version müssen zusammen zur App-Prüfung eingereicht werden. Für die spätere Veröffentlichung die Preisumstellung mit dem Release koordinieren; es darf kein Zeitraum entstehen, in dem neue kostenlose Downloads noch die alte uneingeschränkte Kaufversion erhalten. Eine automatische, atomare Preis-/Versionsumschaltung ist hier nicht garantiert. Bei Zweifeln vor Freigabe den Übergang mit Apple klären.

## 3. GitHub Actions → TestFlight

Der Workflow `.github/workflows/ios.yml` nutzt den Xcode-27-Runner und Cordova iOS 8.2.0. Er aktiviert die dynamische Freischaltung ausschließlich für das iOS-Paket. Android Pro bleibt Kauf-App; der bestehende Android-Lite-Build bleibt getrennt. PWA-Verhalten bleibt Pro.

In GitHub unter Settings → Secrets and variables → Actions vorhandene Secrets prüfen:

| Secret | Zweck |
|---|---|
| IOS_CERTIFICATE_P12_BASE64 | Apple-Distribution-Zertifikat mit privatem Schlüssel, base64 |
| IOS_CERTIFICATE_PASSWORD | Passwort der P12-Datei |
| IOS_PROVISIONING_PROFILE | App-Store-Provisioning-Profil, base64 |
| IOS_TEAM_ID | Apple Team-ID |
| IOS_SIGNING_IDENTITY | Bezeichnung des Distribution-Zertifikats |
| ASC_KEY_ID | API-Schlüssel-ID |
| ASC_ISSUER_ID | API-Aussteller-ID |
| ASC_KEY_P8 | Vollständiger Inhalt des privaten App-Store-Connect-API-Schlüssels |

Nach dem Commit: GitHub → Actions → Build FairMix (iOS) → Run workflow → main bzw. der gewünschte Testbranch → Run workflow. Der reine Push baut, lädt aber nicht zu Apple hoch. Nur der manuell gestartete Workflow mit gültigen Secrets führt den Upload aus. Im Protokoll auf erfolgreichen Simulator-Build, Signierung, Apple-Validierung UND Upload achten. Ein grüner Workflow allein genügt nicht, wenn Upload/Signierung mangels Secrets übersprungen wurden. Anschließend App Store Connect → TestFlight → Build auswählen, Export-Compliance beantworten, interne Tester zuordnen. Öffentlichen Release nicht auslösen.

## 4. Abnahmetests auf echten Geräten

- [ ] iPhone und iPad: frische Installation, Start, Dark Mode, Rotation, Schriftgröße, Bedienung und Bildexport/Teilen.
- [ ] Bestehende Namenslisten, Klassen, Regeln, Rollen und Einstellungen bleiben nach Update erhalten.
- [ ] Gruppe generieren, Namen per Drag-and-drop und Pfeilen innerhalb/zwischen Gruppen verschieben, direkt tauschen, rückgängig machen, Reihenfolge nach Neustart und im Export prüfen.
- [ ] Schul-/Sport-/Allgemein-Profil, Kaderwechsel, Demo, Anwesenheit, Farben und Timer prüfen.
- [ ] Neuer TestFlight-Nutzer: Basisfunktionen, Pro-Sperren, Store-Preis, Kaufabbruch, Kauf, ausstehender Kauf, Wiederherstellen, Neuinstallation, Offline-Nutzung nach erfolgreicher Verifikation.
- [ ] Mit Sandbox-Konto ohne Käufe beginnen; Käufe zurücksetzen, wenn nötig. TestFlight-Käufe sind Testkäufe, keine echten Belastungen.
- [ ] Bewertungslink prüfen; native automatische Bewertungsabfrage ist vom Betriebssystem gesteuert und kann in TestFlight unterdrückt sein. Bewertungsregeln sind lokal getestet.
- [ ] Android-Pro- und Lite-Build auf Gerät prüfen, insbesondere die unveränderte Freischaltung, Bewertungen und Export.

## 5. Bestandsschutz und Grenzen

Die bisher bezahlte iOS-App soll anhand der von StoreKit verifizierten ursprünglichen App-Transaktion automatisch Pro bleiben. Neu erworbene Freischaltungen verwenden einen nicht verbrauchbaren StoreKit-2-Kauf. Ein verifiziertes Recht wird nativ zwischengespeichert, damit die App auch offline verwendbar bleibt. Bei noch nie verifiziertem Status kann ein Offline-Start zunächst Basis anzeigen; vorhandene Daten werden nicht gelöscht. Bei unklarem Status wird kein erneuter Kauf gestartet; online erneut prüfen bzw. Käufe wiederherstellen.

**Wichtig:** TestFlight/Sandbox meldet eine künstliche ursprüngliche App-Version. Die echte Erkennung früherer bezahlter Produktionskäufe kann damit nicht nachgewiesen werden. Vor dem öffentlichen Preiswechsel sind die historischen Buildnummern und die Migrationsstrategie zu prüfen. Nach Veröffentlichung unbedingt einen echten früheren Käufer beim Upgrade und bei Neuinstallation prüfen. Für einen nicht eindeutig verifizierbaren Alt-Kauf muss ein Support-/Wiederherstellungsweg bereitstehen. Die Freischaltung darf nicht einfach erneut verkauft werden.

Entscheidung im Kandidaten: iOS-Mindestversion 16.0 statt 15.0, um AppTransaction durchgehend verwenden zu können. Vor Freigabe bewusst entscheiden, ob iOS 15 weiter unterstützt werden soll. Dafür wäre eine zusätzliche verifizierte Belegmigration erforderlich. Alte iOS-15-Geräte können die vorhandene kompatible Kaufversion behalten; Verfügbarkeit bei Neuinstallation und Preiswechsel separat mit Apple prüfen.

## 6. Prüfbericht des Quellstands

- Statische Validierung: bestanden.
- Smoketest: 278 fehlerfreie Bedienabläufe, inklusive simulierter iOS-Kaufzustände, Reihenfolge und Sportprofil.
- Stresstest: 3.000 Regelfälle und 1.000 zufällige Testklassen, keine festgestellten Regelverletzungen oder fehlerhaften Gruppengrößen.
- Browserprüfung: Smartphone-/Desktop-Breiten, Drag-and-drop, Pfeilbedienung, Tausch, simulierte Kaufoberfläche; lokaler Test mit simuliertem Speicher.
- YAML-, XML-, JSON- und JavaScript-Prüfungen; Swift-Syntaxprüfung ohne Apple-SDK.
- Noch offen: echter Xcode-27-Build, native Typprüfung, Signierung, StoreKit-Sandbox, TestFlight, Android-Gerätetest und tatsächliche Produktionsmigration. Keine Veröffentlichung oder Änderung an GitHub/App Store Connect vorgenommen.
- Die späteren Roadmap-Erweiterungen (gezielte Positions-/Torhüterverteilung, individuelle Teamfarben, automatische Zuordnung später eintreffender Spieler, nachträgliche automatische Rollenbearbeitung, Historie der finalen Einteilung, Intervalltimer, TurnierPro-Export) sind nicht Bestandteil dieses Kandidaten. Turnierplanung bleibt zunächst in TurnierPro.

## Quellen für die Store-Migration

- Apple AppTransaction: https://developer.apple.com/documentation/storekit/apptransaction
- Apple In-App-Käufe einreichen: https://developer.apple.com/help/app-store-connect/manage-in-app-purchases/submit-an-in-app-purchase/
- Apple TestFlight: https://developer.apple.com/testflight/
- Apple Bewertungsanfragen: https://developer.apple.com/documentation/storekit/requestreviewaction
- Google In-App Reviews: https://developer.android.com/guide/playcore/in-app-review
