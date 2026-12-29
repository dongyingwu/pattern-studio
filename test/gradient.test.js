const test = require('node:test');
const assert = require('node:assert');
const G = require('../src/shared/gradient.js');

test('solid fill keeps the plain colour and adds no defs', () => {
  const o = { id: 3, fill: '#ff0000', fillType: 'solid' };
  assert.strictEqual(G.fillValue(o), '#ff0000');
  assert.strictEqual(G.gradientDefs(o), '');
});

test('linear gradient references a def with both colours and the angle', () => {
  const o = { id: 7, fill: '#ff0000', fill2: '#0000ff', fillType: 'linear', gradAngle: 90 };
  const id = G.gradientId(o);
  assert.strictEqual(G.fillValue(o), `url(#${id})`);
  const defs = G.gradientDefs(o);
  assert.match(defs, new RegExp(`<linearGradient id="${id}"`));
  assert.match(defs, /stop-color="#ff0000"/);
  assert.match(defs, /stop-color="#0000ff"/);
  assert.match(defs, /rotate\(90 0\.5 0\.5\)/);
});

test('radial gradient uses radialGradient', () => {
  const o = { id: 9, fill: '#111111', fill2: '#eeeeee', fillType: 'radial' };
  assert.match(G.gradientDefs(o), /<radialGradient id="sg-9"/);
});

test('gradient colours collected for CMYK checks', () => {
  assert.deepStrictEqual(G.colors({ fill: '#aa0000', fill2: '#00aa00', fillType: 'linear' }), ['#aa0000', '#00aa00']);
  assert.deepStrictEqual(G.colors({ fill: '#aa0000', fill2: '#00aa00', fillType: 'solid' }), ['#aa0000']);
});

test('extra colour stops are written in order', () => {
  const o = { id: 4, fillType: 'linear', fill: '#000000', fill2: '#ffffff',
    stops: [{ offset: 0, color: '#000000' }, { offset: 0.5, color: '#ff0000' }, { offset: 1, color: '#ffffff' }] };
  const defs = G.gradientDefs(o);
  assert.match(defs, /offset="0" stop-color="#000000".*offset="0.5" stop-color="#ff0000".*offset="1" stop-color="#ffffff"/);
  assert.deepStrictEqual(G.colors(o), ['#000000', '#ff0000', '#ffffff']);
});

test('colorAt interpolates between stops', () => {
  const stops = [{ offset: 0, color: '#000000' }, { offset: 1, color: '#ffffff' }];
  assert.strictEqual(G.colorAt(stops, 0.5), '#808080');
  assert.strictEqual(G.colorAt(stops, 0), '#000000');
  assert.strictEqual(G.colorAt([{ offset: 0.2, color: '#ff0000' }, { offset: 0.8, color: '#0000ff' }], 0.9), '#0000ff');
});

test('stop opacity is emitted only below 1 and interpolated by opacityAt', () => {
  const o = { id: 5, fillType: 'linear', fill: '#000000', fill2: '#ffffff',
    stops: [{ offset: 0, color: '#000000', opacity: 0.2 }, { offset: 1, color: '#ffffff', opacity: 1 }] };
  const defs = G.gradientDefs(o);
  assert.match(defs, /offset="0" stop-color="#000000" stop-opacity="0\.2"/);
  assert.match(defs, /offset="1" stop-color="#ffffff"\/>/);
  assert.strictEqual(G.opacityAt(o.stops, 0.5), 0.6);
  assert.strictEqual(G.cssColor('#ff0000', 0.5), 'rgba(255,0,0,0.5)');
  assert.strictEqual(G.cssColor('#ff0000', 1), '#ff0000');
});

test('gradLine overrides linear endpoints and radial centre/radius', () => {
  const lin = { id: 6, fillType: 'linear', fill: '#000000', fill2: '#ffffff', gradLine: { x1: 0.1, y1: 0.2, x2: 0.9, y2: 0.8 } };
  assert.match(G.gradientDefs(lin), /<linearGradient id="sg-6" x1="0\.1" y1="0\.2" x2="0\.9" y2="0\.8">/);
  const rad = { id: 8, fillType: 'radial', fill: '#000000', fill2: '#ffffff', gradLine: { x1: 0.3, y1: 0.4, x2: 0.7, y2: 0.4 } };
  assert.match(G.gradientDefs(rad), /<radialGradient id="sg-8" cx="0\.3" cy="0\.4" r="0\.4">/);
  assert.deepStrictEqual(G.lineOf({ fillType: 'linear', gradAngle: 0 }), { x1: 0, y1: 0.5, x2: 1, y2: 0.5 });
});

test('gradEllipse renders a rotated elliptical gradient in userSpaceOnUse', () => {
  const ell = { id: 12, w: 100, h: 50, fillType: 'radial', fill: '#ff0000', fill2: '#0000ff',
    gradEllipse: { cx: 0.1, cy: -0.2, rx: 0.6, ry: 0.4, angle: 30 } };
  const defs = G.gradientDefs(ell);
  assert.match(defs, /<radialGradient id="sg-12" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate\(10 -10\) rotate\(30\) scale\(60 20\)">/);
});
