const test = require('node:test');
const assert = require('node:assert');
const T = require('../truck.js');

const truck = { lengthCm: 1600, widthCm: 250, payloadKg: 20000 };
const fp = { lengthCm: 120, widthCm: 100 };
const pal = (n, kg) => Array.from({ length: n }, () => ({ weightKg: kg }));

test('floor positions pick the better turn', () => {
  // 1600 x 250 with 120 x 100: 13 x 2 = 26. Turned 100 x 120: 16 x 2 = 32.
  const f = T.floorPositions(1600, 250, 120, 100);
  assert.strictEqual(f.positions, 32);
  assert.strictEqual(f.turned, true);
  assert.strictEqual(T.floorPositions(1000, 100, 100, 100).positions, 10);
});

test('one truck when positions and weight allow', () => {
  const r = T.estimate(pal(20, 500), truck, fp, 20);
  assert.strictEqual(r.trucks, 1);
  assert.strictEqual(r.cargoKg, 10000);
  assert.strictEqual(r.tareKg, 400);
  assert.strictEqual(r.grossKg, 10400);
  assert.strictEqual(r.perTruck[0].pallets, 20);
});

test('positions limit: 40 pallets on 32 positions needs 2 trucks', () => {
  const r = T.estimate(pal(40, 100), truck, fp, 0);
  assert.strictEqual(r.trucks, 2);
  assert.strictEqual(r.limit, 'positions');
  assert.strictEqual(r.lowerBound, 2);
  assert.strictEqual(r.perTruck.reduce((s, t) => s + t.pallets, 0), 40);
});

test('weight limit: 30 pallets x 900 kg = 27,000 kg needs 2 trucks', () => {
  const r = T.estimate(pal(30, 900), truck, fp, 0);
  assert.strictEqual(r.trucks, 2);
  assert.strictEqual(r.limit, 'weight');
  for (const t of r.perTruck) assert.ok(t.weightKg <= 20000);
});

test('overweight pallet gets a warning and its own truck', () => {
  const r = T.estimate(pal(1, 25000), truck, fp, 0);
  assert.strictEqual(r.trucks, 1);
  assert.strictEqual(r.warnings[0].type, 'overweight');
});

test('pallet larger than the truck floor', () => {
  const r = T.estimate(pal(3, 10), { lengthCm: 100, widthCm: 100, payloadKg: 1000 }, fp, 0);
  assert.strictEqual(r.positionsPerTruck, 0);
  assert.strictEqual(r.trucks, 0);
  assert.strictEqual(r.warnings[0].type, 'no-fit');
});

test('no pallets means no trucks', () => {
  const r = T.estimate([], truck, fp, 20);
  assert.strictEqual(r.trucks, 0);
  assert.strictEqual(r.lowerBound, 0);
});

test('bad inputs throw', () => {
  assert.throws(() => T.estimate([], { lengthCm: 0, widthCm: 1, payloadKg: 1 }, fp, 0), RangeError);
  assert.throws(() => T.estimate([], truck, fp, -1), RangeError);
});
