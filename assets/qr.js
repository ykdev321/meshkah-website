/* ============================================================
   Mishkat — a small QR Code encoder (byte mode, versions 1-10).
   Written for the invite feature: no third-party code, no network
   call, no image generation. Everything is computed in the browser.

   Exposes: window.MishkatQR.encode(text, options)
     options.ecc  'L' | 'M' | 'Q' | 'H'   (default 'M')
     options.version  force a version 1-10 (default: smallest that fits)
     options.mask     force a mask 0-7   (default: lowest penalty)
   Returns { version, size, mask, ecc, modules } where modules is a
   size x size array of booleans (true = dark).
   ============================================================ */
(function (root) {
  'use strict';

  var ECC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 }; // as written into the format information

  // Version tables. Each row: [ecCodewordsPerBlock, group1Blocks, group1Data, group2Blocks, group2Data]
  var ECC_TABLE = {
    L: [null,
      [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0],
      [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69]],
    M: [null,
      [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
      [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]],
    Q: [null,
      [13, 1, 13, 0, 0], [22, 1, 22, 0, 0], [18, 2, 17, 0, 0], [26, 2, 24, 0, 0], [18, 2, 15, 2, 16],
      [24, 4, 19, 0, 0], [18, 2, 14, 4, 15], [22, 4, 18, 2, 19], [20, 4, 16, 4, 17], [24, 6, 19, 2, 20]],
    H: [null,
      [17, 1, 9, 0, 0], [28, 1, 16, 0, 0], [22, 2, 13, 0, 0], [16, 4, 9, 0, 0], [22, 2, 11, 2, 12],
      [28, 4, 15, 0, 0], [26, 4, 13, 1, 14], [26, 4, 14, 2, 15], [24, 4, 12, 4, 13], [28, 6, 15, 2, 16]]
  };

  var ALIGNMENT = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  // ---- GF(256) arithmetic ------------------------------------------------
  var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();
  function gfMul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function generatorPoly(degree) {
    var poly = [1];
    for (var d = 0; d < degree; d++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var i = 0; i < poly.length; i++) {
        next[i] ^= poly[i];
        next[i + 1] ^= gfMul(poly[i], EXP[d]);
      }
      poly = next;
    }
    return poly;
  }

  function eccFor(data, degree) {
    var gen = generatorPoly(degree);
    var res = new Array(degree).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (var j = 0; j < degree; j++) res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  // ---- bit stream -------------------------------------------------------
  function BitBuffer() { this.bits = []; }
  BitBuffer.prototype.put = function (value, length) {
    for (var i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  };
  BitBuffer.prototype.putBytes = function (bytes) {
    for (var i = 0; i < bytes.length; i++) this.put(bytes[i], 8);
  };

  function utf8Bytes(text) {
    var out = [], str = String(text);
    for (var i = 0; i < str.length; i++) {
      var code = str.codePointAt(i);
      if (code > 0xffff) i++;
      if (code < 0x80) out.push(code);
      else if (code < 0x800) { out.push(0xc0 | (code >> 6), 0x80 | (code & 63)); }
      else if (code < 0x10000) { out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63)); }
      else { out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63)); }
    }
    return out;
  }

  function dataCapacity(version, ecc) {
    var row = ECC_TABLE[ecc][version];
    return row[1] * row[2] + row[3] * row[4];
  }

  function pickVersion(byteLength, ecc) {
    for (var v = 1; v <= 10; v++) {
      var countBits = v < 10 ? 8 : 16;
      var needed = 4 + countBits + byteLength * 8;
      if (needed <= dataCapacity(v, ecc) * 8) return v;
    }
    throw new Error('QR: data too long for versions 1-10');
  }

  function buildCodewords(bytes, version, ecc) {
    var row = ECC_TABLE[ecc][version];
    var ecLen = row[0], capacity = row[1] * row[2] + row[3] * row[4];
    var buffer = new BitBuffer();
    buffer.put(4, 4); // byte mode
    buffer.put(bytes.length, version < 10 ? 8 : 16);
    buffer.putBytes(bytes);
    var capacityBits = capacity * 8;
    var terminator = Math.min(4, capacityBits - buffer.bits.length);
    buffer.put(0, terminator);
    while (buffer.bits.length % 8 !== 0) buffer.bits.push(0);
    var words = [];
    for (var i = 0; i < buffer.bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | buffer.bits[i + j];
      words.push(b);
    }
    var pad = [0xec, 0x11], p = 0;
    while (words.length < capacity) words.push(pad[p++ % 2]);

    // split into blocks, compute ECC, interleave
    var blocks = [], offset = 0;
    for (var g1 = 0; g1 < row[1]; g1++) { blocks.push(words.slice(offset, offset + row[2])); offset += row[2]; }
    for (var g2 = 0; g2 < row[3]; g2++) { blocks.push(words.slice(offset, offset + row[4])); offset += row[4]; }
    var eccBlocks = blocks.map(function (block) { return eccFor(block, ecLen); });
    var out = [], maxData = Math.max.apply(null, blocks.map(function (b) { return b.length; }));
    for (var c = 0; c < maxData; c++) {
      for (var b = 0; b < blocks.length; b++) if (c < blocks[b].length) out.push(blocks[b][c]);
    }
    for (var e = 0; e < ecLen; e++) {
      for (var b2 = 0; b2 < eccBlocks.length; b2++) out.push(eccBlocks[b2][e]);
    }
    return out;
  }

  // ---- matrix -----------------------------------------------------------
  function makeMatrix(version) {
    var size = version * 4 + 17;
    var modules = [], reserved = [];
    for (var i = 0; i < size; i++) {
      modules.push(new Array(size).fill(false));
      reserved.push(new Array(size).fill(false));
    }
    return { size: size, modules: modules, reserved: reserved };
  }

  function placeFunctionPatterns(m, version) {
    var size = m.size, modules = m.modules, reserved = m.reserved;
    function set(r, c, dark) { modules[r][c] = dark; reserved[r][c] = true; }

    // finder patterns with separators
    var finders = [[0, 0], [0, size - 7], [size - 7, 0]];
    for (var f = 0; f < finders.length; f++) {
      var top = finders[f][0], left = finders[f][1];
      for (var r = -1; r <= 7; r++) {
        for (var c = -1; c <= 7; c++) {
          var rr = top + r, cc = left + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var inRing = (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
                       (c >= 0 && c <= 6 && (r === 0 || r === 6));
          var inCore = (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          set(rr, cc, inRing || inCore);
        }
      }
    }

    // timing patterns
    for (var t = 8; t < size - 8; t++) {
      if (!reserved[6][t]) set(6, t, t % 2 === 0);
      if (!reserved[t][6]) set(t, 6, t % 2 === 0);
    }

    // alignment patterns
    var centers = ALIGNMENT[version];
    for (var a = 0; a < centers.length; a++) {
      for (var b = 0; b < centers.length; b++) {
        var cr = centers[a], cc2 = centers[b];
        if ((cr === 6 && cc2 === 6) || (cr === 6 && cc2 === size - 7) || (cr === size - 7 && cc2 === 6)) continue;
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            var dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            set(cr + dr, cc2 + dc, dark);
          }
        }
      }
    }

    // reserve format information areas
    for (var i = 0; i <= 8; i++) {
      if (!reserved[8][i]) reserved[8][i] = true;
      if (!reserved[i][8]) reserved[i][8] = true;
    }
    for (var k = 0; k < 8; k++) {
      reserved[8][size - 1 - k] = true;
      reserved[size - 1 - k][8] = true;
    }
    reserved[size - 8][8] = true; // dark module
    modules[size - 8][8] = true;

    // reserve version information (version 7+)
    if (version >= 7) {
      for (var v = 0; v < 6; v++) {
        for (var w = 0; w < 3; w++) {
          reserved[v][size - 11 + w] = true;
          reserved[size - 11 + w][v] = true;
        }
      }
    }
  }

  function placeData(m, codewords) {
    var size = m.size, modules = m.modules, reserved = m.reserved;
    var bitIndex = 0, total = codewords.length * 8;
    var upward = true;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // skip the vertical timing column
      for (var step = 0; step < size; step++) {
        var row = upward ? size - 1 - step : step;
        for (var k = 0; k < 2; k++) {
          var col = right - k;
          if (reserved[row][col]) continue;
          var bit = false;
          if (bitIndex < total) {
            bit = ((codewords[bitIndex >> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          }
          modules[row][col] = bit;
          bitIndex++;
        }
      }
      upward = !upward;
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function applyMask(m, mask) {
    var size = m.size;
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (m.reserved[r][c]) continue;
        if (maskBit(mask, r, c)) m.modules[r][c] = !m.modules[r][c];
      }
    }
  }

  function formatBits(ecc, mask) {
    var data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
    var value = data << 10;
    for (var i = 4; i >= 0; i--) {
      if ((value >>> (10 + i)) & 1) value ^= 0x537 << i;
    }
    return ((data << 10) | value) ^ 0x5412;
  }

  function versionBits(version) {
    var value = version << 12;
    for (var i = 5; i >= 0; i--) {
      if ((value >>> (12 + i)) & 1) value ^= 0x1f25 << i;
    }
    return (version << 12) | value;
  }

  function placeFormatInfo(m, ecc, mask, version) {
    var size = m.size, bits = formatBits(ecc, mask);
    for (var i = 0; i < 15; i++) {
      var bit = ((bits >>> (14 - i)) & 1) === 1;
      // copy 1 around the top-left finder
      if (i < 6) m.modules[8][i] = bit;
      else if (i < 8) m.modules[8][i + 1] = bit;
      else if (i === 8) m.modules[7][8] = bit;
      else m.modules[14 - i][8] = bit;
      // copy 2 split between the other two finders
      if (i < 7) m.modules[size - 1 - i][8] = bit;
      else m.modules[8][size - 15 + i] = bit;
    }
    m.modules[size - 8][8] = true;
    if (version >= 7) {
      var vbits = versionBits(version);
      for (var j = 0; j < 18; j++) {
        var vbit = ((vbits >>> j) & 1) === 1;
        var r = Math.floor(j / 3), c = size - 11 + (j % 3);
        m.modules[r][c] = vbit;
        m.modules[c][r] = vbit;
      }
    }
  }

  function penalty(m) {
    var size = m.size, modules = m.modules, score = 0, r, c, run, i;

    // rule 1: runs of five or more
    for (r = 0; r < size; r++) {
      run = 1;
      for (c = 1; c < size; c++) {
        if (modules[r][c] === modules[r][c - 1]) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (c = 0; c < size; c++) {
      run = 1;
      for (r = 1; r < size; r++) {
        if (modules[r][c] === modules[r - 1][c]) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }

    // rule 2: 2x2 blocks of one colour
    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) score += 3;
      }
    }

    // rule 3: finder-like 1:1:3:1:1 with four light modules on one side
    var patternA = [true, false, true, true, true, false, true, false, false, false, false];
    var patternB = [false, false, false, false, true, false, true, true, true, false, true];
    function matches(get, start) {
      var okA = true, okB = true;
      for (i = 0; i < 11; i++) {
        var value = get(start + i);
        if (value !== patternA[i]) okA = false;
        if (value !== patternB[i]) okB = false;
        if (!okA && !okB) return false;
      }
      return okA || okB;
    }
    for (r = 0; r < size; r++) {
      for (c = 0; c + 10 < size; c++) {
        if (matches(function (k) { return modules[r][k]; }, c)) score += 40;
      }
    }
    for (c = 0; c < size; c++) {
      for (r = 0; r + 10 < size; r++) {
        if (matches(function (k) { return modules[k][c]; }, r)) score += 40;
      }
    }

    // rule 4: balance of dark modules
    var dark = 0;
    for (r = 0; r < size; r++) for (c = 0; c < size; c++) if (modules[r][c]) dark++;
    var percent = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(percent - 50) / 5) * 10;
    return score;
  }

  function cloneMatrix(m) {
    return {
      size: m.size,
      modules: m.modules.map(function (row) { return row.slice(); }),
      reserved: m.reserved.map(function (row) { return row.slice(); })
    };
  }

  function encode(text, options) {
    options = options || {};
    var ecc = options.ecc || 'M';
    if (!ECC_TABLE[ecc]) throw new Error('QR: unknown error correction level ' + ecc);
    var bytes = utf8Bytes(text);
    var version = options.version || pickVersion(bytes.length, ecc);
    if (version < 1 || version > 10) throw new Error('QR: version out of range');
    var codewords = buildCodewords(bytes, version, ecc);

    var base = makeMatrix(version);
    placeFunctionPatterns(base, version);
    placeData(base, codewords);

    var best = null;
    var masks = typeof options.mask === 'number' ? [options.mask] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (var i = 0; i < masks.length; i++) {
      var candidate = cloneMatrix(base);
      applyMask(candidate, masks[i]);
      placeFormatInfo(candidate, ecc, masks[i], version);
      var score = penalty(candidate);
      if (!best || score < best.score) best = { score: score, mask: masks[i], matrix: candidate };
    }
    return {
      version: version,
      size: best.matrix.size,
      mask: best.mask,
      ecc: ecc,
      modules: best.matrix.modules
    };
  }

  // Build an <svg> path string with one rounded square per dark module.
  function toPath(result, options) {
    options = options || {};
    var size = result.size;
    var scale = options.scale || 1;
    var radius = typeof options.radius === 'number' ? options.radius : 0;
    var parts = [];
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (!result.modules[r][c]) continue;
        var x = c * scale, y = r * scale;
        if (radius > 0) {
          var d = 'M' + (x + radius) + ' ' + y + 'h' + (scale - radius * 2) +
                  'a' + radius + ' ' + radius + ' 0 0 1 ' + radius + ' ' + radius +
                  'v' + (scale - radius * 2) + 'a' + radius + ' ' + radius + ' 0 0 1 -' + radius + ' ' + radius +
                  'h-' + (scale - radius * 2) + 'a' + radius + ' ' + radius + ' 0 0 1 -' + radius + ' -' + radius +
                  'v-' + (scale - radius * 2) + 'a' + radius + ' ' + radius + ' 0 0 1 ' + radius + ' -' + radius + 'z';
          parts.push(d);
        } else {
          parts.push('M' + x + ' ' + y + 'h' + scale + 'v' + scale + 'h-' + scale + 'z');
        }
      }
    }
    return parts.join('');
  }

  root.MishkatQR = { encode: encode, toPath: toPath };
})(typeof window !== 'undefined' ? window : globalThis);
