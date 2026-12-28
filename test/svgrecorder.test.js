const test = require('node:test');
const assert = require('node:assert');
const R = require('../src/shared/svgrecorder.js');

test('paths are recorded in transformed coordinates', () => {
  const c = R.create();
  c.translate(10, 5);
  c.scale(2, 2);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(3, 0); c.lineTo(3, 4); c.closePath();
  c.fillStyle = '#ff0000';
  c.fill();
  assert.match(c.toMarkup().body, /<path d="M10 5 L16 5 L16 13 Z" fill="#ff0000"\/>/);
});

test('rgba fills become fill plus fill-opacity, strokes scale their width', () => {
  const c = R.create();
  c.scale(3, 3);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(1, 1);
  c.fillStyle = 'rgba(10, 20, 30, 0.5)'; c.fill();
  c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke();
  const body = c.toMarkup().body;
  assert.match(body, /fill="rgb\(10,20,30\)" fill-opacity="0.5"/);
  assert.match(body, /stroke="#000" stroke-width="6"/);
});

test('save and restore keep the transform stack', () => {
  const c = R.create();
  c.save(); c.translate(100, 0); c.restore();
  c.beginPath(); c.moveTo(1, 1); c.lineTo(2, 2); c.fillStyle = '#111'; c.fill();
  assert.match(c.toMarkup().body, /d="M1 1 L2 2"/);
});

test('gradients are written as defs in user space', () => {
  const c = R.create();
  c.translate(5, 0);
  const g = c.createLinearGradient(0, 0, 0, 10);
  g.addColorStop(0, 'rgba(255, 0, 0, 1)'); g.addColorStop(1, '#00ff00');
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 10); c.lineTo(5, 10); c.closePath();
  c.fillStyle = g; c.fill();
  const m = c.toMarkup();
  assert.match(m.defs, /<linearGradient id="rg\d+" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="10" gradientTransform="matrix\(1 0 0 1 5 0\)">/);
  assert.match(m.defs, /stop-color="rgb\(255,0,0\)"/);
  assert.match(m.body, /fill="url\(#rg\d+\)"/);
});

test('fillRect and arcs produce closed shapes', () => {
  const c = R.create();
  c.fillStyle = '#abcdef'; c.fillRect(0, 0, 4, 2);
  c.beginPath(); c.arc(0, 0, 10, 0, Math.PI * 2); c.fill();
  const body = c.toMarkup().body;
  assert.match(body, /M0 0 L4 0 L4 2 L0 2 Z/);
  assert.ok((body.match(/L/g) || []).length > 20, 'arc sampled into segments');
});
