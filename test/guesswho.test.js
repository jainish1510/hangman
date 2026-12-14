const test = require('node:test');
const assert = require('node:assert');
const G = require('../js/guesswho.js');

test('cast is 24 distinct characters with unique names', () => {
  assert.strictEqual(G.CAST.length, 24);
  assert.strictEqual(new Set(G.CAST.map((c) => c.name)).size, 24);
  const key = (c) => JSON.stringify({ ...c, name: 0 });
  assert.strictEqual(new Set(G.CAST.map(key)).size, 24);
});
test('every strategy identifies every character, and the last face is the secret', () => {
  for (const s of Object.keys(G.STRATEGIES)) for (const n of [8, 16, 24]) {
    const cast = G.CAST.slice(0, n);
    for (const sec of cast) { const g = G.playGame(sec, s, cast, G.rng(7)); assert.ok(g.solved, `${s} ${n} ${sec.name}`); }
  }
});
test('a yes/no question needs at least log2(n) answers; even split is close to that and beats naming', () => {
  const mean = {};
  for (const s of Object.keys(G.STRATEGIES)) {
    let tot = 0, runs = 0;
    for (let rep = 0; rep < (s === 'random' ? 30 : 1); rep++) for (const sec of G.CAST) { tot += G.playGame(sec, s, G.CAST, G.rng(rep + 1)).count; runs++; }
    mean[s] = tot / runs;
  }
  assert.ok(mean.info >= Math.log2(24) - 1e-9, JSON.stringify(mean));
  assert.ok(mean.info < 6.5, JSON.stringify(mean));
  assert.ok(mean.info < mean.random && mean.random < mean.name, JSON.stringify(mean));
});
test('split bits are 1 for an even split and 0 for a useless question', () => {
  const half = G.CAST.slice(0, 4);
  const q = { test: (c) => c === half[0] || c === half[1] };
  assert.ok(Math.abs(G.split(q, half).bits - 1) < 1e-9);
  assert.strictEqual(G.split({ test: () => true }, half).bits, 0);
});
