#!/usr/bin/env node
/* Settings in German: every fixed text of the page, every text settings.js writes and the everyday answers of the
   Settings service must have a German version (web/settings/assets/settings-german-v1.js, or the text's own script).

       node tools/checks/check-settings-german.js

   A text that is the same in both languages goes into SAME below. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(REPO, file), 'utf8');
const SETTINGS = 'web/settings/assets/';
const page = read('web/settings/index.html');
const settings = read(SETTINGS + 'settings.js');
const categories = read(SETTINGS + 'settings-static-v4.js');
const ownScripts = ['settings-audio-output-v1.js', 'settings-connectivity-v7c.js', 'settings-backup-v1.js', 'settings-pills-v1.js',
  'settings-gps-v1.js', 'settings-mesh-position-v1.js'].map(name => read(SETTINGS + name)).join('\n');
const failures = [];

function check(name, missing) {
  console.log((missing.length ? 'FAIL ' : 'PASS ') + name + (missing.length ? '\n     ' + missing.join('\n     ') : ''));
  if (missing.length) failures.push(name);
}

/** settings-german-v1.js on a page in this language, without any elements. */
function load(lang) {
  const window = {};
  vm.runInNewContext(read(SETTINGS + 'settings-german-v1.js'),
    {window, document: {documentElement: {lang}, querySelectorAll: () => [], querySelector: () => null}, Object, String});
  return window.BothySettingsGerman;
}
const german = load('de');
const english = load('en');

const SAME = new Set(['API', 'CPU', 'IPv4', 'Bluetooth', 'Audio', 'Updates', 'Mesh', 'Trackpad', 'English', 'Deutsch', 'RESTORE',
  'https://10.42.0.1/', '2.4 GHz', 'Apps']);
const known = text => SAME.has(text) || Object.prototype.hasOwnProperty.call(german.texts, text) || german.say(text) !== text;
const words = text => /[A-Za-z]{2}/.test(text.replace(/&\w+;/g, ''));
const decode = text => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'");

// ---- the page's fixed texts ----------------------------------------------------------------------------------
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'path', 'polyline', 'line', 'circle', 'rect']);
const OWN = /\sdata-(?:polish-ui-en|bk-t|gps-i18n|trackpad-i18n|mesh-share)[\s=>]/;
const missing = new Set();
const stack = [];
let category = '';
const body = page.slice(page.indexOf('<main')).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, '');
for (const [, close, tag, attributes, text] of body.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s[^>]*)?)>|([^<]+)/gi)) {
  if (text !== undefined) {
    const clean = decode(text.trim().replace(/\s+/g, ' '));
    if (words(clean) && !known(clean) && !stack.some(item => item.own)) missing.add(clean);
  } else if (close) {
    const index = stack.map(item => item.tag).lastIndexOf(tag);
    if (index >= 0) stack.length = index;
  } else {
    const at = ' ' + attributes + ' ';
    const id = (at.match(/\sid="([^"]+)"/) || [])[1] || '';
    category = (at.match(/\sdata-settings-category(?:-target)?="([^"]+)"/) || [])[1] || category;
    // The category names come from settings-static-v4.js, Audio and Backup from their own scripts.
    const named = /\sdata-settings-category-target=|class="[^"]*settings-pane-heading-v3/.test(at)
      && (categories.includes(`${category}Sub:`) || category === 'audio');
    const own = OWN.test(at) || named || /\sdata-sl4-/.test(at) || /class="[^"]*settings-pill/.test(at)
      || (id && ownScripts.includes(`'${id}'`));
    for (const [, name, value] of at.matchAll(/\s(aria-label|title|placeholder)="([^"]+)"/g)) {
      if (words(value) && !known(decode(value)) && !new RegExp(`data-polish-ui-${name}-en=`).test(at)
        && !(id && ownScripts.includes(`'${id}'`))) missing.add(`${name}: ${decode(value)}`);
    }
    if (!VOID.has(tag) && !attributes.endsWith('/')) stack.push({tag, own});
  }
}
check("the page's fixed texts", [...missing]);

// ---- what settings.js writes ---------------------------------------------------------------------------------
// Its older backup and recovery functions write to elements that are no longer on the page.
const live = settings.replace(/\n  function (renderBackups|renderExternalDevices|renderRecovery)\([\s\S]*?\n  }\n/g, '\n')
  .replace(/\n    \$\('(?:externalConfigure|externalClear|restoreDrill|recoveryCreate)'\)\?[\s\S]*?\n    }\);/g, '');
const written = new Set();
for (const pattern of [/(?:setResult|toast|showAuth|markButtonResult|setButtonBusy|say)\(([^\n]*)/g, /return ([^\n]*…'[^\n]*)/g,
  /setText\('(\w+)', ([^\n]*)/g]) {
  for (const found of live.matchAll(pattern)) {
    const id = found.length > 2 ? found[1] : '';
    if (id && new RegExp(`class="[^"]*settings-pill[^"]*" id="${id}"`).test(page)) continue;  // settings-pills-v1.js
    for (const [, literal] of (found[2] || found[1]).matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
      // Sentences and labels; single lower-case words are also keys, so they are looked up by hand below.
      if (/^[A-Z][a-z]+.*[a-z.…?]$/.test(literal) && !/^[A-Z][a-z]+-[A-Z]/.test(literal)) written.add(literal.replace(/\\'/g, "'"));
    }
  }
}
const LOG_ONLY = new Set(['Content-Type']);
check('what settings.js writes', [...written].filter(text => !known(text) && !LOG_ONLY.has(text)));
check('there is something to look at', written.size > 35 ? [] : [`only ${written.size} texts found in settings.js`]);

// ---- the service's names and everyday answers ----------------------------------------------------------------
const api = read('services/settings/settings-api.py');
const catalog = [...api.slice(api.indexOf('SERVICE_CATALOG'), api.indexOf('SERVICE_BY_KEY'))
  .matchAll(/"(?:label|description)": "([^"]+)"/g)].map(found => found[1]);
check('the names of the services', catalog.filter(text => !known(text)).concat(catalog.length > 20 ? [] : ['no services found']));

// Plain messages of the helper; the ones with names in them are tried below, errors of other programs stay English.
const helper = read('services/settings/libexec/bothy-settings-helper');
const UNSEEN = /self-test|emulator|presence and block state/i;  // never shown on this page
const messages = [...helper.matchAll(/"message": "([^"{]+)"/g), ...api.matchAll(/(?:self\.success\([^\n]*"message", |"message": |"error": )"([^"{]+)"/g)]
  .map(found => found[1]).filter(text => /^[A-Z].*\.$/.test(text) && !UNSEEN.test(text));
check("the service's messages", [...new Set(messages)].filter(text => !known(text)).concat(messages.length > 25 ? [] : ['hardly any messages found']));

const ANSWERS = {
  '5% used': '5% belegt',
  '427.6 GB free · 4.8% used': '427,6 GB frei · 4,8 % belegt',
  '0 failed': 'keine',
  '2 failed': '2',
  'chosen cool, running manual': 'gewählt: Kühl, aktuell: von Hand',
  'Cool profile active and verified: AI off; field services on; CPU slowed down.': 'Profil „Kühl“ ist aktiv.',
  "Doesn't match the profile: ollama.service expected inactive, got active": 'Abweichung vom Profil: ollama.service sollte aus sein, ist aber aktiv',
  'Brightness set to 40% on x.': 'Helligkeit auf 40 % gestellt.',
  'Reboot scheduled in about three seconds.': 'Neustart in etwa drei Sekunden.',
  'Shutdown scheduled in about three seconds.': 'Der Bothy schaltet sich in etwa drei Sekunden aus.',
  'Automatic backups: daily, 23:00.': 'Automatische Sicherungen: täglich, 23:00.',
  'wifi blocked and verified.': 'WLAN ausgeschaltet.',
  'Wi-Fi scan completed: 1 network(s) listed.': 'WLAN-Suche fertig: 1 Netz gefunden.',
  'Kiosk saved as maps at automatic zoom. The change is saved for the next kiosk login or reboot.': 'Gespeichert: Karten, automatischer Zoom. Gilt ab dem nächsten Start.',
  'Too many failed attempts. Try again in 30 seconds.': 'Zu viele falsche Versuche. Versuche es in 30 Sekunden noch einmal.',
  'Running profile (cool)…': 'profile (Kühl) wird ausgeführt …',
  '7 min ago': 'vor 7 Min.',
};
check('texts with a name or a number in them', Object.entries(ANSWERS).filter(([from, to]) => german.say(from) !== to)
  .map(([from, to]) => `${from} -> ${german.say(from)} (expected: ${to})`));
check('anything unknown stays as it is, and English stays English', ['bothy-test', 'nmcli failed: exit 4', '', null, 'constructor']
  .filter(text => german.say(text) !== text).concat(Object.keys(ANSWERS).filter(text => english.say(text) !== text)).map(String));

process.exit(failures.length ? 1 : 0);
