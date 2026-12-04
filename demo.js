// Command-line demo. Run: node demo.js [--consolidate] [--any] [--mix] [--truck-height CM] [--axle] [--pinwheel] [--refine] [--suggest-fill] [--csv]
// Reads sample-wave.csv and prints the cube-only and layer-model results, then a truck estimate.
const fs = require('fs');
const path = require('path');
const E = require('./estimator.js');
const S = require('./stacking.js');
const T = require('./truck.js');
const U = require('./units.js');

const consolidate = process.argv.includes('--consolidate');
const orientation = process.argv.includes('--any') ? 'any' : 'upright';
const mixLayers = process.argv.includes('--mix');
const axle = process.argv.includes('--axle');
const patterns = process.argv.includes('--pinwheel') ? ['grid', 'pinwheel'] : ['grid'];
const refine = process.argv.includes('--refine');
const hi = process.argv.indexOf('--truck-height');
const truckHeightCm = hi >= 0 ? Number(process.argv[hi + 1]) : undefined;
const lines = E.linesFromCsv(fs.readFileSync(path.join(__dirname, 'sample-wave.csv'), 'utf8'));
const d = U.settingsToMetric(U.defaultSettings('metric'), 'metric');

const cubeOpts = { usableVolumeCm3: d.vol, maxWeightKg: d.wt };
const cubeAll = E.estimate(lines, cubeOpts);
const stack = S.estimate(lines, { palletLengthCm: d.palletL, palletWidthCm: d.palletW, maxHeightCm: d.maxH, maxWeightKg: d.wt, orientation }, { consolidate, mixLayers, refine, patterns });
// Compare on the cases both methods place. Cases the layer model cannot place are reported apart.
const cube = E.estimate(S.placedLines(lines, stack), cubeOpts);
const cmp = S.compare(cube, stack, cubeAll);
const truck = T.estimate(stack.pallets, { lengthCm: d.truckL, widthCm: d.truckW, payloadKg: d.truckPayload }, { lengthCm: d.palletL, widthCm: d.palletW }, d.palletTare, truckHeightCm === undefined ? undefined : { truckHeightCm });

// --csv prints only the results CSV, so the output can go to a file.
if (process.argv.includes('--csv')) { process.stdout.write(E.resultsToCsv(cube, stack)); process.exit(0); }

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
if (truckHeightCm !== undefined) console.log('Truck stacking (inner height ' + truckHeightCm + ' cm): columns ' + truck.columns + ', stackedPairs ' + truck.stackedPairs);
if (process.argv.includes('--suggest-fill')) console.log('Suggested fill factor (placed case volume / pallet volume): ' + E.suggestFill(stack) + ' (the cube-only default is ' + d.fill + ')');
if (axle) {
  // Synthetic tractor values.
  const ax = T.axleCheck(truck, { tractorTareKg: 7500, steerMaxKg: 7000, driveMaxKg: 11500, ratioSteer: 0.35 });
  if (ax) console.log('Axle load (simple split, heaviest truck): steer ' + ax.steerKg + ' kg, drive ' + ax.driveKg + ' kg, ' + (ax.ok ? 'ok' : 'over a limit'));
  if (ax) for (const w of ax.warnings) console.log('Warning: ' + w.message);
}
for (const w of cubeAll.warnings.concat(stack.warnings.filter((x) => x.type !== 'invalid'))) console.log('Warning: ' + w.message);
console.log('\nFirst pallet layers (bottom to top):');
for (const l of (stack.pallets[0] || { layers: [] }).layers) console.log('  ' + l.item + ' x' + l.cases + ' (' + (l.pattern === 'pinwheel' ? 'pinwheel' : l.alongL + ' x ' + l.alongW + ' grid') + ', ' + l.heightCm + ' cm)');
