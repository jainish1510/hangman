// Plays many Battleship games with each strategy and saves data/bs-sim.js.
// Every strategy plays the SAME random hidden layouts, so the comparison is paired.
const fs = require('fs');
const path = require('path');
const B = require('../js/battleship.js');
const GAMES = +process.env.GAMES || 300;
const SAMPLES = +process.env.SAMPLES || 150;
const SEED = 20261214;
const strategies = Object.keys(B.STRATEGIES);
const out = { size: B.SIZE, sizes: B.FLEET.map((f) => ({ len: f.len, wide: f.wide })), games: GAMES, samples: SAMPLES, seed: SEED, strategies, counts: {}, mean: {}, totalBits: B.estimateTotalBits(B.rng(SEED), 100000) };
const t0 = Date.now();
for (const s of strategies) {
  const hist = Array(B.N + 1).fill(0);
  let sum = 0;
  for (let g = 0; g < GAMES; g++) {
    const layout = B.randomLayout(B.rng(SEED + g));   // layout g is the same for every strategy
    const rand = B.rng(SEED * 7 + g);
    const n = B.playGame(layout, s, rand, { n: SAMPLES }).count;
    hist[n]++; sum += n;
  }
  out.counts[s] = hist; out.mean[s] = sum / GAMES;
  console.log(s.padEnd(8), 'mean shots', (sum / GAMES).toFixed(1), ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'bs-sim.js'), 'window.BS_SIM=' + JSON.stringify(out) + ';\n');
console.log('total layouts ~ 2^' + out.totalBits.toFixed(1), '| wrote data/bs-sim.js');
