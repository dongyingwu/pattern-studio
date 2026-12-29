/* Shared CMYK model for all Pattern Studio modules.
 * Coated-paper ink cube approximation (FOGRA39 / SWOP-like) in sRGB, total ink limit 300%.
 * Works as a browser global (window.StudioCMYK) and as a Node module (tests). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioCMYK = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_TIC = 300;
  const CUBE = {
    w: [255, 255, 255], c: [0, 159, 218], m: [226, 0, 122], y: [255, 237, 0],
    cm: [49, 39, 131], cy: [0, 150, 64], my: [227, 6, 19], cmy: [35, 31, 32]
  };
  const K_INK = [20, 20, 22];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  function hexToRgb(hex) {
    let h = String(hex).trim().replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (isNaN(n)) return [128, 128, 128];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const h = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }

  /** CMYK (0..1) -> printed appearance in sRGB (0..255). */
  function cmykToRgb(c, m, y, k) {
    const oc = 1 - c, om = 1 - m, oy = 1 - y;
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const v = CUBE.w[i] * oc * om * oy + CUBE.c[i] * c * om * oy + CUBE.m[i] * oc * m * oy +
        CUBE.y[i] * oc * om * y + CUBE.cm[i] * c * m * oy + CUBE.cy[i] * c * om * y +
        CUBE.my[i] * oc * m * y + CUBE.cmy[i] * c * m * y;
      out[i] = Math.round(clamp(v * (1 - k) + v * (K_INK[i] / 255) * k, 0, 255));
    }
    return out;
  }
  const cmykToHex = (c, m, y, k) => rgbToHex(...cmykToRgb(c, m, y, k));

  /** Gray component replacement, then CMY scaling, so C+M+Y+K <= maxTic %. */
  function limitInk(c, m, y, k, maxTic = MAX_TIC) {
    let cc = clamp(c, 0, 1), mm = clamp(m, 0, 1), yy = clamp(y, 0, 1), kk = clamp(k, 0, 1);
    const max = maxTic / 100;
    const tic = cc + mm + yy + kk;
    if (tic <= max) return [cc, mm, yy, kk];
    const shift = Math.min(Math.min(cc, mm, yy), 1 - kk, (tic - max) / 2);
    cc -= shift; mm -= shift; yy -= shift; kk += shift;
    const remain = cc + mm + yy + kk - max;
    const cmy = cc + mm + yy;
    if (remain > 0 && cmy > 1e-6) {
      const keep = Math.max(0, (cmy - remain) / cmy);
      cc *= keep; mm *= keep; yy *= keep;
    }
    return [cc, mm, yy, kk];
  }

  /** Best CMYK (0..1) for an sRGB colour, by coordinate descent on the ink model. */
  function rgbToCmyk(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const k0 = 1 - Math.max(rn, gn, bn);
    const v = k0 >= 0.999 ? [0, 0, 0, k0] : [(1 - rn - k0) / (1 - k0), (1 - gn - k0) / (1 - k0), (1 - bn - k0) / (1 - k0), k0];
    const err = () => {
      const p = cmykToRgb(v[0], v[1], v[2], v[3]);
      return (p[0] - r) ** 2 * 0.3 + (p[1] - g) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11;
    };
    let best = err();
    for (const step of [0.24, 0.12, 0.06, 0.03, 0.015, 0.008]) {
      for (let it = 0, better = true; better && it < 4; it++) {
        better = false;
        for (let ch = 0; ch < 4; ch++) {
          for (const dir of [-1, 1]) {
            const old = v[ch];
            const next = clamp(old + dir * step, 0, 1);
            if (next === old) continue;
            v[ch] = next;
            const e = err();
            if (e < best) { best = e; better = true; } else v[ch] = old;
          }
        }
      }
    }
    return v;
  }

  /** Full report for a hex colour: CMYK %, total ink, gamut state and nearest safe colour. */
  function info(hex) {
    const [r, g, b] = hexToRgb(hex);
    const raw = rgbToCmyk(r, g, b);
    const p = cmykToRgb(...raw);
    const dist = Math.hypot((p[0] - r) * 0.55, (p[1] - g) * 0.77, (p[2] - b) * 0.33);
    const pct = raw.map((x) => Math.round(x * 100));
    const tic = pct[0] + pct[1] + pct[2] + pct[3];
    const outOfGamut = dist > 11.5;
    const highInk = tic > MAX_TIC;
    const safeRgb = cmykToRgb(...limitInk(...raw));
    return {
      hex: rgbToHex(r, g, b), c: pct[0], m: pct[1], y: pct[2], k: pct[3], tic,
      outOfGamut, highInk, safe: !outOfGamut && !highInk, safeHex: rgbToHex(...safeRgb)
    };
  }
  const safeHex = (hex) => { const i = info(hex); return i.safe ? i.hex : i.safeHex; };

  // ---- Pixel proofing through a 3D lookup table (17^3 grid, trilinear) ----
  const N = 17, STEP = 255 / (N - 1);
  let lut = null;
  function buildLut() {
    lut = new Float32Array(N * N * N * 3);
    let o = 0;
    for (let ri = 0; ri < N; ri++) for (let gi = 0; gi < N; gi++) for (let bi = 0; bi < N; bi++) {
      const p = cmykToRgb(...limitInk(...rgbToCmyk(ri * STEP, gi * STEP, bi * STEP)));
      lut[o++] = p[0]; lut[o++] = p[1]; lut[o++] = p[2];
    }
  }
  /** Replace each RGBA pixel in place with its printed (CMYK-safe) appearance. */
  function proofPixels(px) {
    if (!lut) buildLut();
    const at = (r, g, b, ch) => lut[((r * N + g) * N + b) * 3 + ch];
    for (let i = 0; i < px.length; i += 4) {
      const fr = px[i] / STEP, fg = px[i + 1] / STEP, fb = px[i + 2] / STEP;
      const r0 = Math.min(N - 2, fr | 0), g0 = Math.min(N - 2, fg | 0), b0 = Math.min(N - 2, fb | 0);
      const dr = fr - r0, dg = fg - g0, db = fb - b0;
      for (let ch = 0; ch < 3; ch++) {
        const c00 = at(r0, g0, b0, ch) * (1 - db) + at(r0, g0, b0 + 1, ch) * db;
        const c01 = at(r0, g0 + 1, b0, ch) * (1 - db) + at(r0, g0 + 1, b0 + 1, ch) * db;
        const c10 = at(r0 + 1, g0, b0, ch) * (1 - db) + at(r0 + 1, g0, b0 + 1, ch) * db;
        const c11 = at(r0 + 1, g0 + 1, b0, ch) * (1 - db) + at(r0 + 1, g0 + 1, b0 + 1, ch) * db;
        px[i + ch] = (c00 * (1 - dg) + c01 * dg) * (1 - dr) + (c10 * (1 - dg) + c11 * dg) * dr;
      }
    }
    return px;
  }
  /** Proof a canvas in place. */
  function proofCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    proofPixels(img.data);
    ctx.putImageData(img, 0, 0);
    return canvas;
  }
  /** Rewrite every #rgb / #rrggbb colour in SVG text to its CMYK-safe equivalent (leaving #id refs untouched). */
  function proofSvgColors(svg) {
    const memo = new Map();
    return svg.replace(/(url\(\s*['"]?#[0-9a-fA-F]+\b['"]?\s*\)|(?:href|xlink:href)\s*=\s*['"]#[0-9a-fA-F]+\b['"])|(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b)/gi, (full, ref, hex) => {
      if (ref) return ref;
      const key = hex.toLowerCase();
      if (!memo.has(key)) memo.set(key, safeHex(key));
      return memo.get(key);
    });
  }

  return { MAX_TIC, hexToRgb, rgbToHex, cmykToRgb, cmykToHex, rgbToCmyk, limitInk, info, safeHex, proofPixels, proofCanvas, proofSvgColors };
});
