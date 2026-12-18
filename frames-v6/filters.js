/*
 * PhotoCabin 보정 필터 (외부 라이브러리 없음). 사진 4칸에만 적용하고 프레임 배경에는 쓰지 않는다.
 * - PRESETS 값이 강도 100% 기준. 손님이 슬라이더로 0~150% 조절 → scaled(preset, k) 로 모든 값에 k 를 곱함
 * - v6.1: 이전 값(3~6%)은 차이가 거의 안 보여서 약 2.5배로 올림 (이전 값 ≈ 지금의 40%)
 * - 폴라로이드: 바랜 대비·들뜬 검정·그림자 청록/밝은 곳 따뜻함·비네트. 그레인은 인쇄 품질 때문에 0.
 * 노출·대비·검정·바램은 양 끝(0,1)을 고정하는 곡선이라 흰색·검정이 뭉개지는 클리핑이 생기지 않는다.
 *
 * applyPreset(canvas, preset, maskOptional) — maskOptional: 캔버스와 같은 크기의 Uint8Array(0~255) 가중치.
 *   얼굴 인식 피부 보정은 이번에 구현하지 않지만, 마스크를 넣으면 그 부분에만 적용되게 인터페이스를 열어 둠.
 */
(function (global) {
  'use strict';

  const PRESETS = {
    clear:    { id: 'clear',    name: '맑게',     exposure: 0.10, contrast: 0.14, saturation: 0.16, sharpen: 0.35 },
    warm:     { id: 'warm',     name: '따뜻하게', exposure: 0.06, temperature: 0.16, saturation: 0.08, glow: 0.30,
                splitHighlight: [0.02, 0.01, -0.02] },
    soft:     { id: 'soft',     name: '은은하게', exposure: 0.04, contrast: -0.12, blackLift: 0.07, saturation: -0.12,
                temperature: 0.04, glow: 0.20 },
    polaroid: { id: 'polaroid', name: '폴라로이드', exposure: 0.05, contrast: -0.18, blackLift: 0.12, fade: 0.07,
                saturation: -0.22, temperature: 0.10,
                splitShadow: [-0.02, 0.04, 0.06], splitHighlight: [0.06, 0.03, -0.04], vignette: 0.25 }
  };
  const ORDER = ['clear', 'warm', 'soft', 'polaroid'];

  /** 강도 k(0~1.5)를 곱한 복사본. 숫자·배열 값만 바꾸고 id·name 은 그대로. */
  function scaled(preset, k) {
    if (!preset) return null;
    const out = {};
    for (const key of Object.keys(preset)) {
      const v = preset[key];
      out[key] = typeof v === 'number' ? v * k : Array.isArray(v) ? v.map(x => x * k) : v;
    }
    return out;
  }

  function toneLUT(p) {
    const lut = new Float32Array(256);
    const e = p.exposure || 0, c = p.contrast || 0, lift = p.blackLift || 0, fade = p.fade || 0;
    const gamma = 1 / (1 + e * 1.6);
    for (let i = 0; i < 256; i++) {
      let v = i / 255;
      v = Math.pow(v, gamma);                                  // 노출: 중간톤만 밝게, 0·1 고정
      v = v - c * Math.sin(2 * Math.PI * v) / (2 * Math.PI);   // 대비: 끝점 고정 S곡선 (|c|<1 이면 단조)
      v = lift + v * (1 - lift - fade);                        // 검정 띄우기 / 흰색 살짝 바램
      lut[i] = v;
    }
    return lut;
  }

  function applyPreset(canvas, preset, mask) {
    if (!preset) return canvas;
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const src = mask ? new Uint8ClampedArray(d) : null;

    // 샤픈·소프트글로우용 블러 복사본 (캔버스 blur 필터 사용)
    let blurSmall = null, blurWide = null;
    const blurred = radius => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const bx = c.getContext('2d', { willReadFrequently: true });
      bx.filter = `blur(${radius}px)`;
      bx.drawImage(canvas, 0, 0);
      return bx.getImageData(0, 0, w, h).data;
    };
    if (preset.sharpen) blurSmall = blurred(Math.max(1, w / 900));
    if (preset.glow) blurWide = blurred(Math.max(3, w / 120));

    const lut = toneLUT(preset);
    const t = preset.temperature || 0, s = preset.saturation || 0;
    const sh = preset.splitShadow, hi = preset.splitHighlight;
    const vig = preset.vignette || 0;
    const sharp = preset.sharpen || 0, glow = preset.glow || 0;
    const cx = w / 2, cy = h / 2, rMax = Math.hypot(cx, cy);

    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        if (sharp) { // 언샤프 마스크: 원본 + 양 × (원본 − 블러)
          r += sharp * (r - blurSmall[i]); g += sharp * (g - blurSmall[i + 1]); b += sharp * (b - blurSmall[i + 2]);
        }
        if (glow) { // 소프트글로우: 블러 복사본을 낮은 불투명도로 섞되 밝은 쪽으로만 (screen)
          const gr = blurWide[i], gg = blurWide[i + 1], gb = blurWide[i + 2];
          r = r + glow * (255 - r) * gr / 255 * 0.6 - glow * 0.25 * (r - gr);
          g = g + glow * (255 - g) * gg / 255 * 0.6 - glow * 0.25 * (g - gg);
          b = b + glow * (255 - b) * gb / 255 * 0.6 - glow * 0.25 * (b - gb);
        }
        r = lut[r < 0 ? 0 : r > 255 ? 255 : r | 0];
        g = lut[g < 0 ? 0 : g > 255 ? 255 : g | 0];
        b = lut[b < 0 ? 0 : b > 255 ? 255 : b | 0];
        if (t) { r += t * 0.5 * (1 - r); b -= t * 0.5 * b; g += t * 0.12 * (1 - g); } // 색온도 (머리 공간 비례 → 클리핑 없음)
        const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (s) { r = Y + (r - Y) * (1 + s); g = Y + (g - Y) * (1 + s); b = Y + (b - Y) * (1 + s); }
        if (sh) { const k = (1 - Y) * (1 - Y); r += sh[0] * k; g += sh[1] * k; b += sh[2] * k; }
        if (hi) { const k = Y * Y; r += hi[0] * k; g += hi[1] * k; b += hi[2] * k; }
        if (vig) {
          const rr = Math.hypot(x - cx, y - cy) / rMax;
          const f = 1 - vig * Math.max(0, (rr - 0.45) / 0.55) ** 2;
          r *= f; g *= f; b *= f;
        }
        r *= 255; g *= 255; b *= 255;
        if (src) { const m = mask[y * w + x] / 255; r = src[i] + (r - src[i]) * m; g = src[i + 1] + (g - src[i + 1]) * m; b = src[i + 2] + (b - src[i + 2]) * m; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b; // Uint8ClampedArray 가 0~255 로 자름
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /** 이미지를 (필요하면 축소해서) 캔버스로 복사한 뒤 필터 적용. 미리보기는 maxW 를 작게, 최종본은 원본 크기. */
  function filteredCopy(image, preset, maxW) {
    const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height;
    const k = maxW && iw > maxW ? maxW / iw : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(iw * k); c.height = Math.round(ih * k);
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
    return preset ? applyPreset(c, preset) : c;
  }

  global.PCFilters = { PRESETS, ORDER, applyPreset, filteredCopy, toneLUT, scaled };
})(typeof window !== 'undefined' ? window : globalThis);
