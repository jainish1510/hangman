// Small shared helpers: formatting, tweening and colours.
window.UI = (function () {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const pct = (x) => {
    if (x === 0) return '0%';
    if (x >= 1) return '100%';
    if (x < 0.001) return '<0.1%';
    if (x > 0.995) return '99.5%';
    return (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%';
  };
  const U = (c) => c.toUpperCase();
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const plural = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many || one + 's');

  // Animate a number from a to b. cb(value) runs every frame. Returns a cancel function.
  function tween(a, b, ms, cb, done) {
    if (reduced() || a === b || ms <= 0) { cb(b); if (done) done(); return () => {}; }
    let raf, t0;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const step = (now) => {
      t0 = t0 || now;
      const t = Math.min(1, (now - t0) / ms);
      cb(a + (b - a) * ease(t));
      if (t < 1) raf = requestAnimationFrame(step); else if (done) done();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }

  // Count an element's text up or down to a new value.
  function countTo(el, to, format) {
    if (el._cancel) el._cancel();
    const from = el._v === undefined ? to : el._v;
    el._v = to;
    el._cancel = tween(from, to, 450, (v) => { el.textContent = format(v); });
  }

  // Series colours (validated: see the dataviz palette check) and marker shapes.
  const SERIES = {
    fixed:    { name: 'Fixed order',      color: 'var(--s1)', shape: 'circle' },
    safe:     { name: 'Safest hit',       color: 'var(--s2)', shape: 'square' },
    info:     { name: 'Most information', color: 'var(--s3)', shape: 'diamond' },
    balanced: { name: 'Balanced',         color: 'var(--s4)', shape: 'triangle' },
    own:      { name: 'Your order',       color: 'var(--s5)', shape: 'cross' },
  };

  // SVG marker centred on (x, y); `size` is the nominal diameter.
  function marker(shape, x, y, size, fill, ring) {
    const r = size / 2;
    const st = `fill="${fill}" stroke="${ring || 'var(--card)'}" stroke-width="2"`;
    switch (shape) {
      case 'square': return `<rect x="${x - r}" y="${y - r}" width="${size}" height="${size}" rx="1.5" ${st}/>`;
      case 'diamond': return `<path d="M${x} ${y - r * 1.25}L${x + r * 1.25} ${y}L${x} ${y + r * 1.25}L${x - r * 1.25} ${y}Z" ${st}/>`;
      case 'triangle': return `<path d="M${x} ${y - r * 1.2}L${x + r * 1.15} ${y + r * 0.9}L${x - r * 1.15} ${y + r * 0.9}Z" ${st}/>`;
      case 'cross': return `<path d="M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}" fill="none" stroke="${fill}" stroke-width="3.5" stroke-linecap="round"/>`;
      default: return `<circle cx="${x}" cy="${y}" r="${r}" ${st}/>`;
    }
  }

  return { reduced, fmt, pct, U, $, $$, plural, tween, countTo, SERIES, marker };
})();
