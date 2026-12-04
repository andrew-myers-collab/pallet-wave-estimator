// Layer-based stacking model. Pure functions, no DOM access. All values are metric.
//
// Model:
// - A layer holds one item, laid out in a grid on the pallet footprint.
// - Cases per layer = best of the two grid rotations, capped by the weight limit.
// - Layers per pallet = floor(max stack height / case height in the vertical direction).
// - Orientation "upright" keeps the case height vertical. "any" lets the model lay a
//   case on any face and picks the face that fits the most cases.
// - Full layers of one item fill whole pallets. The leftover layers (including partial
//   layers) are packed first-fit, heaviest layer first, so heavy layers sit low.
// - Consolidation packs layers from all orders on shared pallets.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Stacking = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ORIENTATIONS = ['upright', 'any'];
  const PATTERNS = ['grid', 'pinwheel'];
  const EPS = 1e-9;
  const fl = (x) => Math.floor(x + EPS);
  const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
  const num = (v) => (v === '' || v == null ? NaN : Number(v));

  // Best grid of cases a x b on a footprint. Tries both rotations.
  function gridFit(PL, PW, a, b) {
    const n1 = fl(PL / a) * fl(PW / b);
    const n2 = fl(PL / b) * fl(PW / a);
    if (n2 > n1) return { perLayer: n2, caseL: b, caseW: a, alongL: fl(PL / b), alongW: fl(PW / a) };
    return { perLayer: n1, caseL: a, caseW: b, alongL: fl(PL / a), alongW: fl(PW / b) };
  }

  // Two-block pinwheel on one layer. A first block of i x j cases sits in a corner.
  // The L-shaped rest is cut into two rectangles in both possible ways. Each rectangle
  // gets its best grid, which may use the rotated case. Integer geometry only.
  // Returns the most cases found. It can equal the plain grid count.
  function pinwheelCount(PL, PW, a, b) {
    let best = gridFit(PL, PW, a, b).perLayer;
    const cells = (x, y) => (x <= 0 || y <= 0 ? 0 : gridFit(x, y, a, b).perLayer);
    for (const [x, y] of [[a, b], [b, a]]) {
      for (let i = 1; i <= fl(PL / x); i++) {
        for (let j = 1; j <= fl(PW / y); j++) {
          const uL = i * x, uW = j * y, rL = PL - uL, rW = PW - uW;
          const n = i * j + Math.max(cells(rL, PW) + cells(uL, rW), cells(PL, rW) + cells(rL, uW));
          if (n > best) best = n;
        }
      }
    }
    return best;
  }

  // Plan one case size. Returns null when not even one case fits.
  // opts.patterns (default ["grid"]): add "pinwheel" to try it. It wins only with strictly more cases.
  function planCase(l, w, h, weightKg, limits, opts) {
    const usePin = !!(opts && Array.isArray(opts.patterns) && opts.patterns.includes('pinwheel'));
    const PL = limits.palletLengthCm, PW = limits.palletWidthCm;
    const MH = limits.maxHeightCm, MW = limits.maxWeightKg;
    // Each option is [footprint a, footprint b, vertical v].
    const options = limits.orientation === 'any' ? [[l, w, h], [l, h, w], [w, h, l]] : [[l, w, h]];
    const weightCap = weightKg > 0 ? fl(MW / weightKg) : Infinity;
    let best = null;
    for (const [a, b, v] of options) {
      const fit = gridFit(PL, PW, a, b);
      const layers = fl(MH / v);
      let pattern = 'grid', count = fit.perLayer;
      if (usePin) {
        const pin = pinwheelCount(PL, PW, a, b);
        if (pin > count) { pattern = 'pinwheel'; count = pin; }
      }
      const perLayer = Math.min(count, weightCap);
      const maxCases = layers < 1 || perLayer < 1 ? 0 : Math.min(perLayer * layers, weightCap);
      if (!best || maxCases > best.maxCases) {
        best = { pattern, maxCases, perLayer, layersByHeight: layers, verticalCm: v, caseL: fit.caseL, caseW: fit.caseW, alongL: fit.alongL, alongW: fit.alongW };
      }
    }
    return best.maxCases > 0 ? best : null;
  }

  function checkLimits(limits) {
    const need = [['palletLengthCm', 'Pallet length'], ['palletWidthCm', 'Pallet width'], ['maxHeightCm', 'Maximum stack height'], ['maxWeightKg', 'Maximum pallet weight']];
    for (const [k, name] of need) {
      if (!(Number(limits[k]) > 0)) throw new RangeError(name + ' must be greater than 0.');
    }
    if (limits.orientation != null && !ORIENTATIONS.includes(limits.orientation)) {
      throw new RangeError('Orientation must be "upright" or "any".');
    }
  }

  function checkPatterns(opts) {
    const p = opts && opts.patterns;
    if (p == null) return;
    if (!Array.isArray(p) || !p.every((x) => PATTERNS.includes(x))) throw new RangeError('Patterns must be a list of "grid" and "pinwheel".');
  }

  function makeLayer(order, item, cases, plan, unitWeight) {
    const layer = {
      order, item, cases,
      heightCm: plan.verticalCm, weightKg: cases * unitWeight,
      caseL: plan.caseL, caseW: plan.caseW, alongL: plan.alongL, alongW: plan.alongW,
      volumeCm3: cases * plan.caseL * plan.caseW * plan.verticalCm,
    };
    if (plan.pattern === 'pinwheel') layer.pattern = 'pinwheel';
    return layer;
  }

  // Merge two partial layers into one mixed layer. Only the loose layers are merged.
  // Rules: same case footprint, heights within 1 cm, cases fit the cells of one full layer,
  // weight within the pallet limit. The merged layer takes the larger height.
  function mergeLayers(layers, MW, warnings) {
    const used = new Set();
    const out = [];
    const partial = (l) => l.cells > 0 && l.cases < l.cells;
    layers.forEach((a, i) => {
      if (used.has(i)) return;
      used.add(i);
      if (partial(a)) {
        const j = layers.findIndex((b, x) => x > i && !used.has(x) && partial(b) &&
          b.caseL === a.caseL && b.caseW === a.caseW && Math.abs(b.heightCm - a.heightCm) <= 1 + EPS &&
          a.cases + b.cases <= Math.min(a.cells, b.cells) && a.weightKg + b.weightKg <= MW + EPS);
        if (j >= 0) {
          const b = layers[j];
          used.add(j);
          const m = Object.assign({}, a, {
            item: a.item + ' + ' + b.item, orders: Array.from(new Set([a.order, b.order])),
            cases: a.cases + b.cases, weightKg: a.weightKg + b.weightKg, volumeCm3: a.volumeCm3 + b.volumeCm3, heightCm: Math.max(a.heightCm, b.heightCm),
            items: [{ item: a.item, order: a.order, cases: a.cases }, { item: b.item, order: b.order, cases: b.cases }],
          });
          warnings.push({ type: 'mixed', message: 'Two partial layers share one layer: ' + m.item + ' (' + m.cases + ' cases).' });
          out.push(m);
          return;
        }
      }
      out.push(a);
    });
    return out;
  }

  function finishPallet(id, layers) {
    return {
      id, layers,
      orders: Array.from(new Set([].concat(...layers.map((l) => l.orders || [l.order])))),
      cases: layers.reduce((s, l) => s + l.cases, 0),
      heightCm: round(layers.reduce((s, l) => s + l.heightCm, 0), 3),
      weightKg: round(layers.reduce((s, l) => s + l.weightKg, 0), 3),
    };
  }

  // First-fit packing of single layers into pallets. Heaviest layer goes first.
  // strategy "best" is best-fit decreasing: tallest layer first, into the pallet it fills most.
  // Each pallet is then sorted heaviest layer first, so heavy layers still sit low.
  function packLayers(layers, MH, MW, strategy) {
    const best = strategy === 'best';
    const sorted = layers.slice().sort(best
      ? (a, b) => b.heightCm - a.heightCm || b.weightKg - a.weightKg
      : (a, b) => b.weightKg - a.weightKg || b.heightCm - a.heightCm);
    const fits = (b, layer) => b.h + layer.heightCm <= MH + EPS && b.w + layer.weightKg <= MW + EPS;
    const bins = [];
    for (const layer of sorted) {
      let bin;
      if (best) { for (const b of bins) if (fits(b, layer) && (!bin || b.h > bin.h)) bin = b; }
      else bin = bins.find((b) => fits(b, layer));
      if (!bin) { bin = { h: 0, w: 0, layers: [] }; bins.push(bin); }
      bin.layers.push(layer); bin.h += layer.heightCm; bin.w += layer.weightKg;
    }
    if (best) for (const b of bins) b.layers.sort((x, y) => y.weightKg - x.weightKg);
    return bins.map((b) => b.layers);
  }

  // Run first-fit and best-fit. Keep the result with fewer pallets, then less wasted height.
  // A tie keeps first-fit.
  function packRefined(layers, MH, MW) {
    const ff = packLayers(layers, MH, MW);
    const bf = packLayers(layers, MH, MW, 'best');
    const waste = (bins) => bins.reduce((s, b) => s + MH - b.reduce((t, l) => t + l.heightCm, 0), 0);
    if (bf.length < ff.length) return bf;
    if (bf.length === ff.length && waste(bf) < waste(ff) - EPS) return bf;
    return ff;
  }

  // limits: { palletLengthCm, palletWidthCm, maxHeightCm, maxWeightKg, orientation }
  // opts: { consolidate, mixLayers, refine } (all default false), patterns (default ["grid"])
  function estimate(lines, limits, opts) {
    checkLimits(limits);
    checkPatterns(opts);
    const refine = !!(opts && opts.refine);
    const consolidate = !!(opts && opts.consolidate);
    const mixLayers = !!(opts && opts.mixLayers);
    const MH = Number(limits.maxHeightCm), MW = Number(limits.maxWeightKg);
    const lim = {
      palletLengthCm: Number(limits.palletLengthCm), palletWidthCm: Number(limits.palletWidthCm),
      maxHeightCm: MH, maxWeightKg: MW, orientation: limits.orientation || 'upright',
    };
    const warnings = [];
    const orderRows = new Map();
    const groups = new Map(); // group key -> { fullPallets: [layers[]], loose: layer[] }
    let skipped = 0;
    const unplacedLines = [];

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
      let row = orderRows.get(orderId);
      if (!row) { row = { order: orderId, lines: 0, cases: 0, weightKg: 0, unplacedCases: 0, pallets: 0 }; orderRows.set(orderId, row); }
      row.lines++; row.cases += qty; row.weightKg += wt * qty;

      const plan = planCase(L, W, H, wt, lim, opts);
      if (!plan) {
        row.unplacedCases += qty;
        unplacedLines.push(n);
        warnings.push({ type: 'unplaceable', line: n, label, message: label + ': one case does not fit the pallet footprint, the stack height, or the weight limit. It is not placed.' });
        return;
      }
      const key = consolidate ? 'ALL' : orderId;
      let g = groups.get(key);
      if (!g) { g = { fullPallets: [], loose: [] }; groups.set(key, g); }

      const item = String(l.item || '').trim() || 'line ' + n;
      // Whole pallets of one item. When weight limits the pallet, the top layer is partial.
      const solid = Math.floor(qty / plan.maxCases);
      for (let p = 0; p < solid; p++) {
        const layers = [];
        for (let left = plan.maxCases; left > 0; left -= plan.perLayer) {
          layers.push(makeLayer(orderId, item, Math.min(left, plan.perLayer), plan, wt));
        }
        g.fullPallets.push(layers);
      }
      // The remainder goes to the shared pool as single layers.
      let left = qty - solid * plan.maxCases;
      while (left > 0) {
        const c = Math.min(left, plan.perLayer);
        const layer = makeLayer(orderId, item, c, plan, wt);
        if (mixLayers) layer.cells = plan.perLayer; // cells of one full layer, used only for merging
        g.loose.push(layer);
        left -= c;
      }
    });

    const pallets = [];
    for (const g of groups.values()) {
      for (const layers of g.fullPallets) pallets.push(finishPallet('P' + (pallets.length + 1), layers));
      const loose = mixLayers ? mergeLayers(g.loose, MW, warnings) : g.loose;
      for (const layers of (refine ? packRefined(loose, MH, MW) : packLayers(loose, MH, MW))) pallets.push(finishPallet('P' + (pallets.length + 1), layers));
    }
    for (const p of pallets) for (const o of p.orders) orderRows.get(o).pallets++;

    const orders = Array.from(orderRows.values()).map((r) => Object.assign({}, r, { weightKg: round(r.weightKg, 3) }));
    const placed = pallets.reduce((s, p) => s + p.cases, 0);
    const totals = {
      orders: orders.length,
      pallets: pallets.length,
      cases: orders.reduce((s, o) => s + o.cases, 0),
      placedCases: placed,
      unplacedCases: orders.reduce((s, o) => s + o.unplacedCases, 0),
      weightKg: round(pallets.reduce((s, p) => s + p.weightKg, 0), 3),
      heightFillPct: pallets.length ? round((pallets.reduce((s, p) => s + p.heightCm, 0) / (pallets.length * MH)) * 100, 1) : 0,
      weightFillPct: pallets.length ? round((pallets.reduce((s, p) => s + p.weightKg, 0) / (pallets.length * MW)) * 100, 1) : 0,
      skippedLines: skipped,
      consolidated: consolidate,
    };
    return { pallets, orders, totals, warnings, unplacedLines, limits: lim };
  }

  // The lines the layer model placed. Run the cube-only estimate on these lines
  // to compare the two methods on the same cases.
  function placedLines(lines, stack) {
    const skip = new Set(stack.unplacedLines);
    return lines.filter((_, i) => !skip.has(i + 1));
  }

  // cubePlaced: cube-only result for placedLines(). cubeAll (optional): cube-only result for all lines.
  // The difference covers only cases that both methods place.
  // The cases the layer model cannot place are reported on their own.
  function compare(cubePlaced, stack, cubeAll) {
    const cubePallets = stack.totals.consolidated ? cubePlaced.totals.pooledPallets : cubePlaced.totals.pallets;
    const cubeAllPallets = cubeAll ? (stack.totals.consolidated ? cubeAll.totals.pooledPallets : cubeAll.totals.pallets) : cubePallets;
    const layerPallets = stack.totals.pallets;
    return {
      cubePallets, layerPallets,
      difference: layerPallets - cubePallets,
      differencePct: cubePallets ? round(((layerPallets - cubePallets) / cubePallets) * 100, 1) : 0,
      unplacedCases: stack.totals.unplacedCases,
      unplacedLines: stack.unplacedLines.length,
      cubePalletsForUnplaced: cubeAllPallets - cubePallets,
    };
  }

  return { ORIENTATIONS, PATTERNS, gridFit, pinwheelCount, planCase, packLayers, packRefined, estimate, placedLines, compare };
});
