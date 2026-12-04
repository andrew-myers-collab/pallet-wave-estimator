// Pure pallet estimate logic. No DOM access. Works in Node and in the browser.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Estimator = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLUMNS = ['order', 'item', 'qty', 'length_cm', 'width_cm', 'height_cm', 'weight_kg'];

  // Split CSV text into rows of fields. Handles quotes and CRLF.
  function parseCsv(text) {
    const rows = [];
    let row = [], field = '', inQ = false;
    const src = String(text || '').replace(/^﻿/, '');
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (inQ) {
        if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') inQ = false;
        else field += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some((f) => f.trim() !== '')) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some((f) => f.trim() !== '')) rows.push(row);
    return rows;
  }

  // Turn CSV text into line objects. A header row is optional.
  function linesFromCsv(text) {
    const rows = parseCsv(text);
    if (rows.length && isNaN(Number(rows[0][2]))) rows.shift();
    return rows.map((r) => ({
      order: (r[0] || '').trim(),
      item: (r[1] || '').trim(),
      qty: (r[2] || '').trim(),
      length: (r[3] || '').trim(),
      width: (r[4] || '').trim(),
      height: (r[5] || '').trim(),
      weight: (r[6] || '').trim(),
    }));
  }

  function csvField(v) {
    const s = String(v == null ? '' : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function linesToCsv(lines) {
    const out = [COLUMNS.join(',')];
    for (const l of lines) {
      out.push([l.order, l.item, l.qty, l.length, l.width, l.height, l.weight].map(csvField).join(','));
    }
    return out.join('\n') + '\n';
  }

  function num(v) {
    if (v === '' || v == null) return NaN;
    return Number(v);
  }

  const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

  // Estimate pallets. Each order gets its own pallets (no mixing across orders).
  // pallets = max(ceil(volume / usableVolume), ceil(weight / maxWeight)).
  function estimate(lines, opts) {
    const usableVol = Number(opts.usableVolumeCm3);
    const maxWt = Number(opts.maxWeightKg);
    const warnings = [];
    if (!(usableVol > 0)) throw new RangeError('Usable pallet volume must be greater than 0.');
    if (!(maxWt > 0)) throw new RangeError('Maximum pallet weight must be greater than 0.');

    const orders = new Map();
    let skipped = 0;

    lines.forEach((l, idx) => {
      const n = idx + 1;
      const qty = num(l.qty), L = num(l.length), W = num(l.width), H = num(l.height), wt = num(l.weight);
      const orderId = String(l.order || '').trim();
      const label = orderId + ' / ' + (String(l.item || '').trim() || 'line ' + n);
      if (!orderId || [qty, L, W, H, wt].some((x) => !Number.isFinite(x)) || qty <= 0 || L <= 0 || W <= 0 || H <= 0 || wt < 0) {
        skipped++;
        warnings.push({ type: 'invalid', line: n, message: 'Line ' + n + ' skipped: needs order, quantity > 0, positive dimensions, weight >= 0.' });
        return;
      }
      const caseVol = L * W * H;
      if (caseVol > usableVol) {
        warnings.push({ type: 'oversize-volume', line: n, label, caseVolumeCm3: round(caseVol, 0), message: label + ': one case (' + round(caseVol, 0) + ' cm3) is larger than the usable pallet volume.' });
      }
      if (wt > maxWt) {
        warnings.push({ type: 'oversize-weight', line: n, label, caseWeightKg: wt, message: label + ': one case (' + wt + ' kg) is heavier than the pallet maximum.' });
      }
      let o = orders.get(orderId);
      if (!o) { o = { order: orderId, lines: 0, cases: 0, volumeCm3: 0, weightKg: 0 }; orders.set(orderId, o); }
      o.lines++;
      o.cases += qty;
      o.volumeCm3 += caseVol * qty;
      o.weightKg += wt * qty;
    });

    const rows = [];
    for (const o of orders.values()) {
      const byVol = Math.ceil(o.volumeCm3 / usableVol - 1e-9);
      const byWt = Math.ceil(o.weightKg / maxWt - 1e-9);
      const pallets = Math.max(byVol, byWt, 1);
      rows.push({
        order: o.order, lines: o.lines, cases: o.cases,
        volumeCm3: round(o.volumeCm3, 2), weightKg: round(o.weightKg, 3),
        pallets, limit: byWt > byVol ? 'weight' : 'volume',
        volumeFillPct: round((o.volumeCm3 / (pallets * usableVol)) * 100, 1),
        weightFillPct: round((o.weightKg / (pallets * maxWt)) * 100, 1),
      });
    }

    const tot = rows.reduce((t, r) => {
      t.orders++; t.cases += r.cases; t.pallets += r.pallets;
      t.volumeCm3 += r.volumeCm3; t.weightKg += r.weightKg;
      return t;
    }, { orders: 0, cases: 0, pallets: 0, volumeCm3: 0, weightKg: 0 });

    const totals = {
      orders: tot.orders, cases: tot.cases, pallets: tot.pallets,
      volumeCm3: round(tot.volumeCm3, 2), weightKg: round(tot.weightKg, 3),
      volumeFillPct: tot.pallets ? round((tot.volumeCm3 / (tot.pallets * usableVol)) * 100, 1) : 0,
      weightFillPct: tot.pallets ? round((tot.weightKg / (tot.pallets * maxWt)) * 100, 1) : 0,
      // Lower bound if all orders could share pallets.
      pooledPallets: tot.orders ? Math.max(Math.ceil(tot.volumeCm3 / usableVol - 1e-9), Math.ceil(tot.weightKg / maxWt - 1e-9), 1) : 0,
      skippedLines: skipped,
    };
    return { orders: rows, totals, warnings };
  }

  // Achieved fill of a layer-model result: placed case volume / (pallets x footprint x stack height).
  // Use it to check the fill factor of the cube-only estimate. Returns null when no pallet exists.
  function suggestFill(stackResult) {
    const pallets = stackResult && stackResult.pallets;
    const lim = stackResult && stackResult.limits;
    if (!pallets || !pallets.length || !lim) return null;
    const vol = pallets.reduce((s, p) => s + p.layers.reduce((t, l) => t + l.volumeCm3, 0), 0);
    return round(vol / (pallets.length * lim.palletLengthCm * lim.palletWidthCm * lim.maxHeightCm), 2);
  }

  const RESULT_COLUMNS = ['order', 'cases', 'cube_pallets', 'layer_pallets', 'unplaced'];

  // One row per order of the layer-model result. cube is a cube-only result;
  // an order it does not list counts as 0 cube pallets.
  function resultsToCsv(cube, stack) {
    const cubeBy = new Map(((cube && cube.orders) || []).map((o) => [o.order, o]));
    const out = [RESULT_COLUMNS.join(',')];
    for (const o of stack.orders) {
      const c = cubeBy.get(o.order);
      out.push([o.order, o.cases, c ? c.pallets : 0, o.pallets, o.unplacedCases].map(csvField).join(','));
    }
    return out.join('\n') + '\n';
  }

  return { COLUMNS, RESULT_COLUMNS, parseCsv, linesFromCsv, linesToCsv, estimate, suggestFill, resultsToCsv };
});
