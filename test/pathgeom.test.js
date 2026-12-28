const test = require('node:test');
const assert = require('node:assert');
const PG = require('../src/shared/pathgeom.js');

const area = (ring) => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

test('sharp nodes draw straight lines, smooth nodes draw curves', () => {
  const sharp = { w: 10, h: 10, bw: 10, bh: 10, closed: true, pts: [[-5, -5, 1], [5, -5, 1], [5, 5, 1]] };
  assert.strictEqual(PG.pathD(sharp), 'M-5 -5 C-5 -5 5 -5 5 -5 C5 -5 5 5 5 5 C5 5 -5 -5 -5 -5 Z');
  const smooth = { ...sharp, pts: sharp.pts.map(([x, y]) => [x, y]) };
  assert.notStrictEqual(PG.pathD(smooth), PG.pathD(sharp));
});

test('path points scale with the object box', () => {
  const o = { w: 20, h: 10, bw: 10, bh: 10, pts: [[5, 5, 1]] };
  assert.deepStrictEqual(PG.scaledPoints(o), [[10, 5, 1]]);
});

test('shapes convert to closed paths with the right corners', () => {
  const hex = PG.shapeToPath({ type: 'polygon', w: 40, h: 20, sides: 6 });
  assert.ok(hex.pts.every((p) => p[2] === 1));
  assert.ok(hex.closed);
  const ell = PG.shapeToPath({ type: 'circle', w: 40, h: 20 });
  assert.strictEqual(ell.pts.length, 8);
  assert.ok(ell.pts.every((p) => !p[2]));
  assert.strictEqual(PG.shapeToPath({ type: 'star', w: 40, h: 40, sides: 5, inner: 0.5 }).pts.length, 10);
  assert.strictEqual(PG.shapeToPath({ type: 'polygon', w: 40, h: 40, sides: 7 }).pts.length, 7);
  assert.strictEqual(PG.shapeToPath({ type: 'diamond', w: 40, h: 40 }), null);
});

test('simplify keeps corners and drops collinear points', () => {
  const line = [[0, 0], [1, 0.01], [2, 0], [3, 0], [3, 3]];
  assert.deepStrictEqual(PG.simplify(line, 0.1), [[0, 0], [3, 0], [3, 3]]);
});

test('boolean ops on two squares', () => {
  const a = [[[0, 0], [10, 0], [10, 10], [0, 10]]];
  const b = [[[5, 0], [15, 0], [15, 10], [5, 10]]];
  const ringArea = (mp) => mp.reduce((s, poly) => s + area(poly[0]) - poly.slice(1).reduce((h, r) => h + area(r), 0), 0);
  assert.ok(Math.abs(ringArea(PG.boolean('union', [a, b])) - 150) < 1e-6);
  assert.ok(Math.abs(ringArea(PG.boolean('subtract', [a, b])) - 50) < 1e-6);
  assert.ok(Math.abs(ringArea(PG.boolean('intersect', [a, b])) - 50) < 1e-6);
});

test('boolean result becomes a path object with holes as extra rings', () => {
  const outer = [[[0, 0], [30, 0], [30, 30], [0, 30]]];
  const inner = [[[10, 10], [20, 10], [20, 20], [10, 20]]];
  const res = PG.boolean('subtract', [outer, inner]);
  const o = PG.multiPolygonToPath(res);
  assert.strictEqual(o.x, 15); assert.strictEqual(o.y, 15);
  assert.strictEqual(o.w, 30); assert.strictEqual(o.h, 30);
  assert.strictEqual(o.rings.length, 1);
  assert.ok(o.closed);
  assert.match(PG.pathD(o), /Z M/);
});

test('nearestOnPath finds points on the drawn curve, not the chord', () => {
  // Smooth closed path through four points of a circle of radius 10.
  const o = { w: 20, h: 20, bw: 20, bh: 20, closed: true, pts: [[0, -10], [10, 0], [0, 10], [-10, 0]] };
  const hit = PG.nearestOnPath(o, 7.07, -7.07); // on the circle, about 2.9 from the straight chord
  assert.ok(hit.d < 1.5, `distance to curve ${hit.d}`);
  assert.strictEqual(hit.i, 0);
  const sharp = { ...o, pts: o.pts.map(([x, y]) => [x, y, 1]) };
  assert.ok(PG.nearestOnPath(sharp, 5, -5).d < 0.01, 'sharp nodes give straight segments');
});

test('markCorners flags sharp turns and leaves gentle curves smooth', () => {
  // A square with a slightly bent top edge: 4 corners plus one gentle mid-point.
  const pts = [[0, 0], [5, -0.3], [10, 0], [10, 10], [0, 10]];
  const marked = PG.markCorners(pts, true, 35);
  assert.deepStrictEqual(marked.map((p) => !!p[2]), [true, false, true, true, true]);
  // Open path: the two ends are always sharp.
  const open = PG.markCorners([[0, 0], [5, 1], [10, 0]], false, 35);
  assert.deepStrictEqual(open.map((p) => !!p[2]), [true, false, true]);
});

test('simplifyRing is exported for closed outlines', () => {
  const ring = [[0, 0], [5, 0.01], [10, 0], [10, 10], [0, 10]];
  assert.strictEqual(PG.simplifyRing(ring, 0.1).length, 4);
});
