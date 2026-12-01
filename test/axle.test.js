const test = require('node:test');
const assert = require('node:assert');
const T = require('../truck.js');

const spec = { tractorTareKg: 7000, steerMaxKg: 7000, driveMaxKg: 11500, ratioSteer: 0.3 };
const result = (...w) => ({ perTruck: w.map((weightKg, i) => ({ truck: i + 1, weightKg })) });

test('axle split adds up to the gross weight', () => {
  const r = T.axleCheck(result(5000, 8000), spec);
  assert.strictEqual(r.grossKg, 15000); // heaviest truck 8000 + tractor 7000
  assert.strictEqual(r.truck, 2);
  assert.strictEqual(r.steerKg, 4500);
  assert.strictEqual(r.driveKg, 10500);
  assert.strictEqual(r.steerKg + r.driveKg, r.grossKg);
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.warnings, []);
});

test('axle check warns when the steer axle is over', () => {
  const r = T.axleCheck(result(8000), Object.assign({}, spec, { ratioSteer: 0.6 }));
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.warnings.map((w) => w.type), ['steer-axle']);
});

test('axle check warns when the drive axle is over', () => {
  const r = T.axleCheck(result(9000), Object.assign({}, spec, { driveMaxKg: 10000 }));
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.warnings.map((w) => w.type), ['drive-axle']);
});

test('no spec gives no output, and a bad spec throws', () => {
  assert.strictEqual(T.axleCheck(result(100), undefined), null);
  assert.strictEqual(T.axleCheck(result(100), null), null);
  assert.throws(() => T.axleCheck(result(100), Object.assign({}, spec, { ratioSteer: 1.5 })), RangeError);
  assert.throws(() => T.axleCheck(result(100), { tractorTareKg: 1 }), RangeError);
});
