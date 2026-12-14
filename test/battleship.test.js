const test = require('node:test');
const assert = require('node:assert');
const B = require('../js/battleship.js');

test('placement counts match the geometry', () => {
  // a ship of length n has 2 * (10 - n + 1) * 10 placements
  B.FLEET.forEach((s, k) => assert.strictEqual(B.PLACE[k].length, 2 * (10 - s.size + 1) * 10, s.name));
  assert.strictEqual(B.cellName(44), 'E5');
  assert.strictEqual(B.cellName(0), 'A1');
  assert.strictEqual(B.cellName(99), 'J10');
});

test('random layouts are legal: right sizes, no overlap, in bounds', () => {
  const rand = B.rng(1);
  for (let t = 0; t < 200; t++) {
    const L = B.randomLayout(rand);
    const seen = new Set();
    L.ships.forEach((p, k) => {
      assert.strictEqual(p.length, B.FLEET[k].size);
      for (const c of p) { assert.ok(!seen.has(c)); seen.add(c); assert.strictEqual(L.grid[c], k); }
      const rows = new Set(p.map(B.rowOf)), cols = new Set(p.map(B.colOf));
      assert.ok(rows.size === 1 || cols.size === 1, 'ships are straight');
    });
    assert.strictEqual(seen.size, 17);
  }
});

test('on an empty board the sampler gives about 17% hit chance, centre above corner', () => {
  const st = B.newState();
  const s = B.sample(st, 3000, B.rng(2));
  assert.strictEqual(s.layouts.length, 3000);
  const an = B.analyze(st, s.layouts);
  const mean = an.cells.reduce((a, e) => a + e.pHit, 0) / 100;
  assert.ok(Math.abs(mean - 0.17) < 0.005, 'mean ' + mean);
  assert.ok(an.cells[44].pHit > an.cells[0].pHit * 2, 'centre vs corner');
});

test('sampled layouts agree with every miss, hit and sunk report', () => {
  const rand = B.rng(3);
  for (let g = 0; g < 8; g++) {
    const L = B.randomLayout(rand), st = B.newState();
    // play 25 random shots, then check the sampler
    const cells = B.unknownCells(st);
    for (let i = 0; i < 25; i++) {
      const u = B.unknownCells(st);
      B.applyShot(L, st, u[Math.floor(rand() * u.length)]);
    }
    const s = B.sample(st, 200, rand);
    assert.ok(s.layouts.length > 0, 'sampler found layouts, game ' + g);
    for (const x of s.layouts) {
      for (let c = 0; c < 100; c++) {
        if (st.cells[c] === 1) assert.strictEqual(x.grid[c], -1, 'miss cell is empty');
        if (st.cells[c] === 2) assert.ok(x.grid[c] >= 0, 'hit cell is covered');
      }
      for (const id of Object.keys(st.sunk)) {
        const p = x.ships[B.SHIP_INDEX[id]];
        assert.ok(p.every((c) => st.cells[c] === 2) && p.includes(st.sunk[id]), 'sunk ship fits the hits');
      }
      B.afloat(st).forEach((k) => assert.ok(!x.ships[k].every((c) => st.cells[c] === 2), 'a fully hit ship would be sunk'));
    }
  }
});

test('contradictory reports give no layouts', () => {
  const st = B.newState();
  st.cells[0] = 2; st.sunk.carrier = 0; // sunk carrier but only one hit
  const s = B.sample(st, 50, B.rng(4));
  assert.strictEqual(s.layouts.length, 0);
  assert.ok(s.impossible);
});

test('the true layout is always among the possibilities (it is never ruled out)', () => {
  const rand = B.rng(5);
  const L = B.randomLayout(rand), st = B.newState();
  for (let i = 0; i < 30; i++) { const u = B.unknownCells(st); B.applyShot(L, st, u[Math.floor(rand() * u.length)]); }
  // every ship cell not yet shot must have a nonzero chance
  const an = B.analyze(st, B.sample(st, 4000, rand).layouts);
  for (let c = 0; c < 100; c++) if (L.grid[c] >= 0 && st.cells[c] === 0) assert.ok(an.cells[c].pHit > 0, 'cell ' + c);
});

test('outcome probabilities add up and bits are within range', () => {
  const st = B.newState();
  const an = B.analyze(st, B.sample(st, 1000, B.rng(6)).layouts);
  for (const e of an.cells) {
    assert.ok(Math.abs(e.counts.reduce((a, b) => a + b, 0) - 1000) < 1e-9);
    assert.ok(e.bits >= 0 && e.bits <= Math.log2(B.OUTCOMES) + 1e-9);
    assert.ok(Math.abs(e.pMiss + e.pHit - 1) < 1e-12);
  }
});

test('every strategy finishes a game, shoots each square at most once, and only reports real sinkings', () => {
  for (const strat of Object.keys(B.STRATEGIES)) {
    const rand = B.rng(7);
    const L = B.randomLayout(rand);
    const g = B.playGame(L, strat, rand, { n: 60 });
    const cells = g.shots.map((s) => s.cell);
    assert.strictEqual(new Set(cells).size, cells.length, strat + ' repeats a shot');
    assert.ok(g.count >= 17 && g.count <= 100, strat);
    assert.strictEqual(g.shots.filter((s) => s.result === 'sunk').length, 5, strat);
    for (const s of g.shots) assert.strictEqual(L.grid[s.cell] >= 0, s.result !== 'miss');
  }
});

test('smart strategies beat random on average', () => {
  const mean = (strat, n, opts) => { let t = 0; for (let i = 0; i < n; i++) { const r = B.rng(100 + i); t += B.playGame(B.randomLayout(r), strat, r, opts).count; } return t / n; };
  const random = mean('random', 40), hunt = mean('hunt', 40), dens = mean('density', 40);
  assert.ok(hunt < random - 8, `hunt ${hunt} vs random ${random}`);
  assert.ok(dens < hunt, `density ${dens} vs hunt ${hunt}`);
});

test('total layout estimate is sensible', () => {
  const bits = B.estimateTotalBits(B.rng(8), 100000);
  assert.ok(bits > 30 && bits < 40, 'bits ' + bits);
});
