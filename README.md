# Pallet Wave Estimator

[![ci](https://github.com/andrew-myers-collab/pallet-wave-estimator/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/pallet-wave-estimator/actions/workflows/ci.yml)

A warehouse planner needs a fast estimate of how many pallets a wave of orders will fill, before picking starts. This page takes order lines (order, item, quantity, case size, case weight) and pallet limits. It returns pallets per order, wave totals, and fill percentages from two models side by side: a cube-only estimate and a layer-based stacking model. It also draws each pallet, estimates the truck load, and warns about cases that cannot fit.

## Quick start

Open `index.html` in a browser (Windows: `start index.html`). No build step, no server, no network requests.
Command-line demo: `node demo.js` (options: `--consolidate`, `--any`, `--mix`, `--truck-height CM`, `--axle`, `--pinwheel`, `--refine`, `--suggest-fill`, `--csv`).
Run the tests: `node --test` (Node 18 or later).

## Sample output

`node demo.js` with the default limits: pallet 120 x 100 cm, stack 150 cm, 1,000 kg, fill factor 0.85. Input: `sample-wave.csv`.

```
Orientation: upright, consolidation: off
Order       Cases  Cube  Layer  Unplaced
DEMO-1001     180     3      3         0
DEMO-1002     400     2      2         0
DEMO-1003      40     7      8         0
DEMO-1004      50     2      2         0
DEMO-1005     208     1      1         8
Usable volume 1530000 cm3 (footprint x height x fill 0.85)
Like for like (placed cases): cube-only 15 pallets, layer model 16 pallets (+1, 6.7%)
Not placed by the layer model: 8 cases in 1 line(s); the cube-only total counts them as 7 pallets
Truck: 32 positions each, 16 pallets, 1 truck(s), gross 5802 kg
Warning: DEMO-1005 / DEMO-SKU-G: one case does not fit the pallet footprint, the stack height, or the weight limit. It is not placed.
```

Extra flags add output only when you give them. `node demo.js --suggest-fill` adds this line after the truck line:

```
Suggested fill factor (placed case volume / pallet volume): 0.67 (the cube-only default is 0.85)
```

`node demo.js --csv` prints only the results CSV (the same text as `sample-results.csv`), so you can redirect it to a file:

```
order,cases,cube_pallets,layer_pallets,unplaced
DEMO-1001,180,3,3,0
DEMO-1002,400,2,2,0
DEMO-1003,40,7,8,0
DEMO-1004,50,2,2,0
DEMO-1005,208,1,1,8
```

With `--pinwheel` the sample layer model needs 15 pallets instead of 16, the same as the cube-only bound.

## Cube-only vs layer model

The two methods answer different questions, so compare them only on the same cases and the same pallet.

- **Same pallet.** The cube-only usable volume is blank by default and is derived as footprint x stack height x fill factor (0.85): 120 x 100 x 150 x 0.85 = 1,530,000 cm3. The imperial defaults use the same rule (48 x 40 x 60 in). Type a volume to override it.
- **Same cases.** The difference line counts only cases that both methods place. A case that does not fit the pallet footprint, the stack height, or the weight limit is left unplaced by the layer model. The cube-only method would still count it, so those cases get their own line (cases, lines, and the pallets the cube-only total gives them).
- **Which to trust.** Use the cube-only figure as a quick, optimistic bound: it ignores footprint, grid waste, height steps, and orientation. Use the layer model for pallet counts you plan to act on: it shows wasted space at the top of the stack and in the grid. Neither knows your real case patterns. In the sample, the layer model needs 1 more pallet than the cube bound for the same cases (+6.7%), and 8 cases do not fit upright at all.
- The imperial defaults describe a slightly larger pallet (48 x 40 x 60 in), so the imperial sample result differs a little from the metric one.

## Features

- **Layer stacking model** (`stacking.js`). A layer is one item in a grid on the pallet footprint (best of two rotations). Layers per pallet = floor(stack height / case height). Cases per layer are capped by the weight limit. Orientation "upright" keeps the case height vertical. "Any face up" picks the face that fits the most cases. Whole pallets of one item are built first. Leftover layers are packed first-fit, heaviest layer first, so heavy layers sit low. The result shows next to the cube-only estimate, with the difference.
- **Consolidation**. The "Consolidate orders" option lets layers from different orders share pallets. The cube-only figure then switches to the pooled bound, so the comparison stays like for like. In this mode the per-order layer pallet count means "pallets that carry part of the order".
- **Units** (`units.js`). Metric (cm, kg, cm3) or imperial (in, lb, ft3). Switching converts the settings and the order lines (rounded to 3 decimals). All calculation runs in metric.
- **Pallet diagrams** (`diagram.js`). An inline SVG side view of each pallet, one rectangle per layer, colored by item. Hover a layer for details. The page draws up to 60 pallets.
- **Truck load** (`truck.js`). Floor positions from the truck and pallet footprint (best of two turns). Pallets go to trucks heaviest first, limited by positions and payload. Weight includes an empty pallet weight.
- **Pallet stacking in the truck** (`truck.js`). Pass `opts = { truckHeightCm, palletBaseCm (default 15), maxStackKg (default 500) }` as the fifth argument of `estimate`. Without `truckHeightCm` the old floor-only code runs. With it, pallets are paired into columns of at most two. Pallets sort by gross weight, heaviest first. Each lower pallet takes the first free pallet that meets three rules: both heights (cargo plus pallet base) fit the truck height, the upper gross weight is at most `maxStackKg`, and the column gross weight is at most the payload. Columns then go to trucks first-fit, heaviest first. New result fields: `columns`, `stackedPairs`, `stackedPositions`. In `perTruck`, position fill counts columns. The page has a "Truck inner height" input (blank = off). The demo flag `--truck-height 250` adds one line: `Truck stacking (inner height 250 cm): columns 13, stackedPairs 3`.
- **Axle load check** (`truck.js` `axleCheck(truckResult, spec)`). `spec` is `{ tractorTareKg, steerMaxKg, driveMaxKg, ratioSteer }`. It takes the heaviest truck, adds the tractor tare, and splits the gross weight by `ratioSteer` (load centre at the middle of the floor). It returns `{ steerKg, driveKg, ok, warnings }` and warns when an axle is over its maximum. No spec gives `null`. This is a simple split, not a legal axle check. The demo flag `--axle` uses fixed synthetic tractor values.
- **Exact unit round trip**. `convertSettings` and `convertLines` store the exact metric value of each converted field in a hidden `_exact` object. If the shown text is unchanged at the next switch, the exact value is the source, so metric to imperial to metric returns the first value. An edited field uses the new text. The session saves `_exact`. Older sessions without it still load.
- **Mixed layer** (`stacking.js`, option `mixLayers`, default off, demo flag `--mix`). After the normal pack, two partial layers merge into one when the case footprints are equal, the heights differ by 1 cm or less, the cases fit the cells of one full layer, and the weight stays within the limit. The merged layer takes the larger height, lists both items in `items`, and adds a warning of type `mixed`.
- **Pinwheel pattern** (`stacking.js`, option `patterns`, default `["grid"]`, demo flag `--pinwheel`). Set `patterns: ["grid", "pinwheel"]` to try a two-block pinwheel on each layer. A first block of cases sits in a corner. The L-shaped rest is cut into two rectangles, each filled with its best grid (rotated cases allowed). All counts use integer geometry. The pinwheel is used only when it holds strictly more cases than the best grid. `planCase` returns `pattern: "grid" | "pinwheel"`, and a pinwheel layer also carries `pattern: "pinwheel"`. Example: a 40 x 30 cm case on 120 x 100 cm holds 9 in the best grid and 10 in the pinwheel. A square case never gains.
- **Packing refinement** (`stacking.js`, option `refine`, default off, demo flag `--refine`). Besides first-fit, the leftover layers are packed best-fit decreasing (tallest layer first, into the pallet it fills most; each pallet is then sorted heaviest layer first). The result with fewer pallets wins, then the one with less wasted height. A tie keeps first-fit, so the result is never worse than first-fit.
- **Fill factor from data** (`estimator.js` `suggestFill(stackResult)`, demo flag `--suggest-fill`). Returns placed case volume / (pallets x footprint x stack height), rounded to 2 decimals, or `null` with no pallets. The page shows it under the comparison. Use it to check the 0.85 fill factor of the cube-only estimate.
- **Results CSV** (`estimator.js` `resultsToCsv(cube, stack)`, demo flag `--csv`, page button "Download results"). Columns: `order,cases,cube_pallets,layer_pallets,unplaced`, one row per order. `cube` is the cube-only result for the placed cases, as in the comparison. Fields with a comma or a quote are quoted. In consolidated mode, `layer_pallets` counts the pallets that carry part of the order.
- **Session save and restore** (`session.js`). The buttons save the settings, options, and lines in `localStorage`, every call inside try/catch. The page restores a saved session on load. Invalid saved data is ignored.
- **Print summary**. "Print summary" opens the print dialog. The print style hides the input forms and keeps the results, diagrams, and truck load.

## Design notes

- All math is in pure modules with no DOM access. They load in the browser and in Node (`require`): `estimator.js`, `stacking.js`, `truck.js`, `units.js`, `session.js`, `diagram.js`. `index.html` only wires them to the page.
- Cube-only: pallets per order = max(ceil(volume / usable volume), ceil(weight / max weight)), at least 1. The "if orders could share" figure is a lower bound. Fill % = used / (pallets x limit).
- Invalid lines are skipped and reported. A case that cannot be placed gets a warning, is counted as unplaced, and is not put on a pallet.
- CSV columns: `order,item,qty,length,width,height,weight` in the chosen units. The header row is optional. Quoted fields work.
- The theme follows the system setting and the toggle saves the choice in local storage.

## Limits

- The layer model uses one item per layer. It uses simple grids, or the two-block pinwheel when you turn it on (no other patterns, no overhang). The page has no switch for the pinwheel or the refinement; use the options and the demo flags. With `mixLayers`, only two partial layers with equal case footprints merge. It is a planning estimate, not a pallet-building plan.
- Packing leftover layers is a first-fit heuristic. With `refine` it also tries best-fit decreasing and keeps the better one. Neither is guaranteed to be the minimum.
- Truck stacking is off unless you give a truck height. It allows two levels, and one pallet base height and one stack weight limit for all pallets. The pairing is a greedy heuristic, not the optimum. The axle check is a simple split that assumes the load centre at the middle of the floor. It is not a legal check.
- The cube-only estimate does not model footprint, height, or orientation. Its default volume uses a fixed fill factor (0.85), which is a planning guess. `suggestFill` shows the fill the layer model achieves, but the page does not copy it into the setting.
- Unit switching shows converted values rounded to 3 decimals. An unedited field returns to its first value. A field you edit starts from the text you typed.
- The page was checked in headless Edge (it renders, the units switch, consolidation, and save/restore ran without errors). The print layout was not inspected by eye, and other browsers were not tested.

All data in this project is synthetic.

## License

MIT. See [LICENSE](LICENSE).
