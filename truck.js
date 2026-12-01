// Truck load estimate. Pure functions, no DOM access. All values are metric.
// Floor positions only, unless opts.truckHeightCm turns on two-level stacking.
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
  // opts (optional): { truckHeightCm, palletBaseCm, maxStackKg }. Without truckHeightCm, no stacking.
  function estimate(pallets, truck, footprint, tareKg, opts) {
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
    if (opts && opts.truckHeightCm !== undefined) {
      return Object.assign(base, estimateStacked(pallets, layout, payload, tare, grossKg, opts, warnings));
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

  // Two-level stacking. Pair pallets into columns, then place the columns first-fit.
  function estimateStacked(pallets, layout, payload, tare, grossKg, opts, warnings) {
    const H = Number(opts.truckHeightCm);
    if (!(H > 0)) throw new RangeError('Truck height must be greater than 0.');
    const baseCm = opts.palletBaseCm === undefined ? 15 : Number(opts.palletBaseCm);
    if (!(baseCm >= 0)) throw new RangeError('Pallet base height cannot be negative.');
    const maxStack = opts.maxStackKg === undefined ? 500 : Number(opts.maxStackKg);
    if (!(maxStack > 0)) throw new RangeError('Maximum stack weight must be greater than 0.');

    const items = pallets.map((p) => ({ h: Number(p.heightCm) + baseCm, g: Number(p.weightKg) + tare, used: false }));
    items.sort((a, b) => b.g - a.g); // stable: ties keep the input order
    const columns = [];
    for (let i = 0; i < items.length; i++) {
      const lower = items[i];
      if (lower.used) continue;
      lower.used = true;
      const col = { weight: lower.g, count: 1 };
      for (let j = i + 1; j < items.length; j++) {
        const up = items[j];
        if (up.used) continue;
        if (lower.h + up.h <= H + EPS && up.g <= maxStack + EPS && lower.g + up.g <= payload + EPS) {
          up.used = true; col.weight += up.g; col.count = 2;
          break;
        }
      }
      columns.push(col);
    }
    columns.sort((a, b) => b.weight - a.weight);
    const bins = [];
    for (const c of columns) {
      if (c.weight > payload + EPS) warnings.push({ type: 'overweight', message: 'One pallet (' + round(c.weight, 1) + ' kg with tare) is heavier than the truck payload. It gets its own truck.' });
      let bin = bins.find((b) => b.columns < layout.positions && b.weight + c.weight <= payload + EPS);
      if (!bin) { bin = { columns: 0, pallets: 0, weight: 0 }; bins.push(bin); }
      bin.columns++; bin.pallets += c.count; bin.weight += c.weight;
    }
    const stackedPairs = columns.filter((c) => c.count === 2).length;
    const byPositions = Math.ceil(columns.length / layout.positions - EPS);
    const byWeight = Math.ceil(grossKg / payload - EPS);
    return {
      columns: columns.length, stackedPairs, stackedPositions: stackedPairs,
      trucks: bins.length, lowerBound: pallets.length ? Math.max(byPositions, byWeight, 1) : 0,
      limit: byWeight > byPositions ? 'weight' : 'positions',
      perTruck: bins.map((b, i) => ({
        truck: i + 1, pallets: b.pallets, weightKg: round(b.weight, 3),
        positionFillPct: round((b.columns / layout.positions) * 100, 1),
        weightFillPct: round((b.weight / payload) * 100, 1),
      })),
    };
  }

  // Simple axle split. The load centre sits at the middle of the floor. Not a legal check.
  // spec: { tractorTareKg, steerMaxKg, driveMaxKg, ratioSteer }. No spec gives null.
  // The check uses the heaviest truck in the result, plus the tractor tare.
  function axleCheck(truckResult, spec) {
    if (spec == null) return null;
    for (const k of ['tractorTareKg', 'steerMaxKg', 'driveMaxKg', 'ratioSteer']) {
      if (typeof spec[k] !== 'number' || !Number.isFinite(spec[k]) || spec[k] < 0) throw new RangeError('Axle spec ' + k + ' must be a number of 0 or more.');
    }
    if (spec.ratioSteer > 1) throw new RangeError('Axle spec ratioSteer cannot be more than 1.');
    const trucks = (truckResult && truckResult.perTruck) || [];
    if (!trucks.length) return null;
    const heavy = trucks.reduce((a, b) => (b.weightKg > a.weightKg ? b : a));
    const grossKg = round(heavy.weightKg + spec.tractorTareKg, 3);
    const steerKg = round(grossKg * spec.ratioSteer, 3);
    const driveKg = round(grossKg - steerKg, 3);
    const warnings = [];
    if (steerKg > spec.steerMaxKg + EPS) warnings.push({ type: 'steer-axle', message: 'Steer axle load ' + steerKg + ' kg is above the maximum of ' + spec.steerMaxKg + ' kg.' });
    if (driveKg > spec.driveMaxKg + EPS) warnings.push({ type: 'drive-axle', message: 'Drive axle load ' + driveKg + ' kg is above the maximum of ' + spec.driveMaxKg + ' kg.' });
    return { steerKg, driveKg, ok: warnings.length === 0, warnings, grossKg, truck: heavy.truck };
  }

  return { floorPositions, estimate, axleCheck };
});
