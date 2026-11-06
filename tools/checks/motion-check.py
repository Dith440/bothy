#!/usr/bin/env python3
"""Bothy motion check.

Runs every animated part of the GUI in headless Chromium with motion off and
with it on (three times each, median counts) and records each frame. Fails when motion makes
frames slower (worst frame over LIMIT_MS and more than a frame worse than with
motion off), when anything shifts layout, or when nothing new moved at all.

The first frame after a tap is reported as "response" and not judged: it holds
the work the page does anyway, such as building a dialog's contents.

Only views things: it opens menus, dialogs and pages, never forms or actions.
The EN/DE highlight is moved by hand, so the language setting isn't touched.

  python3 motion-check.py [--base http://127.0.0.1] [--only tab,refresh]
"""
import argparse, importlib.util, json, os, shutil, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('render_check', os.path.join(HERE, 'render-check.py'))
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)

LIMIT_MS = 50      # a frame over this is a visible hitch (30 fps is 33 ms)
SLACK_MS = 17      # one frame of measuring noise
# Page changes: frame times are shown but not judged. Page scripts still start up while the
# content fades in, and swung 50-266 ms either way between runs. The fade and layout are judged.
NAV_SLACK_MS = float('inf')
CLS_LIMIT = 0.001
RUNS = 3           # each case runs this often per mode and the median run counts (single runs are noisy)

# Card grids that rise when a page opens (ENTER in bothy-icons.js).
ENTER = ('.cf-grid > .cf-card, .kh-category-grid > .kh-category-card, #bookGrid > .kfv-book-tile, '
         '#gameGrid > .gaming-game-card, #ft3ToolGrid > .ft3-tool-card')

BOOT = r"""
try { localStorage.setItem('bothy.lang', 'en'); } catch (e) {}
const _ael = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function (t, ...a) { if (t !== 'beforeunload') return _ael.call(this, t, ...a); };
Object.defineProperty(window, 'onbeforeunload', {set() {}, get() { return null; }, configurable: true});
const _off = () => { try { return sessionStorage.getItem('cdMotionCheckOff') === '1'; } catch (e) { return false; } };
const _mark = () => { if (!document.documentElement) return false; if (_off()) document.documentElement.dataset.rfStill = ''; return true; };
if (!_mark()) new MutationObserver((_, o) => { if (_mark()) o.disconnect(); }).observe(document, {childList: true});
window.__cls = 0; window.__shifted = [];
// Names what moved, e.g. "button#scanLibraryBtn 0,4", so a shift can be traced to its element.
const _name = (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); if (!e) return '?';
  return e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList[0] ? '.' + e.classList[0] : ''); };
try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value;
    for (const s of e.sources) window.__shifted.push(_name(s.node) + ' ' + Math.round(s.currentRect.x - s.previousRect.x) + ','
      + Math.round(s.currentRect.y - s.previousRect.y) + (s.currentRect.height !== s.previousRect.height ? ' h' + Math.round(s.previousRect.height) + '>' + Math.round(s.currentRect.height) : '')); } })
  .observe({type: 'layout-shift', buffered: true}); } catch (e) {}
// Frame recorder: __rec(ms) records rAF times and the most animations running at once.
window.__frames = []; window.__until = 0; window.__maxAnims = 0; window.__baseAnims = 0;
window.__rec = (ms) => { window.__frames = []; window.__baseAnims = document.getAnimations().length; window.__maxAnims = 0;
  window.__cls0 = window.__cls; window.__shifted = []; window.__until = performance.now() + ms; };
requestAnimationFrame(function f(t) {
  if (t < window.__until) {
    const a = document.getAnimations();
    window.__frames.push(t); window.__maxAnims = Math.max(window.__maxAnims, a.length);
    window.__rise = Math.max(window.__rise, a.filter(x => x.effect?.target?.matches?.(ENTER)).length);
  }
  requestAnimationFrame(f);
});
// Page changes: record the content reveal once the page is ready, whether it faded in
// and how many cards rise (the most at once, as cards built just after ready join in).
window.__vt = false; window.__fade = false; window.__rise = 0;
_ael.call(window, 'pagereveal', (e) => { window.__vt = !!e.viewTransition; });
_ael.call(window, 'bothyPageReady', () => { window.__rec(500); requestAnimationFrame(() => {
  window.__fade = !!document.querySelector('body > :is(main, #cd-main)')?.getAnimations().some(a => a.animationName === 'cd-motion-fade-in'); }); });
""".replace('ENTER', json.dumps(ENTER))

APPS = "document.querySelector('#cf-header details.cf-apps > summary').click()"
STATUS = "document.querySelector('details.case-disclosure > summary').click()"
GAME = "[...document.querySelectorAll('main button')].find(b => /^(Info|Details)$/.test(b.textContent.trim()))?.click()"
LANG = """(() => { const l = document.querySelector('#cf-header .cf-lang'), de = !l.querySelector('[data-lang=de].active');
  l.querySelector(de ? '[data-lang=de]' : '[data-lang=en]').focus();
  l.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', (b.dataset.lang === 'de') === de)); })()"""

# (name, page to load first or None to stay, JS, navigates[, options])
# options: still = closes at once by design, so nothing should move;
#          slack = extra ms allowed, with the reason next to it.
STILL = {'still': True}
# A dialog that starts to fade is drawn into its own layer once. The kiosk does that on the GPU;
# headless Chromium can't, which costs about one extra frame here (17-50 ms).
DIALOG = {'slack': 50}
RISE = {'rise': True}    # the page's card rows must rise as it opens
# Settings signs itself in and loads its status after load; until then its sidebar and
# Refresh do nothing. `prep` runs (and is awaited) before recording starts.
SETTINGS = {'settle': 4, 'prep': """new Promise((done) => { const t0 = performance.now(); (function wait() {
  const b = document.getElementById('refreshAll'), t = document.getElementById('statusTemp');
  const ready = b && t && /\\d/.test(t.textContent) && !b.matches(':disabled, [aria-busy="true"], .is-busy');
  if (ready || performance.now() - t0 > 8000) done(); else setTimeout(wait, 50); })(); })"""}
# Settings reopens on the last category: Refresh needs Overview open (it lives there).
SETTINGS_OVERVIEW = {**SETTINGS, 'prep': "document.querySelector('.settings-nav-v3 [data-case-side-item]').click(), " + SETTINGS['prep']}
# For the same reason, tap a category that isn't open.
SETTINGS_TAB = """(() => { const it = [...document.querySelectorAll('.settings-nav-v3 [data-case-side-item]')];
  const i = it.findIndex((b) => b.matches('.active, [aria-current="page"]')); it[i === 2 ? 3 : 2].click(); })()"""
SCENARIOS = [
    ('Apps menu opens', '/', APPS, False),
    ('Apps menu closes', None, APPS, False),
    ('Status menu opens', '/', STATUS, False),
    ('Status menu closes', None, STATUS, False),
    ('Battery panel opens', '/', "document.getElementById('cd-ups-v3-button').click()", False),
    ('Battery panel closes', None, "document.querySelector('#cd-ups-v3-panel .ups-v3-close').click()", False),
    ('EN/DE highlight slides', '/', LANG, False),
    ('EN/DE highlight slides back', None, LANG, False),
    ('Notes trash opens', '/ops/', "document.getElementById('openTrash').click()", False, DIALOG),
    ('Notes trash closes', None, "document.getElementById('notesTrashClose').click()", False, STILL),
    ('Files trash opens', '/transfer/', "document.getElementById('openTrash').click()", False, DIALOG),
    ('Tools data opens', '/tools/', "document.getElementById('ft4DataButton').click()", False, DIALOG),
    ('Tools data closes', None, "document.getElementById('ft4DialogClose').click()", False, STILL),
    # Same as DIALOG, with a 70 px shadow to draw as well (35-80 ms here).
    ('Games info opens', '/gaming/', GAME, False, {'slack': 100}),
    ('Page change: Home to Medical', '/', "location.href = '/medical/'", True),
    ('Page change: Medical to Maps', None, "location.href = '/maps/viewer.html'", True),
    ('Page change: Maps to Settings', None, "location.href = '/settings/'", True),
    ('Page change: Settings to Home', None, "location.href = '/'", True, RISE),
    ('Page change: Home to Knowledge', None, "location.href = '/knowledge/'", True, RISE),
    # Phase 2
    ('Medical tab changes', '/medical/', "document.getElementById('medical-tab-body').click()", False),
    ('Medical tab changes back', None, "document.getElementById('medical-tab-dashboard').click()", False),
    ('System sidebar changes', '/system/', "document.querySelectorAll('[data-platform-tab]')[1].click()", False),
    ('Settings sidebar changes', '/settings/', SETTINGS_TAB, False, SETTINGS),
    # Games decodes its cover images meanwhile: without motion its worst frame swung 216-333 ms between runs.
    ('Games sidebar changes', '/gaming/', "document.querySelector('[data-gaming-tab=\"activity\"]').click()", False, {'slack': 120}),
    ('Temperature changes', '/', "document.querySelector('#cf-header [data-cf-temp]').textContent = '99.9\\u00b0C'", False),
    # Asks the deck for its status again: a read, like opening the page.
    ('Settings refresh', '/settings/', "document.getElementById('refreshAll').click()", False, SETTINGS_OVERVIEW),
]


class MotionChecker(rc.Checker):
    def start(self):
        super().start()
        self.c.send('Page.addScriptToEvaluateOnNewDocument', source=BOOT)

    def motion(self, on):
        self.c.eval(f"""try {{ sessionStorage.{'removeItem' if on else 'setItem'}('cdMotionCheckOff'{'' if on else ", '1'"}); }} catch (e) {{}}
          {'delete document.documentElement.dataset.rfStill' if on else "document.documentElement.dataset.rfStill = ''"}""")

    def measure(self, js, navigates):
        if navigates:
            self.c.eval(js)
            self.c.pump(5)   # Knowledge (1.8 MB of content) can take over 3 s to be ready here
        else:
            self.c.eval('window.__rec(700)')
            self.c.eval(js)
            self.c.pump(0.9)
        m = self.c.eval("""({frames: window.__frames, anims: window.__maxAnims - window.__baseAnims, vt: window.__vt, fade: window.__fade,
          rise: window.__rise, cls: window.__cls - (window.__cls0 || 0), shifted: window.__shifted})""")
        f = m['frames']
        gaps = [round(b - a, 1) for a, b in zip(f, f[1:])]
        return {'response': gaps[0] if gaps and not navigates else None,
                'worst': max(gaps[0 if navigates else 1:], default=0), 'frames': len(f),
                'anims': m['anims'], 'vt': m['vt'], 'fade': m['fade'], 'rise': m['rise'], 'cls': round(m['cls'], 4),
                'shifted': sorted(set(m['shifted'] or []))[:6]}

    def scenario(self, name, path, js, navigates, start_path, opt):
        r = {'name': name}
        for on in (False, True):
            runs = []
            for _ in range(RUNS):
                # Each run starts from the same page in the same state.
                self.load(start_path, opt.get('settle', 2.5))
                self.motion(on)
                for setup in self.setup:
                    self.c.eval(setup)
                    self.c.pump(0.5)
                if opt.get('prep'):
                    self.c.eval(opt['prep'])
                runs.append(self.measure(js, navigates))
            r['on' if on else 'off'] = sorted(runs, key=lambda m: m['worst'])[RUNS // 2]   # median run
            if not on:
                # Some apps shift by themselves (Games' title-row actions grow 4 px after a tab change).
                off_cls = max(m['cls'] for m in runs)
        on, off = r['on'], r['off']
        moved = on['vt'] and on['fade'] and (on['rise'] > 0 or not opt.get('rise')) if navigates else on['anims'] > 0
        if opt.get('still'):
            moved = True
        slack = opt.get('slack', NAV_SLACK_MS if navigates else SLACK_MS)
        r['problems'] = ([f"worst frame {on['worst']} ms with motion, {off['worst']} ms without"]
                         if on['worst'] > LIMIT_MS and on['worst'] > off['worst'] + slack else []) + \
                        ([f"layout shift {on['cls']} (without motion up to {off_cls})"] if on['cls'] > off_cls + CLS_LIMIT else []) + \
                        ([] if moved else ['nothing new moved' + (
                            f" (view transition {on['vt']}, content fade {on['fade']}, cards rising {on['rise']})" if navigates else '')])
        return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://127.0.0.1')
    ap.add_argument('--only', help='run only cases whose name contains one of these words (comma-separated)')
    a = ap.parse_args()
    only = [w.strip().lower() for w in (a.only or '').split(',') if w.strip()]
    c = MotionChecker(a.base, '/tmp')
    c.start()
    results = []
    try:
        page, c.setup = '/', []
        for name, path, js, navigates, *opt in SCENARIOS:
            if path:
                page, c.setup = path, []
            skip = only and not any(w in name.lower() for w in only)
            if not skip:
                try:
                    r = c.scenario(name, path, js, navigates, page, opt[0] if opt else {})
                except Exception as e:
                    r = {'name': name, 'problems': [f'failed: {e}']}
                    c.stop()
                    c.start()
            # A later step on the same page replays the earlier ones first (open, then close).
            # Skipped steps still count, so a page change or a close starts where it should.
            if navigates:
                page, c.setup = js.split("'")[1], []
            else:
                c.setup = c.setup + [js]
            if skip:
                continue
            results.append(r)
            on, off = r.get('on', {}), r.get('off', {})
            print(f"{'FAIL' if r['problems'] else 'ok  '} {name:<30} worst {off.get('worst', '-'):>6} > {on.get('worst', '-'):>6} ms"
                  f"  response {off.get('response') or '-':>6} > {on.get('response') or '-':>6} ms  new anims {on.get('anims', '-')}"
                  f"  cls {on.get('cls', '-')}  {'; '.join(r['problems'])}")
            if on.get('shifted') and not navigates:
                print(f"     shifted: {'; '.join(on['shifted'])}")
    finally:
        c.stop()
    bad = [r for r in results if r['problems']]
    print(f'{len(results) - len(bad)}/{len(results)} passed (worst frame and response: motion off > motion on)')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
