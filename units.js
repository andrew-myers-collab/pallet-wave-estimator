// Unit conversion between metric and imperial. Pure functions, no DOM access.
// All calculation modules work in metric (cm, kg, cm3). The page converts at the edge.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Units = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CM_PER_IN = 2.54;
  const KG_PER_LB = 0.45359237;
  const CM3_PER_FT3 = 28316.846592;

  const SYSTEMS = ['metric', 'imperial'];
  // Metric value = input value x factor.
  const FACTOR = {
    metric: { length: 1, weight: 1, volume: 1, ratio: 1 },
    imperial: { length: CM_PER_IN, weight: KG_PER_LB, volume: CM3_PER_FT3, ratio: 1 },
  };
  const LABELS = {
    metric: { length: 'cm', weight: 'kg', volume: 'cm3' },
    imperial: { length: 'in', weight: 'lb', volume: 'ft3' },
  };
  // Which kind of unit each setting uses.
  const SETTING_KINDS = {
    vol: 'volume', fill: 'ratio', wt: 'weight',
    palletL: 'length', palletW: 'length', maxH: 'length',
    truckL: 'length', truckW: 'length', truckPayload: 'weight', palletTare: 'weight',
    truckH: 'length', // blank = no pallet stacking in the truck
  };
  const LINE_KINDS = { length: 'length', width: 'length', height: 'length', weight: 'weight' };

  const DEFAULTS = {
    metric: { vol: '', fill: '0.85', wt: '1000', palletL: '120', palletW: '100', maxH: '150', truckL: '1615', truckW: '259', truckPayload: '20000', palletTare: '20', truckH: '' },
    imperial: { vol: '', fill: '0.85', wt: '2200', palletL: '48', palletW: '40', maxH: '60', truckL: '636', truckW: '102', truckPayload: '44000', palletTare: '45', truckH: '' },
  };

  function check(system) {
    if (!SYSTEMS.includes(system)) throw new RangeError('Unknown unit system: ' + system);
  }

  const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

  function toMetric(n, kind, system) { check(system); return n * FACTOR[system][kind]; }
  function fromMetric(n, kind, system) { check(system); return n / FACTOR[system][kind]; }
  function label(kind, system) { check(system); return LABELS[system][kind]; }

  // Convert one text value. Blank or non-numeric text stays as it is.
  function convertText(text, kind, from, to) {
    const s = String(text == null ? '' : text).trim();
    if (s === '' || from === to) return text == null ? '' : String(text);
    const n = Number(s);
    if (!Number.isFinite(n)) return String(text);
    return String(round(fromMetric(toMetric(n, kind, from), kind, to), 3));
  }

  // Convert one field and keep its exact metric value in `exact` (a map).
  // When the shown text still matches the stored exact value, the exact value is the source.
  // This stops drift from the 3-decimal rounding when the user does not edit the field.
  function convertField(src, k, kind, from, to, exact) {
    const text = src[k];
    const s = String(text == null ? '' : text).trim();
    const old = src._exact && src._exact[k];
    if (s === '' || from === to) {
      if (Number.isFinite(old) && s !== '') exact[k] = old;
      return text == null ? '' : String(text);
    }
    const n = Number(s);
    if (!Number.isFinite(n)) return String(text);
    const same = Number.isFinite(old) && round(fromMetric(old, kind, from), 3) === n;
    const metric = same ? old : toMetric(n, kind, from);
    exact[k] = metric;
    return String(round(fromMetric(metric, kind, to), 3));
  }

  function convertAll(src, kinds, from, to) {
    const out = Object.assign({}, src);
    delete out._exact;
    const exact = {};
    for (const k of Object.keys(kinds)) out[k] = convertField(src, k, kinds[k], from, to, exact);
    if (Object.keys(exact).length) out._exact = exact;
    return out;
  }

  function convertSettings(settings, from, to) {
    const out = convertAll(settings, SETTING_KINDS, from, to);
    // Old behavior: only the known setting keys, plus the hidden exact values.
    const keep = {};
    for (const k of Object.keys(SETTING_KINDS)) keep[k] = out[k];
    if (out._exact) keep._exact = out._exact;
    return keep;
  }

  function convertLines(lines, from, to) {
    return lines.map((l) => convertAll(l, LINE_KINDS, from, to));
  }

  // Full-precision metric copy of the lines, for calculation. Bad text stays bad.
  function linesToMetric(lines, system) {
    check(system);
    if (system === 'metric') return lines.map((l) => Object.assign({}, l));
    return lines.map((l) => {
      const o = Object.assign({}, l);
      for (const k of Object.keys(LINE_KINDS)) {
        const s = String(l[k] == null ? '' : l[k]).trim();
        const n = Number(s);
        o[k] = s !== '' && Number.isFinite(n) ? String(toMetric(n, LINE_KINDS[k], system)) : l[k];
      }
      return o;
    });
  }

  // Settings as numbers in metric. Blank or bad text gives NaN (a blank volume is derived).
  function settingsToMetric(settings, system) {
    check(system);
    const out = {};
    for (const k of Object.keys(SETTING_KINDS)) {
      const s = String(settings[k] == null ? '' : settings[k]).trim();
      out[k] = s === '' ? NaN : toMetric(Number(s), SETTING_KINDS[k], system);
    }
    // A blank volume means: derive it from footprint x stack height x fill factor.
    if (!Number.isFinite(out.vol)) out.vol = derivedVolumeCm3(out);
    return out;
  }

  // Usable volume = footprint x stack height x fill factor. NaN when an input is missing.
  function derivedVolumeCm3(m) {
    const v = m.palletL * m.palletW * m.maxH * m.fill;
    return v > 0 && Number.isFinite(v) ? v : NaN;
  }

  function defaultSettings(system) { check(system); return Object.assign({}, DEFAULTS[system]); }

  // Large volume for display: m3 in metric, ft3 in imperial.
  function displayVolume(cm3, system) {
    check(system);
    return system === 'metric' ? { value: cm3 / 1e6, unit: 'm3' } : { value: cm3 / CM3_PER_FT3, unit: 'ft3' };
  }

  return {
    SYSTEMS, SETTING_KINDS, LINE_KINDS, CM_PER_IN, KG_PER_LB, CM3_PER_FT3,
    toMetric, fromMetric, label, convertText, convertSettings, convertLines,
    linesToMetric, settingsToMetric, derivedVolumeCm3, defaultSettings, displayVolume,
  };
});
