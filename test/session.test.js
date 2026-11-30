const test = require('node:test');
const assert = require('node:assert');
const S = require('../session.js');

test('default state is valid', () => {
  const d = S.defaultState();
  assert.strictEqual(d.units, 'metric');
  assert.deepStrictEqual(S.restore(S.serialize(d)), d);
});

test('round trip keeps lines, units, options', () => {
  const st = S.defaultState();
  st.units = 'imperial'; st.orientation = 'any'; st.consolidate = true;
  st.settings.palletL = '48';
  st.lines = [{ order: 'DEMO-1', item: 'A, "x"', qty: '3', length: '1', width: '2', height: '3', weight: '4' }];
  assert.deepStrictEqual(S.restore(S.serialize(st)), st);
});

test('bad text restores to null', () => {
  assert.strictEqual(S.restore(null), null);
  assert.strictEqual(S.restore(''), null);
  assert.strictEqual(S.restore('{not json'), null);
  assert.strictEqual(S.restore('[1,2]'), null);
  assert.strictEqual(S.restore('"text"'), null);
  assert.strictEqual(S.restore(JSON.stringify({ version: 99 })), null);
});

test('bad fields fall back to defaults', () => {
  const back = S.restore(JSON.stringify({ version: 1, units: 'cubits', orientation: 'spin', consolidate: 'yes', settings: { wt: { x: 1 }, vol: 5 }, lines: [null, { qty: 7, order: 'A' }] }));
  assert.strictEqual(back.units, 'metric');
  assert.strictEqual(back.orientation, 'upright');
  assert.strictEqual(back.consolidate, false);
  assert.strictEqual(back.settings.wt, '1000');
  assert.strictEqual(back.settings.vol, '5');
  assert.strictEqual(back.lines.length, 2);
  assert.strictEqual(back.lines[1].qty, '7');
  assert.strictEqual(back.lines[0].order, '');
});

test('size limits are applied', () => {
  const lines = Array.from({ length: 2500 }, () => ({ order: 'x'.repeat(500) }));
  const back = S.restore(JSON.stringify({ version: 1, lines }));
  assert.strictEqual(back.lines.length, 2000);
  assert.strictEqual(back.lines[0].order.length, 200);
});
