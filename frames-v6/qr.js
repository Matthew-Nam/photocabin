/*
 * 최소 QR 코드 인코더 (외부 라이브러리 없음). 바이트 모드(UTF-8), 오류 정정 L/M, 버전 1~10 (URL 최대 약 210바이트, M 기준).
 * 구조는 ISO/IEC 18004 를 따른다. 결과는 { size, get(x, y) } — true 가 검은 칸.
 * 사용: const qr = PCQR.encode('https://...', 'M');
 */
(function (global) {
  'use strict';

  // [블록당 EC 코드워드, 그룹1 블록 수, 그룹1 데이터 코드워드, 그룹2 블록 수, 그룹2 데이터 코드워드]
  const EC_TABLE = {
    L: [null, [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0],
      [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69]],
    M: [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
      [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]]
  };
  const FORMAT_BITS = { L: 1, M: 0 };
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  function rawDataModules(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }

  // ---- GF(256) Reed-Solomon ----
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return r;
  }

  function rsRemainder(data, divisor) {
    const r = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ r.shift();
      r.push(0);
      for (let i = 0; i < divisor.length; i++) r[i] ^= gfMul(divisor[i], factor);
    }
    return r;
  }

  // ---- 데이터 비트열 ----
  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
    return Array.from(unescape(encodeURIComponent(text)), c => c.charCodeAt(0));
  }

  function dataCapacity(ver, ecl) {
    const t = EC_TABLE[ecl][ver];
    return t[1] * t[2] + t[3] * t[4];
  }

  function buildCodewords(bytes, ver, ecl) {
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(0b0100, 4);
    put(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach(b => put(b, 8));
    const capBits = dataCapacity(ver, ecl) * 8;
    put(0, Math.min(4, capBits - bits.length));
    while (bits.length % 8) bits.push(0);
    for (let pad = 0xEC; bits.length < capBits; pad ^= 0xEC ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    const [ecLen, g1n, g1d, g2n, g2d] = EC_TABLE[ecl][ver];
    const blocks = [];
    let k = 0;
    for (let i = 0; i < g1n; i++) { blocks.push(data.slice(k, k + g1d)); k += g1d; }
    for (let i = 0; i < g2n; i++) { blocks.push(data.slice(k, k + g2d)); k += g2d; }
    const div = rsDivisor(ecLen);
    const ecs = blocks.map(b => rsRemainder(b, div));
    const out = [];
    const maxD = Math.max(g1d, g2d);
    for (let i = 0; i < maxD; i++) blocks.forEach(b => { if (i < b.length) out.push(b[i]); });
    for (let i = 0; i < ecLen; i++) ecs.forEach(e => out.push(e[i]));
    if (out.length !== Math.floor(rawDataModules(ver) / 8)) throw new Error('QR 표 불일치 v' + ver);
    return out;
  }

  // ---- 모듈 배치 ----
  function encode(text, ecl = 'M') {
    const bytes = utf8(text);
    let ver = 1;
    const need = v => 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
    while (ver <= 10 && need(ver) > dataCapacity(ver, ecl) * 8) ver++;
    if (ver > 10) throw new Error('QR에 넣기엔 링크가 너무 깁니다. 짧은 링크로 바꿔 주세요.');
    const size = ver * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const setF = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };

    for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        setF(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const al = ALIGN[ver], last = al.length - 1;
    for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
        setF(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const drawFormat = mask => {
      const data = (FORMAT_BITS[ecl] << 3) | mask;
      let rem = data;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const bits = ((data << 10) | rem) ^ 0x5412;
      const b = i => ((bits >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) setF(8, i, b(i));
      setF(8, 7, b(6)); setF(8, 8, b(7)); setF(7, 8, b(8));
      for (let i = 9; i < 15; i++) setF(14 - i, 8, b(i));
      for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, b(i));
      for (let i = 8; i < 15; i++) setF(8, size - 15 + i, b(i));
      setF(8, size - 8, true);
    };
    drawFormat(0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        setF(a, b, dark); setF(b, a, dark);
      }
    }
    const cw = buildCodewords(bytes, ver, ecl);
    let bi = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j;
        const up = ((right + 1) & 2) === 0;
        const y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && bi < cw.length * 8) {
          mod[y][x] = ((cw[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0;
          bi++;
        }
      }
    }
    const maskFn = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
      (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
    ];
    const applyMask = m => {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
        if (!fn[y][x] && maskFn[m](x, y)) mod[y][x] = !mod[y][x];
    };
    // 판독성이 가장 좋은(벌점이 가장 낮은) 마스크 선택
    let best = 0, bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      const s = penalty(mod, size);
      if (s < bestScore) { bestScore = s; best = m; }
      applyMask(m);
    }
    applyMask(best); drawFormat(best);
    return { size, version: ver, ecl, mask: best, get: (x, y) => mod[y][x] };
  }

  function penalty(m, n) {
    let score = 0;
    const lines = [];
    for (let i = 0; i < n; i++) {
      lines.push(m[i]);
      lines.push(m.map(row => row[i]));
    }
    const p1 = [true, false, true, true, true, false, true, false, false, false, false];
    const p2 = p1.slice().reverse();
    for (const line of lines) {
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      for (let i = 0; i + 11 <= n; i++) {
        let a = true, b = true;
        for (let k = 0; k < 11; k++) { if (line[i + k] !== p1[k]) a = false; if (line[i + k] !== p2[k]) b = false; }
        if (a) score += 40;
        if (b) score += 40;
      }
    }
    let dark = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (m[y][x]) dark++;
      if (x < n - 1 && y < n - 1) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
      }
    }
    score += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    return score;
  }

  /** 캔버스에 QR 그리기 (흰 바탕·여백 포함, 칸은 정수 픽셀로 맞춰 선명하게). */
  function draw(ctx, qr, x, y, box, quiet = 2) {
    const cells = qr.size + quiet * 2;
    const px = Math.floor(box / cells);
    const w = px * cells;
    const ox = Math.round(x + (box - w) / 2), oy = Math.round(y + (box - w) / 2);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox, oy, w, w);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++)
      if (qr.get(c, r)) ctx.fillRect(ox + (c + quiet) * px, oy + (r + quiet) * px, px, px);
    ctx.restore();
    return { x: ox, y: oy, w, modulePx: px };
  }

  global.PCQR = { encode, draw };
  if (typeof module !== 'undefined') module.exports = global.PCQR;
})(typeof window !== 'undefined' ? window : globalThis);
