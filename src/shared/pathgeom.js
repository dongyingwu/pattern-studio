/* Path geometry for the vector tool.
 * A path object: { w, h, bw, bh, pts, closed, rings? }. pts are [x, y] or [x, y, 1] (1 = sharp corner),
 * relative to the object centre at reference size bw x bh; they scale with w x h.
 * rings holds extra closed rings (holes or separate parts) from shape operations. */
(function (root, factory) {
  const api = factory(root.polygonClipping || (typeof require === 'function' ? require('../vendor/polygon-clipping-0.15.7.umd.min.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioPathGeom = api;
})(typeof self !== 'undefined' ? self : this, function (clip) {
  const fmt = (v) => String(Math.round(v * 100) / 100);

  function scaledPoints(o, pts = o.pts) {
    const sx = o.w / (o.bw || o.w), sy = o.h / (o.bh || o.h);
    return pts.map(([x, y, k]) => (k ? [x * sx, y * sy, 1] : [x * sx, y * sy]));
  }

  // Catmull-Rom through the nodes as cubic Béziers; a sharp node pins its own control point.
  function ringD(P, closed) {
    const n = P.length;
    if (n < 2) return '';
    const at = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
    let d = `M${fmt(P[0][0])} ${fmt(P[0][1])}`;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      const c1 = p1[2] ? p1 : [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = p2[2] ? p2 : [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(p2[0])} ${fmt(p2[1])}`;
    }
    return d + (closed ? ' Z' : '');
  }

  // Control points of segment i, the same ones ringD draws.
  function segment(P, closed, i) {
    const n = P.length;
    const at = (k) => (closed ? P[(k + n) % n] : P[Math.max(0, Math.min(n - 1, k))]);
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const c1 = p1[2] ? p1 : [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = p2[2] ? p2 : [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    return [p1, c1, c2, p2];
  }

  /** Nearest point on the drawn main ring to (x, y), in scaled local space: { i (segment), d, p }. */
  function nearestOnPath(o, x, y) {
    const P = scaledPoints(o);
    const segs = o.closed ? P.length : P.length - 1;
    let best = { i: 0, d: Infinity, p: null };
    for (let i = 0; i < segs; i++) {
      const [a, b, c, e] = segment(P, !!o.closed, i);
      for (let k = 0; k <= 32; k++) {
        const t = k / 32, u = 1 - t;
        const px = u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * e[0];
        const py = u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * e[1];
        const d = Math.hypot(px - x, py - y);
        if (d < best.d) best = { i, d, p: [px, py] };
      }
    }
    return best;
  }

  function pathD(o) {
    let d = ringD(scaledPoints(o), !!o.closed);
    for (const r of o.rings || []) d += ' ' + ringD(scaledPoints(o, r), true);
    return d;
  }

  const regular = (rx, ry, n, inner) => {
    const total = inner ? n * 2 : n;
    return Array.from({ length: total }, (_, i) => {
      const a = -Math.PI / 2 + (i / total) * Math.PI * 2;
      const r = inner && i % 2 ? inner : 1;
      return [Math.cos(a) * rx * r, Math.sin(a) * ry * r, 1];
    });
  };

  /** Nodes for a basic shape, centred, at the shape's own size. Returns { pts, closed }. */
  function shapeToPath(o) {
    const hw = o.w / 2, hh = o.h / 2;
    let pts;
    if (o.type === 'circle') {
      pts = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4 - Math.PI / 2) * hw, Math.sin(i * Math.PI / 4 - Math.PI / 2) * hh]);
    } else if (o.type === 'polygon') pts = regular(hw, hh, Math.max(3, Math.round(o.sides || 6)));
    else if (o.type === 'star') pts = regular(hw, hh, Math.max(3, Math.round(o.sides || 5)), o.inner || 0.45);
    else return null;
    return { pts, closed: true };
  }

  /** Douglas-Peucker on an open polyline. */
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    let far = 0, idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / len;
      if (d > far) { far = d; idx = i; }
    }
    if (far <= tol) return [a, b];
    return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)];
  }

  /** Douglas-Peucker on a closed ring (no repeated end point): split at the point farthest from the start. */
  function simplifyRing(ring, tol) {
    let k = 0, far = -1;
    ring.forEach((p, i) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > far) { far = d; k = i; } });
    const left = simplify(ring.slice(0, k + 1), tol);
    const right = simplify([...ring.slice(k), ring[0]], tol);
    return [...left.slice(0, -1), ...right.slice(0, -1)];
  }

  /** Mark nodes where the outline turns by more than maxDeg as sharp ([x, y, 1]); open ends are always sharp. */
  function markCorners(pts, closed, maxDeg = 35) {
    const n = pts.length;
    return pts.map(([x, y], i) => {
      if (!closed && (i === 0 || i === n - 1)) return [x, y, 1];
      const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      const d1 = Math.atan2(y - a[1], x - a[0]), d2 = Math.atan2(b[1] - y, b[0] - x);
      let turn = Math.abs(d2 - d1) * 180 / Math.PI;
      if (turn > 180) turn = 360 - turn;
      return turn > maxDeg ? [x, y, 1] : [x, y];
    });
  }

  /** op: 'union' | 'subtract' | 'intersect'. Each operand is a polygon-clipping (Multi)Polygon in world space. */
  function boolean(op, operands) {
    const [first, ...rest] = operands;
    if (op === 'union') return clip.union(first, ...rest);
    if (op === 'subtract') return clip.difference(first, ...rest);
    return clip.intersection(first, ...rest);
  }

  /** World-space MultiPolygon -> path object geometry (x, y, w, h, bw, bh, pts, rings, closed). */
  function multiPolygonToPath(mp, tol = 0.35) {
    const rings = [];
    for (const poly of mp) for (const ring of poly) {
      const open = ring.slice(0, -1); // polygon-clipping repeats the first point at the end
      const s = simplifyRing(open, tol);
      if (s.length >= 3) rings.push(s);
    }
    const all = rings.flat();
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const x = (minX + maxX) / 2, y = (minY + maxY) / 2;
    const rel = rings.map((r) => r.map(([px, py]) => [px - x, py - y, 1]));
    const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
    return { x, y, w, h, bw: w, bh: h, pts: rel[0] || [], rings: rel.slice(1), closed: true };
  }

  return { scaledPoints, pathD, nearestOnPath, shapeToPath, simplify, simplifyRing, markCorners, boolean, multiPolygonToPath };
});
