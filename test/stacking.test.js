const test = require('node:test');
const assert = require('node:assert');
const S = require('../stacking.js');
const E = require('../estimator.js');

// Pallet 120 x 100, stack 150 cm, 1000 kg.
const lim = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 1000, orientation: 'upright' };
const line = (o, q, l, w, h, kg, item = 'DEMO-1') => ({ order: o, item, qty: q, length: l, width: w, height: h, weight: kg });

test('gridFit picks the better rotation', () => {
  // 120 x 100 with 40 x 30: 3 x 3 = 9; rotated 30 x 40: 4 x 2 = 8.
  assert.strictEqual(S.gridFit(120, 100, 40, 30).perLayer, 9);
  // 120 x 100 with 50 x 30: 2 x 3 = 6; rotated 30 x 50: 4 x 2 = 8.
  const g = S.gridFit(120, 100, 50, 30);
  assert.strictEqual(g.perLayer, 8);
  assert.strictEqual(g.caseL, 30);
});

test('planCase upright: layers from height', () => {
  const p = S.planCase(40, 30, 25, 5, lim);
  assert.strictEqual(p.perLayer, 9);
  assert.strictEqual(p.layersByHeight, 6); // floor(150 / 25)
  assert.strictEqual(p.maxCases, 54);
});

test('weight cap limits cases per layer and per pallet', () => {
  const p = S.planCase(40, 30, 25, 200, lim); // 5 cases by weight
  assert.strictEqual(p.maxCases, 5);
  assert.strictEqual(p.perLayer, 5);
});

test('orientation "any" can use a face that upright cannot', () => {
  const anyLim = Object.assign({}, lim, { orientation: 'any' });
  const upright = S.planCase(100, 20, 10, 1, lim);
  const anyO = S.planCase(100, 20, 10, 1, anyLim);
  assert.ok(anyO.maxCases >= upright.maxCases);
  // Tall case 20 x 20 x 110 does not fit upright under a 100 cm limit but fits on its side.
  const low = Object.assign({}, lim, { maxHeightCm: 100 });
  assert.strictEqual(S.planCase(20, 20, 110, 1, low), null);
  const side = S.planCase(20, 20, 110, 1, Object.assign({}, low, { orientation: 'any' }));
  assert.ok(side && side.maxCases > 0);
  assert.strictEqual(side.verticalCm, 20);
});

test('single full pallet: 54 cases = 1 pallet, 55 cases = 2', () => {
  const r1 = S.estimate([line('A', 54, 40, 30, 25, 5)], lim);
  assert.strictEqual(r1.totals.pallets, 1);
  assert.strictEqual(r1.pallets[0].layers.length, 6);
  assert.strictEqual(r1.pallets[0].heightCm, 150);
  const r2 = S.estimate([line('A', 55, 40, 30, 25, 5)], lim);
  assert.strictEqual(r2.totals.pallets, 2);
  assert.strictEqual(r2.totals.placedCases, 55);
});

test('every pallet obeys the limits and all cases are accounted for', () => {
  const lines = [line('A', 120, 40, 30, 25, 6.5, 'X'), line('A', 60, 30, 20, 20, 3.2, 'Y'), line('B', 400, 25, 20, 15, 2.1, 'Z')];
  const r = S.estimate(lines, lim);
  assert.strictEqual(r.totals.cases, 580);
  assert.strictEqual(r.totals.placedCases + r.totals.unplacedCases, 580);
  for (const p of r.pallets) {
    assert.ok(p.heightCm <= lim.maxHeightCm + 1e-9);
    assert.ok(p.weightKg <= lim.maxWeightKg + 1e-9);
  }
  assert.strictEqual(r.pallets.reduce((s, p) => s + p.cases, 0), 580);
});

test('weight limit forces more pallets', () => {
  // 40 x 30 x 25 case, 50 kg: weight cap 20 per pallet. 100 cases = 5 pallets.
  const r = S.estimate([line('A', 100, 40, 30, 25, 50)], lim);
  assert.strictEqual(r.totals.pallets, 5);
  for (const p of r.pallets) assert.ok(p.weightKg <= 1000);
});

test('orders stay apart by default and share when consolidated', () => {
  const lines = [line('A', 10, 40, 30, 25, 1, 'X'), line('B', 10, 40, 30, 25, 1, 'Y')];
  const apart = S.estimate(lines, lim);
  assert.strictEqual(apart.totals.pallets, 2);
  for (const p of apart.pallets) assert.strictEqual(p.orders.length, 1);
  const shared = S.estimate(lines, lim, { consolidate: true });
  assert.strictEqual(shared.totals.pallets, 1);
  assert.deepStrictEqual(shared.pallets[0].orders.slice().sort(), ['A', 'B']);
  assert.strictEqual(shared.orders.find((o) => o.order === 'A').pallets, 1);
  assert.strictEqual(shared.totals.consolidated, true);
});

test('consolidation never needs more pallets than keeping orders apart', () => {
  const lines = [];
  for (let i = 0; i < 12; i++) lines.push(line('O' + (i % 5), 3 + i * 7, 20 + i, 15 + i, 10 + (i % 4) * 9, 1 + i, 'S' + i));
  const a = S.estimate(lines, lim).totals.pallets;
  const c = S.estimate(lines, lim, { consolidate: true }).totals.pallets;
  assert.ok(c <= a, c + ' vs ' + a);
});

test('heavy layers sit below light layers on a mixed pallet', () => {
  const lines = [line('A', 9, 40, 30, 25, 1, 'LIGHT'), line('A', 9, 40, 30, 25, 20, 'HEAVY')];
  const r = S.estimate(lines, lim);
  assert.strictEqual(r.totals.pallets, 1);
  assert.strictEqual(r.pallets[0].layers[0].item, 'HEAVY');
});

test('partial layer is kept as one layer', () => {
  const r = S.estimate([line('A', 4, 40, 30, 25, 1)], lim);
  assert.strictEqual(r.pallets[0].layers.length, 1);
  assert.strictEqual(r.pallets[0].layers[0].cases, 4);
});

test('case that cannot be placed gives a warning and is not put on a pallet', () => {
  const r = S.estimate([line('A', 2, 200, 200, 20, 5, 'BIG'), line('A', 1, 10, 10, 10, 1, 'OK')], lim);
  assert.strictEqual(r.warnings.filter((w) => w.type === 'unplaceable').length, 1);
  assert.strictEqual(r.totals.unplacedCases, 2);
  assert.strictEqual(r.totals.placedCases, 1);
  assert.strictEqual(r.orders[0].cases, 3);
});

test('invalid lines are skipped', () => {
  const r = S.estimate([line('A', 'x', 1, 1, 1, 1), line('', 1, 1, 1, 1, 1), line('B', 1, 10, 10, 10, 1)], lim);
  assert.strictEqual(r.totals.skippedLines, 2);
  assert.strictEqual(r.orders.length, 1);
});

test('bad limits throw', () => {
  assert.throws(() => S.estimate([], Object.assign({}, lim, { maxHeightCm: 0 })), RangeError);
  assert.throws(() => S.estimate([], Object.assign({}, lim, { palletWidthCm: NaN })), RangeError);
  assert.throws(() => S.estimate([], Object.assign({}, lim, { orientation: 'diagonal' })), RangeError);
});

test('empty input gives zero totals', () => {
  const r = S.estimate([], lim);
  assert.strictEqual(r.totals.pallets, 0);
  assert.strictEqual(r.totals.heightFillPct, 0);
});

test('a large order runs fast', () => {
  const t = Date.now();
  const r = S.estimate([line('A', 2000000, 10, 10, 10, 0.1)], lim);
  assert.ok(Date.now() - t < 2000);
  assert.strictEqual(r.totals.placedCases, 2000000);
});

test('compare: pooled cube figure when consolidated, per-order figure otherwise', () => {
  const lines = [line('A', 10, 40, 30, 25, 1, 'X'), line('B', 10, 40, 30, 25, 1, 'Y')];
  const cube = E.estimate(lines, { usableVolumeCm3: 1000000, maxWeightKg: 1000 });
  const apart = S.compare(cube, S.estimate(lines, lim));
  assert.strictEqual(apart.cubePallets, 2);
  assert.strictEqual(apart.layerPallets, 2);
  const pooled = S.compare(cube, S.estimate(lines, lim, { consolidate: true }));
  assert.strictEqual(pooled.cubePallets, 1);
  assert.strictEqual(pooled.difference, 0);
});

test('layer model can need more pallets than the cube estimate', () => {
  // 70 x 70 x 10 case: one per layer on a 120 x 100 pallet, 15 layers = 15 cases per pallet.
  // Cube: 49,000 cm3 each, so 20 cases per pallet. 40 cases: cube 2 pallets, layers 3 pallets.
  const lines = [line('A', 40, 70, 70, 10, 1)];
  const cube = E.estimate(lines, { usableVolumeCm3: 1000000, maxWeightKg: 1000 });
  const stack = S.estimate(lines, lim);
  assert.strictEqual(cube.totals.pallets, 2);
  assert.strictEqual(stack.totals.pallets, 3);
  assert.strictEqual(S.compare(cube, stack).difference, 1);
});

test('unplaced lines are reported and placedLines drops them', () => {
  const lines = [line('A', 2, 200, 200, 20, 5, 'BIG'), line('A', 1, 10, 10, 10, 1, 'OK')];
  const r = S.estimate(lines, lim);
  assert.deepStrictEqual(r.unplacedLines, [1]);
  const kept = S.placedLines(lines, r);
  assert.strictEqual(kept.length, 1);
  assert.strictEqual(kept[0].item, 'OK');
});

test('like-for-like compare ignores cases the layer model cannot place', () => {
  const lines = [line('A', 2, 200, 200, 20, 5, 'BIG'), line('A', 54, 40, 30, 25, 5, 'OK')];
  const opts2 = { usableVolumeCm3: 1530000, maxWeightKg: 1000 };
  const stack = S.estimate(lines, lim);
  const cubeAll = E.estimate(lines, opts2);
  const cubePlaced = E.estimate(S.placedLines(lines, stack), opts2);
  const c = S.compare(cubePlaced, stack, cubeAll);
  assert.strictEqual(c.cubePallets, 2); // 54 x 30,000 cm3 = 1,620,000 cm3 > 1,530,000 -> 2 by cube
  assert.strictEqual(c.difference, -1);
  assert.strictEqual(c.layerPallets, 1);
  assert.strictEqual(c.unplacedCases, 2);
  assert.strictEqual(c.unplacedLines, 1);
  assert.ok(c.cubePalletsForUnplaced >= 1, 'cube-only total counts the oversize cases as pallets');
  assert.strictEqual(c.cubePallets + c.cubePalletsForUnplaced, cubeAll.totals.pallets);
});

test('compare without unplaced cases reports zero unplaced', () => {
  const lines = [line('A', 10, 40, 30, 25, 1)];
  const cube = E.estimate(lines, { usableVolumeCm3: 1530000, maxWeightKg: 1000 });
  const c = S.compare(cube, S.estimate(lines, lim));
  assert.strictEqual(c.unplacedCases, 0);
  assert.strictEqual(c.cubePalletsForUnplaced, 0);
});
