const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const T = require('../truck.js');

const root = path.join(__dirname, '..');
const demo = (...args) => execFileSync(process.execPath, ['demo.js', ...args], { cwd: root, encoding: 'utf8' });

const truck = { lengthCm: 240, widthCm: 120, payloadKg: 10000 };
const fp = { lengthCm: 120, widthCm: 100 };
const on = { truckHeightCm: 250 };
const mk = (heightCm, weights) => weights.map((weightKg) => ({ heightCm, weightKg }));

test('stacking is off by default and the result is the old one', () => {
  const big = { lengthCm: 1600, widthCm: 250, payloadKg: 20000 };
  const cases = [
    [mk(100, Array(20).fill(500)), 20],
    [mk(100, Array(40).fill(100)), 0],
    [mk(100, Array(30).fill(900)), 0],
  ];
  for (const [p, tare] of cases) {
    const old = T.estimate(p, big, fp, tare);
    assert.deepStrictEqual(T.estimate(p, big, fp, tare, {}), old);
    assert.deepStrictEqual(T.estimate(p, big, fp, tare, { truckHeightCm: undefined, palletBaseCm: 5 }), old);
    assert.strictEqual(old.columns, undefined);
  }
  assert.strictEqual(T.estimate(cases[0][0], big, fp, 20).trucks, 1);
  assert.strictEqual(T.estimate(cases[1][0], big, fp, 0).trucks, 2);
  assert.strictEqual(T.estimate(cases[2][0], big, fp, 0).trucks, 2);
});

test('example 1: four pallets form two pairs and fit one truck', () => {
  const p = mk(100, [400, 300, 200, 100]);
  assert.strictEqual(T.floorPositions(240, 120, 120, 100).positions, 2);
  const r = T.estimate(p, truck, fp, 20, on);
  assert.strictEqual(r.columns, 2);
  assert.strictEqual(r.stackedPairs, 2);
  assert.strictEqual(r.stackedPositions, 2);
  assert.strictEqual(r.pallets, 4);
  assert.strictEqual(r.trucks, 1);
  assert.strictEqual(r.grossKg, 1080);
  assert.strictEqual(r.perTruck[0].pallets, 4);
  assert.strictEqual(r.perTruck[0].positionFillPct, 100);
  assert.strictEqual(T.estimate(p, truck, fp, 20).trucks, 2);
});

test('example 2: pallets too tall to pair stay on the floor', () => {
  const p = mk(140, [100, 100, 100]);
  const r = T.estimate(p, truck, fp, 20, on);
  assert.strictEqual(r.columns, 3);
  assert.strictEqual(r.stackedPairs, 0);
  assert.strictEqual(r.trucks, 2);
  assert.strictEqual(T.estimate(p, truck, fp, 20).trucks, 2);
});

test('example 3: the upper pallet gross weight is limited by maxStackKg', () => {
  const r = T.estimate(mk(100, [700, 400, 100]), truck, fp, 20, on);
  assert.strictEqual(r.columns, 2);
  assert.strictEqual(r.stackedPairs, 1);
  assert.strictEqual(r.trucks, 1);
  const r2 = T.estimate(mk(100, [600, 700]), truck, fp, 20, on);
  assert.strictEqual(r2.columns, 2);
  assert.strictEqual(r2.stackedPairs, 0);
});

test('example 4: the payload limit applies to each column and to the truck', () => {
  const r = T.estimate(mk(100, [400, 300, 200, 100]), { lengthCm: 240, widthCm: 120, payloadKg: 700 }, fp, 20, on);
  assert.strictEqual(r.columns, 2);
  assert.strictEqual(r.stackedPairs, 2);
  assert.strictEqual(r.trucks, 2);
  assert.deepStrictEqual(r.perTruck.map((t) => t.weightKg), [640, 440]);
  for (const t of r.perTruck) assert.ok(t.weightKg <= 700);
});

test('invalid stacking inputs throw RangeError', () => {
  const p = mk(100, [100]);
  for (const bad of [0, -5, 'abc', NaN, null]) {
    assert.throws(() => T.estimate(p, truck, fp, 0, { truckHeightCm: bad }), { name: 'RangeError', message: 'Truck height must be greater than 0.' });
  }
  assert.throws(() => T.estimate(p, truck, fp, 0, { truckHeightCm: 250, palletBaseCm: -1 }), RangeError);
  assert.throws(() => T.estimate(p, truck, fp, 0, { truckHeightCm: 250, maxStackKg: 0 }), RangeError);
  assert.throws(() => T.estimate(p, truck, fp, 0, { truckHeightCm: 250, maxStackKg: -3 }), RangeError);
  assert.doesNotThrow(() => T.estimate(p, truck, fp, 0, { truckHeightCm: 250, palletBaseCm: 0 }));
});

test('demo --truck-height 250 prints columns and stackedPairs', () => {
  const out = demo('--truck-height', '250');
  assert.match(out, /columns \d+, stackedPairs \d+/);
  assert.match(out, /Truck: 32 positions each, 16 pallets/);
});

test('demo without the flag prints the old truck text only', () => {
  const out = demo();
  assert.ok(out.includes('Truck: 32 positions each, 16 pallets, 1 truck(s), gross 5802 kg\n'));
  assert.ok(!/columns|stackedPairs|Axle/.test(out));
});
