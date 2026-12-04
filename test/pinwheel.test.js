const test = require('node:test');
const assert = require('node:assert');
const S = require('../stacking.js');

// Pallet 120 x 100, stack 150 cm, 1000 kg.
const lim = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 1000, orientation: 'upright' };
const pin = { patterns: ['grid', 'pinwheel'] };
const line = (q, l, w, h, kg) => ({ order: 'A', item: 'DEMO-1', qty: q, length: l, width: w, height: h, weight: kg });

test('case 40 x 30 on 120 x 100: pinwheel holds 10, the best grid holds 9', () => {
  assert.strictEqual(S.gridFit(120, 100, 40, 30).perLayer, 9);
  assert.strictEqual(S.pinwheelCount(120, 100, 40, 30), 10);
  const g = S.planCase(40, 30, 25, 1, lim);
  const p = S.planCase(40, 30, 25, 1, lim, pin);
  assert.strictEqual(g.perLayer, 9);
  assert.strictEqual(p.perLayer, 10);
  assert.strictEqual(p.pattern, 'pinwheel');
  assert.ok(p.maxCases > g.maxCases);
});

test('pinwheel never gives fewer cases than the grid', () => {
  for (let a = 10; a <= 70; a += 7) {
    for (let b = 10; b <= 70; b += 9) {
      const g = S.planCase(a, b, 20, 0.5, lim);
      const p = S.planCase(a, b, 20, 0.5, lim, pin);
      assert.ok(!g === !p);
      if (g) {
        assert.ok(p.maxCases >= g.maxCases, a + 'x' + b);
        // A strict gain is the only reason to leave the grid.
        assert.strictEqual(p.pattern === 'pinwheel', p.perLayer > g.perLayer);
      }
    }
  }
});

test('pinwheel is off by default', () => {
  const lines = [line(100, 40, 30, 25, 2)];
  const off = S.estimate(lines, lim);
  const grid = S.estimate(lines, lim, { patterns: ['grid'] });
  assert.deepStrictEqual(off.pallets, grid.pallets);
  assert.ok(off.pallets.every((p) => p.layers.every((l) => l.pattern === undefined)));
  assert.strictEqual(S.planCase(40, 30, 25, 1, lim).pattern, 'grid');
  assert.throws(() => S.estimate(lines, lim, { patterns: ['spiral'] }), RangeError);
});

test('a square case gains nothing from a pinwheel', () => {
  for (const side of [20, 25, 30, 35, 40]) {
    assert.strictEqual(S.pinwheelCount(120, 100, side, side), S.gridFit(120, 100, side, side).perLayer, 'side ' + side);
  }
  assert.strictEqual(S.planCase(30, 30, 25, 1, lim, pin).pattern, 'grid');
});

test('the pattern field is present and the estimate uses the pinwheel layer', () => {
  assert.ok(['grid', 'pinwheel'].includes(S.planCase(50, 30, 25, 1, lim).pattern));
  const r = S.estimate([line(60, 40, 30, 25, 2)], lim, pin);
  assert.strictEqual(r.totals.placedCases, 60);
  assert.strictEqual(r.pallets.length, 1); // 10 per layer x 6 layers
  assert.strictEqual(r.pallets[0].layers[0].cases, 10);
  assert.strictEqual(r.pallets[0].layers[0].pattern, 'pinwheel');
});
