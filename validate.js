/* FairMix – Prüfskript. Läuft mit: node validate.js */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync('index.html', 'utf8');
let errors = [], warns = [], ok = [];
const E = m => errors.push(m);
const W = m => warns.push(m);
const O = m => ok.push(m);

/* ---------- Skriptblock isolieren ---------- */
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length !== 1) E(`Erwartet 1 Inline-Skript, gefunden: ${scripts.length}`);
const js = scripts.join('\n');

/* ---------- 1. Syntax ---------- */
try { new vm.Script(js, { filename: 'inline.js' }); O('JavaScript-Syntax gültig'); }
catch (e) { E(`Syntaxfehler: ${e.message}`); }

/* ---------- 2. i18n-Pakete extrahieren ---------- */
let packs = null;
try {
  const ctx = { console };
  vm.createContext(ctx);
  const start = js.indexOf('const i18n = {');
  const end = js.indexOf('\n};', start) + 3;
  vm.runInContext(js.slice(start, end) + '\nthis.__i18n = i18n;', ctx);
  packs = ctx.__i18n;
  O('i18n-Objekt lesbar');
} catch (e) { E(`i18n nicht lesbar: ${e.message}`); }

if (packs) {
  const de = Object.keys(packs.de), en = Object.keys(packs.en);
  const missingEn = de.filter(k => !en.includes(k));
  const missingDe = en.filter(k => !de.includes(k));
  if (missingEn.length) E(`Schlüssel fehlen in EN: ${missingEn.join(', ')}`);
  if (missingDe.length) E(`Schlüssel fehlen in DE: ${missingDe.join(', ')}`);
  if (!missingEn.length && !missingDe.length) O(`i18n vollständig (${de.length} Schlüssel in DE und EN)`);

  const emptyDe = de.filter(k => !String(packs.de[k]).trim());
  const emptyEn = en.filter(k => !String(packs.en[k]).trim());
  if (emptyDe.length) E(`Leere DE-Texte: ${emptyDe.join(', ')}`);
  if (emptyEn.length) E(`Leere EN-Texte: ${emptyEn.join(', ')}`);

  /* Schlüssel aus dem Markup */
  const attrKeys = new Set();
  for (const a of ['data-i18n', 'data-i18n-placeholder', 'data-i18n-title', 'data-i18n-aria']) {
    const re = new RegExp(`${a}="([^"]+)"`, 'g');
    for (const m of html.matchAll(re)) attrKeys.add(m[1]);
  }
  const missAttr = [...attrKeys].filter(k => !de.includes(k));
  if (missAttr.length) E(`Im HTML benutzte, aber nicht definierte Schlüssel: ${missAttr.join(', ')}`);
  else O(`Alle ${attrKeys.size} HTML-Schlüssel definiert`);

  /* Schlüssel aus t('...') */
  const tKeys = new Set([...js.matchAll(/\bt\('([A-Za-z0-9_]+)'\)/g)].map(m => m[1]));
  const missT = [...tKeys].filter(k => !de.includes(k));
  if (missT.length) E(`In t() benutzte, aber nicht definierte Schlüssel: ${missT.join(', ')}`);
  else O(`Alle ${tKeys.size} t()-Schlüssel definiert`);

  /* Ungenutzte Schlüssel */
  /* Schlüssel, die über Variablen adressiert werden (z. B. t(f.label)),
     erkennt man nur daran, dass sie irgendwo als Zeichenkette auftauchen. */
  const literals = new Set([...js.matchAll(/'([A-Za-z0-9_]+)'/g)].map(m => m[1]));
  const used = new Set([...attrKeys, ...tKeys, ...[...literals].filter(k => de.includes(k))]);
  const unused = de.filter(k => !used.has(k));
  if (unused.length) W(`Nicht verwendete Schlüssel: ${unused.join(', ')}`);
}

/* ---------- 3. Inline-Handler zeigen auf existierende Funktionen ---------- */
const declared = new Set([...js.matchAll(/^\s*function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]));
const handlerCalls = new Set();
for (const m of html.matchAll(/\bon(?:click|change|input|submit)="([^"]+)"/g)) {
  for (const c of m[1].matchAll(/([A-Za-z0-9_$]+)\s*\(/g)) handlerCalls.add(c[1]);
}
const missingFns = [...handlerCalls].filter(f => !declared.has(f));
if (missingFns.length) E(`Handler ohne Funktion: ${missingFns.join(', ')}`);
else O(`Alle ${handlerCalls.size} Inline-Handler aufgelöst`);

/* ---------- 4. Doppelte Funktionsnamen ---------- */
const fnList = [...js.matchAll(/^\s*function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
const dupFns = fnList.filter((f, i) => fnList.indexOf(f) !== i);
if (dupFns.length) E(`Doppelte Funktionsnamen: ${[...new Set(dupFns)].join(', ')}`);
else O('Keine doppelten Funktionsnamen');

/* ---------- 5. Doppelte IDs ---------- */
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const dupIds = ids.filter((v, i) => ids.indexOf(v) !== i);
if (dupIds.length) E(`Doppelte IDs: ${[...new Set(dupIds)].join(', ')}`);
else O(`Keine doppelten IDs (${ids.length} insgesamt)`);

/* ---------- 6. getElementById auf vorhandene Elemente ---------- */
const idSet = new Set(ids);
const looked = new Set([...js.matchAll(/getElementById\("([^"]+)"\)/g)].map(m => m[1]));
[...js.matchAll(/getElementById\('([^']+)'\)/g)].forEach(m => looked.add(m[1]));
const ghostIds = [...looked].filter(i => !idSet.has(i));
if (ghostIds.length) E(`getElementById auf fehlende IDs: ${ghostIds.join(', ')}`);
else O(`Alle ${looked.size} getElementById-Ziele vorhanden`);

/* ---------- 7. innerHTML nur zum Leeren ---------- */
const bad = [...js.matchAll(/\.innerHTML\s*=\s*([^;\n]+)/g)]
  .map(m => m[1].trim()).filter(v => v !== '""' && v !== "''");
if (bad.length) E(`innerHTML mit Inhalt (Injektionsrisiko): ${bad.join(' | ')}`);
else O('innerHTML wird nur zum Leeren verwendet');
if (/insertAdjacentHTML|document\.write|eval\(/.test(js)) E('Unsichere DOM-/Eval-Aufrufe gefunden');

/* ---------- 7b. Glücksrad: Drehpunkt vollständig definiert ---------- */
const rotoren = [...html.matchAll(/<g id="(wheelRotor[A-Za-z]*)"([^>]*)>/g)];
if (!rotoren.length) E('Keine Rad-Gruppen im Markup gefunden');
const ohneKlasse = rotoren.filter(m => !/class="[^"]*\bwheel-rotor\b/.test(m[2])).map(m => m[1]);
if (ohneKlasse.length) E(`Rad-Gruppen ohne Klasse wheel-rotor: ${ohneKlasse.join(', ')}`);
if (!/\.wheel-rotor\s*\{[^}]*transform-box:\s*view-box/.test(html))
  E('.wheel-rotor ohne transform-box: view-box – die Scheibe verrutscht nach der Drehung');
if (!/\.wheel-rotor\s*\{[^}]*transform-origin:\s*100px\s+100px/.test(html))
  E('.wheel-rotor ohne transform-origin: 100px 100px');
const raeder = [...js.matchAll(/rotor:\s*"([^"]+)"/g)].map(m => m[1]);
const fehlend = raeder.filter(r => !rotoren.some(m => m[1] === r));
if (fehlend.length) E(`WHEELS verweist auf fehlende Rad-Gruppen: ${fehlend.join(', ')}`);
if (!errors.some(e => /Rad-Gruppen|wheel-rotor/.test(e)))
  O(`Alle ${rotoren.length} Glücksräder mit korrektem Drehpunkt`);

/* ---------- 8. Keine externen Ressourcen (Offline-Fähigkeit) ---------- */
const ext = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map(m => m[1]);
if (ext.length) E(`Externe Ressourcen gefunden: ${ext.join(', ')}`);
else O('Keine externen Ressourcen – vollständig offline');
if (/html2canvas/.test(html)) E('Verweis auf html2canvas noch vorhanden');

/* ---------- 9. Keine Browser-Dialoge mehr ---------- */
const natives = [...js.matchAll(/(?:^|[^.\w])(alert|confirm|prompt)\s*\(/g)].map(m => m[1]);
if (natives.length) E(`Native Dialoge gefunden: ${[...new Set(natives)].join(', ')}`);
else O('Keine nativen alert/confirm/prompt');

/* ---------- 10. Alle Seiten erreichbar ---------- */
const pages = [...html.matchAll(/<div id="(page[A-Za-z]+)" class="page/g)].map(m => m[1]);
const targets = new Set([...html.matchAll(/showPage\('([^']+)'\)/g)].map(m => m[1]));
const unreachable = pages.filter(p => !targets.has(p));
if (unreachable.length) E(`Seiten ohne Navigationsziel: ${unreachable.join(', ')}`);
else O(`Alle ${pages.length} Seiten erreichbar`);
const ghostPages = [...targets].filter(p => !pages.includes(p));
if (ghostPages.length) E(`showPage auf fehlende Seiten: ${ghostPages.join(', ')}`);

/* ---------- 11. Manifest, Service Worker, Icons ---------- */
const mf = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const need = ['name', 'short_name', 'start_url', 'display', 'icons', 'id', 'scope'];
const miss = need.filter(k => !(k in mf));
if (miss.length) E(`manifest.json fehlt: ${miss.join(', ')}`);
else O('manifest.json vollständig');
const sizes = mf.icons.map(i => i.sizes);
if (!sizes.includes('192x192') || !sizes.includes('512x512')) E('manifest.json braucht 192x192 und 512x512');
if (!mf.icons.some(i => (i.purpose || '').includes('maskable'))) E('manifest.json braucht ein maskable-Icon');

const sw = fs.readFileSync('sw.js', 'utf8');
if (!/activate/.test(sw))       E('sw.js ohne activate-Handler (alte Caches bleiben liegen)');
if (!/caches\.delete/.test(sw)) E('sw.js löscht alte Caches nicht');
if (!/SKIP_WAITING/.test(sw))   E('sw.js reagiert nicht auf SKIP_WAITING');

/* Alle im SW gelisteten Dateien müssen existieren */
const assets = [...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]).filter(Boolean);
const missingAssets = assets.filter(a => !fs.existsSync(a));
if (missingAssets.length) E(`sw.js cached nicht vorhandene Dateien: ${missingAssets.join(', ')}`);
else O(`Alle ${assets.length} gecachten Dateien vorhanden`);

/* Im HTML referenzierte lokale Dateien */
const locals = [...html.matchAll(/(?:src|href)="(?!https?:|data:|#)([^"]+)"/g)].map(m => m[1])
  .filter(f => f !== 'cordova.js');
const missingLocal = locals.filter(f => !fs.existsSync(f));
if (missingLocal.length) E(`Im HTML verlinkte, aber fehlende Dateien: ${missingLocal.join(', ')}`);
else O(`Alle ${locals.length} verlinkten Dateien vorhanden`);

/* ---------- 12. config.xml ---------- */
const cfg = fs.readFileSync('config.xml', 'utf8');
for (const [re, msg] of [
  [/android-versionCode="\d+"/, 'config.xml ohne android-versionCode'],
  [/android-targetSdkVersion"\s+value="3[6-9]"/, 'config.xml zielt nicht auf API 36+'],
  [/icon[^>]+foreground/, 'config.xml ohne adaptives Icon'],
  [/socialsharing/, 'config.xml ohne Share-Plugin (Export bricht)'],
  [/Orientation"\s+value="(default|sensor|landscape)"/,
   'config.xml sperrt das Hochformat – der Präsentationsmodus braucht Querformat']
]) if (!re.test(cfg)) E(msg);
if (!errors.some(e => e.startsWith('config.xml'))) O('config.xml vollständig');

/* ---------- 12b. iOS-Plattform ----------
   Jeder Punkt hier ist ein Rueckweisungsgrund bei App Store Connect, und
   jeder faellt erst nach der Verarbeitung auf – die Build-Nummer ist dann
   verbraucht und muss angehoben werden. Deshalb pruefen wir vor dem Build. */
/* Der Lite-Build ist bewusst Android-only: eine kostenlose Zweit-App im
   App Store waere nach Apples Richtlinie 4.3 (doppelte Apps) angreifbar.
   build-lite.sh kopiert die iOS-Dateien deshalb gar nicht mit – die
   Pruefungen hier wuerden ins Leere laufen und den Lite-Build rot faerben.
   Dieselbe Ausnahme gilt schon fuer die Webfassung der Rechtstexte.

   Die Umgebungsvariable wird hier direkt gelesen statt ueber die Konstante
   istLite weiter unten: dieser Block steht frueher in der Datei, und ein
   const ist vorher nicht zugreifbar. */
if (process.env.FAIRMIX_LITE === '1') {
  O('iOS-Plattform – im Lite-Build nicht geprüft');
} else {
const iosBlock = (cfg.match(/<platform name="ios">[\s\S]*?<\/platform>/) || [''])[0];
if (!iosBlock) {
  E('config.xml ohne <platform name="ios"> – der iOS-Build hat keine Grundlage');
} else {
  for (const [re, msg] of [
    [/ios-CFBundleVersion="\d+"/, 'config.xml ohne ios-CFBundleVersion (Uploads mit gleicher Nummer weist Apple ab)'],
    [/deployment-target"\s+value="1[4-9]/, 'config.xml ohne deployment-target 14.0+'],
    [/ITSAppUsesNonExemptEncryption/, 'config.xml ohne Export-Erklärung – jeder Upload fragt sonst nach'],
    [/NSPhotoLibraryAddUsageDescription/, 'config.xml ohne Foto-Hinweis – "Bild sichern" beendet die App'],
    [/StatusBarStyle"\s+value="lightcontent"/, 'config.xml ohne helle Statusleiste – schwarze Uhrzeit auf dunklem Kopf'],
    [/icon-1024\.png/, 'config.xml ohne 1024er-Store-Icon'],
    [/<splash /, 'config.xml ohne Startbild – cordova-ios legt sonst kein Storyboard an']
  ]) if (!re.test(iosBlock) && !re.test(cfg)) E(msg);

  if (!/cordova-plugin-statusbar/.test(cfg)) {
    E('config.xml ohne Statusleisten-Plugin – StatusBarStyle bleibt wirkungslos');
  }

  /* Das Privacy-Manifest kommt bewusst NICHT ueber <resource-file> ins
     Projekt: cordova-ios 8 legt selbst eines an, ein zweiter Eintrag fuehrt
     zu "duplicate output file" und bricht den Xcode-Build ab. Stattdessen
     ueberschreibt der Workflow das mitgelieferte Manifest. Geprueft wird
     deshalb hier, dass dieser Weg auch wirklich existiert. */
  const wf = path.join('.github', 'workflows', 'ios.yml');
  if (fs.existsSync(wf)) {
    const y = fs.readFileSync(wf, 'utf8');
    if (!/PrivacyInfo\.xcprivacy/.test(y) || !/CA92\.1/.test(y)) {
      E('ios.yml ersetzt das mitgelieferte Privacy-Manifest nicht – App Store Connect weist den Upload zurück');
    }
  }

  if (/<resource-file[^>]*PrivacyInfo\.xcprivacy/.test(cfg)) {
    E('config.xml bindet PrivacyInfo.xcprivacy als resource-file ein – das erzeugt eine zweite Kopie und bricht den Xcode-Build ab');
  }

  /* Die Datei muss auch da sein, nicht nur erwaehnt. */
  if (!fs.existsSync(path.join('res', 'ios', 'PrivacyInfo.xcprivacy'))) {
    E('res/ios/PrivacyInfo.xcprivacy fehlt – App Store Connect weist den Upload zurück');
  } else {
    const pm = fs.readFileSync(path.join('res', 'ios', 'PrivacyInfo.xcprivacy'), 'utf8');
    if (!/NSPrivacyTracking/.test(pm))          E('PrivacyInfo.xcprivacy ohne NSPrivacyTracking');
    if (!/NSPrivacyCollectedDataTypes/.test(pm)) E('PrivacyInfo.xcprivacy ohne NSPrivacyCollectedDataTypes');
    /* FairMix erhebt nichts. Stuende hier etwas anderes, widerspraeche das
       der Datenschutzerklaerung – und das faellt im Review auf. */
    if (/<true\/>[\s\S]{0,80}NSPrivacyTracking|NSPrivacyTracking<\/key>\s*<true\/>/.test(pm)) {
      E('PrivacyInfo.xcprivacy meldet Tracking, die Datenschutzerklärung schließt es aus');
    }
  }

  /* Der iPad-Anker ist kein Schoenheitsfehler: ohne ihn bricht UIKit die
     App beim Teilen ab. Die Pruefung haengt an deliverFile(). */
  if (!/iPadPopupCoordinates/.test(html)) {
    E('deliverFile() übergibt keine iPadPopupCoordinates – Teilen stürzt auf dem iPad ab');
  }

  /* iOS sperrt einen AudioContext, der ausserhalb einer Nutzergeste
     entsteht. Ohne unlockAudio() im Startpfad bliebe der Weckton stumm. */
  if (!/function unlockAudio\s*\(/.test(html)) {
    E('unlockAudio() fehlt – der Weckton der Uhr bleibt auf iOS stumm');
  } else if (!/function startTimer\s*\(\)\s*\{[\s\S]{0,200}?unlockAudio\(\)/.test(html)) {
    E('startTimer() schaltet den Ton nicht frei – iOS lässt den AudioContext gesperrt');
  }

  if (!errors.some(e => /^(config\.xml ohne (ios|deployment|ITS|NS|Privacy|Status|Startbild)|config\.xml bindet|ios\.yml|res\/ios|PrivacyInfo|deliverFile|unlockAudio|startTimer)/.test(e))) {
    O('iOS-Plattform vollständig');
  }
}
}

/* ---------- 12a. hidden wirkt auch gegen display-Klassen ---------- */
/* Der Browser blendet [hidden] nur über sein eigenes Stylesheet aus. Jede
   Klasse mit display: … hebelt das aus, und der Smoketest sieht es nicht,
   weil sein DOM kein CSS kennt. Genau so standen "Stammgruppen" und
   "Expertengruppen" sichtbar auf der Seite, während die Logik sie für
   versteckt hielt. */
const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
if (!/\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/.test(css))
  E('Regel [hidden] { display: none !important; } fehlt – ausgeblendete Elemente mit display-Klasse bleiben sichtbar');
else {
  const mitDisplay = new Set();
  for (const m of css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g))
    if (/\bdisplay\s*:/.test(m[2])) mitDisplay.add(m[1]);

  const markup = html.slice(html.indexOf('</style>'));
  const betroffen = [];
  for (const m of markup.matchAll(/<\w+([^>]*\bhidden\b[^>]*)>/g)) {
    const kl = /class="([^"]*)"/.exec(m[1]);
    if (!kl) continue;
    if (kl[1].split(/\s+/).some(c => mitDisplay.has(c))) {
      const id = /id="([^"]*)"/.exec(m[1]);
      betroffen.push(id ? id[1] : kl[1]);
    }
  }
  O(`hidden schlägt display durch (${betroffen.length} Element(e) darauf angewiesen)`);
}

/* ---------- 12a1. iOS zoomt nicht von selbst ---------- */
/* Zwei Ursachen, beide nur auf iOS sichtbar und fuer den Smoketest
   unsichtbar, weil sein DOM kein CSS kennt:
   1. Doppeltipp-Zoom: schnelles Durchtippen der Stufen zoomte die Seite.
      Abhilfe ist touch-action: manipulation auf html – ohne Timer.
   2. Fokus-Zoom: WebKit zoomt in jedes Formularfeld unter 16 px. */
{
  const zoomFehler = [];
  /* Kommentare vor einer Regel landen sonst im Selektortext. */
  const cssOhneKommentar = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const htmlRegel = [...cssOhneKommentar.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .some(m => m[1].split(',').map(x => x.trim()).includes('html') &&
               /touch-action\s*:\s*manipulation/.test(m[2]));
  if (!htmlRegel) zoomFehler.push('touch-action: manipulation auf html fehlt – iOS zoomt bei Doppeltipp');

  /* Klassen und IDs, die an Formularfeldern haengen – im Markup und in el(). */
  const feldSel = new Set(['input', 'select', 'textarea']);
  const markupTeil = html.slice(html.indexOf('</style>'));
  for (const m of markupTeil.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    if (/type="(checkbox|radio|file|hidden)"/.test(m[2])) continue;
    const id = /\bid="([^"]+)"/.exec(m[2]); if (id) feldSel.add('#' + id[1]);
    const kl = /\bclass="([^"]+)"/.exec(m[2]);
    if (kl) kl[1].split(/\s+/).forEach(c => feldSel.add('.' + c));
  }
  for (const m of js.matchAll(/el\(\s*"(input|select|textarea)"\s*,\s*\{\s*className:\s*"([\w -]+)"/g))
    m[2].split(/\s+/).forEach(c => feldSel.add('.' + c));

  for (const m of cssOhneKommentar.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const gr = /font-size\s*:\s*(\d+(?:\.\d+)?)px/.exec(m[2]);
    if (!gr || Number(gr[1]) >= 16) continue;
    const sels = m[1].split(',').map(x => x.trim()).filter(Boolean);
    const trifft = sels.filter(sel => {
      const letzter = sel.split(/\s+/).pop();
      if (/\[type="(checkbox|radio)"\]/.test(letzter)) return false;
      const teile = letzter.match(/^[a-z]+|[.#][\w-]+/g) || [];
      return teile.some(t => feldSel.has(t));
    });
    if (trifft.length) zoomFehler.push(`${trifft.join(', ')} hat ${gr[1]}px – iOS zoomt beim Antippen (mindestens 16px)`);
  }
  zoomFehler.forEach(E);
  if (!zoomFehler.length) O(`iOS-Zoom abgesichert (Doppeltipp und ${feldSel.size} Formularfeld-Selektoren ≥ 16px)`);
}

/* Die Obergrenze der gemerkten Aufgaben steht in Zahl und Text. */
{
  const tm = (js.match(/const TASK_MAX\s*=\s*(\d+)/) || [])[1];
  if (!tm) E('TASK_MAX fehlt');
  else if (packs && ['de', 'en'].some(l => String(packs[l].msgTaskLimit || '').indexOf(tm) === -1))
    E(`msgTaskLimit nennt nicht die Obergrenze ${tm}`);
}

/* ---------- 12a2. Vom Skript gesetzte Klassen gibt es auch im CSS ---------- */
/* Zweite Hälfte derselben Fehlerklasse: das Skript schaltet eine Klasse
   ein, die im Stylesheet gar nicht steht. Die Logik meldet Erfolg, sichtbar
   ändert sich nichts, und der Smoketest merkt es nicht – sein DOM kennt
   kein CSS. Deshalb hier der Abgleich. */
{
  const inCss = new Set();
  for (const m of css.matchAll(/\.([\w-]+)/g)) inCss.add(m[1]);

  const ausJs = new Set();
  for (const m of js.matchAll(/classList\.(?:add|toggle|remove)\(\s*["']([\w-]+)["']/g)) ausJs.add(m[1]);
  /* Der Lookahead schliesst zusammengesetzte Namen aus: bei
     className: "level-btn lvl-" + stufe ist "lvl-" nur ein Anfang und
     steht zu Recht nicht als eigene Regel im CSS. */
  for (const m of js.matchAll(/className:\s*["']([\w -]+)["'](?!\s*\+)/g))
    m[1].split(/\s+/).filter(Boolean).forEach(c => ausJs.add(c));
  for (const m of js.matchAll(/className\s*=\s*["']([\w -]+)["'](?!\s*\+)/g))
    m[1].split(/\s+/).filter(Boolean).forEach(c => ausJs.add(c));

  const fehlend = [...ausJs].filter(c => !inCss.has(c)).sort();
  if (fehlend.length) E(`Klassen ohne CSS-Regel: ${fehlend.join(', ')}`);
  else O(`Alle ${ausJs.size} vom Skript gesetzten Klassen sind im CSS definiert`);
}

/* ---------- 12b. Versionsnummern stimmen überein ---------- */
/* Drei Stellen nennen dieselbe Version. Liefen sie auseinander, zeigte
   die App im Store eine andere Nummer als unter "Über FairMix" – und der
   Fehlerbericht eines Nutzers ließe sich keinem Stand mehr zuordnen. */
const appVer = (js.match(/const APP_VERSION\s*=\s*"([\d.]+)"/) || [])[1];
const cfgVer = (cfg.match(/\sversion="([\d.]+)"/) || [])[1];
const cfgCode = (cfg.match(/android-versionCode="(\d+)"/) || [])[1];
const readme = fs.readFileSync('README.md', 'utf8');
if (!appVer) E('APP_VERSION nicht gefunden');
else if (appVer !== cfgVer) E(`Version weicht ab: APP_VERSION ${appVer}, config.xml ${cfgVer}`);
else if (!readme.includes(appVer)) E(`README.md nennt Version ${appVer} nicht`);
else if (cfgCode && !readme.includes(cfgCode)) E(`README.md nennt versionCode ${cfgCode} nicht`);

/* Der Cache-Name des Service Workers muss die Version mittragen. Bleibt er
   beim Anheben stehen, holt der activate-Handler nichts weg und ein
   Rückkehrer der Webfassung bekommt weiter die alte index.html. Im
   Cordova-Build fällt das nicht auf – dort ist der Worker abgeschaltet. */
const swCache = (sw.match(/const CACHE\s*=\s*'([^']+)'/) || [])[1];
if (!swCache) E('sw.js ohne Cache-Namen');
else if (!appVer) { /* schon oben gemeldet */ }
else if (!swCache.endsWith(appVer))
  E(`sw.js cached unter "${swCache}", die App meldet sich als ${appVer} – alte Dateien bleiben liegen`);

if (appVer && cfgVer === appVer && readme.includes(appVer) && swCache && swCache.endsWith(appVer))
  O(`Version ${appVer} (versionCode ${cfgCode}) überall gleich, auch im Cache-Namen`);

/* ---------- 12c. Lite/Pro-Schalter ---------- */
/* Mit FAIRMIX_LITE=1 prueft dieses Skript den erzeugten Lite-Build,
   sonst den Pro-Stand im Wurzelverzeichnis. */
const istLite = process.env.FAIRMIX_LITE === '1';
const liteFlag = js.match(/const IS_LITE\s*=\s*(true|false);/);
if (!liteFlag) E('Schalter IS_LITE fehlt – build-lite.sh findet nichts zum Umstellen');
else if ((liteFlag[1] === 'true') !== istLite)
  E(istLite ? 'IS_LITE steht auf false – der Lite-Build wäre eine Kopie von Pro'
            : 'IS_LITE steht auf true – im Hauptzweig gehört Pro ausgeliefert');

const sperren = (js.match(/const LITE_LOCKED = \[([^\]]*)\]/) || [])[1];
if (!sperren) E('LITE_LOCKED fehlt');
else {
  const keys = [...sperren.matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  const featBlock = js.slice(js.indexOf('const FEATURES = ['),
                             js.indexOf('];', js.indexOf('const FEATURES = [')));
  const featKeys = [...featBlock.matchAll(/key:\s*'([a-z]+)'/g)].map(m => m[1]);
  const unbekannt = keys.filter(k => !featKeys.includes(k));
  if (unbekannt.length) E(`LITE_LOCKED nennt Funktionen, die es nicht gibt: ${unbekannt.join(', ')}`);
  if (!keys.length) E('LITE_LOCKED ist leer – Lite wäre mit Pro identisch');
}

/* Der Export muss die Sperre überleben: er ist in Lite der einzige Weg,
   die eigenen Namen nach Pro mitzunehmen. */
if (!/function canExport\(\)\s*\{\s*return isBasic\(\) \|\|/.test(js))
  E('canExport hängt nicht am Lite-Schalter – Lite käme ohne Export nicht zu Pro');
if (!/lite: isBasic\(\)/.test(js)) E('Die Sicherung kennzeichnet ihre Herkunft nicht');
if (!/data\.lite === true/.test(js))
  E('Import wertet die Herkunft nicht aus – Pro startete nach einer Lite-Sicherung ohne Zusatzfunktionen');

/* Der Umstiegshinweis ist ein Overlay und muss wie die übrigen auf die
   Zurück-Taste reagieren, sonst verlässt sie die App. */
const zurueck = js.slice(js.indexOf('"backbutton"'), js.indexOf('"backbutton"') + 700);
if (zurueck.indexOf('liteInfoIsOpen') === -1 ||
    zurueck.indexOf('liteInfoIsOpen') > zurueck.indexOf('exitApp'))
  E('Zurück-Taste schließt den Lite-Hinweis nicht, bevor sie die App beendet');

/* Zwei Play-Store-Eintraege brauchen zwei Kennungen. Deckten sie sich,
   ueberschriebe ein Build den anderen – und nach der Veroeffentlichung
   laesst sich daran nichts mehr aendern. */
const paket = (cfg.match(/<widget id="([\w.]+)"/) || [])[1];
const angezeigt = (cfg.match(/<name>([^<]+)<\/name>/) || [])[1] || '';
if (!paket) E('config.xml ohne Paketkennung');
else if (istLite && !/\.lite$/.test(paket)) E(`Lite-Build traegt die Kennung ${paket}`);
else if (!istLite && /\.lite$/.test(paket)) E(`Pro-Build traegt eine Lite-Kennung: ${paket}`);
if (istLite && !/Lite/.test(angezeigt)) E(`Lite-Build heisst im Launcher "${angezeigt}"`);
if (!istLite && /Lite/.test(angezeigt)) E(`Pro-Build heisst im Launcher "${angezeigt}"`);

const store = (js.match(/const PRO_STORE_URL = "([^"]+)"/) || [])[1];
if (!store) E('PRO_STORE_URL fehlt');
else if (!/^https:\/\/play\.google\.com\/store\/apps\/details\?id=[\w.]+$/.test(store))
  E(`PRO_STORE_URL sieht nicht nach einem Play-Store-Eintrag aus: ${store}`);
/* Der Umstiegsknopf muss auf Pro zeigen, nicht auf die eigene App. */
if (store && paket && istLite && store.indexOf(paket) !== -1)
  E('PRO_STORE_URL verweist auf die Lite-Fassung selbst');
if (!errors.some(e => /IS_LITE|LITE_LOCKED|canExport|Sicherung|Import wertet|Zurück-Taste|PRO_STORE_URL|Kennung|Launcher/.test(e)))
  O(`Lite/Pro-Schalter vollständig verdrahtet (${istLite ? 'Lite' : 'Pro'}-Build)`);

/* ---------- 13. Rechtstexte: vollständig und widerspruchsfrei ---------- */
const legal = {
  'impressum.html':      fs.readFileSync('impressum.html', 'utf8'),
  'datenschutz.html':    fs.readFileSync('datenschutz.html', 'utf8'),
  'impressum-en.html':   fs.readFileSync('impressum-en.html', 'utf8'),
  'datenschutz-en.html': fs.readFileSync('datenschutz-en.html', 'utf8'),
  'config.xml':          cfg
};
/* Die englischen Fassungen sind Uebersetzungen derselben Angaben. Sie
   durchlaufen dieselben Pruefungen: Anbieter, Anschrift, Kontakt. Eine
   Uebersetzung, die den Anbieter nicht mehr nennt, waere wertlos. */
const RECHTSTEXTE = ['impressum.html', 'datenschutz.html',
                     'impressum-en.html', 'datenschutz-en.html'];
const MAIL = 'smaehlmann.appdev@gmail.com';
const MUST = ['Wisdompeak Apps', 'Simon Mählmann', 'Oderstraße 13', '28844 Weyhe'];

for (const [file, text] of Object.entries(legal)) {
  if (!text.includes(MAIL)) E(`${file} nennt nicht die Kontaktadresse ${MAIL}`);
  if (/info@fairmix\.de|fairmix\.de|Simon Mähl[^m]/.test(text)) E(`${file} enthält veraltete Anbieterangaben`);
}
for (const f of RECHTSTEXTE) {
  const fehlt = MUST.filter(m => !legal[f].includes(m));
  if (fehlt.length) E(`${f} fehlt: ${fehlt.join(', ')}`);
}
if (/class="todo"|Bitte hier|PLATZHALTER|TODO/i.test(RECHTSTEXTE.map(f => legal[f]).join('')))
  E('In den Rechtstexten steht noch ein Platzhalter');
if (/ec\.europa\.eu\/consumers\/odr|OS-Plattform|Online-Streitbeilegung/.test(legal['impressum.html']))
  E('Impressum verweist auf die abgeschaltete OS-Plattform (abmahnfähig)');
if (!/§ 5 DDG/.test(legal['impressum.html'])) E('Impressum ohne Bezug auf § 5 DDG');
if (!/§ 5 DDG/.test(legal['impressum-en.html'])) E('Englisches Impressum ohne Bezug auf § 5 DDG');
/* Seit Oktober 2026 ist eine USt-IdNr. zugeteilt. Ihre Angabe ist nach
   § 5 Abs. 1 Nr. 6 DDG Pflicht; fehlt sie in einer Sprache, ist das abmahnfaehig.
   Format: DE plus neun Ziffern. Beide Fassungen muessen dieselbe Nummer nennen. */
{
  const ust = f => (legal[f].match(/\bDE\d{9}\b/g) || []);
  const de = ust('impressum.html'), en = ust('impressum-en.html');
  if (de.length !== 1) E('Impressum nennt die USt-IdNr. nicht genau einmal (DE + 9 Ziffern)');
  if (en.length !== 1) E('Englisches Impressum nennt die USt-IdNr. nicht genau einmal (DE + 9 Ziffern)');
  if (de.length === 1 && en.length === 1 && de[0] !== en[0])
    E(`USt-IdNr. abweichend: deutsch ${de[0]}, englisch ${en[0]}`);
}

/* Jede Seite muss ihre Gegenstuecke erreichbar machen: die andere Sprache
   und den jeweils anderen Rechtstext. Faellt ein Verweis weg, landen
   Nutzer in einer Sackgasse - im Web wie in der App. */
const VERWEISE = {
  'impressum.html':      ['datenschutz.html', 'impressum-en.html'],
  'datenschutz.html':    ['impressum.html', 'datenschutz-en.html'],
  'impressum-en.html':   ['datenschutz-en.html', 'impressum.html'],
  'datenschutz-en.html': ['impressum-en.html', 'datenschutz.html']
};
for (const [f, ziele] of Object.entries(VERWEISE))
  for (const z of ziele)
    if (!legal[f].includes('href="' + z + '"')) E(`${f} verweist nicht auf ${z}`);
if (!errors.some(e => /impressum|datenschutz|config\.xml nennt/.test(e))) O('Rechtstexte vollständig und widerspruchsfrei, deutsch und englisch');

/* ---------- 13b. Webfassung der Rechtstexte ---------- */
/* docs/rechtliches/fairmix/ wird von Hand ins oeffentliche Repo
   simaehlmann-cloud.github.io kopiert und ist die Datenschutz- und
   Support-Adresse in beiden Stores. Sie entsteht aus denselben Dateien wie
   die Fassung in der App. Läuft sie auseinander, zeigt der Store etwas
   anderes als die App – bei einer Datenschutzerklärung kein
   Schönheitsfehler, sondern eine Falschangabe. */
/* Nur im Quellbaum. build-lite.sh legt kein docs/ an: die Rechtstexte im
   Web gelten für beide Fassungen, und der Lite-Build hat mit der
   veröffentlichten Adresse nichts zu tun. */
if (istLite) {
  O('Webfassung der Rechtstexte – im Lite-Build nicht geprüft');
} else {
  const legalGen = require('./make-legal-pages.js');
  const proStore = (js.match(/const PRO_STORE_URL = "([^"]+)"/) || [])[1];
  if (proStore && legalGen.STORE_URL !== proStore)
    E(`make-legal-pages.js verweist auf ${legalGen.STORE_URL}, die App auf ${proStore}`);

  const docsVeraltet = [];
  try {
    for (const [ziel, soll] of Object.entries(legalGen.erwarteteDateien())) {
      if (!fs.existsSync(ziel)) { docsVeraltet.push(ziel + ' (fehlt)'); continue; }
      if (fs.readFileSync(ziel, 'utf8') !== soll) docsVeraltet.push(ziel);
    }
  } catch (e) { docsVeraltet.push('nicht erzeugbar: ' + e.message); }

  /* Die Umformung muss gegriffen haben: Im Web gibt es keine App, zu der
     man zurueckkehren koennte. Und kein Store-Link – die Seite steht auch
     im App-Store-Eintrag (Richtlinie 2.3.10). Die Uebersicht muss alle
     vier Rechtstexte erreichen, sie ist zugleich die Support-Adresse. */
  try {
    const web = legalGen.erwarteteDateien();
    for (const [ziel, inhalt] of Object.entries(web)) {
      if (/Zurück zur App|Back to the app/.test(inhalt)) docsVeraltet.push(ziel + ' (Rückverweis „zur App“ im Web)');
      if (/play\.google\.com|apps\.apple\.com/.test(inhalt)) docsVeraltet.push(ziel + ' (Store-Link im Web)');
    }
    const uebersicht = web[require('path').join(legalGen.ZIEL, 'index.html')] || '';
    for (const f of ['datenschutz.html', 'impressum.html', 'datenschutz-en.html', 'impressum-en.html'])
      if (!uebersicht.includes('href="' + f + '"')) docsVeraltet.push('Übersicht ohne Verweis auf ' + f);
    if (!/mailto:/.test(uebersicht)) docsVeraltet.push('Übersicht ohne Kontaktadresse (Support-URL)');
  } catch (e) { /* oben schon gemeldet */ }

  if (docsVeraltet.length)
    E(`Webfassung veraltet – "node make-legal-pages.js" ausführen: ${docsVeraltet.join(', ')}`);
  else O('Webfassung der Rechtstexte (docs/rechtliches/fairmix) deckt sich mit der App');
}

/* ---------- 14. Android-Ressourcen kollisionsfrei ---------- */
const colors = fs.readFileSync('res/android/colors.xml', 'utf8');
const colorNames = [...colors.matchAll(/<color name="([^"]+)"/g)].map(m => m[1]);
const reserved = colorNames.filter(n => /^(cdv_|android_)/.test(n));
if (reserved.length) E(`colors.xml belegt von Cordova erzeugte Namen: ${reserved.join(', ')}`);
const referenced = [...cfg.matchAll(/@color\/([\w]+)/g)].map(m => m[1]);
const undefinedColors = [...new Set(referenced)].filter(n => !colorNames.includes(n));
if (undefinedColors.length) E(`config.xml verweist auf fehlende Farben: ${undefinedColors.join(', ')}`);
if (!reserved.length && !undefinedColors.length) O('Android-Farbressourcen kollisionsfrei');

/* ---------- 15. Export: nur Daten-URIs teilen ---------- */
if (/fileEntry\.toURL|resolveLocalFileSystemURL|createWriter/.test(js))
  E('Export nutzt noch Dateisystem-Pfade – ab Android 7 nicht teilbar');
if (!/blobToDataUrl/.test(js)) E('Export baut keine Daten-URI');
if (!/subject:\s*filename/.test(js)) E('Dateiname wird dem Share-Plugin nicht als subject übergeben');
if (/cordova-plugin-file"/.test(cfg)) E('config.xml enthält ein nicht mehr genutztes Dateisystem-Plugin');
if (!errors.some(e => /Export|Dateiname|Dateisystem/.test(e))) O('Export teilt ausschließlich Daten-URIs');

/* ---------- 15b. Namen in Gruppenzeilen behalten Platz ---------- */
/* Seit 2.0 stehen rechts in jeder Zeile drei Sortierknoepfe und das
   Entfernen. Eine Marke daneben (Thema im Gruppenpuzzle) liess dem Namen
   auf dem Telefon 0 px; er brach Buchstabe fuer Buchstabe um. Marken
   gehoeren deshalb unter den Namen – und duerfen dort nicht auf „A…“
   gekuerzt werden (Abwehr/Angriff). Gefunden beim Erzeugen der
   Store-Bilder fuer 2.1. */
{
  const vorher = errors.length;
  if (/row\.appendChild\(el\("span",\s*\{\s*className:\s*"topic-tag"/.test(js))
    E('Themenmarke steht neben dem Namen statt darunter – der Name wird auf dem Telefon auf 0 px gedrückt');
  if (!/nameSpan\.appendChild\(el\("span",\s*\{\s*className:\s*"topic-tag member-position",\s*text:\s*jigsaw\.topics/.test(js))
    E('Themenmarke im Gruppenpuzzle nicht unter dem Namen');
  const regel = (css.match(/\.topic-tag\.member-position\s*\{([^}]*)\}/) || [])[1] || '';
  if (!/max-width:\s*100%/.test(regel) || !/text-overflow:\s*clip/.test(regel))
    E('.topic-tag.member-position fehlt oder kürzt Marken (max-width: 100%, text-overflow: clip nötig)');
  if (errors.length === vorher) O('Marken unter dem Namen, ungekürzt – Namen behalten in Gruppenzeilen Platz');
}

/* ---------- 16. iOS-Kaufbruecke: Bestandsschutz und Aufrufe ---------- */
/* Die Swift-Datei laeuft in keinem lokalen Test. Was hier steht, sind die
   Stellen, an denen ein Versehen zahlende Altkaeufer sperrt oder die App
   verschenkt – sie sollen nicht erst im App Store auffallen. */
{
  const swiftPfad = 'plugins/fairmix-store/src/ios/FairMixStore.swift';
  const swift = fs.existsSync(swiftPfad) ? fs.readFileSync(swiftPfad, 'utf8') : '';
  const vorher = errors.length;
  /* Der Lite-Build (build-lite.sh) kopiert nur App und Pruefkette, kein
     natives Plugin – Lite ist Android und hat keinen In-App-Kauf. */
  if (istLite) O('iOS-Kaufbruecke – im Lite-Build nicht geprüft');
  else if (!swift) E('FairMixStore.swift fehlt');
  else {
    /* Migrationsgrenze: alle bezahlten Builds liegen darunter. Wer sie mit
       der Buildnummer anhebt, verschenkt Pro an jeden Neuinstallierer. */
    const grenze = (swift.match(/firstFreeBuild\s*=\s*(\d+)/) || [])[1];
    if (grenze !== '20000') E(`firstFreeBuild ist ${grenze || 'nicht gesetzt'}, muss 20000 bleiben (Migrationsgrenze, keine Buildnummer)`);
    /* Stichtag fuer die Preisumstellung: muss ein gueltiger UTC-Zeitpunkt
       sein. Ein Tippfehler liefert in Swift nil – dann griffe nur noch die
       Buildgrenze, und Kaeufer im Umstellungsfenster saessen in der Basis. */
    const stichtag = (swift.match(/legacyCutoff\s*=\s*ISO8601DateFormatter\(\)\.date\(from:\s*"([^"]+)"\)/) || [])[1];
    if (!stichtag) E('legacyCutoff fehlt in FairMixStore.swift');
    else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(stichtag) || isNaN(Date.parse(stichtag)))
      E(`legacyCutoff "${stichtag}" ist kein gueltiger ISO-8601-Zeitpunkt in UTC`);
    if (!/originalPurchaseDate\s*<\s*cutoff/.test(swift)) E('legacyCutoff wird in legacy() nicht ausgewertet');
    /* Altkauf nur aus der Produktion – die Sandbox meldet kuenstliche Werte. */
    if (!/guard\s+app\.environment\s*==\s*\.production/.test(swift)) E('legacy() prueft die Produktionsumgebung nicht');
    /* Jede Aktion, die die App aufruft, muss nativ existieren. */
    const aufrufe = [...new Set([...js.matchAll(/nativeStore\('(\w+)'/g)].map(m => m[1]))];
    const fehlend = aufrufe.filter(a => !new RegExp('@objc\\(' + a + ':\\)').test(swift));
    if (fehlend.length) E(`index.html ruft native Aktionen ohne Swift-Gegenstueck: ${fehlend.join(', ')}`);
  }
  if (!istLite && errors.length === vorher) O('iOS-Kaufbruecke: Migrationsgrenze, Stichtag und Aktionen stimmig');
}

/* ---------- Ausgabe ---------- */
console.log('\n\u2500'.repeat(1) + '─'.repeat(60));
ok.forEach(m => console.log('  \u2713 ' + m));
warns.forEach(m => console.log('  ! ' + m));
errors.forEach(m => console.log('  \u2717 ' + m));
console.log('─'.repeat(61));
console.log(errors.length ? `${errors.length} FEHLER` : 'Alle Prüfungen bestanden');
process.exit(errors.length ? 1 : 0);
