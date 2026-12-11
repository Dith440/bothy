/* BOTHY_FIELD_TOOLS_SECURITY_V1: the Data & Security tools (Tools page).
 *
 * Encrypt a message, encrypt a file, checksums, passwords and passphrases, encode/decode. Everything runs here in the
 * browser; nothing is sent anywhere. The crypto is BothyCrypto (vendor/bothy-crypto-v1.js: the audited @noble/ciphers
 * and @noble/hashes), because the browser's own Web Crypto only exists on secure origins: the Bothy's own screen has
 * it, a phone on http://192.168.x.x does not.
 *
 * The encrypted format (.bothyenc files and BOTHY MESSAGE text; docs/encryption.md, tools/bothy/bothy_crypt.py):
 *   header (40 bytes): "BOTHYENC" | version 1 | kdf 1 = scrypt | log2 N | r | p | salt (16) | nonce prefix (7) |
 *                      piece size (uint32, big endian)
 *   key = scrypt(passphrase as UTF-8 NFC, salt, N, r, p, 32 bytes)
 *   then the pieces: AES-256-GCM of each piece of the plaintext (the last one may be shorter, or empty), with the
 *   nonce prefix | piece number (uint32) | 1 for the last piece, else 0, and the header as associated data.
 */
(function () {
  'use strict';
  var C = window.BothyCrypto;
  var te = new TextEncoder();
  var MAGIC = 'BOTHYENC', VERSION = 1, KDF_SCRYPT = 1, LOG_N = 16, R = 8, P = 1, PIECE = 1 << 20, HEADER = 40, TAG = 16;
  var ARMOR_BEGIN = '-----BEGIN BOTHY MESSAGE-----', ARMOR_END = '-----END BOTHY MESSAGE-----';
  // BOTHY_MESH_SEND_V1: the one-line form for Mesh is the Base64 alone; it starts with "BOTHYENC" in Base64.
  var ONE_LINE = /^Qk9USFlFTkM[A-Za-z0-9+/=_-]{20,}$/;
  function oneLine(armored) {
    var body = String(armored), a = body.indexOf(ARMOR_BEGIN), b = body.indexOf(ARMOR_END);
    if (a >= 0 && b > a) body = body.slice(a + ARMOR_BEGIN.length, b);
    return body.replace(/\s+/g, '');
  }
  var MEMORY_LIMIT = 1024 * 1024 * 1024;  // without a save dialog, the result is held in memory: up to 1 GB

  function wrongPassphrase() {
    return new Error(lang() === 'de' ? 'Die Passphrase ist falsch, oder die Daten sind beschädigt.' : 'The passphrase is wrong, or the data is damaged.');
  }
  var lang = function () { return 'en'; };

  // ---------------------------------------------------------------------------------------------- the format
  function makeHeader(salt, prefix, logN, r, p, piece) {
    var h = new Uint8Array(HEADER);
    h.set(te.encode(MAGIC), 0);
    h[8] = VERSION; h[9] = KDF_SCRYPT; h[10] = logN; h[11] = r; h[12] = p;
    h.set(salt, 13); h.set(prefix, 29);
    new DataView(h.buffer).setUint32(36, piece);
    return h;
  }
  function readHeader(h) {
    var de = lang() === 'de';
    if (h.length < HEADER || new TextDecoder().decode(h.subarray(0, 8)) !== MAGIC) {
      throw new Error(de ? 'Das ist keine Bothy-verschlüsselte Datei oder Nachricht.' : 'This isn’t something encrypted with Bothy.');
    }
    if (h[8] !== VERSION || h[9] !== KDF_SCRYPT) throw new Error(de ? 'Diese Version des Formats kennt dieses Bothy nicht.' : 'This Bothy doesn’t know this version of the format.');
    var info = {logN: h[10], r: h[11], p: h[12], salt: h.slice(13, 29), prefix: h.slice(29, 36),
                piece: new DataView(h.buffer, h.byteOffset).getUint32(36), header: h.slice(0, HEADER)};
    if (info.logN < 10 || info.logN > 20 || info.r < 1 || info.r > 32 || info.p < 1 || info.p > 16 || info.piece < 1024 || info.piece > (1 << 24)) {
      throw new Error(de ? 'Die Kopfdaten sind beschädigt.' : 'The header is damaged.');
    }
    return info;
  }
  function nonce(prefix, index, last) {
    var n = new Uint8Array(12);
    n.set(prefix, 0);
    new DataView(n.buffer).setUint32(7, index);
    n[11] = last ? 1 : 0;
    return n;
  }
  function deriveKey(passphrase, salt, logN, r, p, onProgress) {
    return C.scryptAsync(te.encode(String(passphrase).normalize('NFC')), salt, {N: Math.pow(2, logN), r: r, p: p, dkLen: 32, onProgress: onProgress});
  }
  function sealPiece(key, info, index, last, data) { return C.gcm(key, nonce(info.prefix, index, last), info.header).encrypt(data); }
  function openPiece(key, info, index, last, data) {
    try { return C.gcm(key, nonce(info.prefix, index, last), info.header).decrypt(data); }
    catch (_) { throw wrongPassphrase(); }
  }
  function freshInfo() {
    var salt = C.randomBytes(16), prefix = C.randomBytes(7);
    return {logN: LOG_N, r: R, p: P, salt: salt, prefix: prefix, piece: PIECE, header: makeHeader(salt, prefix, LOG_N, R, P, PIECE)};
  }

  function toBase64(bytes) {
    var out = '', step = 0x8000;
    for (var i = 0; i < bytes.length; i += step) out += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(out);
  }
  function fromBase64(text) {
    var clean = String(text).replace(/[\s\r\n]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    var bin = atob(clean), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function concat(parts) {
    var size = parts.reduce(function (n, p) { return n + p.length; }, 0), out = new Uint8Array(size), at = 0;
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }

  // A message: the whole format in memory, as text between BEGIN/END lines.
  async function encryptText(text, passphrase, onProgress) {
    var info = freshInfo();
    var key = await deriveKey(passphrase, info.salt, info.logN, info.r, info.p, onProgress);
    var data = te.encode(text), pieces = [info.header];
    var count = Math.max(1, Math.ceil(data.length / info.piece));
    for (var i = 0; i < count; i++) pieces.push(sealPiece(key, info, i, i === count - 1, data.subarray(i * info.piece, (i + 1) * info.piece)));
    var b64 = toBase64(concat(pieces)).replace(/(.{64})/g, '$1\n').trim();
    return ARMOR_BEGIN + '\n' + b64 + '\n' + ARMOR_END;
  }
  async function decryptText(armored, passphrase, onProgress) {
    var body = String(armored);
    var a = body.indexOf(ARMOR_BEGIN), b = body.indexOf(ARMOR_END);
    if (a >= 0 && b > a) body = body.slice(a + ARMOR_BEGIN.length, b);
    var bytes;
    try { bytes = fromBase64(body); } catch (_) { bytes = new Uint8Array(0); }
    var info = readHeader(bytes);
    var key = await deriveKey(passphrase, info.salt, info.logN, info.r, info.p, onProgress);
    var rest = bytes.subarray(HEADER), seg = info.piece + TAG, count = Math.ceil(rest.length / seg), out = [];
    if (rest.length < TAG) throw wrongPassphrase();
    for (var i = 0; i < count; i++) out.push(openPiece(key, info, i, i === count - 1, rest.subarray(i * seg, (i + 1) * seg)));
    try { return new TextDecoder('utf-8', {fatal: true}).decode(concat(out)); }
    catch (_) { throw wrongPassphrase(); }
  }

  // A file: read and written piece by piece, so large files don't have to fit in memory.
  async function encryptFile(file, passphrase, sink, onProgress, onKey) {
    var info = freshInfo();
    var key = await deriveKey(passphrase, info.salt, info.logN, info.r, info.p, onKey);
    await sink.write(info.header);
    var offset = 0, index = 0;
    do {
      var end = Math.min(offset + info.piece, file.size), last = end >= file.size;
      var data = new Uint8Array(await file.slice(offset, end).arrayBuffer());
      await sink.write(sealPiece(key, info, index, last, data));
      offset = end; index++;
      onProgress(offset, file.size);
    } while (offset < file.size);
  }
  async function decryptFile(file, passphrase, sink, onProgress, onKey) {
    var info = readHeader(new Uint8Array(await file.slice(0, HEADER).arrayBuffer()));
    var key = await deriveKey(passphrase, info.salt, info.logN, info.r, info.p, onKey);
    var seg = info.piece + TAG, size = file.size - HEADER;
    if (size < TAG) throw wrongPassphrase();
    var count = Math.ceil(size / seg);
    for (var i = 0; i < count; i++) {
      var start = HEADER + i * seg, data = new Uint8Array(await file.slice(start, Math.min(start + seg, file.size)).arrayBuffer());
      await sink.write(openPiece(key, info, i, i === count - 1, data));
      onProgress(Math.min(start + seg, file.size), file.size);
    }
  }

  // Where a file result goes: a save dialog that writes as it goes (the Bothy's own screen), or memory (other devices).
  async function makeSink(name, expectedSize) {
    if (window.showSaveFilePicker) {
      var handle = await window.showSaveFilePicker({suggestedName: name});
      var writable = await handle.createWritable();
      return {write: function (d) { return writable.write(d); }, close: function () { return writable.close(); },
              abort: function () { return writable.abort().catch(function () {}); }, saved: true};
    }
    if (expectedSize > MEMORY_LIMIT) {
      throw new Error(lang() === 'de'
        ? 'Dateien über 1 GB lassen sich nur am Bildschirm des Bothy verschlüsseln (dort gibt es einen Speichern-Dialog).'
        : 'Files over 1 GB can only be done on the Bothy’s own screen (it has a save dialog).');
    }
    var parts = [];
    return {write: function (d) { parts.push(d); return Promise.resolve(); }, abort: function () { parts = []; },
            close: function () {
              var url = URL.createObjectURL(new Blob(parts, {type: 'application/octet-stream'}));
              var a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
              setTimeout(function () { URL.revokeObjectURL(url); }, 60000); parts = [];
              return Promise.resolve();
            }, saved: false};
  }

  // ---------------------------------------------------------------------------------------------- helpers
  var HASHES = {
    sha256: function () { return C.sha256.create(); }, sha512: function () { return C.sha512.create(); },
    sha384: function () { return C.sha384.create(); }, sha1: function () { return C.sha1.create(); }, md5: function () { return C.md5.create(); },
  };
  function hex(bytes) { return Array.prototype.map.call(bytes, function (v) { return v.toString(16).padStart(2, '0'); }).join(''); }
  function bits(n) { return Math.round(n); }
  // A rough strength figure for a passphrase someone typed: the character groups it uses, times its length.
  function typedStrength(value) {
    var pool = 0;
    if (/[a-z]/.test(value)) pool += 26;
    if (/[A-Z]/.test(value)) pool += 26;
    if (/[0-9]/.test(value)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(value)) pool += 33;
    var words = value.trim().split(/[\s\-_.]+/).filter(Boolean).length;
    var estimate = value.length * Math.log2(pool || 1);
    if (words >= 3) estimate = Math.min(estimate, words * 11 + 10);  // words people pick are far from random letters
    return estimate;
  }
  function strengthLabel(entropy, t) {
    if (entropy < 40) return {cls: 'weak', text: t('Weak', 'Schwach')};
    if (entropy < 64) return {cls: 'fair', text: t('Fair', 'Mittel')};
    if (entropy < 90) return {cls: 'good', text: t('Strong', 'Stark')};
    return {cls: 'great', text: t('Very strong', 'Sehr stark')};
  }
  function size(n) {
    var units = ['B', 'KB', 'MB', 'GB'], i = 0;
    while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
    return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + units[i];
  }

  // ---------------------------------------------------------------------------------------------- the tools
  function setup(api) {
    var t = api.txt, $ = api.$, esc = api.esc;
    lang = api.language;
    if (!C) {
      var missing = function () { return api.panel(t('Unavailable', 'Nicht verfügbar'), '', `<div class="ft3-note">${t('The crypto library didn’t load. Reload the page.', 'Die Krypto-Bibliothek wurde nicht geladen. Lade die Seite neu.')}</div>`); };
      return {renderers: {'encrypt-text': missing, 'encrypt-file': missing}};
    }
    var passFields = function (prefix, repeat) {
      return `<div class="ft3-form-grid${repeat ? '' : ' one'}">
        <label class="ft3-field"><span>${t('Passphrase', 'Passphrase')}</span><input class="ft3-input" id="${prefix}-pass" type="password" autocomplete="new-password" spellcheck="false"></label>
        ${repeat ? `<label class="ft3-field"><span>${t('Repeat it', 'Wiederholen')}</span><input class="ft3-input" id="${prefix}-pass2" type="password" autocomplete="new-password" spellcheck="false"></label>` : ''}
      </div>
      <div class="fts-pass-row"><label class="fts-check"><input type="checkbox" id="${prefix}-show"> ${t('Show passphrase', 'Passphrase zeigen')}</label><span class="fts-strength" id="${prefix}-strength" aria-live="polite"></span></div>`;
    };
    var bindPass = function (prefix) {
      var a = $(prefix + '-pass'), b = $(prefix + '-pass2'), show = $(prefix + '-show'), meter = $(prefix + '-strength');
      show.onchange = function () { [a, b].forEach(function (el) { if (el) el.type = show.checked ? 'text' : 'password'; }); };
      a.oninput = function () {
        if (!a.value) { meter.textContent = ''; meter.className = 'fts-strength'; return; }
        var e = typedStrength(a.value), s = strengthLabel(e, t);
        meter.className = 'fts-strength is-' + s.cls;
        meter.textContent = s.text + ' · ' + t('about', 'etwa') + ' ' + bits(e) + ' bit';
      };
      return function (needRepeat) {
        if (!a.value) throw new Error(t('Enter a passphrase.', 'Gib eine Passphrase ein.'));
        if (needRepeat && b && b.value !== a.value) throw new Error(t('The two passphrases don’t match.', 'Die beiden Passphrasen stimmen nicht überein.'));
        return a.value;
      };
    };
    var modeSwitch = function (id, value) {
      return `<div class="fts-modes" role="tablist">
        <button type="button" role="tab" class="fts-mode${value === 'encrypt' ? ' is-active' : ''}" id="${id}-enc" aria-selected="${value === 'encrypt'}">${t('Encrypt', 'Verschlüsseln')}</button>
        <button type="button" role="tab" class="fts-mode${value === 'decrypt' ? ' is-active' : ''}" id="${id}-dec" aria-selected="${value === 'decrypt'}">${t('Decrypt', 'Entschlüsseln')}</button></div>`;
    };
    var progress = function (id) { return `<div class="fts-progress" id="${id}" hidden><span></span></div>`; };
    var setProgress = function (id, fraction, label) {
      var bar = $(id); if (!bar) return;
      bar.hidden = false; bar.firstElementChild.style.width = Math.round(Math.max(0, Math.min(1, fraction)) * 100) + '%';
      if (label !== undefined) bar.dataset.label = label;
    };
    var note = function (html) { return `<p class="fts-note">${html}</p>`; };

    var renderers = {}, binders = {};

    // ---- Encrypt a message
    renderers['encrypt-text'] = function () {
      return api.panel(t('Encrypt a message', 'Nachricht verschlüsseln'),
        t('Locks text with a passphrase. The result is plain text you can send over Mesh, radio or paper; whoever knows the passphrase opens it here, or with bothy crypt.',
          'Sperrt Text mit einer Passphrase. Das Ergebnis ist normaler Text für Mesh, Funk oder Papier; wer die Passphrase kennt, öffnet ihn hier oder mit bothy crypt.'),
        modeSwitch('fts-tx', 'encrypt') +
        `<label class="ft3-field"><span id="fts-tx-in-label">${t('Message', 'Nachricht')}</span><textarea class="ft3-textarea fts-text" id="fts-tx-in" spellcheck="false"></textarea></label>` +
        passFields('fts-tx', true) +
        `<div class="ft3-actions">${api.actionButton('fts-tx-run', t('Encrypt', 'Verschlüsseln'), true)}${api.actionButton('fts-tx-copy', t('Copy result', 'Ergebnis kopieren'))}${api.actionButton('fts-tx-mesh', t('Send over Mesh', 'Über Mesh senden'))}${api.actionButton('fts-tx-clear', t('Clear', 'Leeren'))}</div>` +
        progress('fts-tx-progress') +
        `<label class="ft3-field"><span>${t('Result', 'Ergebnis')}</span><textarea class="ft3-textarea fts-text fts-result" id="fts-tx-out" readonly spellcheck="false"></textarea></label>` +
        note(t('AES-256-GCM with a key made from the passphrase by scrypt. A long passphrase matters most: the generator under Passwords makes good ones. Nothing is stored or sent.',
               'AES-256-GCM mit einem per scrypt aus der Passphrase erzeugten Schlüssel. Am wichtigsten ist eine lange Passphrase: der Generator unter Passwörter erzeugt gute. Nichts wird gespeichert oder gesendet.')));
    };
    binders['encrypt-text'] = function () {
      var mode = 'encrypt';
      var pass = bindPass('fts-tx');
      var setMode = function (m) {
        mode = m;
        $('fts-tx-enc').classList.toggle('is-active', m === 'encrypt'); $('fts-tx-enc').setAttribute('aria-selected', String(m === 'encrypt'));
        $('fts-tx-dec').classList.toggle('is-active', m === 'decrypt'); $('fts-tx-dec').setAttribute('aria-selected', String(m === 'decrypt'));
        $('fts-tx-pass2').closest('.ft3-field').hidden = m === 'decrypt';
        $('fts-tx-mesh').hidden = m === 'decrypt';
        $('fts-tx-run').textContent = m === 'encrypt' ? t('Encrypt', 'Verschlüsseln') : t('Decrypt', 'Entschlüsseln');
        $('fts-tx-in-label').textContent = m === 'encrypt' ? t('Message', 'Nachricht') : t('Encrypted message (BEGIN BOTHY MESSAGE …)', 'Verschlüsselte Nachricht (BEGIN BOTHY MESSAGE …)');
        $('fts-tx-out').value = '';
      };
      $('fts-tx-enc').onclick = function () { setMode('encrypt'); };
      $('fts-tx-dec').onclick = function () { setMode('decrypt'); };
      $('fts-tx-in').addEventListener('input', function () {
        var typed = $('fts-tx-in').value.trim();
        if (mode === 'encrypt' && (typed.indexOf(ARMOR_BEGIN) === 0 || ONE_LINE.test(typed))) setMode('decrypt');
      });
      $('fts-tx-run').onclick = async function () {
        var button = $('fts-tx-run');
        try {
          var passphrase = pass(mode === 'encrypt');
          var input = $('fts-tx-in').value;
          if (!input) throw new Error(mode === 'encrypt' ? t('Write a message first.', 'Schreib zuerst eine Nachricht.') : t('Paste the encrypted message first.', 'Füge zuerst die verschlüsselte Nachricht ein.'));
          button.disabled = true;
          setProgress('fts-tx-progress', 0, t('Making the key…', 'Schlüssel wird erzeugt…'));
          var onKey = function (f) { setProgress('fts-tx-progress', f); };
          $('fts-tx-out').value = mode === 'encrypt' ? await encryptText(input, passphrase, onKey) : await decryptText(input, passphrase, onKey);
          setProgress('fts-tx-progress', 1);
          api.toast(mode === 'encrypt' ? t('Encrypted.', 'Verschlüsselt.') : t('Decrypted.', 'Entschlüsselt.'));
        } catch (error) {
          api.toast(error.message, 'error');
        } finally {
          button.disabled = false;
          setTimeout(function () { var b = $('fts-tx-progress'); if (b) b.hidden = true; }, 600);
        }
      };
      $('fts-tx-copy').onclick = function () { if ($('fts-tx-out').value) api.copyText($('fts-tx-out').value); };
      // BOTHY_MESH_SEND_V1: Mesh gets the same bytes on one line, without the BEGIN/END lines (decrypting here and
      // bothy crypt take both): that leaves room for about 100 characters of message in one Mesh text.
      $('fts-tx-mesh').onclick = function () {
        var armored = $('fts-tx-out').value, send = window.BothyMeshSend;
        if (!armored) { api.toast(t('Encrypt the message first.', 'Verschlüssle die Nachricht zuerst.'), 'error'); return; }
        if (!send) { api.toast(t('Mesh is not available on this page.', 'Mesh ist auf dieser Seite nicht verfügbar.'), 'error'); return; }
        var line = oneLine(armored), n = send.bytes(line);
        if (n > send.limit) { api.toast(t('Too long for one Mesh message (' + n + ' of ' + send.limit + ' characters). Shorten the message to about 100 characters.', 'Zu lang für eine Mesh-Nachricht (' + n + ' von ' + send.limit + ' Zeichen). Kürze die Nachricht auf etwa 100 Zeichen.'), 'error'); return; }
        send.open(line);
      };
      // A message from the Mesh page ("Decrypt in Tools") comes in to decrypt.
      try {
        var handed = JSON.parse(sessionStorage.getItem('bothy.tools.decrypt.v1') || 'null');
        sessionStorage.removeItem('bothy.tools.decrypt.v1');
        if (handed && typeof handed.text === 'string' && Date.now() - Number(handed.at) < 10 * 60 * 1000) {
          setMode('decrypt'); $('fts-tx-in').value = handed.text; setTimeout(function () { $('fts-tx-pass').focus(); }, 0);
        }
      } catch (_) {}
      $('fts-tx-clear').onclick = function () { ['fts-tx-in', 'fts-tx-out', 'fts-tx-pass', 'fts-tx-pass2'].forEach(function (id) { $(id).value = ''; }); $('fts-tx-pass').oninput(); };
    };

    // ---- Encrypt a file
    renderers['encrypt-file'] = function () {
      return api.panel(t('Encrypt a file', 'Datei verschlüsseln'),
        t('Locks any file with a passphrase into a .bothyenc file, and opens it again. The file is read here and never uploaded.',
          'Sperrt jede Datei mit einer Passphrase in eine .bothyenc-Datei und öffnet sie wieder. Die Datei wird hier gelesen und nie hochgeladen.'),
        modeSwitch('fts-fx', 'encrypt') +
        `<label class="ft3-field"><span>${t('File', 'Datei')}</span><input class="ft3-input" id="fts-fx-file" type="file"></label>` +
        `<p class="fts-file-info" id="fts-fx-info"></p>` +
        passFields('fts-fx', true) +
        `<div class="ft3-actions">${api.actionButton('fts-fx-run', t('Encrypt and save', 'Verschlüsseln und speichern'), true)}</div>` +
        progress('fts-fx-progress') +
        `<div class="ft3-output" id="fts-fx-out" aria-live="polite">—</div>` +
        note(t('Same format as messages (AES-256-GCM, scrypt), in 1 MB pieces, so a cut or changed file is noticed. On the Bothy’s own screen a save dialog writes the result as it goes; on other devices it downloads when done (up to 1 GB).',
               'Dasselbe Format wie bei Nachrichten (AES-256-GCM, scrypt), in Stücken zu 1 MB, damit eine gekürzte oder veränderte Datei auffällt. Am Bildschirm des Bothy schreibt ein Speichern-Dialog das Ergebnis direkt; auf anderen Geräten wird es am Ende heruntergeladen (bis 1 GB).')));
    };
    binders['encrypt-file'] = function () {
      var mode = 'encrypt';
      var pass = bindPass('fts-fx');
      var setMode = function (m) {
        mode = m;
        $('fts-fx-enc').classList.toggle('is-active', m === 'encrypt'); $('fts-fx-enc').setAttribute('aria-selected', String(m === 'encrypt'));
        $('fts-fx-dec').classList.toggle('is-active', m === 'decrypt'); $('fts-fx-dec').setAttribute('aria-selected', String(m === 'decrypt'));
        $('fts-fx-pass2').closest('.ft3-field').hidden = m === 'decrypt';
        $('fts-fx-run').textContent = m === 'encrypt' ? t('Encrypt and save', 'Verschlüsseln und speichern') : t('Decrypt and save', 'Entschlüsseln und speichern');
      };
      $('fts-fx-enc').onclick = function () { setMode('encrypt'); };
      $('fts-fx-dec').onclick = function () { setMode('decrypt'); };
      $('fts-fx-file').onchange = async function () {
        var file = $('fts-fx-file').files[0];
        $('fts-fx-info').textContent = file ? file.name + ' · ' + size(file.size) : '';
        if (!file) return;
        var head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        setMode(new TextDecoder().decode(head) === MAGIC ? 'decrypt' : 'encrypt');
      };
      $('fts-fx-run').onclick = async function () {
        var button = $('fts-fx-run'), file = $('fts-fx-file').files[0], sink = null;
        try {
          if (!file) throw new Error(t('Choose a file.', 'Wähle eine Datei.'));
          var passphrase = pass(mode === 'encrypt');
          var name = mode === 'encrypt' ? file.name + '.bothyenc' : (/\.bothyenc$/i.test(file.name) ? file.name.replace(/\.bothyenc$/i, '') : file.name + '.decrypted');
          sink = await makeSink(name, file.size);
          button.disabled = true;
          $('fts-fx-out').textContent = t('Making the key…', 'Schlüssel wird erzeugt…');
          var onKey = function (f) { setProgress('fts-fx-progress', f * 0.15); };
          var onProgress = function (done, total) {
            setProgress('fts-fx-progress', 0.15 + 0.85 * (total ? done / total : 1));
            $('fts-fx-out').textContent = (mode === 'encrypt' ? t('Encrypting…', 'Verschlüsselt…') : t('Decrypting…', 'Entschlüsselt…')) + ' ' + size(done) + ' / ' + size(total);
          };
          if (mode === 'encrypt') await encryptFile(file, passphrase, sink, onProgress, onKey);
          else await decryptFile(file, passphrase, sink, onProgress, onKey);
          await sink.close();
          setProgress('fts-fx-progress', 1);
          $('fts-fx-out').textContent = (sink.saved ? t('Saved as ', 'Gespeichert als ') : t('Downloaded as ', 'Heruntergeladen als ')) + name;
          api.toast(mode === 'encrypt' ? t('Encrypted.', 'Verschlüsselt.') : t('Decrypted.', 'Entschlüsselt.'));
        } catch (error) {
          if (sink) await sink.abort();
          if (error && error.name === 'AbortError') { $('fts-fx-out').textContent = '—'; return; }  // the save dialog was closed
          $('fts-fx-out').textContent = error.message;
          api.toast(error.message, 'error');
        } finally {
          button.disabled = false;
        }
      };
    };

    // ---- Checksum (replaces the SHA-256-only tool)
    renderers.checksum = function () {
      return api.panel(t('Checksum', 'Prüfsumme'),
        t('The checksum of text or a file, read here in pieces (any size, nothing uploaded). Paste the expected value to see whether a download is intact.',
          'Die Prüfsumme von Text oder einer Datei, hier in Stücken gelesen (jede Größe, kein Upload). Füge den erwarteten Wert ein, um zu sehen, ob ein Download unversehrt ist.'),
        `<div class="ft3-form-grid">${api.selectField('fts-hash-alg', t('Method', 'Verfahren'), [['sha256', 'SHA-256'], ['sha512', 'SHA-512'], ['sha384', 'SHA-384'], ['sha1', 'SHA-1 (old)'], ['md5', 'MD5 (old)']], api.storeGet('security.hash', 'sha256'))}
          <label class="ft3-field"><span>${t('Expected value (optional)', 'Erwarteter Wert (optional)')}</span><input class="ft3-input" id="fts-hash-expect" type="text" spellcheck="false" autocomplete="off"></label></div>` +
        `<div class="ft3-form-grid"><label class="ft3-field"><span>${t('Text', 'Text')}</span><textarea class="ft3-textarea" id="fts-hash-text" spellcheck="false">BOTHY</textarea></label>
          <label class="ft3-field"><span>${t('Or a file', 'Oder eine Datei')}</span><input class="ft3-input" id="fts-hash-file" type="file"></label></div>` +
        `<div class="ft3-actions">${api.actionButton('fts-hash-text-run', t('Checksum of the text', 'Prüfsumme des Texts'), true)}${api.actionButton('fts-hash-file-run', t('Checksum of the file', 'Prüfsumme der Datei'))}${api.actionButton('fts-hash-copy', t('Copy', 'Kopieren'))}</div>` +
        progress('fts-hash-progress') +
        `<div class="ft3-output fts-hash-output" id="fts-hash-output">—</div><p class="fts-match" id="fts-hash-match" aria-live="polite" hidden></p>`);
    };
    binders.checksum = function () {
      var digest = '';
      var compare = function () {
        var want = $('fts-hash-expect').value.trim().toLowerCase().replace(/^[a-z0-9-]+[:=]\s*/, '').replace(/\s+/g, '');
        var line = $('fts-hash-match');
        if (!want || !digest) { line.hidden = true; return; }
        var ok = want === digest;
        line.hidden = false;
        line.className = 'fts-match ' + (ok ? 'is-ok' : 'is-bad');
        line.textContent = ok ? t('Matches the expected value.', 'Stimmt mit dem erwarteten Wert überein.') : t('Does NOT match the expected value.', 'Stimmt NICHT mit dem erwarteten Wert überein.');
      };
      var alg = function () { api.storeSet('security.hash', $('fts-hash-alg').value); return $('fts-hash-alg').value; };
      $('fts-hash-text-run').onclick = function () {
        var h = HASHES[alg()](); h.update(te.encode($('fts-hash-text').value)); digest = hex(h.digest());
        $('fts-hash-output').textContent = digest; compare();
      };
      $('fts-hash-file-run').onclick = async function () {
        var file = $('fts-hash-file').files[0];
        if (!file) return api.toast(t('Choose a file.', 'Wähle eine Datei.'), 'error');
        var button = $('fts-hash-file-run'); button.disabled = true;
        try {
          var h = HASHES[alg()](), step = 4 * 1024 * 1024;
          for (var at = 0; at < file.size || at === 0; at += step) {
            h.update(new Uint8Array(await file.slice(at, Math.min(at + step, file.size)).arrayBuffer()));
            setProgress('fts-hash-progress', file.size ? Math.min(1, (at + step) / file.size) : 1);
            $('fts-hash-output').textContent = t('Reading… ', 'Wird gelesen… ') + size(Math.min(at + step, file.size)) + ' / ' + size(file.size);
            if (!file.size) break;
          }
          digest = hex(h.digest());
          $('fts-hash-output').textContent = file.name + '\n' + digest;
          compare();
        } finally {
          button.disabled = false;
          setTimeout(function () { var b = $('fts-hash-progress'); if (b) b.hidden = true; }, 600);
        }
      };
      $('fts-hash-expect').oninput = compare;
      $('fts-hash-alg').onchange = function () { digest = ''; $('fts-hash-output').textContent = '—'; compare(); };
      $('fts-hash-copy').onclick = function () { if (digest) api.copyText(digest); };
      $('fts-hash-text-run').onclick();
    };

    // ---- Passwords & passphrases (replaces Passphrase & random)
    renderers.passphrase = function () {
      var words = api.PASS_WORDS.length;
      return api.panel(t('Passwords & passphrases', 'Passwörter & Passphrasen'),
        t('Made from the device’s cryptographic random source, here in the browser. The strength is in bits: around 64 is good, 80 or more is strong.',
          'Aus der kryptografischen Zufallsquelle des Geräts, hier im Browser. Die Stärke steht in Bit: um 64 ist gut, ab 80 stark.'),
        `<h4 class="fts-sub">${t('Password', 'Passwort')}</h4>
        <div class="ft3-form-grid three">${api.selectField('fts-pw-len', t('Length', 'Länge'), [12, 16, 20, 24, 32, 40, 64].map(function (n) { return [String(n), String(n)]; }), api.storeGet('security.pwlen', '20'))}
          ${api.selectField('fts-pw-set', t('Characters', 'Zeichen'), [['all', t('Letters, digits, symbols', 'Buchstaben, Ziffern, Symbole')], ['alnum', t('Letters and digits', 'Buchstaben und Ziffern')], ['digits', t('Digits only (PIN)', 'Nur Ziffern (PIN)')]], api.storeGet('security.pwset', 'all'))}
          ${api.selectField('fts-pw-clear', t('Easy to read', 'Gut lesbar'), [['yes', t('Yes, no 0/O, 1/l/I', 'Ja, ohne 0/O, 1/l/I')], ['no', t('No', 'Nein')]], api.storeGet('security.pwclear', 'yes'))}</div>
        <div class="ft3-actions">${api.actionButton('fts-pw-make', t('New password', 'Neues Passwort'), true)}${api.actionButton('fts-pw-copy', t('Copy', 'Kopieren'))}</div>
        <div class="ft3-output fts-secret" id="fts-pw-out">—</div><p class="fts-strength" id="fts-pw-strength"></p>
        <h4 class="fts-sub">${t('Passphrase', 'Passphrase')}</h4>
        <div class="ft3-form-grid three">${api.selectField('fts-pp-words', t('Words', 'Wörter'), [6, 7, 8, 9, 10, 12].map(function (n) { return [String(n), String(n)]; }), api.storeGet('security.ppwords', '8'))}
          ${api.selectField('fts-pp-sep', t('Separator', 'Trennzeichen'), [['-', '-'], [' ', t('space', 'Leerzeichen')], ['.', '.'], ['_', '_']], '-')}
          ${api.selectField('fts-pp-num', t('Add a number', 'Zahl anhängen'), [['yes', t('Yes', 'Ja')], ['no', t('No', 'Nein')]], 'yes')}</div>
        <div class="ft3-actions">${api.actionButton('fts-pp-make', t('New passphrase', 'Neue Passphrase'), true)}${api.actionButton('fts-pp-copy', t('Copy', 'Kopieren'))}</div>
        <div class="ft3-output fts-secret" id="fts-pp-out">—</div><p class="fts-strength" id="fts-pp-strength"></p>
        <p class="fts-note">${t(`Words come from a built-in list of ${words}; each adds about ${Math.log2(words).toFixed(1)} bit, so use 8 or more for encryption.`, `Die Wörter stammen aus einer eingebauten Liste mit ${words} Wörtern; jedes bringt etwa ${Math.log2(words).toFixed(1)} Bit, für Verschlüsselung also 8 oder mehr nehmen.`)}</p>
        <h4 class="fts-sub">${t('Random values', 'Zufallswerte')}</h4>
        <div class="ft3-actions">${api.actionButton('fts-rand-coin', t('Coin', 'Münze'))}${api.actionButton('fts-rand-d6', 'D6')}${api.actionButton('fts-rand-d20', 'D20')}${api.actionButton('fts-rand-uuid', 'UUID')}</div>
        <div class="ft3-output" id="fts-rand-out">—</div>`);
    };
    binders.passphrase = function () {
      var showStrength = function (id, entropy) {
        var s = strengthLabel(entropy, t), el = $(id);
        el.className = 'fts-strength is-' + s.cls;
        el.textContent = s.text + ' · ' + bits(entropy) + ' bit';
      };
      var password = function () {
        var len = Number($('fts-pw-len').value), set = $('fts-pw-set').value, clear = $('fts-pw-clear').value === 'yes';
        api.storeSet('security.pwlen', String(len)); api.storeSet('security.pwset', set); api.storeSet('security.pwclear', clear ? 'yes' : 'no');
        var lower = 'abcdefghijkmnopqrstuvwxyz', upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits = '23456789', symbols = '!#$%&*+-=?@^_~';
        if (!clear) { lower += 'l'; upper += 'IO'; digits = '0123456789'; }
        var pool = set === 'digits' ? '0123456789' : set === 'alnum' ? lower + upper + digits : lower + upper + digits + symbols;
        var out = '';
        for (var i = 0; i < len; i++) out += pool[api.randomInt(pool.length)];
        $('fts-pw-out').textContent = out;
        showStrength('fts-pw-strength', len * Math.log2(pool.length));
      };
      var passphrase = function () {
        var n = Number($('fts-pp-words').value), sep = $('fts-pp-sep').value, list = api.PASS_WORDS, words = [];
        api.storeSet('security.ppwords', String(n));
        for (var i = 0; i < n; i++) words.push(list[api.randomInt(list.length)]);
        var entropy = n * Math.log2(list.length);
        if ($('fts-pp-num').value === 'yes') { words.push(String(api.randomInt(100)).padStart(2, '0')); entropy += Math.log2(100); }
        $('fts-pp-out').textContent = words.join(sep);
        showStrength('fts-pp-strength', entropy);
      };
      $('fts-pw-make').onclick = password; $('fts-pp-make').onclick = passphrase;
      ['fts-pw-len', 'fts-pw-set', 'fts-pw-clear'].forEach(function (id) { $(id).onchange = password; });
      ['fts-pp-words', 'fts-pp-sep', 'fts-pp-num'].forEach(function (id) { $(id).onchange = passphrase; });
      $('fts-pw-copy').onclick = function () { api.copyText($('fts-pw-out').textContent); };
      $('fts-pp-copy').onclick = function () { api.copyText($('fts-pp-out').textContent); };
      $('fts-rand-coin').onclick = function () { $('fts-rand-out').textContent = api.randomInt(2) ? t('Heads', 'Kopf') : t('Tails', 'Zahl'); };
      $('fts-rand-d6').onclick = function () { $('fts-rand-out').textContent = String(api.randomInt(6) + 1); };
      $('fts-rand-d20').onclick = function () { $('fts-rand-out').textContent = String(api.randomInt(20) + 1); };
      $('fts-rand-uuid').onclick = function () { $('fts-rand-out').textContent = api.uuid(); };
      password(); passphrase();
    };

    // ---- Encode & decode
    var CODECS = {
      'b64-enc': function (s) { return toBase64(te.encode(s)); },
      'b64-dec': function (s) { return new TextDecoder('utf-8', {fatal: true}).decode(fromBase64(s)); },
      'b64url-enc': function (s) { return toBase64(te.encode(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
      'url-enc': function (s) { return encodeURIComponent(s); },
      'url-dec': function (s) { return decodeURIComponent(s.replace(/\+/g, ' ')); },
      'hex-enc': function (s) { return hex(te.encode(s)); },
      'hex-dec': function (s) {
        var clean = s.replace(/[\s:]/g, '').replace(/^0x/i, '');
        if (!/^([0-9a-f]{2})*$/i.test(clean)) throw new Error('hex');
        var out = new Uint8Array(clean.length / 2);
        for (var i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
        return new TextDecoder('utf-8', {fatal: true}).decode(out);
      },
      'html-enc': function (s) { return s.replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); },
      'html-dec': function (s) { var area = document.createElement('textarea'); area.innerHTML = s.replace(/</g, '&lt;'); return area.value; },
    };
    renderers.encode = function () {
      var ops = [['b64-enc', t('Base64: encode', 'Base64: kodieren')], ['b64-dec', t('Base64: decode', 'Base64: dekodieren')], ['b64url-enc', t('Base64 URL-safe: encode', 'Base64 URL-sicher: kodieren')],
        ['url-enc', t('URL: encode', 'URL: kodieren')], ['url-dec', t('URL: decode', 'URL: dekodieren')], ['hex-enc', t('Hex: encode', 'Hex: kodieren')], ['hex-dec', t('Hex: decode', 'Hex: dekodieren')],
        ['html-enc', t('HTML entities: encode', 'HTML-Entities: kodieren')], ['html-dec', t('HTML entities: decode', 'HTML-Entities: dekodieren')]];
      return api.panel(t('Encode & decode', 'Kodieren & dekodieren'),
        t('Turns text into Base64, URL, hex or HTML form and back. Text is handled as UTF-8.', 'Wandelt Text in Base64-, URL-, Hex- oder HTML-Form um und zurück. Text wird als UTF-8 behandelt.'),
        `<div class="ft3-form-grid">${api.selectField('fts-enc-op', t('Conversion', 'Umwandlung'), ops, api.storeGet('security.encop', 'b64-enc'))}<div class="fts-bytes" id="fts-enc-bytes"></div></div>
        <label class="ft3-field"><span>${t('Input', 'Eingabe')}</span><textarea class="ft3-textarea fts-text" id="fts-enc-in" spellcheck="false">Bothy</textarea></label>
        <div class="ft3-actions">${api.actionButton('fts-enc-swap', t('Use the result as input', 'Ergebnis als Eingabe nehmen'))}${api.actionButton('fts-enc-copy', t('Copy result', 'Ergebnis kopieren'))}</div>
        <label class="ft3-field"><span>${t('Result', 'Ergebnis')}</span><textarea class="ft3-textarea fts-text fts-result" id="fts-enc-out" readonly spellcheck="false"></textarea></label>`);
    };
    binders.encode = function () {
      var run = function () {
        var op = $('fts-enc-op').value, input = $('fts-enc-in').value;
        api.storeSet('security.encop', op);
        $('fts-enc-bytes').textContent = te.encode(input).length + ' ' + t('bytes (UTF-8)', 'Bytes (UTF-8)');
        try { $('fts-enc-out').value = CODECS[op](input); $('fts-enc-out').classList.remove('is-error'); }
        catch (_) { $('fts-enc-out').value = t('This input can’t be decoded that way.', 'Diese Eingabe lässt sich so nicht dekodieren.'); $('fts-enc-out').classList.add('is-error'); }
      };
      $('fts-enc-op').onchange = run;
      $('fts-enc-in').oninput = run;
      $('fts-enc-swap').onclick = function () { if (!$('fts-enc-out').classList.contains('is-error')) { $('fts-enc-in').value = $('fts-enc-out').value; run(); } };
      $('fts-enc-copy').onclick = function () { api.copyText($('fts-enc-out').value); };
      run();
    };

    return {renderers: renderers, binders: binders};
  }

  // Method cards (field-tools-assurance-v4) and reference tests against published test vectors.
  var META = {
    'encrypt-text': {source: 'AES-256-GCM (NIST SP 800-38D); scrypt (RFC 7914); @noble/ciphers and @noble/hashes',
      formulaEn: 'Key = scrypt(passphrase, random 16-byte salt, N=2^16, r=8, p=1); the text is sealed with AES-256-GCM in the Bothy format and shown as Base64 between BEGIN/END lines.',
      formulaDe: 'Schlüssel = scrypt(Passphrase, zufälliges 16-Byte-Salt, N=2^16, r=8, p=1); der Text wird mit AES-256-GCM im Bothy-Format versiegelt und als Base64 zwischen BEGIN/END-Zeilen gezeigt.',
      units: 'text, Base64', rounding: 'exact',
      limitsEn: 'Only as strong as the passphrase. It doesn’t hide that a message exists, its length or who sent it.',
      limitsDe: 'Nur so stark wie die Passphrase. Verbirgt nicht, dass es eine Nachricht gibt, ihre Länge oder den Absender.'},
    'encrypt-file': {source: 'AES-256-GCM (NIST SP 800-38D); scrypt (RFC 7914); @noble/ciphers and @noble/hashes',
      formulaEn: 'The same format in 1 MiB pieces: each piece has its own nonce (prefix, piece number, end marker), so reordered, cut or changed files fail to open.',
      formulaDe: 'Dasselbe Format in Stücken zu 1 MiB: jedes Stück hat eine eigene Nonce (Präfix, Stücknummer, Endmarke), damit vertauschte, gekürzte oder veränderte Dateien nicht aufgehen.',
      units: 'bytes', rounding: 'exact',
      limitsEn: 'Only as strong as the passphrase. The file name and size of the result are not hidden.',
      limitsDe: 'Nur so stark wie die Passphrase. Dateiname und Größe des Ergebnisses werden nicht verborgen.'},
    checksum: {source: 'SHA-2 (FIPS 180-4); SHA-1 and MD5 for old checksum lists; @noble/hashes',
      formulaEn: 'Hashes text or a local file, read in 4 MiB pieces in the browser; compares with an expected value.',
      formulaDe: 'Hasht Text oder eine lokale Datei, im Browser in Stücken zu 4 MiB gelesen; vergleicht mit einem erwarteten Wert.',
      units: 'hexadecimal digest', rounding: 'exact',
      limitsEn: 'A match proves the bytes are the same, not that the source is trustworthy. MD5 and SHA-1 are broken for security; use them only to compare against old lists.',
      limitsDe: 'Eine Übereinstimmung beweist gleiche Bytes, nicht eine vertrauenswürdige Quelle. MD5 und SHA-1 sind für Sicherheit gebrochen; nur zum Vergleich mit alten Listen.'},
    passphrase: {source: 'crypto.getRandomValues (the browser’s cryptographic random source), rejection sampling',
      formulaEn: 'Picks each character or word uniformly at random; strength = count × log2(choices) bits.',
      formulaDe: 'Wählt jedes Zeichen oder Wort gleichverteilt zufällig; Stärke = Anzahl × log2(Auswahl) Bit.',
      units: 'characters, words, bits', rounding: 'bits rounded to whole numbers',
      limitsEn: 'Protect generated secrets from screen capture, clipboard history and shoulder surfing.',
      limitsDe: 'Erzeugte Geheimnisse vor Bildschirmaufnahmen, Zwischenablage-Verlauf und Mitlesen schützen.'},
    encode: {source: 'RFC 4648 (Base64), RFC 3986 (URL encoding), UTF-8 (RFC 3629), HTML entities',
      formulaEn: 'Converts UTF-8 text to Base64, URL, hex or HTML entity form and back.',
      formulaDe: 'Wandelt UTF-8-Text in Base64-, URL-, Hex- oder HTML-Entity-Form und zurück.',
      units: 'text, bytes', rounding: 'exact',
      limitsEn: 'Encoding is not encryption: anyone can decode it.',
      limitsDe: 'Kodieren ist kein Verschlüsseln: jede Person kann es dekodieren.'},
  };
  function unhex(h) { var o = new Uint8Array(h.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }
  var TESTS = {
    'encrypt-text': function () {
      // NIST GCM test case 16 (AES-256, with associated data) and RFC 7914's first scrypt vector
      var ct = C.gcm(unhex('feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308'), unhex('cafebabefacedbaddecaf888'), unhex('feedfacedeadbeeffeedfacedeadbeefabaddad2'))
        .encrypt(unhex('d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39'));
      var kdf = C.scrypt(new Uint8Array(0), new Uint8Array(0), {N: 16, r: 1, p: 1, dkLen: 64});
      return hex(ct).slice(-32) === '76fc6ece0f4e1768cddf8853bb2d551b' &&
        hex(kdf) === '77d6576238657b203b19ca42c18a0497f16b4844e3074ae8dfdffa3fede21442fcd0069ded0948f8326a753a0fc81f17e8d3e0fb2e0d3628cf35e20c38d18906';
    },
    'encrypt-file': function () {
      var info = freshInfo(), key = C.randomBytes(32), data = te.encode('Bothy');
      var sealed = sealPiece(key, info, 0, true, data);
      try { openPiece(key, info, 0, false, sealed); return false; } catch (_) { /* the end marker is bound in */ }
      return new TextDecoder().decode(openPiece(key, info, 0, true, sealed)) === 'Bothy';
    },
    checksum: function () {
      return hex(C.sha256(te.encode('abc'))) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' &&
        hex(C.md5(te.encode('abc'))) === '900150983cd24fb0d6963f7d28e17f72';
    },
    encode: function () { return toBase64(te.encode('Bothy ✓')) === 'Qm90aHkg4pyT' && fromBase64('Qm90aHkg4pyT').length === 9; },
  };

  window.BothyFieldToolsExtensions = (window.BothyFieldToolsExtensions || []).concat([{setup: setup, meta: C ? META : {}, tests: C ? TESTS : {}}]);
  // For checks and other pages: the same format.
  window.BothyEncryption = Object.freeze({encryptText: encryptText, decryptText: decryptText, encryptFile: encryptFile, decryptFile: decryptFile, MAGIC: MAGIC});
})();
