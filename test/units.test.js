const test = require('node:test');
const assert = require('node:assert');
const U = require('../units.js');

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b);

test('known conversions', () => {
  near(U.toMetric(10, 'length', 'imperial'), 25.4);
  near(U.toMetric(1, 'weight', 'imperial'), 0.45359237);
  near(U.toMetric(1, 'volume', 'imperial'), 28316.846592);
  near(U.fromMetric(254, 'length', 'imperial'), 100);
  assert.strictEqual(U.toMetric(7, 'length', 'metric'), 7);
});

test('labels', () => {
  assert.strictEqual(U.label('length', 'imperial'), 'in');
  assert.strictEqual(U.label('weight', 'metric'), 'kg');
  assert.strictEqual(U.label('volume', 'imperial'), 'ft3');
});

test('unknown system throws', () => {
  assert.throws(() => U.toMetric(1, 'length', 'furlong'), RangeError);
});

test('convertText keeps blank and bad text, rounds to 3 places', () => {
  assert.strictEqual(U.convertText('', 'length', 'metric', 'imperial'), '');
  assert.strictEqual(U.convertText('abc', 'length', 'metric', 'imperial'), 'abc');
  assert.strictEqual(U.convertText('2.54', 'length', 'metric', 'imperial'), '1');
  assert.strictEqual(U.convertText('45', 'weight', 'metric', 'metric'), '45');
});

test('round trip metric -> imperial -> metric stays within rounding', () => {
  const s = U.defaultSettings('metric');
  const back = U.convertSettings(U.convertSettings(s, 'metric', 'imperial'), 'imperial', 'metric');
  for (const k of Object.keys(s)) {
    const tol = Math.max(0.01, Number(s[k]) * 1e-4);
    near(Number(back[k]), Number(s[k]), tol);
  }
});

test('convertLines changes dimensions and weight only', () => {
  const l = [{ order: 'A', item: 'X', qty: '5', length: '25.4', width: '50.8', height: '', weight: '0.45359237' }];
  const out = U.convertLines(l, 'metric', 'imperial');
  assert.strictEqual(out[0].qty, '5');
  assert.strictEqual(out[0].order, 'A');
  assert.strictEqual(out[0].length, '10');
  assert.strictEqual(out[0].width, '20');
  assert.strictEqual(out[0].height, '');
  assert.strictEqual(out[0].weight, '1');
  assert.strictEqual(l[0].length, '25.4', 'input not changed');
});

test('linesToMetric converts imperial at full precision and leaves bad text', () => {
  const m = U.linesToMetric([{ order: 'A', item: 'X', qty: '1', length: '10', width: 'x', height: '2', weight: '1' }], 'imperial');
  near(Number(m[0].length), 25.4);
  assert.strictEqual(m[0].width, 'x');
  near(Number(m[0].weight), 0.45359237);
});

test('settingsToMetric gives numbers and NaN for blank', () => {
  const s = Object.assign(U.defaultSettings('imperial'), { maxH: '' });
  const m = U.settingsToMetric(s, 'imperial');
  near(m.palletL, 121.92);
  assert.ok(Number.isNaN(m.maxH));
});

test('displayVolume', () => {
  assert.deepStrictEqual(U.displayVolume(2e6, 'metric'), { value: 2, unit: 'm3' });
  near(U.displayVolume(28316.846592, 'imperial').value, 1);
});

test('imperial defaults are close to metric defaults', () => {
  const m = U.settingsToMetric(U.defaultSettings('imperial'), 'imperial');
  near(m.palletL, 121.92, 0.01);
  near(m.wt, 1000, 5);
  near(m.vol, 1530000, 100000);
});

test('blank volume is derived: footprint x height x fill factor', () => {
  const m = U.settingsToMetric(U.defaultSettings('metric'), 'metric');
  assert.strictEqual(m.vol, 120 * 100 * 150 * 0.85); // 1,530,000 cm3
  assert.strictEqual(m.fill, 0.85);
});

test('derived volume in imperial matches footprint x height x fill', () => {
  const m = U.settingsToMetric(U.defaultSettings('imperial'), 'imperial');
  near(m.vol, 48 * 40 * 60 * 0.85 * 16.387064, 1);
  near(U.displayVolume(m.vol, 'imperial').value, 48 * 40 * 60 * 0.85 / 1728, 1e-6);
});

test('the fill factor changes the derived volume', () => {
  const s = Object.assign(U.defaultSettings('metric'), { fill: '0.5' });
  assert.strictEqual(U.settingsToMetric(s, 'metric').vol, 900000);
});

test('an entered volume overrides the derived one', () => {
  const s = Object.assign(U.defaultSettings('metric'), { vol: '2000000' });
  assert.strictEqual(U.settingsToMetric(s, 'metric').vol, 2000000);
});

test('derived volume is NaN when an input is missing, and fill is not unit-converted', () => {
  const s = Object.assign(U.defaultSettings('metric'), { maxH: '' });
  assert.ok(Number.isNaN(U.settingsToMetric(s, 'metric').vol));
  assert.strictEqual(U.convertSettings(U.defaultSettings('metric'), 'metric', 'imperial').fill, '0.85');
});
