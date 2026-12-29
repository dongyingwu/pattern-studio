const test = require('node:test');
const assert = require('node:assert');
const CB = require('../clipboard-svg.js');

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

test('decodes UTF-8 and UTF-16 clipboard buffers and strips trailing NULs', () => {
  assert.strictEqual(CB.decode(Buffer.from(SVG + '\0\0', 'utf8')), SVG);
  assert.strictEqual(CB.decode(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(SVG, 'utf16le')])), SVG);
  assert.strictEqual(CB.decode(Buffer.from(SVG, 'utf16le')), SVG);
});

test('prefers Inkscape, then standard SVG, then SVG text', () => {
  const store = { 'image/x-inkscape-svg': Buffer.from(SVG.replace('10"/>', '1"/>')), 'image/svg+xml': Buffer.from(SVG) };
  const read = (f) => store[f] || Buffer.alloc(0);
  assert.match(CB.readSvg(Object.keys(store), read, () => ''), /height="1"/);
  assert.strictEqual(CB.readSvg(['image/svg+xml'], read, () => ''), SVG);
  assert.strictEqual(CB.readSvg(['text/plain'], () => Buffer.alloc(0), () => `  ${SVG}\n`), SVG);
});

test('returns null when the clipboard holds no SVG', () => {
  assert.strictEqual(CB.readSvg(['text/plain'], () => Buffer.alloc(0), () => 'hello'), null);
  assert.strictEqual(CB.readSvg([], () => Buffer.alloc(0), () => ''), null);
});

test('accepts an XML header before the svg element', () => {
  const withHeader = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!-- Created with Inkscape -->\n${SVG}`;
  assert.strictEqual(CB.readSvg(['image/svg+xml'], () => Buffer.from(withHeader), () => ''), withHeader);
});

test('reads macOS SVG pasteboard UTIs', () => {
  const store = { 'public.svg-image': Buffer.from(SVG), 'org.inkscape.svg': Buffer.from(SVG.replace('10"/>', '2"/>')) };
  const read = (f) => store[f] || Buffer.alloc(0);
  assert.strictEqual(CB.readSvg(['public.svg-image'], read, () => ''), SVG);
  assert.match(CB.readSvg(Object.keys(store), read, () => ''), /height="2"/);
});
