const test = require('node:test');
const assert = require('node:assert');
const { translate } = require('../src/shared/autoi18n.js');

const dict = {
  exact: { '滴墨': 'Drop', '导出': 'Export' },
  patterns: [[/^(\d+) 滴墨$/, (m, n) => `${n} drops`]]
};

test('exact strings translate and keep surrounding space', () => {
  assert.strictEqual(translate('  滴墨 ', dict), '  Drop ');
});

test('patterns translate dynamic text', () => {
  assert.strictEqual(translate('12 滴墨', dict), '12 drops');
});

test('unknown text is returned unchanged', () => {
  assert.strictEqual(translate('Ebru 2400px', dict), 'Ebru 2400px');
});
