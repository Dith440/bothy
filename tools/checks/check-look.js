#!/usr/bin/env node
/* The look script every page runs (web/assets/cabin/look-v1.js), run against a stand-in page: which look a
   browser starts with (its own saved look, then the device's from /bothy/look.js, then Classic), that a
   design's themes and accents stay together, and that every accent reads on every theme of its design.

       node tools/checks/check-look.js

   tools/checks/check-look.py checks the rest: the device's setting, the palettes in rugged.css and that every
   page loads the scripts. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '../../web/assets/cabin/look-v1.js'), 'utf8');
const failures = [];

function check(name, cond, detail) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + JSON.stringify(detail)));
  if (!cond) failures.push(name);
}

/** Runs look-v1.js in a page of its own: `saved` in localStorage, `cookie` as its cookie, `device` as
    /bothy/look.js would set it. Returns the page's BothyLook and the attributes it set on <html>. */
function page({ saved, cookie, device } = {}) {
  const attrs = {}, store = {};
  if (saved !== undefined) store['bothy.look.v1'] = JSON.stringify(saved);
  let jar = cookie !== undefined ? 'bothy_look_v1=' + encodeURIComponent(JSON.stringify(cookie)) : '';
  const root = {
    setAttribute: (k, v) => { attrs[k] = String(v); },
    removeAttribute: (k) => { delete attrs[k]; },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    style: { setProperty() {}, removeProperty() {} }
  };
  const document = {
    documentElement: root,
    querySelector: () => null,
    get cookie() { return jar; },
    set cookie(value) { jar = value.split(';')[0]; }
  };
  const window = {
    BOTHY_DEVICE_LOOK: device,
    dispatchEvent() {},
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
  };
  const context = vm.createContext({
    window, document, localStorage: window.localStorage, CustomEvent: function () {}, JSON, Math, Object, String,
    parseInt, isNaN
  });
  vm.runInContext(SOURCE, context);
  return { look: window.BothyLook, attrs };
}

function pair(p) { return [p.attrs['data-bothy-design'], p.attrs['data-bothy-theme']]; }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

// ---- which look a browser starts with -------------------------------------------------------------------
check('nothing saved, no device setting: Classic, Peat', same(pair(page()), ['classic', 'peat']), pair(page()));
let p = page({ device: { design: 'rugged', theme: 'signal' } });
check("nothing saved: the device's design and theme", same(pair(p), ['rugged', 'signal']), pair(p));
p = page({ device: { design: 'rugged', theme: 'signal' }, saved: { design: 'classic', theme: 'snow', accent: 'teal' } });
check("the browser's own look wins over the device's", same(pair(p), ['classic', 'snow']) && p.look.current().accent === 'teal',
      p.look.current());
p = page({ device: { design: 'rugged', theme: 'whiteout' }, cookie: { design: 'classic', theme: 'stone' } });
check('a look kept only in the cookie counts as saved', same(pair(p), ['classic', 'stone']), pair(p));
p = page({ device: { design: 'rugged', theme: 'signal' }, saved: { theme: 'stone', accent: 'blue', text: '110' } });
check("a look saved before designs follows the device's design and theme, and keeps the rest",
      same(pair(p), ['rugged', 'signal']) && p.look.current().text === '110' && p.look.current().accent === 'cyan',
      p.look.current());
p = page({ device: { design: 'neon', theme: 'signal' } });
check("an unknown device design is Classic", same(pair(p), ['classic', 'peat']), pair(p));
p = page({ device: { design: 'rugged', theme: 'stone' } });
check("a device theme of the other design: the design's first", same(pair(p), ['rugged', 'field']), pair(p));
p = page({ device: { design: 'classic', theme: 'snow' }, saved: { design: 'rugged' } });
check('a saved design without its theme starts with its first', same(pair(p), ['rugged', 'field']), pair(p));
p = page({ device: { design: 'rugged', theme: 'signal' }, saved: { design: 'rugged' } });
check("…or with the device's theme when it is the device's design", same(pair(p), ['rugged', 'signal']), pair(p));
check('the device look is reported as given', same(p.look.device(), { design: 'rugged', theme: 'signal' }), p.look.device());

// ---- switching design -----------------------------------------------------------------------------------
p = page();
let next = p.look.normalize({ ...p.look.current(), design: 'rugged' });
check('switching to Rugged takes its first theme and that theme\'s accent',
      next.theme === 'field' && next.accent === 'hazard', next);
next = p.look.normalize({ ...next, design: 'classic' });
check('switching back takes Classic\'s theme and accent', next.theme === 'peat' && next.accent === 'blue', next);
next = p.look.normalize({ design: 'rugged', theme: 'signal', accent: 'custom', custom: '#12ab34' });
check('a custom accent survives a design switch', next.accent === 'custom' && next.custom === '#12AB34', next);
p.look.preview({ design: 'rugged', theme: 'redlight' });
check('preview sets the design and theme on <html>', same(pair(p), ['rugged', 'redlight']), pair(p));
check('the red light theme keeps Classic Night underneath', p.attrs['data-cab-theme'] === 'night', p.attrs);
p.look.preview({ design: 'ranger', theme: 'starlight' });
check('Starlight keeps Classic Night underneath', same(pair(p), ['ranger', 'starlight']) && p.attrs['data-cab-theme'] === 'night', p.attrs);
p.look.preview({ design: 'ranger', theme: 'daylight' });
check('Daylight keeps Classic Stone underneath', p.attrs['data-cab-theme'] === 'stone', p.attrs);
p.look.preview({ design: 'signal', theme: 'red' });
check('Signal Red keeps Classic Night underneath', same(pair(p), ['signal', 'red']) && p.attrs['data-cab-theme'] === 'night', p.attrs);
p.look.preview({ design: 'hearth', theme: 'ember' });
check('Ember keeps Classic Night underneath', same(pair(p), ['hearth', 'ember']) && p.attrs['data-cab-theme'] === 'night', p.attrs);
p.look.preview({ design: 'hearth', theme: 'birch' });
check('Birch keeps Classic Stone underneath', p.attrs['data-cab-theme'] === 'stone', p.attrs);
p.look.revert();
check('revert goes back to the saved look', same(pair(p), ['classic', 'peat']), pair(p));

// ---- the lists Settings shows, and the colours ------------------------------------------------------------
check('five designs, Classic first', same(p.look.designs(), ['classic', 'rugged', 'ranger', 'signal', 'hearth']), p.look.designs());
for (const design of p.look.designs()) {
  const themes = p.look.themes(design), accents = Object.keys(p.look.accents(design));
  check(`${design} has three or four themes`, themes.length === 3 || themes.length === 4, themes);
  for (const theme of themes) {
    const bad = [];
    for (const accent of accents) {
      const look = p.look.normalize({ design, theme, accent });
      const shades = p.look.accentFor(look);
      if (look.theme !== theme || look.accent !== accent) bad.push({ accent, kept: [look.theme, look.accent] });
      else if (shades.textRatio < 4.5 || shades.buttonRatio < 4.5) {
        bad.push({ accent, text: +shades.textRatio.toFixed(2), button: +shades.buttonRatio.toFixed(2) });
      }
    }
    check(`${design}: every accent stays as chosen and reads on ${theme} at 4.5:1, as text and as a button`,
          bad.length === 0, bad);
  }
}

// ---- the menu's place: the top bar as a sidebar, in the designs that don't have a sidebar of their own -------
for (const [design, side] of [['classic', 'side'], ['ranger', 'side'], ['signal', 'side'], ['rugged', undefined], ['hearth', undefined]]) {
  p = page({ saved: { design, nav: 'side' } });
  check(`menu at the side in ${design}: ${side ? 'a sidebar' : 'the design keeps its own'}`,
        p.attrs['data-bothy-nav'] === side && p.look.hasSidebar(design) === !side && p.look.current().nav === 'side', p.attrs);
}
p = page({ saved: { design: 'classic' } });
check('nothing chosen: the menu stays at the top', !('data-bothy-nav' in p.attrs) && p.look.current().nav === 'top', p.attrs);
p = page({ saved: { design: 'classic', nav: 'left' } });
check('an unknown place for the menu counts as the top', !('data-bothy-nav' in p.attrs) && p.look.current().nav === 'top', p.attrs);

// ---- design-styles-v1.js: a page gets its own design's stylesheet, and another one only when it is picked -----
const LOADER = fs.readFileSync(path.join(__dirname, '../../web/assets/cabin/design-styles-v1.js'), 'utf8');

/** Runs it in a page of its own whose <html> has `design` (and the menu at the side with `nav`); returns what it
    wrote and added, and its event. The sidebar's stylesheet counts as 'side'. */
function styles(design, state, nav) {
  const written = [], added = [], events = {};
  const sheet = (html) => (/data-side-nav/.test(html) ? 'side' : (/data-design-styles="(\w+)"/.exec(html) || [])[1]);
  const place = { nextSibling: null, parentNode: { insertBefore: (link) => added.push(link) } };
  const document = {
    readyState: state || 'loading', currentScript: place,
    documentElement: { getAttribute: (k) => (k === 'data-bothy-nav' ? nav || null : design) },
    write: (html) => written.push(html),
    querySelector: (q) => [...written.map(sheet), ...added.map((l) => l.design)].includes(sheet(q)) ? {} : null,
    createElement: () => ({ setAttribute(k, v) { if (k === 'data-design-styles') this.design = v; if (k === 'data-side-nav') this.design = 'side'; } })
  };
  const window = { addEventListener: (name, fn) => { events[name] = fn; } };
  vm.runInNewContext(LOADER, { window, document, Object });
  return { written, added, all: window.BothyDesignStyles.all, pick: (d, place) => { nav = place; events.bothyLookChanged({ detail: { look: { design: d } } }); } };
}
for (const design of ['rugged', 'ranger', 'signal', 'hearth']) {
  const s = styles(design);
  check(`a page in ${design} waits for ${design}.css and nothing else`, s.written.length === 1 && s.added.length === 0 &&
        s.written[0].includes(`href="/assets/${design}/${design}.css?v=`), s.written);
}
let s = styles('classic');
check('a page in Classic loads no design stylesheet', s.written.length === 0 && s.added.length === 0, s.written);
s.pick('hearth'); s.pick('hearth'); s.pick('classic');
check('picking a design adds its stylesheet once', same(s.added.map((l) => l.design), ['hearth']), s.added);
s.all();
check('the Appearance panel gets the rest', same(s.added.map((l) => l.design).sort(), ['hearth', 'ranger', 'rugged', 'side', 'signal']), s.added);
s = styles('signal', 'complete');
check('added to a finished page, it never rewrites the page', s.written.length === 0 && same(s.added.map((l) => l.design), ['signal']), s.written);

s = styles('signal', 'loading', 'side');
check("menu at the side: the page waits for the design's stylesheet, then the sidebar's", same(s.written.map((h) => /href="([^?]+)/.exec(h)[1]),
      ['/assets/signal/signal.css', '/assets/cabin/side-nav-v1.css']) && s.added.length === 0, s.written);
s = styles('classic');
s.pick('classic', 'side'); s.pick('classic', 'side'); s.pick('classic');
check("moving the menu to the side adds the sidebar's stylesheet once", same(s.added.map((l) => l.design), ['side']), s.added);

console.log(`\n${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
