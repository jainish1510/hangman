// Plays many games with each strategy and saves data/sim.js.
// Secrets are drawn from the common word list; the solver knows that list.
// Every strategy plays the SAME secret words, so the comparison is fair.
const fs = require('fs');
const path = require('path');
const S = require('../js/solver.js');
const src = fs.readFileSync(path.join(__dirname, '..', 'data', 'words-common.js'), 'utf8');
const common = src.match(/"(.*)"/)[1].split(' ');
const PER_LENGTH = +process.env.PER_LENGTH || 300;
const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const STRATS = Object.keys(S.STRATEGIES);

function rng(seed) { // mulberry32, so results are reproducible
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rand = rng(20261214);
const out = { dict: 'common', source: 'SCOWL via wordlist-english, levels 10/20/35', seed: 20261214, strategies: STRATS, lengths: {} };
const t0 = Date.now();
for (const L of LENGTHS) {
  const pool = common.filter((w) => w.length === L);
  const sample = pool.slice();
  for (let i = sample.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [sample[i], sample[j]] = [sample[j], sample[i]]; }
  const words = sample.slice(0, PER_LENGTH);
  const hist = {};
  for (const s of STRATS) {
    const h = Array(27).fill(0);
    for (const w of words) h[S.playGame(w, pool, s).misses]++;
    hist[s] = h;
  }
  out.lengths[L] = { pool: pool.length, n: words.length, words, hist };
  console.log('length', L, 'pool', pool.length, 'n', words.length, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'sim.js'), 'window.SIM=' + JSON.stringify(out) + ';\n');
console.log('wrote data/sim.js', (fs.statSync(path.join(__dirname, '..', 'data', 'sim.js')).size / 1024).toFixed(0) + ' KB');
