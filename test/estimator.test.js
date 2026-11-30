const test = require('node:test');
const assert = require('node:assert');
const E = require('../estimator.js');

const opts = { usableVolumeCm3: 1000000, maxWeightKg: 1000 };
const line = (o, q, l, w, h, kg, item = 'DEMO-1') => ({ order: o, item, qty: q, length: l, width: w, height: h, weight: kg });

test('volume-limited order', () => {
  // 100 cases x 30000 cm3 = 3,000,000 cm3 -> 3 pallets; 500 kg
  const r = E.estimate([line('A', 100, 30, 40, 25, 5)], opts);
  assert.strictEqual(r.orders[0].pallets, 3);
  assert.strictEqual(r.orders[0].limit, 'volume');
  assert.strictEqual(r.orders[0].volumeFillPct, 100);
});

test('weight-limited order', () => {
  // 300 cm3... 1,000 cm3 x 300 = 300,000 cm3; 3000 kg -> 3 pallets
  const r = E.estimate([line('A', 300, 10, 10, 10, 10)], opts);
  assert.strictEqual(r.orders[0].pallets, 3);
  assert.strictEqual(r.orders[0].limit, 'weight');
  assert.strictEqual(r.orders[0].weightFillPct, 100);
});

test('exact fit does not add a pallet', () => {
  const r = E.estimate([line('A', 10, 100, 100, 10, 1)], opts); // exactly 1,000,000 cm3
  assert.strictEqual(r.orders[0].pallets, 1);
});

test('orders do not share pallets; pooled bound is lower', () => {
  const r = E.estimate([line('A', 1, 50, 50, 50, 1), line('B', 1, 50, 50, 50, 1)], opts);
  assert.strictEqual(r.totals.pallets, 2);
  assert.strictEqual(r.totals.pooledPallets, 1);
  assert.strictEqual(r.totals.orders, 2);
});

test('lines of the same order are combined', () => {
  const r = E.estimate([line('A', 5, 10, 10, 10, 1), line('A', 5, 10, 10, 10, 1)], opts);
  assert.strictEqual(r.orders.length, 1);
  assert.strictEqual(r.orders[0].cases, 10);
  assert.strictEqual(r.orders[0].lines, 2);
});

test('oversize warnings', () => {
  const r = E.estimate([line('A', 1, 200, 200, 100, 1200, 'BIG')], opts);
  const types = r.warnings.map((w) => w.type).sort();
  assert.deepStrictEqual(types, ['oversize-volume', 'oversize-weight']);
  assert.ok(r.orders[0].pallets >= 2);
});

test('invalid lines are skipped with a warning', () => {
  const r = E.estimate([line('A', 'x', 1, 1, 1, 1), line('', 1, 1, 1, 1, 1), line('B', 1, 10, 10, 10, 1)], opts);
  assert.strictEqual(r.totals.skippedLines, 2);
  assert.strictEqual(r.warnings.filter((w) => w.type === 'invalid').length, 2);
  assert.strictEqual(r.orders.length, 1);
});

test('bad options throw', () => {
  assert.throws(() => E.estimate([], { usableVolumeCm3: 0, maxWeightKg: 1 }), RangeError);
  assert.throws(() => E.estimate([], { usableVolumeCm3: 1, maxWeightKg: -1 }), RangeError);
});

test('empty input gives zero totals', () => {
  const r = E.estimate([], opts);
  assert.strictEqual(r.totals.pallets, 0);
  assert.strictEqual(r.totals.volumeFillPct, 0);
});

test('totals equal sum of order rows', () => {
  const r = E.estimate([line('A', 7, 31, 22, 18, 2.5), line('B', 40, 20, 20, 20, 3), line('C', 3, 60, 40, 40, 12)], opts);
  assert.strictEqual(r.totals.pallets, r.orders.reduce((s, o) => s + o.pallets, 0));
  assert.strictEqual(r.totals.cases, 50);
});

test('csv parse handles quotes, header, CRLF', () => {
  const csv = 'order,item,qty,length_cm,width_cm,height_cm,weight_kg\r\nA,"Widget, large",2,10,10,10,1.5\r\nB,"Say ""hi""",1,5,5,5,0.5\r\n';
  const l = E.linesFromCsv(csv);
  assert.strictEqual(l.length, 2);
  assert.strictEqual(l[0].item, 'Widget, large');
  assert.strictEqual(l[1].item, 'Say "hi"');
  assert.strictEqual(l[0].weight, '1.5');
});

test('csv without header parses', () => {
  assert.strictEqual(E.linesFromCsv('A,X,2,1,1,1,1\n').length, 1);
});

test('csv round trip', () => {
  const lines = [line('A', '2', 10, 10, 10, 1, 'Widget, "big"')];
  const back = E.linesFromCsv(E.linesToCsv(lines));
  assert.strictEqual(back[0].item, 'Widget, "big"');
  assert.strictEqual(back[0].order, 'A');
});
