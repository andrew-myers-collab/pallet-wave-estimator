const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../estimator.js');
const S = require('../stacking.js');
const U = require('../units.js');

const root = path.join(__dirname, '..');
const eol = (t) => t.replace(/\r\n/g, '\n'); // Windows checkouts can give CRLF
const lines = E.linesFromCsv(fs.readFileSync(path.join(root, 'sample-wave.csv'), 'utf8'));
const d = U.settingsToMetric(U.defaultSettings('metric'), 'metric');
const lim = { palletLengthCm: d.palletL, palletWidthCm: d.palletW, maxHeightCm: d.maxH, maxWeightKg: d.wt, orientation: 'upright' };
const cubeOpts = { usableVolumeCm3: d.vol, maxWeightKg: d.wt };
const run = (ls) => {
  const stack = S.estimate(ls, lim);
  return { stack, cube: E.estimate(S.placedLines(ls, stack), cubeOpts) };
};

test('suggestFill: one full pallet is 1 and a half-full pallet is 0.5', () => {
  // 120 x 100 x 150 pallet filled with 40 x 30 x 25 cases: 9 per layer, 6 layers is 54 cases.
  const lim2 = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 1000, orientation: 'upright' };
  // Cases of 120 x 100 x 75 fill a whole pallet with 2 layers.
  const full = S.estimate([{ order: 'A', item: 'X', qty: 2, length: 120, width: 100, height: 75, weight: 10 }], lim2);
  assert.strictEqual(E.suggestFill(full), 1);
  const half = S.estimate([{ order: 'A', item: 'X', qty: 1, length: 120, width: 100, height: 75, weight: 10 }], lim2);
  assert.strictEqual(E.suggestFill(half), 0.5);
});

test('suggestFill: an empty wave returns null', () => {
  assert.strictEqual(E.suggestFill(S.estimate([], lim)), null);
  assert.strictEqual(E.suggestFill(null), null);
});

test('suggestFill: the sample wave value is fixed', () => {
  assert.strictEqual(E.suggestFill(run(lines).stack), 0.67);
});

test('resultsToCsv: the header is fixed', () => {
  const { cube, stack } = run(lines);
  assert.strictEqual(E.resultsToCsv(cube, stack).split('\n')[0], 'order,cases,cube_pallets,layer_pallets,unplaced');
});

test('resultsToCsv: one row per order and the numbers match the results', () => {
  const { cube, stack } = run(lines);
  const rows = E.parseCsv(E.resultsToCsv(cube, stack));
  assert.strictEqual(rows.length, 1 + stack.orders.length);
  assert.deepStrictEqual(rows[3], ['DEMO-1003', '40', '7', '8', '0']);
  assert.deepStrictEqual(rows[5], ['DEMO-1005', '208', '1', '1', '8']);
});

test('resultsToCsv: an order id with a comma is quoted and round-trips', () => {
  const ls = [{ order: 'DEMO-9,"x"', item: 'I', qty: 10, length: 40, width: 30, height: 25, weight: 2 }];
  const { cube, stack } = run(ls);
  const csv = E.resultsToCsv(cube, stack);
  assert.ok(csv.includes('"DEMO-9,""x"""'));
  assert.deepStrictEqual(E.parseCsv(csv)[1], ['DEMO-9,"x"', '10', '1', '1', '0']);
});

test('resultsToCsv: the committed sample file matches the generated text', () => {
  const { cube, stack } = run(lines);
  const file = fs.readFileSync(path.join(root, 'sample-results.csv'), 'utf8');
  assert.strictEqual(eol(file), E.resultsToCsv(cube, stack));
});

test('the demo --csv output equals the committed sample file, and the page has the button', () => {
  const out = require('node:child_process').execFileSync(process.execPath, ['demo.js', '--csv'], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(eol(out), eol(fs.readFileSync(path.join(root, 'sample-results.csv'), 'utf8')));
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('id="downloadResults"') && html.includes('Download results') && html.includes('resultsToCsv') && html.includes('suggestFill'));
});

test('demo flags: default output unchanged, --suggest-fill adds one line, --pinwheel runs', () => {
  const demo = (...a) => require('node:child_process').execFileSync(process.execPath, ['demo.js', ...a], { cwd: root, encoding: 'utf8' });
  const base = demo();
  assert.ok(!/Suggested fill/.test(base));
  const withFill = demo('--suggest-fill');
  assert.match(withFill, /Suggested fill factor .*: 0\.67 /);
  assert.strictEqual(eol(withFill).split('\n').filter((l) => !/^Suggested fill/.test(l)).join('\n'), eol(base));
  assert.match(demo('--pinwheel', '--refine'), /layer model \d+ pallets/);
});
