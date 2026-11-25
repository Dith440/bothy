/* BOTHY_QR_V1: makes QR codes (ISO/IEC 18004, model 2), in the browser, without any library.
 *
 * Byte mode (UTF-8) only, versions 1 to 40, error correction L, M, Q or H; the smallest version that fits is used
 * and the mask with the lowest penalty score is chosen, as the standard describes. Follows the structure of
 * Project Nayuki's reference implementation (MIT), written anew for Bothy.
 *
 *   var qr = BothyQR.encode('text', 'M');   // {version, size, ecl, mask, modules: [[true, false, ...], ...]}
 *   BothyQR.svg(qr, {label: 'Wi-Fi'})        // an <svg> string with a 4-module quiet zone
 */
(function () {
  'use strict';
  // Per error-correction level (L, M, Q, H) and version (index 0 unused).
  var ECC_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]];
  var BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]];
  var LEVEL = {L: 0, M: 1, Q: 2, H: 3};
  var FORMAT = [1, 0, 3, 2];  // the two format bits of L, M, Q, H

  function bit(x, i) { return ((x >>> i) & 1) !== 0; }
  function rawModules(ver) {
    var n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var align = Math.floor(ver / 7) + 2;
      n -= (25 * align - 10) * align - 55;
      if (ver >= 7) n -= 36;
    }
    return n;
  }
  function dataCodewords(ver, e) { return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[e][ver] * BLOCKS[e][ver]; }

  // Reed-Solomon over GF(2^8) with the polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D).
  function gfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function rsDivisor(degree) {
    var r = []; for (var i = 0; i < degree - 1; i++) r.push(0); r.push(1);
    var root = 1;
    for (var k = 0; k < degree; k++) {
      for (var j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      root = gfMul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, divisor) {
    var r = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ r.shift(); r.push(0);
      divisor.forEach(function (c, i) { r[i] ^= gfMul(c, factor); });
    });
    return r;
  }
  function withEcc(data, ver, e) {
    var blocks = BLOCKS[e][ver], eccLen = ECC_PER_BLOCK[e][ver], raw = Math.floor(rawModules(ver) / 8);
    var shortBlocks = blocks - raw % blocks, shortLen = Math.floor(raw / blocks), div = rsDivisor(eccLen), all = [];
    for (var i = 0, k = 0; i < blocks; i++) {
      var d = data.slice(k, k + shortLen - eccLen + (i < shortBlocks ? 0 : 1));
      k += d.length;
      var ecc = rsRemainder(d, div);
      if (i < shortBlocks) d.push(0);
      all.push(d.concat(ecc));
    }
    var out = [];
    for (var c = 0; c < all[0].length; c++) {
      all.forEach(function (block, j) { if (c !== shortLen - eccLen || j >= shortBlocks) out.push(block[c]); });
    }
    return out;
  }

  function Matrix(ver, e) {
    this.ver = ver; this.e = e; this.size = ver * 4 + 17;
    this.m = []; this.f = [];
    for (var y = 0; y < this.size; y++) { this.m.push(new Array(this.size).fill(false)); this.f.push(new Array(this.size).fill(false)); }
  }
  Matrix.prototype.set = function (x, y, dark) { this.m[y][x] = dark; this.f[y][x] = true; };
  Matrix.prototype.alignment = function () {
    if (this.ver === 1) return [];
    var n = Math.floor(this.ver / 7) + 2, step = Math.floor((this.ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2, out = [6];
    for (var pos = this.size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
    return out;
  };
  Matrix.prototype.functionPatterns = function () {
    var s = this.size, self = this, i, dx, dy;
    for (i = 0; i < s; i++) { this.set(6, i, i % 2 === 0); this.set(i, 6, i % 2 === 0); }
    [[3, 3], [s - 4, 3], [3, s - 4]].forEach(function (c) {
      for (dy = -4; dy <= 4; dy++) for (dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), x = c[0] + dx, y = c[1] + dy;
        if (x >= 0 && x < s && y >= 0 && y < s) self.set(x, y, d !== 2 && d !== 4);
      }
    });
    var pos = this.alignment(), n = pos.length;
    for (i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (dy = -2; dy <= 2; dy++) for (dx = -2; dx <= 2; dx++) this.set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    this.formatBits(0);
    if (this.ver >= 7) {
      var rem = this.ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var bits = this.ver << 12 | rem;
      for (i = 0; i < 18; i++) { var a = s - 11 + i % 3, b = Math.floor(i / 3); this.set(a, b, bit(bits, i)); this.set(b, a, bit(bits, i)); }
    }
  };
  Matrix.prototype.formatBits = function (mask) {
    var data = FORMAT[this.e] << 3 | mask, rem = data, i, s = this.size;
    for (i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = (data << 10 | rem) ^ 0x5412;
    for (i = 0; i <= 5; i++) this.set(8, i, bit(bits, i));
    this.set(8, 7, bit(bits, 6)); this.set(8, 8, bit(bits, 7)); this.set(7, 8, bit(bits, 8));
    for (i = 9; i < 15; i++) this.set(14 - i, 8, bit(bits, i));
    for (i = 0; i < 8; i++) this.set(s - 1 - i, 8, bit(bits, i));
    for (i = 8; i < 15; i++) this.set(8, s - 15 + i, bit(bits, i));
    this.set(8, s - 8, true);
  };
  Matrix.prototype.codewords = function (data) {
    var s = this.size, i = 0;
    for (var right = s - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var v = 0; v < s; v++) for (var j = 0; j < 2; j++) {
        var x = right - j, up = ((right + 1) & 2) === 0, y = up ? s - 1 - v : v;
        if (!this.f[y][x] && i < data.length * 8) { this.m[y][x] = bit(data[i >>> 3], 7 - (i & 7)); i++; }
      }
    }
  };
  Matrix.prototype.mask = function (k) {
    for (var y = 0; y < this.size; y++) for (var x = 0; x < this.size; x++) {
      var inv;
      switch (k) {
        case 0: inv = (x + y) % 2 === 0; break;
        case 1: inv = y % 2 === 0; break;
        case 2: inv = x % 3 === 0; break;
        case 3: inv = (x + y) % 3 === 0; break;
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: inv = x * y % 2 + x * y % 3 === 0; break;
        case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break;
        default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0;
      }
      if (!this.f[y][x] && inv) this.m[y][x] = !this.m[y][x];
    }
  };
  Matrix.prototype.penalty = function () {
    var s = this.size, m = this.m, score = 0, x, y, dark = 0;
    var addHistory = function (run, h) { if (h[0] === 0) run += s; h.pop(); h.unshift(run); };
    var patterns = function (h) {
      var n = h[1], core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
      return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
    };
    var finish = function (color, run, h) { if (color) { addHistory(run, h); run = 0; } run += s; addHistory(run, h); return patterns(h); };
    for (var pass = 0; pass < 2; pass++) {
      for (var a = 0; a < s; a++) {
        var color = false, run = 0, h = [0, 0, 0, 0, 0, 0, 0];
        for (var b = 0; b < s; b++) {
          var c = pass === 0 ? m[a][b] : m[b][a];
          if (c === color) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
          else { addHistory(run, h); if (!color) score += patterns(h) * 40; color = c; run = 1; }
        }
        score += finish(color, run, h) * 40;
      }
    }
    for (y = 0; y < s - 1; y++) for (x = 0; x < s - 1; x++) {
      var v = m[y][x];
      if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) score += 3;
    }
    for (y = 0; y < s; y++) for (x = 0; x < s; x++) if (m[y][x]) dark++;
    var total = s * s;
    score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return score;
  };

  function encode(text, level, forceMask) {
    var bytes = Array.from(typeof text === 'string' ? new TextEncoder().encode(text) : text);
    var e = LEVEL[level || 'M'];
    if (e === undefined) throw new RangeError('Unknown error correction level');
    var ver, cap;
    for (ver = 1; ver <= 40; ver++) {
      cap = dataCodewords(ver, e) * 8;
      if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break;
    }
    if (ver > 40) { var err = new RangeError('Too much data for a QR code'); err.code = 'too-long'; throw err; }
    var bits = [], put = function (val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) { var b = 0; for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }

    var mx = new Matrix(ver, e);
    mx.functionPatterns();
    mx.codewords(withEcc(data, ver, e));
    var best = forceMask, low = Infinity;
    if (best === undefined) {
      for (var k = 0; k < 8; k++) {
        mx.mask(k); mx.formatBits(k);
        var p = mx.penalty();
        if (p < low) { low = p; best = k; }
        mx.mask(k);
      }
    }
    mx.mask(best); mx.formatBits(best);
    return {version: ver, size: mx.size, ecl: level || 'M', mask: best, modules: mx.m};
  }

  // The largest number of bytes a QR code of this level can hold (version 40).
  function capacity(level) { return dataCodewords(40, LEVEL[level || 'M']) - 3; }

  function svg(qr, options) {
    options = options || {};
    var quiet = options.quiet === undefined ? 4 : options.quiet, n = qr.size + quiet * 2, path = '';
    for (var y = 0; y < qr.size; y++) {
      for (var x = 0; x < qr.size; x++) {
        if (!qr.modules[y][x]) continue;
        var run = 1; while (x + run < qr.size && qr.modules[y][x + run]) run++;
        path += 'M' + (x + quiet) + ' ' + (y + quiet) + 'h' + run + 'v1h-' + run + 'z';
        x += run - 1;
      }
    }
    var label = options.label ? String(options.label).replace(/[<>&"]/g, '') : 'QR code';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="' + label + '">' +
      '<rect width="' + n + '" height="' + n + '" fill="#fff"/><path fill="#000" d="' + path + '"/></svg>';
  }

  window.BothyQR = Object.freeze({encode: encode, svg: svg, capacity: capacity});
})();
