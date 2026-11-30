const test = require('node:test');
const assert = require('node:assert');
const D = require('../diagram.js');
const S = require('../stacking.js');

const lim = { palletLengthCm: 120, palletWidthCm: 100, maxHeightCm: 150, maxWeightKg: 1000, orientation: 'upright' };
const lines = [
  { order: 'A', item: 'Item <1>', qty: '20', length: '40', width: '30', height: '25', weight: '5' },
  { order: 'A', item: 'Item 2', qty: '9', length: '40', width: '30', height: '25', weight: '1' },
];

test('one rect per layer plus the deck', () => {
  const r = S.estimate(lines, lim);
  const p = r.pallets[0];
  const svg = D.palletSvg(p, { maxHeightCm: 150, colors: D.colorMap(r.pallets) });
  assert.strictEqual((svg.match(/class="layer /g) || []).length, p.layers.length);
  assert.strictEqual((svg.match(/class="deck"/g) || []).length, 1);
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
});

test('text is escaped', () => {
  const r = S.estimate(lines, lim);
  const svg = D.palletSvg(r.pallets[0], { maxHeightCm: 150 });
  assert.ok(!svg.includes('Item <1>'));
  assert.ok(svg.includes('Item &lt;1&gt;'));
});

test('layer heights are scaled to the stack height', () => {
  const full = S.estimate([Object.assign({}, lines[0], { qty: '54' })], lim).pallets[0];
  const svg = D.palletSvg(full, { maxHeightCm: 150 });
  const hs = [...svg.matchAll(/class="layer c0" x="70" y="[\d.]+" width="160" height="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.strictEqual(hs.length, 6);
  for (const h of hs) assert.strictEqual(h, 25); // 150 cm over 150 px: 25 cm layer = 25 px
});

test('colors are per item and inside the palette', () => {
  const r = S.estimate(lines, lim);
  const m = D.colorMap(r.pallets);
  assert.strictEqual(m.size, 2);
  assert.ok([...m.values()].every((v) => v < D.COLOR_COUNT));
});
