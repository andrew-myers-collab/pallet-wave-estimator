# Pallet Wave Estimator

A warehouse planner needs a fast estimate of how many pallets a wave of orders will fill, before picking starts. This page takes order lines (order, item, quantity, case size, case weight) and a pallet volume and weight limit. It returns pallets per order, wave totals, and fill percentages, and it warns about cases that cannot fit on one pallet.

## Quick start

Open `index.html` in a browser (Windows: `start index.html`). No build step, no server, no network requests.
Run the tests: `node --test` (Node 18 or later).

## Sample output

Default limits: 1,000,000 cm3 usable volume, 1,000 kg maximum weight. Input: `sample-wave.csv`.

```
Order      Cases  Pallets  Limit   Volume fill  Weight fill
DEMO-1001    180        5  volume        86.4%        19.4%
DEMO-1002    400        3  volume       100.0%        28.0%
DEMO-1003     40       10  volume        96.0%        16.1%
DEMO-1004     50        2  volume        91.9%        95.0%
DEMO-1005    208       11  volume        99.1%         5.8%
Wave: 31 pallets, volume fill 95.7%, weight fill 19.2%, 30 if orders could share pallets
Warning: DEMO-1005 / DEMO-SKU-G: one case (1287000 cm3) is larger than the usable pallet volume.
```

## Design notes

- `estimator.js` holds all the math as pure functions with no DOM access. It loads in the browser (`window.Estimator`) and in Node (`require`).
- Per order: pallets = max(ceil(volume / usable volume), ceil(weight / max weight)), at least 1. Orders never share a pallet. The "if orders could share" figure is a lower bound.
- Fill % = used volume (or weight) / (pallets x limit).
- Invalid lines are skipped and reported. A case larger or heavier than one pallet gives a warning.
- CSV columns: `order,item,qty,length_cm,width_cm,height_cm,weight_kg`. The header row is optional. Quoted fields work.
- The theme follows the system setting and the toggle saves the choice in local storage.

## Limits

- Volume uses the cube of each case. It does not model stacking patterns, pallet footprint, height limits, or case orientation. Real pallet counts can be higher.
- Units are fixed: cm, kg, cm3.
- Mixed-order pallets are not planned.
- The page was not tested in a real browser by the author of this build; only the logic is covered by automated tests.

All data in this project is synthetic.
