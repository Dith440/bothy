/* BOTHY_TERMINAL_APP_V1_0_3_KEYBOARD_INPUT */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');
  const translations = {
    en: {
      kicker: 'LOCAL SYSTEM CONSOLE', title: 'Terminal',
      intro: 'A real shell on this Bothy, in the Bothy interface. Commands run as user; use sudo when needed.',
      account: 'Account', session: 'Session', shell: 'SHELL', raspberryShell: 'Bothy terminal',
      newSession: 'New session', clear: 'Clear', lock: 'Lock', disconnected: 'Terminal disconnected',
      reconnectHint: 'Start a new session to reconnect.', unlockKicker: 'AUTHENTICATION REQUIRED',
      unlockTitle: 'Unlock the local terminal',
      unlockCopy: 'Sign in with your user on this Bothy. This is only needed when terminal access from other devices is switched on. The password is never stored.',
      username: 'Username', password: 'Password', unlock: 'Unlock terminal',
      safety: 'Automatic sign-in on this Bothy · remote devices remain blocked by default',
      lockedStatus: 'Locked · authenticate to start a shell',
      readySession: 'Ready',
      sudoHint: 'Commands with sudo ask for the password as usual.',
      checking: 'Checking', allowed: 'Local access', denied: 'This Bothy only', locked: 'Locked', connected: 'Connected',
      connecting: 'Connecting…', authenticating: 'Authenticating…', authFailed: 'Authentication failed.',
      serviceUnavailable: 'The terminal isn’t answering.', ready: 'Shell connected · click inside the terminal to type',
      closing: 'Locking terminal…'
    },
    de: {
      kicker: 'LOKALE SYSTEMKONSOLE', title: 'Terminal',
      intro: 'Eine echte Shell auf diesem Bothy, in der Bothy-Oberfläche. Befehle laufen als user; für Administration sudo verwenden.',
      account: 'Konto', session: 'Sitzung', shell: 'SHELL', raspberryShell: 'Bothy-Terminal',
      newSession: 'Neue Sitzung', clear: 'Leeren', lock: 'Sperren', disconnected: 'Terminal getrennt',
      reconnectHint: 'Starte eine neue Sitzung, um die Verbindung wiederherzustellen.', unlockKicker: 'ANMELDUNG ERFORDERLICH',
      unlockTitle: 'Lokales Terminal entsperren',
      unlockCopy: 'Melde dich mit deinem Benutzer auf diesem Bothy an. Das ist nur nötig, wenn der Terminalzugriff von anderen Geräten eingeschaltet ist. Das Passwort wird nie gespeichert.',
      username: 'Benutzername', password: 'Passwort', unlock: 'Terminal entsperren',
      safety: 'Automatische Anmeldung auf diesem Bothy · entfernte Geräte bleiben standardmäßig gesperrt',
      lockedStatus: 'Gesperrt · anmelden, um eine Shell zu starten',
      readySession: 'Bereit',
      sudoHint: 'Administrative Befehle verwenden weiterhin die normale sudo-Bestätigung.',
      checking: 'Prüfen', allowed: 'Lokaler Zugriff', denied: 'Nur dieses Bothy', locked: 'Gesperrt', connected: 'Verbunden',
      connecting: 'Verbinden…', authenticating: 'Anmelden…', authFailed: 'Anmeldung fehlgeschlagen.',
      serviceUnavailable: 'Terminal-Dienst ist nicht verfügbar.', ready: 'Shell verbunden · zum Tippen in das Terminal klicken',
      closing: 'Terminal wird gesperrt…'
    }
  };

  let language = 'en';
  function currentLanguage() {
    try {
      return String(localStorage.getItem('bothy.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
    } catch (_) { return 'en'; }
  }
  function t(key) { return translations[language]?.[key] || translations.en[key] || key; }
  function applyLanguage(value) {
    language = String(value).toLowerCase().startsWith('de') ? 'de' : 'en';
    document.documentElement.lang = language;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (translations[language]?.[key]) el.textContent = translations[language][key];
    });
    updateStatusText();
  }

  const colorClasses = Array.from({ length: 16 }, (_, i) => `term-fg-${i}`);
  const bgClasses = Array.from({ length: 16 }, (_, i) => `term-bg-${i}`);
  const palette256 = (n) => {
    n = Math.max(0, Math.min(255, Number(n) || 0));
    if (n < 16) return null;
    if (n < 232) {
      const x = n - 16, r = Math.floor(x / 36), g = Math.floor((x % 36) / 6), b = x % 6;
      const v = (p) => p === 0 ? 0 : 55 + p * 40;
      return `rgb(${v(r)},${v(g)},${v(b)})`;
    }
    const v = 8 + (n - 232) * 10;
    return `rgb(${v},${v},${v})`;
  };
  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  class MiniTerminal {
    constructor(element, sendResponse) {
      this.el = element;
      this.sendResponse = sendResponse;
      this.cols = 100;
      this.rows = 30;
      this.historyLimit = 1200;
      this.history = [];
      this.screen = [];
      this.row = 0;
      this.col = 0;
      this.saved = { row: 0, col: 0 };
      this.style = this.defaultStyle();
      this.state = 'normal';
      this.sequence = '';
      this.oscEscape = false;
      this.cursorVisible = true;
      this.renderQueued = false;
      this.altSaved = null;
      this.scrollTop = 0;
      this.scrollBottom = this.rows - 1;
      this.reset(false);
    }
    defaultStyle() { return { fg: 7, bg: null, fgCss: '', bgCss: '', bold: false, dim: false, underline: false, inverse: false }; }
    blankCell(style = this.defaultStyle()) { return { ch: ' ', style: { ...style } }; }
    blankRow() { return Array.from({ length: this.cols }, () => this.blankCell()); }
    reset(clearHistory = true) {
      if (clearHistory) this.history = [];
      this.screen = Array.from({ length: this.rows }, () => this.blankRow());
      this.row = 0; this.col = 0; this.saved = { row: 0, col: 0 };
      this.style = this.defaultStyle(); this.state = 'normal'; this.sequence = '';
      this.cursorVisible = true; this.scrollTop = 0; this.scrollBottom = this.rows - 1;
      this.queueRender();
    }
    resize(cols, rows) {
      cols = Math.max(20, Math.min(300, Math.floor(cols || 100)));
      rows = Math.max(8, Math.min(200, Math.floor(rows || 30)));
      if (cols === this.cols && rows === this.rows) return;
      const old = this.screen;
      const newScreen = Array.from({ length: rows }, () => Array.from({ length: cols }, () => this.blankCell()));
      const copyRows = Math.min(rows, old.length);
      const oldStart = Math.max(0, old.length - copyRows);
      const newStart = Math.max(0, rows - copyRows);
      for (let r = 0; r < copyRows; r++) {
        const src = old[oldStart + r];
        for (let c = 0; c < Math.min(cols, src.length); c++) newScreen[newStart + r][c] = src[c];
      }
      this.cols = cols; this.rows = rows; this.screen = newScreen;
      this.row = Math.max(0, Math.min(rows - 1, newStart + Math.max(0, this.row - oldStart)));
      this.col = Math.max(0, Math.min(cols - 1, this.col));
      this.scrollTop = 0; this.scrollBottom = rows - 1;
      this.queueRender();
    }
    write(text) {
      for (const ch of String(text)) this.consume(ch);
      this.queueRender();
    }
    consume(ch) {
      if (this.state === 'osc') {
        if (this.oscEscape && ch === '\\') { this.state = 'normal'; this.sequence = ''; this.oscEscape = false; return; }
        this.oscEscape = ch === '\x1b';
        if (ch === '\x07') { this.state = 'normal'; this.sequence = ''; this.oscEscape = false; }
        return;
      }
      if (this.state === 'charset') { this.state = 'normal'; return; }
      if (this.state === 'csi') {
        const code = ch.codePointAt(0);
        if (code >= 0x40 && code <= 0x7e) {
          this.processCSI(this.sequence, ch); this.sequence = ''; this.state = 'normal';
        } else if (this.sequence.length < 80) this.sequence += ch;
        else { this.sequence = ''; this.state = 'normal'; }
        return;
      }
      if (this.state === 'esc') {
        this.state = 'normal';
        if (ch === '[') { this.state = 'csi'; this.sequence = ''; return; }
        if (ch === ']') { this.state = 'osc'; this.sequence = ''; this.oscEscape = false; return; }
        if (ch === '(' || ch === ')') { this.state = 'charset'; return; }
        if (ch === '7') { this.saved = { row: this.row, col: this.col }; return; }
        if (ch === '8') { this.row = this.saved.row; this.col = this.saved.col; return; }
        if (ch === 'D') { this.index(); return; }
        if (ch === 'M') { this.reverseIndex(); return; }
        if (ch === 'E') { this.col = 0; this.index(); return; }
        if (ch === 'c') { this.reset(false); return; }
        return;
      }
      if (ch === '\x1b') { this.state = 'esc'; return; }
      if (ch === '\r') { this.col = 0; return; }
      if (ch === '\n' || ch === '\v' || ch === '\f') { this.index(); return; }
      if (ch === '\b') { this.col = Math.max(0, this.col - 1); return; }
      if (ch === '\t') { const next = Math.min(this.cols - 1, (Math.floor(this.col / 8) + 1) * 8); while (this.col < next) this.put(' '); return; }
      if (ch === '\x07' || ch < ' ') return;
      this.put(ch);
    }
    put(ch) {
      if (this.col >= this.cols) { this.col = 0; this.index(); }
      this.screen[this.row][this.col] = { ch, style: { ...this.style } };
      this.col += 1;
      if (this.col >= this.cols) { this.col = 0; this.index(); }
    }
    index() {
      if (this.row === this.scrollBottom) this.scrollUp(1);
      else this.row = Math.min(this.rows - 1, this.row + 1);
    }
    reverseIndex() {
      if (this.row === this.scrollTop) this.scrollDown(1);
      else this.row = Math.max(0, this.row - 1);
    }
    scrollUp(count = 1) {
      for (let i = 0; i < count; i++) {
        const removed = this.screen.splice(this.scrollTop, 1)[0];
        if (this.scrollTop === 0 && this.scrollBottom === this.rows - 1) {
          this.history.push(removed);
          if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
        }
        this.screen.splice(this.scrollBottom, 0, this.blankRow());
      }
    }
    scrollDown(count = 1) {
      for (let i = 0; i < count; i++) {
        this.screen.splice(this.scrollBottom, 1);
        this.screen.splice(this.scrollTop, 0, this.blankRow());
      }
    }
    params(raw, fallback = 0) {
      const cleaned = raw.replace(/^[?>!]/, '');
      if (!cleaned) return [fallback];
      return cleaned.split(';').map((v) => v === '' ? fallback : Number(v)).map((v) => Number.isFinite(v) ? v : fallback);
    }
    processCSI(raw, final) {
      const priv = raw.startsWith('?');
      const p = this.params(raw, final === 'm' ? 0 : 1);
      const n = Math.max(1, p[0] || 1);
      switch (final) {
        case 'A': this.row = Math.max(this.scrollTop, this.row - n); break;
        case 'B': this.row = Math.min(this.scrollBottom, this.row + n); break;
        case 'C': this.col = Math.min(this.cols - 1, this.col + n); break;
        case 'D': this.col = Math.max(0, this.col - n); break;
        case 'E': this.row = Math.min(this.scrollBottom, this.row + n); this.col = 0; break;
        case 'F': this.row = Math.max(this.scrollTop, this.row - n); this.col = 0; break;
        case 'G': this.col = Math.max(0, Math.min(this.cols - 1, n - 1)); break;
        case 'd': this.row = Math.max(0, Math.min(this.rows - 1, n - 1)); break;
        case 'H': case 'f':
          this.row = Math.max(0, Math.min(this.rows - 1, (p[0] || 1) - 1));
          this.col = Math.max(0, Math.min(this.cols - 1, (p[1] || 1) - 1));
          break;
        case 'J': this.eraseDisplay(p[0] || 0); break;
        case 'K': this.eraseLine(p[0] || 0); break;
        case 'm': this.sgr(this.params(raw, 0)); break;
        case 's': this.saved = { row: this.row, col: this.col }; break;
        case 'u': this.row = this.saved.row; this.col = this.saved.col; break;
        case 'S': this.scrollUp(n); break;
        case 'T': this.scrollDown(n); break;
        case '@': this.insertChars(n); break;
        case 'P': this.deleteChars(n); break;
        case 'X': this.eraseChars(n); break;
        case 'L': this.insertLines(n); break;
        case 'M': this.deleteLines(n); break;
        case 'r':
          this.scrollTop = Math.max(0, Math.min(this.rows - 1, (p[0] || 1) - 1));
          this.scrollBottom = Math.max(this.scrollTop, Math.min(this.rows - 1, (p[1] || this.rows) - 1));
          this.row = this.scrollTop; this.col = 0; break;
        case 'h': case 'l':
          if (priv && p.includes(25)) this.cursorVisible = final === 'h';
          if (priv && (p.includes(1049) || p.includes(47) || p.includes(1047))) this.altScreen(final === 'h');
          break;
        case 'n':
          if ((p[0] || 0) === 6) this.sendResponse?.(`\x1b[${this.row + 1};${this.col + 1}R`);
          break;
        case 'c': this.sendResponse?.('\x1b[?1;2c'); break;
        default: break;
      }
    }
    eraseDisplay(mode) {
      if (mode === 2 || mode === 3) {
        this.screen = Array.from({ length: this.rows }, () => this.blankRow());
        if (mode === 3) this.history = [];
        this.row = 0; this.col = 0; return;
      }
      if (mode === 0) {
        this.eraseLine(0);
        for (let r = this.row + 1; r < this.rows; r++) this.screen[r] = this.blankRow();
      } else if (mode === 1) {
        this.eraseLine(1);
        for (let r = 0; r < this.row; r++) this.screen[r] = this.blankRow();
      }
    }
    eraseLine(mode) {
      if (mode === 2) this.screen[this.row] = this.blankRow();
      else if (mode === 1) for (let c = 0; c <= this.col; c++) this.screen[this.row][c] = this.blankCell();
      else for (let c = this.col; c < this.cols; c++) this.screen[this.row][c] = this.blankCell();
    }
    eraseChars(n) { for (let c = this.col; c < Math.min(this.cols, this.col + n); c++) this.screen[this.row][c] = this.blankCell(); }
    insertChars(n) {
      const row = this.screen[this.row];
      row.splice(this.col, 0, ...Array.from({ length: Math.min(n, this.cols) }, () => this.blankCell()));
      row.length = this.cols;
    }
    deleteChars(n) {
      const row = this.screen[this.row];
      row.splice(this.col, Math.min(n, this.cols - this.col));
      while (row.length < this.cols) row.push(this.blankCell());
    }
    insertLines(n) {
      if (this.row < this.scrollTop || this.row > this.scrollBottom) return;
      for (let i = 0; i < n; i++) { this.screen.splice(this.row, 0, this.blankRow()); this.screen.splice(this.scrollBottom + 1, 1); }
    }
    deleteLines(n) {
      if (this.row < this.scrollTop || this.row > this.scrollBottom) return;
      for (let i = 0; i < n; i++) { this.screen.splice(this.row, 1); this.screen.splice(this.scrollBottom, 0, this.blankRow()); }
    }
    altScreen(enable) {
      if (enable && !this.altSaved) {
        this.altSaved = { screen: this.screen, history: this.history, row: this.row, col: this.col, saved: this.saved };
        this.history = []; this.screen = Array.from({ length: this.rows }, () => this.blankRow()); this.row = 0; this.col = 0;
      } else if (!enable && this.altSaved) {
        ({ screen: this.screen, history: this.history, row: this.row, col: this.col, saved: this.saved } = this.altSaved);
        this.altSaved = null;
      }
    }
    sgr(params) {
      if (!params.length) params = [0];
      for (let i = 0; i < params.length; i++) {
        const code = params[i];
        if (code === 0) this.style = this.defaultStyle();
        else if (code === 1) this.style.bold = true;
        else if (code === 2) this.style.dim = true;
        else if (code === 4) this.style.underline = true;
        else if (code === 7) this.style.inverse = true;
        else if (code === 22) { this.style.bold = false; this.style.dim = false; }
        else if (code === 24) this.style.underline = false;
        else if (code === 27) this.style.inverse = false;
        else if (code >= 30 && code <= 37) { this.style.fg = code - 30; this.style.fgCss = ''; }
        else if (code === 39) { this.style.fg = 7; this.style.fgCss = ''; }
        else if (code >= 40 && code <= 47) { this.style.bg = code - 40; this.style.bgCss = ''; }
        else if (code === 49) { this.style.bg = null; this.style.bgCss = ''; }
        else if (code >= 90 && code <= 97) { this.style.fg = code - 90 + 8; this.style.fgCss = ''; }
        else if (code >= 100 && code <= 107) { this.style.bg = code - 100 + 8; this.style.bgCss = ''; }
        else if ((code === 38 || code === 48) && params[i + 1] === 5 && params[i + 2] != null) {
          const css = palette256(params[i + 2]);
          if (code === 38) { this.style.fg = params[i + 2] < 16 ? params[i + 2] : null; this.style.fgCss = css || ''; }
          else { this.style.bg = params[i + 2] < 16 ? params[i + 2] : null; this.style.bgCss = css || ''; }
          i += 2;
        } else if ((code === 38 || code === 48) && params[i + 1] === 2 && params[i + 4] != null) {
          const css = `rgb(${params[i + 2]},${params[i + 3]},${params[i + 4]})`;
          if (code === 38) { this.style.fg = null; this.style.fgCss = css; }
          else { this.style.bg = null; this.style.bgCss = css; }
          i += 4;
        }
      }
    }
    styleKey(style) { return [style.fg, style.bg, style.fgCss, style.bgCss, style.bold, style.dim, style.underline, style.inverse].join('|'); }
    styleAttrs(style, cursor = false) {
      const classes = [];
      if (style.fg != null) classes.push(colorClasses[style.fg] || '');
      if (style.bg != null) classes.push(bgClasses[style.bg] || '');
      if (style.bold) classes.push('term-bold'); if (style.dim) classes.push('term-dim');
      if (style.underline) classes.push('term-underline'); if (style.inverse) classes.push('term-inverse');
      if (cursor) classes.push('terminal-cursor', this.cursorVisible ? '' : 'hidden');
      const css = [];
      if (style.fgCss) css.push(`color:${style.fgCss}`); if (style.bgCss) css.push(`background:${style.bgCss}`);
      return `${classes.filter(Boolean).length ? ` class="${classes.filter(Boolean).join(' ')}"` : ''}${css.length ? ` style="${css.join(';')}"` : ''}`;
    }
    renderRow(cells, rowIndex, isScreen) {
      let html = '', run = '', runStyle = null, runKey = '';
      const flush = () => {
        if (!runStyle || !run) return;
        html += `<span${this.styleAttrs(runStyle)}>${escHtml(run)}</span>`;
        run = ''; runStyle = null; runKey = '';
      };
      for (let c = 0; c < this.cols; c++) {
        const cell = cells[c] || this.blankCell();
        const cursor = isScreen && rowIndex === this.row && c === this.col;
        if (cursor) {
          flush();
          html += `<span${this.styleAttrs(cell.style, true)}>${escHtml(cell.ch || ' ')}</span>`;
          continue;
        }
        const key = this.styleKey(cell.style);
        if (runStyle && key !== runKey) flush();
        if (!runStyle) { runStyle = cell.style; runKey = key; }
        run += cell.ch || ' ';
      }
      flush();
      return html.replace(/(?:<span[^>]*>\s*<\/span>)+$/g, '') || '&nbsp;';
    }
    queueRender() {
      if (this.renderQueued) return;
      this.renderQueued = true;
      requestAnimationFrame(() => { this.renderQueued = false; this.render(); });
    }
    render() {
      const nearBottom = this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 48;
      const history = this.history.slice(-500);
      let html = '';
      history.forEach((row) => { html += `<div class="terminal-line history">${this.renderRow(row, -1, false)}</div>`; });
      this.screen.forEach((row, index) => { html += `<div class="terminal-line">${this.renderRow(row, index, true)}</div>`; });
      this.el.innerHTML = html;
      if (nearBottom) this.el.scrollTop = this.el.scrollHeight;
    }
  }

  const state = { authenticated: false, allowed: true, autoLogin: true, connected: false, user: 'user', ws: null, reconnecting: false };
  const screen = $('terminalScreen');
  const input = $('terminalInput');
  const term = new MiniTerminal(screen, (data) => sendInput(data));

  function ensureTerminalMenu() {
    const menu = document.querySelector('.cf-apps-menu');
    if (!menu || menu.querySelector('[data-page="terminal"]')) return;
    const link = document.createElement('a');
    link.href = `${location.protocol}//${location.hostname}/terminal/`;
    link.dataset.cyPath = '/terminal/'; link.dataset.page = 'terminal'; link.dataset.cdIcon = 'tools';
    link.dataset.labelEn = 'Terminal'; link.dataset.labelDe = 'Terminal'; link.setAttribute('role', 'menuitem');
    link.innerHTML = '<span data-cd-menu-label>Terminal</span>';
    menu.append(link);
  }

  function updateStatusText() {
    const accessPill = $('accessPill');
    accessPill.classList.toggle('denied', !state.allowed);
    accessPill.classList.toggle('locked', state.allowed && !state.authenticated);
    $('accessText').textContent = !state.allowed ? t('denied') : t('allowed');
    $('accountName').textContent = state.user || 'user';
    $('sessionText').textContent = state.connected ? t('connected') : (state.authenticated ? t('readySession') : t('locked'));
    if (!state.authenticated) setConnection('lockedStatus');
  }

  /** The line under the terminal. Its colour says connected, wrong or neither. */
  function setConnection(key) {
    const line = $('connectionStatus');
    line.textContent = t(key);
    line.dataset.state = key === 'ready' ? 'ok' : key === 'serviceUnavailable' ? 'bad' : '';
  }

  function setControls() {
    $('reconnectBtn').disabled = !state.authenticated;
    $('interruptBtn').disabled = !state.connected;
    $('clearBtn').disabled = !state.connected;
    $('logoutBtn').hidden = !state.authenticated || state.autoLogin;
    $('loginForm').hidden = state.authenticated || state.autoLogin || !state.allowed;
    if (!state.authenticated) $('terminalDisconnected').hidden = true;
    updateStatusText();
  }

  async function api(path, options = {}) {
    const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...options });
    let data = {};
    try { data = await response.json(); } catch (_) { data = { ok: false, error: `HTTP ${response.status}` }; }
    if (!response.ok) throw Object.assign(new Error(data.error || `HTTP ${response.status}`), { status: response.status, data });
    return data;
  }

  async function refreshStatus(autoConnect = true) {
    try {
      const data = await api('/terminal/api/status');
      state.allowed = data.client_allowed !== false;
      state.authenticated = Boolean(data.authenticated);
      state.autoLogin = Boolean(data.auto_login_active);
      state.user = data.user || 'user';
      $('username').value = state.user;
      setControls();
      if (!state.allowed) {
        $('loginError').textContent = t('denied');
        $('loginBtn').disabled = true;
      } else if (state.authenticated && autoConnect && !state.connected) connect();
      else $('loginBtn').disabled = false;
    } catch (error) {
      state.allowed = false; state.authenticated = false; state.autoLogin = false; state.connected = false;
      setControls(); $('loginError').textContent = t('serviceUnavailable'); $('loginBtn').disabled = true;
    }
  }

  function terminalSize() {
    const sample = document.createElement('span');
    sample.textContent = 'MMMMMMMMMM';
    Object.assign(sample.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', font: getComputedStyle(screen).font });
    document.body.append(sample);
    const charWidth = Math.max(5, sample.getBoundingClientRect().width / 10);
    const lineHeight = Math.max(12, parseFloat(getComputedStyle(screen).lineHeight) || 18);
    sample.remove();
    return {
      cols: Math.max(20, Math.floor((screen.clientWidth - 32) / charWidth)),
      rows: Math.max(8, Math.floor((screen.clientHeight - 32) / lineHeight))
    };
  }

  function resizeTerminal() {
    const size = terminalSize();
    term.resize(size.cols, size.rows);
    if (state.ws?.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify({ type: 'resize', ...size }));
  }

  function connect() {
    if (!state.authenticated || !state.allowed) return;
    if (state.ws) { try { state.ws.close(); } catch (_) {} }
    state.connected = false; $('terminalDisconnected').hidden = true;
    setConnection('connecting');
    const size = terminalSize(); term.resize(size.cols, size.rows);
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/terminal/ws?cols=${size.cols}&rows=${size.rows}`);
    ws.binaryType = 'arraybuffer'; state.ws = ws;
    ws.onopen = () => {
      state.connected = true; state.reconnecting = false; setControls();
      setConnection('ready'); $('terminalDisconnected').hidden = true;
      setTimeout(() => { resizeTerminal(); focusTerminal(); }, 40);
    };
    ws.onmessage = (event) => {
      if (typeof event.data === 'string') term.write(event.data);
      else term.write(dec.decode(new Uint8Array(event.data), { stream: true }));
    };
    ws.onerror = () => { setConnection('serviceUnavailable'); };
    ws.onclose = () => {
      if (state.ws !== ws) return;
      state.connected = false; setControls();
      if (state.authenticated) $('terminalDisconnected').hidden = false;
      if (state.autoLogin && !state.reconnecting) {
        state.reconnecting = true;
        setTimeout(() => refreshStatus(true), 500);
      }
    };
  }

  function sendInput(data) {
    if (!data || state.ws?.readyState !== WebSocket.OPEN) return;
    state.ws.send(JSON.stringify({ type: 'input', data }));
  }

  function focusTerminal() {
    try { input.focus({ preventScroll: true }); }
    catch (_) { input.focus(); }
  }

  function specialKey(event) {
    if (event.ctrlKey && event.shiftKey && event.code === 'KeyC') {
      const selected = String(window.getSelection() || '');
      if (selected && navigator.clipboard) navigator.clipboard.writeText(selected).catch(() => {});
      event.preventDefault(); return true;
    }
    if (event.ctrlKey && event.shiftKey && event.code === 'KeyV') {
      if (navigator.clipboard) navigator.clipboard.readText().then(sendInput).catch(() => {});
      event.preventDefault(); return true;
    }
    if (event.ctrlKey && !event.metaKey && event.key.length === 1) {
      const upper = event.key.toUpperCase();
      const code = upper.charCodeAt(0);
      if (code >= 64 && code <= 95) {
        sendInput(String.fromCharCode(code - 64)); event.preventDefault(); return true;
      }
    }
    const map = {
      Enter: '\r', Backspace: '\x7f', Tab: '\t', Escape: '\x1b',
      ArrowUp: '\x1b[A', ArrowDown: '\x1b[B', ArrowRight: '\x1b[C', ArrowLeft: '\x1b[D',
      Home: '\x1b[H', End: '\x1b[F', Insert: '\x1b[2~', Delete: '\x1b[3~',
      PageUp: '\x1b[5~', PageDown: '\x1b[6~',
      F1: '\x1bOP', F2: '\x1bOQ', F3: '\x1bOR', F4: '\x1bOS', F5: '\x1b[15~', F6: '\x1b[17~',
      F7: '\x1b[18~', F8: '\x1b[19~', F9: '\x1b[20~', F10: '\x1b[21~', F11: '\x1b[23~', F12: '\x1b[24~'
    };
    if (map[event.key]) {
      sendInput((event.altKey ? '\x1b' : '') + map[event.key]); event.preventDefault(); return true;
    }
    if (event.altKey && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      sendInput('\x1b' + event.key); event.preventDefault(); return true;
    }
    // Send normal physical-keyboard characters directly. Relying only on the
    // hidden textarea input event made clicks focus the visible terminal
    // surface in Chromium, leaving printable keys with no receiver.
    if (!event.ctrlKey && !event.metaKey && !event.isComposing && event.key.length === 1) {
      sendInput(event.key); event.preventDefault(); return true;
    }
    return false;
  }

  async function login(event) {
    event.preventDefault();
    if (!state.allowed) return;
    const button = $('loginBtn'); const error = $('loginError');
    button.disabled = true; error.textContent = ''; setConnection('authenticating');
    const password = $('password').value;
    try {
      const data = await api('/terminal/api/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('username').value, password })
      });
      $('password').value = ''; state.authenticated = true; state.user = data.user || 'user';
      term.reset(true); setControls(); connect();
    } catch (err) {
      error.textContent = err.message || t('authFailed'); setConnection('lockedStatus');
      $('password').select();
    } finally { button.disabled = !state.allowed; }
  }

  async function logout() {
    setConnection('closing');
    if (state.ws) { try { state.ws.close(); } catch (_) {} state.ws = null; }
    try { await api('/terminal/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch (_) {}
    state.authenticated = false; state.autoLogin = false; state.connected = false; term.reset(true); setControls();
    $('password').value = ''; setTimeout(() => $('password').focus(), 0);
  }

  function bind() {
    $('loginForm').addEventListener('submit', login);
    $('logoutBtn').addEventListener('click', logout);
    $('reconnectBtn').addEventListener('click', () => { term.reset(true); connect(); });
    $('interruptBtn').addEventListener('click', () => { sendInput('\x03'); focusTerminal(); });
    $('clearBtn').addEventListener('click', () => { sendInput('\x0c'); focusTerminal(); });
    // Focus the real textarea after Chromium completes its normal click focus
    // step. This keeps typing reliable without disabling text selection.
    screen.addEventListener('click', focusTerminal);
    screen.addEventListener('keydown', specialKey);
    input.addEventListener('keydown', specialKey);
    input.addEventListener('beforeinput', (event) => {
      if (state.composing || event.isComposing) return;
      let text = '';
      if (event.inputType === 'insertText' || event.inputType === 'insertCompositionText') text = event.data || '';
      else if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') text = '\r';
      if (text && event.cancelable) {
        event.preventDefault();
        sendInput(text);
        input.value = '';
      }
    });
    input.addEventListener('compositionstart', () => { state.composing = true; });
    input.addEventListener('compositionend', (event) => {
      const text = event.data || input.value;
      state.composing = false;
      if (text) sendInput(text);
      input.value = '';
    });
    // Fallback for virtual keyboards and browsers that do not expose a
    // cancelable beforeinput event.
    input.addEventListener('input', () => {
      if (state.composing) return;
      if (input.value) sendInput(input.value);
      input.value = '';
    });
    input.addEventListener('paste', (event) => {
      const text = event.clipboardData?.getData('text/plain');
      if (text) { event.preventDefault(); sendInput(text); input.value = ''; }
    });
    window.addEventListener('resize', () => setTimeout(resizeTerminal, 80));
    if ('ResizeObserver' in window) new ResizeObserver(() => resizeTerminal()).observe(screen);
    window.addEventListener('bothyLanguageChanged', (event) => applyLanguage(event.detail?.lang || currentLanguage()));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.authenticated && !state.connected) refreshStatus(true); });
  }

  function boot() {
    ensureTerminalMenu(); applyLanguage(currentLanguage()); bind(); term.reset(true); resizeTerminal(); setControls(); refreshStatus(true);
    setTimeout(ensureTerminalMenu, 300);
  }

  // Test hooks are inert in the browser unless a test harness creates the
  // object before this script loads.
  if (globalThis.__BOTHY_TERMINAL_TEST_HOOKS__) {
    Object.assign(globalThis.__BOTHY_TERMINAL_TEST_HOOKS__, { state, input, screen, focusTerminal, specialKey, sendInput });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
