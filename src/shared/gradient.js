/* Gradient fills for vector objects: { fillType: 'solid'|'linear'|'radial', fill, fill2, gradAngle, gradLine?, gradEllipse?, stops? }.
 * stops = [{ offset 0..1, color, opacity? (0..1, default 1) }] adds inner colours; fill and fill2 stay the first and last colour.
 * gradLine = { x1, y1, x2, y2 } (in objectBoundingBox units) overrides the default linear angle when dragged on canvas.
 * gradEllipse = { cx, cy, rx, ry, angle } (cx,cy in [-0.5..0.5], rx,ry as fractions of w,h, angle in degrees) defines an elliptical gradient. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioGradient = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const isGrad = (o) => o.fillType === 'linear' || o.fillType === 'radial';
  const gradientId = (o) => `sg-${o.id}`;
  const fillValue = (o) => (isGrad(o) ? `url(#${gradientId(o)})` : o.fill);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const round = (v) => Math.round(v * 1000) / 1000;
  const stopOpacity = (s) => (s && s.opacity != null && !isNaN(s.opacity) ? clamp01(+s.opacity) : 1);
  const stopsOf = (o) => (o.stops && o.stops.length >= 2
    ? [...o.stops].sort((a, b) => a.offset - b.offset)
    : [
        { offset: 0, color: o.fill, ...(o.fillOpacity != null && o.fillOpacity < 100 ? { opacity: clamp01(o.fillOpacity / 100) } : {}) },
        { offset: 1, color: o.fill2 || '#ffffff', ...(o.fillOpacity != null && o.fillOpacity < 100 ? { opacity: clamp01(o.fillOpacity / 100) } : {}) }
      ]);
  const stops = (o) => stopsOf(o).map((s) => {
    const op = stopOpacity(s);
    const opAttr = op < 1 ? ` stop-opacity="${round(op)}"` : '';
    return `<stop offset="${round(s.offset)}" stop-color="${s.color}"${opAttr}/>`;
  }).join('');

  const toRgb = (hex) => {
    let h = String(hex || '#000000').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (isNaN(n)) return [0, 0, 0];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  /** Colour at position t (0..1) along sorted or unsorted stops. */
  function colorAt(list, t) {
    const s = [...list].sort((a, b) => a.offset - b.offset);
    if (t <= s[0].offset) return s[0].color;
    if (t >= s[s.length - 1].offset) return s[s.length - 1].color;
    let i = 0;
    while (t > s[i + 1].offset) i++;
    const k = (t - s[i].offset) / ((s[i + 1].offset - s[i].offset) || 1);
    const a = toRgb(s[i].color), b = toRgb(s[i + 1].color);
    return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, '0')).join('');
  }
  /** Opacity (0..1) at position t (0..1) along sorted or unsorted stops. */
  function opacityAt(list, t) {
    const s = [...list].sort((a, b) => a.offset - b.offset);
    if (t <= s[0].offset) return stopOpacity(s[0]);
    if (t >= s[s.length - 1].offset) return stopOpacity(s[s.length - 1]);
    let i = 0;
    while (t > s[i + 1].offset) i++;
    const k = (t - s[i].offset) / ((s[i + 1].offset - s[i].offset) || 1);
    return round(stopOpacity(s[i]) + (stopOpacity(s[i + 1]) - stopOpacity(s[i])) * k);
  }
  /** CSS colour string respecting opacity (0..1). */
  function cssColor(hex, opacity = 1) {
    const op = clamp01(+opacity);
    if (op >= 0.999) return hex;
    const [r, g, b] = toRgb(hex);
    return `rgba(${r},${g},${b},${round(op)})`;
  }
  /** Gradient endpoints in objectBoundingBox units ({ x1, y1, x2, y2 }). */
  function lineOf(o) {
    if (o.gradLine && ['x1', 'y1', 'x2', 'y2'].every((k) => typeof o.gradLine[k] === 'number' && !isNaN(o.gradLine[k]))) {
      return { x1: o.gradLine.x1, y1: o.gradLine.y1, x2: o.gradLine.x2, y2: o.gradLine.y2 };
    }
    const rad = ((o.gradAngle || 0) * Math.PI) / 180;
    if (o.fillType === 'radial') {
      const r = 0.6;
      return { x1: 0.5, y1: 0.5, x2: 0.5 + r * Math.cos(rad), y2: 0.5 + r * Math.sin(rad) };
    }
    return {
      x1: 0.5 - 0.5 * Math.cos(rad), y1: 0.5 - 0.5 * Math.sin(rad),
      x2: 0.5 + 0.5 * Math.cos(rad), y2: 0.5 + 0.5 * Math.sin(rad)
    };
  }

  /** Elliptical gradient parameters ({ cx, cy, rx, ry, angle }). */
  function ellipseOf(o) {
    if (o.gradEllipse && ['cx', 'cy', 'rx', 'ry'].every((k) => typeof o.gradEllipse[k] === 'number' && !isNaN(o.gradEllipse[k]))) {
      return { cx: o.gradEllipse.cx, cy: o.gradEllipse.cy, rx: Math.max(0.02, o.gradEllipse.rx), ry: Math.max(0.02, o.gradEllipse.ry), angle: o.gradEllipse.angle || 0 };
    }
    if (o.gradLine && ['x1', 'y1', 'x2', 'y2'].every((k) => typeof o.gradLine[k] === 'number' && !isNaN(o.gradLine[k]))) {
      const r = Math.max(0.02, Math.hypot(o.gradLine.x2 - o.gradLine.x1, o.gradLine.y2 - o.gradLine.y1));
      const angle = Math.round(((Math.atan2(o.gradLine.y2 - o.gradLine.y1, o.gradLine.x2 - o.gradLine.x1) * 180) / Math.PI + 360) % 360);
      return { cx: o.gradLine.x1 - 0.5, cy: o.gradLine.y1 - 0.5, rx: r, ry: r, angle };
    }
    return { cx: 0, cy: 0, rx: 0.6, ry: 0.4, angle: o.gradAngle || 0 };
  }

  function gradientDefs(o) {
    if (!isGrad(o)) return '';
    const id = gradientId(o);
    if (o.fillType === 'radial') {
      if (o.gradEllipse) {
        const e = ellipseOf(o);
        const w = Math.max(1, o.w || 1), h = Math.max(1, o.h || 1);
        const cx = e.cx * w, cy = e.cy * h, rx = Math.max(1, e.rx * w), ry = Math.max(1, e.ry * h);
        const ang = Math.round(e.angle || 0);
        return `<defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${round(cx)} ${round(cy)}) rotate(${ang}) scale(${round(rx)} ${round(ry)})">${stops(o)}</radialGradient></defs>`;
      }
      if (o.gradLine) {
        const g = lineOf(o);
        const r = Math.max(0.01, Math.hypot(g.x2 - g.x1, g.y2 - g.y1));
        return `<defs><radialGradient id="${id}" cx="${round(g.x1)}" cy="${round(g.y1)}" r="${round(r)}">${stops(o)}</radialGradient></defs>`;
      }
      return `<defs><radialGradient id="${id}" cx="0.5" cy="0.5" r="0.6">${stops(o)}</radialGradient></defs>`;
    }
    if (o.gradLine) {
      const g = lineOf(o);
      return `<defs><linearGradient id="${id}" x1="${round(g.x1)}" y1="${round(g.y1)}" x2="${round(g.x2)}" y2="${round(g.y2)}">${stops(o)}</linearGradient></defs>`;
    }
    const a = Math.round(o.gradAngle || 0);
    return `<defs><linearGradient id="${id}" x1="0" y1="0.5" x2="1" y2="0.5" gradientTransform="rotate(${a} 0.5 0.5)">${stops(o)}</linearGradient></defs>`;
  }

  const colors = (o) => (isGrad(o) ? stopsOf(o).map((s) => s.color) : [o.fill]);

  return { isGrad, gradientId, fillValue, gradientDefs, colors, stopsOf, stopOpacity, colorAt, opacityAt, cssColor, lineOf, ellipseOf };
});
