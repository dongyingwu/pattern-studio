const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/shared/cmyk.js');

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('no ink is paper white, full K is near black', () => {
  assert.deepStrictEqual(C.cmykToRgb(0, 0, 0, 0), [255, 255, 255]);
  const k = C.cmykToRgb(0, 0, 0, 1);
  assert.ok(Math.max(...k) < 40, `K=100% gives ${k}`);
});

test('hex -> cmyk -> hex round trip stays close for an in-gamut colour', () => {
  const info = C.info('#7a9e8c');
  assert.ok(info.safe, 'earth green is print safe');
  const back = C.hexToRgb(C.cmykToHex(info.c / 100, info.m / 100, info.y / 100, info.k / 100));
  assert.ok(dist(back, C.hexToRgb('#7a9e8c')) < 14, `round trip drift ${back}`);
});

test('screen green is out of gamut and its safe colour is safe', () => {
  const info = C.info('#00ff00');
  assert.strictEqual(info.safe, false);
  assert.notStrictEqual(info.safeHex, '#00ff00');
  assert.strictEqual(C.info(info.safeHex).safe, true);
  assert.strictEqual(C.safeHex('#00ff00'), info.safeHex);
});

test('total ink is limited to 300%', () => {
  const [c, m, y, k] = C.limitInk(1, 1, 1, 1);
  assert.ok(c + m + y + k <= 3.0001);
});

test('proofPixels moves out-of-gamut pixels and keeps alpha', () => {
  const px = new Uint8ClampedArray([0, 255, 0, 200, 122, 158, 140, 255]);
  C.proofPixels(px);
  assert.strictEqual(px[3], 200);
  const safeGreen = C.hexToRgb(C.safeHex('#00ff00'));
  assert.ok(dist([px[0], px[1], px[2]], safeGreen) < 12, `green proofed to ${px.slice(0, 3)}`);
  assert.ok(dist([px[4], px[5], px[6]], [122, 158, 140]) < 12, 'in-gamut colour barely moves');
});

test('proofSvgColors rewrites unsafe hex colours only', () => {
  const svg = '<rect fill="#00ff00"/><circle fill="#7a9e8c" stroke="#00FF00"/>';
  const out = C.proofSvgColors(svg);
  const safe = C.safeHex('#00ff00');
  assert.ok(out.includes(`fill="${safe}"`));
  assert.ok(out.includes('fill="#7a9e8c"'));
  assert.ok(out.includes(`stroke="${safe}"`));
});
