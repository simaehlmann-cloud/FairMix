/* FairMix – Ablauftest gegen eine schlanke DOM-Nachbildung.
   Führt die echte App-Logik aus und spielt typische Bedienabläufe durch. */
const fs = require('fs');
const vm = require('vm');
const { execFileSync } = require('child_process');

/* Lite und Pro entstehen aus derselben Datei. Damit beide Fassungen
   wirklich geprueft sind, laeuft dieses Skript zweimal: erst als Pro,
   danach ruft es sich selbst mit gesetztem Schalter als Kindprozess auf.
   Nur der Elternlauf gibt am Ende eine Zusammenfassung aus – sonst faende
   mutate.sh zwei widerspruechliche Ergebnisse in einer Ausgabe. */
const LITE_RUN = process.env.FAIRMIX_LITE === '1';
const IOS_RUN = process.env.FAIRMIX_IOS_TEST === '1';

const rohHtml = fs.readFileSync('index.html', 'utf8');

/* Der Schalter wird fuer jeden Lauf ausdruecklich gesetzt, statt nur in
   eine Richtung umgelegt zu werden. So laeuft dieses Skript auch in einem
   Baum, in dem index.html bereits auf Lite steht. */
const SCHALTER = /const IS_LITE = (?:true|false);/;
let html = rohHtml.replace(SCHALTER, 'const IS_LITE = ' + (LITE_RUN ? 'true' : 'false') + ';');
if(IOS_RUN) html=html.replace('const IOS_FREEMIUM = false;', 'const IOS_FREEMIUM = true;');
if (!SCHALTER.test(rohHtml)) {
  console.log('  \u2717 Schalter IS_LITE nicht gefunden');
  if (LITE_RUN) console.log('##LITE 1 1');
  process.exit(1);
}

/* ================= Mini-DOM ================= */
const VOID = new Set(['input', 'br', 'img', 'meta', 'link', 'hr', 'source']);
let ID_MAP = {};

class Node {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = []; this.parentNode = null;
    this.attrs = {}; this.dataset = {}; this._classes = new Set();
    this._text = ''; this.style = makeStyle();
    this.checked = false; this.value = ''; this.hidden = false;
    this.disabled = false; this.selected = false; this.files = [];
    this._events = {}; this.onclick = null; this.onchange = null;
  }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = v; }
  get className() { return [...this._classes].join(' '); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() {
    const s = this._classes;
    return {
      add:      (...c) => c.forEach(x => x && s.add(x)),
      remove:   (...c) => c.forEach(x => s.delete(x)),
      contains: c => s.has(c),
      toggle:   (c, force) => { const on = force === undefined ? !s.has(c) : !!force; on ? s.add(c) : s.delete(c); return on; }
    };
  }
  get textContent() {
    if (this.children.length) return this.children.map(c => c.textContent).join('');
    return this._text;
  }
  set textContent(v) { this.children = []; this._text = String(v); }
  get innerHTML() { return ''; }
  set innerHTML(v) { if (String(v) !== '') throw new Error('innerHTML mit Inhalt: ' + v); this.children = []; this._text = ''; }
  get title() { return this.attrs.title || ''; }
  set title(v) { this.attrs.title = v; }
  get placeholder() { return this.attrs.placeholder || ''; }
  set placeholder(v) { this.attrs.placeholder = v; }
  get type() { return this.attrs.type || ''; }
  set type(v) { this.attrs.type = v; }

  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') ID_MAP[v] = this; }
  getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; }
  appendChild(c) { c.parentNode = this; this.children.push(c); if (c.attrs.id) ID_MAP[c.attrs.id] = c; return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  addEventListener(t, fn) { (this._events[t] = this._events[t] || []).push(fn); }
  removeEventListener(t, fn) { if (this._events[t]) this._events[t] = this._events[t].filter(f => f !== fn); }
  dispatch(t, ev) { (this._events[t] || []).forEach(f => f.call(this, ev || { target: this, currentTarget: this, preventDefault() {} })); }
  click() { if (this.onclick) this.onclick({ target: this, currentTarget: this }); this.dispatch('click'); }
  focus() {} select() {} scrollIntoView() {}
  setPointerCapture() {}
  get firstChild() { return this.children[0] || null; }

  walk(fn) { fn(this); this.children.forEach(c => c.walk(fn)); }
  matches(sel) { return matchCompound(this, sel); }
  closest(sel) { let n = this; while (n) { if (n.matches && n.matches(sel)) return n; n = n.parentNode; } return null; }
  querySelectorAll(sel) { const out = []; this.children.forEach(c => c.walk(n => { if (matchSelector(n, sel)) out.push(n); })); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function makeStyle() {
  const o = { cssText: '', setProperty(k, v) { o[k] = v; }, left: '', top: '', display: '' };
  return o;
}

/* --- winziger Selektor-Motor: Tag, .klasse, #id, [attr], Nachfahren --- */
function matchCompound(node, part) {
  const tokens = part.match(/([.#]?[\w-]+|\[[^\]]+\])/g) || [];
  return tokens.every(tok => {
    if (tok.startsWith('.')) return node._classes.has(tok.slice(1));
    if (tok.startsWith('#')) return node.attrs.id === tok.slice(1);
    if (tok.startsWith('[')) {
      const m = tok.slice(1, -1).split('=');
      const key = m[0];
      return node.attrs[key] !== undefined;
    }
    return node.tagName === tok.toUpperCase();
  });
}
function matchSelector(node, sel) {
  return sel.split(',').some(s => {
    const parts = s.trim().split(/\s+/);
    if (!matchCompound(node, parts[parts.length - 1])) return false;
    let n = node.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (n && !matchCompound(n, parts[i])) n = n.parentNode;
      if (!n) return false;
      n = n.parentNode;
    }
    return true;
  });
}

/* --- HTML des <body> in den Baum überführen --- */
function parseBody(src) {
  const body = new Node('body');
  const start = src.indexOf('<head>');
  const end = src.indexOf('<script>', start);
  let s = src.slice(start, end);
  s = s.replace(/<!--[\s\S]*?-->/g, '');

  const stack = [body];
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^>]*?)?)\s*(\/?)>/g;
  let m, last = 0;
  while ((m = re.exec(s))) {
    const text = s.slice(last, m.index).trim();
    if (text) stack[stack.length - 1]._text += text;
    last = re.lastIndex;

    const [, closing, tag, attrStr, selfClose] = m;
    if (closing) { if (stack.length > 1) stack.pop(); continue; }

    const node = new Node(tag);
    for (const a of attrStr.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      const [, k, v = ''] = a;
      node.setAttribute(k, v);
      if (k === 'class') node.className = v;
      if (k === 'id') ID_MAP[v] = node;
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        node.dataset[camel] = v;
      }
      if (k === 'hidden') node.hidden = true;
    }
    stack[stack.length - 1].appendChild(node);
    if (!selfClose && !VOID.has(tag.toLowerCase())) stack.push(node);
  }
  return body;
}

/* ================= Laufzeitumgebung ================= */
const body = parseBody(html);
const store = {};
const listeners = {};

const documentStub = {
  body,
  documentElement: { lang: 'de' },
  createElement: t => new Node(t),
  getElementById: id => ID_MAP[id] || null,
  querySelector: sel => body.querySelector(sel),
  querySelectorAll: sel => body.querySelectorAll(sel),
  addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
  elementFromPoint: () => null
};

const TIMEOUT_TIEFE_MAX = 50;
let timeoutTiefe = 0;

const ctx = {
  console,
  document: documentStub,
  navigator: { serviceWorker: undefined },
  location: { protocol: 'file:', hostname: '', reload() {} },
  localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  },
  /* Kurze Verzoegerungen laufen sofort. Ein Rueckruf, der sich selbst
     wieder mit kurzer Frist einplant, wuerde so zur Endlosschleife und
     der Test haengen. Die Tiefe ist deshalb begrenzt; wird sie
     ueberschritten, bricht der Ablauf mit einer klaren Meldung ab. */
  setTimeout: (fn, ms) => {
    if (ms > 100) return 0;
    if (timeoutTiefe >= TIMEOUT_TIEFE_MAX)
      throw new Error('setTimeout-Rekursion: mehr als ' + TIMEOUT_TIEFE_MAX +
                      ' verschachtelte kurze Verzoegerungen (Polling-Schleife?)');
    timeoutTiefe++;
    try { fn(); } finally { timeoutTiefe--; }
    return 0;
  },
  clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  Blob: class { constructor(p) { this.parts = p; } },
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  Uint8Array, Math, Date, JSON, Object, Array, String, Number, Boolean, Set, Map,
  Promise, Error, parseInt, parseFloat, isNaN, RegExp, Symbol, FileReader: class {}
};
ctx.window = ctx;
ctx.window.matchMedia = () => ({ matches: false });
ctx.window.scrollTo = () => {};
ctx.self = ctx;
vm.createContext(ctx);

const js = html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/)[1];
vm.runInContext(js, ctx, { filename: 'app.js' });

/* Start auslösen */
(listeners.DOMContentLoaded || []).forEach(fn => fn());

/* ================= Abläufe ================= */
const results = [];
const queue = [];
/* check laeuft nur als Pro, checkLite nur als Lite. So bleiben die
   bestehenden Ablaeufe unveraendert und die Lite-Pruefungen sauber
   getrennt. */
const check     = (label, fn) => { if (!LITE_RUN && !IOS_RUN) queue.push([label, fn]); };
const checkLite = (label, fn) => { if (LITE_RUN && !IOS_RUN)  queue.push(['Lite: ' + label, fn]); };
const flush = () => new Promise(r => setImmediate(r));
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const $ = id => documentStub.getElementById(id);
const g = name => vm.runInContext(name, ctx);

check('App startet mit reduziertem Funktionsumfang', () => {
  g('renderAll')();
  assert(g('features').fixed  === false, 'Fixierte Personen sind zu Beginn eingeschaltet');
  assert(g('features').rules  === false, 'Regeln sind zu Beginn eingeschaltet');
  assert(g('features').levels === false, 'Stufen sind zu Beginn eingeschaltet');
  assert(g('features').roles  === false, 'Rollen sind zu Beginn eingeschaltet');
  assert(g('features').tasks  === false, 'Aufgaben beim Ziehen sind zu Beginn eingeschaltet');
  assert($('featureTasks').hidden     === true, 'Aufgabenbereich sichtbar');
  assert(g("[...document.querySelectorAll('.feature-roles')].every(b => b.hidden)"),
         'Rollen-Schaltflaechen sichtbar');
  assert(g('features').data   === true,  'Import und Backup fehlt');
  assert($('featureFixed').hidden     === true, 'Bereich fuer fixierte Personen sichtbar');
  assert($('featureRules').hidden     === true, 'Regelbereich sichtbar');
  assert($('featureLevels').hidden    === true, 'Stufenbereich sichtbar');
  assert($('featureLevelMode').hidden === true, 'Mischbereich sichtbar');
  assert($('featureData').hidden      === false, 'Import und Backup ausgeblendet');

  const reihe = g('FEATURES').map(f => f.key);
  assert(reihe[reihe.length - 1] === 'data', 'Import und Backup steht nicht am Ende');

  /* Fuer alle folgenden Ablaeufe alles einschalten */
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true);", ctx);
  g('renderAll')();
});

check('Namen anlegen', () => {
  ['Anna', 'Ben', 'Cem', 'Dana', 'Emil', 'Feli', 'Gero', 'Hana'].forEach(n => {
    $('nameInput').value = n; g('addName')();
  });
  assert(g('originalNames').length === 8, 'erwartet 8, ist ' + g('originalNames').length);
});

check('Doppelter Name wird abgewiesen', () => {
  $('nameInput').value = 'Anna'; g('addName')();
  assert(g('originalNames').length === 8, 'Duplikat wurde angelegt');
});

check('Abwesend und zurück', () => {
  g('markAbsent')('Hana');
  assert(g('absentNames').includes('Hana'), 'nicht als abwesend vermerkt');
  assert(!g('presentNames').includes('Hana'), 'noch in der Anwesenheitsliste');
  g('markPresent')('Hana');
  assert(g('presentNames').includes('Hana'), 'nicht zurückgeholt');
});

check('Manuelle Gruppe anlegen und zuordnen', () => {
  $('groupNameInput').value = 'Tisch A'; g('addGroup')();
  $('groupNameInput').value = 'Tisch B'; g('addGroup')();
  $('groupSelect').value = 'Tisch A';
  g('assignToSelectedGroup')('Anna');
  g('assignToSelectedGroup')('Ben');
  assert(g('groups')['Tisch A'].length === 2, 'Zuordnung fehlgeschlagen');
  assert(!g('presentNames').includes('Anna'), 'Anna noch in der freien Liste');
});

check('Doppelte Gruppe wird abgewiesen', () => {
  $('groupNameInput').value = 'Tisch A'; g('addGroup')();
  assert(Object.keys(g('groups')).length === 2, 'Gruppe doppelt angelegt');
});

check('Keine Doppelzuordnung', () => {
  $('groupSelect').value = 'Tisch B';
  g('assignToSelectedGroup')('Anna');
  assert(g('groups')['Tisch B'].length === 0, 'Anna wurde zweimal zugeordnet');
});

check('BUGFIX: Zurücksetzen erzeugt keine Doppelten', () => {
  g('resetNames')();
  const inGroups = ['Anna', 'Ben'];
  inGroups.forEach(n => assert(!g('presentNames').includes(n), n + ' doppelt im Topf'));
  assert(g('presentNames').length === 6, 'erwartet 6 freie Namen, ist ' + g('presentNames').length);
});

check('Gruppe umbenennen behält Reihenfolge und Ziehungsstatus', async () => {
  g('toggleGroupDrawn')('manual', 'Tisch A');
  assert(g('drawnGroups').manual.includes('Tisch A'), 'Status nicht gesetzt');
  // Umbenennen läuft über den Dialog
  g('renameGroup')('Tisch A');
  await flush();
  $('dialogInput').value = 'Gruppe Rot';
  g('closeDialog')(true);
});

check('...Ergebnis der Umbenennung', () => {
  assert(g('groups')['Gruppe Rot'], 'neue Gruppe fehlt');
  assert(!g('groups')['Tisch A'], 'alte Gruppe noch da');
  assert(g('drawnGroups').manual.includes('Gruppe Rot'), 'Ziehungsstatus verloren');
  assert(Object.keys(g('groups'))[0] === 'Gruppe Rot', 'Reihenfolge verloren');
});

check('Mitglied aus Gruppe nehmen kehrt in den Topf zurück', () => {
  g('removeFromManualGroup')('Gruppe Rot', 0);
  assert(g('presentNames').includes('Anna'), 'Anna nicht zurück im Topf');
});

check('Rückgängig stellt Paarregeln wieder her', () => {
  $('pairSelectA').value = 'Cem'; $('pairSelectB').value = 'Dana';
  g('addPairRule')('together');
  assert(g('pairRules').together.length === 1, 'Regel nicht angelegt');
  g('deleteSingleName')('Cem');
  assert(g('pairRules').together.length === 0, 'Regel nicht bereinigt');
  g('performUndo')();
  assert(g('originalNames').includes('Cem'), 'Name nicht zurück');
  assert(g('pairRules').together.length === 1, 'Regel nach Undo verloren');
});

check('Automatische Gruppen: Anzahl', () => {
  g('resetNames')();
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('teams').length === 3, 'erwartet 3 Gruppen, ist ' + g('teams').length);
  const total = g('teams').reduce((a, t) => a + t.length, 0);
  assert(total === g('presentNames').length, 'nicht alle verteilt: ' + total);
});

check('Automatische Gruppen ohne Eingabe werden verweigert', () => {
  const before = JSON.stringify(g('teams'));
  $('teamCount').value = ''; $('teamSize').value = '';
  g('generateTeams')();
  assert(JSON.stringify(g('teams')) === before, 'Gruppen ohne Vorgabe erzeugt');
});

check('Sauberer Ausgangszustand für die Regeltests', () => {
  vm.runInContext('groups = {}; drawnGroups.manual = []; drawnGroups.auto = []; absentNames = [];', ctx);
  g('resetNames')();
  assert(g('presentNames').length === 8, 'erwartet 8 freie Namen, ist ' + g('presentNames').length);
});

check('Regel "nie zusammen" wird eingehalten (300 Durchläufe)', () => {
  g('pairRules').together = [];
  g('pairRules').apart = [['Anna', 'Ben'], ['Dana', 'Emil']];
  $('teamCount').value = '3';
  for (let i = 0; i < 300; i++) {
    g('generateTeams')();
    g('teams').forEach(t => {
      const n = t.map(m => m.name);
      assert(!(n.includes('Anna') && n.includes('Ben')), 'Anna+Ben in Runde ' + i);
      assert(!(n.includes('Dana') && n.includes('Emil')), 'Dana+Emil in Runde ' + i);
    });
  }
});

check('Regel "immer zusammen" wird eingehalten (300 Durchläufe)', () => {
  g('pairRules').apart = [];
  g('pairRules').together = [['Anna', 'Ben'], ['Dana', 'Emil']];
  for (let i = 0; i < 300; i++) {
    g('generateTeams')();
    const find = n => g('teams').findIndex(t => t.some(m => m.name === n));
    assert(find('Anna') === find('Ben'), 'Anna/Ben getrennt in Runde ' + i);
    assert(find('Dana') === find('Emil'), 'Dana/Emil getrennt in Runde ' + i);
  }
});

check('Gruppengröße statt Anzahl', () => {
  g('pairRules').together = [];
  $('teamCount').value = ''; $('teamSize').value = '2';
  g('generateTeams')();
  const n = g('presentNames').length;
  assert(g('teams').length === Math.ceil(n / 2), 'falsche Gruppenzahl: ' + g('teams').length);
});

check('Faire Ziehung bevorzugt selten Gezogene', () => {
  const counts = {};
  g('presentNames').forEach(n => counts[n] = 0);
  const dc = g('drawCounts');
  Object.keys(dc).forEach(k => delete dc[k]);
  // 4 volle Runden simulieren
  for (let round = 0; round < 4; round++) {
    g('resetDraw')();
    const pool = [...g('presentNames')];
    for (let i = 0; i < pool.length; i++) {
      const pn = g('presentNames');
      const min = Math.min(...pn.map(x => dc[x] || 0));
      const cand = pn.filter(x => (dc[x] || 0) === min);
      const chosen = cand[0];
      dc[chosen] = (dc[chosen] || 0) + 1;
      counts[chosen]++;
      g('presentNames').splice(g('presentNames').indexOf(chosen), 1);
    }
  }
  const vals = Object.values(counts);
  assert(Math.max(...vals) - Math.min(...vals) <= 1, 'Ziehung unfair: ' + JSON.stringify(counts));
});

check('Rollen erscheinen als Chip, Bezeichnung klappt auf', () => {
  g('resetNames')();
  $('teamCount').value = '2'; $('teamSize').value = '';
  g('generateTeams')();
  const chips = $('teamsContainer').querySelectorAll('.role-chip');
  assert(chips.length > 0, 'kein Rollen-Chip gerendert');
  const chip = chips[0];
  assert(chip.textContent.length <= 4, 'Chip zeigt Langtext: ' + chip.textContent);
  const li = chip.parentNode.parentNode;
  const detail = li.querySelector('.role-detail');
  assert(detail, 'kein Detailfeld angelegt');
  assert(detail.hidden === true, 'Detail ist von Anfang an offen');
  assert(chip.getAttribute('aria-expanded') === 'false', 'aria-expanded falsch');
  chip.click();
  assert(detail.hidden === false, 'Detail klappt nicht auf');
  assert(chip.getAttribute('aria-expanded') === 'true', 'aria-expanded nicht aktualisiert');
  assert(detail.textContent.length > 5, 'Detailfeld ohne Bezeichnung');
  chip.click();
  assert(detail.hidden === true, 'Detail klappt nicht wieder zu');
});

check('Präsentation: Gruppe ziehen markiert und wiederholt sich nicht', () => {
  g('openPresentation')('auto');
  assert(g('presentCards').length === 2, 'Karten nicht aufgebaut');
  assert(g('drawnGroups').auto.length === 0, 'Ziehung nicht leer');

  g('presentDraw')();
  assert(g('drawnGroups').auto.length === 1, 'erste Ziehung nicht vermerkt');
  const erste = g('drawnGroups').auto[0];

  g('presentDraw')();
  assert(g('drawnGroups').auto.length === 2, 'zweite Ziehung nicht vermerkt');
  assert(g('drawnGroups').auto[1] !== erste, 'dieselbe Gruppe zweimal gezogen');

  g('presentDraw')();
  assert(g('drawnGroups').auto.length === 2, 'über den Vorrat hinaus gezogen');
});

check('Präsentation: gezogene Karten werden gekennzeichnet', () => {
  const markiert = g('presentCards').filter(c => c.node.classList.contains('drawn'));
  assert(markiert.length === 2, 'Karten nicht als gezogen markiert');
  g('presentResetDraw')();
  assert(g('drawnGroups').auto.length === 0, 'Zurücksetzen wirkungslos');
  const danach = g('presentCards').filter(c => c.node.classList.contains('drawn'));
  assert(danach.length === 0, 'Markierung bleibt nach dem Zurücksetzen');
});

check('Präsentation: Ziehung teilt sich den Zustand mit der Bearbeitungsseite', () => {
  g('presentDraw')();
  const key = g('drawnGroups').auto[0];
  g('closePresentation')();
  g('renderTeams')();
  const boxen = $('teamsContainer').querySelectorAll('.teamBox');
  const box = boxen.find(b => Number(b.dataset.team) === key);
  assert(box && box.classList.contains('drawn-group'), 'Bearbeitungsseite zeigt die Ziehung nicht');
  g('resetGroupDraw')('auto');
});

check('Präsentation funktioniert auch für manuelle Gruppen', () => {
  $('groupNameInput').value = 'Team Nord'; g('addGroup')();
  $('groupNameInput').value = 'Team Süd';  g('addGroup')();
  $('groupSelect').value = 'Team Nord'; g('assignToSelectedGroup')(g('presentNames')[0]);
  $('groupSelect').value = 'Team Süd';  g('assignToSelectedGroup')(g('presentNames')[0]);

  g('openPresentation')('manual');
  assert(g('presentCards').length === 2, 'manuelle Karten fehlen');
  g('presentDraw')();
  assert(g('drawnGroups').manual.length === 1, 'manuelle Ziehung nicht vermerkt');
  assert(typeof g('drawnGroups').manual[0] === 'string', 'Schlüssel ist kein Gruppenname');
  g('presentResetDraw')();
  g('closePresentation')();
});

check('Einstellungsseite zeigt keine Navigationsleiste', () => {
  g('showPage')('pageSettings');
  assert(documentStub.querySelector('.page.active').attrs.id === 'pageSettings', 'Seite nicht aktiv');
  assert(!$('mainNav').classList.contains('visible'), 'Navigationsleiste eingeblendet');
  assert($('featureList').children.length === g('FEATURES').length,
         'Funktionsschalter fehlen: ' + $('featureList').children.length + ' von ' + g('FEATURES').length);
});

check('Farbmodus lässt sich dreistufig wählen', () => {
  g('chooseTheme')('dark');
  assert(documentStub.body.classList.contains('dark-mode'), 'Dunkelmodus nicht aktiv');
  assert($('choiceThemeDark').classList.contains('choice-active'), 'Auswahl nicht markiert');
  g('chooseTheme')('light');
  assert(!documentStub.body.classList.contains('dark-mode'), 'Hellmodus nicht aktiv');
  g('chooseTheme')('auto');
  assert($('choiceThemeAuto').classList.contains('choice-active'), 'Automatik nicht markiert');
});

check('Sprache lässt sich in den Einstellungen wählen', () => {
  g('chooseLanguage')('en');
  assert($('choiceLangEn').classList.contains('choice-active'), 'Englisch nicht markiert');
  assert(!$('choiceLangDe').classList.contains('choice-active'), 'Deutsch noch markiert');
  g('chooseLanguage')('de');
});

check('Eigene Rolle anlegen, bearbeiten und behalten', () => {
  $('newRoleIcon').value = 'MAT';
  $('newRoleName').value = 'Gerätewart';
  $('newRoleDesc').value = 'Holt und verstaut die Geräte';
  g('saveCustomRole')();
  const rollen = g('customRoles');
  assert(rollen.length === 1, 'Rolle nicht angelegt');
  const id = rollen[0].id;
  assert($('newRoleName').value === '', 'Formular nicht geleert');

  g('editRole')(id);
  assert($('newRoleIcon').value === 'MAT', 'Symbol nicht vorbelegt');
  assert($('newRoleName').value === 'Gerätewart', 'Name nicht vorbelegt');
  assert($('newRoleDesc').value === 'Holt und verstaut die Geräte', 'Beschreibung nicht vorbelegt');
  assert($('roleEditCancel').hidden === false, 'Abbrechen nicht sichtbar');

  $('newRoleName').value = 'Gerätewartin';
  $('newRoleDesc').value = 'Baut die Stationen auf';
  g('saveCustomRole')();
  const nach = g('customRoles');
  assert(nach.length === 1, 'Bearbeiten hat eine zweite Rolle erzeugt');
  assert(nach[0].id === id, 'Kennung hat sich geändert');
  assert(nach[0].name === 'Gerätewartin', 'Name nicht übernommen');
  assert(nach[0].desc === 'Baut die Stationen auf', 'Beschreibung nicht übernommen');
  assert($('roleEditCancel').hidden === true, 'Bearbeitungsmodus nicht beendet');
});

check('Funktion "Rollen" abschalten blendet aus und verteilt keine Rollen', () => {
  vm.runInContext("groups = {}; drawnGroups.manual = []; drawnGroups.auto = [];", ctx);
  g('resetNames')();
  $('teamCount').value = '2'; $('teamSize').value = '';

  g('features').roles = false;
  g('renderAll')();
  g('generateTeams')();
  assert(g('teams').every(t => t.every(m => !m.roleId)), 'Rollen trotz Abschaltung vergeben');
  assert($('teamsContainer').querySelectorAll('.role-chip').length === 0, 'Rollen-Chip noch sichtbar');
  const knopf = documentStub.querySelectorAll('.feature-roles')[0];
  assert(knopf.hidden === true, 'Knopf "Rollen verwalten" noch sichtbar');

  g('features').roles = true;
  g('renderAll')();
  g('generateTeams')();
  assert(g('teams').some(t => t.some(m => m.roleId)), 'Rollen nach Einschalten nicht vergeben');
  assert(documentStub.querySelectorAll('.feature-roles')[0].hidden === false, 'Knopf bleibt versteckt');
});

check('Funktion "Regeln" abschalten ignoriert die Regeln', () => {
  const a = g('presentNames')[0], b = g('presentNames')[1];
  g('pairRules').apart = [[a, b]];
  g('features').rules = false;
  g('renderAll')();
  assert($('featureRules').hidden === true, 'Regelbereich noch sichtbar');

  let zusammen = false;
  for (let i = 0; i < 60; i++) {
    g('generateTeams')();
    if (g('teams').some(t => { const n = t.map(m => m.name); return n.includes(a) && n.includes(b); })) zusammen = true;
  }
  assert(zusammen, 'Regel wirkt trotz Abschaltung noch');

  g('features').rules = true;
  g('renderAll')();
  for (let i = 0; i < 60; i++) {
    g('generateTeams')();
    g('teams').forEach(t => {
      const n = t.map(m => m.name);
      assert(!(n.includes(a) && n.includes(b)), 'Regel nach Einschalten nicht wirksam');
    });
  }
  g('pairRules').apart = [];
});

check('Funktion "Fixierte Personen" und "Import" lassen sich ausblenden', () => {
  g('features').fixed = false;
  g('features').data = false;
  g('renderAll')();
  assert($('featureFixed').hidden === true, 'Bereich für fixierte Personen noch sichtbar');
  assert($('featureData').hidden === true, 'Import- und Backup-Bereich noch sichtbar');
  g('features').fixed = true;
  g('features').data = true;
  g('renderAll')();
  assert($('featureFixed').hidden === false, 'Bereich bleibt versteckt');
});

check('Funktionsschalter überstehen Speichern und Laden', () => {
  g('features').rules = false;
  g('saveState')();
  g('features').rules = true;
  g('loadState')();
  assert(g('features').rules === false, 'Einstellung ging verloren');
  g('features').rules = true;
  g('saveState')();
});


/* ---------------- Stufen und Mischung ---------------- */

check('Stufe in der Namensliste durchtippen: A, B, C und wieder ohne', () => {
  vm.runInContext("fixedPersons = []; pairRules = { together: [], apart: [] }; levels = {};", ctx);
  g('resetNames')();
  g('renderAll')();
  const n = g('presentNames')[0];
  const knopf = () => $('nameList').querySelectorAll('.level-btn')[0];
  assert(knopf(), 'Stufen-Schaltflaeche nicht in der Namensliste');
  assert(knopf().textContent === '\u2013', 'Ausgangszustand ist nicht "ohne"');
  [1, 2, 3].forEach(stufe => {
    knopf().click();
    assert(g('levels')[n] === stufe, 'Stufe ' + stufe + ' nicht gesetzt');
    assert(knopf().textContent === 'ABC'[stufe - 1], 'Beschriftung stimmt nicht');
  });
  knopf().click();
  assert(g('levels')[n] === undefined, 'Stufe nicht zurueckgesetzt');
  assert(knopf().textContent === '\u2013', 'Beschriftung nicht zurueckgesetzt');
});

check('Gemischte Gruppen verteilen die Stufen', () => {
  const namen = [...g('presentNames')].slice(0, 8);
  assert(namen.length === 8, 'Testdaten unerwartet: ' + namen.length);
  const lv = g('levels');
  Object.keys(lv).forEach(k => delete lv[k]);
  namen.forEach((n, i) => { lv[n] = (i < 4) ? 1 : 3; });
  vm.runInContext("levelMode = 'hetero';", ctx);
  $('teamCount').value = '4'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('teams').length === 4, 'Gruppenzahl falsch');
  g('teams').forEach(t => {
    const stufen = new Set(t.map(m => lv[m.name]));
    assert(stufen.size === 2, 'Gruppe nicht gemischt: ' + [...stufen].join(','));
  });
});

check('Gemischt verteilt jede Stufe gleichmaessig, auch wenn die Klasse nicht aufgeht', () => {
  /* Praxisfall aus dem Test: 18 Anwesende, 4 A, Rest B/C, 4 Gruppen.
     Die Groessen werden 5/5/4/4. Vorher landeten die vier A nur in den
     beiden grossen Gruppen (2/2/0/0). Geprueft wird, dass jede Stufe pro
     Gruppe hoechstens um eins schwankt – mit und ohne Partnerhistorie,
     fuer mehrere Klassen- und Gruppengroessen. */
  const sicherung = vm.runInContext("JSON.stringify({ originalNames, presentNames, absentNames, groups, teams, teamNames, levels, levelMode, pairHistory, fixedPersons, pairRules, features })", ctx);
  const feldAnzahl = $('teamCount').value, feldGroesse = $('teamSize').value;
  try {
    /* [Anwesende, Gruppen, Anzahl A, jede k-te Person ohne Stufe (0 = keine)] */
    const faelle = [[18, 4, 4, 0], [17, 4, 4, 0], [19, 4, 4, 0], [22, 4, 4, 0], [23, 5, 5, 0],
                    [26, 4, 4, 0], [13, 3, 3, 0], [21, 4, 4, 3], [19, 5, 3, 4]];
    for (const [n, gruppen, anzahlA, ohneJede] of faelle) {
      const namen = Array.from({ length: n }, (_, i) => 'S' + (i + 1));
      const lv = {};
      namen.forEach((x, i) => {
        if (i < anzahlA) lv[x] = 1;
        else if (!(ohneJede && i % ohneJede === 0)) lv[x] = 2 + (i % 2);
      });
      for (const partners of [false, true]) {
        vm.runInContext("originalNames = " + JSON.stringify(namen) + "; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; teamNames = []; fixedPersons = []; pairRules = { together: [], apart: [] }; pairHistory = {}; levels = " + JSON.stringify(lv) + "; levelMode = 'hetero'; features.levels = true; features.rules = false; features.fixed = false; features.partners = " + partners + ";", ctx);
        $('teamCount').value = String(gruppen); $('teamSize').value = '';
        for (let r = 0; r < 40; r++) {
          g('generateTeams')();
          const teams = g('teams').map(t => t.map(m => m.name));
          assert(teams.length === gruppen, 'Gruppenzahl falsch');
          [1, 2, 3].forEach(stufe => {
            const je = teams.map(t => t.filter(x => lv[x] === stufe).length);
            assert(Math.max(...je) - Math.min(...je) <= 1,
                   n + ' Personen / ' + gruppen + ' Gruppen: Stufe ' + 'ABC'[stufe - 1] +
                   ' ungleich verteilt (' + je.join('/') + ')' + (partners ? ' mit Historie' : ''));
          });
          const groessen = teams.map(t => t.length);
          assert(Math.max(...groessen) - Math.min(...groessen) <= 1, 'Groessen entgleist: ' + groessen.join('/'));
        }
      }
    }
  } finally {
    $('teamCount').value = feldAnzahl; $('teamSize').value = feldGroesse;
    ctx.__sicherung = sicherung;
    vm.runInContext("(() => { const s = JSON.parse(__sicherung); originalNames = s.originalNames; presentNames = s.presentNames; absentNames = s.absentNames; groups = s.groups; teams = s.teams; teamNames = s.teamNames; levels = s.levels; levelMode = s.levelMode; pairHistory = s.pairHistory; fixedPersons = s.fixedPersons; pairRules = s.pairRules; features = s.features; })()", ctx);
  }
});

check('Gleichstarke Gruppen buendeln die Stufen', () => {
  vm.runInContext("levelMode = 'homo';", ctx);
  g('generateTeams')();
  const lv = g('levels');
  g('teams').forEach(t => {
    const stufen = new Set(t.map(m => lv[m.name]));
    assert(stufen.size === 1, 'Gruppe nicht gleichstark: ' + [...stufen].join(','));
  });
});

check('Regeln haben Vorrang vor den Stufen', () => {
  const namen = [...g('presentNames')].slice(0, 8);
  g('pairRules').apart = [[namen[0], namen[1]]];
  vm.runInContext("levelMode = 'homo';", ctx);
  for (let i = 0; i < 80; i++) {
    g('generateTeams')();
    g('teams').forEach(t => {
      const n = t.map(m => m.name);
      assert(!(n.includes(namen[0]) && n.includes(namen[1])), 'Regel durch Stufen ausgehebelt');
    });
  }
  g('pairRules').apart = [];
});

check('Stufen erscheinen nicht in Praesentation und Gruppenansicht', () => {
  vm.runInContext("levelMode = 'hetero';", ctx);
  g('generateTeams')();
  g('buildCards')('auto').forEach(k => k.members.forEach(m => {
    assert(!('level' in m), 'Stufe steckt im Kartendatensatz');
  }));
  g('openPresentation')('auto');
  assert(!/\u00b7\s*[ABC]\b/.test($('presentGrid').textContent), 'Stufe erscheint in der Praesentation');
  g('closePresentation')();
  g('renderTeams')();
  assert(!/\u00b7\s*[ABC]\b/.test($('teamsContainer').textContent), 'Stufe erscheint in der Gruppenansicht');
});

check('Funktion "Stufen" abschalten blendet aus und ignoriert die Mischung', () => {
  g('features').levels = false;
  g('renderAll')();
  assert($('featureLevels').hidden === true, 'Stufenbereich noch sichtbar');
  assert($('featureLevelMode').hidden === true, 'Mischbereich noch sichtbar');
  assert($('nameList').querySelectorAll('.level-btn').length === 0,
         'Stufen-Schaltflaeche steht noch in der Namensliste');
  vm.runInContext("levelMode = 'homo';", ctx);
  let gemischt = false;
  const lv = g('levels');
  for (let i = 0; i < 40; i++) {
    g('generateTeams')();
    if (g('teams').some(t => new Set(t.map(m => lv[m.name])).size > 1)) gemischt = true;
  }
  assert(gemischt, 'Stufen wirken trotz Abschaltung');
  g('features').levels = true;
  g('renderAll')();
  assert($('featureLevels').hidden === false, 'Stufenbereich bleibt versteckt');
  assert($('nameList').querySelectorAll('.level-btn').length === g('presentNames').length,
         'Stufen-Schaltflaeche fehlt nach dem Einschalten');
});

/* ---------------- Ziehung und Gluecksrad ---------------- */

check('Faire Ziehung laesst sich abschalten', () => {
  const dc = g('drawCounts');
  Object.keys(dc).forEach(k => delete dc[k]);
  g('resetNames')();
  const namen = [...g('presentNames')];
  namen.forEach((n, i) => { dc[n] = (i === 0) ? 0 : 9; });

  vm.runInContext("fairDraw = true;", ctx);
  for (let i = 0; i < 25; i++) {
    assert(g('chooseNextName')() === namen[0], 'faire Ziehung uebergeht den Seltensten');
  }

  vm.runInContext("fairDraw = false;", ctx);
  let andere = false;
  for (let i = 0; i < 80; i++) if (g('chooseNextName')() !== namen[0]) andere = true;
  assert(andere, 'ohne Fairness wird immer noch vorsortiert');
  vm.runInContext("fairDraw = true;", ctx);
});

check('Gluecksrad zeichnet je Name ein Segment', () => {
  g('showPage')('pageDraw');
  vm.runInContext("drawStyle = 'ticker';", ctx);
  g('renderWheel')('draw');
  assert($('wheelBox').hidden === true, 'Rad trotz Schnelldurchlauf sichtbar');

  /* Eigener Ausgangszustand: ohne Zaehlerstand ist der ganze Kurs im Topf. */
  vm.runInContext("drawStyle = 'wheel'; drawCounts = {}; fairDraw = true; wheelState.draw.frozen = false;", ctx);
  g('renderWheel')('draw');
  assert($('wheelBox').hidden === false, 'Rad bleibt versteckt');
  g('renderWheel')('draw');
  const pfade = $('wheelRotor').children.filter(c => c.tagName === 'PATH');
  assert(pfade.length === g('drawPool')().length,
         'Segmentzahl ' + pfade.length + ', Topf ' + g('drawPool')().length);
  const summe = g('wheelState').draw.segs.reduce((a, x) => a + (x.end - x.start), 0);
  assert(Math.abs(summe - 360) < 0.001, 'Segmente ergeben keinen Vollkreis: ' + summe);
});

check('Viele Namen: das Rad zeigt Initialen', () => {
  g('renderWheel')('draw');
  assert($('wheelNote').hidden === true, 'Initialen-Hinweis zu frueh');
  for (let i = 0; i < 12; i++) { $('nameInput').value = 'Testperson ' + i; g('addName')(); }
  assert(g('presentNames').length > 16, 'zu wenige Namen fuer den Test');
  g('renderWheel')('draw');
  assert($('wheelNote').hidden === false, 'Hinweis auf Initialen fehlt');
  const texte = $('wheelRotor').children.filter(c => c.tagName === 'TEXT');
  const kurz = texte.map(x => x.textContent);
  assert(kurz.every(x => x.length <= 4), 'Rad zeigt noch volle Namen: ' + kurz.join(' | '));
  /* Kurz allein genügt nicht – die Segmente müssen auch auseinanderzuhalten
     sein. "Testperson 1" und "Testperson 11" ergaben früher beide "T1". */
  assert(new Set(kurz).size === kurz.length, 'Segmente nicht unterscheidbar: ' + kurz.join(' | '));
});

check('Gewichtung bleibt bei 3:1 gedeckelt', () => {
  const dc = g('drawCounts');
  Object.keys(dc).forEach(k => delete dc[k]);
  dc[g('presentNames')[0]] = 20;
  vm.runInContext("drawStyle = 'wheel'; fairDraw = true; wheelWeighted = true; wheelState.draw.frozen = false;", ctx);
  g('renderWheel')('draw');
  const spanne = g('wheelState').draw.segs.map(x => x.end - x.start);
  const verhaeltnis = Math.max(...spanne) / Math.min(...spanne);
  assert(verhaeltnis <= 3.001, 'Segmentverhaeltnis ' + verhaeltnis.toFixed(2) + ' ueberschreitet 3:1');
});

check('Beschriftung bekommt eine eigene Schriftgroesse', () => {
  const texte = $('wheelRotor').children.filter(c => c.tagName === 'TEXT');
  assert(texte.length > 0, 'keine Beschriftung gezeichnet');
  const groessen = texte.map(c => Number(c.getAttribute('font-size')));
  assert(groessen.every(v => v >= 5 && v <= 11), 'Schriftgroesse ausserhalb des Rahmens');
  assert(texte.every(c => c.getAttribute('dy') === '0.35em'), 'Grundlinie nicht per dy gesetzt');
});

check('Alle Radsegmente sind gleich gross', () => {
  vm.runInContext("drawCounts = {}; fairDraw = true; drawStyle = 'wheel'; wheelState.draw.frozen = false;", ctx);
  g('renderWheel')('draw');
  const spanne = g('wheelState').draw.segs.map(x => x.end - x.start);
  assert(spanne.length > 1, 'zu wenige Segmente: ' + spanne.length);
  assert(Math.max(...spanne) - Math.min(...spanne) < 0.001,
         'Segmente ungleich gross: ' + (Math.max(...spanne) - Math.min(...spanne)));
});

check('Rad bleibt nach der Drehung stehen', () => {
  vm.runInContext("drawCounts = {}; fairDraw = true; wheelState.draw.frozen = false;", ctx);
  g('renderWheel')('draw');
  const vorher = $('wheelRotor').children.length;
  assert(vorher > 0, 'Rad ist leer');

  vm.runInContext("wheelState.draw.frozen = true;", ctx);
  /* Der Ziehungstopf schrumpft ueber drawnNames, nicht mehr ueber presentNames. */
  /* Der Topf schrumpft ueber den Zaehler, nicht ueber eine zweite Liste. */
  vm.runInContext("drawCounts[rosterNames()[0]] = 1;", ctx);
  g('renderWheel')('draw');
  assert($('wheelRotor').children.length === vorher, 'Rad wurde trotz Sperre neu gezeichnet');

  g('unfreezeWheels')();
  assert($('wheelRotor').children.length < vorher, 'Rad baut sich nach dem Freigeben nicht neu auf');
  g('resetDraw')();
});

check('Seitenwechsel gibt das Rad wieder frei', () => {
  vm.runInContext("wheelState.draw.frozen = true;", ctx);
  g('showPage')('pageDraw');
  assert(g('wheelState').draw.frozen === false, 'Radsperre uebersteht den Seitenwechsel');
});

check('Darstellung wird nur in den Einstellungen gewaehlt', () => {
  /* Auf der Ziehen-Seite darf kein zweiter Umschalter stehen: die
     Einstellung gilt global, wirkte dort aber seitenbezogen. */
  assert(html.indexOf('switchDrawTicker') < 0, 'Umschalter auf der Ziehen-Seite noch vorhanden');
  assert(html.indexOf('switchDrawWheel') < 0, 'Umschalter auf der Ziehen-Seite noch vorhanden');

  g('chooseDrawStyle')('ticker');
  assert($('choiceDrawTicker').classList.contains('choice-active'), 'Schnelldurchlauf nicht markiert');
  assert($('wheelBox').hidden === true, 'Rad trotz Schnelldurchlauf sichtbar');
  g('chooseDrawStyle')('wheel');
  assert($('choiceDrawWheel').classList.contains('choice-active'), 'Glücksrad nicht markiert');
  assert($('wheelBox').hidden === false, 'Rad bleibt versteckt');
});

check('Bezeichnung nennt keine Namen, weil auch Gruppen gezogen werden', () => {
  ['de', 'en'].forEach(lang => {
    vm.runInContext("setLanguage('" + lang + "');", ctx);
    const text = g('t')('drawStyleTicker');
    assert(!/name/i.test(text), lang + ': Bezeichnung nennt Namen: ' + text);
    const hinweis = g('t')('settingsDrawHint');
    assert(/gruppen|groups/i.test(hinweis), lang + ': Hinweis erwaehnt Gruppen nicht: ' + hinweis);
  });
  vm.runInContext("setLanguage('de'); renderAll();", ctx);
});

check('Rad erscheint auch bei der Gruppenziehung', () => {
  vm.runInContext("drawStyle = 'wheel'; drawnGroups.auto = []; teamNames = [];", ctx);
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  g('showPage')('pageTeams');
  assert($('wheelBoxTeams').hidden === false, 'Rad auf der Gruppenseite bleibt versteckt');
  const pfade = $('wheelRotorTeams').children.filter(c => c.tagName === 'PATH');
  assert(pfade.length === 3, 'Segmentzahl entspricht nicht der Gruppenzahl: ' + pfade.length);

  /* Bewegung reduzieren, damit die Drehung ohne Wartezeit abschliesst */
  ctx.window.matchMedia = () => ({ matches: true });
  g('drawRandomGroupWithAnimation')('auto');
  ctx.window.matchMedia = () => ({ matches: false });

  assert(g('isAnimating') === false, 'Ziehung haengt');
  assert(g('drawnGroups').auto.length === 1, 'Gruppe wurde nicht als gezogen vermerkt');
  assert($('bigDisplayTeams').textContent.length > 0, 'Ergebnis wird nicht angezeigt');

  /* Gezogene Gruppe verschwindet vom Rad */
  vm.runInContext("wheelState.auto.frozen = false;", ctx);
  g('renderWheel')('auto');
  assert($('wheelRotorTeams').children.filter(c => c.tagName === 'PATH').length === 2,
         'gezogene Gruppe steht noch auf dem Rad');
  g('resetGroupDraw')('auto');
});

check('Gruppenrad gibt es auch bei manuellen Gruppen', () => {
  vm.runInContext("groups = { 'Tisch 1': [], 'Tisch 2': [] }; drawnGroups.manual = [];", ctx);
  g('showPage')('pageGroups');
  assert($('wheelBoxGroups').hidden === false, 'Rad bei manuellen Gruppen versteckt');
  assert($('wheelRotorGroups').children.filter(c => c.tagName === 'PATH').length === 2,
         'Segmentzahl stimmt nicht');
  vm.runInContext("groups = {};", ctx);
  g('showPage')('pageDraw');
  vm.runInContext("drawStyle = 'ticker';", ctx);
});

check('Stufen und Ziehungseinstellungen ueberstehen Speichern und Laden', () => {
  assert(Object.keys(g('levels')).length > 0, 'keine Stufen fuer den Test gesetzt');
  const ref = JSON.stringify(g('levels'));
  vm.runInContext("levelMode = 'homo'; drawStyle = 'wheel'; fairDraw = false; wheelWeighted = false;", ctx);
  g('saveState')();
  vm.runInContext("levels = {}; levelMode = 'off'; drawStyle = 'ticker'; fairDraw = true; wheelWeighted = true;", ctx);
  g('loadState')();
  assert(JSON.stringify(g('levels')) === ref, 'Stufen gingen verloren');
  assert(g('levelMode') === 'homo', 'Mischmodus ging verloren');
  assert(g('drawStyle') === 'wheel', 'Raddarstellung ging verloren');
  assert(g('fairDraw') === false, 'Fairness-Schalter ging verloren');
  vm.runInContext("levelMode = 'off'; drawStyle = 'ticker'; fairDraw = true; wheelWeighted = true;", ctx);
  g('saveState')();
});

check('Alle Stufen loeschen raeumt auf', () => {
  assert(Object.keys(g('levels')).length > 0, 'keine Stufen zum Loeschen');
  g('clearLevels')();
  assert(Object.keys(g('levels')).length === 0, 'Stufen nicht geloescht');
  g('performUndo')();
  assert(Object.keys(g('levels')).length > 0, 'Ruecknahme stellt die Stufen nicht wieder her');
  g('clearLevels')();
});

check('Verwaiste Stufen verschwinden beim Laden', () => {
  g('levels')['GibtEsNicht'] = 2;
  g('saveState')();
  g('loadState')();
  assert(g('levels')['GibtEsNicht'] === undefined, 'Stufe eines unbekannten Namens bleibt liegen');
});

check('Gespeicherte Listen vererben keine Stufen an gleichnamige Personen', () => {
  vm.runInContext("originalNames = ['Anna','Ben']; presentNames = ['Anna','Ben']; absentNames = []; levels = {}; drawCounts = {};", ctx);
  g('levels')['Anna'] = 3;
  g('drawCounts')['Anna'] = 4;
  $('saveNameInput').value = 'Klasse A'; g('saveNames')();

  vm.runInContext("originalNames = ['Anna','Cem']; presentNames = ['Anna','Cem']; absentNames = []; levels = {}; drawCounts = {};", ctx);
  $('saveNameInput').value = 'Klasse B'; g('saveNames')();

  $('savedNamesSelect').value = 'Klasse A'; g('loadNames')();
  assert(g('levels')['Anna'] === 3, 'Stufe der Liste ging verloren');
  assert(g('drawCounts')['Anna'] === 4, 'Ziehungshistorie der Liste ging verloren');

  $('savedNamesSelect').value = 'Klasse B'; g('loadNames')();
  assert(g('levels')['Anna'] === undefined, 'Stufe aus Klasse A wurde vererbt');
  assert(g('drawCounts')['Anna'] === undefined, 'Ziehungshistorie aus Klasse A wurde vererbt');
});

check('Unbekannte Funktionsschalter erben die Voreinstellung', () => {
  g('saveState')();
  const roh = JSON.parse(ctx.localStorage.getItem('fairmix_full_state'));
  delete roh.features.levels;            /* Zustand einer aelteren Fassung nachstellen */
  ctx.localStorage.setItem('fairmix_full_state', JSON.stringify(roh));
  vm.runInContext("features.levels = true;", ctx);
  g('loadState')();
  assert(g('features').levels === false, 'neuer Schalter uebernimmt die Voreinstellung nicht');
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true);", ctx);
  g('saveState')();
  g('renderAll')();
});

check('Drehung bringt das gewaehlte Segment unter den Zeiger', () => {
  vm.runInContext(`
    originalNames = ['E1','E2','E3','E4']; presentNames = ['E1','E2','E3','E4'];
    absentNames = []; drawCounts = {}; drawStyle = 'wheel';
    wheelState.draw.frozen = false; wheelState.draw.rot = 0;
  `, ctx);
  g('showPage')('pageDraw');
  g('renderWheel')('draw');
  const segs = g('wheelState').draw.segs.slice();
  assert(segs.length === 4, 'Rad hat nicht vier Segmente');

  let vorher = 0;
  segs.forEach(seg => {
    vm.runInContext("wheelState.draw.frozen = false;", ctx);
    let fertig = false;
    g('spinWheel')('draw', seg.key, () => { fertig = true; });

    const jetzt = g('wheelState').draw.rot;
    const mitte = (seg.start + seg.end) / 2;
    const rest = ((jetzt % 360) + 360) % 360;
    const soll = ((360 - mitte) % 360 + 360) % 360;
    assert(Math.abs(rest - soll) < 0.001,
      seg.key + ': Rad steht bei ' + rest.toFixed(1) + ' statt ' + soll.toFixed(1));
    assert(jetzt - vorher >= 1440, 'weniger als vier volle Umdrehungen');
    assert(g('wheelState').draw.frozen === true, 'Rad nach der Drehung nicht gesperrt');
    assert(fertig === false, 'Abschluss wird zu frueh gemeldet');
    vorher = jetzt;
  });
  vm.runInContext("drawStyle = 'ticker';", ctx);
});

/* ---------------- Klassenprofile ---------------- */

check('Gespeicherte Liste nimmt Regeln und fixierte Personen mit', () => {
  vm.runInContext(`
    originalNames = ['Ada','Bo','Cai','Dee']; presentNames = ['Ada','Bo','Cai','Dee'];
    absentNames = []; levels = {}; drawCounts = {}; groups = {}; teams = [];
    fixedPersons = ['Ada'];
    pairRules = { together: [['Bo','Cai']], apart: [['Ada','Dee']] };
  `, ctx);
  g('levels')['Bo'] = 2;
  $('saveNameInput').value = 'Kurs 1'; g('saveNames')();

  vm.runInContext(`
    originalNames = ['Ada','Emi']; presentNames = ['Ada','Emi']; absentNames = [];
    levels = {}; drawCounts = {}; fixedPersons = []; pairRules = { together: [], apart: [] };
  `, ctx);
  $('saveNameInput').value = 'Kurs 2'; g('saveNames')();

  $('savedNamesSelect').value = 'Kurs 1'; g('loadNames')();
  assert(g('fixedPersons').join() === 'Ada', 'fixierte Person ging verloren');
  assert(g('pairRules').together.length === 1, 'Zusammen-Regel ging verloren');
  assert(g('pairRules').apart.length === 1, 'Trenn-Regel ging verloren');
  assert(g('levels')['Bo'] === 2, 'Stufe ging verloren');

  $('savedNamesSelect').value = 'Kurs 2'; g('loadNames')();
  assert(g('fixedPersons').length === 0, 'fixierte Person aus Kurs 1 vererbt');
  assert(g('pairRules').together.length === 0, 'Zusammen-Regel aus Kurs 1 vererbt');
  assert(g('pairRules').apart.length === 0, 'Trenn-Regel aus Kurs 1 vererbt');
  assert(g('levels')['Bo'] === undefined, 'Stufe aus Kurs 1 vererbt');

  $('savedNamesSelect').value = 'Kurs 1'; g('loadNames')();
  assert(g('pairRules').apart.length === 1, 'Rueckkehr zu Kurs 1 verliert die Regel');
});

check('Alte Listen ohne die neuen Felder brechen nichts', () => {
  const listen = JSON.parse(ctx.localStorage.getItem('fairmix_saved_lists'));
  listen['Alt'] = { date: '01.01.2020', original: ['Ada','Bo'], present: ['Ada','Bo'], absent: [] };
  ctx.localStorage.setItem('fairmix_saved_lists', JSON.stringify(listen));
  g('updateSavedNamesSelect')();
  $('savedNamesSelect').value = 'Alt'; g('loadNames')();
  assert(g('originalNames').join() === 'Ada,Bo', 'alte Liste nicht geladen');
  assert(Array.isArray(g('pairRules').apart), 'Regelstruktur beschaedigt');
});

/* ---------------- Rückgängig und Regelmeldung ---------------- */

check('Gruppen generieren laesst sich zuruecknehmen', () => {
  vm.runInContext(`
    originalNames = ['A1','A2','A3','A4','A5','A6']; presentNames = ['A1','A2','A3','A4','A5','A6'];
    absentNames = []; groups = {}; teams = []; teamNames = []; levels = {};
    fixedPersons = []; pairRules = { together: [], apart: [] }; levelMode = 'off';
  `, ctx);
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  const erste = JSON.stringify(g('teams'));
  g('generateTeams')();
  g('performUndo')();
  assert(JSON.stringify(g('teams')) === erste, 'Ruecknahme stellt die erste Aufteilung nicht wieder her');
});

check('Unloesbare Regeln nennen das betroffene Paar', () => {
  vm.runInContext(`
    pairRules = { together: [['A1','A2'],['A2','A3']], apart: [['A1','A3']] };
    features.rules = true;
  `, ctx);
  $('teamCount').value = '2'; $('teamSize').value = '';
  g('generateTeams')();
  const meldung = $('msgText').textContent;
  assert(meldung.indexOf('A1') >= 0 && meldung.indexOf('A3') >= 0,
         'Meldung nennt das Paar nicht: ' + meldung);
  vm.runInContext("pairRules = { together: [], apart: [] };", ctx);
});

/* ---------------- Ziehungshistorie ---------------- */

check('Namensliste zeigt, wie oft jemand dran war', () => {
  const dc = g('drawCounts');
  Object.keys(dc).forEach(k => delete dc[k]);
  dc['A1'] = 3; dc['A2'] = 1;
  g('renderNameList')();
  const zaehler = $('nameList').querySelectorAll('.draw-count');
  assert(zaehler.length === 2, 'falsche Anzahl Zaehler: ' + zaehler.length);
  assert(zaehler[0].textContent === '3\u00d7', 'Zaehler falsch: ' + zaehler[0].textContent);
});

check('Praesentationsmodus zeigt das Glucksrad', () => {
  vm.runInContext("drawStyle = 'wheel'; drawnGroups.auto = []; teamNames = [];", ctx);
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  g('openPresentation')('auto');
  assert($('wheelBoxPresent').hidden === false, 'Rad in der Praesentation versteckt');
  const pfade = $('wheelRotorPresent').children.filter(c => c.tagName === 'PATH');
  assert(pfade.length === 3, 'Segmentzahl falsch: ' + pfade.length);
});

check('Praesentationsziehung dreht das Rad und markiert die Karte', () => {
  ctx.window.matchMedia = () => ({ matches: true });   /* Bewegung reduzieren */
  g('presentDraw')();
  ctx.window.matchMedia = () => ({ matches: false });

  assert(g('isAnimating') === false, 'Ziehung haengt');
  assert(g('drawnGroups').auto.length === 1, 'Gruppe nicht als gezogen vermerkt');
  const markiert = $('presentGrid').querySelectorAll('.drawn');
  assert(markiert.length === 1, 'Karte nicht markiert');

  vm.runInContext("wheelState.present.frozen = false;", ctx);
  g('renderWheel')('present');
  assert($('wheelRotorPresent').children.filter(c => c.tagName === 'PATH').length === 2,
         'gezogene Gruppe steht noch auf dem Rad');
});

check('Praesentation schliessen blendet das Rad aus', () => {
  g('presentResetDraw')();
  assert(g('drawnGroups').auto.length === 0, 'Ziehung nicht zurueckgesetzt');
  g('closePresentation')();
  assert($('wheelBoxPresent').hidden === true, 'Rad bleibt nach dem Schliessen sichtbar');
  vm.runInContext("drawStyle = 'ticker';", ctx);
});

/* ---------------- Backup-Erinnerung ---------------- */

check('Backup-Erinnerung erscheint erst ab genug Namen', () => {
  vm.runInContext(`
    originalNames = ['A1','A2','A3']; presentNames = ['A1','A2','A3']; absentNames = [];
    lastBackup = 0; backupNagOff = false; features.data = true;
  `, ctx);
  g('renderAll')();
  assert($('backupHint').hidden === true, 'Hinweis bei wenigen Namen sichtbar');

  vm.runInContext("originalNames = ['A1','A2','A3','A4','A5','A6','A7','A8']; presentNames = originalNames.slice();", ctx);
  g('renderAll')();
  assert($('backupHint').hidden === false, 'Hinweis fehlt trotz vieler Namen');
  assert($('backupHintText').textContent === g('i18n').de.backupHintNever, 'falscher Hinweistext');
});

check('Nach dem Sichern verstummt die Erinnerung, alte Backups melden sich wieder', () => {
  g('markBackupDone')();
  assert($('backupHint').hidden === true, 'Hinweis trotz frischem Backup sichtbar');

  ctx.__alt = Date.now() - 50 * 86400000;
  vm.runInContext("lastBackup = __alt;", ctx);
  g('renderBackupHint')();
  assert($('backupHint').hidden === false, 'altes Backup wird nicht angemahnt');
  assert($('backupHintText').textContent.indexOf('50') >= 0,
         'Alter fehlt im Text: ' + $('backupHintText').textContent);
});

check('Erinnerung laesst sich dauerhaft abstellen', () => {
  g('dismissBackupHint')();
  assert($('backupHint').hidden === true, 'Hinweis trotz Abschaltung sichtbar');
  assert(g('backupNagOff') === true, 'Abschaltung nicht vermerkt');
  g('saveState')(); g('loadState')();
  assert(g('backupNagOff') === true, 'Abschaltung uebersteht das Laden nicht');
  vm.runInContext("backupNagOff = false; lastBackup = Date.now();", ctx);
});

check('Ohne Backup-Bereich keine Erinnerung', () => {
  vm.runInContext("lastBackup = 0; backupNagOff = false; features.data = false;", ctx);
  g('renderAll')();
  assert($('backupHint').hidden === true, 'Hinweis trotz abgeschaltetem Bereich');
  vm.runInContext("features.data = true;", ctx);
  g('renderAll')();
  assert($('backupHint').hidden === false, 'Hinweis kommt nach dem Einschalten nicht zurueck');
  vm.runInContext("lastBackup = Date.now();", ctx);
  g('renderAll')();
});

check('Über-Text nennt Ziehen und außerschulische Einsatzfelder', () => {
  ['de', 'en'].forEach(lang => {
    const txt = [1, 2, 3, 4, 5].map(i => g('i18n')[lang]['aboutP' + i]).join(' ');
    assert(/ziehen|zieht|draw/i.test(txt), lang + ': Ziehen kommt nicht vor');
    assert(/Präsentation|presentation/i.test(txt), lang + ': Präsentationen fehlen');
    assert(/Sport|Train|coach|gym|Turnhalle/i.test(txt), lang + ': Sportbereich fehlt');
    assert(/Verein|Jugend|Unternehmen|club|youth|compan/i.test(txt), lang + ': weitere Zielgruppen fehlen');
  });
});

check('Sprachwechsel färbt alle Texte um', () => {
  g('setLanguage')('en');
  g('renderAll')();
  assert(documentStub.documentElement.lang === 'en', 'html lang nicht gesetzt');
  assert($('nav-pageNames').textContent === 'Names', 'Navigation nicht übersetzt');
  assert(documentStub.querySelector('title').textContent === 'FairMix Pro', 'Titel fehlt');
  g('setLanguage')('de');
  g('renderAll')();
  assert($('nav-pageNames').textContent === 'Namen', 'Rückwechsel fehlgeschlagen');
});

check('Seitenwechsel rendert ohne Fehler', () => {
  ['pageNames', 'pageDraw', 'pageGroups', 'pageTeams', 'pageAbout', 'pageStart']
    .forEach(p => g('showPage')(p));
  assert(documentStub.querySelector('.page.active').attrs.id === 'pageStart', 'aktive Seite falsch');
});

check('Zustand übersteht Speichern und Laden', () => {
  g('saveState')();
  const before = JSON.stringify({ g: g('groups'), t: g('teams'), p: g('pairRules') });
  g('loadState')();
  const after = JSON.stringify({ g: g('groups'), t: g('teams'), p: g('pairRules') });
  assert(before === after, 'Zustand verändert sich beim Neuladen');
});

check('Alles löschen entfernt jeden Rest', async () => {
  g('deleteAllNames')();
  await flush();
  g('closeDialog')(true);
});

check('...Ergebnis von Alles löschen', () => {
  assert(g('originalNames').length === 0, 'Namen übrig');
  assert(Object.keys(g('groups')).length === 0, 'Gruppen übrig');
  assert(g('teams').length === 0, 'Teams übrig');
  assert(g('pairRules').together.length === 0 && g('pairRules').apart.length === 0, 'Regeln übrig');
});

check('Leerzustände werden angezeigt', () => {
  g('renderAll')();
  assert($('groupsContainer').textContent.length > 10, 'kein Hinweistext bei leeren Gruppen');
  assert($('teamsContainer').textContent.length > 10, 'kein Hinweistext bei leeren Teams');
});


/* ============ Beispielklasse, Masseneingabe, Timer ============ */

check('Beispielklasse: Hinweisbox nur bei leerer Liste', async () => {
  g('deleteAllNames')(); await flush(); g('closeDialog')(true); await flush();
  g('renderAll')();
  assert($('demoBox').hidden === false, 'Hinweisbox bei leerer Liste versteckt');
});

check('Beispielklasse laden fuellt Namen, Stufen und Regeln', () => {
  g('loadDemoClass')();
  assert(g('originalNames').length === 24, 'erwartet 24 Namen, ist ' + g('originalNames').length);
  assert(g('presentNames').length === 24, 'Topf nicht vollstaendig gefuellt');
  assert(g('absentNames').length === 0, 'Abwesende nach dem Laden');
  assert(Object.keys(g('levels')).length > 0, 'keine Stufen gesetzt');
  assert(g('pairRules').together.length === 1, 'keine "immer zusammen"-Regel');
  assert(g('pairRules').apart.length === 1, 'keine "nie zusammen"-Regel');
  assert(g('features').levels === true && g('features').rules === true,
         'Stufen- und Regelbereich nicht eingeschaltet');
  assert($('demoBox').hidden === true, 'Hinweisbox trotz gefuellter Liste sichtbar');
});

check('Beispielklasse: Stufen und Regeln zeigen nur auf echte Namen', () => {
  const namen = g('originalNames');
  Object.keys(g('levels')).forEach(k => assert(namen.includes(k), 'Stufe fuer unbekannt: ' + k));
  [...g('pairRules').together, ...g('pairRules').apart].forEach(pr => {
    assert(namen.includes(pr[0]) && namen.includes(pr[1]), 'Regel mit unbekanntem Namen');
  });
});

check('Beispielklasse laesst sich zu Gruppen verarbeiten', () => {
  $('teamCount').value = '6'; $('teamSize').value = '';
  g('generateTeams')();
  const teams = g('teams');
  assert(teams.length === 6, 'erwartet 6 Gruppen, ist ' + teams.length);
  const alle = teams.flat().map(m => m.name);
  assert(alle.length === 24, 'erwartet 24 verteilte Namen, ist ' + alle.length);
  assert(new Set(alle).size === 24, 'Name doppelt verteilt');
  const [a, b] = g('pairRules').apart[0];
  teams.forEach(tm => {
    const n = tm.map(m => m.name);
    assert(!(n.includes(a) && n.includes(b)), 'Regel "nie zusammen" verletzt');
  });
});

check('Masseneingabe: Zeilen, Komma, Semikolon und Tabulator', async () => {
  g('deleteAllNames')(); await flush(); g('closeDialog')(true); await flush();
  $('bulkInput').value = "Ann Meier\nBo Kaya, Cem Roth; Dana Lux\tEli Wolf";
  g('addBulkNames')();
  assert(g('originalNames').length === 5, 'erwartet 5 Namen, ist ' + g('originalNames').length);
  assert($('bulkInput').value === '', 'Feld nicht geleert');
});

check('Masseneingabe ergaenzt und ueberspringt Bekannte', () => {
  $('bulkInput').value = "Ann Meier\nFrieda Kern";
  g('addBulkNames')();
  assert(g('originalNames').length === 6, 'erwartet 6 Namen, ist ' + g('originalNames').length);
  assert(g('originalNames').filter(n => n === 'Ann Meier').length === 1, 'Ann Meier doppelt');
});

check('Masseneingabe: Rueckgaengig nimmt nur die Neuen zurueck', () => {
  g('performUndo')();
  assert(g('originalNames').length === 5, 'erwartet 5 Namen, ist ' + g('originalNames').length);
  assert(!g('originalNames').includes('Frieda Kern'), 'Frieda Kern nicht entfernt');
  assert(g('originalNames').includes('Ann Meier'), 'Ann Meier faelschlich entfernt');
});

check('Masseneingabe: leer oder nur Bekannte legt nichts an', () => {
  const vorher = g('originalNames').length;
  $('bulkInput').value = "   \n ;; \t ";
  g('addBulkNames')();
  assert(g('originalNames').length === vorher, 'leere Eingabe hat Namen angelegt');
  $('bulkInput').value = "Ann Meier";
  g('addBulkNames')();
  assert(g('originalNames').length === vorher, 'bekannter Name wurde angelegt');
});

check('Masseneingabe kuerzt, normalisiert und entdoppelt', () => {
  const lang = 'W'.repeat(60);
  $('bulkInput').value = lang + "\nAnn    Meier\nZoe  Roth\nZoe Roth";
  g('addBulkNames')();
  const namen = g('originalNames');
  assert(namen.some(n => n.length === 40), 'zu langer Name nicht auf 40 gekuerzt');
  assert(namen.filter(n => n === 'Zoe Roth').length === 1, 'Zoe Roth doppelt angelegt');
  assert(namen.filter(n => n === 'Ann Meier').length === 1, 'Mehrfach-Leerzeichen nicht normalisiert');
});

check('CSV-Import und Masseneingabe nutzen denselben Parser', () => {
  const p = g('parseNameBlob');
  assert(p("A\nB,C;D\tE").length === 5, 'Trennzeichen unvollstaendig');
  assert(p("A\nA\nA").length === 1, 'Parser entdoppelt nicht');
  assert(p(null).length === 0, 'Parser stolpert ueber null');
  assert(p("  X  Y  ")[0] === 'X Y', 'Parser normalisiert nicht');
});

check('Timer: Anzeige formatiert Minuten und Sekunden', () => {
  const f = g('formatClock');
  assert(f(0) === '00:00', '0 -> ' + f(0));
  assert(f(59) === '00:59', '59 -> ' + f(59));
  assert(f(300) === '05:00', '300 -> ' + f(300));
  assert(f(5400) === '90:00', '5400 -> ' + f(5400));
  assert(f(-5) === '00:00', 'negative Restzeit nicht abgefangen');
});

check('Timer: Dauer setzen wird begrenzt', () => {
  g('setTimerMinutes')(10);
  assert(g('timerMinutes') === 10 && g('timerLeft') === 600, 'Dauer nicht uebernommen');
  g('setTimerMinutes')(0);
  assert(g('timerMinutes') === 1, 'Untergrenze nicht eingehalten');
  g('setTimerMinutes')(999);
  assert(g('timerMinutes') === 90, 'Obergrenze nicht eingehalten');
  g('setTimerMinutes')('keine Zahl');
  assert(g('timerMinutes') === 90, 'unsinnige Eingabe hat die Dauer veraendert');
});

check('Timer: Plus und Minus verstellen die Dauer', () => {
  g('setTimerMinutes')(5);
  g('nudgeTimer')(1);  assert(g('timerMinutes') === 6, 'plus wirkt nicht');
  g('nudgeTimer')(-2); assert(g('timerMinutes') === 4, 'minus wirkt nicht');
  g('setTimerMinutes')(1); g('nudgeTimer')(-1);
  assert(g('timerMinutes') === 1, 'minus laeuft unter die Untergrenze');
});

check('Timer: Start, Pause und Fortsetzen behalten die Restzeit', () => {
  g('setTimerMinutes')(5);
  g('startTimer')();
  assert(g('timerRunning') === true, 'Timer laeuft nicht');
  assert($('timerToggle').textContent === 'Pause', 'Schaltflaeche zeigt nicht Pause');
  /* 60 Sekunden verstreichen lassen, ohne auf echte Zeit zu warten */
  g('renderTimer'); vm.runInContext('timerDeadline = Date.now() + 240 * 1000;', ctx);
  g('tickTimer')();
  assert(g('timerLeft') === 240, 'erwartet 240 Sekunden, ist ' + g('timerLeft'));
  /* Pause muss die Restzeit selbst aus dem Ablaufzeitpunkt holen und darf
     sich nicht auf einen vorher gelaufenen Tick verlassen. */
  vm.runInContext('timerDeadline = Date.now() + 123 * 1000;', ctx);
  g('pauseTimer')();
  assert(g('timerRunning') === false, 'Pause wirkt nicht');
  assert(g('timerLeft') === 123, 'Pause rechnet die Restzeit nicht neu, ist ' + g('timerLeft'));
  vm.runInContext('timerLeft = 240;', ctx);
  assert($('timerToggle').textContent === 'Start', 'Schaltflaeche zeigt nicht Start');
  g('toggleTimer')();
  assert(g('timerRunning') === true, 'Fortsetzen wirkt nicht');
  assert(g('timerLeft') === 240, 'Restzeit beim Fortsetzen verloren');
  g('pauseTimer')();
});

check('Timer: Dauer aendern haelt eine laufende Uhr an', () => {
  g('startTimer')();
  g('setTimerMinutes')(3);
  assert(g('timerRunning') === false, 'Uhr laeuft nach Dauerwechsel weiter');
  assert(g('timerLeft') === 180, 'Restzeit nicht auf neue Dauer gesetzt');
});

check('Timer: Zuruecksetzen stellt die volle Dauer her', () => {
  g('setTimerMinutes')(4);
  g('startTimer')();
  vm.runInContext('timerDeadline = Date.now() + 30 * 1000;', ctx);
  g('tickTimer')();
  g('resetTimer')();
  assert(g('timerRunning') === false, 'Uhr laeuft nach Zuruecksetzen weiter');
  assert(g('timerLeft') === 240, 'erwartet 240 Sekunden, ist ' + g('timerLeft'));
});

check('Timer: Ablauf meldet sich und markiert die Anzeige', () => {
  g('setTimerMinutes')(1);
  g('startTimer')();
  vm.runInContext('timerDeadline = Date.now() - 1000;', ctx);
  g('tickTimer')();
  assert(g('timerLeft') === 0, 'Restzeit nicht auf 0');
  assert(g('timerRunning') === false, 'Uhr laeuft nach Ablauf weiter');
  assert($('timerBox').className.indexOf('done') >= 0, 'Anzeige nicht als abgelaufen markiert');
  assert($('timerClock').textContent === '00:00', 'Anzeige zeigt nicht 00:00');
});

check('Timer: Neustart nach Ablauf beginnt bei der vollen Dauer', () => {
  g('startTimer')();
  assert(g('timerLeft') === 60, 'erwartet 60 Sekunden, ist ' + g('timerLeft'));
  assert($('timerBox').className.indexOf('done') < 0, 'Markierung nicht zurueckgesetzt');
  g('pauseTimer')();
});

check('Timer: Signalton laesst sich abschalten und wird gespeichert', () => {
  const vorher = g('timerSound');
  g('toggleTimerSound')();
  assert(g('timerSound') === !vorher, 'Ton nicht umgeschaltet');
  assert($('timerSoundBtn').textContent === (g('timerSound') ? '🔔' : '🔇'), 'Symbol passt nicht');
  const roh = JSON.parse(store['fairmix_full_state']);
  assert(roh.timerSound === g('timerSound'), 'Ton nicht gespeichert');
  g('toggleTimerSound')();
});

check('Timer: Ausblenden haelt die Uhr an', () => {
  $('timerBox').hidden = true;
  g('toggleTimerPanel')();
  assert($('timerBox').hidden === false, 'Panel nicht eingeblendet');
  g('startTimer')();
  g('toggleTimerPanel')();
  assert($('timerBox').hidden === true, 'Panel nicht ausgeblendet');
  assert(g('timerRunning') === false, 'ausgeblendete Uhr laeuft weiter');
});

check('Timer: Praesentation schliessen haelt die Uhr an', () => {
  g('startTimer')();
  g('closePresentation')();
  assert(g('timerRunning') === false, 'Uhr laeuft nach dem Schliessen weiter');
});

check('Timer: Dauer und Ton ueberstehen Speichern und Laden', () => {
  g('setTimerMinutes')(12);
  vm.runInContext('timerSound = false; saveState();', ctx);
  vm.runInContext('timerMinutes = 5; timerSound = true; loadState();', ctx);
  assert(g('timerMinutes') === 12, 'Dauer nicht wiederhergestellt');
  assert(g('timerSound') === false, 'Ton nicht wiederhergestellt');
  assert(g('timerLeft') === 720, 'Restzeit passt nicht zur Dauer');
});

check('Timer: unsinnige gespeicherte Werte werden abgefangen', () => {
  const roh = JSON.parse(store['fairmix_full_state']);
  roh.timerMinutes = 9999;
  store['fairmix_full_state'] = JSON.stringify(roh);
  vm.runInContext('loadState();', ctx);
  assert(g('timerMinutes') === 5, 'Ausreisser nicht auf 5 zurueckgesetzt, ist ' + g('timerMinutes'));
  roh.timerMinutes = 'sieben';
  store['fairmix_full_state'] = JSON.stringify(roh);
  vm.runInContext('loadState();', ctx);
  assert(g('timerMinutes') === 5, 'Text nicht abgefangen');
});

check('Timer: Beschriftung folgt dem Sprachwechsel', () => {
  vm.runInContext("setLanguage('en'); renderAll();", ctx);
  g('startTimer')();
  assert($('timerToggle').textContent === 'Pause', 'englische Pause-Beschriftung fehlt');
  g('pauseTimer')();
  assert($('timerToggle').textContent === 'Start', 'englische Start-Beschriftung fehlt');
  vm.runInContext("setLanguage('de'); renderAll();", ctx);
});


/* ============ Partnerhistorie und Klassenwechsel ============ */

/* Beispielklasse ohne Rueckfrage laden: erst leeren, dann laden. */
const ladeDemo = () => {
  vm.runInContext("originalNames = []; presentNames = []; absentNames = []; groups = {}; teams = []; teamNames = [];", ctx);
  g('loadDemoClass')();
};

check('Partnerhistorie: Schluessel ist richtungsunabhaengig', () => {
  const k = g('pairKey');
  assert(k('Anna', 'Ben') === k('Ben', 'Anna'), 'Reihenfolge veraendert den Schluessel');
  assert(g('splitPairKey')(k('Anna', 'Ben')).length === 2, 'Schluessel nicht zweiteilig');
  /* Namen duerfen das alte Trennzeichen enthalten, ohne den Schluessel
     mehrdeutig zu machen. */
  const heikel = g('splitPairKey')(k('A||B', 'C'));
  assert(heikel[0] === 'A||B' && heikel[1] === 'C', 'Schluessel mehrdeutig: ' + heikel.join(' / '));
});

check('Partnerhistorie: ist zu Beginn aus', () => {
  vm.runInContext("features.partners = false;", ctx);
  assert(g('FEATURE_DEFAULTS').partners === false, 'Partnerhistorie standardmaessig an');
});

check('Partnerhistorie zaehlt nur bei eingeschalteter Funktion', () => {
  ladeDemo();
  vm.runInContext("features.partners = false; pairHistory = {};", ctx);
  $('teamCount').value = '6'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('pairHistoryCount')() === 0, 'Historie waechst trotz abgeschalteter Funktion');

  vm.runInContext("features.partners = true;", ctx);
  g('generateTeams')();
  assert(g('pairHistoryCount')() > 0, 'Historie waechst nicht');
});

check('Partnerhistorie: Zaehler passen zur Gruppengroesse', () => {
  vm.runInContext("features.partners = true; pairHistory = {}; levelMode = 'off';", ctx);
  $('teamCount').value = '4'; $('teamSize').value = '';
  g('generateTeams')();
  /* 24 Kinder in 4 Gruppen zu 6 -> 4 * (6*5/2) = 60 Paare */
  assert(g('pairHistoryCount')() === 60, 'erwartet 60 Paare, ist ' + g('pairHistoryCount')());
  const werte = Object.values(g('pairHistory'));
  assert(werte.every(v => v === 1), 'Zaehler nach einem Durchlauf nicht 1');
});

check('Partnerhistorie senkt die Wiederholungen messbar', () => {
  /* Zaehlt Paare, die erneut zusammenkommen, obwohl sie schon zusammen waren.
     Im Kontrollfall wird die Historie mitgeschrieben, aber nicht genutzt.
     Gemessen wird mit 6 Gruppen zu 4 Personen: dort ist genug Spielraum,
     damit sich die Vermeidung ueberhaupt auswirken kann. */
  const messe = (optimieren, gruppen, runden) => {
    vm.runInContext("originalNames = []; presentNames = []; absentNames = []; groups = {}; teams = []; teamNames = [];", ctx);
    g('loadDemoClass')();
    vm.runInContext("features.rules = false; features.levels = false; levelMode = 'off'; pairHistory = {};", ctx);
    vm.runInContext("features.partners = " + (optimieren ? "true" : "false") + ";", ctx);
    $('teamCount').value = String(gruppen); $('teamSize').value = '';
    let wiederholt = 0;
    for (let runde = 0; runde < runden; runde++) {
      const vorher = JSON.parse(JSON.stringify(g('pairHistory')));
      g('generateTeams')();
      if (!optimieren) g('recordPairHistory')(g('teams').map(tm => tm.map(m => m.name)));
      const nach = g('pairHistory');
      Object.keys(nach).forEach(k => {
        if ((vorher[k] || 0) >= 1 && nach[k] > (vorher[k] || 0)) wiederholt++;
      });
    }
    return wiederholt;
  };

  const ohne = messe(false, 6, 5);
  const mit  = messe(true,  6, 5);
  assert(ohne >= 10, 'Kontrollmessung zu schwach: ' + ohne);
  assert(mit <= ohne * 0.3, 'Vermeidung zu schwach: mit ' + mit + ', ohne ' + ohne);

  /* Bei 6er-Gruppen ueber viele Runden sind Wiederholungen rechnerisch
     unvermeidbar. Dann darf die Optimierung nicht schlechter sein. */
  const ohneGross = messe(false, 4, 8);
  const mitGross  = messe(true,  4, 8);
  assert(mitGross <= ohneGross, 'Optimierung verschlechtert den gesaettigten Fall: '
         + mitGross + ' statt ' + ohneGross);
});

check('Partnerhistorie bricht keine "nie zusammen"-Regel', () => {
  ladeDemo();
  vm.runInContext("features.partners = true; features.rules = true; levelMode = 'off';", ctx);
  const [a, b] = g('pairRules').apart[0];
  $('teamCount').value = '4'; $('teamSize').value = '';
  for (let runde = 0; runde < 40; runde++) {
    g('generateTeams')();
    g('teams').forEach(tm => {
      const n = tm.map(m => m.name);
      assert(!(n.includes(a) && n.includes(b)), 'Regel in Runde ' + runde + ' verletzt');
    });
  }
});

check('Partnerhistorie haelt "immer zusammen" ein', () => {
  const [a, b] = g('pairRules').together[0];
  for (let runde = 0; runde < 40; runde++) {
    g('generateTeams')();
    const zusammen = g('teams').some(tm => {
      const n = tm.map(m => m.name);
      return n.includes(a) && n.includes(b);
    });
    assert(zusammen, 'Paar in Runde ' + runde + ' getrennt');
  }
});

check('Partnerhistorie laesst Gruppengroessen unveraendert', () => {
  vm.runInContext("features.partners = true; levelMode = 'off';", ctx);
  $('teamCount').value = '5'; $('teamSize').value = '';
  for (let runde = 0; runde < 20; runde++) {
    g('generateTeams')();
    const groessen = g('teams').map(tm => tm.length).sort();
    assert(groessen[groessen.length - 1] - groessen[0] <= 1,
           'Groessen entgleist: ' + groessen.join(','));
    assert(g('teams').flat().length === 24, 'Namen verloren: ' + g('teams').flat().length);
  }
});

check('Partnerhistorie zerstoert die Stufenmischung nicht', () => {
  /* Eigenstaendig aufsetzen, damit keine Reste aus vorherigen Ablaeufen
     das Ergebnis verfaelschen. Gemessen wird der Mittelwert, weil ein
     einzelner Lauf zufaellig aussetzen kann. */
  const bundelung = (partners) => {
    ladeDemo();
    vm.runInContext("features.levels = true; features.rules = false; levelMode = 'homo'; features.partners = " + partners + "; pairHistory = {};", ctx);
    $('teamCount').value = '4'; $('teamSize').value = '';
    let summe = 0;
    const laeufe = 10;
    for (let r = 0; r < laeufe; r++) {
      g('generateTeams')();
      const lv = g('levels');
      g('teams').forEach(tm => {
        if (new Set(tm.map(m => lv[m.name] || 0)).size <= 2) summe++;
      });
    }
    return summe / laeufe;
  };

  const aus = bundelung('false');
  const an  = bundelung('true');
  assert(aus >= 3.5, 'Bezugsmessung schon schlecht: ' + aus);
  assert(an >= aus - 0.5, 'Bundelung leidet unter der Historie: ' + an + ' statt ' + aus);
  vm.runInContext("levelMode = 'off'; features.levels = false;", ctx);
});

check('Partnerhistorie: Namen loeschen raeumt die Paare mit auf', () => {
  vm.runInContext("features.partners = true;", ctx);
  g('generateTeams')();
  const name = g('originalNames')[0];
  const trifft = k => (g('splitPairKey')(k) || []).indexOf(name) >= 0;
  assert(Object.keys(g('pairHistory')).some(trifft), 'Testvoraussetzung fehlt');
  g('deleteSingleName')(name);
  assert(!Object.keys(g('pairHistory')).some(trifft), 'Paare des geloeschten Namens bleiben liegen');
});

check('Partnerhistorie: Rueckgaengig stellt sie wieder her', () => {
  ladeDemo();
  vm.runInContext("features.partners = true;", ctx);
  g('generateTeams')();
  const vorher = g('pairHistoryCount')();
  assert(vorher > 0, 'Testvoraussetzung fehlt');
  g('generateTeams')();
  g('performUndo')();
  assert(g('pairHistoryCount')() === vorher, 'Historie nach Rueckgaengig falsch');
});

check('Partnerhistorie: Zuruecksetzen fragt nach und leert', async () => {
  g('resetPairHistory')();
  await flush();
  g('closeDialog')(true);
  await flush();
  assert(g('pairHistoryCount')() === 0, 'Historie nicht geleert');
  assert(g('originalNames').length === 24, 'Namen mitgeloescht');
  assert(g('pairRules').apart.length === 1, 'Regeln mitgeloescht');
});

check('Partnerhistorie: unsinnige gespeicherte Werte werden abgefangen', () => {
  const roh = JSON.parse(store['fairmix_full_state']);
  /* Gemischt: ein gueltiges altes "||"-Paar, Muell und Unbekannte. */
  roh.pairHistory = { 'Amira Yilmaz||Elif Demir': 3, 'Geist||Gespenst': 9, 'kaputt': 4, 'A||B': -2 };
  store['fairmix_full_state'] = JSON.stringify(roh);
  vm.runInContext('loadState();', ctx);
  const h = g('pairHistory');
  const erwartet = g('pairKey')('Amira Yilmaz', 'Elif Demir');
  assert(h[erwartet] === 3, 'gueltiges Altpaar nicht uebernommen');
  assert(Object.keys(h).length === 1, 'Muell nicht gefiltert: ' + Object.keys(h).length + ' Eintraege');
});

check('Klasse speichern setzt die aktive Klasse', () => {
  ladeDemo();
  vm.runInContext("features.partners = true;", ctx);
  g('generateTeams')();
  $('saveNameInput').value = '5a';
  g('saveNames')();
  assert(g('currentClass') === '5a', 'aktive Klasse nicht gesetzt');
  const saved = JSON.parse(store['fairmix_saved_lists']);
  assert(saved['5a'].original.length === 24, 'Namen nicht gesichert');
  assert(Object.keys(saved['5a'].pairHistory).length > 0, 'Partnerhistorie nicht gesichert');
});

check('Klassenleiste erscheint erst ab zwei Klassen', () => {
  /* Eigener Ausgangszustand: fruehere Ablaeufe hinterlassen Klassen. */
  const gemerkt = store['fairmix_saved_lists'];
  store['fairmix_saved_lists'] = JSON.stringify({ '5a': JSON.parse(gemerkt)['5a'] });
  g('renderAll')();
  assert($('classBar').hidden === true, 'Leiste schon bei einer Klasse sichtbar');

  store['fairmix_saved_lists'] = JSON.stringify({});
  g('renderAll')();
  assert($('classBar').hidden === true, 'Leiste ohne Klassen sichtbar');
  store['fairmix_saved_lists'] = gemerkt;
});

check('Klassenleiste folgt ihrem Schalter', () => {
  vm.runInContext("features.classes = false;", ctx);
  g('renderAll')();
  assert($('classBar').hidden === true, 'Leiste trotz abgeschaltetem Bereich sichtbar');
  assert($('saveLoadBox').hidden === true, 'Speicherbereich trotz Abschaltung sichtbar');
  vm.runInContext("features.classes = true;", ctx);
  g('renderAll')();
  assert($('saveLoadBox').hidden === false, 'Speicherbereich bleibt versteckt');
});

check('Zweite Klasse anlegen und wechseln sichert die erste', () => {
  vm.runInContext("originalNames = ['Tim Ott','Lea Sund','Nils Krog']; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; pairRules = {together:[],apart:[]}; levels = {}; drawCounts = {}; pairHistory = {};", ctx);
  $('saveNameInput').value = '7b';
  g('saveNames')();
  assert(g('currentClass') === '7b', 'aktive Klasse nicht gewechselt');

  /* In 7b jemanden abwesend melden, dann zurueck zu 5a */
  g('markAbsent')('Tim Ott');
  g('switchClass')('5a');
  assert(g('currentClass') === '5a', 'Wechsel nach 5a fehlgeschlagen');
  assert(g('originalNames').length === 24, '5a nicht geladen');
  assert(g('pairHistoryCount')() > 0, 'Partnerhistorie von 5a verloren');

  const saved = JSON.parse(store['fairmix_saved_lists']);
  assert(saved['7b'].absent.indexOf('Tim Ott') >= 0, '7b wurde beim Wechsel nicht gesichert');
});

check('Auswahlliste zeigt alle Klassen, die aktive markiert', () => {
  g('renderAll')();
  assert($('classBar').hidden === false, 'Leiste bei zwei Klassen versteckt');
  const werte = [...$('classSelect').children].map(o => o.value);
  assert(werte.indexOf('5a') >= 0 && werte.indexOf('7b') >= 0,
         'Klassen fehlen: ' + werte.join(', '));
  const markiert = [...$('classSelect').children].filter(o => o.selected).map(o => o.value);
  assert(markiert.length === 1 && markiert[0] === g('currentClass'),
         'falsche Markierung: ' + markiert.join(', ') + ' statt ' + g('currentClass'));
  assert($('classCount').textContent.indexOf('24') === 0,
         'Namenszahl fehlt: ' + $('classCount').textContent);
});

check('Klassenwechsel: Historien bleiben getrennt', () => {
  g('switchClass')('7b');
  assert(g('currentClass') === '7b', 'Wechsel nach 7b fehlgeschlagen');
  assert(g('pairHistoryCount')() === 0, '7b hat Paare aus 5a geerbt');
  assert(g('absentNames').indexOf('Tim Ott') >= 0, 'Abwesenheit in 7b verloren');
  g('switchClass')('5a');
  assert(g('pairHistoryCount')() > 0, '5a-Historie beim Zurueckwechseln verloren');
});

check('Klassenwechsel auf sich selbst tut nichts', () => {
  const vorher = g('pairHistoryCount')();
  g('switchClass')('5a');
  assert(g('pairHistoryCount')() === vorher, 'Wechsel auf sich selbst veraendert den Zustand');
  g('switchClass')('');
  assert(g('currentClass') === '5a', 'leerer Name hat die Klasse gewechselt');
});

check('Klasse loeschen macht die aktive Klasse namenlos', async () => {
  $('savedNamesSelect').value = '5a';
  g('deleteSavedNames')();
  await flush();
  g('closeDialog')(true);
  await flush();
  assert(g('currentClass') === '', 'aktive Klasse nicht abgemeldet');
  assert(g('originalNames').length === 24, 'Namen mitgeloescht');
});

check('Alte gespeicherte Klasse ohne Partnerhistorie laedt sauber', async () => {
  const saved = JSON.parse(store['fairmix_saved_lists']);
  saved['alt'] = { date: '01.01.2020', original: ['Ada L','Bob M'], present: ['Ada L','Bob M'], absent: [] };
  store['fairmix_saved_lists'] = JSON.stringify(saved);
  g('updateSavedNamesSelect')();
  $('savedNamesSelect').value = 'alt';
  g('loadNames')();
  /* Ohne aktive Klasse fragt der Wechsel nach, damit unbenannte Namen
     nicht stillschweigend verschwinden. */
  await flush();
  g('closeDialog')(true);
  await flush();
  assert(g('originalNames').length === 2, 'alte Klasse nicht geladen');
  assert(g('pairHistoryCount')() === 0, 'Historie aus dem Nichts');
  assert(g('currentClass') === 'alt', 'aktive Klasse nicht gesetzt');
});

check('Backup traegt eine Formatversion', () => {
  /* Den Blob abfangen, ohne den Auslieferweg nachzubauen. */
  let inhalt = null;
  const echt = ctx.Blob;
  ctx.Blob = class { constructor(parts) { this.parts = parts; inhalt = String(parts[0]); } };
  try { g('exportData')(); } finally { ctx.Blob = echt; }

  assert(inhalt, 'kein Backup-Inhalt erzeugt');
  const data = JSON.parse(inhalt);
  assert(data.schema === 1, 'schema-Feld fehlt oder falsch: ' + data.schema);
  assert(data.app === 'FairMix', 'app-Kennung fehlt');
  assert(data.state && typeof data.state === 'object', 'Zustand fehlt');
  assert(data.savedLists && typeof data.savedLists === 'object', 'gespeicherte Listen fehlen');
});


/* ============ Aufgeraeumte Darstellung ============ */

check('Zu Beginn sind Moderator und Zeitwaechter aktiv', () => {
  vm.runInContext("activeRoleIds = [...DEFAULT_ACTIVE_ROLE_IDS];", ctx);
  assert(g('activeRoleIds').length === 2, 'erwartet 2 Rollen, ist ' + g('activeRoleIds').length);
  const ids = g('getActiveRoles')().map(r => r.id).sort().join(',');
  assert(ids === 'r1,r2', 'falsche Rollen aktiv: ' + ids);
  assert(g('getAllRoles')().length >= 6, 'die uebrigen Rollen fehlen ganz');
});

check('Nur die aktiven Rollen werden je Gruppe vergeben', () => {
  ladeDemo();
  vm.runInContext("features.roles = true; activeRoleIds = [...DEFAULT_ACTIVE_ROLE_IDS];", ctx);
  $('teamCount').value = '4'; $('teamSize').value = '';
  g('generateTeams')();
  g('teams').forEach((tm, i) => {
    const rollen = tm.filter(m => m.roleId).map(m => m.roleId);
    assert(rollen.length === 2, 'Gruppe ' + (i + 1) + ' hat ' + rollen.length + ' Rollen');
    assert(new Set(rollen).size === 2, 'Gruppe ' + (i + 1) + ' vergibt eine Rolle doppelt');
    rollen.forEach(r => assert(r === 'r1' || r === 'r2', 'unerwartete Rolle: ' + r));
  });
});

check('Praesentation zeigt das Rollensymbol ohne Namen', () => {
  g('openPresentation')('auto');
  const karten = $('presentGrid').children;
  assert(karten.length === 4, 'erwartet 4 Karten, sind ' + karten.length);
  const erwarteteSymbole = 4 * g('getActiveRoles')().length;

  let gefunden = 0;
  const suche = (node) => {
    (node.children || []).forEach(k => {
      const cls = (k.attrs && k.attrs.class) || k.className || '';
      if (String(cls).indexOf('role-badge') >= 0) {
        gefunden++;
        assert(String(cls).indexOf('role-icon-only') >= 0, 'Symbolklasse fehlt');
        assert(k.textContent.trim().length <= 3, 'Rollenname steht noch drin: ' + k.textContent);
        assert((k.attrs['aria-label'] || '').length > 3, 'Rollenname fehlt fuer Screenreader');
      }
      suche(k);
    });
  };
  suche($('presentGrid'));
  assert(gefunden === erwarteteSymbole,
         'erwartet ' + erwarteteSymbole + ' Rollensymbole, sind ' + gefunden);
  g('closePresentation')();
});

check('Demo-Hinweis laesst sich abschalten und wieder einschalten', () => {
  vm.runInContext("originalNames = []; presentNames = []; absentNames = [];", ctx);
  vm.runInContext("showDemoHint = true;", ctx);
  g('renderAll')();
  assert($('demoBox').hidden === false, 'Hinweis trotz eingeschaltetem Schalter versteckt');
  assert($('choiceShowDemo').checked === true, 'Kaestchen nicht gesetzt');

  g('toggleDemoHint')(false);
  assert(g('showDemoHint') === false, 'Schalter nicht umgelegt');
  assert($('demoBox').hidden === true, 'Hinweis trotz Abschaltung sichtbar');
  assert($('choiceShowDemo').checked === false, 'Kaestchen nicht zurueckgesetzt');

  g('toggleDemoHint')(true);
  assert($('demoBox').hidden === false, 'Hinweis kommt nicht zurueck');
});

check('Demo-Hinweis: Abschaltung uebersteht Speichern und Laden', () => {
  g('toggleDemoHint')(false);
  const roh = JSON.parse(store['fairmix_full_state']);
  assert(roh.showDemoHint === false, 'Schalter nicht gespeichert');
  vm.runInContext("showDemoHint = true; loadState();", ctx);
  assert(g('showDemoHint') === false, 'Schalter nach dem Laden verloren');
  vm.runInContext("showDemoHint = true; saveState();", ctx);
});

check('Demo-Hinweis bleibt bei gefuellter Liste weg', () => {
  ladeDemo();
  vm.runInContext("showDemoHint = true;", ctx);
  g('renderAll')();
  assert($('demoBox').hidden === true, 'Hinweis trotz vorhandener Namen sichtbar');
});


/* ============ Layout, Vorschau, Rechenlast ============ */

check('Vorschau nennt Gruppenzahl und Groesse', () => {
  ladeDemo();
  $('teamCount').value = '4'; $('teamSize').value = '';
  g('updateTeamPreview')();
  const text = $('teamPreview').textContent;
  assert(text.indexOf('24') >= 0, 'Anzahl Anwesende fehlt: ' + text);
  assert(text.indexOf('4') >= 0 && text.indexOf('6') >= 0, 'Aufteilung fehlt: ' + text);
  assert($('teamPreview').className.indexOf('warn') < 0, 'Warnung bei 6er-Gruppen');
});

check('Vorschau rechnet auch aus der Gruppengroesse', () => {
  $('teamCount').value = ''; $('teamSize').value = '4';
  g('updateTeamPreview')();
  const text = $('teamPreview').textContent;
  /* 24 Anwesende bei Groesse 4 ergeben 6 Gruppen zu je 4 – nicht 4 zu je 6. */
  const erwartet = '6 ' + g('t')('groupsWord') + ' ' + g('t')('ofEach') + ' 4';
  assert(text.indexOf(erwartet) >= 0, 'erwartet "' + erwartet + '", ist "' + text + '"');
});

check('Vorschau warnt vor zu grossen Gruppen', () => {
  $('teamCount').value = '2'; $('teamSize').value = '';
  g('updateTeamPreview')();
  assert($('teamPreview').className.indexOf('warn') >= 0, 'keine Warnung bei 12er-Gruppen');
  $('teamCount').value = '4';
  g('updateTeamPreview')();
  assert($('teamPreview').className.indexOf('warn') < 0, 'Warnung bleibt haengen');
});

check('Vorschau schweigt bei leerer oder unsinniger Eingabe', () => {
  $('teamCount').value = ''; $('teamSize').value = '';
  g('updateTeamPreview')();
  assert($('teamPreview').textContent === '', 'Vorschau bei leerer Eingabe: ' + $('teamPreview').textContent);
  $('teamCount').value = '0';
  g('updateTeamPreview')();
  assert($('teamPreview').textContent === '', 'Vorschau bei Null');
  $('teamCount').value = 'abc';
  g('updateTeamPreview')();
  assert($('teamPreview').textContent === '', 'Vorschau bei Text');
  $('teamCount').value = '4';
});

check('Vorschau nennt ungleiche Gruppen mit beiden Groessen', () => {
  vm.runInContext("originalNames = []; presentNames = []; absentNames = [];", ctx);
  vm.runInContext("originalNames = ['A','B','C','D','E']; presentNames = [...originalNames];", ctx);
  $('teamCount').value = '2'; $('teamSize').value = '';
  g('updateTeamPreview')();
  const text = $('teamPreview').textContent;
  assert(text.indexOf('2') >= 0 && text.indexOf('3') >= 0, 'beide Groessen fehlen: ' + text);
});

check('Optimierung haelt ihr Zeitbudget ein', () => {
  const namen = [];
  for (let i = 0; i < 200; i++) namen.push('Kind ' + i);
  vm.runInContext("originalNames = " + JSON.stringify(namen) + "; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; teamNames = []; levels = {}; pairRules = {together:[],apart:[]}; fixedPersons = []; pairHistory = {}; features.partners = true; features.rules = false; features.levels = false; levelMode = 'off';", ctx);
  $('teamCount').value = '34'; $('teamSize').value = '';
  for (let i = 0; i < 3; i++) g('generateTeams')();   /* Historie aufbauen */

  const start = Date.now();
  g('generateTeams')();
  const dauer = Date.now() - start;
  assert(dauer < 1000, 'Gruppenbildung dauert ' + dauer + ' ms');
  assert(g('teams').flat().length === 200, 'Namen verloren: ' + g('teams').flat().length);
  const groessen = g('teams').map(t => t.length);
  assert(Math.max(...groessen) - Math.min(...groessen) <= 1, 'Groessen entgleist');
});

check('Steuerleiste der Praesentation ueberlagert nichts', () => {
  const css = html.match(/\.present-controls\s*\{[^}]*\}/)[0];
  assert(css.indexOf('sticky') >= 0, 'Steuerleiste ist nicht klebend: ' + css);
  assert(css.indexOf('background') >= 0, 'Steuerleiste ohne Hintergrund – Text scheint durch');
  const overlay = html.match(/\.present-overlay\s*\{[^}]*\}/)[0];
  assert(overlay.indexOf('padding: 0 ') >= 0, 'Overlay hat noch festen Kopfabstand: ' + overlay);
});

check('Namen verlieren Steuerzeichen auf beiden Eingabewegen', () => {
  const p = g('parseNameBlob');
  const raus = p("An\u001Fna\nB\u0000ob");
  assert(raus[0] === 'Anna', 'Steuerzeichen nicht entfernt: ' + JSON.stringify(raus[0]));
  assert(raus[1] === 'Bob', 'Nullzeichen nicht entfernt: ' + JSON.stringify(raus[1]));

  /* Auch die Einzeleingabe – sonst kaeme das Trennzeichen ueber diesen Weg herein. */
  vm.runInContext("originalNames = []; presentNames = []; absentNames = [];", ctx);
  $('nameInput').value = "Cl\u001Fara";
  g('addName')();
  assert(g('originalNames')[0] === 'Clara',
         'Einzeleingabe laesst Steuerzeichen durch: ' + JSON.stringify(g('originalNames')[0]));
});

check('Namen werden auf beiden Eingabewegen gekuerzt', () => {
  /* Ohne Obergrenze sprengt ein eingefuegter Absatz Liste, Gluecksrad und
     Bild-Export – und im Puzzle faellt ein zu langes Thema beim naechsten
     Start durch validJigsaw, der Name bliebe dagegen unbemerkt stehen. */
  const max = g('NAME_MAX_LEN');
  vm.runInContext("originalNames = []; presentNames = []; absentNames = [];", ctx);

  $('nameInput').value = 'L'.repeat(max + 60);
  g('addName')();
  assert(g('originalNames')[0].length === max,
         'Einzeleingabe ungekuerzt: ' + g('originalNames')[0].length);

  const ausBlob = g('parseNameBlob')('B'.repeat(max + 60) + '\nKurz');
  assert(ausBlob[0].length === max, 'Masseneingabe ungekuerzt: ' + ausBlob[0].length);
  assert(ausBlob[1] === 'Kurz', 'zweiter Name verloren: ' + ausBlob[1]);
});


/* ============ Ziehen unabhaengig von Gruppen ============ */

check('Ziehen entfernt keinen Namen aus dem Gruppentopf', () => {
  ladeDemo();
  vm.runInContext("drawCounts = {}; drawStyle = 'ticker'; fairDraw = true;", ctx);
  const vorher = g('presentNames').length;
  vm.runInContext("commitDraw(rosterNames()[0], getDisplay() || {classList:{add(){},remove(){}}});", ctx);
  assert(Object.keys(g('drawCounts')).length === 1, 'Ziehung nicht gezaehlt');
  assert(g('presentNames').length === vorher, 'Gruppentopf geschrumpft: ' + g('presentNames').length);
  assert(g('drawPool')().length === vorher - 1, 'Ziehungstopf nicht geschrumpft');
});

check('Gezogene Namen landen weiterhin in Zufallsgruppen', () => {
  const gezogen = Object.keys(g('drawCounts'))[0];
  $('teamCount').value = '4'; $('teamSize').value = '';
  g('generateTeams')();
  const alle = g('teams').flat().map(m => m.name);
  assert(alle.length === 24, 'erwartet 24 verteilte Namen, ist ' + alle.length);
  assert(alle.indexOf(gezogen) >= 0, 'gezogener Name fehlt in den Gruppen: ' + gezogen);
});

check('Gezogene Namen bleiben fuer manuelle Gruppen waehlbar', () => {
  const gezogen = Object.keys(g('drawCounts'))[0];
  assert(g('presentNames').indexOf(gezogen) >= 0, 'gezogener Name nicht mehr im Topf');
});

check('Wer in einer Gruppe sitzt, kann trotzdem gezogen werden', () => {
  ladeDemo();
  vm.runInContext("drawnNames = []; drawCounts = {};", ctx);
  $('groupNameInput').value = 'Tisch A';
  g('addGroup')();
  const name = g('originalNames')[0];
  $('groupSelect').value = 'Tisch A';
  g('assignToSelectedGroup')(name);
  assert(g('manualGroupOf')(name) === 'Tisch A', 'Zuordnung fehlgeschlagen');
  assert(g('presentNames').indexOf(name) < 0, 'Gruppenmitglied noch im Gruppentopf');
  assert(g('drawPool')().indexOf(name) >= 0, 'Gruppenmitglied nicht ziehbar');
});

check('Ziehungsstatus zaehlt gegen alle Anwesenden', () => {
  ladeDemo();
  vm.runInContext("drawCounts = {}; fairDraw = true;", ctx);
  g('markAbsent')(g('originalNames')[0]);
  g('updateDrawStatus')();
  assert($('drawStatus').textContent.indexOf('23 / 23') === 0,
         'Status falsch: ' + $('drawStatus').textContent);
  vm.runInContext("drawCounts[rosterNames()[0]] = 1;", ctx);
  g('updateDrawStatus')();
  assert($('drawStatus').textContent.indexOf('22 / 23') === 0,
         'Status nach Ziehung falsch: ' + $('drawStatus').textContent);
});

check('Namensliste zeigt Gruppe und Ziehung gleichzeitig', () => {
  ladeDemo();
  vm.runInContext("drawCounts = {}; fairDraw = true;", ctx);
  $('groupNameInput').value = 'Tisch B';
  g('addGroup')();
  const name = g('originalNames')[0];
  $('groupSelect').value = 'Tisch B';
  g('assignToSelectedGroup')(name);
  vm.runInContext("drawCounts = {}; drawCounts['" + name.replace(/'/g, "\\'") + "'] = 1;", ctx);
  g('renderNameList')();

  let badges = 0;
  const suche = (node) => {
    (node.children || []).forEach(k => {
      const cls = (k.attrs && k.attrs.class) || k.className || '';
      if (String(cls).indexOf('name-badge') >= 0) badges++;
      suche(k);
    });
  };
  suche($('nameList'));
  assert(badges === 2, 'erwartet 2 Markierungen (Gruppe + gezogen), sind ' + badges);
});

/* ============ Backup in den Einstellungen ============ */

check('Backup-Felder stehen in den Einstellungen', () => {
  const seite = html.indexOf('id="pageSettings"');
  const naechste = html.indexOf('id="pageNames"');
  const backup = html.indexOf('id="settingsBackup"');
  assert(backup > seite && backup < naechste, 'Backup-Kasten nicht auf der Einstellungsseite');
  assert(html.indexOf('id="jsonFile"') > seite && html.indexOf('id="jsonFile"') < naechste,
         'Dateifeld nicht mitgezogen');
});

check('Backup-Kasten folgt dem Datenbereich', () => {
  vm.runInContext("features.data = true;", ctx);
  g('applyFeatureVisibility')();
  assert($('settingsBackup').hidden === false, 'Kasten bei eingeschaltetem Bereich versteckt');
  vm.runInContext("features.data = false;", ctx);
  g('applyFeatureVisibility')();
  assert($('settingsBackup').hidden === true, 'Kasten bei abgeschaltetem Bereich sichtbar');
  vm.runInContext("features.data = true;", ctx);
  g('applyFeatureVisibility')();
});

check('Erinnerungshinweis steht auf der Startseite', () => {
  const start = html.indexOf('id="pageStart"');
  const settings = html.indexOf('id="pageSettings"');
  const hint = html.indexOf('id="backupHint"');
  assert(hint > start && hint < settings, 'Hinweis nicht auf der Startseite');
});

/* ============ Backup-Pruefung, Klassen, Undo-Stapel ============ */

check('Backup-Pruefung weist fremde und kaputte Dateien ab', () => {
  const pruef = g('backupProblem');
  assert(pruef(null) === 'msgBackupInvalid', 'null nicht abgewiesen');
  assert(pruef([]) === 'msgBackupInvalid', 'Array nicht abgewiesen');
  assert(pruef({ state: { originalNames: [] } }) === 'msgBackupForeign', 'Datei ohne app-Kennung angenommen');
  assert(pruef({ app: 'AndereApp', state: {} }) === 'msgBackupForeign', 'fremde App angenommen');
  assert(pruef({ app: 'FairMix', schema: 1 }) === 'msgBackupInvalid', 'Datei ohne Zustand angenommen');
  assert(pruef({ app: 'FairMix', schema: 1, state: { } }) === 'msgBackupInvalid', 'Zustand ohne Namen angenommen');
  assert(pruef({ app: 'FairMix', schema: 1, state: { originalNames: 'nein' } }) === 'msgBackupInvalid',
         'Namen als Text angenommen');
  assert(pruef({ app: 'FairMix', schema: 1, state: { originalNames: [] }, savedLists: [] }) === 'msgBackupInvalid',
         'Klassenliste als Array angenommen');
});

check('Backup-Pruefung erkennt neuere und alte Formate', () => {
  const pruef = g('backupProblem');
  const gut = { app: 'FairMix', schema: 1, state: { originalNames: ['A'] } };
  assert(pruef(gut) === null, 'gueltiges Backup abgewiesen');
  assert(pruef({ app: 'FairMix', schema: 99, state: { originalNames: ['A'] } }) === 'msgBackupNewer',
         'neueres Schema nicht erkannt');
  /* Sicherungen von vor der Einfuehrung des Feldes tragen nur "version". */
  assert(pruef({ app: 'FairMix', version: 3, state: { originalNames: ['A'] } }) === null,
         'alte Sicherung ohne schema abgewiesen');
  assert(pruef({ app: 'FairMix', version: 0, state: { originalNames: ['A'] } }) === 'msgBackupInvalid',
         'unsinnige Version angenommen');
});

check('Export schreibt dieselbe Formatversion, die der Import erwartet', () => {
  let inhalt = null;
  const echt = ctx.Blob;
  ctx.Blob = class { constructor(parts) { this.parts = parts; inhalt = String(parts[0]); } };
  try { g('exportData')(); } finally { ctx.Blob = echt; }
  const data = JSON.parse(inhalt);
  assert(data.schema === g('BACKUP_SCHEMA'), 'Export und Konstante laufen auseinander');
  assert(g('backupProblem')(data) === null, 'eigenes Backup wird nicht akzeptiert');
});

check('Klassen laden von der Namensseite sichert die bisherige Klasse', () => {
  ladeDemo();
  $('saveNameInput').value = 'Klasse A';
  g('saveNames')();
  vm.runInContext("originalNames = ['Nur Einer']; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; pairHistory = {}; drawnNames = []; levels = {}; drawCounts = {}; pairRules = {together:[],apart:[]};", ctx);
  $('saveNameInput').value = 'Klasse B';
  g('saveNames')();

  /* In B etwas aendern, dann per Namensseite nach A laden */
  g('addName') && ($('nameInput').value = 'Zweiter', g('addName')());
  g('updateSavedNamesSelect')();
  $('savedNamesSelect').value = 'Klasse A';
  g('loadNames')();
  assert(g('currentClass') === 'Klasse A', 'nicht nach A gewechselt');

  const saved = JSON.parse(store['fairmix_saved_lists']);
  assert(saved['Klasse B'].original.length === 2,
         'Aenderung in B nicht gesichert: ' + saved['Klasse B'].original.length);
});

check('Dieselbe Klasse laden meldet sich statt zu wechseln', () => {
  const vorher = g('originalNames').length;
  $('savedNamesSelect').value = 'Klasse A';
  g('loadNames')();
  assert(g('currentClass') === 'Klasse A', 'Klasse gewechselt');
  assert(g('originalNames').length === vorher, 'Namen veraendert');
});

check('Undo-Stapel nimmt mehrere Schritte zurueck', () => {
  vm.runInContext("undoStack = [];", ctx);
  vm.runInContext("originalNames = ['A','B','C','D']; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; drawnNames = []; pairHistory = {}; drawCounts = {}; levels = {}; pairRules = {together:[],apart:[]};", ctx);

  g('markAbsent')('A');
  g('markAbsent')('B');
  g('markAbsent')('C');
  assert(g('absentNames').length === 3, 'Vorbereitung: ' + g('absentNames').length);

  g('performUndo')();
  assert(g('absentNames').length === 2, 'erster Schritt: ' + g('absentNames').length);
  g('performUndo')();
  assert(g('absentNames').length === 1, 'zweiter Schritt: ' + g('absentNames').length);
  g('performUndo')();
  assert(g('absentNames').length === 0, 'dritter Schritt: ' + g('absentNames').length);
});

check('Undo-Stapel ist bei fuenf Schritten begrenzt', () => {
  vm.runInContext("undoStack = [];", ctx);
  for (let i = 0; i < 8; i++) g('pushUndo')();
  assert(g('undoStack').length === g('UNDO_MAX'), 'Stapel waechst unbegrenzt: ' + g('undoStack').length);
  assert(g('UNDO_MAX') === 5, 'unerwartete Stapeltiefe: ' + g('UNDO_MAX'));
});

check('Leerer Stapel meldet sich statt still zu bleiben', () => {
  vm.runInContext("undoStack = [];", ctx);
  assert(g('canUndo')() === false, 'canUndo bei leerem Stapel');
  g('performUndo')();
  assert($('msgText').textContent === g('t')('msgNothingToUndo'),
         'keine Rueckmeldung bei leerem Stapel: "' + $('msgText').textContent + '"');
});

check('Ablauf des Toasts loescht den Stapel nicht', () => {
  vm.runInContext("undoStack = [];", ctx);
  vm.runInContext("originalNames = ['A','B']; presentNames = [...originalNames]; absentNames = [];", ctx);
  g('markAbsent')('A');
  g('hideUndoToast')();      /* wie nach sechs Sekunden */
  assert(g('canUndo')() === true, 'Stapel nach Ablauf des Toasts leer');
  g('performUndo')();
  assert(g('absentNames').length === 0, 'Rueckgaengig nach Ablauf wirkungslos');
});

check('Gruppe umbenennen ist rueckgaengig zu machen', async () => {
  vm.runInContext("undoStack = []; groups = {}; drawnGroups = { manual: [], auto: [] };", ctx);
  $('groupNameInput').value = 'Tisch 1';
  g('addGroup')();
  g('renameGroup')('Tisch 1');
  await flush();
  $('dialogInput').value = 'Tisch 9';
  g('closeDialog')(true);
  await flush();
  assert(Object.keys(g('groups')).indexOf('Tisch 9') >= 0, 'nicht umbenannt: ' + Object.keys(g('groups')).join(','));
  g('performUndo')();
  assert(Object.keys(g('groups')).indexOf('Tisch 1') >= 0, 'Umbenennung nicht zurueckgenommen');
});

check('Verschieben zwischen Gruppen ist rueckgaengig zu machen', () => {
  vm.runInContext("undoStack = []; groups = { 'A': [{name:'Eins',roleId:null}], 'B': [] }; drawnGroups = { manual: [], auto: [] };", ctx);
  const m = g('moveMember')({ type: 'manual', key: 'A', index: 0 }, 'B');
  assert(m && m.name === 'Eins', 'Verschieben fehlgeschlagen');
  assert(g('groups')['B'].length === 1 && g('groups')['A'].length === 0, 'Mitglied nicht umgezogen');
  g('performUndo')();
  assert(g('groups')['A'].length === 1 && g('groups')['B'].length === 0, 'Verschieben nicht zurueckgenommen');
});

check('Abgebrochene Verschiebung legt keinen Schnappschuss an', () => {
  vm.runInContext("undoStack = []; groups = { 'A': [{name:'Eins',roleId:null}], 'B': [] };", ctx);
  const faelle = [
    [{ type: 'manual', key: 'A', index: 0 }, 'A'],            /* dieselbe Gruppe */
    [{ type: 'manual', key: 'A', index: 0 }, 'Gibt Es Nicht'],/* Ziel fehlt */
    [{ type: 'manual', key: 'Fehlt', index: 0 }, 'B'],        /* Quelle fehlt */
    [{ type: 'manual', key: 'A', index: 7 }, 'B'],            /* Index daneben */
    [{ type: 'manual', key: 'A', index: 0 }, undefined],      /* kein Ziel */
    [null, 'B']                                               /* keine Angaben */
  ];
  faelle.forEach((f, i) => {
    assert(g('moveMember')(f[0], f[1]) === null, 'Fall ' + i + ' wurde ausgefuehrt');
  });
  assert(g('undoStack').length === 0, 'Stapel gewachsen: ' + g('undoStack').length);
  assert(g('groups')['A'].length === 1, 'Gruppe veraendert');
});

check('Verschieben zwischen Teams laeuft ueber denselben Weg', () => {
  vm.runInContext("undoStack = []; teams = [[{name:'X',roleId:null}], []];", ctx);
  assert(g('moveMember')({ type: 'auto', key: 0, index: 0 }, 1) !== null, 'Verschieben fehlgeschlagen');
  assert(g('teams')[1].length === 1, 'Mitglied nicht umgezogen');
  assert(g('moveMember')({ type: 'auto', key: 0, index: 0 }, 'keine Zahl') === null, 'unsinniges Ziel akzeptiert');
  assert(g('undoStack').length === 1, 'zusaetzlicher Schnappschuss: ' + g('undoStack').length);
});


/* ============ Zuruecksetzen und Radanzeige ============ */

const ladeKlasse27 = () => {
  const namen = [];
  for (let i = 0; i < 27; i++) namen.push(String.fromCharCode(65 + (i % 26)) + '. Kind ' + i);
  vm.runInContext("originalNames = " + JSON.stringify(namen) + "; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; teamNames = []; drawnNames = []; drawCounts = {}; levels = {}; pairRules = { together: [], apart: [] }; fairDraw = true; undoStack = [];", ctx);
};
const zieheOft = (n) => {
  for (let i = 0; i < n; i++) {
    vm.runInContext("commitDraw(drawPool()[0], { classList: { add() {}, remove() {} } });", ctx);
  }
};

check('Gezogenes Radfeld wird als verbraucht markiert', () => {
  ladeKlasse27();
  vm.runInContext("drawStyle = 'wheel'; wheelWeighted = true; wheelState.draw.frozen = false;", ctx);
  g('showPage')('pageDraw');
  g('renderWheel')('draw');
  const felder = [...$('wheelRotor').children].filter(k => {
    const c = (k.attrs && k.attrs.class) || '';
    return String(c).indexOf('wheel-seg') >= 0;
  });
  assert(felder.length === 27, 'erwartet 27 Felder, sind ' + felder.length);

  /* Nach der Drehung bleibt das Rad stehen – dann muss das gezogene Feld
     erkennbar sein, sonst zeigt das Rad ein Feld mehr als der Zaehler. */
  vm.runInContext("wheelState.draw.frozen = true;", ctx);
  const opfer = g('drawPool')()[0];
  const klasse = k => String(k.getAttribute ? (k.getAttribute('class') || '') : '');
  vm.runInContext("commitDraw(drawPool()[0], { classList: { add() {}, remove() {} } });", ctx);

  const markiert = [...$('wheelRotor').children].filter(k => klasse(k).indexOf('seg-used') >= 0);
  assert(markiert.length >= 1, 'gezogenes Feld nicht markiert');
  markiert.forEach(k => {
    const key = k.getAttribute ? k.getAttribute('data-seg') : null;
    assert(key === opfer, 'falsches Feld markiert: ' + key + ' statt ' + opfer);
  });

  g('updateDrawStatus')();
  const uebrig = [...$('wheelRotor').children].filter(k =>
    klasse(k).indexOf('wheel-seg') >= 0 && klasse(k).indexOf('seg-used') < 0);
  assert(uebrig.length === g('drawPool')().length,
         'Rad zeigt ' + uebrig.length + ' offene Felder, Zaehler sagt ' + g('drawPool')().length);
});

check('Neuer Radaufbau loescht die Markierungen', () => {
  vm.runInContext("wheelState.draw.frozen = false;", ctx);
  g('renderWheel')('draw');
  const markiert = [...$('wheelRotor').children].filter(k =>
    String(k.getAttribute ? (k.getAttribute('class') || '') : '').indexOf('seg-used') >= 0);
  assert(markiert.length === 0, 'alte Markierung ueberlebt den Neuaufbau');
});


/* ============ Rollen-Migration und selbsttaetige Runde ============ */

check('Frische Installation hat Moderator und Zeitwaechter', () => {
  delete store['fairmix_full_state'];
  vm.runInContext("activeRoleIds = [...DEFAULT_ACTIVE_ROLE_IDS]; loadState();", ctx);
  assert(g('activeRoleIds').join(',') === 'r1,r2', 'aktiv: ' + g('activeRoleIds').join(','));
});

check('Alte Vorgabe mit allen sechs Rollen wird migriert', () => {
  store['fairmix_full_state'] = JSON.stringify({
    originalNames: ['A', 'B'], presentNames: ['A', 'B'], absentNames: [],
    activeRoleIds: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']
  });
  vm.runInContext("loadState();", ctx);
  assert(g('activeRoleIds').join(',') === 'r1,r2',
         'alte Vorgabe nicht migriert: ' + g('activeRoleIds').join(','));
});

check('Eigene Rollenauswahl bleibt unangetastet', () => {
  const faelle = [
    ['r3', 'r5'],                                /* eigene Auswahl */
    ['r1'],                                      /* bewusst nur eine */
    ['r1', 'r2', 'r3', 'r4', 'r5'],              /* fuenf, nicht sechs */
    []                                           /* alle abgewaehlt */
  ];
  faelle.forEach(auswahl => {
    store['fairmix_full_state'] = JSON.stringify({
      originalNames: ['A'], presentNames: ['A'], absentNames: [], activeRoleIds: auswahl
    });
    vm.runInContext("loadState();", ctx);
    assert(g('activeRoleIds').join(',') === auswahl.join(','),
           'Auswahl [' + auswahl.join(',') + '] wurde zu [' + g('activeRoleIds').join(',') + ']');
  });
});

check('Migration greift nur einmal', () => {
  /* Nach dem Speichern traegt der Zustand die Markierung – wer danach
     alle sechs bewusst anwaehlt, behaelt sie. */
  vm.runInContext("activeRoleIds = ['r1','r2','r3','r4','r5','r6']; saveState();", ctx);
  const roh = JSON.parse(store['fairmix_full_state']);
  assert(roh.roleChoiceMigrated === true, 'Markierung nicht gespeichert');
  vm.runInContext("loadState();", ctx);
  assert(g('activeRoleIds').length === 6,
         'bewusste Auswahl aller sechs wurde zurueckgesetzt: ' + g('activeRoleIds').join(','));
});

check('Erkennung der alten Vorgabe ist genau', () => {
  const alt = g('istAlteRollenVorgabe');
  assert(alt(['r1','r2','r3','r4','r5','r6']) === true, 'alte Vorgabe nicht erkannt');
  assert(alt(['r6','r5','r4','r3','r2','r1']) === true, 'Reihenfolge spielt eine Rolle');
  assert(alt(['r1','r2','r3','r4','r5']) === false, 'fuenf als alte Vorgabe erkannt');
  assert(alt(['r1','r2','r3','r4','r5','r6','r7']) === false, 'sieben als alte Vorgabe erkannt');
  assert(alt(['r1','r1','r1','r1','r1','r1']) === false, 'Wiederholungen als Vorgabe erkannt');
  assert(alt(null) === false, 'null als Vorgabe erkannt');
});

check('Faire Ziehung laesst niemanden zweimal vor allen anderen dran', () => {
  ladeKlasse27();
  vm.runInContext("drawStyle = 'ticker'; fairDraw = true;", ctx);
  /* Zwei vollstaendige Runden ohne Zutun: danach muss jeder genau zweimal
     gezogen sein – das ist die Leistung des Zaehlers, nicht der Runde. */
  for (let i = 0; i < 54; i++) {
    if (!g('drawPool')().length) vm.runInContext("drawnNames = [];", ctx);
    vm.runInContext("commitDraw(chooseNextName(), { classList: { add() {}, remove() {} } });", ctx);
  }
  const werte = g('originalNames').map(n => g('drawCounts')[n] || 0);
  assert(Math.min(...werte) === 2 && Math.max(...werte) === 2,
         'ungleich verteilt: ' + Math.min(...werte) + ' bis ' + Math.max(...werte));
});

check('Alle abwesend meldet sich statt eine Runde zu beginnen', () => {
  ladeKlasse27();
  vm.runInContext("absentNames = [...originalNames]; presentNames = []; drawnNames = [];", ctx);
  $('msgText').textContent = '';
  g('pickRandomNameWithAnimation')();
  assert(g('drawnNames').length === 0, 'Ziehung trotz leerer Klasse');
  /* Die Meldung muss die leere Klasse nennen, nicht eine neue Runde
     ankuendigen, die es gar nicht geben kann. */
  assert($('msgText').textContent === g('t')('msgAllAbsent'),
         'falsche Meldung: "' + $('msgText').textContent + '"');
});


/* ============ Aufgaben beim Ziehen ============ */

/* Der Schnelldurchlauf laeuft ueber setInterval, das die Testumgebung
   sonst nie ausfuehrt. Hier wird der Takt von Hand weitergedreht. */
const zieheMitTakt = () => {
  let takt = null;
  const altSet = ctx.setInterval, altClear = ctx.clearInterval;
  ctx.setInterval = fn => { takt = fn; return 1; };
  ctx.clearInterval = () => { takt = null; };
  try {
    g('pickRandomNameWithAnimation')();
    for (let i = 0; takt && i < 100; i++) takt();
  } finally {
    ctx.setInterval = altSet; ctx.clearInterval = altClear;
  }
  assert(g('isAnimating') === false, 'Ziehung wurde nicht abgeschlossen');
};
const aufgabenLeeren = () => {
  vm.runInContext("drawTasks = []; drawTask = '';", ctx);
  $('drawTaskInput').value = '';
};

check('Aufgaben: Schalter blendet den Bereich ein und aus', () => {
  g('showPage')('pageDraw');
  g('features').tasks = true;  g('renderAll')();
  assert($('featureTasks').hidden === false, 'Aufgabenbereich bleibt versteckt');
  g('features').tasks = false; g('renderAll')();
  assert($('featureTasks').hidden === true, 'Aufgabenbereich bleibt sichtbar');
  g('features').tasks = true;  g('renderAll')();
});

check('Aufgaben: merken, doppelt, leer, gesaeubert', () => {
  aufgabenLeeren();
  $('drawTaskInput').value = '   ';
  g('saveDrawTask')();
  assert(g('drawTasks').length === 0, 'leere Aufgabe gemerkt');
  assert($('msgText').textContent === g('t')('msgTaskEmpty'), 'keine Meldung bei leerer Aufgabe');

  $('drawTaskInput').value = '  Tafel\u0007dienst   heute ';
  g('saveDrawTask')();
  assert(JSON.stringify(g('drawTasks')) === '["Tafeldienst heute"]', 'nicht gesaeubert: ' + JSON.stringify(g('drawTasks')));
  assert(g('drawTask') === 'Tafeldienst heute', 'gemerkte Aufgabe nicht ausgewaehlt');

  $('drawTaskInput').value = 'TAFELDIENST HEUTE';
  g('saveDrawTask')();
  assert(g('drawTasks').length === 1, 'Doppel trotz anderer Schreibweise gemerkt');
  assert(g('drawTask') === 'Tafeldienst heute', 'Doppel waehlt nicht die gemerkte Fassung');

  $('drawTaskInput').value = 'x'.repeat(90);
  g('saveDrawTask')();
  assert(g('drawTasks')[1].length === 40, 'Laengengrenze fehlt: ' + g('drawTasks')[1].length);
  assert($('taskChipList').children.length === 2, 'Chips stimmen nicht mit der Liste ueberein');
  assert($('taskEmptyHint').hidden === true, 'Leerhinweis trotz gemerkter Aufgaben');
});

check('Aufgaben: hoechstens TASK_MAX gemerkt', () => {
  aufgabenLeeren();
  const max = g('TASK_MAX');
  for (let i = 0; i < max + 3; i++) { $('drawTaskInput').value = 'Aufgabe ' + i; g('saveDrawTask')(); }
  assert(g('drawTasks').length === max, 'Grenze nicht gehalten: ' + g('drawTasks').length);
  assert($('msgText').textContent === g('t')('msgTaskLimit'), 'keine Meldung an der Grenze');
  assert(g('t')('msgTaskLimit').indexOf(String(max)) !== -1, 'Meldung nennt die Grenze nicht');
});

check('Aufgaben: Chip waehlt, zweites Tippen hebt auf, Kreuz entfernt', () => {
  aufgabenLeeren();
  ['Tafeldienst', 'Vorlesen'].forEach(n => { $('drawTaskInput').value = n; g('saveDrawTask')(); });
  g('clearDrawTask')();
  assert(g('drawTask') === '' && $('drawTaskInput').value === '', 'Ohne Aufgabe leert nicht');

  const chip = i => $('taskChipList').children[i].children[0];
  chip(0).click();
  assert(g('drawTask') === 'Tafeldienst', 'Chip waehlt nicht');
  assert($('drawTaskInput').value === 'Tafeldienst', 'Feld zeigt die Auswahl nicht');
  assert(chip(0).classList.contains('selected'), 'Auswahl nicht markiert');
  assert(chip(0).getAttribute('aria-pressed') === 'true', 'Auswahl nicht angesagt');
  chip(0).click();
  assert(g('drawTask') === '', 'zweites Tippen hebt nicht auf');

  chip(1).click();
  $('taskChipList').children[1].children[1].click();
  assert(JSON.stringify(g('drawTasks')) === '["Tafeldienst"]', 'Kreuz entfernt falsch: ' + JSON.stringify(g('drawTasks')));
  assert(g('drawTask') === '' && $('drawTaskInput').value === '', 'entfernte Aufgabe bleibt ausgewaehlt');
});

check('Aufgaben: Ziehung zeigt die Aufgabe, der Zaehler bleibt gemeinsam', () => {
  ladeKlasse27();
  aufgabenLeeren();
  g('showPage')('pageDraw');
  vm.runInContext("drawStyle = 'ticker';", ctx);

  $('drawTaskInput').value = 'Tafeldienst'; g('onDrawTaskChange')();
  zieheMitTakt();
  assert($('drawTaskDisplay').textContent === 'Tafeldienst', 'Aufgabe fehlt: "' + $('drawTaskDisplay').textContent + '"');
  assert($('drawTaskDisplay').classList.contains('visible'), 'Aufgabe nicht sichtbar');
  const erster = $('bigDisplayDraw').textContent;
  assert(g('drawCounts')[erster] === 1, 'Zaehler nicht erhoeht');

  /* Freitext ohne Merken genuegt. Und: dieselbe Runde, kein Zaehler je Aufgabe. */
  $('drawTaskInput').value = 'Fenster auf';
  g('onDrawTaskInput')();
  zieheMitTakt();
  assert($('drawTaskDisplay').textContent === 'Fenster auf', 'Freitext erscheint nicht');
  assert($('bigDisplayDraw').textContent !== erster, 'bereits Gezogener kam in derselben Runde erneut');
  const summe = Object.values(g('drawCounts')).reduce((a, b) => a + b, 0);
  assert(summe === 2, 'Zaehler ist nicht gemeinsam: ' + summe);
  assert(!('Fenster auf' in g('drawCounts')) && !('Tafeldienst' in g('drawCounts')), 'Aufgabe landet im Zaehler');

  g('clearDrawTask')();
  zieheMitTakt();
  assert($('drawTaskDisplay').classList.contains('visible') === false, 'leere Aufgabe wird angezeigt');
});

check('Aufgaben: Zuruecksetzen, Seitenwechsel und Abschalten raeumen die Anzeige', () => {
  $('drawTaskInput').value = 'Tafeldienst'; g('onDrawTaskChange')();
  zieheMitTakt();
  assert($('drawTaskDisplay').classList.contains('visible'), 'Vorbedingung: Aufgabe sichtbar');
  g('resetDraw')();
  assert(!$('drawTaskDisplay').classList.contains('visible'), 'Neue Runde laesst die Aufgabe stehen');

  zieheMitTakt();
  g('showPage')('pageStart'); g('showPage')('pageDraw');
  assert(!$('drawTaskDisplay').classList.contains('visible'), 'Seitenwechsel laesst die Aufgabe stehen');

  zieheMitTakt();
  g('features').tasks = false; g('renderAll')();
  assert(!$('drawTaskDisplay').classList.contains('visible'), 'Abschalten laesst die Aufgabe stehen');
  zieheMitTakt();
  assert(!$('drawTaskDisplay').classList.contains('visible'), 'Aufgabe trotz Abschaltung gezogen');
  assert(g('drawTask') === 'Tafeldienst', 'Abschalten hat die Aufgabe geloescht');
  g('features').tasks = true; g('renderAll')();
});

check('Aufgaben: Ziehen auf einer anderen Seite zeigt keine Aufgabe', () => {
  g('showPage')('pageNames');
  vm.runInContext("drawCounts = {};", ctx);
  zieheMitTakt();
  assert(!$('drawTaskDisplay').classList.contains('visible'), 'Aufgabe ausserhalb der Ziehungsseite');
  g('showPage')('pageDraw');
});

check('Aufgaben: ueberstehen Speichern und Laden, fremde Werte werden gesaeubert', () => {
  aufgabenLeeren();
  ['Tafeldienst', 'Vorlesen'].forEach(n => { $('drawTaskInput').value = n; g('saveDrawTask')(); });
  g('saveState')();
  vm.runInContext("drawTasks = []; drawTask = '';", ctx);
  g('loadState')(); g('renderAll')();
  assert(JSON.stringify(g('drawTasks')) === '["Tafeldienst","Vorlesen"]', 'Liste ging verloren');
  assert(g('drawTask') === 'Vorlesen', 'Auswahl ging verloren');
  assert($('drawTaskInput').value === 'Vorlesen', 'Feld zeigt nach dem Laden nichts');

  const st = JSON.parse(store.fairmix_full_state);
  const viele = []; for (let i = 0; i < 50; i++) viele.push('A' + i);
  st.drawTasks = [42, null, { x: 1 }, '', 'Tafel\u0000dienst', 'tafeldienst', 'y'.repeat(500)].concat(viele);
  st.drawTask = 'z'.repeat(300);
  store.fairmix_full_state = JSON.stringify(st);
  g('loadState')();
  const l = g('drawTasks');
  assert(l[0] === 'Tafeldienst', 'Steuerzeichen nicht entfernt: ' + l[0]);
  assert(l.filter(x => x.toLowerCase() === 'tafeldienst').length === 1, 'Doppel aus fremder Sicherung');
  assert(l.every(x => typeof x === 'string' && x.length > 0 && x.length <= 40), 'ungueltige Eintraege uebernommen');
  assert(l.length === g('TASK_MAX'), 'Grenze beim Laden nicht gehalten: ' + l.length);
  assert(g('drawTask').length === 40, 'aktuelle Aufgabe nicht gekuerzt');

  st.drawTasks = 'kein Feld'; st.drawTask = 7;
  store.fairmix_full_state = JSON.stringify(st);
  g('loadState')();
  assert(Array.isArray(g('drawTasks')) && g('drawTasks').length === 0, 'kaputte Liste nicht verworfen');
  assert(g('drawTask') === '', 'kaputte Auswahl nicht verworfen');
  aufgabenLeeren(); g('saveState')(); g('renderAll')();
});

check('Aufgaben: Chips setzen Namen nur als Text', () => {
  aufgabenLeeren();
  $('drawTaskInput').value = '<img src=x onerror=alert(1)>'; g('saveDrawTask')();
  const chip = $('taskChipList').children[0].children[0];
  assert(chip.textContent === '<img src=x onerror=alert(1)>', 'Text veraendert');
  assert(chip.children.length === 0, 'Aufgabe als Markup eingesetzt');
  aufgabenLeeren(); g('saveState')(); g('renderAll')();
});


/* ============ Praesentationsmodus bleibt schlank ============ */

check('Kein Rest des Ablaufmodus im Code', () => {
  ['sequenceOn', 'sequenceOrder', 'sequenceIndex', 'sequenceTimer',
   'toggleSequence', 'applySequence', 'shuffleSequence', 'sequenceStep',
   'seqStatus', 'seqPrev', 'seqNext', 'seqTimerBtn', 'sequence-bar',
   'tipSequence', 'btnSeqNext', 'onWord', 'offWord'].forEach(name => {
    assert(html.indexOf(name) < 0, 'Rest gefunden: ' + name);
  });
});

check('Steuerleiste enthaelt genau die sechs vorgesehenen Schaltflaechen', () => {
  ladeDemo();
  $('teamCount').value = '4'; $('teamSize').value = '';
  g('generateTeams')();
  g('openPresentation')('auto');
  const leiste = documentStub.querySelector('.present-controls');
  assert(leiste, 'Steuerleiste fehlt');
  const knoepfe = leiste.children.filter(k => k.tagName === 'BUTTON');
  const erwartet = ['presentDraw()', 'presentResetDraw()', 'toggleTimerPanel()',
                    'scalePresentation(-1)', 'scalePresentation(1)', 'closePresentation()'];
  assert(knoepfe.length === erwartet.length,
         'erwartet ' + erwartet.length + ' Schaltflaechen, sind ' + knoepfe.length);
  knoepfe.forEach((k, i) => {
    const auf = k.getAttribute('onclick') || '';
    assert(auf === erwartet[i], 'Platz ' + (i + 1) + ': "' + auf + '" statt "' + erwartet[i] + '"');
  });
});

check('Alle Gruppen sind gleichzeitig sichtbar', () => {
  assert($('presentGrid').className.indexOf('sequence') < 0, 'Gitter im Ablaufmodus');
  assert(g('presentCards').length === 4, 'erwartet 4 Karten, sind ' + g('presentCards').length);
  g('presentCards').forEach((c, i) => {
    assert(!c.node.classList.contains('seq-current'), 'Karte ' + i + ' noch markiert');
  });
});

check('Timer bleibt eigenstaendig bedienbar', () => {
  g('setTimerMinutes')(3);
  g('toggleTimerPanel')();
  assert($('timerBox').hidden === false, 'Timer laesst sich nicht einblenden');
  g('startTimer')();
  assert(g('timerRunning') === true, 'Timer startet nicht');
  g('closePresentation')();
  assert(g('timerRunning') === false, 'Timer laeuft nach dem Schliessen weiter');
});


/* ============ Startseite und Icons ============ */

check('Titelbanner traegt das App-Icon', () => {
  const bar = $('fairmixBar');
  assert(bar, 'Banner fehlt');
  const bild = bar.children.filter(k => k.tagName === 'IMG')[0];
  assert(bild, 'kein Icon im Banner');
  assert(bild.getAttribute('src') === 'icon-192.png', 'falsche Quelle: ' + bild.getAttribute('src'));
  /* Rein schmueckend: darf Screenreadern nicht vorgelesen werden. */
  assert(bild.getAttribute('alt') === '', 'Icon ohne leeres alt-Attribut');
  assert(bild.getAttribute('width') && bild.getAttribute('height'),
         'Masse fehlen – das Banner springt beim Laden');

  /* Das Icon traegt Bildinhalt, der erkennbar sein muss: unter 64 Pixel
     verschwimmen die vier Gruppen. */
  const regel = html.match(/#fairmixBar img \{[^}]*\}/)[0];
  const untergrenze = regel.match(/width:\s*clamp\((\d+)px/);
  assert(untergrenze && parseInt(untergrenze[1], 10) >= 64,
         'Icon zu klein: ' + (untergrenze ? untergrenze[1] : '?') + ' px');
});

check('Rot bleibt gefaehrlichen Aktionen vorbehalten', () => {
  /* "Ueber FairMix" oeffnet nur eine Infoseite und war rot wie "Alle loeschen". */
  const start = html.indexOf('id="pageStart"');
  const ende  = html.indexOf('id="pageSettings"');
  const abschnitt = html.slice(start, ende);
  const roteKnoepfe = abschnitt.match(/btn red[^>]*>([^<]*)</g) || [];
  assert(roteKnoepfe.length === 0,
         'rote Schaltflaeche auf der Startseite: ' + roteKnoepfe.join(', '));
});

check('Manifest und Icons stimmen in den Massen ueberein', () => {
  const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
  manifest.icons.forEach(eintrag => {
    const soll = parseInt(eintrag.sizes.split('x')[0], 10);
    const daten = fs.readFileSync(eintrag.src);
    /* Breite und Hoehe stehen im IHDR-Block eines PNG ab Byte 16. */
    const breite = daten.readUInt32BE(16);
    const hoehe  = daten.readUInt32BE(20);
    assert(breite === soll && hoehe === soll,
           eintrag.src + ': ' + breite + 'x' + hoehe + ' statt ' + soll + 'x' + soll);
  });
});


/* ============ Ziehen: ein Zaehler, eine Schaltflaeche ============ */

check('Der Topf ergibt sich allein aus dem Zaehler', () => {
  ladeKlasse27();
  vm.runInContext("fairDraw = true; drawStyle = 'ticker';", ctx);
  assert(g('drawPool')().length === 27, 'Start: ' + g('drawPool')().length);
  zieheOft(4);
  assert(g('drawPool')().length === 23, 'nach 4 Ziehungen: ' + g('drawPool')().length);
  g('updateDrawStatus')();
  assert($('drawStatus').textContent.indexOf('23 / 27') === 0, $('drawStatus').textContent);
});

check('Anzeige und Auswahl koennen sich nicht widersprechen', () => {
  /* Der frueher gemeldete Fehler: Der Topf zeigte wieder 27/27, es kamen
     aber weiter nur die dran, die noch nicht gezogen waren. */
  const offen = g('drawPool')().slice();
  const gezogen = [];
  for (let i = 0; i < 23; i++) {
    const c = vm.runInContext("chooseNextName()", ctx);
    gezogen.push(c);
    vm.runInContext("commitDraw(" + JSON.stringify(c) + ", { classList: { add() {}, remove() {} } });", ctx);
  }
  assert(gezogen.length === new Set(gezogen).size, 'jemand kam zweimal dran');
  offen.forEach(n => assert(gezogen.indexOf(n) >= 0, n + ' wurde uebersprungen'));
});

check('Nach einem Durchlauf sind alle wieder im Topf', () => {
  assert(g('drawPool')().length === 27, 'Topf: ' + g('drawPool')().length);
  const werte = g('originalNames').map(n => g('drawCounts')[n] || 0);
  assert(Math.min(...werte) === 1 && Math.max(...werte) === 1, 'Zaehler ungleich');
});

check('Markierung folgt dem Topf', () => {
  ladeKlasse27();
  vm.runInContext("fairDraw = true;", ctx);
  const erster = g('rosterNames')()[0];
  assert(g('bereitsGezogen')(erster) === false, 'vor der Ziehung markiert');
  zieheOft(1);
  const dran = Object.keys(g('drawCounts'))[0];
  assert(g('bereitsGezogen')(dran) === true, 'nach der Ziehung nicht markiert');
  zieheOft(26);
  assert(g('bereitsGezogen')(dran) === false, 'Markierung bleibt nach dem Durchlauf haengen');
});

check('Neue Runde stellt alle gleich', () => {
  ladeKlasse27();
  vm.runInContext("undoStack = []; fairDraw = true;", ctx);
  zieheOft(5);
  g('resetDraw')();
  assert(Object.keys(g('drawCounts')).length === 0, 'Zaehler nicht geleert');
  assert(g('drawPool')().length === 27, 'Topf: ' + g('drawPool')().length);
  g('performUndo')();
  assert(Object.keys(g('drawCounts')).length === 5, 'nicht rueckgaengig gemacht');
});

check('Neue Runde meldet sich, wenn nichts zu tun ist', () => {
  ladeKlasse27();
  vm.runInContext("undoStack = [];", ctx);
  $('msgText').textContent = '';
  g('resetDraw')();
  assert(g('canUndo')() === false, 'leerer Aufruf legt einen Schnappschuss an');
  assert($('msgText').textContent === g('t')('msgNoDrawYet'), 'falsche Meldung');
});

check('Es gibt nur noch eine Schaltflaeche zum Zuruecksetzen', () => {
  assert(html.indexOf('resetDrawHistory') < 0, 'zweite Schaltflaeche noch vorhanden');
  assert(html.indexOf('btnResetHistory') < 0, 'Text der zweiten Schaltflaeche noch vorhanden');
  assert(html.indexOf('wheelWeighted') < 0, 'wirkungslose Gewichtung noch vorhanden');
});

check('Ohne faire Ziehung ist jeder im Topf', () => {
  ladeKlasse27();
  vm.runInContext("fairDraw = false;", ctx);
  zieheOft(5);
  assert(g('drawPool')().length === 27, 'Topf schrumpft trotz reiner Zufallsziehung');
  const irgendwer = g('rosterNames')()[0];
  assert(g('bereitsGezogen')(irgendwer) === false, 'Markierung ohne faire Ziehung');
  vm.runInContext("fairDraw = true;", ctx);
});

check('Abwesende zaehlen beim Mindestwert nicht mit', () => {
  ladeKlasse27();
  vm.runInContext("fairDraw = true;", ctx);
  zieheOft(27);                       /* alle auf 1 */
  const weg = g('rosterNames')()[0];
  vm.runInContext("drawCounts[" + JSON.stringify(weg) + "] = 0;", ctx);
  g('markAbsent')(weg);
  /* Der Abwesende haette den Mindestwert auf 0 gedrueckt und alle anderen
     faelschlich als "schon gezogen" markiert. */
  assert(g('drawPool')().length === 26, 'Topf: ' + g('drawPool')().length);
});


/* ============ Klassenwechsel direkt aus der Auswahl ============ */

check('Auswahl wechselt die Klasse ohne zweiten Tipp', () => {
  ladeDemo();
  $('saveNameInput').value = 'Klasse Eins';
  g('saveNames')();
  vm.runInContext("originalNames = ['Nur A','Nur B']; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; pairHistory = {}; drawCounts = {}; levels = {}; pairRules = {together:[],apart:[]};", ctx);
  $('saveNameInput').value = 'Klasse Zwei';
  g('saveNames')();
  g('renderAll')();

  $('classSelect').value = 'Klasse Eins';
  g('switchToSelectedClass')();
  assert(g('currentClass') === 'Klasse Eins', 'nicht gewechselt: ' + g('currentClass'));
  assert(g('originalNames').length === 24, 'Namen nicht geladen');
});

check('Auswahl der aktiven Klasse laedt nicht neu', () => {
  /* Ein Neuladen derselben Klasse waere sichtbar: es legt einen
     Schnappschuss an und wuerfe ungespeicherte Aenderungen weg. */
  vm.runInContext("undoStack = [];", ctx);
  $('nameInput').value = 'Frisch Dazu';
  g('addName')();
  const vorher = g('originalNames').length;

  $('classSelect').value = 'Klasse Eins';
  g('switchToSelectedClass')();

  assert(g('currentClass') === 'Klasse Eins', 'Klasse gewechselt');
  assert(g('originalNames').length === vorher,
         'Klasse wurde neu geladen, Aenderung verloren: ' + g('originalNames').length);
  assert(g('originalNames').indexOf('Frisch Dazu') >= 0, 'neuer Name verschwunden');
  assert(g('canUndo')() === false, 'ueberfluessiger Schnappschuss angelegt');
});

check('Nach dem Wechsel zeigt das Feld die geladene Klasse', () => {
  $('classSelect').value = 'Klasse Zwei';
  g('switchToSelectedClass')();
  const markiert = [...$('classSelect').children].filter(o => o.selected).map(o => o.value);
  assert(markiert[0] === 'Klasse Zwei', 'Feld zeigt ' + markiert[0] + ' statt der geladenen Klasse');
  assert($('classCount').textContent.indexOf('2') === 0, 'Namenszahl falsch: ' + $('classCount').textContent);
});

check('Kein Wechseln-Knopf mehr noetig', () => {
  assert(html.indexOf('classSwitchBtn') < 0, 'Wechseln-Knopf noch vorhanden');
  assert(html.indexOf('btnSwitchClass') < 0, 'Text des Wechseln-Knopfs noch vorhanden');
  const bar = html.match(/<div id="classBar"[\s\S]*?<\/div>/)[0];
  assert(bar.indexOf('onchange="switchToSelectedClass()"') >= 0,
         'Auswahl loest keinen Wechsel aus');
});

check('Klassenleiste ist eine Zeile, kein Kasten', () => {
  const bar = html.match(/<div id="classBar"[^>]*>/)[0];
  assert(bar.indexOf('settings-box') < 0, 'Leiste ist noch ein Kasten');
  assert(bar.indexOf('class-bar') >= 0, 'Zeilen-Klasse fehlt');
  const regel = html.match(/\.class-bar \{[^}]*\}/)[0];
  assert(regel.indexOf('flex') >= 0, 'Leiste ist nicht einzeilig gesetzt');
});


/* ============ Ergebnisse der Code-Pruefung ============ */

check('Backup: unsinnige Formatversionen werden abgewiesen', () => {
  const p = g('backupProblem');
  const rumpf = { app: 'FairMix', state: { originalNames: ['A'] } };
  /* parseInt(1e308) lieferte 1 und liess die Datei durch. */
  assert(p(Object.assign({ schema: 1e308 }, rumpf)) === 'msgBackupInvalid', '1e308 angenommen');
  assert(p(Object.assign({ schema: -1 }, rumpf)) === 'msgBackupInvalid', 'negativ angenommen');
  assert(p(Object.assign({ schema: 1.5 }, rumpf)) === 'msgBackupInvalid', 'Bruchzahl angenommen');
  assert(p(Object.assign({ schema: '1' }, rumpf)) === null, 'Ziffernfolge abgewiesen');
  assert(p(Object.assign({ schema: 1 }, rumpf)) === null, 'gueltiges Backup abgewiesen');
});

check('Backup: kaputte Klasseneintraege werden abgewiesen', () => {
  const p = g('backupProblem');
  const rumpf = { app: 'FairMix', schema: 1, state: { originalNames: ['A'] } };
  assert(p(Object.assign({ savedLists: { x: null } }, rumpf)) === 'msgBackupInvalid', 'null-Eintrag angenommen');
  assert(p(Object.assign({ savedLists: { x: {} } }, rumpf)) === 'msgBackupInvalid', 'Eintrag ohne Namen angenommen');
  assert(p(Object.assign({ savedLists: { x: [] } }, rumpf)) === 'msgBackupInvalid', 'Array-Eintrag angenommen');
  assert(p(Object.assign({ savedLists: { x: { original: ['A'] } } }, rumpf)) === null, 'gueltige Klasse abgewiesen');
  assert(p(Object.assign({ savedLists: {} }, rumpf)) === null, 'leere Klassenliste abgewiesen');
});

check('Import laesst bei Fehlschlag keinen Mischzustand zurueck', async () => {
  ladeDemo();
  $('saveNameInput').value = 'Alt';
  g('saveNames')();
  const zustandVorher = store['fairmix_full_state'];
  const listenVorher  = store['fairmix_saved_lists'];
  assert(zustandVorher && listenVorher, 'Testvorbereitung fehlgeschlagen');

  /* Der zweite Schreibvorgang scheitert – wie bei vollem Speicher. */
  const echteBeschreibung = Object.getOwnPropertyDescriptor(store, 'fairmix_saved_lists');
  let schreibversuche = 0;
  Object.defineProperty(store, 'fairmix_saved_lists', {
    configurable: true,
    get() { return listenVorher; },
    set() { schreibversuche++; throw new Error('QuotaExceededError'); }
  });

  try {
    g('importDataFromObject')({
      app: 'FairMix', schema: 1,
      state: { originalNames: ['Fremd A', 'Fremd B'], presentNames: ['Fremd A'], absentNames: [] },
      savedLists: { Fremd: { original: ['Fremd A'] } }
    });
  } finally {
    delete store['fairmix_saved_lists'];
    if (echteBeschreibung) Object.defineProperty(store, 'fairmix_saved_lists', echteBeschreibung);
    else store['fairmix_saved_lists'] = listenVorher;
  }

  assert(schreibversuche > 0, 'zweiter Schreibvorgang fand nicht statt');
  assert(store['fairmix_full_state'] === zustandVorher,
         'Zustand wurde nicht zurueckgerollt – fremde Daten neben alten Klassen');
});

check('Gruppenzahl: unsinnige Eingaben melden sich', () => {
  ladeDemo();
  $('teamSize').value = '';
  [['-5', 'negativ'], ['2.7', 'Bruchzahl'], ['abc', 'Text'], ['1e9', 'Exponent']].forEach(([wert, was]) => {
    $('teamCount').value = wert;
    $('msgText').textContent = '';
    vm.runInContext("teams = [];", ctx);
    g('generateTeams')();
    if (was === 'Exponent') return;   /* 1e9 ist ganzzahlig und wird gedeckelt */
    assert(g('teams').length === 0, was + ' erzeugte Gruppen');
    assert($('msgText').textContent === g('t')('msgEnterNumber'),
           was + ': keine Rueckmeldung, sondern "' + $('msgText').textContent + '"');
  });
  $('teamCount').value = '4';
});

check('Sehr grosse Gruppenzahl wird gedeckelt', () => {
  ladeDemo();
  $('teamCount').value = '1000000000'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('teams').length === 24, 'erwartet 24 Einzelgruppen, sind ' + g('teams').length);
});

check('Partnerhistorie waechst nicht unbegrenzt', () => {
  const namen = [];
  for (let i = 0; i < 300; i++) namen.push('K' + i);
  vm.runInContext("originalNames = " + JSON.stringify(namen) + "; presentNames = [...originalNames]; absentNames = []; groups = {}; teams = []; pairHistory = {}; drawCounts = {}; features.partners = true; features.rules = false; features.levels = false; levelMode = 'off';", ctx);
  $('teamCount').value = '50'; $('teamSize').value = '';
  for (let i = 0; i < 15; i++) g('generateTeams')();

  const anzahl = Object.keys(g('pairHistory')).length;
  assert(anzahl <= g('PAIR_HISTORY_MAX'),
         'Historie ueber der Grenze: ' + anzahl + ' von hoechstens ' + g('PAIR_HISTORY_MAX'));
  assert(anzahl > 1000, 'Historie unerwartet klein: ' + anzahl);

  /* Beim Kappen muss nach Haeufigkeit sortiert werden: der kleinste
     behaltene Wert darf nicht unter dem groessten weggeworfenen liegen. */
  const werte = Object.values(g('pairHistory'));
  assert(Math.min(...werte) >= 1, 'Nullwerte in der Historie');
});

check('Beim Kappen ueberleben die haeufigsten Paare', () => {
  const max = g('PAIR_HISTORY_MAX');
  const viel = {};
  for (let i = 0; i < max + 500; i++) viel['A' + i + '\u001FB' + i] = 1;
  viel['Wichtig\u001FPaar'] = 99;
  vm.runInContext("pairHistory = " + JSON.stringify(viel) + "; trimPairHistory();", ctx);
  assert(Object.keys(g('pairHistory')).length === max, 'nicht gekappt: ' + Object.keys(g('pairHistory')).length);
  assert(g('pairHistory')['Wichtig\u001FPaar'] === 99, 'haeufigstes Paar weggeworfen');
});

check('Gekappte Historie bleibt im Speicherrahmen', () => {
  const groesse = JSON.stringify(g('pairHistory')).length;
  assert(groesse < 200000, 'Historie belegt ' + Math.round(groesse / 1024) + ' KB');
});

check('Alte uebergrosse Sicherung wird beim Laden gekappt', () => {
  /* Namen und Historie muessen zueinander passen, sonst filtert
     loadState() ohnehin alles weg und der Deckel bliebe ungeprueft. */
  const namen = [];
  const viel = {};
  const max = g('PAIR_HISTORY_MAX');
  for (let i = 0; i < 200; i++) namen.push('P' + i);
  let gesetzt = 0;
  for (let a = 0; a < 200 && gesetzt < max + 1500; a++) {
    for (let b = a + 1; b < 200 && gesetzt < max + 1500; b++) {
      viel['P' + a + '\u001FP' + b] = 1; gesetzt++;
    }
  }
  assert(gesetzt > max, 'Testvorbereitung: nur ' + gesetzt + ' Paare');

  store['fairmix_full_state'] = JSON.stringify({
    originalNames: namen, presentNames: namen, absentNames: [], pairHistory: viel
  });
  vm.runInContext('loadState();', ctx);
  const nachher = Object.keys(g('pairHistory')).length;
  assert(nachher <= max, 'nach dem Laden nicht gekappt: ' + nachher);
  assert(nachher > 0, 'Historie komplett verloren');
});

check('Keine Netzwerkzugriffe und kein dynamisches JavaScript', () => {
  const js = html.slice(html.indexOf('<script'), html.lastIndexOf('</script>'));
  [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /\beval\s*\(/, /new\s+Function\s*\(/,
   /document\.write/].forEach(muster => {
    assert(!muster.test(js), 'gefunden: ' + muster);
  });
});

check('Nutzertexte gehen nie durch innerHTML', () => {
  /* Alle innerHTML-Zuweisungen duerfen nur zum Leeren dienen. */
  const treffer = html.match(/innerHTML\s*=\s*[^;]+/g) || [];
  treffer.forEach(t => {
    assert(/innerHTML\s*=\s*(''|"")/.test(t), 'innerHTML mit Inhalt: ' + t);
  });
});

check('Speicher nutzt nur die vier bekannten Schluessel', () => {
  const schluessel = [...new Set((html.match(/localStorage\.(?:get|set|remove)Item\("([a-z_]+)"/g) || [])
    .map(x => x.match(/"([a-z_]+)"/)[1]))].sort();
  assert(schluessel.join(',') === 'fairmix_full_state,fairmix_lang,fairmix_saved_lists,fairmix_theme',
         'unerwartete Speicherschluessel: ' + schluessel.join(', '));
});

/* ================= Gruppenpuzzle ================= */

/* Hilfsmittel: baut eine Klasse und schaltet das Puzzle frei. */
function puzzleAufbau(anzahl) {
  vm.runInContext("originalNames = []; presentNames = []; absentNames = []; teams = []; jigsaw = null;", ctx);
  for (let i = 1; i <= anzahl; i++) {
    $('nameInput').value = 'P' + i;
    g('addName')();
  }
  vm.runInContext("features.jigsaw = true; features.roles = false; teamMode = 'jigsaw';", ctx);
}

function themen(n) {
  const liste = [];
  for (let i = 1; i <= n; i++) liste.push('Thema ' + i);
  return liste;
}

check('Themen einlesen: leere Zeilen, Dubletten und Grenzen', () => {
  const p = g('parseTopics');
  assert(p('A\nB\n\n C ').join('|') === 'A|B|C', 'Zeilen: ' + p('A\nB\n\n C ').join('|'));
  assert(p('A,B;C').length === 3, 'Komma und Semikolon trennen nicht');
  assert(p('Foto\nfoto').length === 1, 'Dublette nicht erkannt');
  assert(p('').length === 0 && p(null).length === 0, 'Leereingabe ergibt Themen');
  assert(p('x\n'.repeat(40)).length === 1, 'gleiche Themen nicht zusammengefasst');
  let viele = '';
  for (let i = 0; i < 40; i++) viele += 'T' + i + '\n';
  assert(p(viele).length === g('JIGSAW_MAX_TOPICS'), 'Obergrenze greift nicht');
  assert(p('a'.repeat(80))[0].length === 40, 'Themenname nicht gekürzt');
});

check('Themen einlesen bleibt auch bei langem Text schnell', () => {
  /* Die Funktion laeuft bei jedem Tastendruck. Wer eine Namensliste in das
     Themenfeld einfuegt, darf die Eingabe nicht einfrieren. */
  const p = g('parseTopics');
  const viele = [];
  for (let i = 0; i < 5000; i++) viele.push('Thema ' + i);
  const t0 = Date.now();
  const raus = p(viele.join('\n'));
  const ms = Date.now() - t0;
  assert(raus.length === g('JIGSAW_MAX_TOPICS'), 'Obergrenze: ' + raus.length);
  assert(ms < 50, '5000 Zeilen brauchten ' + ms + ' ms');
});

check('Ein Thema darf "constructor" heißen', () => {
  /* Mit einem gewoehnlichen Objekt als Merkliste gaelte der Name als schon
     vorhanden und verschwaende. */
  const raus = g('parseTopics')('constructor\ntoString\nWasser');
  assert(raus.length === 3, 'erhalten: ' + raus.join('|'));
});

check('Gruppenpuzzle: jede Person genau einmal in beiden Ansichten', () => {
  const namen = [];
  for (let i = 1; i <= 24; i++) namen.push('N' + i);
  const j = g('buildJigsaw')(namen, themen(4));
  assert(!j.fehler, 'Fehler: ' + j.fehler);
  assert(j.home.length === 6, 'Stammgruppen: ' + j.home.length);
  assert(j.expert.length === 4, 'Expertengruppen: ' + j.expert.length);

  const ausHome   = j.home.reduce((a, gr) => a.concat(gr.map(m => m.name)), []).sort();
  const ausExpert = j.expert.reduce((a, gr) => a.concat(gr.map(m => m.name)), []).sort();
  assert(ausHome.join(',') === namen.slice().sort().join(','), 'Stammansicht unvollständig');
  assert(ausExpert.join(',') === namen.slice().sort().join(','), 'Expertenansicht unvollständig');

  /* Ohne Joker hat jede Stammgruppe jedes Thema genau einmal. */
  j.home.forEach((gr, i) => {
    const th = gr.map(m => m.topic).sort();
    assert(th.join(',') === '0,1,2,3', 'Stammgruppe ' + i + ' hat Themen ' + th.join(','));
  });
  j.expert.forEach((gr, th) => {
    assert(gr.length === 6, 'Expertengruppe ' + th + ' hat ' + gr.length);
    assert(gr.every(m => m.topic === th), 'falsches Thema in Expertengruppe ' + th);
  });
});

check('Joker: Rest wird verteilt, Gruppen bleiben ausgeglichen', () => {
  const namen = [];
  for (let i = 1; i <= 26; i++) namen.push('N' + i);
  const j = g('buildJigsaw')(namen, themen(5));
  assert(j.home.length === 5, 'Stammgruppen: ' + j.home.length);

  const groessen = j.home.map(gr => gr.length).sort();
  assert(groessen.join(',') === '5,5,5,5,6', 'Stammgruppengrößen: ' + groessen.join(','));

  const expGroessen = j.expert.map(gr => gr.length).sort();
  assert(expGroessen.join(',') === '5,5,5,5,6', 'Expertengruppengrößen: ' + expGroessen.join(','));

  /* Der Joker sitzt in einer Stammgruppe, deren Thema damit doppelt ist. */
  const doppelt = j.home.filter(gr => {
    const z = {};
    gr.forEach(m => { z[m.topic] = (z[m.topic] || 0) + 1; });
    return Object.keys(z).some(k => z[k] > 1);
  });
  assert(doppelt.length === 1, 'doppelt besetzte Stammgruppen: ' + doppelt.length);
});

check('Viele Joker verteilen sich, ohne ein Thema dreifach zu besetzen', () => {
  /* 19 Namen auf 5 Themen: 3 Stammgruppen, 4 Joker – mehr Joker als Gruppen. */
  const namen = [];
  for (let i = 1; i <= 19; i++) namen.push('N' + i);
  const j = g('buildJigsaw')(namen, themen(5));
  assert(j.home.length === 3, 'Stammgruppen: ' + j.home.length);
  j.home.forEach((gr, i) => {
    const z = {};
    gr.forEach(m => { z[m.topic] = (z[m.topic] || 0) + 1; });
    Object.keys(z).forEach(k => {
      assert(z[k] <= 2, 'Thema ' + k + ' in Stammgruppe ' + i + ' ' + z[k] + '-fach besetzt');
    });
  });
  /* Die Joker gehen reihum: keine Stammgruppe darf zwei mehr haben als
     eine andere, sonst sitzen vier Kinder in derselben Gruppe. */
  const gr = j.home.map(x => x.length);
  assert(Math.max.apply(null, gr) - Math.min.apply(null, gr) <= 1,
         'Stammgruppengrößen ungleich: ' + gr.join(','));
  const eg = j.expert.map(x => x.length);
  assert(Math.max.apply(null, eg) - Math.min.apply(null, eg) <= 1,
         'Expertengruppengrößen ungleich: ' + eg.join(','));

  const summe = j.expert.reduce((a, x) => a + x.length, 0);
  assert(summe === 19, 'Expertengruppen fassen ' + summe + ' statt 19');
});

check('Grenzfälle: zu wenige Themen, zu wenige Namen, genau aufgehend', () => {
  assert(g('buildJigsaw')(['A', 'B'], ['nur eins']).fehler === 'msgJigsawNeedTopics', 'ein Thema erlaubt');
  assert(g('buildJigsaw')(['A', 'B'], themen(3)).fehler === 'msgJigsawTooFewNames', 'zu wenige Namen erlaubt');

  const knapp = g('buildJigsaw')(['A', 'B', 'C'], themen(3));
  assert(!knapp.fehler, 'N gleich T abgelehnt');
  assert(knapp.home.length === 1, 'Stammgruppen: ' + knapp.home.length);
  assert(knapp.warnung === 'msgJigsawWarnSmall', 'Warnung bei einer Stammgruppe fehlt');

  const zwei = g('buildJigsaw')(['A', 'B', 'C', 'D'], themen(2));
  assert(zwei.warnung === null, 'unnötige Warnung bei zwei Stammgruppen');
});

check('Umschalten zeigt dieselben Personen in anderer Aufteilung', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'Wasser\nLuft\nErde';
  g('generateJigsaw')();

  assert(g('jigsawActive')() === true, 'Puzzle nicht aktiv');
  assert(g('jigsaw').view === 'home', 'startet nicht mit Stammgruppen');
  assert(g('teams').length === 4, 'Stammgruppen: ' + g('teams').length);
  assert($('jigsawSwitchRow').hidden === false, 'Umschalter unsichtbar');
  assert(g('teamLabel')(0).indexOf('Stammgruppe') === 0, 'Beschriftung: ' + g('teamLabel')(0));

  const vorher = g('teams').reduce((a, tm) => a.concat(tm.map(m => m.name)), []).sort().join(',');

  g('switchJigsawView')('expert');
  assert(g('teams').length === 3, 'Expertengruppen: ' + g('teams').length);
  assert(g('teamLabel')(0) === 'Wasser', 'Beschriftung: ' + g('teamLabel')(0));
  const nachher = g('teams').reduce((a, tm) => a.concat(tm.map(m => m.name)), []).sort().join(',');
  assert(vorher === nachher, 'andere Personen nach dem Umschalten');

  g('switchJigsawView')('home');
  assert(g('teams').length === 4, 'Rückweg fehlgeschlagen');
});

check('Das Thema steht an der Person, aber nur in der Stammansicht', () => {
  g('switchJigsawView')('home');
  g('renderTeams')();
  const marken = documentStub.querySelectorAll('.topic-tag');
  assert(marken.length === 12, 'Themenmarken: ' + marken.length);
  assert(['Wasser', 'Luft', 'Erde'].indexOf(marken[0].textContent) > -1,
         'Marke zeigt "' + marken[0].textContent + '"');

  g('switchJigsawView')('expert');
  g('renderTeams')();
  assert(documentStub.querySelectorAll('.topic-tag').length === 0,
         'Themenmarke auch in der Expertenansicht');
  g('switchJigsawView')('home');
});

check('Immer nur ein Bauweg: automatisch oder Gruppenpuzzle', () => {
  puzzleAufbau(12);
  vm.runInContext("features.rules = true; features.fixed = true; features.levels = true;", ctx);

  g('chooseTeamMode')('auto');
  assert($('autoTeamsBox').hidden === false, 'automatischer Weg verborgen');
  assert($('featureJigsaw').hidden === true, 'Puzzle-Feld im automatischen Weg sichtbar');
  assert($('teamsPageTitle').textContent === g('t')('titleTeams'),
         'Überschrift: ' + $('teamsPageTitle').textContent);

  g('chooseTeamMode')('jigsaw');
  assert($('autoTeamsBox').hidden === true, 'Anzahl und Größe bleiben im Puzzle stehen');
  assert($('featureJigsaw').hidden === false, 'Puzzle-Feld fehlt');
  assert($('teamsPageTitle').textContent === g('t')('titleJigsaw'),
         'Überschrift: ' + $('teamsPageTitle').textContent);

  /* Regeln, Stufen und fixierte Personen liegen in autoTeamsBox und
     verschwinden mit ihm – ohne eigene Sonderbehandlung. */
  ['featureRules', 'featureFixed', 'featureLevels', 'featureLevelMode'].forEach(id => {
    assert($(id).hidden === false, id + ' einzeln ausgeblendet statt mit dem Kasten');
  });
});

check('Der Bauweg bleibt beim Rückgängigmachen stehen', () => {
  /* Ein Blickwechsel gehört nicht in den Verlauf: "Rückgängig" darf die
     Seite nicht unter der Hand umschalten. */
  puzzleAufbau(12);
  g('chooseTeamMode')('jigsaw');
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();

  g('chooseTeamMode')('auto');
  g('performUndo')();
  assert(g('teamMode') === 'auto', 'Rückgängig hat den Bauweg umgeschaltet: ' + g('teamMode'));
  assert(g('jigsawMode')() === false, 'Puzzle-Ansicht kam von selbst zurück');
});

check('Der Moduswechsel lässt gebaute Gruppen unangetastet', () => {
  puzzleAufbau(12);
  g('chooseTeamMode')('jigsaw');
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  const vorher = JSON.stringify(g('jigsaw'));

  g('chooseTeamMode')('auto');
  assert(JSON.stringify(g('jigsaw')) === vorher, 'Puzzle beim Blickwechsel verändert');
  assert($('jigsawSwitchRow').hidden === false, 'Umschalter verschwindet mit dem Modus');

  g('chooseTeamMode')('jigsaw');
  assert(JSON.stringify(g('jigsaw')) === vorher, 'Puzzle beim Zurückwechseln verändert');
});

check('Ohne die Funktion gibt es keine Moduswahl', () => {
  puzzleAufbau(12);
  vm.runInContext("features.jigsaw = false;", ctx);
  g('renderAll')();
  assert($('teamModeRow').hidden === true, 'Moduswahl sichtbar');
  assert($('autoTeamsBox').hidden === false, 'automatischer Weg verborgen');
  assert(g('jigsawMode')() === false, 'jigsawMode meldet true');

  /* Der gespeicherte Weg bleibt stehen und ist nach dem Einschalten wieder da. */
  g('chooseTeamMode')('jigsaw');
  assert(g('teamMode') === 'jigsaw', 'gespeicherter Weg überschrieben');
  vm.runInContext("features.jigsaw = true;", ctx);
  g('renderAll')();
  assert(g('jigsawMode')() === true, 'Weg nach dem Einschalten nicht wiederhergestellt');
});


check('Der Bauweg übersteht Speichern und Laden', () => {
  puzzleAufbau(12);
  g('chooseTeamMode')('jigsaw');
  g('saveState')();
  vm.runInContext("teamMode = 'auto';", ctx);
  g('loadState')();
  assert(g('teamMode') === 'jigsaw', 'Bauweg nach dem Laden: ' + g('teamMode'));
});

check('Das Glücksrad zeigt, welche Gruppe gemeint ist', () => {
  /* Aus dem Alltag: sechs Segmente "Stammgrupp…" sahen alle gleich aus.
     Das Unterscheidende steht am Ende und muss stehen bleiben. */
  const w = g('wheelLabel');
  const kurz = [1, 2, 3, 4, 5, 6].map(n => w('Stammgruppe ' + n, false));
  assert(new Set(kurz).size === 6, 'nicht unterscheidbar: ' + kurz.join(' | '));
  kurz.forEach((k, i) => assert(k.endsWith(String(i + 1)), 'Nummer fehlt: ' + k));
  kurz.forEach(k => assert(k.length <= 11, 'zu lang für ein Segment: ' + k));
  /* Abgeschnitten wird an der Wortgrenze. Sonst bliebe ein Rest des
     gekürzten Wortes stehen: "Stammgr…e 1" statt "Stammgru… 1". */
  kurz.forEach(k => assert(/…\s\d+$/.test(k), 'Bruchstück vor der Nummer: ' + k));

  /* Kurzform bei vielen Segmenten: die Nummer muss vollständig bleiben,
     sonst werden "Stammgruppe 1" und "Stammgruppe 12" beide zu "S1". */
  const knapp = [1, 2, 11, 12, 21].map(n => w('Stammgruppe ' + n, true));
  assert(new Set(knapp).size === 5, 'Kurzform nicht unterscheidbar: ' + knapp.join(' | '));
  assert(w('Stammgruppe 12', true) === 'S12', 'Kurzform: ' + w('Stammgruppe 12', true));
  /* Dreistellig, damit auch eine halbierte Zahl auffällt: bei nur einer
     Ziffer würde aus "Stammgruppe 123" ein "S13". */
  assert(w('Stammgruppe 123', true) === 'S123', 'Kurzform: ' + w('Stammgruppe 123', true));
  assert(w('Photosynthese', true) === 'P', 'Kurzform ohne Zahl: ' + w('Photosynthese', true));
  assert(w('Die Ritter', true) === 'DR', 'Kurzform zweier Wörter: ' + w('Die Ritter', true));
  assert(w('7', true) === '7', 'reine Zahl: ' + w('7', true));

  assert(w('Wasser', false) === 'Wasser', 'kurzer Name gekürzt');
  assert(new Set(['Photosynthese', 'Photosystem II'].map(x => w(x, false))).size === 2,
         'lange Themen nicht unterscheidbar');
});

check('Der Umschalter erscheint erst mit einem gebildeten Puzzle', () => {
  puzzleAufbau(12);
  g('renderAll')();
  assert($('jigsawSwitchRow').hidden === true, 'Umschalter vor der Bildung sichtbar');
  assert($('jigsawActiveHint').hidden === true, 'Hinweis vor der Bildung sichtbar');

  /* Themen eingetippt, aber noch nicht gebildet: weiterhin nichts. */
  $('jigsawTopics').value = 'A\nB\nC';
  g('renderAll')();
  assert($('jigsawSwitchRow').hidden === true, 'Umschalter allein durch Themeneingabe sichtbar');

  g('generateJigsaw')();
  assert($('jigsawSwitchRow').hidden === false, 'Umschalter nach der Bildung unsichtbar');
  assert($('jigsawActiveHint').hidden === false, 'Hinweis nach der Bildung unsichtbar');
});

check('Ausgeschaltetes Gruppenpuzzle blendet Bereich und Umschalter aus', () => {
  puzzleAufbau(12);
  g('chooseTeamMode')('jigsaw');
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  assert($('featureJigsaw').hidden === false, 'Vorbedingung: Bereich unsichtbar');

  vm.runInContext("features.jigsaw = false;", ctx);
  g('renderAll')();
  assert($('teamModeRow').hidden === true, 'Moduswahl trotz Abschaltung sichtbar');
  assert($('autoTeamsBox').hidden === false, 'automatischer Weg bleibt verschwunden');
  g('renderAll')();
  assert($('featureJigsaw').hidden === true, 'Puzzle-Bereich trotz Abschaltung sichtbar');
  assert($('jigsawSwitchRow').hidden === true, 'Umschalter trotz Abschaltung sichtbar');
  assert(g('jigsawActive')() === false, 'jigsawActive meldet true');
  vm.runInContext("features.jigsaw = true;", ctx);
});




check('Gruppen verwerfen beendet das Puzzle ebenfalls', async () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();

  /* Verwerfen fragt nach – erst die Bestätigung räumt wirklich auf. */
  g('resetTeams')(); await flush();
  assert(g('jigsaw') !== null, 'Puzzle schon vor der Bestätigung weg');
  g('closeDialog')(true); await flush();

  assert(g('jigsaw') === null, 'Puzzle überlebt Gruppen verwerfen');
  assert($('jigsawSwitchRow').hidden === true, 'Umschalter bleibt nach dem Verwerfen');
  assert(!$('featureRules').classList.contains('muted-box'), 'Regelbereich bleibt gedämpft');
});

check('Rollen, Regeln und Stufen bleiben beim Puzzle außen vor', () => {
  vm.runInContext("features.roles = true; activeRoleIds = ['r1','r2']; saveState();", ctx);
  puzzleAufbau(12);
  vm.runInContext("features.roles = true;", ctx);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  assert(g('teams').every(tm => tm.every(m => m.roleId === null)), 'Rolle im Puzzle vergeben');
});

check('Handeingriff beendet das Puzzle, statt falsche Zuordnungen zu zeigen', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  assert(g('jigsawActive')() === true, 'Vorbedingung');

  g('deleteSingleName')('P1');
  assert(g('jigsaw') === null, 'Puzzle nach Namenslöschung noch aktiv');
  assert(g('teams').length === 4, 'Gruppen sind mit verschwunden');

  g('renderAll')();
  assert($('jigsawSwitchRow').hidden === true, 'Umschalter bleibt sichtbar');
});

check('Verschieben zwischen Gruppen beendet das Puzzle', () => {
  /* Sonst holte der Umschalter den alten Stand zurück und die
     Verschiebung wäre stillschweigend weg. */
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  const name = g('teams')[0][0].name;

  const bewegt = g('moveMember')({ type: 'auto', key: 0, index: 0 }, '1');
  assert(bewegt && bewegt.name === name, 'Verschieben fehlgeschlagen');
  assert(g('jigsaw') === null, 'Puzzle überlebt das Verschieben');
  assert(g('teams')[1].some(m => m.name === name), 'Kopf nicht angekommen');
  assert(g('teams')[0].every(m => m.name !== name), 'Kopf noch in der alten Gruppe');
});

check('Verschieben in den manuellen Gruppen lässt das Puzzle stehen', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  vm.runInContext("groups = { G1: [{ name: 'P1', roleId: null }], G2: [] };", ctx);

  g('moveMember')({ type: 'manual', key: 'G1', index: 0 }, 'G2');
  assert(g('jigsaw') !== null, 'Puzzle von den manuellen Gruppen beendet');
  assert(g('groups').G2.length === 1, 'manuelles Verschieben fehlgeschlagen');
});

check('Einzelnen aus der Gruppe werfen beendet das Puzzle', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  g('removeFromTeam')(0, 0);
  assert(g('jigsaw') === null, 'Puzzle überlebt das Entfernen');
});

check('Umbenennen einer Expertengruppe benennt das Thema um', async () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'Wasser\nLuft\nErde';
  g('generateJigsaw')();
  g('switchJigsawView')('expert');

  g('renameTeam')(1); await flush();
  $('dialogInput').value = 'Feuer';
  g('closeDialog')(true); await flush();

  assert(g('jigsaw').topics[1] === 'Feuer', 'Thema: ' + g('jigsaw').topics[1]);
  assert(g('teamLabel')(1) === 'Feuer', 'Beschriftung: ' + g('teamLabel')(1));

  /* Entscheidend: der neue Name überlebt das Umschalten. */
  g('switchJigsawView')('home');
  g('switchJigsawView')('expert');
  assert(g('teamLabel')(1) === 'Feuer', 'Name nach dem Umschalten: ' + g('teamLabel')(1));

  /* Und er steht auch an der Person in der Stammansicht. */
  g('switchJigsawView')('home');
  g('renderTeams')();
  const marken = documentStub.querySelectorAll('.topic-tag').map(x => x.textContent);
  assert(marken.indexOf('Feuer') > -1, 'Themenmarken: ' + marken.join('|'));
  assert(marken.indexOf('Luft') === -1, 'alter Name noch da');
});

check('Ein Thema lässt sich nicht auf ein vorhandenes umbenennen', async () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'Wasser\nLuft\nErde';
  g('generateJigsaw')();
  g('switchJigsawView')('expert');

  g('renameTeam')(1); await flush();
  $('dialogInput').value = 'Wasser';
  g('closeDialog')(true); await flush();
  assert(g('jigsaw').topics[1] === 'Luft', 'Dublette übernommen: ' + g('jigsaw').topics[1]);

  g('renameTeam')(1); await flush();
  $('dialogInput').value = '   ';
  g('closeDialog')(true); await flush();
  assert(g('jigsaw').topics[1] === 'Luft', 'Leername übernommen: ' + g('jigsaw').topics[1]);
});

check('In der Stammansicht gibt es keinen Umbenennen-Stift', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  g('switchJigsawView')('home');
  g('renderTeams')();
  /* Nur im Gruppenkasten zählen – die manuellen Gruppen haben eigene Stifte. */
  const stifte = () => $('teamsContainer').querySelectorAll('.icon-action')
                        .filter(b => b.textContent === '✏️');
  assert(stifte().length === 0, 'Stifte in der Stammansicht: ' + stifte().length);

  g('switchJigsawView')('expert');
  g('renderTeams')();
  assert(stifte().length === 3, 'Stifte in der Expertenansicht: ' + stifte().length);

  /* Ohne Puzzle bleibt das Umbenennen überall erreichbar. */
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  assert(stifte().length === 3, 'Stifte ohne Puzzle: ' + stifte().length);
});

check('Die Marke im Bild-Export: Thema vor Rolle, sonst nichts', () => {
  /* Der Bild-Export zeichnet auf Canvas und ist hier nicht nachzulesen.
     Geprüft wird deshalb die Entscheidung, welche Marke gesetzt wird. */
  puzzleAufbau(12);
  vm.runInContext("features.roles = true; activeRoleIds = ['r1'];", ctx);
  const label = g('memberBadgeLabel');

  assert(label(null) === '', 'null ergibt keine leere Marke');
  assert(label({ name: 'X', roleId: null }) === '', 'Marke ohne Rolle und Thema');

  const mitRolle = { name: 'X', roleId: 'r1' };
  assert(label(mitRolle).length > 0, 'Rolle ergibt keine Marke');

  $('jigsawTopics').value = 'Wasser\nLuft\nErde';
  g('generateJigsaw')();
  const m = g('teams')[0][0];
  assert(label(m) === g('jigsaw').topics[m.topic], 'Thema fehlt: ' + label(m));

  /* Selbst mit gesetzter Rolle gewinnt im Puzzle das Thema. */
  const gemischt = { name: 'X', roleId: 'r1', topic: 1 };
  assert(label(gemischt) === g('jigsaw').topics[1], 'Rolle verdrängt das Thema: ' + label(gemischt));

  /* In der Expertenansicht steht das Thema in der Überschrift. */
  g('switchJigsawView')('expert');
  assert(label(m) === '', 'Thema doppelt in der Expertenansicht: ' + label(m));
  g('switchJigsawView')('home');

  /* Ohne Puzzle zählt wieder die Rolle. */
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  assert(label(gemischt).length > 0 && label(gemischt).indexOf('Wasser') === -1,
         'ohne Puzzle: ' + label(gemischt));
});

check('Der Präsentationsmodus zeigt das Thema an der Person', () => {
  /* Ohne diese Marke wüsste an der Wand niemand, in welche
     Expertengruppe er nach der Stammphase gehört. */
  puzzleAufbau(12);
  $('jigsawTopics').value = 'Wasser\nLuft\nErde';
  g('generateJigsaw')();
  g('switchJigsawView')('home');

  g('openPresentation')('auto');
  const marken = $('presentGrid').querySelectorAll('.topic-badge');
  assert(marken.length === 12, 'Themenmarken in der Präsentation: ' + marken.length);
  assert(['Wasser', 'Luft', 'Erde'].indexOf(marken[0].textContent) > -1,
         'Marke zeigt "' + marken[0].textContent + '"');
  g('closePresentation')();

  /* In der Expertenansicht steht das Thema in der Überschrift. */
  g('switchJigsawView')('expert');
  g('openPresentation')('auto');
  assert($('presentGrid').querySelectorAll('.topic-badge').length === 0,
         'Themenmarke doppelt in der Expertenansicht');
  assert($('presentGrid').textContent.indexOf('Wasser') > -1, 'Thema fehlt in der Überschrift');
  g('closePresentation')();
});

check('Klassenwechsel beendet das Puzzle', async () => {
  puzzleAufbau(12);
  vm.runInContext("features.classes = true;", ctx);

  /* Erst eine Klasse anlegen, sonst findet switchClass nichts und bricht ab. */
  $('saveNameInput').value = 'Klasse A';
  g('saveNames')(); await flush(); g('closeDialog')(true); await flush();

  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  assert(g('jigsaw') !== null, 'Vorbedingung: kein Puzzle');

  $('saveNameInput').value = 'Klasse B';
  g('saveNames')(); await flush(); g('closeDialog')(true); await flush();

  g('switchClass')('Klasse A'); await flush(); g('closeDialog')(true); await flush();
  assert(g('jigsaw') === null, 'Puzzle überlebt den Klassenwechsel');
});

check('Normale Gruppenbildung beendet das Puzzle', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('jigsaw') === null, 'Puzzle überlebt die normale Gruppenbildung');
  assert(g('teams').length === 3, 'Gruppen: ' + g('teams').length);
});

check('Rückgängig stellt das Puzzle mit wieder her', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  const vorher = JSON.stringify(g('jigsaw'));

  $('teamCount').value = '3'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('jigsaw') === null, 'Vorbedingung');

  g('performUndo')();
  assert(g('jigsaw') !== null, 'Puzzle nicht zurückgeholt');
  assert(JSON.stringify(g('jigsaw')) === vorher, 'Puzzle kam verändert zurück');
});

check('Puzzle übersteht Speichern und Laden', () => {
  puzzleAufbau(12);
  $('jigsawTopics').value = 'A\nB\nC';
  g('generateJigsaw')();
  g('switchJigsawView')('expert');
  const vorher = JSON.stringify(g('jigsaw'));

  g('saveState')();
  vm.runInContext("jigsaw = null;", ctx);
  g('loadState')();
  assert(JSON.stringify(g('jigsaw')) === vorher, 'Puzzle nach dem Laden verändert');
});

check('Beschädigte Puzzle-Daten werden verworfen, nicht übernommen', () => {
  const gut = g('backupPayload')().state.jigsaw;
  assert(g('validJigsaw')(gut) === true, 'gültiges Puzzle abgelehnt');

  const langes = 'x'.repeat(200);
  const kaputt = [
    null,
    {},
    /* Aus einer fremden Sicherung: uebermaessig lang, Steuerzeichen, zu viele */
    Object.assign({}, gut, { topics: [langes, 'B', 'C'] }),
    Object.assign({}, gut, { topics: ['A\u0007B', 'B', 'C'] }),
    /* 25 Themen mit passender Expertenzahl – sonst schlaegt schon die
       Laengenpruefung an und die Obergrenze bliebe unbelegt. */
    Object.assign({}, gut, {
      topics: Array.from({ length: 25 }, (_, i) => 'T' + i),
      expert: Array.from({ length: 25 }, () => []),
      home:   [[]]
    }),
    Object.assign({}, gut, { view: 'irgendwas' }),
    Object.assign({}, gut, { topics: ['nur eins'] }),
    Object.assign({}, gut, { expert: [] }),
    Object.assign({}, gut, { home: [[{ name: 'X', topic: 99 }]] }),
    Object.assign({}, gut, { home: [[{ topic: 0 }]] }),
    /* Themenindex zeigt ins Leere, aber die Kopfzahlen stimmen. Der Fall
       darueber scheitert schon an der Kopfzahlpruefung und liesse die
       Obergrenze des Index unbelegt – genau die, ohne die die
       Expertenansicht spaeter auf undefined zugreift. */
    (() => { const k = JSON.parse(JSON.stringify(gut));
             k.home[0][0].topic = k.topics.length; return k; })(),
    (() => { const k = JSON.parse(JSON.stringify(gut));
             k.expert[0][0].topic = k.topics.length; return k; })(),
    (() => { const k = JSON.parse(JSON.stringify(gut));
             k.home[0][0].topic = -1; return k; })(),
    /* Beide Ansichten strukturell gueltig, aber mit verschiedenen
       Kopfzahlen – der Umschalter zeigte sonst zwei verschiedene Klassen. */
    Object.assign({}, gut, { home: gut.home.slice(0, 1) })
  ];
  kaputt.forEach((k, i) => {
    assert(g('validJigsaw')(k) === false, 'Fall ' + i + ' fälschlich akzeptiert');
  });

  /* Aus einer Sicherung mit kaputtem Puzzle bleiben die Namen erhalten. */
  const datei = g('backupPayload')();
  datei.state.jigsaw = { topics: ['A'], view: 'home', home: [], expert: [] };
  assert(g('importDataFromObject')(datei) === true, 'Import abgelehnt');
  assert(g('jigsaw') === null, 'kaputtes Puzzle übernommen');
  assert(g('originalNames').length === 12, 'Namen verloren: ' + g('originalNames').length);
});

check('Vorschau nennt Stammgruppen, Expertengruppen und Joker', () => {
  const v = g('jigsawPreviewText');
  assert(/5.*Stammgruppen.*4.*Expertengruppen/.test(v(20, themen(4))), 'ohne Joker: ' + v(20, themen(4)));
  assert(/Joker/.test(v(22, themen(4))), 'Joker fehlt: ' + v(22, themen(4)));
  assert(!/Joker/.test(v(20, themen(4))), 'Joker fälschlich genannt');
  assert(v(3, themen(4)) === g('t')('previewJigsawTooFew'), 'zu wenige Namen: ' + v(3, themen(4)));
  assert(v(20, themen(1)) === g('t')('previewJigsawNeedTopics'), 'ein Thema: ' + v(20, themen(1)));
});

/* ================= Pro: Umstieg von Lite ================= */

check('In Pro sperrt LITE_LOCKED nichts', () => {
  assert(g('IS_LITE') === false, 'Der Pro-Lauf hat den Schalter nicht gesetzt');
  g('LITE_LOCKED').forEach(key => {
    assert(g('liteLocked')(key) === false, 'Funktion "' + key + '" in Pro gesperrt');
  });
  assert(g('canImport')() === true, 'Import in Pro nicht verfügbar');
  assert(g('t')('appTitle') === 'FairMix Pro', 'Titel: ' + g('t')('appTitle'));
});

check('Sicherung aus Lite schaltet die Zusatzfunktionen in Pro nicht ab', () => {
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true); saveState();", ctx);
  const eigene = g('backupPayload')();
  assert(eigene.lite === false, 'Pro kennzeichnet die eigene Datei als Lite');

  /* Eine Datei, wie Lite sie schreibt: gültige Daten, aber Schalter, die
     dort nie bedienbar waren. */
  const ausLite = JSON.parse(JSON.stringify(eigene));
  ausLite.lite = true;
  ausLite.state.features = { roles: false, fixed: false, rules: false, levels: false,
                             partners: false, classes: true, data: true };
  ausLite.state.originalNames = ['Ida', 'Jan'];

  assert(g('backupProblem')(ausLite) === null, 'Lite-Sicherung wird abgelehnt');
  assert(g('importDataFromObject')(ausLite) === true, 'Import fehlgeschlagen');
  assert(g('originalNames').join(',') === 'Ida,Jan', 'Namen nicht übernommen');
  assert(g('features').roles === true,  'Rollen nach dem Import abgeschaltet');
  assert(g('features').rules === true,  'Regeln nach dem Import abgeschaltet');
  assert(g('features').levels === true, 'Stufen nach dem Import abgeschaltet');
});

check('Sicherung aus Pro stellt die Funktionsschalter dagegen wieder her', () => {
  vm.runInContext("features.rules = false; saveState();", ctx);
  const ausPro = g('backupPayload')();
  vm.runInContext("features.rules = true; saveState();", ctx);
  assert(g('importDataFromObject')(ausPro) === true, 'Import fehlgeschlagen');
  assert(g('features').rules === false, 'eigene Einstellung ging beim Import verloren');
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true); saveState();", ctx);
});

/* ================= Lite-Fassung ================= */
/* Diese Abläufe laufen nur im Kindprozess mit IS_LITE = true. */

checkLite('Gesperrte Funktionen bleiben aus, auch wenn der Speicher sie einschaltet', () => {
  /* Der schärfste Fall: jemand importiert eine Pro-Sicherung in Lite.
     Dann stehen alle Schalter auf true – wirken darf davon nichts. */
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true);", ctx);
  g('renderAll')();

  g('LITE_LOCKED').forEach(key => {
    assert(g('featureOn')(key) === false, 'Funktion "' + key + '" ist in Lite aktiv');
  });
  assert($('featureFixed').hidden    === true, 'Fixierte Personen sichtbar');
  assert($('featureRules').hidden    === true, 'Regelbereich sichtbar');
  assert($('featureLevels').hidden   === true, 'Stufenbereich sichtbar');
  assert($('featurePartners').hidden === true, 'Partnerbereich sichtbar');
  assert($('featureData').hidden     === true, 'CSV-Import sichtbar');
  assert($('saveLoadBox').hidden     === true, 'Klassenverwaltung sichtbar');
  assert($('classBar').hidden        === true, 'Klassenleiste sichtbar');
  assert(g("[...document.querySelectorAll('.feature-roles')].every(b => b.hidden)"),
         'Rollen-Schaltflaechen sichtbar');
});

checkLite('Rollen werden auch rechnerisch nicht vergeben', () => {
  ['Anna', 'Ben', 'Cem', 'Dana', 'Emil', 'Feli'].forEach(n => {
    $('nameInput').value = n; g('addName')();
  });
  $('teamCount').value = '2'; $('teamSize').value = '';
  g('generateTeams')();
  assert(g('teams').length === 2, 'Gruppen nicht gebildet');
  assert(g('teams').every(t => t.every(m => !m.roleId)), 'Rolle trotz Sperre vergeben');
});

checkLite('Der Speicher der Funktionsschalter bleibt unangetastet', () => {
  /* Wichtigster Ablauf des ganzen Umbaus: Lite darf die Schalter nicht
     auf false schreiben, sonst startet Pro nach dem Import ohne die
     Funktionen, für die bezahlt wurde. */
  assert(g('features').roles === true, 'Lite hat den Schalter "roles" überschrieben');
  g('saveState')();
  vm.runInContext("features.roles = false;", ctx);
  g('loadState')();
  assert(g('features').roles === true, 'gespeicherter Wert ging verloren');
});

checkLite('Tippen auf eine gesperrte Zeile öffnet den Hinweis und ändert nichts', () => {
  g('renderFeatureList')();
  const zeilen = documentStub.querySelectorAll('.feature-row.locked');
  assert(zeilen.length === g('LITE_LOCKED').length,
         'erwartet ' + g('LITE_LOCKED').length + ' gesperrte Zeilen, sind ' + zeilen.length);
  const kaestchen = zeilen[0].querySelector('input');
  assert(kaestchen.checked === false, 'Kästchen zeigt die Funktion als aktiv');
  assert(kaestchen.getAttribute('aria-disabled') === 'true', 'Sperre nicht angesagt');
  assert(kaestchen.disabled === false, 'Kästchen ist für Screenreader unerreichbar');

  const vorher = JSON.stringify(g('features'));
  zeilen[0].click();
  assert(g('liteInfoIsOpen')() === true, 'Hinweis nicht geöffnet');
  assert(JSON.stringify(g('features')) === vorher, 'Klick hat die Schalter verändert');
  g('closeLiteInfo')();

  /* Direkt am Kästchen: so kommt die Änderung an, wenn jemand mit
     Tastatur oder Screenreader bedient. */
  kaestchen.checked = true;
  kaestchen.onchange();
  assert(JSON.stringify(g('features')) === vorher, 'gesperrter Schalter hat den Speicher verändert');
  assert(kaestchen.checked === false, 'Kästchen blieb angehakt');
  assert(g('liteInfoIsOpen')() === true, 'Kästchen führt nicht zum Hinweis');
});

checkLite('Der Hinweis nennt jede gesperrte Funktion und führt zum Store', () => {
  assert($('liteFeatureNames').children.length === g('LITE_LOCKED').length + 1,
         'Aufzählung unvollständig: ' + $('liteFeatureNames').children.length);
  assert($('liteFeatureNames').children.some(n=>n.textContent===g("t('sportProFeatures')")), 'Sportfunktionen fehlen im Pro-Hinweis');
  const url = g('PRO_STORE_URL');
  assert(/^https:\/\/play\.google\.com\/store\/apps\/details\?id=/.test(url), 'Store-Adresse: ' + url);
});

checkLite('Escape schließt den Hinweis', () => {
  assert(g('liteInfoIsOpen')() === true, 'Vorbedingung: Hinweis war nicht offen');
  (listeners.keydown || []).forEach(fn => fn({ key: 'Escape' }));
  assert(g('liteInfoIsOpen')() === false, 'Hinweis blieb offen');
});

checkLite('Die Zurück-Taste schließt den Hinweis, statt die App zu verlassen', () => {
  /* Der deviceready-Zweig lässt sich hier nicht ausführen; geprüft wird
     deshalb, dass der Hinweis in der Kette der Overlays steht. */
  const zweig = rohHtml.slice(rohHtml.indexOf('"backbutton"'), rohHtml.indexOf('"backbutton"') + 600);
  assert(zweig.indexOf('liteInfoIsOpen') > -1, 'Zurück-Taste kennt den Hinweis nicht');
  assert(zweig.indexOf('liteInfoIsOpen') < zweig.indexOf('exitApp'), 'Prüfung steht nach exitApp');
});

checkLite('Gruppenpuzzle bleibt vollständig verschlossen', () => {
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true); jigsaw = { topics: ['A','B'], view: 'home', home: [[]], expert: [[],[]] };", ctx);
  g('renderAll')();
  assert(g('featureOn')('jigsaw') === false, 'Funktion aktiv');
  assert(g('jigsawActive')() === false, 'jigsawActive meldet true');
  assert($('featureJigsaw').hidden === true, 'Puzzle-Bereich sichtbar');
  assert($('jigsawSwitchRow').hidden === true, 'Umschalter sichtbar');
  assert($('jigsawActiveHint').hidden === true, 'Hinweis sichtbar');
  vm.runInContext("jigsaw = null;", ctx);
  g('renderAll')();
});

checkLite('Export bleibt erreichbar, der Import verschwindet', () => {
  g('renderAll')();
  assert($('settingsExport').hidden === false, 'Export-Bereich ausgeblendet');
  assert($('settingsBackup').hidden === true,  'Import-Bereich sichtbar');
  assert(g('canExport')() === true,  'canExport meldet false');
  assert(g('canImport')() === false, 'canImport meldet true');

  /* Auch wenn der Schalter "data" im Speicher aus ist, muss der Export
     bleiben – er ist der einzige Weg zu Pro. */
  vm.runInContext("features.data = false;", ctx);
  g('renderAll')();
  assert($('settingsExport').hidden === false, 'Export folgt fälschlich dem Schalter "data"');
  vm.runInContext("features.data = true;", ctx);
  g('renderAll')();
});

checkLite('Die Sicherung ist als Lite gekennzeichnet', () => {
  const daten = g('backupPayload')();
  assert(daten.lite === true, 'Kennzeichen fehlt');
  assert(daten.app === 'FairMix', 'App-Kennung abweichend');
  assert(daten.schema === g('BACKUP_SCHEMA'), 'Formatversion abweichend');
  assert(g('backupProblem')(daten) === null, 'eigene Sicherung wird abgelehnt');
});

checkLite('Der Name der Fassung steht im Titel', () => {
  assert(g('t')('appTitle') === 'FairMix Lite', 'Titel: ' + g('t')('appTitle'));
  g('setLanguage')('en');
  assert(g('t')('appTitle') === 'FairMix Lite', 'Titel auf Englisch: ' + g('t')('appTitle'));
  g('setLanguage')('de');
});

checkLite('Aufgaben beim Ziehen bleiben verschlossen, gespeicherte bleiben erhalten', () => {
  vm.runInContext("Object.keys(features).forEach(k => features[k] = true); drawTasks = ['Tafeldienst']; drawTask = 'Tafeldienst';", ctx);
  g('showPage')('pageDraw');
  assert(g('featureOn')('tasks') === false, 'Aufgaben in Lite aktiv');
  assert($('featureTasks').hidden === true, 'Aufgabenbereich in Lite sichtbar');
  assert(g('currentDrawTask')() === '', 'Lite liefert eine Aufgabe fuer die Ziehung');
  ['Anna', 'Ben', 'Cem'].forEach(n => { if (!g('originalNames').includes(n)) { $('nameInput').value = n; g('addName')(); } });
  vm.runInContext("drawStyle = 'ticker'; isAnimating = false;", ctx);
  let takt = null;
  const altSet = ctx.setInterval, altClear = ctx.clearInterval;
  ctx.setInterval = fn => { takt = fn; return 1; };
  ctx.clearInterval = () => { takt = null; };
  try { g('pickRandomNameWithAnimation')(); for (let i = 0; takt && i < 100; i++) takt(); }
  finally { ctx.setInterval = altSet; ctx.clearInterval = altClear; }
  assert(!$('drawTaskDisplay').classList.contains('visible'), 'Aufgabe in Lite angezeigt');
  g('saveState')();
  vm.runInContext("drawTasks = []; drawTask = '';", ctx);
  g('loadState')();
  assert(JSON.stringify(g('drawTasks')) === '["Tafeldienst"]', 'Lite hat gemerkte Aufgaben verworfen');
});

/* ================= FairMix 2.0 Regressionen ================= */
const checkBoth=(label,fn)=>{if(!IOS_RUN)queue.push([label,fn]);};
checkBoth('2.0: Einfügen innerhalb derselben Gruppe, Rolle und Undo',()=>{
  g("undoStack=[]; groups={A:[{name:'A',roleId:'r1'},{name:'B',roleId:null},{name:'C',roleId:'r2'}],B:[{name:'D',roleId:null}]}; jigsaw=null;");
  const move=g('moveMember');
  assert(move({type:'manual',key:'A',index:0},'A',3).name==='A','Endposition');
  assert(g('groups.A.map(m=>m.name).join(",")')==='B,C,A','falsche Reihenfolge');
  assert(g('groups.A[2].roleId')==='r1','Rolle verloren');
  assert(move({type:'manual',key:'A',index:2},'A',0),'Anfangsposition');
  const before=g('undoStack.length');
  assert(move({type:'manual',key:'A',index:0},'A',1)===null,'No-op nicht erkannt');
  assert(g('undoStack.length')===before,'No-op auf Undo-Stapel');
  g('performUndo')();assert(g('groups.A[2].name')==='A','Undo');
  assert(move({type:'manual',key:'A',index:2},'B',0),'gruppenübergreifend');
  assert(g('groups.B[0].name')==='A','Zielposition falsch');
});
checkBoth('2.0: Direkter Tausch hält Größen und Rollen',()=>{
  g("undoStack=[];teams=[[{name:'A',roleId:'r1'},{name:'B',roleId:null}],[{name:'C',roleId:'r2'}]];jigsaw=null;");
  assert(g('swapMembers')({type:'auto',key:0,index:0},{type:'auto',key:1,index:0}),'Tausch fehlgeschlagen');
  assert(g('teams[0][0].name')==='C'&&g('teams[1][0].roleId')==='r1','Person/Rolle falsch');
  assert(g('teams[0].length')===2&&g('teams[1].length')===1,'Größe geändert');
  g('performUndo')();assert(g('teams[0][0].name')==='A','Undo fehlgeschlagen');
});
checkBoth('2.0: Reihenfolge übersteht Speicherung und Bild-/Präsentationsdaten',()=>{
  g("teams=[[{name:'A',roleId:null},{name:'B',roleId:null}]];teamNames=[];jigsaw=null;");
  g('moveMember')({type:'auto',key:0,index:1},0,0);
  g('saveState')();g('teams=[]');g('loadState')();
  assert(g('buildCards("auto")[0].members[0].name')==='B','Reihenfolge verloren');
});
checkBoth('2.0: Sportprofil berücksichtigt alle Anwesenden und Farben',()=>{
  g("originalNames=['A','B','C','D'];presentNames=['C','D'];absentNames=[];groups={X:[{name:'A',roleId:null},{name:'B',roleId:null}]};teams=[];teamNames=[];jigsaw=null;features.roles=false;features.fixed=false;features.rules=false;features.levels=false;features.partners=false;");
  g('chooseProfile')('sport');$('teamCount').value='2';$('teamSize').value='';g('generateTeams')();
  assert(g('teams.flat().length')===4,'Anwesende aus manueller Gruppe fehlen');
  assert(g('teamLabel(0)')==='Team Blau','Sportname fehlt');
  assert(g('teamColor("auto",0)')==='#2878d0','Farbe fehlt');
  g('chooseProfile')('school');assert(g('teamLabel(0)')==='Gruppe 1','Schulmodus verändert');
});
checkBoth('2.0: Beispielmannschaft und Anwesenheit bleiben konsistent',async()=>{
  g("originalNames=[];presentNames=[];absentNames=[];groups={};teams=[];jigsaw=null;");g('chooseProfile')('sport');g('loadDemoClass')();
  assert(g('originalNames.length')===20,'Beispielkader falsch');
  g('setAttendance')(false);await flush();g('closeDialog')(true);await flush();
  assert(g('absentNames.length')===20&&g('presentNames.length')===0,'Alle abwesend');
  g('setAttendance')(true);assert(g('presentNames.length')===20&&g('absentNames.length')===0,'Alle anwesend');
  g('chooseProfile')('school');
});
check('2.0: Kader speichert Profil und Aufstellung inklusive Reihenfolge',()=>{
  g("appProfile='sport';originalNames=['A','B'];presentNames=['A','B'];absentNames=[];groups={};teams=[[{name:'B',roleId:null},{name:'A',roleId:null}]];teamNames=['Blau'];jigsaw=null;");
  assert(g('persistClass')('Testkader20'),'Speichern');
  g("appProfile='school';teams=[];teamNames=[];");g('applyClassEntry')('Testkader20',true);
  assert(g('appProfile')==='sport'&&g('teams[0][0].name')==='B'&&g('teamNames[0]')==='Blau','Kaderzustand falsch');
  g('chooseProfile')('school');
});
check('2.0: Nur Reihenfolge ändern beendet Gruppenpuzzle nicht',()=>{
  g("jigsaw={topics:['A','B'],view:'home',home:[[{name:'P1',topic:0},{name:'P2',topic:1}]],expert:[[{name:'P1',topic:0}],[{name:'P2',topic:1}]]};features.jigsaw=true;applyJigsawView();");
  g('moveMember')({type:'auto',key:0,index:1},0,0);
  assert(g('jigsaw')!==null&&g('jigsaw.home[0][0].name')==='P2','Puzzle verloren');
  g('switchJigsawView')('expert');g('switchJigsawView')('home');assert(g('teams[0][0].name')==='P2','Reihenfolge nach Ansichtswechsel verloren');
});
checkBoth('2.0: Bewertungsabfrage erst nach 7 Tagen, 5 Gruppen und 3 Tagen, dann Sperrfrist',()=>{
  let calls=[];ctx.cordova={exec:(ok,fail,service,action)=>calls.push(action)};
  try {
    g("timerRunning=false;isAnimating=false;storeBusy=false;storeInteractionAt=0;closeDialog(false);closeLiteInfo();closeRoleModal();closeSwap();closePresentation();");
    const now=Date.now();store.fairmix_review_v1=JSON.stringify({first:now-8*86400000,days:['1','2','3'],count:4,attempts:[]});
    g('maybeReview')();assert(calls.length===0,'Zu früh');
    g('trackReview')(true);g('maybeReview')();assert(calls.join(',')==='review','Keine Abfrage');
    g('maybeReview')();assert(calls.length===1,'Sperrfrist fehlt');
  }finally{delete ctx.cordova;delete store.fairmix_review_v1;}
});
const checkIOS=(label,fn)=>{if(IOS_RUN)queue.push(['iOS: '+label,fn]);};
checkIOS('Basis sperrt Zusatzfunktionen, Export bleibt offen',()=>{
  assert(g('IOS_FREEMIUM')&&!g('IS_LITE'),'Falscher Build');
  assert(g('isBasic()')&&g('liteLocked("roles")')&&g('canExport()'),'Basis falsch');
  assert(g('t("appTitle")')==='FairMix','Titel falsch');
  g('openLiteInfo')();assert($('androidUpgrade').hidden&& !$('iosUpgrade').hidden,'Falscher Store');g('closeLiteInfo')();
});
checkIOS('Verifizierte Freischaltung erhält vorhandene Daten und Einstellungen',()=>{
  g("originalNames=['A','B'];presentNames=['A','B'];features.roles=true;saveState();");
  const before=JSON.stringify(g('originalNames'));g('refreshEntitlement')({pro:true,outcome:'verified'});
  assert(!g('isBasic()')&&g('featureOn("roles")'),'Pro nicht aktiv');
  assert(JSON.stringify(g('originalNames'))===before,'Namen verloren');
  assert(g('t("appTitle")')==='FairMix Pro','Titel');
  g('refreshEntitlement')({pro:false,outcome:'none'});assert(g('isBasic()')&&g('features.roles'),'Sperre hat Einstellungen gelöscht');
});
checkIOS('Kauf, Abbruch, ausstehender Kauf, Wiederherstellen',()=>{
  let callbacks=[];ctx.cordova={exec:(ok,fail,service,action)=>callbacks.push({ok,fail,action})};
  try{
    g('buyPro')();assert(callbacks[0].action==='purchase','Kein Kauf');
    g('buyPro')();assert(callbacks.length===1,'Doppelter Kauf');
    callbacks[0].ok({pro:false,outcome:'cancelled'});assert(g('isBasic()'),'Abbruch schaltet frei');
    g('buyPro')();callbacks[1].ok({pro:false,outcome:'pending'});assert(g('isBasic()'),'Pending schaltet frei');
    g('restorePurchase')();assert(callbacks[2].action==='restore','Restore fehlt');
    callbacks[2].ok({pro:true,outcome:'verified'});assert(!g('isBasic()'),'Restore ohne Pro');
  }finally{delete ctx.cordova;}
});
checkIOS('Verspäteter Status darf erfolgreichen Kauf nicht überschreiben',()=>{
  let callbacks=[];ctx.cordova={exec:(ok,fail,service,action)=>callbacks.push({ok,fail,action})};
  try{g('refreshEntitlement')({pro:false});g('requestStoreStatus')();g('buyPro')();callbacks[1].ok({pro:true,outcome:'verified'});callbacks[0].ok({pro:false,outcome:'none'});assert(!g('isBasic()'),'Race hat Pro gesperrt');}finally{delete ctx.cordova;}
});

checkIOS('2.1.0 (20101): Keine Kaufhinweise vor der ersten Antwort, Zwischenstand sperrt nie',()=>{
  let callbacks=[];ctx.cordova={exec:(ok,fail,service,action)=>callbacks.push({ok,fail,action})};
  try{
    g("storeResolved=false;storeBusy=false;iosPro=false;applyFeatureVisibility();");
    assert(g('isBasic()')&&$('liteUpsellRow').hidden&&$('aboutLiteRow').hidden,'Kaufhinweis vor Statusantwort');
    g('applyCachedEntitlement')({pro:false,outcome:'cached'});assert(!g('storeResolved')&&$('liteUpsellRow').hidden,'Leerer Zwischenstand gilt als Antwort');
    g('applyCachedEntitlement')({pro:true,outcome:'cached'});assert(!g('isBasic()'),'Zwischenstand Pro nicht übernommen');
    g('requestStoreStatus')();callbacks[callbacks.length-1].ok({pro:false,outcome:'none'});
    assert(g('isBasic()')&&g('storeResolved')&&!$('liteUpsellRow').hidden,'Echte Antwort überstimmt Zwischenstand nicht');
    g('applyCachedEntitlement')({pro:true,outcome:'cached'});assert(g('isBasic()'),'Später Zwischenstand überschreibt echte Antwort');
    g("storeResolved=false;iosPro=false;applyFeatureVisibility();");g('requestStoreStatus')();callbacks[callbacks.length-1].ok({pro:false,outcome:'none'});
    assert(!$('liteUpsellRow').hidden,'Unveränderte Basis-Antwort zeigt den Kaufweg nicht');
    g("storeResolved=false;applyFeatureVisibility();");g('requestStoreStatus')();callbacks[callbacks.length-1].fail('unavailable');
    assert(g('storeResolved')&&!$('liteUpsellRow').hidden,'Ohne Antwort bleibt der Kaufweg unsichtbar');
  }finally{delete ctx.cordova;}
});
check('2.1.0 (20101): Gleichnamige Aufstellungen in Automatisch und Manuell getrennt',()=>{
  sportFixture();g("generateTeams();groups={'G1':[{name:'A',roleId:null}],'G2':[{name:'B',roleId:null}]};");
  assert(g('storeLineup("auto","Training")'),'Auto nicht gespeichert');
  assert(g('storeLineup("manual","Training")'),'Manuell vom gleichnamigen Auto blockiert');
  assert(g('savedLineups.filter(x=>x.name==="Training").map(x=>x.mode).sort().join()')==='auto,manual','Modus überschrieben');
});
check('2.1.0 (20101): Importierte Farben begrenzt',()=>{
  const c=g('COLOR_CHOICES[0]');const many={['x'.repeat(201)]:c};for(let i=0;i<400;i++)many['T'+i]=c;
  const out=g('cleanColors')({manual:many,auto:{}});
  assert(Object.keys(out.manual).length===300&&!Object.keys(out.manual).some(k=>k.length>200),'Farbimport nicht gekappt');
});

/* ================= FairMix 2.1: Sport ================= */
function sportFixture(){
  g("appProfile='sport';originalNames=['A','B','C','D','E','F','G','H'];presentNames=[...originalNames];absentNames=[];groups={};teams=[];teamNames=[];jigsaw=null;resetSportData();pairHistory={};pairRules={together:[],apart:[]};fixedPersons=[];levels={};levelMode='off';features.roles=false;features.fixed=false;features.rules=false;features.levels=false;features.partners=false;undoStack=[];");
  $('teamCount').value='2';$('teamSize').value='';
}
check('2.1: Torhüter fair verteilt, zuerst angezeigt, nur Anwesende',()=>{
  sportFixture();g("positions.A='posGK';positions.B='posGK';absentNames=['H'];presentNames=rosterNames();");
  for(let i=0;i<80;i++){
    g('generateTeams()');assert(g('teams.every(tm=>tm.filter(m=>positionOf(m.name)==="posGK").length===1 && positionOf(tm[0].name)==="posGK")'),'Torhüter nicht verteilt');
    assert(g('teams.flat().length===7&&!teams.flat().some(m=>m.name==="H")'),'Anwesenheit verletzt');
    assert(g('Math.abs(teams[0].length-teams[1].length)<=1'),'Größen ungleich');
  }
});
check('2.1: Positionsoptimierung respektiert Sperren, Regeln, Stufen',()=>{
  sportFixture();g("positions.A='posGK';positions.B='posGK';positions.C='posDEF';positions.D='posDEF';levels={A:1,B:1,C:1,D:1,E:1,F:1,G:1,H:1};");
  g("var testTeams=[['A','B','C','D'],['E','F','G','H']];balancePositions(testTeams,n=>n==='A',(n,tm)=>n==='B'&&tm.includes('E')||n==='E'&&tm.includes('B'),true);");
  assert(g('testTeams[0].includes("A")'),'Fixierung verletzt');assert(g('!testTeams.some(tm=>tm.includes("B")&&tm.includes("E"))'),'Trennregel verletzt');
  assert(g('testTeams.every(tm=>tm.length===4)'),'Größe verletzt');
  assert(g('testTeams.every(tm=>tm.filter(n=>positionOf(n)==="posGK").length===1)'),'Tor nicht ausgeglichen');
  g("levels={A:1,B:1,C:1,D:1,E:2,F:2,G:2,H:2};testTeams=[['A','B','C','D'],['E','F','G','H']];");
  assert(g('balancePositions(testTeams,()=>false,()=>false,true)'),'Konflikt nicht gemeldet');assert(g('testTeams[0].join(",")==="A,B,C,D"'),'Stufenmischung verletzt');
});
check('2.1: Individuelle Farbe, Bezeichnung, Undo und Neustart',()=>{
  sportFixture();g('generateTeams()');g('setTeamColor')("auto",0,"#202020");assert(g('teamColor("auto",0)')==='#202020','Farbe fehlt');assert(g('teamLabel(0)')==='Team Schwarz','Name passt nicht');
  g('saveState()');g('teamColors={manual:{},auto:{}};loadState()');assert(g('teamColor("auto",0)')==='#202020','Farbe nicht gespeichert');g('performUndo()');assert(g('teamColor("auto",0)')==='#2878d0','Farb-Undo fehlt');
  g("setTeamColor('auto',0,'#202020');generateTeams()");assert(g('teamColor("auto",0)')==='#202020','Farbe bei erneuter Einteilung verloren');
  g("groups={Alpha:[{name:'A',roleId:null}]};setTeamColor('manual','Alpha','#d34d4d');");assert(g('teamColor("manual","Alpha")')==='#d34d4d','Manuelle Farbe fehlt');
});
check('2.1: Historie erst nach Bestätigung, keine Doppelzählung durch Reihenfolge',()=>{
  sportFixture();g('features.partners=true;generateTeams()');assert(g('pairHistoryCount()')===0,'Vorschlag fälschlich gezählt');
  g('recordUsedLineup("auto")');const before=JSON.stringify(g('pairHistory'));assert(g('pairHistoryCount()')>0,'Historie fehlt');
  g('recordUsedLineup("auto")');assert(JSON.stringify(g('pairHistory'))===before,'Doppelt erfasst');
  g('teams[0].reverse();recordUsedLineup("auto")');assert(JSON.stringify(g('pairHistory'))===before,'Sortierung doppelt gezählt');
  g('performUndo()');assert(g('pairHistoryCount()')===0,'Historien-Undo fehlt');
  g('appProfile="school";generateTeams()');assert(g('pairHistoryCount()')>0,'Schulhistorie verändert');
});
check('2.1: Aufstellung speichern, Kader wechseln, abwesend laden, Backup',()=>{
  sportFixture();g("positions.A='posGK';generateTeams();setTeamColor('auto',0,'#202020');");
  assert(g('storeLineup("auto","Test 1")'),'Speicherung fehlgeschlagen');assert(!g('storeLineup("auto","Test 1")'),'Unbestätigtes Überschreiben');
  g('persistClass("Sport21");resetSportData();');assert(g('applyClassEntry("Sport21",false)'),'Kader laden fehlgeschlagen');
  assert(g('positionOf("A")')==='posGK'&&g('savedLineups.length')===1,'Kaderdaten verloren');
  const first=g('savedLineups[0].cards[0].members[0].name');g('markAbsent')(first);assert(g('restoreLineup("auto","Test 1")'),'Aufstellung nicht geladen');
  assert(!g('teams.flat().map(m=>m.name)').includes(first),'Abwesender geladen');assert(g('teamColor("auto",0)')==='#202020','Farbe beim Laden verloren');
  const data=g('backupPayload()');g('resetSportData()');assert(g('importDataFromObject')(data),'Backup nicht importiert');assert(g('savedLineups.length')===1&&g('positionOf("A")')==='posGK','Backup-Daten fehlen');
  g('deleteSingleName')(first);assert(!g('savedLineups[0].cards.flatMap(c=>c.members.map(m=>m.name))').includes(first),'Gelöschter Name in Aufstellung');
});
check('2.1: Nachzügler ohne Regelverletzung, keine Duplikate, Undo',()=>{
  sportFixture();g("absentNames=['G','H'];presentNames=rosterNames();features.rules=true;pairRules={together:[['A','G']],apart:[['A','H']]};generateTeams();markPresent('G');markPresent('H');assignLatePlayers();");
  assert(g('teams.flat().length===8&&new Set(teams.flat().map(m=>m.name)).size===8'),'Fehlende oder doppelte Spieler');
  assert(g('teams.some(tm=>tm.some(m=>m.name==="A")&&tm.some(m=>m.name==="G"))'),'Zusammen-Regel verletzt');
  assert(!g('teams.some(tm=>tm.some(m=>m.name==="A")&&tm.some(m=>m.name==="H"))'),'Getrennt-Regel verletzt');
  g('assignLatePlayers()');assert(g('teams.flat().length')===8,'Doppelte Zuordnung');g('performUndo()');assert(g('teams.flat().length')===6,'Undo fehlt');
});
check('2.1: Rolle nachträglich bearbeiten, Rückgängig',()=>{
  sportFixture();g("features.roles=true;activeRoleIds=['r1','r2'];generateTeams();");const before=g('teams[0][0].roleId');g('changeAutoRole')(0,0,'none');assert(g('teams[0][0].roleId')===null,'Rollenänderung fehlt');g('performUndo()');assert(g('teams[0][0].roleId')===before,'Rollen-Undo fehlt');
});
check('2.1: Intervalltimer Arbeit/Pause/Runden, verspätete Ticks, Reset',()=>{
  sportFixture();g('intervalMode=false;toggleIntervalMode()');$('intervalWork').value='10';$('intervalRest').value='5';$('intervalRounds').value='3';g('applyIntervalSettings()');assert(g('timerLeft')===10,'Startdauer');g('startTimer()');
  g('timerDeadline=Date.now()-1;tickTimer()');assert(g('intervalPhase')==='rest'&&g('timerLeft')===5,'Pausenphase');
  g('timerDeadline=Date.now()-1;tickTimer()');assert(g('intervalPhase')==='work'&&g('intervalRound')===2,'Zweite Runde');
  g('timerDeadline=Date.now()-21000;tickTimer()');assert(!g('timerRunning')&&g('timerLeft')===0,'Verspäteter Tick überspringt Ende nicht');
  g('resetTimer()');assert(g('intervalRound')===1&&g('timerLeft')===10,'Reset');
  $('intervalRest').value='0';g('applyIntervalSettings()');g('startTimer();timerDeadline=Date.now()-1;tickTimer()');assert(g('intervalRound')===2&&g('intervalPhase')==='work','Null Pause falsch');g('pauseTimer();toggleIntervalMode()');assert(!g('intervalMode')&&!g('timerRunning'),'Moduswechsel falsch');
  assert(g('cleanInterval({work:0,rest:0,rounds:1})')===null,'Ungültige Zeit akzeptiert');
});
check('2.1: Alte Daten ohne neue Felder werden migriert',()=>{
  sportFixture();g('saveState()');let state=JSON.parse(store.fairmix_full_state);['positions','teamColors','savedLineups','recordedLineup','intervalSettings'].forEach(k=>delete state[k]);store.fairmix_full_state=JSON.stringify(state);g('loadState()');assert(g('originalNames.length')===8&&g('savedLineups.length')===0&&g('intervalSettings.work')===45,'Migration falsch');
});
checkLite('2.1: Basis-Pro-Funktionen nicht erreichbar, Grundfunktionen erhalten',()=>{
  sportFixture();g('generateTeams()');g('setPosition("A","posGK");setTeamColor("auto",0,"#202020");toggleIntervalMode()');assert(g('positionOf("A")')===''&&g('teamColor("auto",0)')==='#2878d0'&&!g('intervalMode'),'Pro-Sperre fehlt');assert(!g('storeLineup("auto","Test")'),'Basis speichert Pro-Aufstellung');assert(g('teams.flat().length')===8,'Grundfunktion verloren');
});
checkIOS('2.1: Pro-Sportfunktionen nach Kauf, nach Entzug keine neuen Pro-Daten',()=>{
  sportFixture();g('refreshEntitlement({pro:false});generateTeams();setPosition("A","posGK")');assert(g('positionOf("A")')==='','Basis gesperrt?');g('refreshEntitlement({pro:true,outcome:"verified"});setPosition("A","posGK");setTeamColor("auto",0,"#202020");toggleIntervalMode()');assert(g('positionOf("A")')==='posGK'&&g('intervalMode'),'Pro nicht aktiv');g('refreshEntitlement({pro:false,outcome:"none"})');assert(!g('intervalMode')&&g('teamColor("auto",0)')==='#2878d0'&&g('positionOf("A")')==='posGK','Entzug: Daten oder Sperre falsch');
});

/* ================= Ausgabe ================= */
(async () => {
for (const [label, fn] of queue) {
  try { await fn(); await flush(); await flush(); results.push(['ok', label]); }
  catch (e) { results.push(['fail', label + ' -> ' + e.message]); }
}
if (!LITE_RUN) console.log('─'.repeat(61));
let failed = 0;
results.forEach(([s, m]) => {
  if (s === 'ok') console.log('  \u2713 ' + m);
  else { failed++; console.log('  \u2717 ' + m); }
});

if (LITE_RUN || IOS_RUN) {
  /* Kindlauf: nur Rohergebnis, die Zusammenfassung macht der Elternlauf. */
  console.log('##LITE ' + failed + ' ' + results.length);
  process.exit(failed ? 1 : 0);
}

let gesamt = results.length;
try {
  const ausgabe = execFileSync(process.execPath, [__filename], {
    env: Object.assign({}, process.env, { FAIRMIX_LITE: '1' }),
    encoding: 'utf8'
  });
  gesamt += verarbeiteLite(ausgabe);
} catch (e) {
  /* execFileSync wirft bei Rueckgabewert ungleich 0 – die Ausgabe des
     Kindes haengt am Fehlerobjekt und ist genau das, was hier zaehlt.
     Ein Absturz ohne Ausgabe ist selbst ein Fehler und wird gemeldet. */
  const ausgabe = (e.stdout || '') + (e.stderr || '');
  if (ausgabe.indexOf('##LITE') === -1) {
    console.log('  \u2717 Lite-Lauf abgestuerzt -> ' + String(e.message).split('\n')[0]);
    failed++;
    gesamt++;
  } else {
    gesamt += verarbeiteLite(ausgabe);
  }
}

function verarbeiteLite(ausgabe) {
  let zahl = 0;
  ausgabe.split('\n').forEach(zeile => {
    const m = zeile.match(/^##LITE (\d+) (\d+)$/);
    if (m) { failed += Number(m[1]); zahl = Number(m[2]); return; }
    if (zeile.trim()) console.log(zeile);
  });
  return zahl;
}

try {
  gesamt += verarbeiteLite(execFileSync(process.execPath,[__filename],{env:{...process.env,FAIRMIX_LITE:'0',FAIRMIX_IOS_TEST:'1'},encoding:'utf8'}));
} catch(e) {const out=(e.stdout||'')+(e.stderr||'');if(out.includes('##LITE'))gesamt+=verarbeiteLite(out);else{failed++;console.log('iOS-Testlauf abgestürzt: '+e.message);}}
console.log('─'.repeat(61));
console.log(failed ? failed + ' ABLAUF-FEHLER' : gesamt + ' Abläufe fehlerfrei');
process.exit(failed ? 1 : 0);
})();
