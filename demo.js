// Command-line demo. Run: node demo.js [--consolidate] [--any]
// Reads sample-wave.csv and prints the cube-only and layer-model results, then a truck estimate.
const fs = require('fs');
const path = require('path');
const E = require('./estimator.js');
const S = require('./stacking.js');
const T = require('./truck.js');
const U = require('./units.js');

const consolidate = process.argv.includes('--consolidate');
const orientation = process.argv.includes('--any') ? 'any' : 'upright';
const lines = E.linesFromCsv(fs.readFileSync(path.join(__dirname, 'sample-wave.csv'), 'utf8'));
const d = U.settingsToMetric(U.defaultSettings('metric'), 'metric');

const cube = E.estimate(lines, { usableVolumeCm3: d.vol, maxWeightKg: d.wt });
const stack = S.estimate(lines, { palletLengthCm: d.palletL, palletWidthCm: d.palletW, maxHeightCm: d.maxH, maxWeightKg: d.wt, orientation }, { consolidate });
const cmp = S.compare(cube, stack);
const truck = T.estimate(stack.pallets, { lengthCm: d.truckL, widthCm: d.truckW, payloadKg: d.truckPayload }, { lengthCm: d.palletL, widthCm: d.palletW }, d.palletTare);

const pad = (v, n) => String(v).padEnd(n);
const padL = (v, n) => String(v).padStart(n);
console.log('Orientation: ' + orientation + ', consolidation: ' + (consolidate ? 'on' : 'off'));
console.log(pad('Order', 11) + padL('Cases', 6) + padL('Cube', 6) + padL('Layer', 7) + padL('Unplaced', 10));
for (const o of cube.orders) {
  const so = stack.orders.find((x) => x.order === o.order);
  console.log(pad(o.order, 11) + padL(o.cases, 6) + padL(o.pallets, 6) + padL(so.pallets, 7) + padL(so.unplacedCases, 10));
}
console.log('Wave: cube-only ' + cmp.cubePallets + ' pallets, layer model ' + cmp.layerPallets + ' pallets (' + (cmp.difference >= 0 ? '+' : '') + cmp.difference + '), ' +
  stack.totals.unplacedCases + ' cases not placed');
console.log('Truck: ' + truck.positionsPerTruck + ' positions each, ' + truck.pallets + ' pallets, ' + truck.trucks + ' truck(s), gross ' + truck.grossKg + ' kg');
for (const w of cube.warnings.concat(stack.warnings.filter((x) => x.type !== 'invalid'))) console.log('Warning: ' + w.message);
console.log('\nFirst pallet layers (bottom to top):');
for (const l of (stack.pallets[0] || { layers: [] }).layers) console.log('  ' + l.item + ' x' + l.cases + ' (' + l.alongL + ' x ' + l.alongW + ' grid, ' + l.heightCm + ' cm)');
