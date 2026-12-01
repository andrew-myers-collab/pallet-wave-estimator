const test = require('node:test');
const assert = require('node:assert');
const S = require('../stacking.js');

// Pallet 120 x 100 cm: a 40 x 30 case gives 9 cells per layer.
const limits = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 1000 };
const line = (item, qty, h, wt = 10) => ({ order: 'O1', item, qty: String(qty), length: '40', width: '30', height: String(h), weight: String(wt) });

test('mixLayers is off by default', () => {
  const lines = [line('A', 3, 25), line('B', 4, 25.5)];
  const r = S.estimate(lines, limits);
  assert.deepStrictEqual(r, S.estimate(lines, limits, { mixLayers: false }));
  assert.strictEqual(r.pallets[0].layers.length, 2);
  assert.ok(!r.warnings.some((w) => w.type === 'mixed'));
});

test('two small leftovers merge into one layer', () => {
  const r = S.estimate([line('A', 3, 25), line('B', 4, 25.5)], limits, { mixLayers: true });
  assert.strictEqual(r.pallets.length, 1);
  const layers = r.pallets[0].layers;
  assert.strictEqual(layers.length, 1);
  assert.strictEqual(layers[0].cases, 7);
  assert.strictEqual(layers[0].heightCm, 25.5);
  assert.strictEqual(r.pallets[0].heightCm, 25.5);
  assert.strictEqual(r.warnings.filter((w) => w.type === 'mixed').length, 1);
});

test('a height difference of 2 cm does not merge', () => {
  const r = S.estimate([line('A', 3, 25), line('B', 4, 27)], limits, { mixLayers: true });
  assert.strictEqual(r.pallets[0].layers.length, 2);
  assert.ok(!r.warnings.some((w) => w.type === 'mixed'));
});

test('the cell count and the weight limit still hold', () => {
  // 5 + 6 cases = 11 > 9 cells: no merge.
  const a = S.estimate([line('A', 5, 25), line('B', 6, 25)], limits, { mixLayers: true });
  assert.strictEqual(a.pallets[0].layers.length, 2);
  // Heavy cases: the weight cap is 2 cases per layer, so 1 + 2 cases do not merge.
  const heavy = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 100 };
  const b = S.estimate([line('A', 1, 25, 45), line('B', 2, 25, 45)], heavy, { mixLayers: true });
  for (const p of b.pallets) {
    assert.ok(p.weightKg <= 100);
    for (const l of p.layers) assert.ok(l.weightKg <= 100);
  }
  assert.ok(!b.warnings.some((w) => w.type === 'mixed'));
  // A merged layer is never heavier than the limit.
  const lim150 = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 150 };
  const c = S.estimate([line('A', 3, 25, 45), line('B', 4, 25, 20)], lim150, { mixLayers: true });
  for (const p of c.pallets) for (const l of p.layers) assert.ok(l.weightKg <= 150);
});

test('the merged layer lists both items', () => {
  const r = S.estimate([line('A', 3, 25), line('B', 4, 25.5)], limits, { mixLayers: true });
  const l = r.pallets[0].layers[0];
  assert.deepStrictEqual(l.items.map((x) => x.item), ['A', 'B']);
  assert.deepStrictEqual(l.items.map((x) => x.cases), [3, 4]);
  assert.ok(l.item.includes('A') && l.item.includes('B'));
  assert.strictEqual(r.totals.placedCases, 7);
});
