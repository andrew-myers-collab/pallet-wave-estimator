# Pallet Wave Estimator

A warehouse planner needs a fast estimate of how many pallets a wave of orders will fill, before picking starts. This page takes order lines (order, item, quantity, case size, case weight) and pallet limits. It returns pallets per order, wave totals, and fill percentages from two models side by side: a cube-only estimate and a layer-based stacking model. It also draws each pallet, estimates the truck load, and warns about cases that cannot fit.

## Quick start

Open `index.html` in a browser (Windows: `start index.html`). No build step, no server, no network requests.
Command-line demo: `node demo.js` (options: `--consolidate`, `--any`).
Run the tests: `node --test` (Node 18 or later).

## Sample output

`node demo.js` with the default limits (pallet 120 x 100 cm, stack 150 cm, 1,000 kg; cube volume 1,000,000 cm3). Input: `sample-wave.csv`.

```
Order       Cases  Cube  Layer  Unplaced
DEMO-1001     180     5      3         0
DEMO-1002     400     3      2         0
DEMO-1003      40    10      8         0
DEMO-1004      50     2      2         0
DEMO-1005     208    11      1         8
Wave: cube-only 31 pallets, layer model 16 pallets (-15), 8 cases not placed
Truck: 32 positions each, 16 pallets, 1 truck(s), gross 5802 kg
```

The cube-only figure is higher here because its default usable volume (1,000,000 cm3) is smaller than the layer model envelope (120 x 100 x 150 = 1,800,000 cm3). Set the volume to match your pallet when you compare the two. `DEMO-SKU-G` (130 x 110 cm footprint) cannot stand on a 120 x 100 pallet, so the layer model leaves it out and warns. With `--any` it lays the case on a face that fits.

## Features

- **Layer stacking model** (`stacking.js`). A layer is one item in a grid on the pallet footprint (best of two rotations). Layers per pallet = floor(stack height / case height). Cases per layer are capped by the weight limit. Orientation "upright" keeps the case height vertical. "Any face up" picks the face that fits the most cases. Whole pallets of one item are built first. Leftover layers are packed first-fit, heaviest layer first, so heavy layers sit low. The result shows next to the cube-only estimate, with the difference.
- **Consolidation**. The "Consolidate orders" option lets layers from different orders share pallets. The cube-only figure then switches to the pooled bound, so the comparison stays like for like. In this mode the per-order layer pallet count means "pallets that carry part of the order".
- **Units** (`units.js`). Metric (cm, kg, cm3) or imperial (in, lb, ft3). Switching converts the settings and the order lines (rounded to 3 decimals). All calculation runs in metric.
- **Pallet diagrams** (`diagram.js`). An inline SVG side view of each pallet, one rectangle per layer, colored by item. Hover a layer for details. The page draws up to 60 pallets.
- **Truck load** (`truck.js`). Floor positions from the truck and pallet footprint (best of two turns). Pallets go to trucks heaviest first, limited by positions and payload. Weight includes an empty pallet weight.
- **Session save and restore** (`session.js`). The buttons save the settings, options, and lines in `localStorage`, every call inside try/catch. The page restores a saved session on load. Invalid saved data is ignored.
- **Print summary**. "Print summary" opens the print dialog. The print style hides the input forms and keeps the results, diagrams, and truck load.

## Design notes

- All math is in pure modules with no DOM access. They load in the browser and in Node (`require`): `estimator.js`, `stacking.js`, `truck.js`, `units.js`, `session.js`, `diagram.js`. `index.html` only wires them to the page.
- Cube-only: pallets per order = max(ceil(volume / usable volume), ceil(weight / max weight)), at least 1. The "if orders could share" figure is a lower bound. Fill % = used / (pallets x limit).
- Invalid lines are skipped and reported. A case that cannot be placed gets a warning, is counted as unplaced, and is not put on a pallet.
- CSV columns: `order,item,qty,length,width,height,weight` in the chosen units. The header row is optional. Quoted fields work.
- The theme follows the system setting and the toggle saves the choice in local storage.

## Limits

- The layer model uses one item per layer and simple grids (no mixed or pinwheel patterns, no overhang). It is a planning estimate, not a pallet-building plan.
- Packing leftover layers is a first-fit heuristic. It is not guaranteed to be the minimum.
- Pallets are not stacked on each other in the truck. Truck packing ignores pallet height and axle load.
- The cube-only estimate does not model footprint, height, or orientation.
- Unit switching rounds converted values to 3 decimals, so a round trip can drift by a rounding step.
- The page was checked in headless Edge (it renders, the units switch, consolidation, and save/restore ran without errors). The print layout was not inspected by eye, and other browsers were not tested.

All data in this project is synthetic.
