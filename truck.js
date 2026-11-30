// Truck load estimate. Pure functions, no DOM access. All values are metric.
// Floor positions only: pallets are not stacked on each other.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Truck = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPS = 1e-9;
  const fl = (x) => Math.floor(x + EPS);
  const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

  // Floor positions: best of the two ways to turn the pallet.
  function floorPositions(truckL, truckW, palletL, palletW) {
    const a = fl(truckL / palletL) * fl(truckW / palletW);
    const b = fl(truckL / palletW) * fl(truckW / palletL);
    return b > a
      ? { positions: b, alongL: fl(truckL / palletW), alongW: fl(truckW / palletL), turned: true }
      : { positions: a, alongL: fl(truckL / palletL), alongW: fl(truckW / palletW), turned: false };
  }

  // pallets: [{ weightKg }] (cargo weight). truck: { lengthCm, widthCm, payloadKg }.
  // footprint: { lengthCm, widthCm }. tareKg: empty pallet weight added to each pallet.
  function estimate(pallets, truck, footprint, tareKg) {
    const tare = Number(tareKg) || 0;
    if (tare < 0) throw new RangeError('Pallet tare weight cannot be negative.');
    for (const [v, name] of [[truck.lengthCm, 'Truck length'], [truck.widthCm, 'Truck width'], [truck.payloadKg, 'Truck payload'],
      [footprint.lengthCm, 'Pallet length'], [footprint.widthCm, 'Pallet width']]) {
      if (!(Number(v) > 0)) throw new RangeError(name + ' must be greater than 0.');
    }
    const layout = floorPositions(Number(truck.lengthCm), Number(truck.widthCm), Number(footprint.lengthCm), Number(footprint.widthCm));
    const payload = Number(truck.payloadKg);
    const warnings = [];
    const gross = pallets.map((p) => Number(p.weightKg) + tare);
    const cargoKg = round(pallets.reduce((s, p) => s + Number(p.weightKg), 0), 3);
    const tareKgTotal = round(tare * pallets.length, 3);
    const grossKg = round(cargoKg + tareKgTotal, 3);

    const base = {
      positionsPerTruck: layout.positions, layout, pallets: pallets.length,
      cargoKg, tareKg: tareKgTotal, grossKg, payloadKg: payload, warnings,
    };
    if (layout.positions < 1) {
      warnings.push({ type: 'no-fit', message: 'The pallet footprint does not fit on the truck floor.' });
      return Object.assign(base, { trucks: 0, lowerBound: 0, limit: 'positions', perTruck: [] });
    }
    // Place heaviest pallets first. Each truck has a position count and a payload.
    const bins = [];
    gross.slice().sort((a, b) => b - a).forEach((w) => {
      if (w > payload + EPS) warnings.push({ type: 'overweight', message: 'One pallet (' + round(w, 1) + ' kg with tare) is heavier than the truck payload. It gets its own truck.' });
      let bin = bins.find((b) => b.count < layout.positions && b.weight + w <= payload + EPS);
      if (!bin) { bin = { count: 0, weight: 0 }; bins.push(bin); }
      bin.count++; bin.weight += w;
    });
    const byPositions = Math.ceil(pallets.length / layout.positions - EPS);
    const byWeight = Math.ceil(grossKg / payload - EPS);
    const lowerBound = pallets.length ? Math.max(byPositions, byWeight, 1) : 0;
    return Object.assign(base, {
      trucks: bins.length, lowerBound,
      limit: byWeight > byPositions ? 'weight' : 'positions',
      perTruck: bins.map((b, i) => ({
        truck: i + 1, pallets: b.count, weightKg: round(b.weight, 3),
        positionFillPct: round((b.count / layout.positions) * 100, 1),
        weightFillPct: round((b.weight / payload) * 100, 1),
      })),
    });
  }

  return { floorPositions, estimate };
});
