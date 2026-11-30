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

const cubeOpts = { usableVolumeCm3: d.vol, maxWeightKg: d.wt };
const cubeAll = E.estimate(lines, cubeOpts);
const stack = S.estimate(lines, { palletLengthCm: d.palletL, palletWidthCm: d.palletW, maxHeightCm: d.maxH, maxWeightKg: d.wt, orientation }, { consolidate });
// Compare on the cases both methods place. Cases the layer model cannot place are reported apart.
const cube = E.estimate(S.placedLines(lines, stack), cubeOpts);
const cmp = S.compare(cube, stack, cubeAll);
const truck = T.estimate(stack.pallets, { lengthCm: d.truckL, widthCm: d.truckW, payloadKg: d.truckPayload }, { lengthCm: d.palletL, widthCm: d.palletW }, d.palletTare);

const pad = (v, n) => String(v).padEnd(n);
const padL = (v, n) => String(v).padStart(n);
console.log('Orientation: ' + orientation + ', consolidation: ' + (consolidate ? 'on' : 'off'));
console.log(pad('Order', 11) + padL('Cases', 6) + padL('Cube', 6) + padL('Layer', 7) + padL('Unplaced', 10));
for (const o of cubeAll.orders) {
  const so = stack.orders.find((x) => x.order === o.order);
  const co = cube.orders.find((x) => x.order === o.order);
  console.log(pad(o.order, 11) + padL(o.cases, 6) + padL(co ? co.pallets : '-', 6) + padL(so.pallets, 7) + padL(so.unplacedCases, 10));
}
console.log('Usable volume ' + d.vol + ' cm3 (footprint x height x fill ' + d.fill + ')');
console.log('Like for like (placed cases): cube-only ' + cmp.cubePallets + ' pallets, layer model ' + cmp.layerPallets + ' pallets (' + (cmp.difference >= 0 ? '+' : '') + cmp.difference + ', ' + cmp.differencePct + '%)');
console.log('Not placed by the layer model: ' + cmp.unplacedCases + ' cases in ' + cmp.unplacedLines + ' line(s); the cube-only total counts them as ' + cmp.cubePalletsForUnplaced + ' pallets');
console.log('Truck: ' + truck.positionsPerTruck + ' positions each, ' + truck.pallets + ' pallets, ' + truck.trucks + ' truck(s), gross ' + truck.grossKg + ' kg');
for (const w of cubeAll.warnings.concat(stack.warnings.filter((x) => x.type !== 'invalid'))) console.log('Warning: ' + w.message);
console.log('\nFirst pallet layers (bottom to top):');
for (const l of (stack.pallets[0] || { layers: [] }).layers) console.log('  ' + l.item + ' x' + l.cases + ' (' + l.alongL + ' x ' + l.alongW + ' grid, ' + l.heightCm + ' cm)');
