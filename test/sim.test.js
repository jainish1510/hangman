const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../js/solver.js');

const load = (f, g) => { global.window = {}; eval(fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8')); return window[g]; };
const COMMON = load('words-common.js', 'WORDS_COMMON').split(' ');
const SIM = load('sim.js', 'SIM');

// A deliberately simple, independent re-implementation of "Safest hit" (no solver code used).
function naiveSafeMisses(secret, pool) {
  let cands = pool.filter((w) => w.length === secret.length);
  const guessed = new Set();
  let misses = 0;
  const solved = () => [...secret].every((c) => guessed.has(c));
  while (!solved()) {
    let bestL = null, bestC = -1;
    for (const l of 'abcdefghijklmnopqrstuvwxyz') {
      if (guessed.has(l)) continue;
      const c = cands.filter((w) => w.includes(l)).length;
      if (c > bestC) { bestC = c; bestL = l; } // ties: alphabetical, like the solver
    }
    guessed.add(bestL);
    if (!secret.includes(bestL)) misses++;
    const pat = [...secret].map((c) => (c === bestL ? c : null));
    cands = cands.filter((w) => [...w].every((c, i) => (secret[i] === bestL ? c === bestL : c !== bestL)));
  }
  return misses;
}

test('sim data is well formed', () => {
  for (const [L, d] of Object.entries(SIM.lengths)) {
    assert.strictEqual(d.words.length, d.n);
    assert.ok(d.words.every((w) => w.length === +L && COMMON.includes(w)));
    for (const s of SIM.strategies) assert.strictEqual(d.hist[s].reduce((a, b) => a + b, 0), d.n, `${L} ${s}`);
  }
});

test('re-running a slice of the simulation reproduces the stored numbers', () => {
  const d = SIM.lengths[7], pool = COMMON.filter((w) => w.length === 7);
  for (const s of SIM.strategies) {
    const h = Array(27).fill(0);
    for (const w of d.words.slice(0, 40)) h[S.playGame(w, pool, s).misses]++;
    // the 40-word slice can never exceed the stored full-sample counts
    h.forEach((c, i) => assert.ok(c <= d.hist[s][i], `${s} bucket ${i}`));
  }
  // fixed order is exact: recompute the whole stored histogram from the sampled words
  const h = Array(27).fill(0);
  for (const w of d.words) h[S.orderMisses(w, S.FIXED_ORDER)]++;
  assert.deepStrictEqual(h, d.hist.fixed);
});

test('solver "safe" strategy agrees with an independent naive implementation', () => {
  const pool = COMMON.filter((w) => w.length === 5);
  const sample = SIM.lengths[5].words.slice(0, 25);
  for (const w of sample) assert.strictEqual(S.playGame(w, pool, 'safe').misses, naiveSafeMisses(w, pool), w);
});

test('win rate is non-decreasing in misses allowed, and smart strategies beat fixed order', () => {
  for (const [L, d] of Object.entries(SIM.lengths)) {
    const rate = (s, m) => d.hist[s].slice(0, m + 1).reduce((a, b) => a + b, 0) / d.n;
    for (const s of SIM.strategies) for (let m = 1; m <= 10; m++) assert.ok(rate(s, m) >= rate(s, m - 1));
    for (const s of ['safe', 'info', 'balanced']) assert.ok(rate(s, 6) > rate('fixed', 6), `${L} ${s}`);
  }
});
