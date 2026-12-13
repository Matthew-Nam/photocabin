/*
 * PhotoCabin v6 프레임 합성 (외부 라이브러리 없음, 앱·미리보기 공용)
 * 순서: 배경 → 사진 4칸(흰 테두리 + 손그림 외곽선) → 우상단 "Sweet Festival" → 하단 말씀 패널(한/영)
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

  function drawCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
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
    const P = L.versePanel, V = L.verseText, cfg = V[lang];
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

  function drawPhotos(ctx, L, photos, ink) {
    const B = L.photo;
    L.slots.forEach((s, i) => {
      ctx.save();
      roundRectPath(ctx, s.x - B.border, s.y - B.border, s.w + B.border * 2, s.h + B.border * 2, B.radius + B.border);
      ctx.fillStyle = B.borderColor;
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, s.x, s.y, s.w, s.h, B.radius);
      ctx.clip();
      if (photos && photos[i]) drawCover(ctx, photos[i], s.x, s.y, s.w, s.h);
      else { ctx.fillStyle = '#e8e2d8'; ctx.fillRect(s.x, s.y, s.w, s.h); }
      ctx.restore();
      ctx.save();
      roughRoundRectPath(ctx, s.x - B.border, s.y - B.border, s.w + B.border * 2, s.h + B.border * 2, B.radius + B.border, rng(11 + i), 2.4);
      ctx.strokeStyle = ink || L.ink;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    });
  }

  // ---------------- 좌상단 QR 스티커 (공유 앨범 안내 + 사진 번호) ----------------
  function drawQRSticker(ctx, L, ev, photoNo, dark, clean) {
    const Q = L.qr;
    const url = ev && ev.albumUrl ? String(ev.albumUrl).trim() : '';
    const noText = photoNo == null ? null
      : `${(ev && ev.numberPrefix) || 'No.'}${String(photoNo).padStart((ev && ev.numberDigits) || 4, '0')}`;
    if (!url && !noText) return null;
    let qr = null;
    if (url && global.PCQR) {
      // 오류 정정 M 이 기본. 링크가 길어 칸이 4px 미만이 되면 L 로 바꿔 칸을 키운다 (인쇄물 판독성 우선).
      const cells = q => Math.floor(Q.qrSize / q.size);
      try { qr = global.PCQR.encode(url, 'M'); } catch (e) { qr = null; }
      if (!qr || cells(qr) < 4) {
        try { const l = global.PCQR.encode(url, 'L'); if (!qr || cells(l) > cells(qr)) qr = l; } catch (e) { /* 너무 긴 링크 */ }
      }
    }
    const w = qr ? Q.w : Q.w - Q.qrSize - Q.pad;   // QR 없으면 번호만 담는 작은 스티커
    ctx.save();
    if (clean) {   // 폴라로이드 판: 반듯한 흰 카드 (흰 배경이면 가는 테두리)
      roundRectPath(ctx, Q.x, Q.y, w, Q.h, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (clean.line) { ctx.strokeStyle = clean.line; ctx.lineWidth = 1.5; ctx.stroke(); }
    } else {
      roughRoundRectPath(ctx, Q.x, Q.y, w, Q.h, Q.radius, rng(55), 2.4);
      ctx.fillStyle = '#ffffff';                        // QR 판독을 위해 순백 (여백 역할)
      ctx.fill();
      ctx.strokeStyle = dark ? L.dark.ink : L.ink;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    let info = null;
    if (qr) info = global.PCQR.draw(ctx, qr, Q.x + Q.pad, Q.y + (Q.h - Q.qrSize) / 2, Q.qrSize, 0);
    // 글자는 실제 그려진 QR 오른쪽에서 시작 (설정값과 실제 QR 폭 중 큰 쪽) → 글자가 QR을 덮는 일 방지
    const tx = qr ? Math.max(Q.textX, info.x + info.w + 12) : Q.x + 18;
    const tw = Q.x + w - tx - 12;
    ctx.fillStyle = clean ? '#101820' : '#4a3a2e';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${Q.textSize}px "PC-Batang", serif`;
    if (qr) {
      ctx.fillText(Q.line1, tx, Q.y + 44, tw);
      ctx.fillText(Q.line2, tx, Q.y + 44 + Q.textSize * 1.35, tw);
    } else {
      ctx.fillText('사진 번호', tx, Q.y + 52, tw);
    }
    if (noText) {
      ctx.font = clean ? `400 ${Q.noSize}px "PC-Serif", serif` : `700 ${Q.noSize}px "PC-Batang", serif`;
      ctx.fillStyle = clean ? '#101820' : '#8a5a3b';
      ctx.fillText(noText, tx, Q.y + Q.h - 26, tw);
    }
    ctx.restore();
    return info ? { version: qr.version, modulePx: info.modulePx, ecl: qr.ecl } : { version: null };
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
    const D = L.date, s = rect || L.slots[D.slot];
    const right = s.x + s.w - D.right, baseline = s.y + s.h - D.bottom;
    ctx.save();
    roundRectPath(ctx, s.x, s.y, s.w, s.h, L.photo.radius);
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

  // ---------------- 폴라로이드 판: 단색 배경 + 폴라로이드 카드 + 세리프 ----------------
  function polaroidPhotoRect(L, i) {
    const s = L.slots[i], C = L.polaroid.card;
    return { x: s.x + C.side, y: s.y + C.top, w: s.w - C.side * 2, h: s.h - C.top - C.bottom };
  }

  function spaced(ctx, px) { if ('letterSpacing' in ctx) ctx.letterSpacing = px; }

  function composePolaroid(ctx, o) {
    const L = o.layout, P = L.polaroid, b = o.bgInfo;
    ctx.fillStyle = b.bg;
    ctx.fillRect(0, 0, L.canvas.width, L.canvas.height);
    // 사진 카드 (흰 카드 + 아래쪽 넓은 여백)
    L.slots.forEach((s, i) => {
      ctx.save();
      ctx.fillStyle = b.card;
      ctx.fillRect(s.x, s.y, s.w, s.h);
      if (b.cardLine) { ctx.strokeStyle = b.cardLine; ctx.lineWidth = 1.5; ctx.strokeRect(s.x + 0.75, s.y + 0.75, s.w - 1.5, s.h - 1.5); }
      const r = polaroidPhotoRect(L, i);
      ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      if (o.photos && o.photos[i]) drawCover(ctx, o.photos[i], r.x, r.y, r.w, r.h);
      else { ctx.fillStyle = '#d9d6d0'; ctx.fillRect(r.x, r.y, r.w, r.h); }
      ctx.restore();
    });
    // 폴라로이드 판은 보정과 상관없이 항상 4번째 사진 우측 하단에 주황 디지털 날짜
    drawDate(ctx, L, o.event, 'digital', polaroidPhotoRect(L, L.date.slot));
    // 우상단: 행사 이름 (세리프)
    ctx.save();
    ctx.fillStyle = b.text;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `italic 400 ${P.title.size}px "PC-Serif", "Times New Roman", serif`;
    ctx.fillText((o.event && o.event.polaroidTitle) || 'Sweet Festival', P.title.right, P.title.baseline);
    ctx.restore();
    const qr = drawQRSticker(ctx, L, o.event, o.photoNo, false, { line: b.cardLine || null });
    const info = o.verse ? drawVerse(ctx, L, o.verse, o.lang || 'ko', b.text, false, {
      panel: false, textColor: b.text, refColor: b.text, fontKo: 'PC-Batang', fontEn: 'PC-Serif',
      weight: b.verseWeight || 400, refFontKo: 'PC-Batang', refFontEn: 'PC-Serif',
      refWeight: b.verseWeight || 400, refSpacing: '3px', refFormat: r => `— ${r} —`
    }) : {};
    return Object.assign({}, info, { qr });
  }

  /**
   * o: { layout, background, photos(필터 적용된 4장), verse, lang, accent, theme('dark'|'polaroid'|undefined), bgInfo,
   *      event(event.json), photoNo, dateStyle('digital'|'script'|null) }
   */
  function compose(ctx, o) {
    const L = o.layout;
    const dark = o.theme === 'dark';
    ctx.canvas.width = L.canvas.width;
    ctx.canvas.height = L.canvas.height;
    if (o.theme === 'polaroid' && o.bgInfo) return composePolaroid(ctx, o);
    if (o.background) ctx.drawImage(o.background, 0, 0, L.canvas.width, L.canvas.height);
    drawPhotos(ctx, L, o.photos, dark ? L.dark.ink : L.ink);
    if (o.dateStyle) drawDate(ctx, L, o.event, o.dateStyle);
    drawTitle(ctx, L, o.accent, dark);
    const qr = drawQRSticker(ctx, L, o.event, o.photoNo, dark);
    const info = o.verse ? drawVerse(ctx, L, o.verse, o.lang || 'ko', o.accent, dark) : {};
    return Object.assign({}, info, { qr });
  }

  async function loadFonts(base) {
    const faces = [
      new FontFace('PC-Batang', `url(${base}GowunBatang-Regular.woff2)`, { weight: '400' }),
      new FontFace('PC-Batang', `url(${base}GowunBatang-Bold.woff2)`, { weight: '700' }),
      new FontFace('PC-Script', `url(${base}DancingScript-Bold.woff2)`, { weight: '700' }),
      new FontFace('PC-Serif', `url(${base}Tinos-Regular.woff2)`, { weight: '400' }),
      new FontFace('PC-Serif', `url(${base}Tinos-Italic.woff2)`, { weight: '400', style: 'italic' }),
      new FontFace('PC-Serif', `url(${base}Tinos-Bold.woff2)`, { weight: '700' }),
    ];
    await Promise.all(faces.map(f => f.load().then(ff => document.fonts.add(ff))));
  }

  global.PCFrame = { compose, loadFonts, balancedWrap };
})(typeof window !== 'undefined' ? window : globalThis);
