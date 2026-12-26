/*
 * PhotoCabin v6 프레임 합성 (외부 라이브러리 없음, 앱·미리보기 공용)
 * 고정 부분(바탕·사진 테두리/카드·제목·필름 정보 띠·말씀 패널)은 frames/*.jpg 프레임 이미지로 저장해 두고,
 * 앱에서는 그 위에 사진 4장 → 날짜 → QR → 말씀 글자를 얹는다.
 *
 * 사용:
 *   await PCFrame.loadFonts('fonts/');                    // 한 번
 *   PCFrame.compose(ctx, { layout, background, photos, verse, lang, accent })
 *     background: HTMLImageElement|ImageBitmap (1200×1776)
 *     photos: [4] HTMLImageElement|ImageBitmap|HTMLCanvasElement (가운데 기준 cover 로 맞춤)
 *     verse: verses.json 의 항목, lang: 'ko' | 'en', accent: 제목 색
 */
(function (global) {
  'use strict';

  // 손그림 흔들림은 매번 같은 모양이 되도록 고정 시드 사용 (미리보기와 인쇄본이 같아야 함)
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 둥근 사각형 외곽을 따라 점을 찍고 살짝 흔들어 손으로 그린 선처럼. */
  function roughRoundRectPath(ctx, x, y, w, h, r, rand, amp) {
    const pts = [];
    const seg = (x0, y0, x1, y1) => {
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 40));
      for (let i = 0; i < n; i++) {
        const t = i / n;
        pts.push([x0 + (x1 - x0) * t + (rand() - 0.5) * amp, y0 + (y1 - y0) * t + (rand() - 0.5) * amp]);
      }
    };
    const arc = (cx, cy, a0) => {
      for (let i = 0; i < 4; i++) {
        const a = a0 + (Math.PI / 2) * (i / 4);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    };
    seg(x + r, y, x + w - r, y); arc(x + w - r, y + r, -Math.PI / 2);
    seg(x + w, y + r, x + w, y + h - r); arc(x + w - r, y + h - r, 0);
    seg(x + w - r, y + h, x + r, y + h); arc(x + r, y + h - r, Math.PI / 2);
    seg(x, y + h - r, x, y + r); arc(x + r, y + r, Math.PI);
    // Catmull-Rom 으로 부드럽게, 끝은 살짝 겹치게
    const n = pts.length, over = 3;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < n + over; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i % n], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // focusY: 위아래가 잘릴 때 남길 위치 (0.5 = 가운데, 작을수록 위쪽을 남김 — 가로 칸에 세로 사진을 넣을 때 얼굴 보존)
  function drawCover(ctx, img, x, y, w, h, focusY = 0.5) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) * focusY, sw, sh, x, y, w, h);
  }

  /**
   * 단어 단위 줄바꿈 + 줄 길이 균형. 가장 적은 줄 수를 찾은 뒤, 그 줄 수 안에서 가장 고르게 나눈다.
   * 반환: 줄 배열, 못 맞추면 null.
   */
  function balancedWrap(ctx, text, maxWidth, maxLines) {
    const words = text.split(/\s+/).filter(Boolean);
    const sp = ctx.measureText(' ').width;
    const ww = words.map(w => ctx.measureText(w).width);
    for (let lines = 1; lines <= maxLines; lines++) {
      // 목표 폭을 줄여 가며 같은 줄 수로 들어가는 가장 좁은 배치 찾기
      let best = null;
      for (let target = maxWidth; target >= maxWidth * 0.45; target -= 8) {
        const out = [];
        let cur = [], curW = 0, ok = true;
        for (let i = 0; i < words.length; i++) {
          const add = cur.length ? sp + ww[i] : ww[i];
          if (curW + add > target && cur.length) { out.push(cur.join(' ')); cur = [words[i]]; curW = ww[i]; }
          else { cur.push(words[i]); curW += add; }
          if (ww[i] > maxWidth) ok = false;
        }
        if (cur.length) out.push(cur.join(' '));
        if (!ok || out.length > lines) break;
        best = out;
      }
      if (best && best.length <= lines) return best;
    }
    return null;
  }

  function drawTitle(ctx, L, accent, dark) {
    const t = L.title;
    const halo = dark ? 'rgba(18,18,18,0.9)' : 'rgba(255,253,247,0.95)';
    ctx.save();
    ctx.font = `${t.weight} ${t.size}px "${t.font}", cursive`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    // 배경 위에서도 읽히도록 바탕색 테두리를 먼저 깔고 글자를 얹는다 (스티커 느낌, 광택 없음)
    ctx.lineJoin = 'round';
    ctx.strokeStyle = halo;
    ctx.lineWidth = 12;
    ctx.strokeText(t.text, t.right, t.baseline);
    ctx.fillStyle = accent || L.ink;
    ctx.fillText(t.text, t.right, t.baseline);
    // 손그림 밑줄 한 획
    const w = ctx.measureText(t.text).width;
    const r = rng(7);
    ctx.beginPath();
    const x0 = t.right - w * 0.62, x1 = t.right - 4, y = t.baseline + 20;
    ctx.moveTo(x0, y + 3);
    ctx.bezierCurveTo(x0 + (x1 - x0) * 0.35, y - 4 + r() * 2, x0 + (x1 - x0) * 0.7, y + 6, x1, y - 2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = halo;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = accent || L.ink;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  function drawVerse(ctx, L, verse, lang, accent, dark, style) {
    style = style || {};
    const P = style.rect || L.versePanel, V = L.verseText, cfg = V[lang];
    const v = verse[lang];
    const ink = dark ? L.dark.ink : L.ink;
    const textColor = style.textColor || (dark ? L.dark.text : V.color);
    const font = (lang === 'en' ? style.fontEn : style.fontKo) || V.font;
    const weight = style.weight || 400;   // 명암비가 낮은 배경은 굵게
    ctx.save();
    if (style.panel !== false) {
      roughRoundRectPath(ctx, P.x, P.y, P.w, P.h, P.radius, rng(99), 3);
      ctx.fillStyle = dark ? L.dark.panelFill : P.fill;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    const maxW = P.w - P.padX * 2;
    const avail = P.h - P.padY * 2;
    const fits = (ls, sz) => ls.length * sz * cfg.lineHeight + V.refGap + V.refSize <= avail
      && ls.every(l => ctx.measureText(l).width <= maxW);
    let size = cfg.size, lines = null;
    // 1순위: verses.json 에 지정한 의미 단위 줄바꿈(v.lines) 그대로, 들어갈 때까지 글자 크기만 줄임
    if (Array.isArray(v.lines) && v.lines.length) {
      for (size = cfg.size; size >= cfg.minSize; size -= 1) {
        ctx.font = `${weight} ${size}px "${font}", serif`;
        if (fits(v.lines, size)) { lines = v.lines; break; }
      }
    }
    // 2순위: 자동 균형 줄바꿈
    if (!lines) for (size = cfg.size; size >= cfg.minSize; size -= 1) {
      ctx.font = `${weight} ${size}px "${font}", serif`;
      lines = balancedWrap(ctx, v.text, maxW, cfg.maxLines);
      if (lines) {
        const blockH = lines.length * size * cfg.lineHeight + V.refGap + V.refSize;
        if (blockH <= P.h - P.padY * 2) break;
      }
      lines = null;
    }
    if (!lines) { // 최후 수단: 최소 크기로 강제 줄바꿈
      size = cfg.minSize;
      ctx.font = `${weight} ${size}px "${font}", serif`;
      lines = balancedWrap(ctx, v.text, maxW, 6) || [v.text];
    }
    const lh = size * cfg.lineHeight;
    const blockH = lines.length * lh + V.refGap + V.refSize;
    let y = P.y + (P.h - blockH) / 2 + lh / 2;
    const cx = P.x + P.w / 2;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const line of lines) { ctx.fillText(line, cx, y); y += lh; }
    // 한글 장절은 한글이 있는 글꼴로 (세리프 영문 글꼴엔 한글이 없어 기기마다 다른 글꼴로 바뀜)
    const refFont = (lang === 'en' ? style.refFontEn : style.refFontKo) || V.font;
    ctx.font = `${style.refWeight || 700} ${V.refSize}px "${refFont}", serif`;
    ctx.fillStyle = style.refColor || accent || textColor;
    if (style.refSpacing && 'letterSpacing' in ctx) ctx.letterSpacing = style.refSpacing;
    // 장절만 표시 (역본 표시 없음)
    ctx.fillText(style.refFormat ? style.refFormat(v.ref) : v.ref, cx, y - lh / 2 + V.refGap + V.refSize / 2);
    ctx.restore();
    return { size, lines };
  }

  // ---------------- 4번째 사진 우측 하단 날짜 ----------------
  // 7세그먼트 디지털 숫자 (필름 카메라 날짜 각인 느낌). 글꼴 없이 도형으로 그려 기기마다 같은 모양.
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

  function segPath(ctx, kind, x, y, h) {
    const w = h * 0.56, t = h * 0.14, g = t * 0.18, half = h / 2;
    const hbar = (x0, y0, len) => {   // 가로 막대 (양끝 뾰족한 육각형)
      ctx.moveTo(x0 + g, y0); ctx.lineTo(x0 + t / 2 + g, y0 - t / 2); ctx.lineTo(x0 + len - t / 2 - g, y0 - t / 2);
      ctx.lineTo(x0 + len - g, y0); ctx.lineTo(x0 + len - t / 2 - g, y0 + t / 2); ctx.lineTo(x0 + t / 2 + g, y0 + t / 2); ctx.closePath();
    };
    const vbar = (x0, y0, len) => {   // 세로 막대
      ctx.moveTo(x0, y0 + g); ctx.lineTo(x0 + t / 2, y0 + t / 2 + g); ctx.lineTo(x0 + t / 2, y0 + len - t / 2 - g);
      ctx.lineTo(x0, y0 + len - g); ctx.lineTo(x0 - t / 2, y0 + len - t / 2 - g); ctx.lineTo(x0 - t / 2, y0 + t / 2 + g); ctx.closePath();
    };
    const L = x + t / 2, R = x + w - t / 2, T = y - h + t / 2, M = y - half, B = y - t / 2;
    switch (kind) {
      case 'a': hbar(L, T, R - L); break;
      case 'g': hbar(L, M, R - L); break;
      case 'd': hbar(L, B, R - L); break;
      case 'f': vbar(L, T, M - T); break;
      case 'b': vbar(R, T, M - T); break;
      case 'e': vbar(L, M, B - M); break;
      case 'c': vbar(R, M, B - M); break;
    }
  }

  function digitalWidth(text, h) {
    let w = 0;
    for (const ch of text) w += ch === '.' ? h * 0.26 : h * 0.56 + h * 0.12;
    return w;
  }

  function drawDigital(ctx, text, right, baseline, h, color, glow) {
    const total = digitalWidth(text, h);
    ctx.save();
    ctx.translate(right - total, baseline);
    ctx.transform(1, 0, -0.1, 1, 0, 0);                   // 살짝 기울임
    ctx.fillStyle = color;
    ctx.shadowColor = glow;
    ctx.shadowBlur = h * 0.22;
    let x = 0;
    for (const ch of text) {
      ctx.beginPath();
      if (ch === '.') {
        const t = h * 0.14;
        ctx.rect(x + h * 0.02, -t, t, t);
        x += h * 0.26;
      } else {
        for (const k of SEG[ch] || '') segPath(ctx, k, x, 0, h);
        x += h * 0.56 + h * 0.12;
      }
      ctx.fill();
    }
    ctx.restore();
  }

  function drawDate(ctx, L, ev, style, rect) {
    if (!ev || !ev.date) return;
    const D = L.date, s = rect;
    const right = s.x + s.w - D.right, baseline = s.y + s.h - D.bottom;
    ctx.save();
    roundRectPath(ctx, s.x, s.y, s.w, s.h, s.r || 0);
    ctx.clip();
    if (style === 'digital') {
      drawDigital(ctx, ev.date, right, baseline, D.digital.height, D.digital.color, D.digital.glow);
    } else {
      ctx.font = `700 ${D.script.size}px "${L.title.font}", cursive`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = D.script.outline;
      ctx.lineWidth = 6;
      ctx.strokeText(ev.date, right, baseline);
      ctx.fillStyle = D.script.color;
      ctx.fillText(ev.date, right, baseline);
    }
    ctx.restore();
  }


  // ---------------- 판 종류별 사진 칸 ----------------
  // hand: 손그림 배경(흰 테두리 + 손그림 외곽선), polaroid: 흰 카드 안, film: 테두리 없는 사진
  function themeOf(o) { return (o.bgInfo && o.bgInfo.theme) || 'hand'; }

  function photoRects(L, theme, b) {
    if (theme === 'grid8') return ((b && b.slots) || []).map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h, r: (b && b.slotRadius) || 0 }));
    if (theme === 'polaroid') {
      const C = L.polaroid.card;
      return L.polaroid.slots.map(s => ({ x: s.x + C.side, y: s.y + C.top, w: s.w - C.side * 2, h: s.h - C.top - C.bottom, r: 0 }));
    }
    if (theme === 'film') return L.film.slots.map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h, r: 0 }));
    return L.slots.map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h, r: L.photo.radius }));
  }

  // ---------------- 필름 정보 띠 (모든 판 공통, 판마다 모양만 다름) ----------------
  // 오른쪽 로고 자리는 비워 둔다.
  function drawInfoBar(ctx, L, o, theme) {
    const B = L.bars[theme], I = L.barInfo, info = (o.event && o.event.filmInfo) || {};
    ctx.save();
    if (B.rough) {
      roughRoundRectPath(ctx, B.x, B.y, B.w, B.h, 12, rng(77), 2.4);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = L.ink; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(B.x, B.y, B.w, B.h);
      if (o.bgInfo && o.bgInfo.cardLine) {
        ctx.strokeStyle = o.bgInfo.cardLine; ctx.lineWidth = 1.5;
        ctx.strokeRect(B.x + 0.75, B.y + 0.75, B.w - 1.5, B.h - 1.5);
      }
    }
    const midY = B.y + B.h / 2;
    const line = (text, x, y, size, weight, color) => {
      ctx.font = `${weight} ${size}px "PC-Sans", sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(text || '', x, y);
    };
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    line(info.exposure, B.x + B.padX, midY - 6, I.line1Size, 600, I.strong);
    // 날짜·시간 줄은 찍은 시각이라 사진마다 다름 → drawBarDate 에서 나중에 얹음
    ctx.font = `600 ${I.line1Size}px "PC-Sans", sans-serif`;
    const w1 = ctx.measureText(info.model || '').width;
    ctx.font = `400 ${I.line2Size}px "PC-Sans", sans-serif`;
    const w2 = ctx.measureText(info.lens || '').width;
    const textX = B.x + B.w - B.padX - Math.max(w1, w2);
    ctx.fillStyle = I.divider;
    ctx.fillRect(textX - I.dividerGap, midY - I.dividerH / 2, 1.5, I.dividerH);
    line(info.model, textX, midY - 6, I.line1Size, 600, I.strong);
    line(info.lens, textX, midY + I.line2Size + 4, I.line2Size, 400, I.weak);
    ctx.restore();
  }

  // 찍은 시각 → "Dec 27, 2026 at 6:52:09 PM" (기기 언어와 상관없이 같은 모양)
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function formatShotTime(d) {
    const p2 = n => String(n).padStart(2, '0');
    const h = d.getHours(), h12 = h % 12 === 0 ? 12 : h % 12;
    return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} at ${h12}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${h < 12 ? 'AM' : 'PM'}`;
  }

  function drawBarDate(ctx, L, o, theme) {
    const B = L.bars[theme], I = L.barInfo, info = (o.event && o.event.filmInfo) || {};
    const t = o.shotTime ? new Date(o.shotTime) : null;
    const text = t && !isNaN(t) ? formatShotTime(t) : (info.date || '');
    ctx.save();
    ctx.font = `400 ${I.line2Size}px "PC-Sans", sans-serif`;
    ctx.fillStyle = I.weak;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(text, B.x + B.padX, B.y + B.h / 2 + I.line2Size + 4);
    ctx.restore();
  }

  // ---------------- 고정 부분 (프레임 이미지로 저장되는 부분) ----------------
  function drawStatic(ctx, o) {
    const L = o.layout, theme = themeOf(o), b = o.bgInfo || {}, W = L.canvas.width, H = L.canvas.height;
    const rects = photoRects(L, theme);
    const title = (o.event && o.event.title) || 'Sweet Festival';
    if (theme === 'polaroid') {
      ctx.fillStyle = b.bg; ctx.fillRect(0, 0, W, H);
      L.polaroid.slots.forEach(s => {
        ctx.fillStyle = b.card; ctx.fillRect(s.x, s.y, s.w, s.h);
        if (b.cardLine) { ctx.strokeStyle = b.cardLine; ctx.lineWidth = 1.5; ctx.strokeRect(s.x + 0.75, s.y + 0.75, s.w - 1.5, s.h - 1.5); }
      });
      rects.forEach(r => { ctx.fillStyle = '#d9d6d0'; ctx.fillRect(r.x, r.y, r.w, r.h); });
      ctx.save();
      ctx.fillStyle = b.text; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.font = `italic 400 ${L.polaroid.title.size}px "PC-Serif", "Times New Roman", serif`;
      ctx.fillText(title, L.polaroid.title.right, L.polaroid.title.baseline);
      ctx.restore();
    } else if (theme === 'film') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, b.top); g.addColorStop(1, b.bottom);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      rects.forEach(r => { ctx.fillStyle = '#d9d6d0'; ctx.fillRect(r.x, r.y, r.w, r.h); });
      ctx.save();
      ctx.fillStyle = b.titleColor; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.font = `600 ${L.film.title.size}px "PC-Sans", sans-serif`;
      ctx.fillText(title, L.film.title.right, L.film.title.baseline);
      ctx.restore();
    } else {
      if (o.background) ctx.drawImage(o.background, 0, 0, W, H);
      const P = L.photo;
      rects.forEach((r, i) => {
        ctx.save();
        roundRectPath(ctx, r.x - P.border, r.y - P.border, r.w + P.border * 2, r.h + P.border * 2, P.radius + P.border);
        ctx.fillStyle = P.borderColor; ctx.fill();
        roundRectPath(ctx, r.x, r.y, r.w, r.h, P.radius);
        ctx.fillStyle = '#e8e2d8'; ctx.fill();
        roughRoundRectPath(ctx, r.x - P.border, r.y - P.border, r.w + P.border * 2, r.h + P.border * 2, P.radius + P.border, rng(11 + i), 2.4);
        ctx.strokeStyle = L.ink; ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.stroke();
        ctx.restore();
      });
      drawTitle(ctx, L, o.accent || b.accent, false);
      // 말씀 패널(글자는 사진마다 다르므로 나중에 얹음)
      const V = L.verseRect;
      ctx.save();
      roughRoundRectPath(ctx, V.x, V.y, V.w, V.h, V.radius, rng(99), 3);
      ctx.fillStyle = L.versePanel.fill; ctx.fill();
      ctx.strokeStyle = L.ink; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
      ctx.restore();
    }
    drawInfoBar(ctx, L, o, theme);
  }

  // ---------------- 좌상단 QR (글자 없이 QR만) ----------------
  function drawQR(ctx, L, o, theme) {
    const url = o.event && o.event.albumUrl ? String(o.event.albumUrl).trim() : '';
    if (!url || !global.PCQR) return null;
    const Q = (o.bgInfo && o.bgInfo.qr) || L.qr;   // 판마다 QR 자리를 따로 줄 수 있음 (8칸 판: 하단)
    const cells = q => Math.floor(Q.qrSize / q.size);
    let qr = null;
    // 오류 정정 M 이 기본. 링크가 길어 칸이 4px 미만이 되면 L 로 바꿔 칸을 키운다 (인쇄물 판독성 우선).
    try { qr = global.PCQR.encode(url, 'M'); } catch (e) { qr = null; }
    if (!qr || cells(qr) < 4) {
      try { const l = global.PCQR.encode(url, 'L'); if (!qr || cells(l) > cells(qr)) qr = l; } catch (e) { /* 너무 긴 링크 */ }
    }
    if (!qr) return null;
    ctx.save();
    if (theme === 'hand') {
      roughRoundRectPath(ctx, Q.x, Q.y, Q.size, Q.size, Q.radius, rng(55), 2.4);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = L.ink; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
    } else {
      roundRectPath(ctx, Q.x, Q.y, Q.size, Q.size, 3);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      if (o.bgInfo && o.bgInfo.cardLine) { ctx.strokeStyle = o.bgInfo.cardLine; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    const info = global.PCQR.draw(ctx, qr, Q.x + (Q.size - Q.qrSize) / 2, Q.y + (Q.size - Q.qrSize) / 2, Q.qrSize, 0);
    ctx.restore();
    return { version: qr.version, modulePx: info.modulePx, ecl: qr.ecl };
  }

  // ---------------- 바뀌는 부분 (사진·날짜·QR·말씀 글자) ----------------
  function drawDynamic(ctx, o) {
    const L = o.layout, theme = themeOf(o), b = o.bgInfo || {};
    if (theme === 'grid8') {   // 8칸 판: 찍은 8장 + QR 만 (말씀·날짜·필름 띠 없음)
      photoRects(L, theme, b).forEach((r, i) => {
        ctx.save();
        roundRectPath(ctx, r.x, r.y, r.w, r.h, r.r);
        ctx.clip();
        if (o.photos && o.photos[i]) drawCover(ctx, o.photos[i], r.x, r.y, r.w, r.h, b.focusY || 0.4);
        ctx.restore();
      });
      // 테두리·스티커 장식이 사진 위로 오도록, 사진 칸만 뚫린 프레임 그림을 한 번 더 얹음
      if (o.overlayImage) ctx.drawImage(o.overlayImage, 0, 0, L.canvas.width, L.canvas.height);
      return { qr: drawQR(ctx, L, o, theme) };
    }
    const rects = photoRects(L, theme);
    rects.forEach((r, i) => {
      ctx.save();
      roundRectPath(ctx, r.x, r.y, r.w, r.h, r.r);
      ctx.clip();
      if (o.photos && o.photos[i]) drawCover(ctx, o.photos[i], r.x, r.y, r.w, r.h);
      ctx.restore();
    });
    const dateStyle = theme === 'polaroid' ? 'digital' : o.dateStyle;   // 폴라로이드 판은 항상 디지털
    if (dateStyle) drawDate(ctx, L, o.event, dateStyle, rects[L.date.slot]);
    drawBarDate(ctx, L, o, theme);
    const qr = drawQR(ctx, L, o, theme);
    let info = {};
    if (o.verse) {
      const base = { rect: L.verseRect, panel: false };
      const style = theme === 'polaroid'
        ? { textColor: b.text, refColor: b.text, fontKo: 'PC-Batang', fontEn: 'PC-Serif', weight: b.verseWeight || 400,
            refFontKo: 'PC-Batang', refFontEn: 'PC-Serif', refWeight: b.verseWeight || 400, refSpacing: '3px', refFormat: x => `— ${x} —` }
        : theme === 'film'
          ? { textColor: b.text, refColor: '#6A6A70', fontKo: 'PC-Sans', fontEn: 'PC-Sans',
              refFontKo: 'PC-Sans', refFontEn: 'PC-Sans', refWeight: 400, refSpacing: '1px' }
          : {};
      info = drawVerse(ctx, L, o.verse, o.lang || 'ko', o.accent || b.accent, false, Object.assign(base, style));
    }
    return Object.assign({}, info, { qr });
  }

  /**
   * o: { layout, bgInfo(backgrounds.json 항목), frameImage(프레임 이미지, 있으면 고정 부분 대신 사용),
   *      background(손그림 원본 배경, 프레임 이미지 만들 때만), photos(필터 적용된 4장), verse, lang, accent,
   *      event(event.json), dateStyle('digital'|'script'|null), shotTime(찍은 시각 ms, 필름 정보 띠에 표시),
   *      staticOnly(프레임 이미지 생성용) }
   */
  function compose(ctx, o) {
    const L = o.layout;
    ctx.canvas.width = L.canvas.width;
    ctx.canvas.height = L.canvas.height;
    if (o.frameImage) ctx.drawImage(o.frameImage, 0, 0, L.canvas.width, L.canvas.height);
    else drawStatic(ctx, o);
    if (o.staticOnly) return {};
    return drawDynamic(ctx, o);
  }

  async function loadFonts(base) {
    const faces = [
      new FontFace('PC-Batang', `url(${base}GowunBatang-Regular.woff2)`, { weight: '400' }),
      new FontFace('PC-Batang', `url(${base}GowunBatang-Bold.woff2)`, { weight: '700' }),
      new FontFace('PC-Script', `url(${base}DancingScript-Bold.woff2)`, { weight: '700' }),
      new FontFace('PC-Serif', `url(${base}Tinos-Regular.woff2)`, { weight: '400' }),
      new FontFace('PC-Serif', `url(${base}Tinos-Italic.woff2)`, { weight: '400', style: 'italic' }),
      new FontFace('PC-Serif', `url(${base}Tinos-Bold.woff2)`, { weight: '700' }),
      new FontFace('PC-Sans', `url(${base}Pretendard-Regular.woff2)`, { weight: '400' }),
      new FontFace('PC-Sans', `url(${base}Pretendard-SemiBold.woff2)`, { weight: '600' }),
    ];
    await Promise.all(faces.map(f => f.load().then(ff => document.fonts.add(ff))));
  }

  global.PCFrame = { compose, loadFonts, balancedWrap };
})(typeof window !== 'undefined' ? window : globalThis);
