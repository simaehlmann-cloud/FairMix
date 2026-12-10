# FairMix 2.1.0 (Build 20101) – Preisumstellung abgesichert, Rechtstexte umgezogen, Builds nur noch von Hand

versionCode 20101, ios-CFBundleVersion 20101, App-Version und Cache-Name bleiben 2.1.0
(20100 ist mit dem ersten TestFlight-Upload verbraucht; 2.1.0 war noch nicht im Store).
Validator, Smoketest (292 Abläufe, 3 neu), Stresstest grün; alle neuen Prüfungen mutationsgeprüft.

**Käufer im Umstellungsfenster wären in der Basisversion gelandet.** Apple koppelt den
Preis nicht an eine Version, und eine Preisänderung braucht bis zu 24 Stunden, bis sie
überall gilt. Wer in dieser Zeit 2.1.0 noch für 1,99 € lädt, hat als ursprüngliche
Version 20100/20101 – über der Migrationsgrenze 20000. Neu: `legacyCutoff` in
`FairMixStore.swift`. Wer die App (Produktion, verifiziert) vor dem 18.12.2026,
00:00 UTC geladen hat, behält die Vollversion. Kostenlose Downloads bis zu diesem
Zeitpunkt bekommen sie ebenfalls – bewusst in Kauf genommen und auf wenige Tage begrenzt.
Den Stichtag nach der Veröffentlichung nie nach hinten schieben.
`validate.js` prüft: Migrationsgrenze bleibt 20000, Stichtag ist gültiges UTC-Datum
und wird ausgewertet, Altkauf nur aus der Produktion, jede native Aktion der App
existiert in Swift.

**Zahlende Nutzer sahen beim Start kurz die Basisversion.** `iosPro` beginnt mit
`false`, die StoreKit-Prüfung dauert. Neu: Die App fragt beim Start zuerst den nativ
gespeicherten, verifizierten Stand ab (`cached`) und zeigt Kaufhinweise erst, wenn
StoreKit geantwortet hat oder nicht antworten kann. Der Zwischenstand kann nur
freischalten, nie sperren, und überschreibt keine spätere echte Antwort.

**Gruppenpuzzle: Namen brachen auf dem Telefon Buchstabe für Buchstabe um.** In den
Stammgruppen stand das Thema neben dem Namen; mit den Sortierknöpfen aus 2.0 blieben
dem Namen 0 px. Das Thema steht jetzt unter dem Namen. Gefunden beim Erzeugen der
Store-Bilder.

**Positionen wurden auf „A…“ gekürzt** (Abwehr und Angriff nicht zu unterscheiden).
Die Regel für `.member-position` verlor gegen die spätere `.topic-tag`-Regel. Jetzt
mit doppelter Klasse. `validate.js` prüft beides.

Kleinigkeiten: Importierte Teamfarben begrenzt (300 Einträge, Schlüssel ≤ 200 Zeichen).
Gleichnamige Aufstellungen in „Automatisch“ und „Manuell“ überschreiben sich nicht
mehr gegenseitig. Bewertungsabfrage über `AppStore.requestReview(in:)` statt der seit
iOS 18 veralteten `SKStoreReviewController`-Variante.

**Rechtstexte im Web umgezogen** (Repo wird privat). `make-legal-pages.js` schreibt
nach `docs/rechtliches/fairmix/` mit eigener Übersichtsseite (= Support-URL);
„Zur Übersicht“ zeigt auf `index.html`. Neue Adressen:
`https://simaehlmann-cloud.github.io/rechtliches/fairmix/` und
`…/rechtliches/fairmix/datenschutz.html`. `docs/fairmix/` und `docs/index.html`
bleiben vorerst liegen – darüber läuft die alte Adresse, bis alle Stores umgestellt sind.

**Workflows nur noch von Hand.** iOS: unsignierter Probebuild nur ohne Zertifikat
(`HAT_ZERTIFIKAT`), Upload abschaltbar, IPA 3 Tage. Android: nur noch Pro (Lite aus
dem Workflow genommen, Skripte bleiben), Debug-APK nur ohne Keystore, APK 3 / AAB
7 Tage. Store-Bilder: Actions auf v5/v6 (Node 24), Play-Satz jetzt für Pro mit
Telefon, 7"- und 10"-Tablet, neue Sport-Motive (Positionen und Farben, Intervalltimer,
Kader).

---

# FairMix 2.1.0 – Mannschaftssport (Build 20100)

- Optionale Spielerpositionen und positionsbasierte Einteilung mit Priorität für Torhüter; bestehende Regeln, Sperren und Stufen bleiben vorrangig.
- Individuelle Mannschaftsfarben, gespeicherte Aufstellungen (bis zu zehn je Kader), gezielte Nachzüglerzuordnung, abschließende Erfassung der verwendeten Einteilung in der Partnerhistorie, nachträgliche Rollenbearbeitung.
- Intervalltimer mit Sekunden, Runden und Pausen; Präsentation und Export berücksichtigen Positionen und Farben.
- Migration der bestehenden Daten und Pro-Sperren getestet. Native Kauf- und Bewertungsanbindung einschließlich Buildfix 01 unverändert.
- Prüfbericht, Grenzen und TestFlight-Anleitung: TESTFLIGHT-2.1.md.

---

# FairMix 2.0.0 – TestFlight-Kandidat (Build 20000)

- Personen innerhalb und zwischen Gruppen an gezielter Position verschieben, per Pfeil sortieren und direkt tauschen; Undo, Persistenz und Gruppenpuzzle berücksichtigt.
- Profile Schule, Sport und Allgemein; Mannschaftsfarben, Kaderbeispiel, Anwesenheit, Gruppengröße, Textkopie, gespeicherte Sport-Aufstellungen.
- iOS: nativer nicht verbrauchbarer In-App-Kauf mit StoreKit 2, Wiederherstellung und verifizierter Alt-Kauf-Erkennung. Android bleibt Kauf-App; bestehender Lite-Build unverändert getrennt.
- Native Bewertungsanfragen mit lokalen Nutzungsgrenzen; dauerhafte Bewertungsfunktion.
- Xcode 27, Cordova iOS 8.2.0, iOS 16 Mindestversion (bewusste Änderung für AppTransaction).
- Neue Tests, rechtliche Hinweise und Store-Screenshot-Motive.
- Status, notwendige echte Geräte- und Store-Prüfungen sowie Freigabesperren: siehe TESTFLIGHT-2.0.md.

---

# FairMix 1.23.4 – Umsatzsteuer-Identifikationsnummer im Impressum

versionCode 12304, ios-CFBundleVersion 12304, Service-Worker-Cache `fairmix-1.23.4`.

Das Bundeszentralamt für Steuern hat die USt-IdNr. zugeteilt (DE430437820).
Ihre Angabe ist nach § 5 Abs. 1 Nr. 6 DDG Pflicht. Sie steht jetzt im deutschen
und im englischen Impressum, jeweils in App und Webfassung (`docs/fairmix/`).
Der Hinweis auf die Kleinunternehmerregelung (§ 19 UStG) bleibt daneben stehen.
Stand beider Impressen: Oktober 2026.

Der Cache-Name steigt mit, weil der Service Worker die Rechtstexte zuerst aus
dem Cache liefert – sonst sähen Rückkehrer weiter das alte Impressum.
App-Logik unverändert.

Neu in `validate.js`: Beide Impressen müssen genau eine USt-IdNr. (DE + 9 Ziffern)
nennen, und zwar dieselbe. Mutationsgeprüft: gekürzte, fehlende und abweichende
Nummer werden erkannt.

# FairMix 1.23.3 – Gemischte Gruppen verteilen die Stufen wirklich reihum

260 Abläufe (1 neu), Validator, Stresstest (neuer Prüfteil) und Lite-Build grün.
versionCode 12303, ios-CFBundleVersion 12303, Service-Worker-Cache `fairmix-1.23.3`.

**Bei „Gemischt“ landeten die A-Schüler gebündelt, wenn die Klasse nicht
aufging.** Praxisfall: 18 Anwesende, 4 × A, 4 Gruppen – die vier A kamen nur
in zwei Gruppen (2/2/0/0). Ursache: Die Verteilung setzte jede Person in die
Gruppe mit dem meisten *freien Platz* bis zur Zielgröße. Bei 18 auf 4 sind das
5/5/4/4; die beiden großen Gruppen hatten anfangs einen Platz mehr frei und
bekamen deshalb zwei A, bevor die kleinen eine hatten. Bei glatt aufgehenden
Klassen trat der Fehler nie auf, deshalb fiel er in den Tests nicht auf.

Neu entscheidet `reihumGruppe()` für die gemischte Verteilung: immer eine
Gruppe mit den wenigsten Mitgliedern; bei Gleichstand die mit den wenigsten
Personen derselben Stufe, sonst der Zufall. Welche Gruppen die Extraperson
bekommen, steht erst am Ende fest (höchstens `base + 1`, nur `rest` Gruppen).
Damit schwankt jede Stufe pro Gruppe höchstens um eins. Zwei Nebenänderungen
im Modus „Gemischt“: Personen ohne Stufe kommen ans Ende statt in die Mitte
(zwischen die B gestreut hätten sie die B schief verteilt), und „immer
zusammen“-Gruppen werden zuerst gesetzt, die Einzelnen gleichen danach aus.
„Gleichstark“ und „Ohne“ sind unverändert.

Die Mischung wird dadurch messbar besser: Im Stresstest mit Regeln und
fixierten Personen steigt die Zahl verschiedener Stufen je Gruppe von 2,70 auf
2,95 von 3. Die Schwelle dort steigt entsprechend von 2,60 auf 2,85.

Neu im Smoketest: 9 Klassen- und Gruppengrößen, die nicht aufgehen (auch mit
Personen ohne Stufe), je 40 Ziehungen mit und ohne Partnerhistorie. Neu im
Stresstest: 1.000 Zufallsklassen (10–30 Personen, 2–6 Gruppen) ohne Regeln,
geprüft wird die Verteilung jeder Stufe. Mutationsnachweis: die alte
Verteilung, der fehlende Stufen-Gleichstand, die feste Zielgröße je Index und
„ohne Stufe in die Mitte“ werden von Smoke- und Stresstest erkannt; „immer
zusammen zuerst“ abgeschaltet erkennt der Stresstest (2,57 statt ≥ 2,85).

# FairMix 1.23.1 – Rechtstexte auch auf Englisch

259 Abläufe, Validator, Stresstest und Lite-Build grün.
versionCode 12301, ios-CFBundleVersion 12301, Service-Worker-Cache `fairmix-1.23.1`.

**Impressum und Datenschutzerklärung gibt es jetzt auch auf Englisch.**
`impressum-en.html` und `datenschutz-en.html` liegen wie die deutschen
Fassungen in der Wurzel und werden mit in die App kopiert. Jede Seite trägt
unten einen Umschalter in die andere Sprache; die englischen Seiten weisen
darauf hin, dass im Streitfall die deutsche Fassung gilt. Anlass ist die
englische Store-Lokalisierung: Dort lässt sich eine eigene Datenschutz-Adresse
hinterlegen, und eine deutsche Seite hinter einem englischen Eintrag ist keine.

Der Weg dorthin berührte mehr als zwei Dateien, weil die Rechtstexte an fünf
Stellen namentlich aufgezählt werden: die Kopierlisten in `ios.yml`,
`android.yml` und `build-lite.sh`, die Vorab-Liste in `sw.js` (sonst fehlen die
Seiten offline) und `make-legal-pages.js`, das `docs/` erzeugt. Die
Übersichtsseite führt nun vier Rechtstexte.

`validate.js` prüft die englischen Fassungen wie die deutschen – Anbieter,
Anschrift, Kontaktadresse, kein Platzhalter, Bezug auf § 5 DDG – und zusätzlich,
dass alle vier Seiten sich gegenseitig verlinken. Eine fehlende Sprachumschaltung
fällt damit auf, bevor sie im Store landet.

Inhaltlich sind die deutschen Texte unverändert.

# FairMix 1.23.0 – Aufgaben beim Ziehen, iOS-Zoom behoben

259 Abläufe (10 neu), Validator, Stresstest und Lite-Build grün.
versionCode 12300, ios-CFBundleVersion 12300, Service-Worker-Cache `fairmix-1.23.0`.

**iOS zoomte beim Durchtippen der Stufen von selbst.** Zwei schnelle Taps
auf den Stufen-Knopf wertet WebKit als Doppeltipp-Zoom. Android kennt das
bei Knöpfen nicht, deshalb fiel es erst in TestFlight auf. Abhilfe ist reines
CSS: `touch-action: manipulation` auf `html` und allen Bedienelementen. Das
schaltet nur diesen Zoom ab; Wischen und Pinch-Zoom bleiben erhalten, es gibt
keinen Timer und keine Schleife. Nebenbei lag die Rollenauswahl bei 14 px –
dort hätte iOS beim Antippen hineingezoomt. Jetzt 16 px.
`validate.js` prüft beides: die Regel auf `html` und dass kein
Formularfeld unter 16 px liegt.

**Neu: Aufgaben beim Ziehen (nur Pro).** Auf der Ziehungsseite lässt sich
eine Aufgabe wie „Tafeldienst“ eintragen oder aus gemerkten Aufgaben antippen.
Sie erscheint groß über dem gezogenen Namen. Einschalten unter
Einstellungen → Funktionen, standardmäßig aus, in Lite gesperrt.
Die faire Runde gilt für alle Aufgaben gemeinsam – es gibt keinen Zähler je
Aufgabe. Wer welche Aufgabe gezogen hat, wird nicht gespeichert. Gemerkt
werden höchstens 30 Aufgaben, je 40 Zeichen; Aufgaben aus einer Sicherung
durchlaufen dieselbe Säuberung wie eigene Eingaben.

**Datenschutzerklärung ergänzt** (Abschnitt 3, Stand September 2026) und
`docs/` neu erzeugt.

**Prüfkette hängt nicht mehr.** Der `setTimeout`-Stub im Smoketest führt
kurze Verzögerungen sofort aus; eine selbstaufrufende Schleife wäre dort
endlos gelaufen. Die Aufruftiefe ist jetzt auf 50 begrenzt, darüber bricht
der Ablauf mit einer klaren Meldung ab. `mutate.sh` und `build-lite.sh`
starten jeden Testlauf mit `timeout`; eine Mutation, die das Zeitlimit
sprengt, zählt als erkannt.

**Gegenprüfung vor dem Hochladen.** Die Aufgabenschrift hatte auf dem
hellblauen Hintergrund nur 2,95 : 1 Kontrast – jetzt #8a4f00 mit 4,63 : 1.
Im Querformat klebte sie am Rahmen der Namensbox, lange Aufgaben ohne
Leerzeichen konnten auf schmalen Displays überlaufen; beides korrigiert.
Die Ladeschleife bricht an der Obergrenze ab, statt eine präparierte Liste
ganz zu durchlaufen. In der Datenschutzerklärung stand, „Alle löschen“
entferne alle Daten vollständig – die Funktion löscht aber nur die Namen
samt Zuordnungen, nicht gespeicherte Klassen, Einstellungen oder Aufgaben.
Der Satz beschreibt jetzt, was tatsächlich passiert.

20 Mutationen dagegengehalten, alle erkannt.

---

# FairMix 1.22.1a – Prüfkette nachgezogen

249 Abläufe, Validator, Stresstest und Lite-Build grün.
Service-Worker-Cache: `fairmix-1.22.1`.

Kein Verhalten der App geändert – nur das, was die Änderungen bewacht.

**Eine maskierte Zusicherung gefunden.** Der Fall
`{ home: [[{ name: 'X', topic: 99 }]] }` sollte belegen, dass ein
Themenindex ins Leere nicht durchkommt. Er scheiterte aber schon eine
Zeile vorher an der Kopfzahlprüfung, weil `home` nur einen Kopf hatte,
`expert` dagegen zwölf. Entfernt man `m.topic < j.topics.length` aus
`validJigsaw()`, bleiben alle 248 Abläufe grün. Drei neue Fälle setzen den
Index jetzt bei unveränderten Kopfzahlen auf `topics.length` und auf `-1`.

**Die 40-Zeichen-Grenze für Namen war unbelegt.** `addName()` und
`parseNameBlob()` kürzen, kein Ablauf bewies es. Bei den Themen war die
Grenze längst abgedeckt, bei den Namen nicht.

**Der Cache-Name hing an nichts.** `fairmix-v34` neben `APP_VERSION
1.22.1` – wer die Version anhebt und `sw.js` vergisst, liefert
Rückkehrern der Webfassung weiter die alte Datei aus. Der Name trägt jetzt
die Version, der Validator vergleicht beide. Im Play-Build spielt das keine
Rolle: dort ist der Worker abgeschaltet.

**Die Rechtstexte gibt es jetzt zweimal – aber nur eine Quelle.** Play
verlangt eine öffentlich erreichbare Datenschutz-URL. Die liefert
GitHub Pages aus `docs/`. Erzeugt wird der Ordner von
`make-legal-pages.js` aus denselben Dateien, die in der App landen;
geändert wird genau ein Verweis, weil es im Web keine `index.html` der
App gibt. `validate.js` führt dieselbe Umformung im Speicher aus und
vergleicht – eine Datenschutzerklärung, die im Store anders lautet als
in der App, wäre eine Falschangabe, keine Unsauberkeit.

**Die Actions laufen jetzt auf Node 24.** GitHub hat die Runner am
16.06.2026 umgestellt und entfernt Node 20 am 16.09.2026. Bis dahin liefen
die alten Fassungen nur deshalb noch, weil der Runner sie zwangsweise auf
Node 24 schob. Angehoben: checkout v5, setup-node v5, setup-java v5,
upload-artifact v6, setup-android v4. Bei upload-artifact reicht v5 nicht –
diese Fassung lief standardmäßig weiter auf Node 20.

Der Sprung bei setup-android ist der einzige, der mehr als die Laufzeit
ändert: v4 stellt zugleich die Standard-cmdline-tools auf 20.0 um. Der
Schritt "Ziel-SDK bestätigen" fängt es ab, falls dabei nicht mehr API 36
herauskommt.

Die Prüfkette selbst läuft jetzt auf Node 22 statt 20 – Node 20 hatte am
30.04.2026 End-of-Life. Validator, Smoketest, Stresstest und Lite-Build
sind auf 22 nachgewiesen.

Alle neun neuen Prüfungen sind durch Mutation belegt.

# FairMix 1.22.1 – Glücksrad im Gruppenpuzzle

248 Abläufe, Validator, Stresstest und Lite-Build grün. Cache `fairmix-v34`.

Aus dem Alltag gemeldet: Beim Ziehen einer Stammgruppe zeigte das Rad
sechsmal „Stammgrupp…" – alle Segmente sahen gleich aus, die Nummer war
weggekürzt. Das Unterscheidende steht bei diesen Namen am Ende.

**Behoben in zwei Stufen.** Die lange Form kürzt jetzt aus der Mitte und
lässt das letzte kurze Wort stehen: „Stammgru… 1". Die Kurzform bei mehr
als 16 Segmenten nimmt eine abschließende Zahl vollständig mit: „S12"
statt „S1".

Der zweite Teil war ein **schon vorher vorhandener Fehler**, nicht neu vom
Gruppenpuzzle. „Testperson 1" und „Testperson 11" ergaben beide „T1" – auf
einem Rad mit 17 Namen also zwei ununterscheidbare Segmente.

Der bestehende Ablauf dazu hat das nicht bemerkt, weil er nur die Länge
prüfte („höchstens zwei Zeichen"). Er hielt damit die Kollision fest,
statt sie zu finden. Jetzt prüft er, worauf es ankommt: kurz **und**
unterscheidbar.

Zwei Mutationen blieben im ersten Anlauf durch, weil meine Zusagen zu grob
waren – eine halbierte Zahl und ein Bruchstück vor der Nummer fielen nicht
auf. Beide Fälle sind jetzt eigens belegt.

# FairMix 1.21.2 – Gruppenpuzzle aufgeräumt

245 Abläufe, Validator und Stresstest grün, Lite-Build ebenso.
Service-Worker-Cache: `fairmix-v32`.

## Bereiche werden gedämpft statt entfernt

Überschrift bleibt stehen, Inhalt klappt weg, eine Marke „beim Puzzle ohne
Wirkung" sagt warum. Vier ausgegraute Blöcke in voller Länge wären auf dem
Handy nur toter Scrollweg zwischen dem Puzzle und den Gruppen.

Ausgeschaltete Bereiche bleiben ausgeschaltet – gedämpft heißt sichtbar,
und was in den Einstellungen aus ist, darf nicht plötzlich auftauchen.

## Ergebnis der Prüfung: fünf weitere Fehler

**Hoch**

1. **Verschieben zwischen Gruppen ließ das Puzzle stehen.** Wer einen Kopf
   von einer Stammgruppe in die andere zog, änderte nur `teams`. Beim
   Umschalten auf die Expertenansicht und zurück kam der alte Stand wieder
   – die Verschiebung war stillschweigend weg. Jetzt beendet jeder
   Handeingriff das Puzzle. Die manuellen Gruppen bleiben unberührt.

2. **Dasselbe beim Entfernen einzelner Köpfe** über das rote X in der
   Gruppe.

3. **Umbenennen lief gegen die Themen.** In der Expertenansicht *ist* der
   Gruppenname das Thema. Nur `teamNames` zu ändern brachte nichts:
   `applyJigsawView()` setzt die Liste beim nächsten Umschalten aus
   `jigsaw.topics` neu. Ein Tippfehler im Thema hätte sich nur durch ein
   komplett neues Puzzle beheben lassen – mit neuer Zufallsverteilung.
   Jetzt benennt das Umbenennen einer Expertengruppe das Thema selbst um,
   überall. Dubletten und leere Namen werden abgewiesen.

   In der Stammansicht ist „Stammgruppe 3" dagegen erzeugt und würde beim
   Umschalten neu vergeben. Dort ist der Stift ausgeblendet.

**Mittel**

4. **Die Marke lag in der Überschrift** – und `setLanguage()` setzt
   `textContent` aller `[data-i18n]`-Elemente neu. Beim Sprachwechsel war
   sie weg. Sie hängt jetzt am Kasten statt in der Überschrift.

5. **Zwei CSS-Fehlerklassen, die kein Smoketest sehen kann.** Der
   Validator prüft jetzt zusätzlich, dass jede vom Skript gesetzte Klasse
   im Stylesheet existiert (47 Stück) und dass `.muted-box` den Inhalt
   wirklich wegklappt, ohne die eigene Marke mitzunehmen.

**Ohne Befund**

- Laufzeit nach dem Umbau eher besser: 35 Namen auf 6 Themen in 0,021 ms,
  `parseTopics` mit 5000 verschiedenen Zeilen in 0,56 ms.
- Keine Netzwerkaufrufe, kein `eval`, `innerHTML` nur zum Leeren, vier
  Speicherschlüssel wie bisher, eine einzige externe Adresse (Play Store).
- Beide Sprachen vollständig: 297 Schlüssel, keine Lücke in eine Richtung.
- `memberBadgeLabel()` ausgelagert, damit die Marken-Entscheidung des
  Bild-Exports prüfbar ist – Canvas lässt sich im Test nicht nachlesen.

Rund fünfzig Mutationen für das Gruppenpuzzle, alle erkannt. Sechs davon
blieben im ersten Anlauf unentdeckt und haben jeweils eine Lücke im Test
oder im Prüfaufbau aufgedeckt.

## Was die Tests weiterhin nicht sehen

Wie das Ganze aussieht. Vor dem Store-Build auf dem Gerät: gedämpfte
Bereiche mit langen Überschriften, Themenmarke neben langen Namen,
Präsentationsmodus mit fünf Themen, Bild-Export.

---

# FairMix 1.21.1 – Gruppenpuzzle

## Nachtrag 1.21.1: hidden wirkte nicht

Aus einem Screenshot: „Stammgruppen" und „Expertengruppen" standen sichtbar
auf der Seite, auch in Lite und auch bei abgeschaltetem Gruppenpuzzle.

Die Ursache lag im CSS, nicht in der Logik. Der Browser blendet `[hidden]`
nur über sein eigenes Stylesheet aus; **jede** Klasse mit `display: …`
hebelt das aus. `.btn-row { display: flex }` machte die Umschalter sichtbar,
während `applyFeatureVisibility()` sie korrekt auf `hidden` gesetzt hatte.

Betroffen waren vier Elemente, drei davon neu von mir (`jigsawSwitchRow`,
`liteUpsellRow`, `aboutLiteRow` – in Pro stand also „Was kann FairMix Pro?"
sichtbar herum) und eines schon vorher: **`classBar`**. Die Klassenleiste war
sichtbar, obwohl `updateClassBar()` sie ausblendete – auch in Lite, wo die
Klassenverwaltung gesperrt ist.

Behoben mit einer Regel: `[hidden] { display: none !important; }`.

Der Smoketest konnte das nicht sehen – sein DOM kennt kein CSS, `hidden`
ist dort nur eine Eigenschaft. Deshalb prüft jetzt der **Validator**: die
Regel muss vorhanden sein und Vorrang haben. Beide Mutationen dazu werden
erkannt, vom Smoketest erwartungsgemäß keine.

## Nachtrag: Puzzle-Modus räumt die Seite auf

- Der Umschalter erscheint erst, wenn ein Puzzle wirklich gebildet ist –
  nicht schon beim Einschalten der Funktion oder beim Tippen der Themen.
- Solange ein Puzzle steht, verschwinden Regeln, fixierte Personen, Stufen
  und Partnerhistorie samt Stufen-Auswahl. Sie hätten dort keine Wirkung;
  sichtbar zu bleiben wäre ein Versprechen, das die App nicht einlöst. Ein
  Hinweis sagt, warum sie fehlen und wie man sie zurückholt.
- „Gruppen generieren" und „Gruppen verwerfen" beenden das Puzzle, die
  Bereiche kommen zurück. Beides ist als Ablauf hinterlegt.

234 Abläufe, sechs weitere Mutationen, alle erkannt.

---

# FairMix 1.21.0 – Gruppenpuzzle

Service-Worker-Cache: `fairmix-v30`
229 Smoketests (Pro und Lite), Validator und Stresstest grün.

## Was es tut

Neuer Bereich auf der Seite „Automatische Gruppenerstellung": ein Thema je
Zeile eintippen, Knopf drücken. Die App bildet Stammgruppen mit einem Kopf
pro Thema und Expertengruppen, die alle zum selben Thema sammeln. Ein
Umschalter wechselt zwischen beiden Ansichten.

Bei N Namen und T Themen:

    Stammgruppen  S = floor(N / T)
    Joker         R = N − S·T, besetzen ein Thema doppelt
    Expertengruppe je Thema: S oder S+1 Köpfe

Die Joker gehen reihum auf die Stammgruppen und bekommen jeweils das
bisher kleinste Thema. Beide Aufteilungen bleiben dadurch bis auf einen
Kopf gleich groß. Ein drittes Mal dasselbe Thema in einer Stammgruppe wird
vermieden, solange es geht.

Eine Vorschau nennt die Zahlen schon beim Tippen. Bei nur einer
Stammgruppe warnt die App: jede Expertengruppe hätte dann eine Person.

## Wie es sich einfügt

`teams` bleibt die eine Liste, aus der Darstellung, Ziehen, Präsentation
und Bild-Export leben. Das Puzzle hält beide Aufteilungen daneben und
spiegelt die gewählte nach `teams`. Der Rest der App weiß nichts davon.

In der Stammansicht steht das Thema an der Person – in Liste, Präsentation
und Bild. In der Expertenansicht steht es in der Überschrift.

**Regeln, fixierte Personen, Stufen, Partnerhistorie und Rollen bleiben
außen vor** und werden im Hinweistext genannt. „Anna und Ben zusammen"
hieße dieselbe Stammgruppe, aber zwangsläufig verschiedene
Expertengruppen – halb wirkende Regeln wären schlimmer als keine.

Jeder Handeingriff beendet das Puzzle: wer aus einer Stammgruppe fliegt,
stünde in seiner Expertengruppe noch drin. Die Gruppen bleiben stehen, nur
der Umschalter verschwindet.

Pro-only. In Lite steht die Funktion als gesperrte Zeile in den
Einstellungen.

## Ergebnis der Code-Prüfung

**Hoch**

1. `takeSnapshot()` sicherte das Puzzle, `performUndo()` stellte es nicht
   wieder her. Nach dem Zurückgehen hätte der Umschalter auf eine
   Aufteilung gezeigt, die `teams` gar nicht mehr enthielt. Behoben, mit
   Prüfung durch `validJigsaw()` auch beim Zurückholen.

**Mittel**

2. Die Vorschau rechnete `Math.floor(N / T)` ein zweites Mal – dieselbe
   Verdopplung wie damals in `switchToSelectedClass()`. Die Mutation traf
   zwei Stellen und war nicht eindeutig zuzuordnen. Jetzt rechnet
   `jigsawCounts()` an einer Stelle für Vorschau und Ergebnis.

3. Die Joker-Verteilung war nicht belegt: der Test hatte nur einen Joker,
   die Mutation „alle Joker in dieselbe Gruppe" blieb unentdeckt. Neuer
   Ablauf mit 19 Namen auf 5 Themen prüft, dass sich die Gruppengrößen um
   höchstens einen Kopf unterscheiden.

**Mittel (aus der Laufzeitprüfung)**

4. `parseTopics()` suchte Dubletten mit `some()` über die bisherige Liste –
   die Suche wurde mit jeder Zeile teurer. Die Funktion läuft bei **jedem
   Tastendruck**. Wer eine Namensliste ins Themenfeld einfügt, hätte die
   Eingabe eingefroren: 5000 Zeilen brauchten 405 ms je Anschlag. Jetzt
   eine Merkliste mit `Object.create(null)` und Abbruch bei 20 Themen –
   1,0 ms, also Faktor 400. Ein Ablauf mit Zeitbudget hält das fest.

   `Object.create(null)` statt `{}`, weil ein Thema namens „constructor"
   sonst als schon vorhanden gälte und verschwände. Auch das ist belegt.

**Mittel (aus der Sicherheitsprüfung)**

5. Themen aus einer fremden Sicherung waren ungeprüft: `validJigsaw()`
   verlangte nur „nicht leerer Text". Eine präparierte Datei hätte ein
   Thema mit 100 000 Zeichen, Steuerzeichen oder 500 Themen mitbringen
   können. Kein Skriptrisiko – überall `textContent` –, aber genug, um
   Liste und Präsentation unbrauchbar zu machen. Themen laufen jetzt durch
   dieselbe Prüfung wie eigene Eingaben.

6. Die Datenschutzerklärung nannte die Puzzle-Themen nicht. Ergänzt,
   bevor etwas hochgeladen wird.

**Niedrig**

7. Der Infotext unter „Über FairMix" kannte das Gruppenpuzzle nicht.
   Ergänzt in `aboutP2`, deutsch und englisch.

8. `aboutLite` zählte die Pro-Funktionen ein zweites Mal auf – neben
   `FEATURES`, aus dem der Lite-Hinweis seine Liste baut. Beim Gruppenpuzzle
   liefen die beiden prompt auseinander. Der Absatz verweist jetzt auf den
   Knopf, die Aufzählung steht nur noch an einer Stelle.

**Ohne Befund**

- Laufzeit sonst unauffällig: 35 Namen auf 6 Themen in 0,035 ms, 999 Namen
  auf 20 Themen in 0,65 ms. Die Sicherung wächst um rund 1,6 KB je Klasse,
  weil beide Ansichten gespeichert werden.
- Kein `innerHTML` mit Themennamen, keine neue Plugin-Oberfläche, keine
  Netzwerkzugriffe. Themen im Bild-Export laufen über `fillText`.
- `validJigsaw()` prüft gespeicherte Puzzle-Daten strukturell: Themenindex
  im gültigen Bereich, beide Ansichten mit gleicher Kopfzahl. Ein Index
  ins Leere hätte die Expertenansicht abstürzen lassen. Sieben
  Beschädigungsfälle sind als Ablauf hinterlegt.
- Themennamen laufen durch dieselbe Säuberung wie Namen: Steuerzeichen
  raus, auf 40 Zeichen gekürzt, Dubletten verworfen, höchstens 20 Themen.
- Kein neuer Speicherschlüssel, keine Netzwerkzugriffe, `textContent`
  statt `innerHTML`.

Vierundzwanzig Mutationen, alle erkannt. Drei davon blieben im ersten
Anlauf unentdeckt und haben jeweils eine Lücke im Test aufgedeckt – die
Joker-Verteilung, die Themen-Obergrenze und der Vergleich der Kopfzahlen.

## Was die Tests nicht sehen

Ob die Themenmarke neben langen Namen auf einem schmalen Gerät noch
lesbar ist. Vor dem Store-Build auf dem Gerät prüfen: Stammansicht mit
langen Themennamen, Präsentationsmodus mit fünf Themen, Bild-Export.

## Prüfung vor dem Push

    node validate.js      # Struktur, Offline, Rechtstexte, Versionen, Lite-Schalter
    node smoketest.js     # 248 Abläufe – ruft sich selbst als Lite erneut auf
    node stresstest.js    # 3000 Gruppenbildungen
    ./mutate.sh           # nach einer eingebauten Mutation aufrufen
    ./build-lite.sh       # erzeugt lite/ und prüft es mit FAIRMIX_LITE=1

## Was die Tests nicht sehen

Layout und Icons. Vor jedem Store-Build auf dem Gerät: alle Seiten in
beiden Ausrichtungen, hell und dunkel, größte Systemschrift,
Präsentationsmodus scrollen, **beide Icons auf dem Startbildschirm**.

## Weiter offen

- Data-Safety-Formular (Partnerhistorie, gezogene Namen)
- Zahlungsprofil für Pro – ohne das lässt sich kein Preis setzen, und
  kostenlos → kostenpflichtig geht später nicht mehr
- Reihenfolge: erst Pro veröffentlichen, dann Lite. Der Umstiegsknopf in
  Lite zeigt sonst ins Leere.
