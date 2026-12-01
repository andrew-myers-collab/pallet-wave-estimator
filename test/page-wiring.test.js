const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../units.js');
const T = require('../truck.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('the page has the truck height input and passes it to the truck module', () => {
  assert.ok(html.includes('data-s="truckH"'));
  assert.ok(html.includes('Truck inner height'));
  assert.ok(html.includes('truckHeightCm: s.truckH'));
});

test('a blank height setting is off, a typed one turns stacking on', () => {
  const pallets = [{ heightCm: 100, weightKg: 400 }, { heightCm: 100, weightKg: 300 }];
  const truck = { lengthCm: 120, widthCm: 100, payloadKg: 10000 };
  const fp = { lengthCm: 120, widthCm: 100 };
  const run = (settings, units) => {
    const s = U.settingsToMetric(settings, units);
    const o = Number.isFinite(s.truckH) ? { truckHeightCm: s.truckH } : undefined;
    return T.estimate(pallets, truck, fp, 20, o);
  };
  assert.strictEqual(run(U.defaultSettings('metric'), 'metric').trucks, 2);
  const typed = Object.assign(U.defaultSettings('metric'), { truckH: '250' });
  assert.strictEqual(run(typed, 'metric').trucks, 1);
  // 98.425 in is 250 cm: the imperial input gives the same result.
  const imp = Object.assign(U.defaultSettings('imperial'), { truckH: '98.425' });
  assert.strictEqual(run(imp, 'imperial').trucks, 1);
});
