# FairMix 2.1.0 – Ablauf Veröffentlichung und Repo auf privat

Reihenfolge einhalten. Kästchen abhaken.

## Donnerstag 10.12. – Dateien hochladen, TestFlight

**1. Rechtstexte an den neuen Ort** (Repo `simaehlmann-cloud.github.io`)

- [ ] Repo öffnen → **Add file → Upload files** → den entpackten Ordner `rechtliches`
      aus `FairMix-Rechtliches-fuer-Startseite.zip` hineinziehen → Commit.
      Wurzel-`index.html`, `.well-known/` und `.nojekyll` dort nicht anfassen.
- [ ] Nach 1–2 Minuten im Browser prüfen (beide müssen laden, kein 404):
      `https://simaehlmann-cloud.github.io/rechtliches/fairmix/`
      `https://simaehlmann-cloud.github.io/rechtliches/fairmix/datenschutz.html`
      Dort „Zur Übersicht“ und „English“ antippen.

**2. App-Repo aktualisieren** (Repo `FairMix`, noch öffentlich lassen)

- [ ] Inhalt von `FairMix-Pro-2.1.0-20101-Update.zip` entpacken und hochladen (siehe LIESMICH.txt).
- [ ] `AENDERUNGEN-entwurf.md` löschen.
- [ ] `docs/fairmix/` und `docs/index.html` **NICHT** löschen – darüber läuft die alte Adresse.

**3. Build für TestFlight**

- [ ] Actions → **Build FairMix (iOS)** → Run workflow (Haken „hochladen“ an) → warten, grün.
- [ ] App Store Connect → TestFlight → Build **2.1.0 (20101)** erscheint (5–30 min).

**4. Testen auf iPhone/iPad** (zusätzlich zur Liste in TESTFLIGHT-2.1.md)

- [ ] Start: Kein kurzes Aufblitzen von „Was kann FairMix Pro?“ nach dem Kauf / bei Pro.
- [ ] Gruppenpuzzle → Stammgruppen: Namen lesbar, Thema darunter.
- [ ] Sport: Positionen werden ausgeschrieben („Abwehr“, nicht „A…“).
- [ ] Kauf, Abbruch, Wiederherstellen mit Sandbox-Konto.

## Donnerstag/Freitag – Einreichen bei Apple

**5. App Store Connect, Version 2.1.0**

- [ ] Build 20101 auswählen.
- [ ] Texte aus `STORE-TEXTE-2.1.md` Teil A (Deutsch und Englisch): Name, Untertitel,
      Werbetext, Beschreibung, Schlüsselwörter, Neues in dieser Version.
- [ ] Screenshots ersetzen: iPhone 6,9" (`ios-iphone-de/en`), iPad 13" (`ios-ipad-de/en`), je 9 Bilder.
- [ ] Support-URL (je Sprache): `https://simaehlmann-cloud.github.io/rechtliches/fairmix/`
- [ ] Datenschutz-URL (App-Datenschutz, je Sprache):
      de `…/rechtliches/fairmix/datenschutz.html`, en `…/rechtliches/fairmix/datenschutz-en.html`
- [ ] Marketing-URL: leer lassen oder ebenfalls die Übersichtsseite – keine alte `/FairMix/`-Adresse.
- [ ] In-App-Kauf `de.fairmix.app.pro`: Anzeigename/Beschreibung (de, en), Prüfungs-Screenshot
      `iap-pruefung-de.png`, Prüfungshinweis. Status muss „Bereit zur Einreichung“ sein.
      **Familienfreigabe:** Die bisherige Kauf-App war per Familienfreigabe teilbar. Empfehlung: einschalten
      (lässt sich danach nicht mehr abschalten – bewusst entscheiden).
- [ ] Auf der Versionsseite unter „In-App-Käufe“ den Kauf **zur Version hinzufügen** (erster Kauf geht nur zusammen mit einer Version durch die Prüfung).
- [ ] Anmerkungen für die Prüfung: Text aus Teil A (Englisch).
- [ ] Veröffentlichung: **„Diese Version manuell veröffentlichen“**.
- [ ] Preis **noch nicht** ändern. → Zur Prüfung einreichen.

## Freitag 11.12. – Google Play

- [ ] Actions → **Build FairMix (Android)** → Run workflow → Artefakt `FairMix-pro-release-aab` laden (7 Tage aufbewahrt).
- [ ] Play Console → Produktion → Neuer Release → AAB 2.1.0 (20101) → „Neu in dieser Version“ (Teil B).
- [ ] Store-Eintrag: Kurz-/Langbeschreibung, optional Name; Screenshots Telefon, 7"- und 10"-Tablet.
- [ ] App-Inhalte → Datenschutzerklärung → `…/rechtliches/fairmix/datenschutz.html` (gilt sofort).
- [ ] Store-Eintrag → Kontaktdaten → Website → `…/rechtliches/fairmix/`.

## Nach Apples Freigabe – Preis und Veröffentlichung (Ziel: bis Mi 16.12.)

Der Stichtag im Code ist **18.12.2026, 00:00 UTC**. Bis dahin behält jeder, der die App
lädt, die Vollversion – auch wer im Umstellungsfenster noch 1,99 € bezahlt hat.

- [ ] Preise und Verfügbarkeit → Preis ändern → **Kostenlos**, Startdatum heute.
- [ ] Direkt danach (gleiche Stunde): Version 2.1.0 → **Diese Version veröffentlichen**.
- [ ] Wird die Freigabe erst nach dem 16.12. fertig: genauso vorgehen (erst Preis, dann
      veröffentlichen). Den Stichtag im Code nicht verschieben – sonst bräuchte es einen neuen Build.

## Danach – prüfen auf dem Gerät

- [ ] App-Store-Seite: „Laden“ statt Preis, Hinweis „In-App-Käufe“.
- [ ] Gerät mit der alten gekauften Version: Update installieren → bleibt **FairMix Pro**, keine Schlösser.
      Auch nach Löschen und Neuinstallation.
- [ ] Im Store-Eintrag (iOS und Play) Datenschutz- und Support-Link antippen: beide laden.

## Repo auf privat (erst wenn alles oben erledigt ist)

Voraussetzung: 2.1.0 ist im App Store live **und** die Play Console zeigt die neue Datenschutz-Adresse.

- [ ] Im Repo `FairMix` löschen: `docs/fairmix/` (4 Dateien), `docs/index.html`, `docs/.nojekyll`.
      `docs/rechtliches/` bleibt (Quelle für die Startseite).
- [ ] Settings → Pages → Branch auf **None** → Save.
- [ ] Repo-Startseite: Zahl neben „Fork“ prüfen. Forks bleiben öffentlich.
- [ ] Settings → General → Danger Zone → **Change visibility → Make private**.
      Hinweise zu Dependabot und Advanced Security im Bestätigungsfenster sind unkritisch.
- [ ] Danach `https://simaehlmann-cloud.github.io/FairMix/` → 404 (richtig so);
      `…/rechtliches/fairmix/` lädt weiter.

Ab dann: Builds kosten Freikontingent (iOS ≈ 10–20 macOS-Minuten je Lauf, Limit ≈ 190 im Monat).
Claude kann das Repo nicht mehr selbst lesen – für Änderungen den aktuellen Stand als ZIP hochladen.
