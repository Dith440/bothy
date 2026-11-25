/* BOTHY_FIELD_TOOLS_DATA_V1: data tools in Data & Security (Tools page).
 *
 * Network (IPv4/IPv6 subnets, MAC addresses), JSON, text diff, regex tester and Unix time. Everything runs here in
 * the browser; nothing is sent or stored except a tool's settings.
 */
(function () {
  'use strict';
  var te = new TextEncoder();

  // ---------------------------------------------------------------------------------------------- IPv4
  function parseIPv4(s) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim());
    if (!m) return null;
    var parts = m.slice(1).map(Number);
    if (parts.some(function (p) { return p > 255; })) return null;
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
  }
  function ipv4(n) { return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'); }
  function maskOf(prefix) { return prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0; }
  function prefixOfMask(mask) {
    var p = 0; while (p < 32 && (mask & (0x80000000 >>> p))) p++;
    return maskOf(p) === mask ? p : -1;
  }
  var V4_KINDS = [
    ['0.0.0.0', 8, 'this', 'This network', 'Dieses Netz'], ['10.0.0.0', 8, 'private', 'Private (RFC 1918)', 'Privat (RFC 1918)'],
    ['100.64.0.0', 10, 'shared', 'Shared address space, carrier NAT (RFC 6598)', 'Gemeinsamer Adressraum, Provider-NAT (RFC 6598)'],
    ['127.0.0.0', 8, 'loopback', 'Loopback (this device)', 'Loopback (dieses Gerät)'],
    ['169.254.0.0', 16, 'link', 'Link-local (no DHCP answer)', 'Link-lokal (keine DHCP-Antwort)'],
    ['172.16.0.0', 12, 'private', 'Private (RFC 1918)', 'Privat (RFC 1918)'], ['192.0.2.0', 24, 'doc', 'Documentation (TEST-NET-1)', 'Dokumentation (TEST-NET-1)'],
    ['192.168.0.0', 16, 'private', 'Private (RFC 1918)', 'Privat (RFC 1918)'], ['198.18.0.0', 15, 'bench', 'Benchmarking (RFC 2544)', 'Benchmarking (RFC 2544)'],
    ['198.51.100.0', 24, 'doc', 'Documentation (TEST-NET-2)', 'Dokumentation (TEST-NET-2)'], ['203.0.113.0', 24, 'doc', 'Documentation (TEST-NET-3)', 'Dokumentation (TEST-NET-3)'],
    ['224.0.0.0', 4, 'multicast', 'Multicast', 'Multicast'], ['255.255.255.255', 32, 'broadcast', 'Limited broadcast', 'Begrenzter Broadcast'],
    ['240.0.0.0', 4, 'reserved', 'Reserved', 'Reserviert']];
  function kindV4(n, de) {
    for (var i = 0; i < V4_KINDS.length; i++) {
      var k = V4_KINDS[i];
      if (((n & maskOf(k[1])) >>> 0) === parseIPv4(k[0])) return de ? k[4] : k[3];
    }
    return de ? 'Öffentlich (Internet)' : 'Public (internet)';
  }
  function subnetV4(input) {
    var s = String(input).trim().replace(/\s+/g, ' '), addr, prefix;
    var m = /^([\d.]+)\s*(?:\/\s*(\d{1,2})|\s+([\d.]+))?$/.exec(s);
    if (!m || (addr = parseIPv4(m[1])) === null) return null;
    if (m[2] !== undefined) { prefix = +m[2]; if (prefix > 32) return null; }
    else if (m[3] !== undefined) { var mk = parseIPv4(m[3]); if (mk === null || (prefix = prefixOfMask(mk)) < 0) return null; }
    else prefix = 32;
    var mask = maskOf(prefix), net = (addr & mask) >>> 0, bc = (net | (~mask >>> 0)) >>> 0, size = Math.pow(2, 32 - prefix);
    return {v: 4, addr: addr, prefix: prefix, mask: mask, network: net, broadcast: bc, size: size,
      first: prefix >= 31 ? net : net + 1, last: prefix >= 31 ? bc : bc - 1, hosts: prefix === 32 ? 1 : prefix === 31 ? 2 : size - 2};
  }

  // ---------------------------------------------------------------------------------------------- IPv6 (BigInt)
  function parseIPv6(s) {
    s = String(s).trim().toLowerCase().replace(/%.*$/, '');
    if (!/^[0-9a-f:.]+$/.test(s) || s.indexOf(':') < 0) return null;
    var tail4 = null;
    var v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (v4) { tail4 = parseIPv4(v4[1]); if (tail4 === null) return null; s = s.slice(0, -v4[1].length) + '0:0'; }
    var halves = s.split('::');
    if (halves.length > 2) return null;
    var head = halves[0] ? halves[0].split(':') : [], rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    var fill = 8 - head.length - rest.length;
    if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
    var groups = head.concat(halves.length === 2 ? new Array(fill).fill('0') : [], rest);
    var n = 0n;
    for (var i = 0; i < 8; i++) {
      if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return null;
      n = (n << 16n) | BigInt(parseInt(groups[i], 16));
    }
    if (tail4 !== null) n = (n & ~0xFFFFFFFFn) | BigInt(tail4);
    return n;
  }
  function ipv6(n) {
    var g = [];
    for (var i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & 0xFFFFn).toString(16));
    var best = -1, bestLen = 1, run = -1, len = 0;  // RFC 5952: the longest run of two or more zero groups becomes ::
    for (var j = 0; j <= 8; j++) {
      if (j < 8 && g[j] === '0') { if (run < 0) { run = j; len = 0; } len++; }
      else if (run >= 0) { if (len > bestLen) { best = run; bestLen = len; } run = -1; }
    }
    if (best < 0) return g.join(':');
    return (g.slice(0, best).join(':') + '::' + g.slice(best + bestLen).join(':'));
  }
  var ALL128 = (1n << 128n) - 1n;
  function mask6(prefix) { return prefix === 0 ? 0n : (ALL128 << BigInt(128 - prefix)) & ALL128; }
  var V6_KINDS = [
    ['::1', 128, 'Loopback (this device)', 'Loopback (dieses Gerät)'], ['::', 128, 'Unspecified', 'Unbestimmt'],
    ['::ffff:0:0', 96, 'IPv4-mapped', 'IPv4-abgebildet'], ['64:ff9b::', 96, 'NAT64 (RFC 6052)', 'NAT64 (RFC 6052)'],
    ['2001:db8::', 32, 'Documentation', 'Dokumentation'], ['fe80::', 10, 'Link-local', 'Link-lokal'],
    ['fc00::', 7, 'Unique local (private)', 'Unique Local (privat)'], ['ff00::', 8, 'Multicast', 'Multicast'],
    ['2000::', 3, 'Global unicast (internet)', 'Global Unicast (Internet)']];
  function kindV6(n, de) {
    for (var i = 0; i < V6_KINDS.length; i++) { var k = V6_KINDS[i]; if ((n & mask6(k[1])) === parseIPv6(k[0])) return de ? k[3] : k[2]; }
    return de ? 'Reserviert' : 'Reserved';
  }
  function subnetV6(input) {
    var m = /^([0-9a-fA-F:.]+)(?:\s*\/\s*(\d{1,3}))?$/.exec(String(input).trim());
    if (!m) return null;
    var addr = parseIPv6(m[1]); if (addr === null) return null;
    var prefix = m[2] === undefined ? 128 : +m[2]; if (prefix > 128) return null;
    var mask = mask6(prefix), net = addr & mask;
    return {v: 6, addr: addr, prefix: prefix, network: net, last: net | (~mask & ALL128)};
  }

  // ---------------------------------------------------------------------------------------------- MAC
  var OUI = {
    B827EB: 'Raspberry Pi Foundation', DCA632: 'Raspberry Pi Trading', E45F01: 'Raspberry Pi Trading', D83ADD: 'Raspberry Pi Trading',
    '2CCF67': 'Raspberry Pi Trading', '28CDC1': 'Raspberry Pi Trading',
    '000C29': 'VMware (virtual machine)', '005056': 'VMware (virtual machine)', '000569': 'VMware (virtual machine)', '001C14': 'VMware (virtual machine)',
    '080027': 'VirtualBox (virtual machine)', '00155D': 'Microsoft Hyper-V (virtual machine)', '00163E': 'Xen (virtual machine)',
    '00000C': 'Cisco', '000393': 'Apple', '00E04C': 'Realtek',
    '240AC4': 'Espressif (ESP32/ESP8266)', '30AEA4': 'Espressif (ESP32/ESP8266)', '246F28': 'Espressif (ESP32/ESP8266)', '3C71BF': 'Espressif (ESP32/ESP8266)'};
  function parseMac(s) {
    var h = String(s).trim().replace(/[:\-.\s]/g, '').toUpperCase();
    return /^[0-9A-F]{12}$/.test(h) ? h : null;
  }
  function macInfo(h, de) {
    var first = parseInt(h.slice(0, 2), 16), bytes = h.match(/../g);
    var special = h === 'FFFFFFFFFFFF' ? (de ? 'Broadcast (an alle)' : 'Broadcast (everyone)')
      : h.slice(0, 6) === '01005E' ? (de ? 'IPv4-Multicast' : 'IPv4 multicast')
      : h.slice(0, 4) === '3333' ? (de ? 'IPv6-Multicast' : 'IPv6 multicast')
      : h.slice(0, 10) === '00005E0001' ? 'VRRP'
      : h.slice(0, 6) === '525400' ? (de ? 'QEMU/KVM (virtuelle Maschine)' : 'QEMU/KVM (virtual machine)')
      : h.slice(0, 4) === '0242' ? (de ? 'Docker-Container' : 'Docker container') : '';
    var local = (first & 2) !== 0, multicast = (first & 1) !== 0;
    var eui = ((first ^ 2).toString(16).padStart(2, '0') + bytes[1] + ':' + bytes[2] + 'ff:fe' + bytes[3] + ':' + bytes[4] + bytes[5]).toLowerCase();
    var link = ipv6(parseIPv6('fe80::' + eui));
    return {canonical: bytes.join(':'), oui: bytes.slice(0, 3).join(':'), local: local, multicast: multicast,
      vendor: special || (!local ? OUI[h.slice(0, 6)] || '' : ''), linkLocal: multicast ? '' : link};
  }

  // ---------------------------------------------------------------------------------------------- diff (lines)
  function diffLines(a, b, norm) {
    var A = a.length ? a.split('\n') : [], B = b.length ? b.split('\n') : [];
    var na = A.map(norm), nb = B.map(norm);
    var start = 0; while (start < na.length && start < nb.length && na[start] === nb[start]) start++;
    var endA = na.length, endB = nb.length;
    while (endA > start && endB > start && na[endA - 1] === nb[endB - 1]) { endA--; endB--; }
    var n = endA - start, m = endB - start;
    if (n * m > 4000000) return null;
    // LCS table over the middle part, then walk it.
    var W = m + 1, L = new Uint32Array((n + 1) * W);
    for (var i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) {
      L[i * W + j] = na[start + i] === nb[start + j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    }
    var ops = [], k;
    for (k = 0; k < start; k++) ops.push({op: ' ', a: k + 1, b: k + 1, text: B[k]});
    var x = 0, y = 0;
    while (x < n || y < m) {
      if (x < n && y < m && na[start + x] === nb[start + y]) { ops.push({op: ' ', a: start + x + 1, b: start + y + 1, text: B[start + y]}); x++; y++; }
      else if (y < m && (x === n || L[x * W + y + 1] >= L[(x + 1) * W + y])) { ops.push({op: '+', b: start + y + 1, text: B[start + y]}); y++; }
      else { ops.push({op: '-', a: start + x + 1, text: A[start + x]}); x++; }
    }
    for (k = 0; k < na.length - endA; k++) ops.push({op: ' ', a: endA + k + 1, b: endB + k + 1, text: B[endB + k]});
    return ops;
  }

  // ---------------------------------------------------------------------------------------------- JSON error position
  // Browsers word JSON errors differently and newer ones give no position, so the position comes from this small
  // scanner (RFC 8259 grammar); the browser's parser still decides validity.
  function jsonErrorAt(s) {
    var i = 0, depth = 0;
    var ws = function () { while (i < s.length && ' \t\n\r'.indexOf(s[i]) >= 0) i++; };
    var fail = function () { throw {at: i}; };
    var str = function () {
      i++;
      while (i < s.length) {
        var c = s[i];
        if (c === '"') { i++; return; }
        if (c === '\\') { i++; if ('"\\/bfnrt'.indexOf(s[i]) >= 0) i++; else if (s[i] === 'u' && /^[0-9a-fA-F]{4}$/.test(s.substr(i + 1, 4))) i += 5; else fail(); }
        else if (c < ' ') fail(); else i++;
      }
      fail();
    };
    var value = function () {
      ws();
      if (++depth > 2000) throw {at: -1};
      var c = s[i];
      if (c === '{') {
        i++; ws();
        if (s[i] === '}') { i++; depth--; return; }
        for (;;) {
          ws(); if (s[i] !== '"') fail(); str(); ws(); if (s[i] !== ':') fail(); i++; value(); ws();
          if (s[i] === ',') { i++; continue; } if (s[i] === '}') { i++; depth--; return; } fail();
        }
      }
      if (c === '[') {
        i++; ws();
        if (s[i] === ']') { i++; depth--; return; }
        for (;;) { value(); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === ']') { i++; depth--; return; } fail(); }
      }
      if (c === '"') { str(); depth--; return; }
      var m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(i, i + 500));
      if (m && m[0] && m[0] !== '-') { i += m[0].length; depth--; return; }
      var words = ['true', 'false', 'null'];
      for (var k = 0; k < words.length; k++) if (s.startsWith(words[k], i)) { i += words[k].length; depth--; return; }
      fail();
    };
    try { value(); ws(); if (i < s.length) fail(); return -1; }
    catch (e) { if (e && typeof e.at === 'number') return e.at; return -1; }
  }

  // ---------------------------------------------------------------------------------------------- time
  function isoWeek(d) {
    var t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    var day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    var year = t.getUTCFullYear(), first = new Date(Date.UTC(year, 0, 1));
    return {year: year, week: Math.ceil(((t - first) / 86400000 + 1) / 7)};
  }
  function parseTime(input) {
    var s = String(input).trim();
    if (!s) return {ms: Date.now(), how: 'now'};
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      var v = Number(s), digits = s.replace(/^-/, '').split('.')[0].length;
      if (digits >= 16) return {ms: v / 1000, how: 'us'};
      if (digits >= 12) return {ms: v, how: 'ms'};
      return {ms: v * 1000, how: 's'};
    }
    var local = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$/.test(s);
    var ms = Date.parse(local && s.length === 10 ? s + 'T00:00' : s.replace(' ', 'T'));
    if (isNaN(ms)) return null;
    return {ms: ms, how: local ? 'local' : 'zoned'};
  }

  // ---------------------------------------------------------------------------------------------- the tools
  function setup(api) {
    var t = api.txt, $ = api.$, esc = api.esc;
    var de = function () { return api.language() === 'de'; };
    var renderers = {}, binders = {};
    var resultBox = function (label, id) { return `<div class="ft3-result"><span>${label}</span><strong id="${id}">—</strong></div>`; };
    var note = function (html) { return `<p class="fts-note">${html}</p>`; };
    var setOut = function (id, text, error) { var el = $(id); el.textContent = text; el.classList.toggle('is-error', !!error); };
    var fill = function (map) { Object.keys(map).forEach(function (id) { var el = $(id); if (el) el.textContent = map[id] === undefined || map[id] === '' ? '—' : map[id]; }); };

    // ---- Network
    renderers.network = function () {
      return api.panel(t('Network', 'Netzwerk'),
        t('Subnet of an IPv4 or IPv6 address (CIDR), and what a MAC address says about a device.', 'Subnetz einer IPv4- oder IPv6-Adresse (CIDR), und was eine MAC-Adresse über ein Gerät sagt.'),
        `<div class="ft3-form-grid"><label class="ft3-field"><span>${t('Address with prefix or mask', 'Adresse mit Präfix oder Maske')}</span><input class="ft3-input" id="fts-net-in" type="text" spellcheck="false" autocomplete="off" value="${esc(api.storeGet('security.netin', '192.168.10.20/24'))}"></label>
          ${api.selectField('fts-net-split', t('Split into', 'Aufteilen in'), [['', t('No split', 'Nicht aufteilen')]], '')}</div>
        <div class="ft3-result-grid fts-wide" id="fts-net-v4">${resultBox(t('Network', 'Netz'), 'fts-net-network')}${resultBox(t('Mask', 'Maske'), 'fts-net-mask')}${resultBox(t('Broadcast', 'Broadcast'), 'fts-net-bc')}
          ${resultBox(t('Usable hosts', 'Nutzbare Hosts'), 'fts-net-hosts')}${resultBox(t('First – last host', 'Erster – letzter Host'), 'fts-net-range')}${resultBox(t('Kind', 'Art'), 'fts-net-kind')}</div>
        <div class="ft3-result-grid fts-wide" id="fts-net-v6" hidden>${resultBox(t('Network', 'Netz'), 'fts-net6-network')}${resultBox(t('Addresses', 'Adressen'), 'fts-net6-count')}
          ${resultBox(t('Last address', 'Letzte Adresse'), 'fts-net6-last')}${resultBox(t('Kind', 'Art'), 'fts-net6-kind')}</div>
        <div class="ft3-output fts-mono" id="fts-net-msg" aria-live="polite"></div>`) +
        `<section class="ft3-panel"><header class="ft3-panel-head"><div><h3>${t('MAC address', 'MAC-Adresse')}</h3><p>${t('Any notation: 00:1A:2B…, 00-1A-2B…, 001a.2b…', 'Jede Schreibweise: 00:1A:2B…, 00-1A-2B…, 001a.2b…')}</p></div></header>
          <label class="ft3-field"><span>${t('MAC address', 'MAC-Adresse')}</span><input class="ft3-input" id="fts-mac-in" type="text" spellcheck="false" autocomplete="off" value="B8:27:EB:12:34:56"></label>
          <div class="ft3-result-grid fts-wide">${resultBox(t('Manufacturer', 'Hersteller'), 'fts-mac-vendor')}${resultBox(t('Kind', 'Art'), 'fts-mac-kind')}${resultBox(t('IPv6 link-local (EUI-64)', 'IPv6 link-lokal (EUI-64)'), 'fts-mac-ll')}</div>
          ${note(t('The manufacturer comes from a short built-in list of common prefixes. Phones and laptops often use a random (locally administered) address, which names no manufacturer.',
                   'Der Hersteller stammt aus einer kurzen eingebauten Liste häufiger Präfixe. Handys und Laptops nutzen oft eine zufällige (lokal verwaltete) Adresse, die keinen Hersteller nennt.'))}</section>`;
    };
    binders.network = function () {
      var run = function () {
        var raw = $('fts-net-in').value, d = de();
        api.storeSet('security.netin', raw);
        var v6 = raw.indexOf(':') >= 0, r = v6 ? subnetV6(raw) : subnetV4(raw);
        $('fts-net-v4').hidden = v6; $('fts-net-v6').hidden = !v6;
        var split = $('fts-net-split'), wanted = split.value;
        if (!r) {
          fill({'fts-net-network': '', 'fts-net-mask': '', 'fts-net-bc': '', 'fts-net-hosts': '', 'fts-net-range': '', 'fts-net-kind': '', 'fts-net6-network': '', 'fts-net6-count': '', 'fts-net6-last': '', 'fts-net6-kind': ''});
          return setOut('fts-net-msg', t('Enter an address such as 192.168.1.20/24, 10.0.0.1 255.255.0.0 or fd00::1/64.', 'Eine Adresse eingeben, etwa 192.168.1.20/24, 10.0.0.1 255.255.0.0 oder fd00::1/64.'), true);
        }
        var maxBits = v6 ? 128 : 32, options = [['', t('No split', 'Nicht aufteilen')]];
        for (var p = r.prefix + 1; p <= Math.min(maxBits, r.prefix + 8); p++) options.push([String(p), '/' + p + ' · ' + Math.pow(2, p - r.prefix) + ' ' + t('subnets', 'Teilnetze')]);
        split.innerHTML = options.map(function (o) { return `<option value="${o[0]}">${esc(o[1])}</option>`; }).join('');
        split.value = options.some(function (o) { return o[0] === wanted; }) ? wanted : '';
        var lines = [];
        if (!v6) {
          fill({'fts-net-network': ipv4(r.network) + '/' + r.prefix, 'fts-net-mask': ipv4(r.mask) + ' · ' + t('wildcard ', 'Wildcard ') + ipv4(~r.mask >>> 0),
            'fts-net-bc': r.prefix >= 31 ? t('none', 'keiner') : ipv4(r.broadcast), 'fts-net-hosts': r.hosts.toLocaleString(d ? 'de-CH' : 'en-GB'),
            'fts-net-range': ipv4(r.first) + ' – ' + ipv4(r.last), 'fts-net-kind': kindV4(r.addr, d)});
          lines.push(t('Mask in binary: ', 'Maske binär: ') + ipv4(r.mask).split('.').map(function (o) { return (+o).toString(2).padStart(8, '0'); }).join('.'));
          if (r.addr !== r.network && r.prefix < 31) lines.push(t(`${ipv4(r.addr)} is host number ${r.addr - r.network} in this network.`, `${ipv4(r.addr)} ist Host Nummer ${r.addr - r.network} in diesem Netz.`));
          if (split.value) {
            var sp = +split.value, step = Math.pow(2, 32 - sp), count = Math.pow(2, sp - r.prefix);
            lines.push('');
            for (var i = 0; i < Math.min(count, 256); i++) { var n = r.network + i * step; lines.push(ipv4(n) + '/' + sp + '   ' + ipv4(n) + ' – ' + ipv4(n + step - 1)); }
            if (count > 256) lines.push(t(`… and ${count - 256} more`, `… und ${count - 256} weitere`));
          }
        } else {
          var bits = 128 - r.prefix;
          fill({'fts-net6-network': ipv6(r.network) + '/' + r.prefix, 'fts-net6-count': bits <= 20 ? String(Math.pow(2, bits)) : '2^' + bits,
            'fts-net6-last': ipv6(r.last), 'fts-net6-kind': kindV6(r.addr, d)});
          lines.push(t('Full form: ', 'Ausgeschrieben: ') + Array.from({length: 8}, function (_, k) { return Number((r.addr >> BigInt((7 - k) * 16)) & 0xFFFFn).toString(16).padStart(4, '0'); }).join(':'));
          if (split.value) {
            var sp6 = +split.value, count6 = Math.pow(2, sp6 - r.prefix), step6 = 1n << BigInt(128 - sp6);
            lines.push('');
            for (var j = 0; j < Math.min(count6, 256); j++) lines.push(ipv6(r.network + BigInt(j) * step6) + '/' + sp6);
          }
        }
        setOut('fts-net-msg', lines.join('\n'));
      };
      var mac = function () {
        var h = parseMac($('fts-mac-in').value), d = de();
        if (!h) return fill({'fts-mac-vendor': '', 'fts-mac-kind': t('Not a MAC address', 'Keine MAC-Adresse'), 'fts-mac-ll': ''});
        var info = macInfo(h, d);
        var kind = (info.multicast ? t('Group (multicast)', 'Gruppe (Multicast)') : t('Single device', 'Einzelnes Gerät')) + ' · ' +
          (info.local ? t('locally administered (often random)', 'lokal verwaltet (oft zufällig)') : t('assigned by the manufacturer', 'vom Hersteller vergeben'));
        fill({'fts-mac-vendor': info.vendor || (info.local ? t('none (local address)', 'keiner (lokale Adresse)') : t('not in the built-in list', 'nicht in der eingebauten Liste')) + ' · ' + info.oui,
          'fts-mac-kind': kind, 'fts-mac-ll': info.linkLocal});
      };
      $('fts-net-in').oninput = run; $('fts-net-split').onchange = run; $('fts-mac-in').oninput = mac;
      run(); mac();
    };

    // ---- JSON
    renderers.json = function () {
      return api.panel(t('JSON', 'JSON'),
        t('Checks JSON and shows where an error is; formats it readably or compactly.', 'Prüft JSON und zeigt, wo ein Fehler steckt; formatiert es lesbar oder kompakt.'),
        `<label class="ft3-field"><span>JSON</span><textarea class="ft3-textarea fts-text fts-code" id="fts-json-in" spellcheck="false">{"name":"Bothy","tools":59,"offline":true}</textarea></label>
        <div class="ft3-form-grid">${api.selectField('fts-json-indent', t('Indent', 'Einzug'), [['2', t('2 spaces', '2 Leerzeichen')], ['4', t('4 spaces', '4 Leerzeichen')], ['tab', t('Tab', 'Tabulator')]], api.storeGet('security.jsonindent', '2'))}
          ${api.selectField('fts-json-sort', t('Keys', 'Schlüssel'), [['keep', t('Keep order', 'Reihenfolge behalten')], ['sort', t('Sort A–Z', 'A–Z sortieren')]], 'keep')}</div>
        <div class="ft3-actions">${api.actionButton('fts-json-format', t('Format', 'Formatieren'), true)}${api.actionButton('fts-json-min', t('Compact', 'Kompakt'))}${api.actionButton('fts-json-copy', t('Copy result', 'Ergebnis kopieren'))}${api.actionButton('fts-json-use', t('Use the result as input', 'Ergebnis als Eingabe'))}</div>
        <p class="fts-match" id="fts-json-status" aria-live="polite" hidden></p>
        <label class="ft3-field"><span>${t('Result', 'Ergebnis')}</span><textarea class="ft3-textarea fts-text fts-code fts-result" id="fts-json-out" readonly spellcheck="false"></textarea></label>`);
    };
    binders.json = function () {
      var sortKeys = function (v) {
        if (Array.isArray(v)) return v.map(sortKeys);
        if (v && typeof v === 'object') return Object.keys(v).sort().reduce(function (o, k) { o[k] = sortKeys(v[k]); return o; }, {});
        return v;
      };
      var describe = function (v) {
        if (Array.isArray(v)) return t(`array with ${v.length} items`, `Liste mit ${v.length} Einträgen`);
        if (v && typeof v === 'object') return t(`object with ${Object.keys(v).length} keys`, `Objekt mit ${Object.keys(v).length} Schlüsseln`);
        return typeof v;
      };
      var where = function (text, error) {
        var msg = String(error.message).replace(/^JSON\.parse: /, '').replace(/,\s*(\.\.\.)?"[\s\S]*" is not valid JSON$/, '').replace(/ at line \d+ column \d+ of the JSON data$/, '').slice(0, 160), pos = jsonErrorAt(text);
        if (pos < 0) return {msg: msg};
        var before = text.slice(0, pos).split('\n');
        return {line: before.length, col: before[before.length - 1].length + 1, msg: pos >= text.length ? t('the text ends too early', 'der Text endet zu früh') : msg};
      };
      var run = function (compact) {
        var text = $('fts-json-in').value, status = $('fts-json-status'), indent = $('fts-json-indent').value;
        api.storeSet('security.jsonindent', indent);
        status.hidden = false;
        try {
          var value = JSON.parse(text);
          if ($('fts-json-sort').value === 'sort') value = sortKeys(value);
          $('fts-json-out').value = compact ? JSON.stringify(value) : JSON.stringify(value, null, indent === 'tab' ? '\t' : +indent);
          status.className = 'fts-match is-ok';
          status.textContent = t('Valid JSON · ', 'Gültiges JSON · ') + describe(value) + ' · ' + te.encode($('fts-json-out').value).length + ' bytes';
        } catch (error) {
          var w = where(text, error);
          status.className = 'fts-match is-bad';
          status.textContent = (w.line ? t(`Error in line ${w.line}, column ${w.col}: `, `Fehler in Zeile ${w.line}, Spalte ${w.col}: `) : t('Error: ', 'Fehler: ')) + w.msg;
          $('fts-json-out').value = '';
          if (w.line) {
            var lines = text.split('\n'), start = 0;
            for (var i = 0; i < w.line - 1; i++) start += lines[i].length + 1;
            var input = $('fts-json-in'); input.focus(); input.setSelectionRange(start + w.col - 1, start + w.col);
          }
        }
      };
      $('fts-json-format').onclick = function () { run(false); };
      $('fts-json-min').onclick = function () { run(true); };
      $('fts-json-copy').onclick = function () { if ($('fts-json-out').value) api.copyText($('fts-json-out').value); };
      $('fts-json-use').onclick = function () { if ($('fts-json-out').value) { $('fts-json-in').value = $('fts-json-out').value; } };
      run(false);
    };

    // ---- Diff
    renderers.diff = function () {
      return api.panel(t('Compare texts', 'Texte vergleichen'),
        t('Shows which lines were removed and added between two versions of a text, a config file or a list.', 'Zeigt, welche Zeilen zwischen zwei Fassungen eines Texts, einer Konfigurationsdatei oder einer Liste entfernt und hinzugefügt wurden.'),
        `<div class="ft3-form-grid"><label class="ft3-field"><span>${t('Before', 'Vorher')}</span><textarea class="ft3-textarea fts-text fts-code" id="fts-diff-a" spellcheck="false">ssid=bothy\nchannel=6\ncountry=CH\nhidden=0</textarea></label>
          <label class="ft3-field"><span>${t('After', 'Nachher')}</span><textarea class="ft3-textarea fts-text fts-code" id="fts-diff-b" spellcheck="false">ssid=bothy\nchannel=11\ncountry=CH\nhidden=0\nwpa=2</textarea></label></div>
        <div class="ft3-form-grid">${api.selectField('fts-diff-space', t('Spaces', 'Leerzeichen'), [['exact', t('Count them', 'Beachten')], ['ignore', t('Ignore differences in spaces', 'Unterschiede ignorieren')]], 'exact')}
          ${api.selectField('fts-diff-case', t('Upper/lower case', 'Groß/klein'), [['exact', t('Count it', 'Beachten')], ['ignore', t('Ignore', 'Ignorieren')]], 'exact')}</div>
        <p class="fts-match" id="fts-diff-sum" aria-live="polite"></p>
        <div class="fts-diff" id="fts-diff-out" role="table"></div>`);
    };
    binders.diff = function () {
      var run = function () {
        var space = $('fts-diff-space').value === 'ignore', kase = $('fts-diff-case').value === 'ignore';
        var norm = function (line) { var s = line; if (space) s = s.replace(/\s+/g, ' ').trim(); if (kase) s = s.toLowerCase(); return s; };
        var ops = diffLines($('fts-diff-a').value, $('fts-diff-b').value, norm), sum = $('fts-diff-sum');
        if (!ops) { sum.className = 'fts-match is-bad'; sum.textContent = t('Too long to compare here (about 2000 changed lines each at most).', 'Zu lang für einen Vergleich hier (höchstens etwa 2000 geänderte Zeilen je Seite).'); $('fts-diff-out').innerHTML = ''; return; }
        var added = ops.filter(function (o) { return o.op === '+'; }).length, removed = ops.filter(function (o) { return o.op === '-'; }).length;
        sum.className = 'fts-match ' + (added || removed ? 'is-bad' : 'is-ok');
        sum.textContent = added || removed ? t(`${removed} line(s) removed, ${added} added`, `${removed} Zeile(n) entfernt, ${added} hinzugefügt`) : t('The texts are the same.', 'Die Texte sind gleich.');
        // Unchanged stretches longer than 7 lines are folded to 3 lines of context on each side.
        var html = [], i = 0;
        while (i < ops.length) {
          if (ops[i].op === ' ') {
            var j = i; while (j < ops.length && ops[j].op === ' ') j++;
            var len = j - i, head = i === 0 ? 0 : 3, tail = j === ops.length ? 0 : 3;
            if (len > head + tail + 1) {
              for (var a = i; a < i + head; a++) html.push(row(ops[a]));
              html.push(`<div class="fts-diff-fold">${t(`${len - head - tail} unchanged lines`, `${len - head - tail} unveränderte Zeilen`)}</div>`);
              for (var b = j - tail; b < j; b++) html.push(row(ops[b]));
            } else for (var c = i; c < j; c++) html.push(row(ops[c]));
            i = j;
          } else { html.push(row(ops[i])); i++; }
        }
        $('fts-diff-out').innerHTML = html.join('');
      };
      var row = function (o) {
        var cls = o.op === '+' ? 'is-add' : o.op === '-' ? 'is-del' : '';
        return `<div class="fts-diff-row ${cls}" role="row"><span>${o.a || ''}</span><span>${o.b || ''}</span><b>${o.op === ' ' ? '' : o.op === '+' ? '+' : '−'}</b><code>${esc(o.text) || ' '}</code></div>`;
      };
      var timer = 0, later = function () { clearTimeout(timer); timer = setTimeout(run, 200); };
      $('fts-diff-a').oninput = later; $('fts-diff-b').oninput = later;
      $('fts-diff-space').onchange = run; $('fts-diff-case').onchange = run;
      run();
    };

    // ---- Regex
    renderers.regex = function () {
      var flags = [['g', t('all matches', 'alle Treffer')], ['i', t('ignore case', 'Groß/klein egal')], ['m', t('^ $ per line', '^ $ je Zeile')], ['s', t('. matches newlines', '. auch Zeilenumbruch')], ['u', 'Unicode']];
      return api.panel(t('Regex tester', 'Regex-Tester'),
        t('Tries a regular expression (JavaScript syntax) on a text: matches, groups and replacement.', 'Probiert einen regulären Ausdruck (JavaScript-Syntax) an einem Text aus: Treffer, Gruppen und Ersetzung.'),
        `<label class="ft3-field"><span>${t('Pattern', 'Muster')}</span><input class="ft3-input fts-code" id="fts-re-pattern" type="text" spellcheck="false" autocomplete="off" value="(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})"></label>
        <div class="fts-flags">${flags.map(function (f) { return `<label class="fts-check"><input type="checkbox" data-fts-flag="${f[0]}"${f[0] === 'g' ? ' checked' : ''}> <code>${f[0]}</code> ${f[1]}</label>`; }).join('')}</div>
        <label class="ft3-field"><span>${t('Text', 'Text')}</span><textarea class="ft3-textarea fts-text fts-code" id="fts-re-text" spellcheck="false">Bothy 192.168.10.20, gateway 192.168.10.1, DNS 9.9.9.9</textarea></label>
        <label class="ft3-field"><span>${t('Replace with (optional; $1 = group 1)', 'Ersetzen durch (optional; $1 = Gruppe 1)')}</span><input class="ft3-input fts-code" id="fts-re-replace" type="text" spellcheck="false" autocomplete="off"></label>
        <p class="fts-match" id="fts-re-sum" aria-live="polite"></p>
        <div class="ft3-output fts-re-marked fts-code" id="fts-re-marked"></div>
        <div class="fts-re-list" id="fts-re-list"></div>
        <label class="ft3-field" id="fts-re-replaced-field" hidden><span>${t('After replacing', 'Nach dem Ersetzen')}</span><textarea class="ft3-textarea fts-text fts-code fts-result" id="fts-re-replaced" readonly spellcheck="false"></textarea></label>`);
    };
    binders.regex = function () {
      var worker = null, pending = 0, seq = 0;
      var stopWorker = function () { if (worker) { worker.terminate(); worker = null; } clearTimeout(pending); };
      if (api.onLeave) api.onLeave(stopWorker);
      var show = function (req, res) {
        var sum = $('fts-re-sum');
        if (res.error) { sum.className = 'fts-match is-bad'; sum.textContent = res.error; $('fts-re-marked').innerHTML = ''; $('fts-re-list').innerHTML = ''; $('fts-re-replaced-field').hidden = true; return; }
        var n = res.matches.length;
        sum.className = 'fts-match ' + (n ? 'is-ok' : 'is-bad');
        sum.textContent = n ? t(`${n}${res.truncated ? '+' : ''} match(es)`, `${n}${res.truncated ? '+' : ''} Treffer`) : t('No match', 'Kein Treffer');
        var html = '', at = 0;
        res.matches.forEach(function (m) { html += esc(req.text.slice(at, m.index)) + '<mark>' + (esc(m.text) || '<i class="fts-empty-match"></i>') + '</mark>'; at = m.end; });
        $('fts-re-marked').innerHTML = html + esc(req.text.slice(at));
        $('fts-re-list').innerHTML = res.matches.slice(0, 50).map(function (m, i) {
          var groups = m.groups.map(function (g, k) { return `<span><b>$${k + 1}</b> ${g === null ? '<i>—</i>' : esc(g)}</span>`; }).join('');
          var named = m.named ? Object.keys(m.named).map(function (k) { return `<span><b>${esc(k)}</b> ${m.named[k] === undefined ? '<i>—</i>' : esc(m.named[k])}</span>`; }).join('') : '';
          return `<div class="fts-re-item"><strong>${i + 1}</strong><code>${esc(m.text)}</code><small>${t('at', 'bei')} ${m.index}</small>${groups}${named}</div>`;
        }).join('');
        $('fts-re-replaced-field').hidden = res.replaced === null;
        if (res.replaced !== null) $('fts-re-replaced').value = res.replaced;
      };
      var run = function () {
        var flags = Array.from(document.querySelectorAll('[data-fts-flag]')).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.ftsFlag; }).join('');
        var req = {pattern: $('fts-re-pattern').value, flags: flags, text: $('fts-re-text').value, replace: $('fts-re-replace').value === '' ? null : $('fts-re-replace').value};
        if (!req.pattern) { $('fts-re-sum').textContent = ''; $('fts-re-marked').innerHTML = esc(req.text); $('fts-re-list').innerHTML = ''; return; }
        var id = ++seq;
        stopWorker();
        try { worker = new Worker('/tools/assets/field-tools-regex-worker-v1.js'); }
        catch (_) { worker = null; }
        if (!worker) {  // no workers: run here (a runaway pattern can then stall the page)
          var r = {matches: [], truncated: false, replaced: null, error: null};
          try {
            var re = new RegExp(req.pattern, flags.indexOf('g') >= 0 ? flags : flags + 'g'), m;
            while ((m = re.exec(req.text)) !== null) { r.matches.push({index: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1).map(function (g) { return g === undefined ? null : g; }), named: m.groups || null}); if (m[0] === '') re.lastIndex++; if (flags.indexOf('g') < 0 || r.matches.length >= 1000) break; }
            if (req.replace !== null) r.replaced = req.text.replace(new RegExp(req.pattern, flags), req.replace);
          } catch (e) { r.error = String(e.message); }
          return show(req, r);
        }
        worker.onmessage = function (e) { if (id === seq) { clearTimeout(pending); show(req, e.data); } };
        worker.postMessage(req);
        pending = setTimeout(function () {
          if (id !== seq) return;
          stopWorker();
          show(req, {error: t('The pattern takes too long on this text (it may backtrack without end). Make it more specific.', 'Das Muster braucht für diesen Text zu lange (es läuft vielleicht endlos zurück). Genauer fassen.')});
        }, 1500);
      };
      var timer = 0, later = function () { clearTimeout(timer); timer = setTimeout(run, 150); };
      $('fts-re-pattern').oninput = later; $('fts-re-text').oninput = later; $('fts-re-replace').oninput = later;
      document.querySelectorAll('[data-fts-flag]').forEach(function (c) { c.onchange = run; });
      run();
    };

    // ---- Unix time
    renderers.unixtime = function () {
      return api.panel(t('Unix time', 'Unix-Zeit'),
        t('Converts Unix timestamps (seconds or milliseconds since 1970-01-01 UTC) to dates and back, as found in logs and files.', 'Wandelt Unix-Zeitstempel (Sekunden oder Millisekunden seit 1970-01-01 UTC) in Daten und zurück, wie in Logs und Dateien.'),
        `<div class="ft3-form-grid"><label class="ft3-field"><span>${t('Timestamp or date', 'Zeitstempel oder Datum')}</span><input class="ft3-input fts-code" id="fts-ut-in" type="text" spellcheck="false" autocomplete="off" placeholder="1764072000 · 2026-11-25 14:00 · 2026-11-25T13:00Z"></label>
          <div class="fts-camera-cell">${api.actionButton('fts-ut-now', t('Now', 'Jetzt'), true)}</div></div>
        <p class="fts-match" id="fts-ut-how" aria-live="polite"></p>
        <div class="ft3-result-grid fts-wide">${resultBox(t('Unix seconds', 'Unix-Sekunden'), 'fts-ut-s')}${resultBox(t('Milliseconds', 'Millisekunden'), 'fts-ut-ms')}${resultBox('UTC (ISO 8601)', 'fts-ut-utc')}
          ${resultBox(t('Local time', 'Ortszeit'), 'fts-ut-local')}${resultBox(t('Relative', 'Relativ'), 'fts-ut-rel')}${resultBox(t('ISO week · day of year', 'ISO-Woche · Tag im Jahr'), 'fts-ut-week')}</div>`);
    };
    binders.unixtime = function () {
      var relative = function (ms) {
        var diff = (ms - Date.now()) / 1000, abs = Math.abs(diff), units = [[31557600, 'year', 'Jahr', 'Jahre'], [86400, 'day', 'Tag', 'Tage'], [3600, 'hour', 'Stunde', 'Stunden'], [60, 'minute', 'Minute', 'Minuten'], [1, 'second', 'Sekunde', 'Sekunden']];
        if (abs < 1) return t('now', 'jetzt');
        for (var i = 0; i < units.length; i++) if (abs >= units[i][0] || i === units.length - 1) {
          var v = Math.floor(abs / units[i][0]);
          var en = v + ' ' + units[i][1] + (v === 1 ? '' : 's'), dn = v + ' ' + (v === 1 ? units[i][2] : units[i][3]);
          return diff < 0 ? t(en + ' ago', 'vor ' + dn.replace(/Tage$/, 'Tagen').replace(/Jahre$/, 'Jahren')) : t('in ' + en, 'in ' + dn.replace(/Tage$/, 'Tagen').replace(/Jahre$/, 'Jahren'));
        }
      };
      var pad = function (n, w) { return String(n).padStart(w || 2, '0'); };
      var run = function () {
        var r = parseTime($('fts-ut-in').value), how = $('fts-ut-how');
        if (!r || !isFinite(r.ms) || Math.abs(r.ms) > 8.64e15) {
          how.className = 'fts-match is-bad'; how.textContent = t('Not a timestamp or date this tool understands.', 'Kein Zeitstempel oder Datum, das dieses Werkzeug versteht.');
          return fill({'fts-ut-s': '', 'fts-ut-ms': '', 'fts-ut-utc': '', 'fts-ut-local': '', 'fts-ut-rel': '', 'fts-ut-week': ''});
        }
        var d = new Date(r.ms), off = -d.getTimezoneOffset(), offText = (off >= 0 ? '+' : '−') + pad(Math.floor(Math.abs(off) / 60)) + ':' + pad(Math.abs(off) % 60);
        var texts = {now: t('Now, on this device’s clock.', 'Jetzt, nach der Uhr dieses Geräts.'), s: t('Read as seconds.', 'Als Sekunden gelesen.'), ms: t('Read as milliseconds.', 'Als Millisekunden gelesen.'),
          us: t('Read as microseconds.', 'Als Mikrosekunden gelesen.'), local: t('Read as this device’s local time (UTC' + offText + ').', 'Als Ortszeit dieses Geräts gelesen (UTC' + offText + ').'), zoned: t('Read as a date with its time zone.', 'Als Datum mit Zeitzone gelesen.')};
        how.className = 'fts-match is-ok'; how.textContent = texts[r.how];
        var w = isoWeek(d), start = Date.UTC(d.getUTCFullYear(), 0, 1), doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / 86400000) + 1;
        var local = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ' (UTC' + offText + ')';
        fill({'fts-ut-s': String(Math.floor(r.ms / 1000)), 'fts-ut-ms': String(Math.round(r.ms)), 'fts-ut-utc': d.toISOString().replace('.000Z', 'Z'),
          'fts-ut-local': local, 'fts-ut-rel': relative(r.ms), 'fts-ut-week': w.year + '-W' + pad(w.week) + ' · ' + doy});
      };
      $('fts-ut-in').oninput = run;
      $('fts-ut-now').onclick = function () { $('fts-ut-in').value = String(Math.floor(Date.now() / 1000)); run(); };
      $('fts-ut-in').value = String(Math.floor(Date.now() / 1000));
      run();
    };

    return {renderers: renderers, binders: binders};
  }

  var META = {
    network: {source: 'RFC 4632 (CIDR), RFC 1918, RFC 6598, RFC 3927, RFC 5737, RFC 3021, RFC 4291, RFC 4193, RFC 5952, IEEE 802 (MAC addresses)',
      formulaEn: 'Network = address AND mask; broadcast = network OR NOT mask; usable hosts = 2^(32 − prefix) − 2 (all of /31 and /32). IPv6 in 128-bit arithmetic; the EUI-64 address flips bit 1 of the MAC and inserts FF:FE.',
      formulaDe: 'Netz = Adresse UND Maske; Broadcast = Netz ODER NICHT Maske; nutzbare Hosts = 2^(32 − Präfix) − 2 (bei /31 und /32 alle). IPv6 mit 128-Bit-Arithmetik; die EUI-64-Adresse kippt Bit 1 der MAC und fügt FF:FE ein.',
      units: 'addresses, bits', rounding: 'exact',
      limitsEn: 'The manufacturer list is short; an unknown prefix says nothing about the device.',
      limitsDe: 'Die Herstellerliste ist kurz; ein unbekanntes Präfix sagt nichts über das Gerät.'},
    json: {source: 'RFC 8259 (JSON), the browser’s JSON parser',
      formulaEn: 'Parses the text, then writes it again with the chosen indent, optionally with keys sorted.',
      formulaDe: 'Liest den Text und schreibt ihn mit dem gewählten Einzug neu, wahlweise mit sortierten Schlüsseln.',
      units: 'text', rounding: 'numbers as JavaScript doubles',
      limitsEn: 'Very large integers (beyond 2^53) lose precision when formatted; duplicate keys keep the last value.',
      limitsDe: 'Sehr große Ganzzahlen (über 2^53) verlieren beim Formatieren Genauigkeit; doppelte Schlüssel behalten den letzten Wert.'},
    diff: {source: 'Longest common subsequence of lines',
      formulaEn: 'Lines that both texts share in order stay; the rest are shown as removed (−) or added (+).',
      formulaDe: 'Zeilen, die beide Texte in derselben Reihenfolge haben, bleiben; der Rest erscheint als entfernt (−) oder hinzugefügt (+).',
      units: 'lines', rounding: 'exact',
      limitsEn: 'Compares whole lines; up to about 2000 changed lines on each side.',
      limitsDe: 'Vergleicht ganze Zeilen; bis etwa 2000 geänderte Zeilen je Seite.'},
    regex: {source: 'ECMAScript regular expressions (the browser’s engine), run in a separate worker',
      formulaEn: 'Finds matches with the pattern and flags; replacement uses $1, $2 … and $<name>.',
      formulaDe: 'Findet Treffer mit Muster und Flags; die Ersetzung nutzt $1, $2 … und $<name>.',
      units: 'characters', rounding: 'exact',
      limitsEn: 'JavaScript syntax; other tools (grep, Python, PCRE) differ in details. Shows the first 1000 matches.',
      limitsDe: 'JavaScript-Syntax; andere Werkzeuge (grep, Python, PCRE) weichen in Details ab. Zeigt die ersten 1000 Treffer.'},
    unixtime: {source: 'POSIX time (seconds since 1970-01-01 00:00:00 UTC, without leap seconds); ISO 8601',
      formulaEn: 'Numbers of up to 11 digits are seconds, 12–15 milliseconds, 16 or more microseconds. Dates without a zone are local time.',
      formulaDe: 'Zahlen bis 11 Stellen sind Sekunden, 12–15 Millisekunden, ab 16 Mikrosekunden. Daten ohne Zone gelten als Ortszeit.',
      units: 's, ms, ISO 8601', rounding: 'seconds rounded down',
      limitsEn: '“Now” and local time come from this device’s clock and time zone.',
      limitsDe: '„Jetzt“ und Ortszeit kommen von Uhr und Zeitzone dieses Geräts.'},
  };
  var TESTS = {
    network: function () {
      var a = subnetV4('192.168.10.20/24'), b = subnetV4('10.1.2.3 255.255.240.0'), c = subnetV6('2001:DB8:0:0:1:0:0:1/64'), m = macInfo('B827EB123456', false);
      return ipv4(a.network) === '192.168.10.0' && ipv4(a.broadcast) === '192.168.10.255' && a.hosts === 254 && b.prefix === 20 && ipv4(b.network) === '10.1.0.0' &&
        subnetV4('192.0.2.1/31').hosts === 2 && ipv6(c.addr) === '2001:db8::1:0:0:1' && ipv6(c.network) === '2001:db8::' && ipv6(parseIPv6('::ffff:192.0.2.1')) === '::ffff:c000:201' &&
        m.vendor === 'Raspberry Pi Foundation' && m.linkLocal === 'fe80::ba27:ebff:fe12:3456';
    },
    json: function () { return JSON.stringify(JSON.parse('{"b":1,"a":[true,null]}'), null, 2).split('\n').length === 7 && jsonErrorAt('{"a": [1, 2,]}') === 12 && jsonErrorAt('{"a": 1}') === -1 && jsonErrorAt('[1') === 2; },
    diff: function () { var o = diffLines('a\nb\nc', 'a\nc\nd', function (s) { return s; }); return o.map(function (x) { return x.op; }).join('') === ' - +' && o[1].text === 'b' && o[3].text === 'd'; },
    regex: function () { return 'a1b22'.replace(/\d+/g, '#') === 'a#b#'; },
    unixtime: function () { var p = parseTime('1700000000'); return p.how === 's' && new Date(p.ms).toISOString() === '2023-11-14T22:13:20.000Z' && parseTime('1700000000000').how === 'ms' && isoWeek(new Date(Date.UTC(2021, 0, 3))).week === 53; },
  };

  window.BothyFieldToolsExtensions = (window.BothyFieldToolsExtensions || []).concat([{setup: setup, meta: META, tests: TESTS}]);
  window.BothyDataTools = Object.freeze({subnetV4: subnetV4, subnetV6: subnetV6, ipv4: ipv4, ipv6: ipv6, parseIPv6: parseIPv6, macInfo: macInfo, diffLines: diffLines, parseTime: parseTime, isoWeek: isoWeek});
})();
