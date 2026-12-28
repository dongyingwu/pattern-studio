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
