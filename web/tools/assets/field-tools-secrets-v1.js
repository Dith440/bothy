/* BOTHY_FIELD_TOOLS_SECRETS_V1: more Data & Security tools (Tools page).
 *
 * Secret sharing (Shamir), QR codes, one-time pad and 2FA codes (TOTP). Everything runs here in the browser; nothing
 * is sent or stored. Hashes come from BothyCrypto (vendor/bothy-crypto-v1.js), QR codes from BothyQR (bothy-qr-v1.js),
 * random numbers from crypto.getRandomValues.
 *
 * A secret-sharing part, as text:  BOTHY-S1-<needed>-<part number>-<set id>-<data>-<check>
 *   data  = Base32 (RFC 4648, no padding) of the part's bytes: one byte per byte of (secret | first 4 bytes of its
 *           SHA-256), each the value at x = part number of a random polynomial over GF(2^8) (AES polynomial 0x11B)
 *           whose constant term is that byte and whose degree is needed - 1.
 *   check = the first 20 bits of SHA-256 of everything before "-<check>", as 4 Base32 characters (finds typos).
 */
(function () {
  'use strict';
  var C = window.BothyCrypto, Q = window.BothyQR;
  var te = new TextEncoder(), td = new TextDecoder('utf-8', {fatal: true});

  function randomBytes(n) { var b = new Uint8Array(n); for (var i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536))); return b; }
  function hex(bytes) { return Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function concat(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; }

  // ---------------------------------------------------------------------------------------------- Base32 (RFC 4648)
  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function b32encode(bytes) {
    var out = '', bits = 0, value = 0;
    for (var i = 0; i < bytes.length; i++) {
      value = (value << 8) | bytes[i]; bits += 8;
      while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
      value &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }
  function b32decode(text) {
    var s = String(text).toUpperCase().replace(/[\s=-]/g, ''), out = [], bits = 0, value = 0;
    for (var i = 0; i < s.length; i++) {
      var v = B32.indexOf(s[i]);
      if (v < 0) { var e = new Error('base32'); e.code = 'base32'; e.char = s[i]; throw e; }
      value = (value << 5) | v; bits += 5;
      if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
      value &= (1 << bits) - 1;
    }
    return new Uint8Array(out);
  }

  // ---------------------------------------------------------------------------------------------- Shamir over GF(2^8)
  var EXP = new Uint8Array(510), LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      var x2 = x << 1; if (x2 & 0x100) x2 ^= 0x11B;
      x ^= x2;  // times the generator 3
    }
    for (var j = 255; j < 510; j++) EXP[j] = EXP[j - 255];
  })();
  function gmul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
  function gdiv(a, b) { return a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0; }

  var SHARE_PREFIX = 'BOTHY-S1';
  function shareCheck(body) { return b32encode(C.sha256(te.encode(body)).subarray(0, 3)).slice(0, 4); }

  function split(secretText, parts, needed) {
    var secret = te.encode(String(secretText));
    var payload = concat(secret, C.sha256(secret).subarray(0, 4));
    var id = hex(randomBytes(2)).toUpperCase();
    // For each byte: coefficients a_1 … a_{k-1} at random, a_0 = the byte. Horner from the highest:
    // f(x) = ((a_{k-1} x + a_{k-2}) x + … + a_1) x + a_0.
    var coefs = [], ys = [];
    for (var b = 0; b < payload.length; b++) coefs.push(randomBytes(needed - 1));
    for (var r = 0; r < parts; r++) {
      var x = r + 1, y = new Uint8Array(payload.length);
      for (var n = 0; n < payload.length; n++) {
        var acc = 0;
        for (var d = needed - 2; d >= 0; d--) acc = gmul(acc ^ coefs[n][d], x);
        y[n] = acc ^ payload[n];
      }
      ys.push(y);
    }
    return ys.map(function (y, idx) {
      var body = [SHARE_PREFIX, needed, idx + 1, id, b32encode(y)].join('-');
      return {x: idx + 1, needed: needed, parts: parts, id: id, text: body + '-' + shareCheck(body)};
    });
  }

  function parseShare(line) {
    var s = String(line).toUpperCase().replace(/\s+/g, '');
    if (!s) return null;
    var f = s.split('-');
    if (f.length !== 7 || f[0] + '-' + f[1] !== SHARE_PREFIX) { var e = new Error('format'); e.code = 'format'; throw e; }
    var body = f.slice(0, 6).join('-');
    if (shareCheck(body) !== f[6]) { var c = new Error('check'); c.code = 'check'; throw c; }
    var needed = parseInt(f[2], 10), x = parseInt(f[3], 10);
    if (!(needed >= 2 && needed <= 255 && x >= 1 && x <= 255)) { var r = new Error('format'); r.code = 'format'; throw r; }
    return {needed: needed, x: x, id: f[4], y: b32decode(f[5])};
  }

  function combine(shares) {
    var needed = shares[0].needed, len = shares[0].y.length, use = shares.slice(0, needed), out = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      var sum = 0;
      for (var a = 0; a < use.length; a++) {
        var term = use[a].y[i];
        for (var b = 0; b < use.length; b++) if (a !== b) term = gmul(term, gdiv(use[b].x, use[b].x ^ use[a].x));
        sum ^= term;
      }
      out[i] = sum;
    }
    var secret = out.subarray(0, len - 4), tag = out.subarray(len - 4);
    if (hex(C.sha256(secret).subarray(0, 4)) !== hex(tag)) { var e = new Error('integrity'); e.code = 'integrity'; throw e; }
    return td.decode(secret);
  }

  // ---------------------------------------------------------------------------------------------- one-time pad (A–Z, mod 26)
  var DIGITS = {
    en: ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'],
    de: ['NULL', 'EINS', 'ZWEI', 'DREI', 'VIER', 'FUENF', 'SECHS', 'SIEBEN', 'ACHT', 'NEUN']};
  function padLetters(text) { return String(text).toUpperCase().replace(/[^A-Z]/g, ''); }
  function normaliseMessage(text, lang) {
    var s = String(text).toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ẞ|ß/g, 'SS')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var words = DIGITS[lang] || DIGITS.en;
    s = s.replace(/[0-9]/g, function (d) { return ' ' + words[+d] + ' '; });
    return s.replace(/[^A-Z]+/g, ' ').trim().replace(/ /g, 'X');
  }
  function shiftLetters(text, key, sign) {
    var out = '';
    for (var i = 0; i < text.length; i++) out += String.fromCharCode(65 + (((text.charCodeAt(i) - 65) + sign * (key.charCodeAt(i) - 65)) % 26 + 26) % 26);
    return out;
  }
  function groups(letters, size) { var out = []; for (var i = 0; i < letters.length; i += size || 5) out.push(letters.slice(i, i + (size || 5))); return out; }
  function randomLetters(n) { var out = '', a = new Uint8Array(1); while (out.length < n) { crypto.getRandomValues(a); if (a[0] < 234) out += String.fromCharCode(65 + a[0] % 26); } return out; }

  // ---------------------------------------------------------------------------------------------- HMAC, HOTP, TOTP
  function hmac(hash, key, message) {
    var block = hash.blockLen;
    if (key.length > block) key = hash(key);
    var k = new Uint8Array(block); k.set(key);
    var inner = new Uint8Array(block), outer = new Uint8Array(block);
    for (var i = 0; i < block; i++) { inner[i] = k[i] ^ 0x36; outer[i] = k[i] ^ 0x5c; }
    return hash(concat(outer, hash(concat(inner, message))));
  }
  function hotp(key, counter, digits, hash) {
    var msg = new Uint8Array(8), view = new DataView(msg.buffer);
    view.setUint32(0, Math.floor(counter / 0x100000000)); view.setUint32(4, counter >>> 0);
    var mac = hmac(hash, key, msg), off = mac[mac.length - 1] & 15;
    var bin = ((mac[off] & 0x7f) * 0x1000000) + (mac[off + 1] << 16) + (mac[off + 2] << 8) + mac[off + 3];
    return String(bin % Math.pow(10, digits)).padStart(digits, '0');
  }
  var HASH_BY_NAME = function (name) { return {SHA1: C.sha1, SHA256: C.sha256, SHA512: C.sha512}[String(name || 'SHA1').toUpperCase().replace('-', '')]; };
  function parseOtpauth(uri) {
    var u;
    try { u = new URL(String(uri).trim()); } catch (_) { return null; }
    if (u.protocol !== 'otpauth:' || !/totp/i.test(u.host || u.pathname)) return null;
    var p = u.searchParams, label = decodeURIComponent((u.pathname || '').replace(/^\/+/, '').replace(/^totp\//i, ''));
    return {secret: p.get('secret') || '', digits: p.get('digits') || '6', period: p.get('period') || '30',
      algorithm: (p.get('algorithm') || 'SHA1').toUpperCase(), issuer: p.get('issuer') || '', label: label};
  }

  // ---------------------------------------------------------------------------------------------- QR payloads
  function wifiEscape(s) { return String(s).replace(/([\\;,:"])/g, '\\$1'); }
  function vcardEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }

  // ---------------------------------------------------------------------------------------------- jsQR, on demand
  var JSQR_URL = '/tools/assets/vendor/jsqr-1.4.0.js', jsqrLoading = null;
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    if (!jsqrLoading) {
      jsqrLoading = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = JSQR_URL;
        script.onload = function () { if (window.jsQR) resolve(window.jsQR); else { jsqrLoading = null; reject(new Error('jsQR')); } };
        script.onerror = function () { jsqrLoading = null; reject(new Error('jsQR')); };
        document.head.appendChild(script);
      });
    }
    return jsqrLoading;
  }

  // ---------------------------------------------------------------------------------------------- printing
  function printHtml(html, title) {
    var area = document.createElement('div');
    area.className = 'fts-print-area';
    area.innerHTML = (title ? '<h1>' + title + '</h1>' : '') + html;
    document.body.appendChild(area);
    document.body.classList.add('fts-printing');
    var done = function () { document.body.classList.remove('fts-printing'); area.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); setTimeout(done, 1500); }, 50);
  }
  function download(name, data, type) {
    var url = URL.createObjectURL(new Blob([data], {type: type}));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  // ---------------------------------------------------------------------------------------------- the tools
  function setup(api) {
    var t = api.txt, $ = api.$, esc = api.esc;
    var lang = function () { return api.language() === 'de' ? 'de' : 'en'; };
    var renderers = {}, binders = {};
    if (!C || !Q) {
      var missing = function () { return api.panel(t('Unavailable', 'Nicht verfügbar'), '', `<div class="ft3-note">${t('A library of this page didn’t load. Reload the page.', 'Eine Bibliothek dieser Seite wurde nicht geladen. Lade die Seite neu.')}</div>`); };
      ['secret-share', 'qr', 'one-time-pad', 'totp'].forEach(function (id) { renderers[id] = missing; });
      return {renderers: renderers};
    }
    var note = function (html) { return `<p class="fts-note">${html}</p>`; };
    var modes = function (id, items, active) {
      return `<div class="fts-modes" role="tablist">${items.map(function (m) {
        return `<button type="button" role="tab" class="fts-mode${m[0] === active ? ' is-active' : ''}" data-fts-mode="${m[0]}" id="${id}-${m[0]}" aria-selected="${m[0] === active}">${m[1]}</button>`;
      }).join('')}</div>`;
    };
    var bindModes = function (id, onChange) {
      var buttons = document.querySelectorAll(`[id^="${id}-"][data-fts-mode]`);
      buttons.forEach(function (b) {
        b.onclick = function () {
          buttons.forEach(function (o) { o.classList.toggle('is-active', o === b); o.setAttribute('aria-selected', String(o === b)); });
          onChange(b.dataset.ftsMode);
        };
      });
    };
    var show = function (id, on) { var el = $(id); if (el) el.hidden = !on; };
    var setOut = function (id, text, error) { var el = $(id); el.textContent = text; el.classList.toggle('is-error', !!error); };

    // ---- Secret sharing
    renderers['secret-share'] = function () {
      var counts = [2, 3, 4, 5, 6, 7, 8, 10, 12].map(function (n) { return [String(n), String(n)]; });
      return api.panel(t('Secret sharing', 'Geheimnis teilen'),
        t('Splits a secret, such as the Vault’s passphrase, into parts. Any chosen number of parts bring it back; fewer reveal nothing about it.',
          'Teilt ein Geheimnis, etwa die Passphrase des Tresors, in Teile. Eine gewählte Anzahl Teile stellt es wieder her; weniger verraten nichts darüber.'),
        modes('fts-ss', [['split', t('Split', 'Teilen')], ['combine', t('Restore', 'Wiederherstellen')]], 'split') +
        `<div class="fts-stack" id="fts-ss-pane-split">
          <label class="ft3-field"><span>${t('Secret', 'Geheimnis')}</span><textarea class="ft3-textarea fts-text" id="fts-ss-secret" spellcheck="false" autocomplete="off"></textarea></label>
          <div class="ft3-form-grid">${api.selectField('fts-ss-parts', t('Parts', 'Teile'), counts, '5')}${api.selectField('fts-ss-needed', t('Needed to restore', 'Nötig zum Wiederherstellen'), counts, '3')}</div>
          <div class="ft3-actions">${api.actionButton('fts-ss-run', t('Split', 'Teilen'), true)}${api.actionButton('fts-ss-print', t('Print parts', 'Teile drucken'))}${api.actionButton('fts-ss-clear', t('Clear', 'Leeren'), false, 'data-ft3-tone="danger"')}</div>
          <div class="ft3-output" id="fts-ss-msg" aria-live="polite">—</div>
          <div class="fts-share-list" id="fts-ss-list"></div>
        </div>
        <div class="fts-stack" id="fts-ss-pane-combine" hidden>
          <label class="ft3-field"><span>${t('Parts, one per line', 'Teile, einer pro Zeile')}</span><textarea class="ft3-textarea fts-text" id="fts-ss-in" spellcheck="false" autocomplete="off" placeholder="BOTHY-S1-…"></textarea></label>
          <div class="ft3-actions">${api.actionButton('fts-ss-restore', t('Restore', 'Wiederherstellen'), true)}${api.actionButton('fts-ss-copy', t('Copy secret', 'Geheimnis kopieren'))}${api.actionButton('fts-ss-clear2', t('Clear', 'Leeren'), false, 'data-ft3-tone="danger"')}</div>
          <div class="ft3-output fts-secret" id="fts-ss-out" aria-live="polite">—</div>
        </div>` +
        note(t('Give each part to a different person or place. Parts from one split belong together (same set code); a typo in a part is noticed. Nothing is stored.',
               'Jeden Teil einer anderen Person oder an einem anderen Ort geben. Teile einer Teilung gehören zusammen (gleicher Satz-Code); ein Tippfehler in einem Teil fällt auf. Nichts wird gespeichert.')));
    };
    binders['secret-share'] = function () {
      var shares = [];
      bindModes('fts-ss', function (m) { show('fts-ss-pane-split', m === 'split'); show('fts-ss-pane-combine', m === 'combine'); });
      var fixNeeded = function () {
        var parts = +$('fts-ss-parts').value, needed = $('fts-ss-needed');
        Array.from(needed.options).forEach(function (o) { o.disabled = +o.value > parts; });
        if (+needed.value > parts) needed.value = String(parts);
      };
      $('fts-ss-parts').onchange = fixNeeded; fixNeeded();
      var shareCard = function (s) {
        var svg = Q.svg(Q.encode(s.text, 'M'), {label: t('Part ', 'Teil ') + s.x});
        var readable = s.text.replace(/^(BOTHY-S1-\d+-\d+-[0-9A-F]{4}-)(.*)(-[A-Z2-7]{4})$/, function (_, a, d, c) { return a + d.replace(/(.{4})/g, '$1 ').trim() + c; });
        return `<article class="fts-share"><div class="fts-share-qr">${svg}</div><div class="fts-share-text">
          <strong>${t('Part', 'Teil')} ${s.x} ${t('of', 'von')} ${s.parts}</strong>
          <span>${t(`Any ${s.needed} parts restore the secret · set ${s.id}`, `Beliebige ${s.needed} Teile stellen das Geheimnis her · Satz ${s.id}`)}</span>
          <code>${esc(readable)}</code>
          <button class="ft3-button" type="button" data-fts-copy="${s.x}">${t('Copy', 'Kopieren')}</button></div></article>`;
      };
      $('fts-ss-run').onclick = function () {
        var secret = $('fts-ss-secret').value, parts = +$('fts-ss-parts').value, needed = +$('fts-ss-needed').value;
        shares = [];
        $('fts-ss-list').innerHTML = '';
        if (!secret) return setOut('fts-ss-msg', t('Enter the secret first.', 'Zuerst das Geheimnis eingeben.'), true);
        if (te.encode(secret).length > 1000) return setOut('fts-ss-msg', t('Keep the secret under 1000 bytes; split a key or passphrase, not a document.', 'Das Geheimnis unter 1000 Bytes halten; einen Schlüssel oder eine Passphrase teilen, kein Dokument.'), true);
        shares = split(secret, parts, Math.min(needed, parts));
        setOut('fts-ss-msg', t(`${parts} parts made; any ${Math.min(needed, parts)} of them restore the secret. Set ${shares[0].id}.`, `${parts} Teile erstellt; beliebige ${Math.min(needed, parts)} davon stellen das Geheimnis her. Satz ${shares[0].id}.`));
        $('fts-ss-list').innerHTML = shares.map(shareCard).join('');
        $('fts-ss-list').querySelectorAll('[data-fts-copy]').forEach(function (b) { b.onclick = function () { api.copyText(shares[+b.dataset.ftsCopy - 1].text); }; });
      };
      $('fts-ss-print').onclick = function () {
        if (!shares.length) return api.toast(t('Split a secret first.', 'Zuerst ein Geheimnis teilen.'), 'error');
        printHtml(shares.map(function (s) { return '<section class="fts-print-share">' + shareCard(s) + '</section>'; }).join(''), '');
      };
      $('fts-ss-clear').onclick = function () { shares = []; $('fts-ss-secret').value = ''; $('fts-ss-list').innerHTML = ''; setOut('fts-ss-msg', '—'); };
      $('fts-ss-clear2').onclick = function () { $('fts-ss-in').value = ''; setOut('fts-ss-out', '—'); };
      $('fts-ss-restore').onclick = function () {
        var lines = $('fts-ss-in').value.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean), parsed = [], seen = {};
        for (var i = 0; i < lines.length; i++) {
          try { var p = parseShare(lines[i]); if (p && !seen[p.x]) { seen[p.x] = true; parsed.push(p); } }
          catch (e) {
            return setOut('fts-ss-out', e.code === 'check'
              ? t(`Line ${i + 1} has a typo (its check doesn’t match).`, `Zeile ${i + 1} hat einen Tippfehler (die Prüfung passt nicht).`)
              : t(`Line ${i + 1} isn’t a Bothy part.`, `Zeile ${i + 1} ist kein Bothy-Teil.`), true);
          }
        }
        if (!parsed.length) return setOut('fts-ss-out', t('Paste the parts first.', 'Zuerst die Teile einfügen.'), true);
        if (parsed.some(function (p) { return p.id !== parsed[0].id || p.needed !== parsed[0].needed || p.y.length !== parsed[0].y.length; })) {
          return setOut('fts-ss-out', t('These parts come from different splits (set codes differ).', 'Diese Teile stammen aus verschiedenen Teilungen (Satz-Codes unterscheiden sich).'), true);
        }
        if (parsed.length < parsed[0].needed) {
          return setOut('fts-ss-out', t(`${parsed.length} of ${parsed[0].needed} needed parts. Add ${parsed[0].needed - parsed.length} more.`, `${parsed.length} von ${parsed[0].needed} nötigen Teilen. Noch ${parsed[0].needed - parsed.length} hinzufügen.`), true);
        }
        try { setOut('fts-ss-out', combine(parsed)); }
        catch (_) { setOut('fts-ss-out', t('These parts don’t restore a secret. One of them may have been changed.', 'Diese Teile ergeben kein Geheimnis. Einer davon wurde vielleicht verändert.'), true); }
      };
      $('fts-ss-copy').onclick = function () { var o = $('fts-ss-out'); if (!o.classList.contains('is-error') && o.textContent !== '—') api.copyText(o.textContent); };
    };

    // ---- QR codes
    renderers.qr = function () {
      var kind = api.storeGet('security.qrkind', 'text');
      var levels = [['L', t('L · 7 % can be damaged', 'L · 7 % dürfen fehlen')], ['M', t('M · 15 %', 'M · 15 %')], ['Q', t('Q · 25 %', 'Q · 25 %')], ['H', t('H · 30 %', 'H · 30 %')]];
      return api.panel(t('QR codes', 'QR-Codes'),
        t('Makes a QR code from text, a Wi-Fi login, a contact or a place, to show on screen, save or print. Made here; nothing is sent.',
          'Erstellt einen QR-Code aus Text, einem WLAN-Zugang, einem Kontakt oder einem Ort, zum Zeigen, Speichern oder Drucken. Hier erstellt; nichts wird gesendet.'),
        `<div class="ft3-form-grid">${api.selectField('fts-qr-kind', t('Content', 'Inhalt'), [['text', t('Text or link', 'Text oder Link')], ['wifi', t('Wi-Fi login', 'WLAN-Zugang')], ['contact', t('Contact', 'Kontakt')], ['geo', t('Place (coordinates)', 'Ort (Koordinaten)')]], kind)}
          ${api.selectField('fts-qr-level', t('Error correction', 'Fehlerkorrektur'), levels, api.storeGet('security.qrlevel', 'M'))}</div>
        <div class="fts-stack" data-fts-qr="text"><label class="ft3-field"><span>${t('Text or link', 'Text oder Link')}</span><textarea class="ft3-textarea" id="fts-qr-text" spellcheck="false">https://bothy.local</textarea></label></div>
        <div class="fts-stack" data-fts-qr="wifi" hidden><div class="ft3-form-grid">
          <label class="ft3-field"><span>${t('Network name (SSID)', 'Netzwerkname (SSID)')}</span><input class="ft3-input" id="fts-qr-ssid" type="text" autocomplete="off" spellcheck="false"></label>
          <label class="ft3-field"><span>${t('Password', 'Passwort')}</span><input class="ft3-input" id="fts-qr-wpass" type="text" autocomplete="off" spellcheck="false"></label>
          ${api.selectField('fts-qr-sec', t('Security', 'Sicherheit'), [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', t('None (open)', 'Keine (offen)')]], 'WPA')}
          ${api.selectField('fts-qr-hidden', t('Hidden network', 'Verstecktes Netz'), [['no', t('No', 'Nein')], ['yes', t('Yes', 'Ja')]], 'no')}</div></div>
        <div class="fts-stack" data-fts-qr="contact" hidden><div class="ft3-form-grid">
          <label class="ft3-field"><span>${t('Name', 'Name')}</span><input class="ft3-input" id="fts-qr-name" type="text" autocomplete="off"></label>
          <label class="ft3-field"><span>${t('Phone', 'Telefon')}</span><input class="ft3-input" id="fts-qr-tel" type="tel" autocomplete="off"></label>
          <label class="ft3-field"><span>${t('Email', 'E-Mail')}</span><input class="ft3-input" id="fts-qr-mail" type="email" autocomplete="off"></label>
          <label class="ft3-field"><span>${t('Note', 'Notiz')}</span><input class="ft3-input" id="fts-qr-note" type="text" autocomplete="off"></label></div></div>
        <div class="fts-stack" data-fts-qr="geo" hidden><div class="ft3-form-grid">
          <label class="ft3-field"><span>${t('Latitude', 'Breite')}</span><input class="ft3-input" id="fts-qr-lat" type="text" inputmode="decimal" placeholder="47.3769"></label>
          <label class="ft3-field"><span>${t('Longitude', 'Länge')}</span><input class="ft3-input" id="fts-qr-lon" type="text" inputmode="decimal" placeholder="8.5417"></label></div></div>
        <div class="ft3-actions">${api.actionButton('fts-qr-svg', t('Save as SVG', 'Als SVG speichern'))}${api.actionButton('fts-qr-png', t('Save as PNG', 'Als PNG speichern'))}${api.actionButton('fts-qr-print', t('Print', 'Drucken'))}</div>
        <div class="fts-qr-result"><div class="fts-qr-box" id="fts-qr-box"></div><p class="fts-qr-info" id="fts-qr-info" aria-live="polite"></p></div>`) +
        `<section class="ft3-panel"><header class="ft3-panel-head"><div><h3>${t('Read a QR code', 'QR-Code lesen')}</h3><p>${t('From the camera or a photo.', 'Mit der Kamera oder aus einem Foto.')}</p></div></header>
          <div id="fts-qr-reader"></div></section>`;
    };
    binders.qr = function () {
      var current = null, payload = '';
      var kindNow = function () { return $('fts-qr-kind').value; };
      var build = function () {
        var k = kindNow();
        if (k === 'wifi') {
          var ssid = $('fts-qr-ssid').value, sec = $('fts-qr-sec').value;
          if (!ssid) return '';
          return 'WIFI:T:' + sec + ';S:' + wifiEscape(ssid) + ';' + (sec === 'nopass' ? '' : 'P:' + wifiEscape($('fts-qr-wpass').value) + ';') + ($('fts-qr-hidden').value === 'yes' ? 'H:true;' : '') + ';';
        }
        if (k === 'contact') {
          var name = $('fts-qr-name').value.trim();
          if (!name && !$('fts-qr-tel').value.trim()) return '';
          var lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + vcardEscape(name) + ';;;;', 'FN:' + vcardEscape(name)];
          if ($('fts-qr-tel').value.trim()) lines.push('TEL:' + vcardEscape($('fts-qr-tel').value.trim()));
          if ($('fts-qr-mail').value.trim()) lines.push('EMAIL:' + vcardEscape($('fts-qr-mail').value.trim()));
          if ($('fts-qr-note').value.trim()) lines.push('NOTE:' + vcardEscape($('fts-qr-note').value.trim()));
          lines.push('END:VCARD');
          return lines.join('\r\n');
        }
        if (k === 'geo') {
          var lat = parseFloat(String($('fts-qr-lat').value).replace(',', '.')), lon = parseFloat(String($('fts-qr-lon').value).replace(',', '.'));
          if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return '';
          return 'geo:' + lat + ',' + lon;
        }
        return $('fts-qr-text').value;
      };
      var render = function () {
        var k = kindNow();
        document.querySelectorAll('[data-fts-qr]').forEach(function (el) { el.hidden = el.dataset.ftsQr !== k; });
        api.storeSet('security.qrkind', k); api.storeSet('security.qrlevel', $('fts-qr-level').value);
        payload = build(); current = null;
        if (!payload) { $('fts-qr-box').innerHTML = ''; $('fts-qr-info').textContent = t('Fill in the fields to make a code.', 'Felder ausfüllen, um einen Code zu erstellen.'); return; }
        try {
          current = Q.encode(payload, $('fts-qr-level').value);
          $('fts-qr-box').innerHTML = Q.svg(current, {label: t('QR code', 'QR-Code')});
          $('fts-qr-info').textContent = t(`Version ${current.version} · ${current.size} × ${current.size} modules · ${te.encode(payload).length} bytes`, `Version ${current.version} · ${current.size} × ${current.size} Module · ${te.encode(payload).length} Bytes`);
        } catch (e) {
          $('fts-qr-box').innerHTML = '';
          $('fts-qr-info').textContent = t(`Too long for a QR code at this level: at most ${Q.capacity($('fts-qr-level').value)} bytes.`, `Zu lang für einen QR-Code auf dieser Stufe: höchstens ${Q.capacity($('fts-qr-level').value)} Bytes.`);
        }
      };
      ['fts-qr-kind', 'fts-qr-level', 'fts-qr-sec', 'fts-qr-hidden'].forEach(function (id) { $(id).onchange = render; });
      ['fts-qr-text', 'fts-qr-ssid', 'fts-qr-wpass', 'fts-qr-name', 'fts-qr-tel', 'fts-qr-mail', 'fts-qr-note', 'fts-qr-lat', 'fts-qr-lon'].forEach(function (id) { $(id).oninput = render; });
      $('fts-qr-svg').onclick = function () { if (current) download('qr-code.svg', Q.svg(current), 'image/svg+xml'); };
      $('fts-qr-png').onclick = function () {
        if (!current) return;
        var scale = 10, quiet = 4, n = (current.size + quiet * 2) * scale, canvas = document.createElement('canvas');
        canvas.width = canvas.height = n;
        var g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.fillStyle = '#000';
        for (var y = 0; y < current.size; y++) for (var x = 0; x < current.size; x++) if (current.modules[y][x]) g.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
        canvas.toBlob(function (blob) { download('qr-code.png', blob, 'image/png'); }, 'image/png');
      };
      $('fts-qr-print').onclick = function () {
        if (!current) return;
        var caption = kindNow() === 'wifi' ? t('Wi-Fi: ', 'WLAN: ') + esc($('fts-qr-ssid').value) : kindNow() === 'text' ? esc(payload.slice(0, 200)) : '';
        printHtml('<div class="fts-print-qr">' + Q.svg(current) + '<p>' + caption + '</p></div>', '');
      };
      render();

      // Reading: the browser's own BarcodeDetector where it has one, else jsQR (vendor/jsqr-1.4.0.js, loaded only when
      // a code is read). A photo works everywhere (on a phone the file button offers the camera); the live camera
      // needs a secure origin, such as the Bothy's own screen.
      var reader = $('fts-qr-reader');
      var canCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext);
      reader.innerHTML = `<div class="ft3-form-grid">
          <label class="ft3-field"><span>${t('From a photo or screenshot', 'Aus einem Foto oder Screenshot')}</span><input class="ft3-input" id="fts-qr-photo" type="file" accept="image/*" capture="environment"></label>
          ${canCamera ? `<div class="fts-camera-cell">${api.actionButton('fts-qr-cam', t('Use the camera', 'Kamera verwenden'))}</div>` : ''}</div>
        <video class="fts-qr-video" id="fts-qr-video" playsinline muted hidden></video>
        <div class="ft3-output fts-secret" id="fts-qr-read" aria-live="polite">—</div>
        <div class="ft3-actions">${api.actionButton('fts-qr-read-copy', t('Copy text', 'Text kopieren'))}</div>` +
        (canCamera ? '' : note(t('The live camera works on the Bothy’s own screen. Here, the photo button takes a picture on a phone.',
          'Die Live-Kamera geht am Bildschirm des Bothy. Hier nimmt der Foto-Knopf auf einem Handy ein Bild auf.')));
      var stream = null, looping = false, canvas = document.createElement('canvas');
      var stop = function () {
        looping = false;
        if (stream) { stream.getTracks().forEach(function (tr) { tr.stop(); }); stream = null; }
        var v = $('fts-qr-video'); if (v) v.hidden = true;
        var b = $('fts-qr-cam'); if (b) b.textContent = t('Use the camera', 'Kamera verwenden');
      };
      if (api.onLeave) api.onLeave(stop);
      var detector = null;
      try { if ('BarcodeDetector' in window) detector = new window.BarcodeDetector({formats: ['qr_code']}); } catch (_) { detector = null; }
      // Draws the middle `crop` part of the source at most `max` pixels wide or high and asks jsQR; null when no code
      // is found. jsQR finds a code at some scales and misses it at others, so a photo gets many quick tries: several
      // small sizes of the whole picture and of its centre, then once more for light-on-dark codes. A camera frame
      // gets one try, the size changing from frame to frame.
      var withJsQR = function (source, width, height, max, crop, inversion) {
        return loadJsQR().then(function (jsQR) {
          var cw = width * crop, ch = height * crop, sx = (width - cw) / 2, sy = (height - ch) / 2;
          var scale = Math.min(1, max / Math.max(cw, ch)), w = Math.max(1, Math.round(cw * scale)), h = Math.max(1, Math.round(ch * scale));
          canvas.width = w; canvas.height = h;
          var g = canvas.getContext('2d', {willReadFrequently: true});
          g.drawImage(source, sx, sy, cw, ch, 0, 0, w, h);
          var code = null;
          try { code = jsQR(g.getImageData(0, 0, w, h).data, w, h, {inversionAttempts: inversion}); } catch (_) { code = null; }  // some scales trip jsQR up
          return code ? code.data : null;
        });
      };
      var TRIES = [];
      [480, 400, 560, 640, 320, 720, 440, 520, 800, 360].forEach(function (size) {
        [1, 0.6, 0.4].forEach(function (crop) { TRIES.push([size, crop, 'dontInvert']); });
      });
      [480, 640, 400].forEach(function (size) { TRIES.push([size, 1, 'invertFirst']); });
      var FRAME_TRIES = [[480, 1], [640, 1], [400, 1], [480, 0.6], [560, 1], [400, 0.6]], frame = 0;
      var decode = function (source, width, height, still) {
        var viaJsQR = function () {
          if (!still) { var f = FRAME_TRIES[frame++ % FRAME_TRIES.length]; return withJsQR(source, width, height, f[0], f[1], 'attemptBoth'); }
          var started = Date.now();
          var next = function (i) {
            if (i >= TRIES.length) return Promise.resolve(null);
            var pause = i % 4 === 0 ? new Promise(function (r) { setTimeout(r, 0); }) : Promise.resolve();  // let the page breathe
            return pause.then(function () { return withJsQR(source, width, height, TRIES[i][0], TRIES[i][1], TRIES[i][2]); })
              .then(function (text) { return text !== null || Date.now() - started > 8000 ? text : next(i + 1); });
          };
          return next(0);
        };
        if (!detector) return viaJsQR();
        return detector.detect(source).then(function (codes) { return codes.length ? codes[0].rawValue : viaJsQR(); }, viaJsQR);
      };
      var show = function (text) {
        if (text === null) { setOut('fts-qr-read', t('No QR code found in it. Fill the picture with the code and keep it sharp.', 'Kein QR-Code darin gefunden. Den Code bildfüllend und scharf aufnehmen.'), true); return false; }
        setOut('fts-qr-read', text); return true;
      };
      $('fts-qr-read-copy').onclick = function () { var o = $('fts-qr-read'); if (!o.classList.contains('is-error') && o.textContent !== '—') api.copyText(o.textContent); };
      $('fts-qr-photo').onchange = function () {
        var file = this.files && this.files[0]; if (!file) return;
        setOut('fts-qr-read', t('Reading …', 'Lese …'));
        createImageBitmap(file).then(function (img) { return decode(img, img.width, img.height, true); }).then(show)
          .catch(function () { setOut('fts-qr-read', t('This image can’t be read.', 'Dieses Bild lässt sich nicht lesen.'), true); });
      };
      if (canCamera) $('fts-qr-cam').onclick = function () {
        if (stream) return stop();
        navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}}).then(function (s) {
          stream = s; var v = $('fts-qr-video'); v.srcObject = s; v.hidden = false; v.play(); looping = true;
          $('fts-qr-cam').textContent = t('Stop the camera', 'Kamera beenden');
          setOut('fts-qr-read', t('Hold the code in front of the camera …', 'Den Code vor die Kamera halten …'));
          var tick = function () {
            if (!looping || !document.body.contains(v)) return stop();
            if (!v.videoWidth) return setTimeout(tick, 200);
            decode(v, v.videoWidth, v.videoHeight, false)
              .then(function (text) { if (text !== null) { show(text); stop(); } else setTimeout(tick, 200); })
              .catch(function () { setTimeout(tick, 500); });
          };
          tick();
        }).catch(function () { setOut('fts-qr-read', t('The camera isn’t available here.', 'Die Kamera ist hier nicht verfügbar.'), true); });
      };
    };

    // ---- One-time pad
    renderers['one-time-pad'] = function () {
      return api.panel(t('One-time pad', 'One-Time-Pad'),
        t('Pad sheets of random letters to print twice: one for you, one for the other station. A message added letter by letter to the pad can’t be broken, as long as each sheet is used once and then destroyed.',
          'Blätter mit Zufallsbuchstaben, zweimal drucken: eines für dich, eines für die Gegenstelle. Eine Nachricht, Buchstabe für Buchstabe mit dem Blatt verrechnet, ist nicht zu brechen, solange jedes Blatt nur einmal verwendet und dann vernichtet wird.'),
        `<h4 class="fts-sub">${t('Make pad sheets', 'Blätter erstellen')}</h4>
        <div class="ft3-form-grid">${api.selectField('fts-otp-groups', t('Groups of 5 per sheet', 'Fünfergruppen pro Blatt'), [['50', '50'], ['100', '100'], ['200', '200']], '100')}
          ${api.selectField('fts-otp-sheets', t('Sheets', 'Blätter'), [['1', '1'], ['2', '2'], ['5', '5'], ['10', '10']], '1')}</div>
        <div class="ft3-actions">${api.actionButton('fts-otp-make', t('Make sheets', 'Blätter erstellen'), true)}${api.actionButton('fts-otp-print', t('Print twice', 'Zweimal drucken'))}${api.actionButton('fts-otp-use', t('Use the first sheet below', 'Erstes Blatt unten verwenden'))}</div>
        <div class="fts-pad-list" id="fts-otp-list"></div>`) +
        `<section class="ft3-panel"><header class="ft3-panel-head"><div><h3>${t('Use a sheet', 'Blatt verwenden')}</h3><p>${t('The first group of a sheet is its name and is sent first; the key starts after it.', 'Die erste Gruppe eines Blatts ist sein Name und wird zuerst gesendet; der Schlüssel beginnt danach.')}</p></div></header>
          ${modes('fts-otp', [['encrypt', t('Encrypt', 'Verschlüsseln')], ['decrypt', t('Decrypt', 'Entschlüsseln')]], 'encrypt')}
          <label class="ft3-field"><span>${t('Pad sheet (the letter groups)', 'Blatt (die Buchstabengruppen)')}</span><textarea class="ft3-textarea fts-text" id="fts-otp-pad" spellcheck="false" autocomplete="off"></textarea></label>
          <div class="ft3-form-grid">
            <label class="ft3-field"><span>${t('Start at key group', 'Ab Schlüsselgruppe')}</span><input class="ft3-input" id="fts-otp-start" type="number" min="1" step="1" value="1"></label>
            <div class="fts-bytes" id="fts-otp-left"></div></div>
          <label class="ft3-field"><span id="fts-otp-in-label">${t('Message', 'Nachricht')}</span><textarea class="ft3-textarea fts-text" id="fts-otp-in" spellcheck="false" autocomplete="off"></textarea></label>
          <div class="ft3-actions">${api.actionButton('fts-otp-run', t('Encrypt', 'Verschlüsseln'), true)}${api.actionButton('fts-otp-copy', t('Copy result', 'Ergebnis kopieren'))}</div>
          <div class="ft3-output fts-secret" id="fts-otp-out" aria-live="polite">—</div>
          ${note(t('Only letters A–Z are sent: umlauts become AE, OE, UE, digits are spelled out and spaces become X. Never use a key group twice; cross out what you used.',
                   'Gesendet werden nur Buchstaben A–Z: Umlaute werden zu AE, OE, UE, Ziffern ausgeschrieben, Leerzeichen zu X. Nie eine Schlüsselgruppe zweimal verwenden; Benutztes durchstreichen.'))}</section>`;
    };
    binders['one-time-pad'] = function () {
      var sheets = [], mode = 'encrypt';
      var sheetHtml = function (sheet, index) {
        var rows = [], gs = groups(sheet.slice(5));
        for (var i = 0; i < gs.length; i += 10) rows.push(`<tr><th>${i + 1}</th><td>${gs.slice(i, i + 10).join(' ')}</td></tr>`);
        return `<article class="fts-pad"><header><strong>${t('Sheet', 'Blatt')} ${sheet.slice(0, 5)}</strong><span>${index + 1} / ${sheets.length} · ${gs.length} ${t('groups', 'Gruppen')}</span></header><table>${rows.join('')}</table></article>`;
      };
      $('fts-otp-make').onclick = function () {
        var n = +$('fts-otp-groups').value, count = +$('fts-otp-sheets').value;
        sheets = [];
        for (var i = 0; i < count; i++) sheets.push(randomLetters(5 + n * 5));
        $('fts-otp-list').innerHTML = sheets.map(sheetHtml).join('');
      };
      $('fts-otp-print').onclick = function () {
        if (!sheets.length) return api.toast(t('Make sheets first.', 'Zuerst Blätter erstellen.'), 'error');
        var one = sheets.map(sheetHtml).join('');
        printHtml('<div class="fts-print-pads">' + one + '</div><div class="fts-print-pads fts-print-break">' + one + '</div>', '');
      };
      $('fts-otp-use').onclick = function () {
        if (!sheets.length) return api.toast(t('Make sheets first.', 'Zuerst Blätter erstellen.'), 'error');
        $('fts-otp-pad').value = groups(sheets[0]).join(' '); $('fts-otp-start').value = '1'; left();
        $('fts-otp-pad').scrollIntoView({block: 'center', behavior: 'smooth'});
      };
      var left = function () {
        var pad = padLetters($('fts-otp-pad').value), start = Math.max(1, Math.floor(+$('fts-otp-start').value || 1));
        var keyGroups = Math.max(0, Math.floor((pad.length - 5) / 5)), free = Math.max(0, keyGroups - start + 1);
        $('fts-otp-left').textContent = pad.length >= 10 ? t(`Sheet ${pad.slice(0, 5)} · ${free} of ${keyGroups} key groups left from here`, `Blatt ${pad.slice(0, 5)} · ab hier ${free} von ${keyGroups} Schlüsselgruppen frei`) : '';
      };
      $('fts-otp-pad').oninput = left; $('fts-otp-start').oninput = left;
      bindModes('fts-otp', function (m) {
        mode = m;
        $('fts-otp-run').textContent = m === 'encrypt' ? t('Encrypt', 'Verschlüsseln') : t('Decrypt', 'Entschlüsseln');
        $('fts-otp-in-label').textContent = m === 'encrypt' ? t('Message', 'Nachricht') : t('Received groups (sheet name first)', 'Empfangene Gruppen (Blattname zuerst)');
        setOut('fts-otp-out', '—');
      });
      $('fts-otp-run').onclick = function () {
        var pad = padLetters($('fts-otp-pad').value), start = Math.max(1, Math.floor(+$('fts-otp-start').value || 1));
        if (pad.length < 10) return setOut('fts-otp-out', t('Enter the pad sheet first.', 'Zuerst das Blatt eingeben.'), true);
        var name = pad.slice(0, 5), key = pad.slice(5 + (start - 1) * 5);
        if (mode === 'encrypt') {
          var plain = normaliseMessage($('fts-otp-in').value, lang());
          if (!plain) return setOut('fts-otp-out', t('Write the message first.', 'Zuerst die Nachricht schreiben.'), true);
          while (plain.length % 5) plain += 'X';
          if (plain.length > key.length) return setOut('fts-otp-out', t('The sheet has too few key groups left for this message.', 'Das Blatt hat für diese Nachricht zu wenige freie Schlüsselgruppen.'), true);
          var used = plain.length / 5;
          setOut('fts-otp-out', name + ' ' + groups(shiftLetters(plain, key, 1)).join(' ') + '\n\n' +
            t(`Used key groups ${start}–${start + used - 1}; the next message starts at ${start + used}.`, `Schlüsselgruppen ${start}–${start + used - 1} verwendet; die nächste Nachricht beginnt bei ${start + used}.`));
        } else {
          var cipher = padLetters($('fts-otp-in').value);
          if (cipher.slice(0, 5) === name) cipher = cipher.slice(5);
          else if (cipher.length % 5 === 0 && cipher.length >= 10 && /^[A-Z]{5}$/.test(cipher.slice(0, 5))) {
            return setOut('fts-otp-out', t(`This message names sheet ${cipher.slice(0, 5)}, not ${name}.`, `Diese Nachricht nennt Blatt ${cipher.slice(0, 5)}, nicht ${name}.`), true);
          }
          if (!cipher) return setOut('fts-otp-out', t('Enter the received groups.', 'Die empfangenen Gruppen eingeben.'), true);
          if (cipher.length > key.length) return setOut('fts-otp-out', t('The message is longer than the key left on this sheet.', 'Die Nachricht ist länger als der freie Schlüssel auf diesem Blatt.'), true);
          var text = shiftLetters(cipher, key, -1);
          setOut('fts-otp-out', text + '\n' + text.replace(/X+$/, '').replace(/X/g, ' '));
        }
      };
      $('fts-otp-copy').onclick = function () { var o = $('fts-otp-out'); if (!o.classList.contains('is-error') && o.textContent !== '—') api.copyText(o.textContent.split('\n')[0]); };
    };

    // ---- TOTP
    renderers.totp = function () {
      return api.panel(t('2FA codes (TOTP)', '2FA-Codes (TOTP)'),
        t('Shows the six-digit sign-in code of an account from its setup key, for when the phone with the authenticator app is gone. Use the key from the account’s backup or its setup QR link.',
          'Zeigt den sechsstelligen Anmeldecode eines Kontos aus seinem Einrichtungsschlüssel, für wenn das Handy mit der Authenticator-App fehlt. Den Schlüssel aus der Sicherung des Kontos oder dessen Einrichtungs-Link nehmen.'),
        `<label class="ft3-field"><span>${t('Setup key (Base32) or otpauth:// link', 'Einrichtungsschlüssel (Base32) oder otpauth://-Link')}</span><input class="ft3-input" id="fts-totp-secret" type="password" autocomplete="off" spellcheck="false"></label>
        <div class="fts-pass-row"><label class="fts-check"><input type="checkbox" id="fts-totp-show"> ${t('Show key', 'Schlüssel zeigen')}</label><span class="fts-strength" id="fts-totp-label"></span></div>
        <div class="ft3-form-grid three">${api.selectField('fts-totp-digits', t('Digits', 'Stellen'), [['6', '6'], ['8', '8']], '6')}
          ${api.selectField('fts-totp-period', t('Period', 'Dauer'), [['30', '30 s'], ['60', '60 s']], '30')}
          ${api.selectField('fts-totp-alg', t('Algorithm', 'Algorithmus'), [['SHA1', 'SHA-1'], ['SHA256', 'SHA-256'], ['SHA512', 'SHA-512']], 'SHA1')}</div>
        <div class="fts-totp" id="fts-totp-box"><div><span>${t('Code now', 'Code jetzt')}</span><strong id="fts-totp-now">—</strong></div>
          <div><span>${t('Next', 'Nächster')}</span><b id="fts-totp-next">—</b></div></div>
        <div class="fts-progress" id="fts-totp-bar"><span></span></div>
        <div class="ft3-actions">${api.actionButton('fts-totp-copy', t('Copy code', 'Code kopieren'), true)}${api.actionButton('fts-totp-clear', t('Clear', 'Leeren'), false, 'data-ft3-tone="danger"')}</div>
        <p class="fts-note" id="fts-totp-clock"></p>` +
        note(t('The key gives full access to the second factor: type it only on a device you trust. Nothing is stored. Codes depend on the clock: if they’re refused, compare the time shown above with a radio or GPS clock.',
               'Der Schlüssel gibt vollen Zugriff auf den zweiten Faktor: nur auf einem vertrauenswürdigen Gerät eingeben. Nichts wird gespeichert. Codes hängen an der Uhr: werden sie abgelehnt, die oben gezeigte Zeit mit einer Funk- oder GPS-Uhr vergleichen.')));
    };
    binders.totp = function () {
      var key = null;
      var read = function () {
        var raw = $('fts-totp-secret').value.trim(), info = parseOtpauth(raw);
        $('fts-totp-label').textContent = '';
        if (info) {
          $('fts-totp-digits').value = info.digits === '8' ? '8' : '6';
          $('fts-totp-period').value = info.period === '60' ? '60' : '30';
          $('fts-totp-alg').value = ['SHA1', 'SHA256', 'SHA512'].indexOf(info.algorithm.replace('-', '')) >= 0 ? info.algorithm.replace('-', '') : 'SHA1';
          var account = info.issuer && info.label.indexOf(info.issuer + ':') === 0 ? info.label.slice(info.issuer.length + 1) : info.label;
          $('fts-totp-label').textContent = [info.issuer, account].filter(Boolean).join(' · ');
          raw = info.secret;
        }
        key = null;
        if (!raw) return;
        try { key = b32decode(raw); if (key.length < 10) { key = null; throw new Error('short'); } }
        catch (_) { key = null; $('fts-totp-label').textContent = t('This isn’t a valid setup key (letters A–Z and digits 2–7).', 'Das ist kein gültiger Einrichtungsschlüssel (Buchstaben A–Z und Ziffern 2–7).'); }
        tick();
      };
      var format = function (code) { return code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code.slice(0, 4) + ' ' + code.slice(4); };
      var tick = function () {
        if (!$('fts-totp-now')) return;
        var now = Date.now() / 1000, period = +$('fts-totp-period').value, digits = +$('fts-totp-digits').value, hash = HASH_BY_NAME($('fts-totp-alg').value);
        var counter = Math.floor(now / period), left = period - (now % period);
        $('fts-totp-clock').textContent = t('This device’s clock: ', 'Uhr dieses Geräts: ') + new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
        var bar = $('fts-totp-bar').firstElementChild; bar.style.width = Math.round(left / period * 100) + '%';
        if (!key) { $('fts-totp-now').textContent = '—'; $('fts-totp-next').textContent = '—'; return; }
        $('fts-totp-now').textContent = format(hotp(key, counter, digits, hash));
        $('fts-totp-next').textContent = format(hotp(key, counter + 1, digits, hash)) + ' · ' + Math.ceil(left) + ' s';
      };
      $('fts-totp-secret').oninput = read;
      ['fts-totp-digits', 'fts-totp-period', 'fts-totp-alg'].forEach(function (id) { $(id).onchange = tick; });
      $('fts-totp-show').onchange = function () { $('fts-totp-secret').type = this.checked ? 'text' : 'password'; };
      $('fts-totp-copy').onclick = function () { var c = $('fts-totp-now').textContent.replace(/\s/g, ''); if (/^\d+$/.test(c)) api.copyText(c); };
      $('fts-totp-clear').onclick = function () { $('fts-totp-secret').value = ''; read(); tick(); };
      api.timers.totp = setInterval(tick, 1000);
      tick();
    };

    return {renderers: renderers, binders: binders};
  }

  // Method cards and reference tests.
  var META = {
    'secret-share': {source: 'Shamir, “How to share a secret” (1979); arithmetic in GF(2^8) with the AES polynomial; crypto.getRandomValues',
      formulaEn: 'Each byte of the secret (plus 4 bytes of its SHA-256) is the constant term of a random polynomial of degree k − 1; part x holds its values at x. Any k parts give the polynomial back by Lagrange interpolation.',
      formulaDe: 'Jedes Byte des Geheimnisses (plus 4 Bytes seines SHA-256) ist das konstante Glied eines zufälligen Polynoms vom Grad k − 1; Teil x enthält seine Werte bei x. Beliebige k Teile ergeben das Polynom per Lagrange-Interpolation zurück.',
      units: 'parts', rounding: 'exact',
      limitsEn: 'Whoever gathers enough parts has the secret. A part doesn’t prove who made it.',
      limitsDe: 'Wer genug Teile sammelt, hat das Geheimnis. Ein Teil beweist nicht, wer ihn erstellt hat.'},
    qr: {source: 'ISO/IEC 18004 (QR code model 2), byte mode; Reed-Solomon error correction; reading: BarcodeDetector or jsQR 1.4.0 (Apache-2.0)',
      formulaEn: 'UTF-8 bytes in the smallest version that fits the chosen error correction; the mask with the lowest penalty is used.',
      formulaDe: 'UTF-8-Bytes in der kleinsten Version, die zur gewählten Fehlerkorrektur passt; die Maske mit der kleinsten Strafwertung wird verwendet.',
      units: 'bytes, modules', rounding: 'exact',
      limitsEn: 'A QR code isn’t secret: anyone who sees it can read it. Reading uses the browser’s own reader or jsQR 1.4.0; very blurred or bent codes may not read.',
      limitsDe: 'Ein QR-Code ist nicht geheim: wer ihn sieht, kann ihn lesen. Gelesen wird mit dem Leser des Browsers oder jsQR 1.4.0; sehr unscharfe oder gebogene Codes gehen vielleicht nicht.'},
    'one-time-pad': {source: 'Vernam cipher / one-time pad (Shannon 1949), letters mod 26',
      formulaEn: 'Cipher letter = (message letter + key letter) mod 26 with A = 0; decryption subtracts. Key letters from crypto.getRandomValues, without bias.',
      formulaDe: 'Geheimbuchstabe = (Nachrichtenbuchstabe + Schlüsselbuchstabe) mod 26 mit A = 0; Entschlüsseln zieht ab. Schlüsselbuchstaben aus crypto.getRandomValues, ohne Verzerrung.',
      units: 'letters, groups of 5', rounding: 'exact',
      limitsEn: 'Secure only if every sheet is used once, kept secret and destroyed. It doesn’t show whether a message was changed.',
      limitsDe: 'Nur sicher, wenn jedes Blatt einmal verwendet, geheim gehalten und vernichtet wird. Zeigt nicht, ob eine Nachricht verändert wurde.'},
    totp: {source: 'RFC 6238 (TOTP), RFC 4226 (HOTP), RFC 2104 (HMAC)',
      formulaEn: 'Code = HOTP(key, floor(Unix time / period)): HMAC of the counter, dynamically truncated, mod 10^digits.',
      formulaDe: 'Code = HOTP(Schlüssel, floor(Unix-Zeit / Dauer)): HMAC des Zählers, dynamisch gekürzt, mod 10^Stellen.',
      units: 'digits, seconds', rounding: 'whole periods',
      limitsEn: 'Needs the correct time within about one period. The key is as sensitive as a password.',
      limitsDe: 'Braucht die richtige Zeit auf etwa eine Dauer genau. Der Schlüssel ist so heikel wie ein Passwort.'},
  };
  var TESTS = {
    'secret-share': function () {
      if (gmul(0x57, 0x83) !== 0xC1) return false;  // FIPS 197, 4.2
      var parts = split('Bothy ✓', 5, 3).map(function (s) { return parseShare(s.text); });
      if (combine([parts[0], parts[2], parts[4]]) !== 'Bothy ✓' || combine([parts[3], parts[1], parts[4]]) !== 'Bothy ✓') return false;
      try { combine([parts[0], parts[1], {needed: 3, x: parts[2].x, id: parts[2].id, y: parts[3].y}]); return false; } catch (_) { return true; }
    },
    qr: function () {
      // The code for "BOTHY" at level M, checked once against zbar; its modules hashed.
      var qr = Q.encode('BOTHY', 'M'), bits = qr.modules.map(function (row) { return row.map(function (d) { return d ? 1 : 0; }).join(''); }).join('');
      return qr.version === 1 && hex(C.sha256(te.encode(bits))).slice(0, 16) === QR_REFERENCE;
    },
    'one-time-pad': function () { return shiftLetters('HELLO', 'XMCKL', 1) === 'EQNVZ' && shiftLetters('EQNVZ', 'XMCKL', -1) === 'HELLO'; },
    totp: function () {
      var k20 = te.encode('12345678901234567890'), k32 = te.encode('12345678901234567890123456789012'), k64 = te.encode('1234567890123456789012345678901234567890123456789012345678901234');
      return hotp(k20, 0, 6, C.sha1) === '755224' && hotp(k20, 1, 8, C.sha1) === '94287082' && hotp(k20, Math.floor(1111111109 / 30), 8, C.sha1) === '07081804' &&
        hotp(k32, 1, 8, C.sha256) === '46119246' && hotp(k64, 1, 8, C.sha512) === '90693936' && hex(b32decode(b32encode(k20))) === hex(k20);
    },
  };
  var QR_REFERENCE = 'c390c29132941341';

  window.BothyFieldToolsExtensions = (window.BothyFieldToolsExtensions || []).concat([{setup: setup, meta: C && Q ? META : {}, tests: C && Q ? TESTS : {}}]);
  window.BothySecrets = Object.freeze({loadJsQR: loadJsQR, split: split, parseShare: parseShare, combine: combine, hotp: hotp, b32encode: b32encode, b32decode: b32decode, normaliseMessage: normaliseMessage, shiftLetters: shiftLetters});
})();
