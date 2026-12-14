const test = require('node:test');
const assert = require('node:assert');
const B = require('../js/battleship.js');

// The engine must work for any board size and fleet, not just the classic one.
const CONFIGS = [
  { size: 10, sizes: [5, 4, 3, 3, 2] },
  { size: 6, sizes: [3, 2, 2] },
  { size: 8, sizes: [4, 3, 1] },
  { size: 12, sizes: [6, 5, 4, 3, 3, 2] },
  { size: 5, sizes: [2, 1] },
  { size: 9, sizes: [{ len: 4, wide: 2 }, { len: 3, wide: 2 }, 3, 2] },
  { size: 14, sizes: [{ len: 5, wide: 2 }, { len: 2, wide: 2 }, 4, 3, 3, 2, 1] },
];
const each = (name, fn) => {
  for (const cfg of CONFIGS) {
    test(`${name} [${cfg.size}x${cfg.size}, ships ${cfg.sizes.join('-')}]`, () => {
      B.configure(cfg);
      try { fn(cfg); } finally { B.configure(); }
    });
  }
};
const cellsTotal = (cfg) => B.makeFleet(cfg.sizes).reduce((a, f) => a + f.size, 0);

each('placement counts match the geometry', (cfg) => {
  B.FLEET.forEach((s, k) => {
    // both directions, except a square or 1-square ship which has only one orientation
    const expect = (s.len === s.wide ? 1 : 2) * (cfg.size - s.wide + 1) * (cfg.size - s.len + 1);
    assert.strictEqual(B.PLACE[k].length, expect, s.name);
  });
  assert.strictEqual(B.N, cfg.size * cfg.size);
  assert.strictEqual(B.cellName(0), 'A1');
  assert.strictEqual(B.cellName(B.N - 1), 'ABCDEFGHIJKLMNO'[cfg.size - 1] + cfg.size);
});

each('random layouts are legal: right sizes, no overlap, in bounds', (cfg) => {
  const rand = B.rng(1);
  for (let t = 0; t < 100; t++) {
    const L = B.randomLayout(rand);
    const seen = new Set();
    L.ships.forEach((p, k) => {
      assert.strictEqual(p.length, B.FLEET[k].size);
      for (const c of p) { assert.ok(!seen.has(c)); seen.add(c); assert.strictEqual(L.grid[c], k); assert.ok(c >= 0 && c < B.N); }
      const rows = new Set(p.map(B.rowOf)), cols = new Set(p.map(B.colOf)), f = B.FLEET[k];
      assert.ok(rows.size * cols.size === f.size && Math.min(rows.size, cols.size) === f.wide, 'ships are solid rectangles of the right width');
    });
    assert.strictEqual(seen.size, cellsTotal(cfg));
  }
});

each('on an empty board the mean hit chance equals the share of squares that hold ship', (cfg) => {
  const st = B.newState();
  const s = B.sample(st, 3000, B.rng(2));
  assert.strictEqual(s.layouts.length, 3000);
  const an = B.analyze(st, s.layouts);
  const mean = an.cells.reduce((a, e) => a + e.pHit, 0) / B.N;
  assert.ok(Math.abs(mean - cellsTotal(cfg) / B.N) < 0.005, 'mean ' + mean);
});

each('sampled layouts agree with every miss, hit and sunk report', (cfg) => {
  const rand = B.rng(3);
  for (let g = 0; g < 6; g++) {
    const L = B.randomLayout(rand), st = B.newState();
    const shots = Math.floor(B.N * 0.3);
    for (let i = 0; i < shots; i++) { const u = B.unknownCells(st); B.applyShot(L, st, u[Math.floor(rand() * u.length)]); }
    const s = B.sample(st, 150, rand);
    assert.ok(s.layouts.length > 0, 'sampler found layouts, game ' + g);
    for (const x of s.layouts) {
      for (let c = 0; c < B.N; c++) {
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

each('the true layout is never ruled out', () => {
  const rand = B.rng(5);
  const L = B.randomLayout(rand), st = B.newState();
  for (let i = 0; i < Math.floor(B.N * 0.25); i++) { const u = B.unknownCells(st); B.applyShot(L, st, u[Math.floor(rand() * u.length)]); }
  const an = B.analyze(st, B.sample(st, 4000, rand).layouts);
  for (let c = 0; c < B.N; c++) if (L.grid[c] >= 0 && st.cells[c] === 0) assert.ok(an.cells[c].pHit > 0, 'cell ' + c);
});

each('outcome probabilities add up and bits are within range', () => {
  const st = B.newState();
  const an = B.analyze(st, B.sample(st, 800, B.rng(6)).layouts);
  for (const e of an.cells) {
    assert.ok(Math.abs(e.counts.reduce((a, b) => a + b, 0) - 800) < 1e-9);
    assert.ok(e.bits >= 0 && e.bits <= Math.log2(B.OUTCOMES) + 1e-9);
    assert.ok(Math.abs(e.pMiss + e.pHit - 1) < 1e-12);
  }
});

each('every strategy finishes, never repeats a shot, and reports real sinkings', (cfg) => {
  for (const strat of Object.keys(B.STRATEGIES)) {
    const rand = B.rng(7);
    const L = B.randomLayout(rand);
    const g = B.playGame(L, strat, rand, { n: 50 });
    const cells = g.shots.map((s) => s.cell);
    assert.strictEqual(new Set(cells).size, cells.length, strat + ' repeats a shot');
    assert.ok(g.count >= cellsTotal(cfg) && g.count <= B.N, strat);
    assert.strictEqual(g.shots.filter((s) => s.result === 'sunk').length, cfg.sizes.length, strat);
    for (const s of g.shots) assert.strictEqual(L.grid[s.cell] >= 0, s.result !== 'miss');
  }
});

test('contradictory reports give no layouts', () => {
  B.configure();
  const st = B.newState();
  st.cells[0] = 2; st.sunk.s0 = 0; // sunk the carrier but only one hit
  const s = B.sample(st, 50, B.rng(4));
  assert.strictEqual(s.layouts.length, 0);
  assert.ok(s.impossible);
});

test('smart strategies beat random on average (classic setup)', () => {
  B.configure();
  const mean = (strat, n) => { let t = 0; for (let i = 0; i < n; i++) { const r = B.rng(100 + i); t += B.playGame(B.randomLayout(r), strat, r).count; } return t / n; };
  const random = mean('random', 40), hunt = mean('hunt', 40), dens = mean('density', 40);
  assert.ok(hunt < random - 8, `hunt ${hunt} vs random ${random}`);
  assert.ok(dens < hunt, `density ${dens} vs hunt ${hunt}`);
});

test('layout-count estimate matches a brute-force count on tiny setups', () => {
  for (const cfg of [{ size: 4, sizes: [2, 1] }, { size: 4, sizes: [3, 2] }, { size: 5, sizes: [3, 2, 2] }, { size: 4, sizes: [{ len: 2, wide: 2 }, 2] }, { size: 5, sizes: [{ len: 3, wide: 2 }, 2] }]) {
    B.configure(cfg);
    // brute force: count every non-overlapping choice of one placement per ship
    let count = 0;
    const rec = (k, occ) => {
      if (k === B.FLEET.length) { count++; return; }
      for (const p of B.PLACE[k]) if (p.every((c) => !occ.has(c))) { const o = new Set(occ); p.forEach((c) => o.add(c)); rec(k + 1, o); }
    };
    rec(0, new Set());
    const est = Math.pow(2, B.estimateTotalBits(B.rng(9), 40000));
    assert.ok(Math.abs(est - count) / count < 0.03, `${JSON.stringify(cfg)}: exact ${count}, estimate ${est.toFixed(0)}`);
  }
  B.configure();
});

test('fleet names are unique and sizes come out largest first', () => {
  const f = B.makeFleet([2, 5, 3, 3, 3, 1]);
  assert.deepStrictEqual(f.map((x) => x.size), [5, 3, 3, 3, 2, 1]);
  assert.strictEqual(new Set(f.map((x) => x.name)).size, f.length);
  assert.strictEqual(new Set(f.map((x) => x.id)).size, f.length);
});

test('ships are at most 2 wide; 1-long ships cannot be 2 wide; wide ships get wide names', () => {
  const f = B.makeFleet([{ len: 4, wide: 5 }, { len: 1, wide: 2 }, { len: 3, wide: 2 }]);
  assert.ok(f.every((x) => x.wide <= 2));
  assert.deepStrictEqual(f.map((x) => [x.len, x.wide]), [[4, 2], [3, 2], [1, 1]]);
  assert.strictEqual(new Set(f.map((x) => x.name)).size, f.length);
});
