/* Gradient fills for vector objects: { fillType: 'solid'|'linear'|'radial', fill, fill2, gradAngle, stops? }.
 * stops = [{ offset 0..1, color }] adds inner colours; fill and fill2 stay the first and last colour.
 * Gradients use objectBoundingBox units, so the same def renders the same wherever the object is reused. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioGradient = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const isGrad = (o) => o.fillType === 'linear' || o.fillType === 'radial';
  const gradientId = (o) => `sg-${o.id}`;
  const fillValue = (o) => (isGrad(o) ? `url(#${gradientId(o)})` : o.fill);
  const stopsOf = (o) => (o.stops && o.stops.length >= 2
    ? [...o.stops].sort((a, b) => a.offset - b.offset)
    : [{ offset: 0, color: o.fill }, { offset: 1, color: o.fill2 || '#ffffff' }]);
  const round = (v) => Math.round(v * 1000) / 1000;
  const stops = (o) => stopsOf(o).map((s) => `<stop offset="${round(s.offset)}" stop-color="${s.color}"/>`).join('');

  const toRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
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

  function gradientDefs(o) {
    if (!isGrad(o)) return '';
    const id = gradientId(o);
    if (o.fillType === 'radial') {
      return `<defs><radialGradient id="${id}" cx="0.5" cy="0.5" r="0.6">${stops(o)}</radialGradient></defs>`;
    }
    const a = Math.round(o.gradAngle || 0);
    return `<defs><linearGradient id="${id}" x1="0" y1="0.5" x2="1" y2="0.5" gradientTransform="rotate(${a} 0.5 0.5)">${stops(o)}</linearGradient></defs>`;
  }

  const colors = (o) => (isGrad(o) ? stopsOf(o).map((s) => s.color) : [o.fill]);

  return { isGrad, gradientId, fillValue, gradientDefs, colors, stopsOf, colorAt };
});
