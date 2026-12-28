/* A Canvas 2D look-alike that records drawing as SVG, so canvas drawing code can export vectors.
 * Supports the subset the kaleidoscope and marbling tools use: transforms, save/restore, paths
 * (lines, quadratic and cubic curves, arcs, ellipses, rects), fill, stroke, fillRect, colours with alpha,
 * linear and radial gradients. Shadows and composite modes are accepted and ignored.
 * StudioSvgRecorder.create() -> ctx; ctx.toMarkup() -> { defs, body }. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioSvgRecorder = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const fmt = (v) => String(Math.round(v * 100) / 100);
  let gradSeq = 0;

  // 'rgba(r, g, b, a)' -> ['rgb(r,g,b)', a]; other colours pass through with alpha 1.
  function splitColor(c) {
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(String(c).trim());
    if (!m) return [String(c), 1];
    return [`rgb(${Math.round(m[1])},${Math.round(m[2])},${Math.round(m[3])})`, m[4] === undefined ? 1 : parseFloat(m[4])];
  }

  function create() {
    let M = [1, 0, 0, 1, 0, 0]; // a b c d e f
    const stack = [];
    const defs = [];
    const body = [];
    let d = '';
    let cur = null; // current point in user space, for arcs that continue a path
    const style = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1 };

    const tp = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
    const mul = (n) => {
      const [a, b, c, dd, e, f] = M;
      M = [a * n[0] + c * n[1], b * n[0] + dd * n[1], a * n[2] + c * n[3], b * n[2] + dd * n[3], a * n[4] + c * n[5] + e, b * n[4] + dd * n[5] + f];
    };
    const scaleOf = () => Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));
    const P = (x, y) => { const [X, Y] = tp(x, y); return `${fmt(X)} ${fmt(Y)}`; };

    function paint(style0) {
      if (style0 && style0.__gradient) return [`url(#${style0.__gradient(M)})`, 1];
      return splitColor(style0);
    }

    function gradient(kind, args) {
      const stops = [];
      return {
        addColorStop(o, c) { stops.push([o, c]); },
        __gradient(m) {
          const id = `rg${++gradSeq}`;
          const s = stops.map(([o, c]) => { const [col, a] = splitColor(c); return `<stop offset="${fmt(o)}" stop-color="${col}"${a < 1 ? ` stop-opacity="${fmt(a)}"` : ''}/>`; }).join('');
          const tf = `gradientTransform="matrix(${m.map(fmt).join(' ')})"`;
          if (kind === 'linear') {
            const [x1, y1, x2, y2] = args;
            defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" ${tf}>${s}</linearGradient>`);
          } else {
            const [x0, y0, r0, x1, y1, r1] = args;
            defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" fx="${fmt(x0)}" fy="${fmt(y0)}" fr="${fmt(r0)}" cx="${fmt(x1)}" cy="${fmt(y1)}" r="${fmt(r1)}" ${tf}>${s}</radialGradient>`);
          }
          return id;
        }
      };
    }

    function ellipsePath(x, y, rx, ry, rot, a0, a1, ccw) {
      let sweep = a1 - a0;
      if (!ccw && sweep < 0) sweep += Math.PI * 2;
      if (ccw && sweep > 0) sweep -= Math.PI * 2;
      if (Math.abs(sweep) >= Math.PI * 2 - 1e-9) sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
      const n = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
      const cr = Math.cos(rot), sr = Math.sin(rot);
      for (let i = 0; i <= n; i++) {
        const a = a0 + (sweep * i) / n;
        const ex = rx * Math.cos(a), ey = ry * Math.sin(a);
        const px = x + ex * cr - ey * sr, py = y + ex * sr + ey * cr;
        d += `${d && (i > 0 || cur) ? ' L' : (d ? ' M' : 'M')}${P(px, py)}`;
        cur = [px, py];
      }
    }

    const ctx = {
      get fillStyle() { return style.fillStyle; }, set fillStyle(v) { style.fillStyle = v; },
      get strokeStyle() { return style.strokeStyle; }, set strokeStyle(v) { style.strokeStyle = v; },
      get lineWidth() { return style.lineWidth; }, set lineWidth(v) { style.lineWidth = v; },
      get globalAlpha() { return style.globalAlpha; }, set globalAlpha(v) { style.globalAlpha = v; },
      shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      globalCompositeOperation: 'source-over', lineCap: 'butt', lineJoin: 'miter',
      save() { stack.push([M.slice(), { ...style }]); },
      restore() { const s = stack.pop(); if (s) { M = s[0]; Object.assign(style, s[1]); } },
      translate(x, y) { mul([1, 0, 0, 1, x, y]); },
      scale(x, y) { mul([x, 0, 0, y, 0, 0]); },
      rotate(a) { const c = Math.cos(a), s = Math.sin(a); mul([c, s, -s, c, 0, 0]); },
      beginPath() { d = ''; cur = null; },
      moveTo(x, y) { d += `${d ? ' ' : ''}M${P(x, y)}`; cur = [x, y]; },
      lineTo(x, y) { d += cur ? ` L${P(x, y)}` : `M${P(x, y)}`; cur = [x, y]; },
      quadraticCurveTo(cx, cy, x, y) { d += ` Q${P(cx, cy)} ${P(x, y)}`; cur = [x, y]; },
      bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { d += ` C${P(c1x, c1y)} ${P(c2x, c2y)} ${P(x, y)}`; cur = [x, y]; },
      arc(x, y, r, a0, a1, ccw) { ellipsePath(x, y, r, r, 0, a0, a1, ccw); },
      ellipse(x, y, rx, ry, rot, a0, a1, ccw) { ellipsePath(x, y, rx, ry, rot, a0, a1, ccw); },
      rect(x, y, w, h) { d += `${d ? ' ' : ''}M${P(x, y)} L${P(x + w, y)} L${P(x + w, y + h)} L${P(x, y + h)} Z`; cur = null; },
      closePath() { if (d) d += ' Z'; },
      fill() {
        if (!d) return;
        const [col, a] = paint(style.fillStyle);
        const op = a * style.globalAlpha;
        body.push(`<path d="${d}" fill="${col}"${op < 1 ? ` fill-opacity="${fmt(op)}"` : ''}/>`);
      },
      stroke() {
        if (!d) return;
        const [col, a] = paint(style.strokeStyle);
        const op = a * style.globalAlpha;
        body.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="${fmt(style.lineWidth * scaleOf())}"${op < 1 ? ` stroke-opacity="${fmt(op)}"` : ''} stroke-linecap="round" stroke-linejoin="round"/>`);
      },
      fillRect(x, y, w, h) { const keep = d; d = ''; ctx.rect(x, y, w, h); ctx.fill(); d = keep; },
      clearRect() {},
      createLinearGradient(...a) { return gradient('linear', a); },
      createRadialGradient(...a) { return gradient('radial', a); },
      /** Raw SVG markup placed with the current transform (used for vector elements). */
      drawMarkup(markup) { body.push(`<g transform="matrix(${M.map(fmt).join(' ')})">${markup}</g>`); },
      addDef(markup) { defs.push(markup); },
      toMarkup() { return { defs: defs.join(''), body: body.join('') }; }
    };
    return ctx;
  }

  return { create };
});
