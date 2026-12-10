# FairMix 2.1.0 – Sport-Update / TestFlight

## Basis und Installation

- Basis: GitHub `main` (Tree/Commit-Referenz des Abgleichs: `2ac8fdc402f6efb71e1fdcb34e6835843638518e`), FairMix 2.0.0 einschließlich erfolgreichem iOS-Buildfix 01. `FairMixStore.swift` hat weiterhin die Git-Blob-Prüfsumme `978aec17c1de8e424835662429c7fb8012bdf51b`.
- Das Update-ZIP enthält nur neue und geänderte Dateien, direkt relativ zum Repository-Stamm. Entpacken, Dateien ersetzen, committen. Kein manueller Eingriff in native Plugins, Workflows oder Secrets erforderlich. Das Komplett-ZIP enthält den aktualisierten Quellstand inklusive Buildfix.
- App-Version `2.1.0`; iOS-Build `20101`; Android-VersionCode `20101` (20100 ist durch den ersten TestFlight-Upload verbraucht). Wenn eine Buildnummer belegt ist, nur die Buildnummern in `config.xml` erhöhen. Die Migrationsgrenze `firstFreeBuild = 20000` in der nativen StoreKit-Datei NICHT erhöhen – `validate.js` prüft das.
- Neu in 20101: Stichtag `legacyCutoff` (18.12.2026, 00:00 UTC) in `FairMixStore.swift`. Wer die App vorher geladen hat, behält die Vollversion – auch wer im Umstellungsfenster 2.1.0 noch bezahlt hat. Siehe AENDERUNGEN.md.
- Alle Workflows laufen nur noch manuell. Für den TestFlight-Upload **Actions → Build FairMix (iOS) → Run workflow** (Haken „Nach App Store Connect hochladen“ gesetzt lassen). Für die Play Console **Build FairMix (Android) → Run workflow**, danach das AAB aus den Artefakten laden (7 Tage aufbewahrt).
- App Store Connect: bestehende App und bestehendes IAP `de.fairmix.app.pro` beibehalten; Preis und Veröffentlichung noch nicht ändern. Kein neues Produkt anlegen. Vor der finalen Einreichung Screenshot/Prüfanmerkungen mit der tatsächlichen Version aktualisieren.

## Neu und bewusst festgelegt

Im Sportprofil (Einstellungen) sind die neuen Funktionen in Pro verfügbar. Die kostenlosen Basisfunktionen, das Android-Kaufmodell und das Schulprofil bleiben erhalten.

- **Positionen:** In Namen/Spieler verwalten optional Tor, Abwehr, Mittelfeld oder Angriff zuweisen. Die automatische Einteilung optimiert die Verteilung mit gleich großen Tauschoperationen; Tor hat höheres Gewicht. Fixierte Personen, Zusammen-/Getrennt-Regeln und die bestehende Stufenmischung werden nicht durch die neue Optimierung verletzt. Bei nicht erreichter Positionsbalance erscheint ein Hinweis. Torhüter stehen bei der automatischen Erstellung oben. Manuell darf die Reihenfolge wie bisher geändert werden. Positionen bleiben an der Person, sind keine Rollen. Positionen sind im Präsentationsmodus und Text-/Bildexport sichtbar. Leistungsstufen werden weiterhin nicht exportiert.
- **Farben:** Pro kann acht Leibchenfarben oder Automatik wählen. Manuelle Farben gehören zum Gruppennamen, automatische zum Teamindex. Farben werden gespeichert, bei Aufstellungen mitgesichert und in der Präsentation und im Bildexport genutzt. Erneute automatische Einteilung behält vorhandene Farben für weiter bestehende Teamindizes; Reset entfernt sie.
- **Aufstellungen:** Bis zu zehn benannte Aufstellungen pro aktiver Namensliste/Kader, gemeinsam für automatisch und manuell. Speichert Mitgliederreihenfolge, Rollen, Teamtitel und Farben. Vor dem Überschreiben/Laden/Löschen gibt es eine Bestätigung in der UI. Beim Laden wird die aktuelle Anwesenheit nicht überschrieben; abwesende und gelöschte Personen werden ausgelassen. Es ist eine Wiederherstellung eines manuellen Snapshots, keine erneute Regeloptimierung; bei veränderten Regeln bitte prüfen. Aufstellungen wandern beim Speichern/Wechseln eines Kaders und mit dem bestehenden JSON-Backup mit.
- **Nachzügler:** Im automatischen Ergebnis auf „Anwesende nachträglich zuordnen“ tippen. Fehlende anwesende Spieler werden zu passenden, möglichst kleinen Teams hinzugefügt. Zusammen-/Getrennt-Regeln werden berücksichtigt; wenn keine passende Mannschaft vorhanden ist, bleibt der Spieler unzugeordnet und es erscheint ein Hinweis. Keine automatische Änderung beim bloßen Anwesenheitswechsel.
- **Historie:** Falls Partnerhistorie aktiviert ist, werden im Sportprofil Vorschläge nicht mehr sofort gezählt. Erst „Einteilung als verwendet merken“ speichert die aktuell verwendeten Gruppen; unveränderte Zusammensetzung wird nicht zweimal gezählt (auch nicht nach bloßer Sortierung). Neue Generierung oder Wiederherstellung eröffnet eine neue Einteilung. Historische Daten aus 2.0 bleiben erhalten; ihre tatsächliche Nutzung ist rückwirkend nicht unterscheidbar. Das Schulprofil zählt weiterhin beim Erstellen wie bisher.
- **Rollen:** Bei aktivierter Rollenfunktion nachträgliche Auswahl auch in automatisch erzeugten regulären Teams (nicht in der Gruppenpuzzle-Sonderansicht). Rollenänderung kann rückgängig gemacht werden.
- **Intervalltimer:** Im Sportprofil den Präsentationsmodus öffnen, Timer einblenden, Intervalltimer auswählen. Belastung 1–3600 s, Pause 0–3600 s, Runden 1–99. „Übernehmen“, dann „Start“. Pausieren/Fortsetzen, Reset, akustisches Signal und automatische Phasenwechsel. Kein Anspruch auf akustische Benachrichtigungen bei gesperrtem Bildschirm/inaktivem WebView; die verbleibende Zeit wird über einen Ablaufzeitpunkt berechnet. Der einfache Timer bleibt vorhanden.
- Keine neue Cloud, kein Tracking. Keine TurnierPro-Schnittstelle; deren Importformat muss separat abgestimmt werden.

## Durchgeführte Prüfungen

- `node validate.js`: alle Prüfungen bestanden (inkl. Übersetzung, Konfiguration, Cache-Version).
- `node smoketest.js`: 289 Abläufe fehlerfrei, davon 11 neue Testfälle über Pro, Lite und simulierte iOS-Freischaltung. Ein neuer Fall wiederholt die Torhüterverteilung 80-mal.
- Verkürzte Ausführung des bestehenden Stresstests: 300 regelbasierte Einteilungen und 100 zufällige Testklassen, keine festgestellten Verstöße gegen Paarregeln, keine fehlerhaften Gruppengrößen und keine fehlerhafte Stufenverteilung. Der volle 4000-Fälle-Lauf erreichte das lokale Ausführungszeitlimit, ohne fertiges Ergebnis. Der unveränderte vollständige Test läuft weiterhin in GitHub Actions.
- Chromium mit echtem DOM (390 × 844 und 1024 × 1366): Positionsauswahl, Gruppenerstellung, Farbauswahl, Speicherdialog, Historie, Intervalltimer inkl. Phasenwechsel. Keine beobachteten JavaScript-Fehler. Simulierter lokaler Speicher, kein echtes WKWebView oder Android-Gerät.
- Native Schnittstellen und Build-Workflows unverändert gegenüber dem abgeglichenen 2.0.0-Stand mit Buildfix. Der neue signierte Build und native Käufe müssen auf Geräten erneut geprüft werden.

## TestFlight-Abnahme

- [ ] 2.1.0 (20100) über TestFlight installieren; vorhandenen Kader und vorhandene gespeicherte Einstellungen überprüfen.
- [ ] In Sportprofil wechseln, Beispielkader mit 20 Spielern laden (nur im leeren Testkader), vier Torhüter markieren, vier Teams erstellen; je ein Torhüter an erster Stelle, wenn Regeln dies erlauben.
- [ ] Teamfarbe ändern, neue Einteilung mit gleicher Teamzahl erzeugen; Farbe prüfen. Reihenfolge verschieben, Aufstellung speichern, neu starten, Aufstellung wieder laden. Kaderwechsel und Backup/Import ausprobieren.
- [ ] Einen Spieler abwesend markieren, eine neue Einteilung erstellen, dann wieder anwesend markieren und die Nachzügler-Schaltfläche benutzen.
- [ ] Partnerhistorie einschalten, zweimal Vorschläge generieren, dann erst aktuelle Einteilung als verwendet merken. Mehrfachklick und Rückgängig prüfen.
- [ ] Rollen nachträglich ändern. Text und Bild exportieren, Präsentation prüfen.
- [ ] Intervalltimer 5 s / 2 s / 3 Runden, Pause, Fortsetzen, Reset, Ton auf iPhone/iPad. Verhalten beim Sperren des Geräts separat prüfen.
- [ ] Im Schulprofil vorhandene Einteilung, Puzzle, Rollen, Regeln, Namensziehung und Timer prüfen.
- [ ] iOS: kostenloser Testnutzer sieht Basis; Kauf, Abbruch, Wiederherstellung, Offline und Neuinstallation testen. Native Bewertungsfunktion kontrollieren. Bestandsschutz bei echten Produktionskäufen bleibt vor dem Preiswechsel ein eigener Pflichtpunkt (TestFlight kann ihn nicht allein beweisen).
- [ ] Android: Pro bleibt sofort freigeschaltet, der separate Lite-Build bleibt Lite. Gerätetest.

**Öffentliche Freigabe und Preiswechsel erst nach diesen Prüfungen.** Die technische Kaufmigration und die noch offenen Entscheidungen zu Familienfreigabe und iOS-Mindestversion stehen in TESTFLIGHT-2.0.md.
