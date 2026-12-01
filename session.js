// Session save and restore. Pure functions, no DOM or storage access.
// The page does the localStorage calls (in try/catch) and passes the text here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./units.js'), require('./stacking.js'));
  else root.Session = factory(root.Units, root.Stacking);
})(typeof self !== 'undefined' ? self : this, function (Units, Stacking) {
  'use strict';

  const VERSION = 1;
  const STORAGE_KEY = 'pallet-wave-session';
  const LINE_KEYS = ['order', 'item', 'qty', 'length', 'width', 'height', 'weight'];
  const MAX_LINES = 2000;
  const MAX_TEXT = 200;

  function defaultState() {
    return { version: VERSION, units: 'metric', orientation: 'upright', consolidate: false, settings: Units.defaultSettings('metric'), lines: [] };
  }

  function text(v, fallback) {
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    if (typeof v === 'string') return v.slice(0, MAX_TEXT);
    return fallback;
  }

  // Keep only finite numbers for known fields. Returns null when nothing is left.
  function exactMap(v, kinds) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    for (const k of Object.keys(kinds)) if (typeof v[k] === 'number' && Number.isFinite(v[k])) out[k] = v[k];
    return Object.keys(out).length ? out : null;
  }

  // Make any object into a valid state. Bad fields fall back to defaults.
  function normalize(raw) {
    const units = raw && Units.SYSTEMS.includes(raw.units) ? raw.units : 'metric';
    const base = Units.defaultSettings(units);
    const rs = raw && raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const settings = {};
    for (const k of Object.keys(base)) settings[k] = text(rs[k], base[k]);
    const sx = exactMap(rs._exact, Units.SETTING_KINDS);
    if (sx) settings._exact = sx;
    const lines = (raw && Array.isArray(raw.lines) ? raw.lines : []).slice(0, MAX_LINES).map((l) => {
      const o = {};
      for (const k of LINE_KEYS) o[k] = text(l && l[k], '');
      const lx = exactMap(l && l._exact, Units.LINE_KINDS);
      if (lx) o._exact = lx;
      return o;
    });
    return {
      version: VERSION, units,
      orientation: raw && Stacking.ORIENTATIONS.includes(raw.orientation) ? raw.orientation : 'upright',
      consolidate: !!(raw && raw.consolidate === true),
      settings, lines,
    };
  }

  function serialize(state) { return JSON.stringify(normalize(state)); }

  // Returns a state, or null when the text is missing or not a saved session.
  function restore(textValue) {
    if (typeof textValue !== 'string' || textValue === '') return null;
    let raw;
    try { raw = JSON.parse(textValue); } catch (e) { return null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== VERSION) return null;
    return normalize(raw);
  }

  return { VERSION, STORAGE_KEY, LINE_KEYS, defaultState, normalize, serialize, restore };
});
