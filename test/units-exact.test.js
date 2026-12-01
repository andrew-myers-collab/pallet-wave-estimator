const test = require('node:test');
const assert = require('node:assert');
const U = require('../units.js');
const S = require('../session.js');

const line = { order: 'A', item: 'X', qty: '2', length: '0.123', width: '2.345', height: '10', weight: '1.001' };

test('an untouched field round-trips exactly over 10 switches', () => {
  // Without exact values this drifts: 0.123 cm -> 0.048 in -> 0.122 cm.
  const once = U.convertText('0.123', 'length', 'metric', 'imperial');
  assert.strictEqual(U.convertText(once, 'length', 'imperial', 'metric'), '0.122');
  let lines = [line];
  let s = Object.assign(U.defaultSettings('metric'), { palletL: '0.123' });
  for (let i = 0; i < 10; i++) {
    const to = i % 2 === 0 ? 'imperial' : 'metric', from = i % 2 === 0 ? 'metric' : 'imperial';
    lines = U.convertLines(lines, from, to);
    s = U.convertSettings(s, from, to);
  }
  for (const k of ['length', 'width', 'height', 'weight']) assert.strictEqual(lines[0][k], line[k]);
  assert.strictEqual(s.palletL, '0.123');
  assert.strictEqual(s.wt, '1000');
});

test('an edited field uses the new value', () => {
  let l = U.convertLines([line], 'metric', 'imperial');
  assert.strictEqual(l[0].length, '0.048');
  l[0].length = '1'; // the user types 1 inch
  l = U.convertLines(l, 'imperial', 'metric');
  assert.strictEqual(l[0].length, '2.54');
  assert.strictEqual(l[0].width, '2.345'); // untouched
  assert.ok(Math.abs(l[0]._exact.length - 2.54) < 1e-12);
});

test('session restore keeps the exact values', () => {
  const st = S.defaultState();
  st.units = 'imperial';
  st.settings = U.convertSettings(Object.assign(U.defaultSettings('metric'), { palletL: '0.123' }), 'metric', 'imperial');
  st.lines = U.convertLines([line], 'metric', 'imperial');
  const back = S.restore(S.serialize(st));
  assert.deepStrictEqual(back.lines[0]._exact, st.lines[0]._exact);
  assert.strictEqual(back.settings._exact.palletL, 0.123);
  const home = U.convertLines(back.lines, 'imperial', 'metric');
  assert.strictEqual(home[0].length, '0.123');
  assert.strictEqual(U.convertSettings(back.settings, 'imperial', 'metric').palletL, '0.123');
});

test('old data without exact values still loads', () => {
  const old = JSON.stringify({ version: 1, units: 'imperial', settings: { palletL: '48' }, lines: [{ order: 'A', length: '10', _exact: 'bad' }] });
  const back = S.restore(old);
  assert.strictEqual(back.settings.palletL, '48');
  assert.strictEqual(back.settings._exact, undefined);
  assert.strictEqual(back.lines[0]._exact, undefined);
  assert.strictEqual(U.convertLines(back.lines, 'imperial', 'metric')[0].length, '25.4');
  assert.strictEqual(S.restore(S.serialize(S.defaultState())).settings.truckH, '');
});
