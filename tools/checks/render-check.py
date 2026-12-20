#!/usr/bin/env python3
"""Bothy release check.

Renders every page in headless Chromium (normal, scrolled, German, phone width,
main tabs and dialogs), records layout shift, console errors and sideways
overflow, runs the web validator, and compares the screenshots with the
previous run. Writes ~/rf-checks/<run>/index.html.

Only views things: it clicks tabs and dialog openers, never forms or actions.

  python3 render-check.py [--base http://127.0.0.1] [--only /tools/,/ops/] [--look '{"theme": "peat"}']

--look renders with that Appearance (Settings › Appearance, bothy.look.v1) instead of the default;
such a run is kept apart and never becomes the baseline.
"""
import argparse, base64, datetime, glob, html, json, os, select, shutil, socket, struct
import subprocess, sys, time, urllib.request

W, H = 1280, 750   # the kiosk: 1024x600 panel at device scale 0.8
PORT = 9333
OUT_ROOT = os.path.expanduser('~/rf-checks')
PROFILE = '/tmp/rf-check-profile'
LOOK = None   # --look: an Appearance to render with
NOISE = 0.1   # % of pixels; the live temperature, clock and UPS readouts change about 0.01-0.05 %

PAGES = [
    ('home', '/'), ('ask', '/ask/'), ('knowledge', '/knowledge/'),
    ('knowledge-cat', '/knowledge/#/category/water'), ('library', '/viewer/'),
    ('media', '/media/'), ('medical', '/medical/'), ('mesh', '/mesh/'),
    ('maps', '/maps/'), ('translate', '/translate/'), ('search', '/search/'), ('browser', '/webbrowser/'),
    ('files', '/transfer/'), ('tools', '/tools/'), ('tools-units', '/tools/#units'),
    ('notes', '/ops/'), ('games', '/gaming/'), ('radio', '/radio/'), ('terminal', '/terminal/'),
    ('system', '/system/'), ('settings', '/settings/'),
]

# Extra states per page: (name, JS that opens it). Openers only, nothing that changes data.
APPS = "document.querySelector('#cf-header [aria-controls^=\"case-popover-panel\"]')?.click()"
UPS = "document.getElementById('cd-ups-v3-button')?.click()"
STATES = {
    'home': [('apps-menu', APPS), ('ups', UPS)],
    'notes': [('trash', "document.getElementById('openTrash')?.click()")],
    'files': [('trash', "document.getElementById('openTrash')?.click()")],
    'tools': [('data', "document.getElementById('ft4DataButton')?.click()")],
    'games': [('game', "[...document.querySelectorAll('main button')].find(b => /^(Info|Details)$/.test(b.textContent.trim()))?.click()")],
}
TABBED = {'medical', 'system', 'settings', 'games', 'radio'}   # click each visible [role=tab]

# Runs before page scripts: language and a layout-shift recorder.
BOOT = r"""
try { localStorage.setItem('bothy.lang', %s); } catch (e) {}
// Motion off, so screenshots stay comparable between runs (motion-check.py tests it).
// Not data-cd-motion: that is the Appearance setting, and pages reset it.
const _motionOff = () => { if (!document.documentElement) return false; document.documentElement.dataset.rfStill = ''; return true; };
if (!_motionOff()) new MutationObserver((_, o) => { if (_motionOff()) o.disconnect(); }).observe(document, {childList: true});
// "Leave page?" handlers (Notes has one) would stall the next navigation.
const _ael = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function (t, ...a) { if (t !== 'beforeunload') return _ael.call(this, t, ...a); };
Object.defineProperty(window, 'onbeforeunload', {set() {}, get() { return null; }, configurable: true});
window.__cls = 0; window.__shifts = [];
try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) {
  window.__cls += e.value; if (e.value > 0.001) window.__shifts.push([Math.round(e.startTime), +e.value.toFixed(4),
    ...e.sources.slice(0, 3).map(x => { const n = x.node; return (n && n.nodeType === 1 ? (n.id ? '#' + n.id : n.tagName.toLowerCase() + '.' + [...n.classList].slice(0, 2).join('.')) : 'text')
      + ' y' + Math.round(x.previousRect.y) + '>' + Math.round(x.currentRect.y); })]); } })
  .observe({type: 'layout-shift', buffered: true}); } catch (e) {}
"""

SCROLL = """(() => {
  const els = [document.scrollingElement, ...document.querySelectorAll('main, main *')];
  let best = null, gap = 80;
  for (const el of els) {
    const g = el.scrollHeight - el.clientHeight;
    if (g <= gap || el.clientHeight < 200) continue;
    const o = el === document.scrollingElement ? 'auto' : getComputedStyle(el).overflowY;
    if (!/auto|scroll/.test(o)) continue;
    best = el; gap = g;
  }
  if (!best) return 0;
  best.scrollTop = Math.min(gap, 600);
  return best.scrollTop;
})()"""

OVERFLOW = """(() => {
  const se = document.scrollingElement, wide = [];
  if (se.scrollWidth > innerWidth + 1)
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed') {
        wide.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + [...el.classList].slice(0, 2).join('.')) + ' ' + Math.round(r.right));
        if (wide.length > 4) break;
      }
    }
  return {scroll: se.scrollWidth, view: innerWidth, wide};
})()"""

# Panels that cut content off (overflow hidden/clip) with nothing inside them able to scroll:
# the content below the fold can't be reached.
CLIPPED = """(() => {
  const canScroll = (el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 2;
  const out = [];
  for (const e of document.querySelectorAll('body, main, main *')) {
    if (e.clientHeight < 200 || e.scrollHeight <= e.clientHeight + 40) continue;
    if (!/hidden|clip/.test(getComputedStyle(e).overflowY)) continue;
    if ([...e.querySelectorAll('*')].some(canScroll)) continue;
    let a = e.parentElement, scrolls = false;
    for (; a; a = a.parentElement) if (canScroll(a)) { scrolls = true; break; }
    if (scrolls || (e !== document.body && canScroll(document.scrollingElement))) continue;
    out.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 2).join('.')) + ` ${e.scrollHeight - e.clientHeight}px cut off`);
  }
  return out.slice(0, 4);
})()"""

# Elements whose hidden label (a font-size 0 text node) still takes part in a flex gap:
# an icon ends up off-centre by half the gap, a pill gets uneven padding.
OFF_CENTRE = """(() => {
  const out = {};
  for (const e of document.querySelectorAll('[data-cd-icon]')) {
    if (!e.offsetWidth) continue;
    const cs = getComputedStyle(e);
    if (!/flex/.test(cs.display) || cs.fontSize !== '0px' || !(parseFloat(cs.columnGap) > 0)) continue;
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const shown = (p) => { const s = getComputedStyle(e, p); return s.display !== 'none' && s.content !== 'none'; };
    if (!shown('::before') && !shown('::after') && ![...e.children].some(c => c.offsetWidth)) continue;
    const k = e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 2).join('.');
    out[k] = (out[k] || 0) + 1;
  }
  return Object.entries(out).map(([k, n]) => n > 1 ? `${k} ×${n}` : k);
})()"""


class CDP:
    """Just enough of the Chrome DevTools Protocol over a hand-rolled WebSocket."""

    def __init__(self, ws_url):
        host, path = ws_url[len('ws://'):].split('/', 1)
        h, p = host.split(':')
        self.s = socket.create_connection((h, int(p)), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f'GET /{path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\n'
                        f'Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            buf += self.s.recv(4096)
        self.buf = buf.split(b'\r\n\r\n', 1)[1]
        self.next_id = 0
        self.events = []

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.s.recv(1 << 20)
            if not chunk:
                raise ConnectionError('devtools closed')
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _frame(self):
        b1, b2 = self._read(2)
        n = b2 & 0x7f
        if n == 126:
            n = struct.unpack('>H', self._read(2))[0]
        elif n == 127:
            n = struct.unpack('>Q', self._read(8))[0]
        return b1 & 0x80, b1 & 0x0f, self._read(n)

    def _message(self):
        data = b''
        while True:
            fin, op, payload = self._frame()
            if op >= 8:   # ping, pong, close
                continue
            data += payload
            if fin:
                return json.loads(data)

    def _post(self, method, params):
        self.next_id += 1
        msg = json.dumps({'id': self.next_id, 'method': method, 'params': params}).encode()
        head = bytes([0x81])
        n = len(msg)
        head += bytes([0x80 | n]) if n < 126 else (bytes([0x80 | 126]) + struct.pack('>H', n) if n < 65536
                                                   else bytes([0x80 | 127]) + struct.pack('>Q', n))
        mask = os.urandom(4)
        self.s.sendall(head + mask + bytes(c ^ mask[i % 4] for i, c in enumerate(msg)))
        return self.next_id

    def _event(self, m):
        self.events.append(m)
        if m.get('method') == 'Page.javascriptDialogOpening':
            # alert/confirm/beforeunload would block every later call; leave a note and dismiss it
            p = m['params']
            self.events.append({'method': 'Log.entryAdded', 'params': {'entry': {
                'level': 'error', 'text': f"js {p.get('type')} dialog: {p.get('message', '')[:120]}"}}})
            self._post('Page.handleJavaScriptDialog', {'accept': p.get('type') == 'beforeunload'})

    def send(self, method, **params):
        want = self._post(method, params)
        while True:
            m = self._message()
            if m.get('id') == want:
                if 'error' in m:
                    raise RuntimeError(f"{method}: {m['error']}")
                return m.get('result', {})
            if 'method' in m:
                self._event(m)

    def eval(self, expr):
        r = self.send('Runtime.evaluate', expression=expr, returnByValue=True, awaitPromise=True)
        return r.get('result', {}).get('value')

    def pump(self, secs):
        """Collect events for a while (console errors arrive this way)."""
        end = time.time() + secs
        while (left := end - time.time()) > 0:
            # whole messages only: a timeout mid-frame would lose the frame header
            if self.buf or select.select([self.s], [], [], min(left, 0.1))[0]:
                m = self._message()
                if 'method' in m:
                    self._event(m)


class Checker:
    def __init__(self, base, out):
        self.base, self.out = base.rstrip('/'), out
        self.boot_id = None
        self.results = []

    def start(self):
        shutil.rmtree(PROFILE, ignore_errors=True)
        self.proc = subprocess.Popen([
            'chromium', '--headless=new', f'--remote-debugging-port={PORT}', f'--user-data-dir={PROFILE}',
            f'--window-size={W},{H}', '--hide-scrollbars', '--force-device-scale-factor=1', '--no-first-run',
            '--disable-gpu', '--no-proxy-server', '--password-store=basic', '--allow-file-access-from-files', '--disable-features=Translate', 'about:blank'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json'))
                page = next(t for t in tabs if t['type'] == 'page')
                break
            except Exception:
                time.sleep(0.2)
        else:
            raise SystemExit('chromium did not start')
        self.c = CDP(page['webSocketDebuggerUrl'])
        for d in ('Page', 'Runtime', 'Log'):
            self.c.send(f'{d}.enable')
        self.size(W, H)

    def stop(self):
        self.proc.terminate()
        try:
            self.proc.wait(10)
        except subprocess.TimeoutExpired:
            self.proc.kill()
        shutil.rmtree(PROFILE, ignore_errors=True)

    def size(self, w, h, mobile=False):
        self.c.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=mobile)

    def lang(self, code):
        if self.boot_id:
            self.c.send('Page.removeScriptToEvaluateOnNewDocument', identifier=self.boot_id)
        source = BOOT % json.dumps(code)
        if LOOK:
            source = 'try { localStorage.setItem("bothy.look.v1", %s); } catch (e) {}\n' % json.dumps(json.dumps(LOOK)) + source
        self.boot_id = self.c.send('Page.addScriptToEvaluateOnNewDocument', source=source)['identifier']

    step = 'start'

    def shot(self, name):
        self.step = 'shot ' + name
        data = self.c.send('Page.captureScreenshot', format='png')['data']
        with open(os.path.join(self.out, 'shots', name + '.png'), 'wb') as f:
            f.write(base64.b64decode(data))
        return name

    def load(self, path, settle=2.5):
        self.c.events.clear()
        self.c.send('Page.navigate', url='about:blank')
        self.c.send('Page.navigate', url=self.base + path)
        self.c.pump(0.35)
        early = self.c.send('Page.captureScreenshot', format='png')['data']
        self.c.pump(settle)
        return early

    def errors(self):
        errs = []
        for e in self.c.events:
            m, p = e.get('method'), e.get('params', {})
            if m == 'Runtime.exceptionThrown':
                d = p['exceptionDetails']
                errs.append('exception: ' + (d.get('exception', {}).get('description') or d.get('text', ''))[:200])
            elif m == 'Runtime.consoleAPICalled' and p.get('type') == 'error':
                errs.append('console: ' + ' '.join(str(a.get('value', a.get('description', ''))) for a in p['args'])[:200])
            elif m == 'Log.entryAdded' and p['entry']['level'] == 'error' and not p['entry'].get('url', '').endswith('/favicon.ico'):
                errs.append('log: ' + p['entry']['text'][:200] + (' ' + p['entry'].get('url', '') if p['entry'].get('url') else ''))
        return errs

    def page(self, key, path):
        r = {'key': key, 'path': path, 'shots': []}
        self.lang('en')
        # The deck keeps its browser profile, so measure a second visit (pages remember sizes).
        self.step = 'warm-up'
        self.load(path, 1.5)
        self.step = 'load'
        early = self.load(path)
        with open(os.path.join(self.out, 'shots', key + '.early.png'), 'wb') as f:
            f.write(base64.b64decode(early))
        r['shots'].append(key + '.early')
        r['shots'].append(self.shot(key))
        self.step = 'measure'
        r['cls'] = round(self.c.eval('window.__cls || 0') or 0, 4)
        r['shifts'] = self.c.eval('window.__shifts || []') or []
        r['errors'] = self.errors()
        r['off_centre'] = self.c.eval(OFF_CENTRE) or []
        r['clipped'] = self.c.eval(CLIPPED) or []
        self.step = 'scroll'
        if self.c.eval(SCROLL):
            time.sleep(0.4)
            r['shots'].append(self.shot(key + '.scrolled'))

        if key in TABBED:
            n = self.c.eval("[...document.querySelectorAll('[role=tab]')].filter(t => t.offsetParent).length") or 0
            for i in range(min(n, 6)):
                self.c.eval(f"[...document.querySelectorAll('[role=tab]')].filter(t => t.offsetParent)[{i}].click()")
                time.sleep(0.6)
                r['shots'].append(self.shot(f'{key}.tab{i + 1}'))
        for name, js in STATES.get(key, []):
            self.load(path, 2)
            self.c.eval(js)
            time.sleep(0.8)
            r['shots'].append(self.shot(f'{key}.{name}'))

        self.step = 'german'
        self.lang('de')
        self.load(path)
        r['shots'].append(self.shot(key + '.de'))
        r['de_leftovers'] = self.c.eval(r"""(() => {
          const words = /\b(Loading|Refresh|Search|Settings|Open|Close|Save|Cancel|Delete|Back|Ready|Error|No results|items?|messages?|yet)\b/;
          const out = new Set();
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            const n = w.currentNode, el = n.parentElement;
            if (!el || !el.offsetParent || el.closest('pre, code, script, style, [translate=no], .terminal-panel, [class*="log"], [id*="log" i]')) continue;
            const t = n.textContent.trim();
            if (t && t.length < 60 && words.test(t)) out.add(t);
          }
          return [...out].slice(0, 12);
        })()""") or []

        self.lang('en')
        self.size(390, 844, mobile=True)
        self.load(path, 2)
        r['shots'].append(self.shot(key + '.phone'))
        r['overflow'] = self.c.eval(OVERFLOW)
        self.size(W, H)
        return r

    def run(self, pages):
        os.makedirs(os.path.join(self.out, 'shots'), exist_ok=True)
        self.start()
        try:
            for key, path in pages:
                t = time.time()
                try:
                    r = self.page(key, path)
                except Exception as e:
                    r = {'key': key, 'path': path, 'shots': [], 'fail': f'{e} (during {self.step})'}
                    self.stop()
                    self.start()
                r['secs'] = round(time.time() - t, 1)
                self.results.append(r)
                print(f"{key:14} cls {r.get('cls', '-'):<7} errors {len(r.get('errors', []))}  "
                      f"{'OVERFLOW ' if (r.get('overflow') or {}).get('wide') else ''}{r.get('fail', '')}", flush=True)
        finally:
            self.stop()

    def diff(self, prev):
        """Pixel-compare against the previous run, inside Chromium (no PIL on the device)."""
        pairs = []
        for r in self.results:
            for s in r['shots']:
                if s.endswith('.early'):
                    continue
                old = os.path.join(prev, 'shots', s + '.png') if prev else ''
                pairs.append([s, os.path.exists(old) and old])
        page = os.path.join(self.out, '_diff.html')
        with open(page, 'w') as f:
            f.write('<!doctype html><canvas id=c></canvas>')
        self.start()
        out = {}
        try:
            self.c.send('Page.navigate', url='file://' + page)
            self.c.pump(1)
            for s, old in pairs:
                if not old:
                    out[s] = None
                    continue
                res = self.c.eval("""(async (a, b) => {
                  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
                  const [A, B] = await Promise.all([load(a), load(b)]);
                  const w = Math.max(A.width, B.width), h = Math.max(A.height, B.height);
                  const c = document.getElementById('c'); c.width = w; c.height = h;
                  const x = c.getContext('2d');
                  x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, w, h).data;
                  x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0); const img = x.getImageData(0, 0, w, h), db = img.data;
                  let n = 0;
                  for (let i = 0; i < da.length; i += 4) {
                    const d = Math.abs(da[i] - db[i]) + Math.abs(da[i+1] - db[i+1]) + Math.abs(da[i+2] - db[i+2]);
                    if (d > 30) { n++; db[i] = 255; db[i+1] = 40; db[i+2] = 90; db[i+3] = 255; }
                    else { const g = (db[i] + db[i+1] + db[i+2]) / 3 * 0.35; db[i] = db[i+1] = db[i+2] = g; }
                  }
                  if (!n) return {pct: 0};
                  x.putImageData(img, 0, 0);
                  return {pct: +(100 * n / (w * h)).toFixed(2), png: c.toDataURL('image/png').split(',')[1]};
                })(%s, %s)""" % (json.dumps('file://' + old), json.dumps('file://' + os.path.join(self.out, 'shots', s + '.png'))))
                if res and res.get('png'):
                    with open(os.path.join(self.out, 'shots', s + '.diff.png'), 'wb') as f:
                        f.write(base64.b64decode(res.pop('png')))
                out[s] = res and res.get('pct')
        finally:
            self.stop()
            os.remove(page)
        return out


def validator():
    try:
        out = subprocess.run(['/usr/local/bin/bothy-web-validate-v3', '/var/www/html', '--json'],
                             capture_output=True, text=True, timeout=300).stdout
        return len(json.loads(out).get('errors', []))
    except Exception as e:
        return f'failed: {e}'


def report(out, results, diffs, prev, meta):
    esc = html.escape
    prev_rel = os.path.relpath(prev, out) if prev else None
    rows = []
    for r in results:
        flags = []
        if r.get('fail'):
            flags.append(f"<b class=bad>failed: {esc(r['fail'])}</b>")
        if r.get('cls', 0) > 0.05:
            flags.append(f"<b class=bad>layout shift {r['cls']}</b> {esc(json.dumps(r.get('shifts')))}")
        elif r.get('cls'):
            flags.append(f"shift {r['cls']}")
        for e in r.get('errors', []):
            flags.append(f"<span class=bad>{esc(e)}</span>")
        ov = r.get('overflow') or {}
        if ov.get('wide'):
            flags.append(f"<b class=bad>phone overflow {ov['scroll']}px &gt; {ov['view']}px</b> {esc(', '.join(ov['wide']))}")
        if r.get('clipped'):
            flags.append(f"<b class=bad>content can't be scrolled to</b> {esc(', '.join(r['clipped']))}")
        if r.get('off_centre'):
            flags.append(f"<b class=bad>hidden label adds a gap (icon off-centre / uneven padding)</b> {esc(', '.join(r['off_centre']))}")
        if r.get('de_leftovers'):
            flags.append('English in German: ' + esc(' · '.join(r['de_leftovers'])))
        shots = []
        for s in r['shots']:
            d = diffs.get(s)
            tag = 'new' if d is None else ('same' if d < NOISE else f'{d}% changed')
            cls = 'chg' if d and d >= NOISE else ''
            old = f"<a href='{prev_rel}/shots/{s}.png'>before</a> · " if prev_rel and d is not None else ''
            dif = f"<a href='shots/{s}.diff.png'>diff</a> · " if d else ''
            shots.append(f"<figure class='{cls}'><a href='shots/{s}.png'><img loading=lazy src='shots/{s}.png'></a>"
                         f"<figcaption>{esc(s)} · {old}{dif}<span>{tag}</span></figcaption></figure>")
        rows.append(f"<section id='{esc(r['key'])}'><h2>{esc(r['key'])} <small>{esc(r['path'])} · {r.get('secs')}s</small></h2>"
                    f"<ul>{''.join(f'<li>{f}</li>' for f in flags) or '<li class=ok>no findings</li>'}</ul>"
                    f"<div class=grid>{''.join(shots)}</div></section>")
    changed = sum(1 for v in diffs.values() if v and v >= NOISE)
    issues = sum(1 for r in results if r.get('fail') or r.get('cls', 0) > 0.05 or r.get('errors') or (r.get('overflow') or {}).get('wide') or r.get('off_centre') or r.get('clipped'))
    doc = f"""<!doctype html><meta charset=utf-8><title>Render check {esc(meta['run'])}</title>
<style>body{{font:14px system-ui;background:#111618;color:#e6ecec;margin:0 16px 40px}}h1{{font-size:20px}}h2{{font-size:16px;margin:28px 0 6px}}
small{{color:#8a9a9a;font-weight:400}}.bad{{color:#ff8a8a}}.ok{{color:#7fd3a0}}ul{{margin:4px 0 10px;padding-left:18px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}}figure{{margin:0;border:1px solid #2a3436;border-radius:8px;overflow:hidden}}
figure.chg{{border-color:#d9a441}}img{{width:100%;display:block;background:#000}}figcaption{{padding:6px 8px;color:#9aaaaa;font-size:12px}}
a{{color:#7cc7c0}}figure.chg span{{color:#e8b85a}}</style>
<h1>Render check {esc(meta['run'])}</h1>
<p>Release {esc(meta['release'])} · validator errors {meta['validator']} · {len(results)} pages · {sum(len(r['shots']) for r in results)} screenshots ·
{changed} changed since {esc(os.path.basename(prev) if prev else 'nothing (first run)')} · {issues} pages with findings</p>
{''.join(rows)}"""
    with open(os.path.join(out, 'index.html'), 'w') as f:
        f.write(doc)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://127.0.0.1')
    ap.add_argument('--only', default='')
    ap.add_argument('--look', default='', help='Appearance as JSON, such as {"theme": "night"}')
    a = ap.parse_args()
    global LOOK
    LOOK = json.loads(a.look) if a.look else None
    pages = [p for p in PAGES if not a.only or p[1] in a.only.split(',') or p[0] in a.only.split(',')]
    runs = sorted(d for d in glob.glob(os.path.join(OUT_ROOT, '2*')) if os.path.isfile(os.path.join(d, 'results.json')))
    prev = runs[-1] if runs else None
    run = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    # A partial run (--only) is compared with the last full run but never becomes the baseline.
    out = os.path.join(OUT_ROOT, ('look-' if LOOK else 'partial-' if a.only else '') + run)
    try:
        release = json.load(open('/var/lib/bothy-release/active.json')).get('id', '?')
    except Exception:
        release = subprocess.run("ls -td ~/rf-bundles/*/ | head -1 | xargs basename", shell=True,
                                 capture_output=True, text=True).stdout.strip()
    ck = Checker(a.base, out)
    ck.run(pages)
    diffs = ck.diff(prev)
    meta = {'run': run, 'release': release, 'validator': validator(), 'previous': prev and os.path.basename(prev)}
    with open(os.path.join(out, 'results.json'), 'w') as f:
        json.dump({'meta': meta, 'pages': ck.results, 'diffs': diffs}, f, indent=1)
    report(out, ck.results, diffs, prev, meta)
    link = os.path.join(OUT_ROOT, 'latest')
    if os.path.islink(link):
        os.remove(link)
    os.symlink(out, link)
    print(f"\n{out}/index.html  validator {meta['validator']}  changed {sum(1 for v in diffs.values() if v and v >= NOISE)}")
    for s, v in sorted(diffs.items(), key=lambda x: -(x[1] or 0)):
        if v and v >= NOISE:
            print(f'  {v:6.2f}%  {s}')


if __name__ == '__main__':
    main()
