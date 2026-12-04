const test = require('node:test');
const assert = require('node:assert');
const S = require('../stacking.js');

const lim = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 100, maxWeightKg: 1000, orientation: 'upright' };
const layer = (h, kg) => ({ order: 'A', item: 'I' + h, cases: 1, heightCm: h, weightKg: kg });
// Planted case: first-fit by weight needs 3 pallets, best-fit decreasing by height needs 2.
const planted = [layer(40, 8), layer(30, 4), layer(50, 9), layer(60, 2), layer(20, 4)];

test('best-fit wins the planted case, and packRefined keeps it', () => {
  assert.strictEqual(S.packLayers(planted, 100, 1000).length, 3);
  assert.strictEqual(S.packLayers(planted, 100, 1000, 'best').length, 2);
  assert.strictEqual(S.packRefined(planted, 100, 1000).length, 2);
});

test('best-fit keeps heavy layers low in each pallet', () => {
  for (const bin of S.packLayers(planted, 100, 1000, 'best')) {
    for (let i = 1; i < bin.length; i++) assert.ok(bin[i - 1].weightKg >= bin[i].weightKg);
  }
});

test('a tie keeps first-fit', () => {
  const two = [layer(60, 5), layer(30, 9), layer(40, 1)];
  const ff = S.packLayers(two, 100, 1000);
  const refined = S.packRefined(two, 100, 1000);
  assert.strictEqual(ff.length, S.packLayers(two, 100, 1000, 'best').length);
  assert.deepStrictEqual(refined, ff);
});

test('refine is off by default and never uses more pallets over 50 seeded lines', () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return 1 + (seed >> 8) % n; };
  for (let t = 0; t < 50; t++) {
    // Heights from 10 to 60 cm, so a case is always placeable. The weight cap is also loose.
    const lines = [];
    for (let i = 0; i < 1 + rnd(5); i++) {
      lines.push({ order: 'O' + (rnd(2)), item: 'I' + i, qty: 1 + rnd(40), length: 20 * rnd(4), width: 15 * rnd(5), height: 10 * rnd(6), weight: rnd(20) });
    }
    const plain = S.estimate(lines, lim);
    const refined = S.estimate(lines, lim, { refine: true });
    assert.ok(refined.totals.pallets <= plain.totals.pallets, 'seed step ' + t);
    assert.strictEqual(refined.totals.placedCases, plain.totals.placedCases);
  }
  const lines = [{ order: 'A', item: 'X', qty: 7, length: 40, width: 30, height: 25, weight: 5 }];
  assert.deepStrictEqual(S.estimate(lines, lim), S.estimate(lines, lim, { refine: false }));
});
