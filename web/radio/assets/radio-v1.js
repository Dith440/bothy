/* BOTHY_RADIO_V1: the Radio page. Talks to services/sdr/sdr_server.py through /api/sdr/. */
(() => {
  'use strict';
  const API = '/api/sdr/';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const german = () => (document.documentElement.lang || '').startsWith('de');
  const t = (en, de) => german() ? de : en;
  const locale = () => german() ? 'de-DE' : 'en-GB';
  const num = (value, digits = 0, most = digits) => value.toLocaleString(locale(), {minimumFractionDigits: digits, maximumFractionDigits: most, useGrouping: digits === 0});
  const mhz = freq => num(freq / 1e6, freq % 100000 ? 3 : 1, 5);
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(child => child != null));
    return node;
  };
  const store = {
    get(key, other) { try { return JSON.parse(localStorage.getItem('bothy-radio-' + key)) ?? other; } catch { return other; } },
    set(key, value) { try { localStorage.setItem('bothy-radio-' + key, JSON.stringify(value)); } catch { /* private window */ } },
  };
  const ago = seconds => seconds < 60 ? t(`${Math.round(seconds)} s ago`, `vor ${Math.round(seconds)} s`) :
    seconds < 3600 ? t(`${Math.round(seconds / 60)} min ago`, `vor ${Math.round(seconds / 60)} min`) :
    t(`${Math.round(seconds / 3600)} h ago`, `vor ${Math.round(seconds / 3600)} h`);

  // [English, German, from, to, mode, step, start]; channels are counted from `from`
  const BANDS = [
    ['FM radio', 'UKW-Radio', 87.5e6, 108e6, 'wfm', 100000, 99.5e6],
    ['Aircraft radio', 'Flugfunk', 118e6, 137e6, 'am', 25000, 121.5e6],
    ['Marine radio', 'Seefunk', 156e6, 162.05e6, 'nfm', 25000, 156.8e6],
    ['PMR446', 'PMR446', 446.00625e6, 446.19375e6, 'nfm', 12500, 446.00625e6],
    ['CB radio', 'CB-Funk', 26.965e6, 27.405e6, 'nfm', 10000, 27.065e6],
    ['Amateur 2 m', 'Amateurfunk 2 m', 144e6, 146e6, 'nfm', 12500, 145.5e6],
    ['Amateur 70 cm', 'Amateurfunk 70 cm', 430e6, 440e6, 'nfm', 12500, 433.5e6],
    ['Shortwave 49 m', 'Kurzwelle 49 m', 5.9e6, 6.2e6, 'am', 5000, 6.07e6],
    ['Shortwave 31 m', 'Kurzwelle 31 m', 9.4e6, 9.9e6, 'am', 5000, 9.6e6],
    ['Amateur 40 m', 'Amateurfunk 40 m', 7e6, 7.2e6, 'lsb', 100, 7.1e6],
    ['Amateur 20 m', 'Amateurfunk 20 m', 14e6, 14.35e6, 'usb', 100, 14.2e6],
    ['Medium wave', 'Mittelwelle', 531e3, 1.602e6, 'am', 9000, 999e3],
  ];
  const MODE = {
    wfm: {step: 100000, widths: [120000, 150000, 180000, 200000]},
    nfm: {step: 12500, widths: [8000, 12500, 16000, 25000]},
    am: {step: 5000, widths: [5000, 6000, 9000, 12000]},
    usb: {step: 100, widths: [1800, 2400, 2700, 3500]},
    lsb: {step: 100, widths: [1800, 2400, 2700, 3500]},
  };
  const MODE_NAME = {wfm: ['FM', 'UKW'], nfm: ['FM narrow', 'FM schmal'], am: ['AM', 'AM'], usb: ['USB', 'USB'], lsb: ['LSB', 'LSB']};
  const STEPS = [10, 100, 1000, 5000, 9000, 10000, 12500, 25000, 100000, 1000000];
  const GAINS = [0, 3.7, 8.7, 14.4, 19.7, 25.4, 29.7, 33.8, 38.6, 43.4, 49.6];
  const SPANS = [2048000, 1024000, 512000, 256000, 128000, 64000, 32000];
  const RANGES = [
    ['FM radio', 'UKW-Radio', 87.5, 108], ['Aircraft radio', 'Flugfunk', 118, 137], ['VHF', 'VHF', 137, 174], ['DAB', 'DAB', 174, 230],
    ['UHF', 'UHF', 400, 470], ['868 MHz', '868 MHz', 862, 870], ['Shortwave', 'Kurzwelle', 2, 30], ['Everything', 'Alles', 24, 1700],
  ];
  const LOWEST = 500000, HIGHEST = 1766000000;

  const PROBLEMS = {
    'no-stick': ['No RTL-SDR stick found. Plug it into a USB port.', 'Kein RTL-SDR-Stick gefunden. Stecke ihn in einen USB-Anschluss.'],
    'tv-driver': ['Linux is using the stick as a TV receiver. Run the setup below, then plug the stick in again.', 'Linux benutzt den Stick als Fernsehempfänger. Führe die Einrichtung unten aus und stecke den Stick neu ein.', 'sudo bothy-sdr-setup'],
    'no-driver': ['The driver for the stick is missing. Install it in the Terminal (needs internet, takes a few minutes):', 'Der Treiber für den Stick fehlt. Installiere ihn im Terminal (braucht Internet, dauert ein paar Minuten):', 'sudo bothy-sdr-setup'],
    'no-rtl433': ['The program that reads sensors is missing. Install it in the Terminal (needs internet):', 'Das Programm, das Sensoren liest, fehlt. Installiere es im Terminal (braucht Internet):', 'sudo bothy-sdr-setup'],
    'no-multimon': ['The program that reads APRS is missing. Install it in the Terminal (needs internet):', 'Das Programm, das APRS liest, fehlt. Installiere es im Terminal (braucht Internet):', 'sudo bothy-sdr-setup'],
    busy: ['The stick didn’t answer. Another program may be using it; if not, unplug it and plug it in again.', 'Der Stick antwortet nicht. Vielleicht benutzt ihn ein anderes Programm; sonst stecke ihn aus und wieder ein.'],
    lost: ['The connection to the stick broke off. Check that it is plugged in, then start again.', 'Die Verbindung zum Stick ist abgebrochen. Prüfe, ob er eingesteckt ist, und starte neu.'],
    failed: ['Something went wrong in the radio service. Start again.', 'Im Radio-Dienst ist etwas schiefgegangen. Starte neu.'],
    full: ['Too many pages are listening already.', 'Es hören schon zu viele Seiten zu.'],
    offline: ['The radio service isn’t running.', 'Der Radio-Dienst läuft nicht.'],
    range: ['The range must lie between 0.5 and 1766 MHz and be at least 0.2 MHz wide.', 'Der Bereich muss zwischen 0,5 und 1766 MHz liegen und mindestens 0,2 MHz breit sein.'],
  };

  const state = {
    tab: 'radio', status: null, tool: null, problem: '',
    radio: {freq: 99500000, mode: 'wfm', width: 0, gain: 'auto', squelch: 0, span: 2048000},
    step: 0, live: null, results: {}, bands: {sensors: store.get('sensors', '433.92'), aprs: store.get('aprs', '144.8')},
    range: 0, own: null, plane: '',
  };

  // ---- the service
  async function call(path, body) {
    let answer, data;
    try {
      answer = await fetch(API + path, body ? {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Bothy-SDR': '1'}, body: JSON.stringify(body)} : {cache: 'no-store'});
      data = await answer.json();
    } catch {
      throw new Error('offline');
    }
    if (answer.status >= 502) throw new Error('offline');
    if (!answer.ok || data.ok === false) throw new Error(data.error || 'failed');
    return data;
  }

  function complain(code) {
    if (state.problem === code) return;
    state.problem = code;
    showNotice();
  }

  function showNotice() {
    const text = PROBLEMS[state.problem];
    const box = $('#notice');
    box.hidden = !text;
    box.replaceChildren();
    if (text) box.append(t(text[0], text[1]), ...(text[2] ? [el('br'), el('code', {textContent: text[2]})] : []));
  }

  function takeStatus(status) {
    const before = state.status;
    state.status = status;
    state.tool = status.tool;
    if (!before) {
      // Values from the service, which remembers the last station; a running radio has its current ones.
      Object.assign(state.radio, status.radio, status.tool === 'radio' ? status.settings : {});
      state.step = 0;
    }
    if (status.error) complain(status.error);
    else if (!status.stick) complain('no-stick');
    else if (status.stick.tv) complain('tv-driver');
    else if (!status.programs.driver) complain('no-driver');
    else if (['no-stick', 'tv-driver', 'no-driver', 'offline'].includes(state.problem)) complain('');
    if (state.tool === 'radio' && !stream.on && !document.hidden) stream.open();
    render();
  }

  async function run(body) {
    complain('');
    try {
      takeStatus(await call('run', body));
      return true;
    } catch (error) {
      complain(error.message === 'invalid' && body.tool === 'scan' ? 'range' : error.message);
      return false;
    }
  }

  async function refresh() {
    try { takeStatus(await call('status')); } catch (error) { state.tool = null; complain(error.message); render(); }
  }

  async function poll(tool) {
    try {
      const data = await call('results?tool=' + tool);
      state.results[tool] = data;
      if (data.error) complain(data.error);
      if (!data.running && state.tool === tool) { state.tool = null; refresh(); }
    } catch (error) { complain(error.message); }
    render();
  }

  // ---- sound
  const sound = {
    context: null, gain: null, next: 0, record: null,
    // The context runs at the rate of the sound, so that the pieces join without a gap. Needs a tap to start.
    start() {
      if (!this.context) {
        const Context = window.AudioContext || window.webkitAudioContext;
        try { this.context = new Context({sampleRate: 32000, latencyHint: 'playback'}); } catch { this.context = new Context(); }
        this.gain = this.context.createGain();
        this.gain.connect(this.context.destination);
        this.volume();
      }
      this.context.resume();
    },
    get on() { return this.context?.state === 'running'; },
    volume() { if (this.gain) this.gain.gain.value = ($('#volume').value / 100) ** 2 * 1.6; },
    play(bytes) {
      const data = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
      if (this.record) this.record.add(data);
      if (!this.on) return;
      const now = this.context.currentTime;
      if (this.next < now + 0.02) this.next = now + 0.3;       // at the start, or the network was too slow
      if (this.next > now + 1.2) return;                       // too far behind: leaves a piece out to catch up
      const buffer = this.context.createBuffer(1, data.length, 32000), out = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) out[i] = data[i] / 32768;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.gain);
      source.start(this.next);
      this.next += buffer.duration;
    },
  };

  const MOST = 30 * 60 * 32000;                                // half an hour, about 115 MB
  function toggleRecording() {
    if (sound.record) {
      const {parts, size, name} = sound.record;
      sound.record = null;
      if (size) {
        const head = new DataView(new ArrayBuffer(44));
        const text = (at, value) => [...value].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
        text(0, 'RIFF'); head.setUint32(4, 36 + size * 2, true); text(8, 'WAVEfmt ');
        head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
        head.setUint32(24, 32000, true); head.setUint32(28, 64000, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true);
        text(36, 'data'); head.setUint32(40, size * 2, true);
        const link = el('a', {href: URL.createObjectURL(new Blob([head, ...parts], {type: 'audio/wav'})), download: name});
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      }
    } else {
      const now = new Date(), two = n => String(n).padStart(2, '0');
      sound.record = {parts: [], size: 0, began: Date.now(),
        name: `Radio ${(state.radio.freq / 1e6).toFixed(3)} MHz ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}-${two(now.getMinutes())}.wav`,
        add(data) { this.parts.push(data.slice()); this.size += data.length; if (this.size >= MOST) toggleRecording(); }};
    }
    render();
  }

  // ---- the stream: blocks of type (1 byte), length (4 bytes), data
  const stream = {
    on: false, abort: null,
    async open() {
      if (this.on) return;
      this.on = true;
      const abort = this.abort = new AbortController();
      let rest = new Uint8Array(0);
      try {
        const answer = await fetch(API + 'stream', {signal: abort.signal, cache: 'no-store'});
        if (!answer.ok) throw new Error((await answer.json()).error);
        const reader = answer.body.getReader();
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          const all = new Uint8Array(rest.length + value.length);
          all.set(rest); all.set(value, rest.length);
          const view = new DataView(all.buffer);
          let at = 0;
          while (at + 5 <= all.length) {
            const size = view.getUint32(at + 1, true);
            if (at + 5 + size > all.length) break;
            this.take(all[at], all.slice(at + 5, at + 5 + size));
            at += 5 + size;
          }
          rest = all.slice(at);
        }
      } catch (error) {
        if (!abort.signal.aborted && error.message === 'full') complain('full');
      }
      if (this.abort !== abort) return;
      this.on = false;
      state.live = null;
      if (sound.record) toggleRecording();
      if (!abort.signal.aborted) refresh();
      render();
    },
    close() { this.abort?.abort(); },
    take(kind, bytes) {
      if (kind === 2) sound.play(bytes);
      else if (kind === 1) scope.line(bytes);
      else if (kind === 3) {
        const live = JSON.parse(new TextDecoder().decode(bytes));
        if (live.stopped) { if (live.error) complain(live.error); return; }
        state.live = live;
        // Another page may have tuned; our own last change may still be on the way.
        if (Date.now() - tuning.last > 800) {
          const keep = JSON.stringify(state.radio);
          for (const key of ['freq', 'mode', 'gain', 'squelch', 'span']) state.radio[key] = live[key];
          if (keep !== JSON.stringify(state.radio)) render();
        }
        showSignal();
      }
    },
  };

  // ---- tuning
  const tuning = {last: 0, timer: 0, waiting: {}};
  function change(values) {
    const mode = values.mode && values.mode !== state.radio.mode;
    Object.assign(state.radio, values);
    if (mode) { state.radio.width = 0; state.step = 0; values.width = 0; }
    tuning.last = Date.now();
    if (state.tool === 'radio') {
      Object.assign(tuning.waiting, values);
      if (!tuning.timer) tuning.timer = setTimeout(async () => {
        const body = tuning.waiting;
        tuning.waiting = {};
        tuning.timer = 0;
        tuning.last = Date.now();
        try { await call('run', {tool: 'radio', ...body}); } catch (error) { complain(error.message); }
      }, 90);
    }
    render();
  }
  const limit = freq => Math.max(LOWEST, Math.min(HIGHEST, Math.round(freq)));
  const bandAt = freq => BANDS.find(band => freq >= band[2] && freq <= band[3]);
  const step = () => {
    const band = bandAt(state.radio.freq);
    return state.step || (band && band[4] === state.radio.mode ? band[5] : MODE[state.radio.mode].step);
  };
  function onRaster(freq) {
    const size = step(), band = bandAt(freq), base = band && band[4] === state.radio.mode ? band[2] : 0;
    return limit(base + Math.round((freq - base) / size) * size);
  }
  const move = steps => {
    const size = step(), now = state.radio.freq, near = onRaster(now);
    // From between two channels, the first step goes to the next one.
    change({freq: limit(near === now || Math.sign(near - now) !== Math.sign(steps) ? near + steps * size : near + (steps - Math.sign(steps)) * size)});
  };
  async function tuneTo(freq, mode, more = {}) {
    freq = limit(freq);
    const body = {freq, mode, width: 0, ...more};
    if (state.tool === 'radio') { sound.start(); change(body); return; }
    Object.assign(state.radio, body);
    state.step = 0;
    select('radio');
    await startRadio();
  }
  async function startRadio() {
    sound.start();
    if (state.tool !== 'radio') {
      const {freq, mode, width, gain, squelch, span} = state.radio;
      scope.clear();
      await run({tool: 'radio', freq, mode, width, gain, squelch, span});
    }
    render();
  }

  // ---- spectrum and waterfall
  const COLOURS = (() => {
    const stops = [[0, 3, 7, 14], [.22, 10, 34, 74], [.45, 18, 106, 138], [.65, 60, 190, 140], [.82, 240, 214, 90], [1, 255, 250, 235]];
    return Array.from({length: 256}, (_, i) => {
      const x = i / 255, k = stops.findIndex((stop, j) => j && x <= stop[0]), a = stops[k - 1], b = stops[k], f = (x - a[0]) / (b[0] - a[0]);
      return [1, 2, 3].map(c => Math.round(a[c] + (b[c] - a[c]) * f));
    });
  })();

  /** A canvas in the size it has on the screen, with its context in CSS pixels. */
  function fit(canvas) {
    const box = canvas.getBoundingClientRect(), dense = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(box.width * dense), h = Math.round(box.height * dense);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const c = canvas.getContext('2d');
    c.setTransform(dense, 0, 0, dense, 0, 0);
    c.clearRect(0, 0, box.width, box.height);
    c.font = '12px system-ui, sans-serif';
    return [c, box.width, box.height];
  }
  const accent = () => getComputedStyle(document.body).getPropertyValue('--gaming-accent').trim() || '#63d7c9';
  function ticks(from, to, width) {
    const size = [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8].find(s => (to - from) / s <= width / 85) || 1e9;
    const out = [];
    for (let f = Math.ceil(from / size) * size; f <= to; f += size) out.push(f);
    return out;
  }

  const scope = {
    center: 0, span: 0, values: null, low: -80, high: -30, colour: '', queued: false,
    clear() { this.values = null; const c = $('#waterfall').getContext('2d'); c.clearRect(0, 0, 1024, 300); this.draw(); },
    line(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset), center = view.getFloat64(0, true), span = view.getFloat64(8, true);
      const values = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) values[i] = bytes[16 + i] / 2 - 130;
      const sorted = values.slice().sort();
      const fresh = !this.values || span !== this.span, speed = fresh ? 1 : .08;
      this.low += speed * (sorted[200] - 4 - this.low);
      this.high += speed * (Math.max(sorted[1015] + 6, sorted[200] + 26) - this.high);
      const canvas = $('#waterfall'), c = canvas.getContext('2d');
      if (span !== this.span) c.clearRect(0, 0, 1024, 300);
      // What was drawn moves down, and sideways when the middle has changed.
      const aside = span === this.span ? Math.round((this.center - center) / span * 1024) : 0;
      if (Math.abs(aside) < 1024) {
        c.globalCompositeOperation = 'copy';
        c.drawImage(canvas, aside, 1);
        c.globalCompositeOperation = 'source-over';
      } else c.clearRect(0, 0, 1024, 300);
      const row = c.createImageData(1024, 1), scale = 255 / (this.high - this.low);
      for (let i = 0; i < 1024; i++) {
        const colour = COLOURS[Math.max(0, Math.min(255, Math.round((values[i] - this.low) * scale)))];
        row.data.set(colour, i * 4);
        row.data[i * 4 + 3] = 255;
      }
      c.putImageData(row, 0, 0);
      Object.assign(this, {center, span, values});
      if (!this.queued && !document.hidden && state.tab === 'radio') { this.queued = true; requestAnimationFrame(() => { this.queued = false; this.draw(); }); }
    },
    x(freq, width) { return ((freq - this.center) / this.span + .5) * width; },
    draw() {
      const [c, w, h] = fit($('#spectrum'));
      $('#scopeEmpty').textContent = this.values ? '' : state.tool === 'radio' ? t('Starting…', 'Startet…') : t('Press Start to see and hear the radio.', 'Drücke Start, um das Radio zu sehen und zu hören.');
      if (!this.values) return;
      const colour = accent(), foot = 18, {freq, mode} = state.radio, width = state.radio.width || state.live?.width || 10000;
      const left = this.x(freq - (mode === 'usb' ? 0 : mode === 'lsb' ? width : width / 2), w), right = this.x(freq + (mode === 'lsb' ? 0 : mode === 'usb' ? width : width / 2), w);
      c.fillStyle = 'rgba(255,255,255,.14)';
      c.fillRect(left, 0, Math.max(2, right - left), h - foot);
      c.fillStyle = '#93a7b5';
      c.strokeStyle = 'rgba(255,255,255,.09)';
      c.textAlign = 'center';
      for (const f of ticks(this.center - this.span / 2, this.center + this.span / 2, w)) {
        const x = Math.round(this.x(f, w)) + .5;
        c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h - foot); c.stroke();
        if (x > 24 && x < w - 24) c.fillText(num(f / 1e6, 1, 3), x, h - 5);
      }
      c.beginPath();
      for (let i = 0; i < 1024; i++) {
        const y = (h - foot) * (1 - Math.max(0, Math.min(1, (this.values[i] - this.low) / (this.high - this.low))));
        i ? c.lineTo(i / 1023 * w, y) : c.moveTo(0, y);
      }
      c.strokeStyle = colour; c.lineWidth = 1.4; c.stroke();
      c.lineTo(w, h - foot); c.lineTo(0, h - foot); c.closePath();
      c.globalAlpha = .16; c.fillStyle = colour; c.fill(); c.globalAlpha = 1;
      const x = Math.round(this.x(freq, w)) + .5;
      c.strokeStyle = '#ff6b5e'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h - foot); c.stroke();
      c.lineWidth = 1;
      c.textAlign = 'left';
      let free = -1;
      for (const one of [...(state.status?.channels || [])].sort((a, b) => a.freq - b.freq)) {
        const at = this.x(one.freq, w);
        if (at < 0 || at > w || at < free) continue;
        c.fillStyle = '#ffd98a';
        c.fillRect(at, 0, 1, 14);
        c.fillText(one.name, at + 4, 11);
        free = at + 12 + c.measureText(one.name).width;
      }
    },
    /** The frequency under the pointer. */
    at(event) {
      const box = $('#scope').getBoundingClientRect();
      return this.center + ((event.clientX - box.left) / box.width - .5) * this.span;
    },
  };

  function showSignal() {
    const live = state.live, snr = live ? live.snr : 0;
    $('#signal').value = Math.min(40, snr);
    $('#signalText').textContent = !live ? '–' : `${snr < 5 ? t('Very weak', 'Sehr schwach') : snr < 12 ? t('Weak', 'Schwach') : snr < 22 ? t('Good', 'Gut') : t('Strong', 'Stark')} · ${num(snr)} dB`;
    if (sound.record) {
      const seconds = Math.round((Date.now() - sound.record.began) / 1000);
      $('#record').textContent = t('Save recording', 'Aufnahme sichern') + ` · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    }
  }

  // ---- what the page shows
  function fill(select, options, value) {
    const key = JSON.stringify([options, german()]);
    if (select.dataset.filled !== key) {
      select.dataset.filled = key;
      select.replaceChildren(...options.map(([v, text]) => el('option', {value: v, textContent: text})));
    }
    if (select.value !== String(value)) select.value = String(value);
  }
  const hz = value => value >= 1e6 ? num(value / 1e6, 0, 3) + ' MHz' : value >= 1000 ? num(value / 1000, 0, 2) + ' kHz' : value + ' Hz';
  /** Puts new content in only when it differs, so that a button under the finger stays the same button. */
  function put(target, key, make) {
    key = JSON.stringify([key, german()]);
    if (target.dataset.shown === key) return;
    target.dataset.shown = key;
    target.replaceChildren(...make());
  }
  const chip = (text, on, click, small) => {
    const button = el('button', {type: 'button', className: 'gaming-toggle', onclick: click}, text);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (small) button.append(' ', el('small', {textContent: small}));
    return button;
  };

  function setButton(button, text, icon) {
    if (button.textContent !== text) button.textContent = text;
    if (icon && button.dataset.cdIcon !== icon) button.dataset.cdIcon = icon;
  }

  function renderRadio() {
    const r = state.radio, on = state.tool === 'radio', band = bandAt(r.freq);
    setButton($('#play'), !on ? 'Start' : sound.on ? 'Stop' : t('Sound on', 'Ton an'), !on ? 'play' : sound.on ? 'stop' : 'speaker');
    const input = $('#freq');
    if (document.activeElement !== input) input.value = num(r.freq / 1e6, 3, 5);
    const slider = $('#scope');
    slider.setAttribute('aria-valuenow', r.freq);
    slider.setAttribute('aria-valuetext', mhz(r.freq) + ' MHz');
    $$('#modes [data-mode]').forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === r.mode ? 'true' : 'false'));
    $('#spanText').textContent = r.span >= 1e6 ? num(r.span / 1e6, 0, 0) + ' MHz' : num(r.span / 1000) + ' kHz';
    $('#zoomOut').disabled = r.span === SPANS[0];
    $('#zoomIn').disabled = r.span === SPANS[SPANS.length - 1];
    fill($('#step'), [[0, t('Automatic', 'Automatisch')], ...STEPS.map(s => [s, hz(s)])], state.step);
    fill($('#width'), [[0, t('Automatic', 'Automatisch')], ...MODE[r.mode].widths.map(s => [s, hz(s)])], r.width);
    fill($('#gain'), [['auto', t('Automatic', 'Automatisch')], ...GAINS.map(g => [g, num(g, 1) + ' dB'])], r.gain);
    if (document.activeElement !== $('#squelch')) $('#squelch').value = r.squelch;
    $('#squelchText').textContent = r.squelch ? r.squelch + ' dB' : t('Off', 'Aus');
    $('#record').disabled = !on;
    $('#record').classList.toggle('recording', !!sound.record);
    if (!sound.record) setButton($('#record'), t('Record', 'Aufnehmen'));
    put($('#bands'), band?.[0], () => BANDS.map(b => chip(t(b[0], b[1]), b === band, () => tuneTo(b[6], b[4], {span: b[5] < 1000 ? 128000 : b[5] > 50000 ? 2048000 : 512000}))));
    const channels = state.status?.channels || [], saved = channels.findIndex(one => one.freq === r.freq && one.mode === r.mode);
    $('#saveChannel').disabled = saved >= 0 || !state.status;
    setButton($('#saveChannel'), saved >= 0 ? t('Saved', 'Gespeichert') : t(`Save ${mhz(r.freq)}`, `${mhz(r.freq)} speichern`));
    put($('#channels'), [channels, saved], () => channels.length ? channels.map((one, i) => {
      const remove = el('button', {type: 'button', className: 'radio-chip-remove', textContent: '×', onclick: () => removeChannel(i)});
      remove.setAttribute('aria-label', t(`Remove ${one.name}`, `${one.name} entfernen`));
      return el('span', {className: 'radio-chip'}, chip(one.name, i === saved, () => tuneTo(one.freq, one.mode), one.name.includes(mhz(one.freq)) ? t(...MODE_NAME[one.mode]) : mhz(one.freq)), remove);
    }) : [t('Nothing saved yet. Tune to something and press Save.', 'Noch nichts gespeichert. Stelle etwas ein und drücke Speichern.')]);
    const find = state.results.find, finding = state.tool === 'find';
    setButton($('#find'), finding ? 'Stop' : t('Find stations', 'Sender suchen'), finding ? 'stop' : 'search');
    $('#findProgress').hidden = !finding;
    $('#findProgress').value = find?.done || 0;
    const stations = find?.stations || store.get('stations', []);
    put($('#stations'), [stations, r.freq, finding, !!find?.finished], () => stations.length ? stations.map(one => chip(mhz(one.freq), one.freq === r.freq && r.mode === 'wfm', () => tuneTo(one.freq, 'wfm'))) :
      [finding ? t('Listening to each channel, about 40 seconds…', 'Hört jeden Kanal ab, etwa 40 Sekunden…') : find?.finished ?
        t('No station was clear enough. Move the antenna to a window and away from chargers and screens, then try again.', 'Kein Sender war deutlich genug. Stelle die Antenne ans Fenster, weg von Ladegeräten und Bildschirmen, und versuche es noch einmal.') :
        t('Goes through 87.5 to 108 MHz once.', 'Geht 87,5 bis 108 MHz einmal durch.')]);
    if (!on) { if (state.live) state.live = null; showSignal(); }
    scope.draw();
  }

  const DIRECTIONS = [['N', 'N'], ['NE', 'NO'], ['E', 'O'], ['SE', 'SO'], ['S', 'S'], ['SW', 'SW'], ['W', 'W'], ['NW', 'NW']];
  const direction = degrees => t(...DIRECTIONS[Math.round(degrees / 45) % 8]);
  function way(from, to) {
    const rad = Math.PI / 180, a = from.lat * rad, b = to.lat * rad, d = (to.lon - from.lon) * rad;
    const h = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(d / 2) ** 2;
    const bearing = Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / rad;
    return {km: 12742 * Math.asin(Math.min(1, Math.sqrt(h))), bearing: (bearing + 360) % 360};
  }

  function renderAircraft() {
    const data = state.results.aircraft, on = state.tool === 'aircraft', planes = data?.aircraft || [], placed = planes.filter(p => 'lat' in p);
    const own = state.own || (placed.length ? {lat: placed.reduce((s, p) => s + p.lat, 0) / placed.length, lon: placed.reduce((s, p) => s + p.lon, 0) / placed.length} : null);
    for (const p of placed) p.way = way(own, p);
    const far = p => state.own && p.way ? p.way.km : 1e9;
    planes.sort((a, b) => far(a) - far(b) || a.icao.localeCompare(b.icao));
    put($('#planesHead'), [!!state.own], () => [t('Aircraft', 'Flugzeug'), t('Altitude', 'Höhe'), t('Speed', 'Tempo'), t('Heading', 'Kurs'), ...(state.own ? [t('From here', 'Von hier')] : []), t('Heard', 'Gehört')].map(text => el('th', {textContent: text})));
    $('#planes').replaceChildren(...planes.map(p => {
      const climb = p.climb > 250 ? ' ↑' : p.climb < -250 ? ' ↓' : '';
      const row = el('tr', {className: (p.age > 30 ? 'old ' : '') + (p.icao === state.plane ? 'chosen' : ''), onclick: () => { state.plane = state.plane === p.icao ? '' : p.icao; renderAircraft(); }},
        el('td', {}, el('strong', {textContent: p.flight || p.icao}), el('small', {textContent: p.flight ? p.icao : ''})),
        el('td', {textContent: p.ground ? t('On the ground', 'Am Boden') : 'alt' in p ? num(Math.round(p.alt * .3048 / 10) * 10) + ' m' + climb : '–'}),
        el('td', {textContent: 'speed' in p ? num(p.speed * 1.852) + ' km/h' : '–'}),
        el('td', {textContent: 'track' in p ? direction(p.track) : '–'}));
      if (state.own) row.append(el('td', {textContent: p.way ? `${num(p.way.km)} km ${direction(p.way.bearing)}` : '–'}));
      row.append(el('td', {textContent: ago(p.age)}));
      return row;
    }));
    $('#planesHead').parentElement.hidden = !planes.length;
    $('#planesEmpty').textContent = planes.length ? (state.own || !placed.length ? '' : t('Switch on GPS in Settings to see how far away they are.', 'Schalte in den Einstellungen GPS ein, um zu sehen, wie weit sie weg sind.')) :
      on ? t('Listening. Nothing heard yet.', 'Hört zu. Noch nichts empfangen.') : data?.messages === 0 ? t('Nothing was heard.', 'Es war nichts zu hören.') : t('Press Start to look for aircraft.', 'Drücke Start, um nach Flugzeugen zu suchen.');
    drawRadar(placed);
  }

  function drawRadar(placed) {
    const [c, w, h] = fit($('#radar')), middle = w / 2, most = Math.max(10, ...placed.map(p => p.way.km));
    const reach = [20, 50, 100, 200, 300, 500].find(r => r >= most * 1.05) || 600, scale = (middle - 22) / reach;
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.fillStyle = '#93a7b5'; c.textAlign = 'center';
    for (const part of [.25, .5, .75, 1]) {
      c.beginPath(); c.arc(middle, h / 2, part * reach * scale, 0, 7); c.stroke();
      if (part % .5 === 0) c.fillText(`${num(part * reach)} km`, middle, h / 2 - part * reach * scale + 13);
    }
    c.beginPath(); c.moveTo(middle, 22); c.lineTo(middle, h - 22); c.moveTo(22, h / 2); c.lineTo(w - 22, h / 2); c.stroke();
    c.fillText('N', middle, 14);
    c.fillStyle = state.own ? '#ff6b5e' : '#93a7b5';
    c.beginPath(); c.arc(middle, h / 2, 4, 0, 7); c.fill();
    const own = state.own || (placed.length ? {lat: placed.reduce((s, p) => s + p.lat, 0) / placed.length, lon: placed.reduce((s, p) => s + p.lon, 0) / placed.length} : null);
    const point = place => { const at = way(own, place), a = at.bearing * Math.PI / 180; return [middle + Math.sin(a) * at.km * scale, h / 2 - Math.cos(a) * at.km * scale]; };
    const colour = accent();
    drawRadar.points = [];
    for (const p of placed) {
      const [x, y] = point(p), chosen = p.icao === state.plane;
      drawRadar.points.push([x, y, p.icao]);
      c.globalAlpha = p.age > 30 ? .4 : 1;
      c.strokeStyle = colour; c.lineWidth = chosen ? 2 : 1;
      c.beginPath();
      p.trail.forEach(([lat, lon], i) => { const at = point({lat, lon}); i ? c.lineTo(...at) : c.moveTo(...at); });
      c.lineTo(x, y); c.stroke(); c.lineWidth = 1;
      c.save(); c.translate(x, y); c.rotate((p.track || 0) * Math.PI / 180);
      c.fillStyle = chosen ? '#ffd98a' : colour;
      c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(0, 3); c.lineTo(-6, 7); c.closePath(); c.fill(); c.restore();
      c.fillStyle = '#dfe9ef'; c.textAlign = x > w - 80 ? 'right' : 'left';
      c.fillText(p.flight || p.icao, x + (x > w - 80 ? -10 : 10), y + 4);
      c.globalAlpha = 1;
    }
  }

  const VALUES = {
    temperature_C: ['Temperature', 'Temperatur', '°C', 1], temperature_F: ['Temperature', 'Temperatur', '°F', 1], humidity: ['Humidity', 'Luftfeuchte', '%', 0],
    wind_avg_m_s: ['Wind', 'Wind', 'm/s', 1], wind_max_m_s: ['Gusts', 'Böen', 'm/s', 1], wind_avg_km_h: ['Wind', 'Wind', 'km/h', 0], wind_max_km_h: ['Gusts', 'Böen', 'km/h', 0],
    wind_dir_deg: ['Wind from', 'Wind aus', '°', 0], rain_mm: ['Rain', 'Regen', 'mm', 1], pressure_hPa: ['Air pressure', 'Luftdruck', 'hPa', 0],
    pressure_kPa: ['Tyre pressure', 'Reifendruck', 'kPa', 0], pressure_PSI: ['Tyre pressure', 'Reifendruck', 'psi', 1], pressure_bar: ['Tyre pressure', 'Reifendruck', 'bar', 2],
    moisture: ['Soil moisture', 'Bodenfeuchte', '%', 0], light_lux: ['Light', 'Licht', 'lx', 0], power_W: ['Power', 'Leistung', 'W', 0], energy_kWh: ['Energy', 'Energie', 'kWh', 1], depth_cm: ['Depth', 'Tiefe', 'cm', 0],
  };
  function renderSensors() {
    const data = state.results.sensors, list = data?.sensors || [];
    bandChips('sensors', $('#sensorBands'), ' MHz');
    $('#sensors').replaceChildren(...list.map(one => {
      const card = el('article', {className: 'radio-card'}, el('h3', {textContent: one.model}),
        el('small', {textContent: [one.id && `${t('No.', 'Nr.')} ${one.id}`, one.channel && `${t('Channel', 'Kanal')} ${one.channel}`, ago(one.age)].filter(Boolean).join(' · ')}));
      const values = {...one.values};
      if (typeof values.temperature_C === 'number') {
        card.append(el('div', {className: 'big', textContent: num(values.temperature_C, 1) + ' °C'}));
        delete values.temperature_C;
        if (one.history.length > 3) {
          const low = Math.min(...one.history), size = Math.max(1, Math.max(...one.history) - low);
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          line.setAttribute('viewBox', '0 0 100 30'); line.setAttribute('preserveAspectRatio', 'none'); line.setAttribute('aria-hidden', 'true');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
          path.setAttribute('points', one.history.map((v, i) => `${i / (one.history.length - 1) * 100},${27 - (v - low) / size * 24}`).join(' '));
          path.setAttribute('style', 'fill:none;stroke:currentColor;stroke-width:1.5;vector-effect:non-scaling-stroke');
          line.append(path); card.append(line);
        }
      }
      const rows = el('dl');
      for (const [key, value] of Object.entries(values)) {
        const known = VALUES[key];
        const text = key === 'battery_ok' ? (value ? t('Good', 'Gut') : t('Low', 'Schwach')) : key === 'wind_dir_deg' ? direction(value) :
          known && typeof value === 'number' ? `${num(value, known[3])} ${known[2]}` : typeof value === 'number' ? num(value, 0, 2) : value;
        rows.append(el('dt', {textContent: key === 'battery_ok' ? t('Battery', 'Batterie') : known ? t(known[0], known[1]) : key.replaceAll('_', ' ')}), el('dd', {textContent: text}));
      }
      card.append(rows);
      return card;
    }));
    $('#sensorsEmpty').textContent = list.length ? '' : state.tool === 'sensors' ? t('Listening. This can take a few minutes.', 'Hört zu. Das kann ein paar Minuten dauern.') :
      t('Press Start. Try 433.92 MHz first; some newer devices use 868.3 MHz.', 'Drücke Start. Versuche zuerst 433,92 MHz; manche neueren Geräte nutzen 868,3 MHz.');
  }

  function bandChips(tool, target, unit) {
    const all = state.status?.bands[tool] || [];
    put(target, [all, state.bands[tool]], () => all.map(band => chip(num(+band, 0, 3) + unit, band === state.bands[tool], () => {
      state.bands[tool] = band;
      store.set(tool, band);
      if (state.tool === tool) start(tool); else render();
    })));
  }

  const KINDS = {position: ['Position', 'Position'], weather: ['Weather', 'Wetter'], message: ['Message', 'Nachricht'], status: ['Status', 'Status'], other: ['Other', 'Anderes']};
  /** Weather reports are short codes: 225/004g009t041h87b10132 is wind from, wind, gusts (mph), °F, humidity, air pressure. */
  function weather(text) {
    const part = pattern => { const m = text.match(pattern); return m ? Number(m[1]) : null; }, out = [];
    const heat = part(/t(-?\d{2,3})/), wind = text.match(/^(\d{3})\/(\d{3})/), gusts = part(/g(\d{3})/), damp = part(/h(\d{2})/), air = part(/b(\d{5})/);
    if (heat !== null) out.push(num((heat - 32) / 1.8) + ' °C');
    if (wind) out.push(`${t('wind', 'Wind')} ${num(wind[2] * 1.609)} km/h ${t('from', 'aus')} ${direction(Number(wind[1]))}`);
    if (gusts !== null) out.push(`${t('gusts', 'Böen')} ${num(gusts * 1.609)} km/h`);
    if (damp !== null) out.push(`${t('humidity', 'Luftfeuchte')} ${damp || 100} %`);
    if (air !== null) out.push(num(air / 10) + ' hPa');
    return out.length ? out.join(', ') : text;
  }
  function renderAprs() {
    const data = state.results.aprs, list = data?.heard || [], on = state.tool === 'aprs';
    bandChips('aprs', $('#aprsBands'), ' MHz');
    $('#packets').replaceChildren(...list.map(one => {
      const at = 'lat' in one && state.own ? way(state.own, one) : null;
      const details = [one.kind === 'message' ? `${t('to', 'an')} ${one.to}: ${one.text}` : one.kind === 'weather' ? weather(one.text) : one.text,
        'lat' in one ? (at ? `${num(at.km, at.km < 10 ? 1 : 0)} km ${direction(at.bearing)}` : `${one.lat.toFixed(4)}, ${one.lon.toFixed(4)}`) : ''].filter(Boolean).join(' · ');
      return el('li', {}, el('strong', {textContent: one.call}), el('span', {textContent: details}), el('small', {textContent: `${t(...KINDS[one.kind])} · ${ago(one.age)}`}));
    }));
    $('#packetsEmpty').textContent = list.length ? '' : on ? t('Listening. Nothing heard yet.', 'Hört zu. Noch nichts empfangen.') :
      t('Press Start. Europe uses 144.8 MHz, North America 144.39 MHz.', 'Drücke Start. Europa nutzt 144,8 MHz, Nordamerika 144,39 MHz.');
  }

  const parse = text => Number(String(text).trim().replace(/\s/g, '').replace(',', '.'));
  function renderScan() {
    const data = state.results.scan, on = state.tool === 'scan', scan = data?.scan, kept = data?.reference;
    const from = parse($('#scanFrom').value), to = parse($('#scanTo').value);
    put($('#ranges'), [from, to], () => RANGES.map(r => chip(t(r[0], r[1]), r[2] === from && r[3] === to, () => {
      $('#scanFrom').value = num(r[2], 0, 3); $('#scanTo').value = num(r[3], 0, 3);
      start('scan');
    })));
    $('#scanProgress').hidden = !on;
    $('#scanProgress').value = data?.done || 0;
    const same = scan && kept && ['from', 'to', 'gain'].every(key => scan[key] === kept[key]);
    const keep = $('#keepScan');
    keep.hidden = !scan && !kept;
    const isKept = same && scan.at === kept.at;
    setButton(keep, isKept || (kept && !scan) ? t('Forget comparison', 'Vergleich vergessen') : t('Keep to compare', 'Zum Vergleich merken'), isKept ? 'close' : 'pin');
    keep.onclick = async () => {
      try { await call('reference', {keep: !(isKept || (kept && !scan))}); poll('scan'); } catch (error) { complain(error.message); }
    };
    let text = '';
    if (isKept) text = t('Kept. Change something, then scan the same range again.', 'Gemerkt. Ändere etwas und suche denselben Bereich noch einmal ab.');
    else if (same) {
      const more = scan.median - kept.median, when = new Date(kept.at * 1000).toLocaleString(locale(), {dateStyle: 'short', timeStyle: 'short'});
      text = Math.abs(more) < 1 ? t(`As noisy as on ${when}.`, `Genauso verrauscht wie am ${when}.`) :
        more > 0 ? t(`${num(more, 1)} dB more noise than on ${when}. Weak stations are harder to hear.`, `${num(more, 1)} dB mehr Rauschen als am ${when}. Schwache Sender sind schlechter zu hören.`) :
          t(`${num(-more, 1)} dB less noise than on ${when}. Weak stations are easier to hear.`, `${num(-more, 1)} dB weniger Rauschen als am ${when}. Schwache Sender sind besser zu hören.`);
    }
    $('#scanCompare').textContent = text;
    put($('#peaks'), scan?.at, () => (scan?.peaks || []).map(p => {
      const band = bandAt(p.freq), mode = band ? band[4] : p.freq < 30e6 ? 'am' : 'nfm';
      const freq = band ? Math.round((p.freq - band[2]) / band[5]) * band[5] + band[2] : Math.round(p.freq / 1000) * 1000;
      return chip(mhz(freq) + ' MHz', false, () => tuneTo(freq, mode), `+${num(p.over)} dB`);
    }));
    $('#scanEmpty').textContent = scan ? (scan.peaks.length ? t('Tap a signal to listen to it.', 'Tippe auf ein Signal, um es zu hören.') : t('Nothing stands out of the noise here.', 'Hier ragt nichts aus dem Rauschen heraus.')) :
      on ? t('Scanning…', 'Sucht ab…') : t('Choose a range.', 'Wähle einen Bereich.');
    drawScan(scan, same && !isKept ? kept : null);
  }

  function drawScan(scan, kept) {
    const canvas = $('#scanChart');
    canvas.hidden = !scan;
    if (!scan) return;
    const [c, w, h] = fit(canvas), foot = 20, all = [...scan.values, ...(kept?.values || [])].sort((a, b) => a - b);
    const low = all[Math.floor(all.length * .02)] - 2, high = Math.max(all[all.length - 1] + 3, low + 20), x = f => (f - scan.from) / (scan.to - scan.from) * w;
    const y = v => (h - foot) * (1 - Math.max(0, (v - low) / (high - low)));
    c.strokeStyle = 'rgba(255,255,255,.1)'; c.fillStyle = '#93a7b5'; c.textAlign = 'center';
    for (const f of ticks(scan.from, scan.to, w)) {
      c.beginPath(); c.moveTo(x(f), 0); c.lineTo(x(f), h - foot); c.stroke();
      if (x(f) > 24 && x(f) < w - 24) c.fillText(num(f / 1e6, 0, 2), x(f), h - 6);
    }
    const plot = (values, colour) => {
      c.beginPath();
      values.forEach((v, i) => { const px = (i + .5) / values.length * w; i ? c.lineTo(px, y(v)) : c.moveTo(px, y(v)); });
      c.strokeStyle = colour; c.stroke();
    };
    if (kept) plot(kept.values, '#ffb15e');
    plot(scan.values, accent());
    if (kept) {
      c.textAlign = 'right';
      c.fillStyle = accent(); c.fillText(t('Now', 'Jetzt'), w - 10, 16);
      c.fillStyle = '#ffb15e'; c.fillText(t('Kept', 'Gemerkt'), w - 10, 32);
    }
    canvas.onclick = event => {
      const box = canvas.getBoundingClientRect(), freq = scan.from + (event.clientX - box.left) / box.width * (scan.to - scan.from);
      const near = scan.peaks.slice().sort((a, b) => Math.abs(a.freq - freq) - Math.abs(b.freq - freq))[0];
      const aim = near && Math.abs(near.freq - freq) < (scan.to - scan.from) / 60 ? near.freq : freq, band = bandAt(aim);
      tuneTo(Math.round(aim / 1000) * 1000, band ? band[4] : aim < 30e6 ? 'am' : 'nfm');
    };
  }

  function render() {
    const stick = state.status?.stick, pill = $('#stickState');
    const names = {radio: t('Radio is on', 'Radio läuft'), find: t('Finding stations', 'Sucht Sender'), aircraft: t('Listening for aircraft', 'Hört auf Flugzeuge'), sensors: t('Listening for sensors', 'Hört auf Sensoren'), aprs: t('Listening for APRS', 'Hört auf APRS'), scan: t('Scanning', 'Sucht ab')};
    pill.textContent = !state.status ? '…' : !stick ? t('No stick', 'Kein Stick') : names[state.tool] || `${stick.name} · ${t('off', 'aus')}`;
    pill.dataset.state = state.tool ? 'active' : stick ? 'idle' : 'attention';
    $$('[data-tab]').forEach(button => {
      const on = button.dataset.tab === (state.tool === 'find' ? 'radio' : state.tool), mark = button.querySelector('.gaming-nav-meta');
      if (on && !mark) button.append(el('span', {className: 'gaming-nav-meta', textContent: t('On', 'An')}));
      else if (!on && mark) mark.remove();
    });
    $$('[data-run]').forEach(button => { const on = state.tool === button.dataset.run; setButton(button, on ? 'Stop' : 'Start', on ? 'stop' : 'play'); button.classList.toggle('primary', !on); });
    if (state.tab === 'radio') renderRadio();
    else if (state.tab === 'aircraft') renderAircraft();
    else if (state.tab === 'sensors') renderSensors();
    else if (state.tab === 'aprs') renderAprs();
    else renderScan();
  }

  function select(tab) {
    if (!$(`#panel-${tab}`)) tab = 'radio';
    state.tab = tab;
    $$('[data-tab]').forEach(button => {
      button.classList.toggle('active', button.dataset.tab === tab);
      button.setAttribute('aria-selected', button.dataset.tab === tab ? 'true' : 'false');
    });
    $$('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== tab; });
    if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
    render();
    if (tab !== 'radio' && !state.results[tab]) poll(tab);
  }

  function start(tool) {
    const body = {tool};
    if (state.bands[tool]) body.band = state.bands[tool];
    if (tool === 'scan') {
      Object.assign(body, {from: Math.round(parse($('#scanFrom').value) * 1e6), to: Math.round(parse($('#scanTo').value) * 1e6)});
      if (!(body.from >= LOWEST && body.to <= HIGHEST && body.to - body.from >= 200000)) { complain('range'); return; }
      if (state.results.scan) state.results.scan = {...state.results.scan, scan: null, done: 0};
    } else delete state.results[tool];
    run(body);
  }

  async function saveChannels(channels) {
    try { takeStatus(await call('channels', {channels})); } catch (error) { complain(error.message); }
  }
  function removeChannel(index) { saveChannels(state.status.channels.filter((_, i) => i !== index)); }
  function saveChannel() {
    const {freq, mode} = state.radio, name = prompt(t('Name of this channel', 'Name dieses Kanals'), mhz(freq));
    if (name === null) return;
    saveChannels([...state.status.channels, {name: name.trim() || mhz(freq), freq, mode}].sort((a, b) => a.freq - b.freq));
  }

  // ---- controls
  $$('[data-tab]').forEach(button => button.addEventListener('click', () => select(button.dataset.tab)));
  $$('[data-run]').forEach(button => button.addEventListener('click', () => state.tool === button.dataset.run ? run({tool: 'off'}) : start(button.dataset.run)));
  $('#play').addEventListener('click', () => {
    if (state.tool === 'radio' && sound.on) { stream.close(); run({tool: 'off'}); } else startRadio();
  });
  $('#down').addEventListener('click', () => move(-1));
  $('#up').addEventListener('click', () => move(1));
  const input = $('#freq');
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', event => { if (event.key === 'Enter') input.blur(); else if (event.key === 'Escape') { input.value = ''; input.blur(); } });
  input.addEventListener('blur', () => {
    const value = parse(input.value);
    // 93 is MHz; 7100 can only be meant as kHz
    const freq = value > 1766 ? value * 1000 : value * 1e6;
    if (value > 0 && freq >= LOWEST && freq <= HIGHEST && Math.round(freq) !== state.radio.freq) {
      const band = bandAt(freq);
      change(band && band !== bandAt(state.radio.freq) ? {freq: Math.round(freq), mode: band[4]} : {freq: Math.round(freq)});
    } else render();
  });
  $$('#modes [data-mode]').forEach(button => button.addEventListener('click', () => change({mode: button.dataset.mode})));
  $('#zoomIn').addEventListener('click', () => change({span: SPANS[Math.min(SPANS.length - 1, SPANS.indexOf(state.radio.span) + 1)]}));
  $('#zoomOut').addEventListener('click', () => change({span: SPANS[Math.max(0, SPANS.indexOf(state.radio.span) - 1)]}));
  $('#more').addEventListener('click', () => {
    const open = $('#moreRow').hidden;
    $('#moreRow').hidden = !open;
    $('#more').setAttribute('aria-expanded', String(open));
    $('#more').setAttribute('aria-pressed', String(open));
  });
  $('#step').addEventListener('change', event => { state.step = Number(event.target.value); render(); });
  $('#width').addEventListener('change', event => change({width: Number(event.target.value)}));
  $('#gain').addEventListener('change', event => change({gain: event.target.value === 'auto' ? 'auto' : Number(event.target.value)}));
  $('#squelch').addEventListener('input', event => change({squelch: Number(event.target.value)}));
  $('#volume').value = store.get('volume', 70);
  $('#volume').addEventListener('input', event => { store.set('volume', Number(event.target.value)); sound.volume(); });
  $('#record').addEventListener('click', toggleRecording);
  $('#saveChannel').addEventListener('click', saveChannel);
  $('#find').addEventListener('click', () => state.tool === 'find' ? run({tool: 'off'}) : start('find'));
  const area = $('#scope');
  area.addEventListener('click', event => { if (scope.values) { sound.start(); change({freq: onRaster(scope.at(event))}); } });
  area.addEventListener('wheel', event => { if (scope.values && state.tool === 'radio') { event.preventDefault(); move(event.deltaY > 0 ? -1 : 1); } }, {passive: false});
  area.addEventListener('keydown', event => {
    const steps = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10}[event.key];
    if (steps) { event.preventDefault(); move(steps); }
  });
  $('#radar').addEventListener('click', event => {
    const box = event.target.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    const near = (drawRadar.points || []).map(([px, py, icao]) => [Math.hypot(px - x, py - y), icao]).sort((a, b) => a[0] - b[0])[0];
    state.plane = near && near[0] < 28 ? near[1] : '';
    renderAircraft();
  });
  for (const id of ['#scanFrom', '#scanTo']) {
    $(id).addEventListener('change', render);
    $(id).addEventListener('keydown', event => { if (event.key === 'Enter') start('scan'); });
  }

  window.addEventListener('hashchange', () => select(location.hash.slice(1)));
  window.addEventListener('bothyLanguageChanged', () => { showNotice(); render(); });
  new ResizeObserver(() => render()).observe($('.gaming-content'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  let beat = 0;
  setInterval(() => {
    if (document.hidden) return;
    beat++;
    if (state.tool && state.tool !== 'radio') {
      poll(state.tool).then(() => {
        const found = state.results.find;
        if (found?.finished) store.set('stations', found.stations);
      });
      if (beat % 5 === 0) refresh();
    } else if (beat % 5 === 0) refresh();
  }, 1000);

  window.BothyGPS?.watch(place => {
    const own = place && Number.isFinite(place.lat) && Number.isFinite(place.lon) && place.fix ? {lat: place.lat, lon: place.lon} : null;
    if (JSON.stringify(own) !== JSON.stringify(state.own)) { state.own = own; if (state.tab === 'aircraft' || state.tab === 'aprs') render(); }
  }, 15000);

  select(location.hash.slice(1) || 'radio');
  refresh();
})();
