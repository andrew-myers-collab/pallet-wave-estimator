// Inline SVG diagram of one pallet's layers (side view). Pure string builder, no DOM access.
// The colors come from CSS classes c0..c7, so the page controls the theme.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Diagram = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLOR_COUNT = 8;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r1 = (x) => Math.round(x * 10) / 10;

  // Map each item name to a color index, in order of first use.
  function colorMap(pallets) {
    const map = new Map();
    for (const p of pallets) for (const l of p.layers) if (!map.has(l.item)) map.set(l.item, map.size % COLOR_COUNT);
    return map;
  }

  // pallet: one entry from Stacking.estimate().pallets
  // opts: { maxHeightCm, colors (Map), fmtLen (cm -> text) }
  function palletSvg(pallet, opts) {
    const maxH = Number(opts.maxHeightCm);
    const colors = opts.colors || colorMap([pallet]);
    const fmt = opts.fmtLen || ((cm) => r1(cm) + ' cm');
    const W = 250, top = 16, plotH = 150, deck = 8, x0 = 70, bw = 160;
    const H = top + plotH + deck + 6;
    const scale = plotH / maxH;
    let y = top + plotH;
    const parts = [];
    parts.push('<line class="maxline" x1="' + (x0 - 8) + '" y1="' + top + '" x2="' + (x0 + bw + 8) + '" y2="' + top + '"/>');
    parts.push('<text class="axis" x="' + (x0 - 12) + '" y="' + (top + 4) + '" text-anchor="end">' + esc(fmt(maxH)) + '</text>');
    pallet.layers.forEach((l, i) => {
      const h = l.heightCm * scale;
      y -= h;
      const tip = l.item + ' (' + l.order + '): ' + l.cases + ' cases, ' + (l.pattern === 'pinwheel' ? 'pinwheel pattern' : l.alongL + ' x ' + l.alongW + ' grid');
      parts.push('<g><title>' + esc('Layer ' + (i + 1) + ' - ' + tip) + '</title>' +
        '<rect class="layer c' + (colors.get(l.item) || 0) + '" x="' + x0 + '" y="' + r1(y) + '" width="' + bw + '" height="' + r1(h) + '"/>' +
        (h >= 13 ? '<text class="lbl" x="' + (x0 + 6) + '" y="' + r1(y + h / 2 + 4) + '">' + esc(trunc(l.item, 16) + ' x' + l.cases) + '</text>' : '') +
        '</g>');
    });
    parts.push('<rect class="deck" x="' + (x0 - 6) + '" y="' + (top + plotH) + '" width="' + (bw + 12) + '" height="' + deck + '"/>');
    const label = pallet.id + ': ' + pallet.layers.length + ' layers, ' + fmt(pallet.heightCm) + ' high';
    return '<svg class="pallet-svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(label) + '">' +
      '<title>' + esc(label) + '</title>' + parts.join('') + '</svg>';
  }

  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  return { COLOR_COUNT, colorMap, palletSvg };
});
