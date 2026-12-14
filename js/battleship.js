// Battleship solver engine. Works in the browser (window.Battleship) and in Node (require).
//
// Board: 10x10, cell index = row * 10 + col. Columns are A-J, rows 1-10 (so index 44 is E5).
// State: { cells: Uint8Array(100), sunk: { shipId: lastCellShot } }
//   cells: 0 = not shot, 1 = miss, 2 = hit.  `sunk` lists ships the game said were sunk, with the
//   shot that sank each (the game does not say which cells belong to which ship; we work that out).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Battleship = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const SIZE = 10, N = 100;
  const FLEET = [
    { id: 'carrier', name: 'Carrier', size: 5 },
    { id: 'battleship', name: 'Battleship', size: 4 },
    { id: 'cruiser', name: 'Cruiser', size: 3 },
    { id: 'submarine', name: 'Submarine', size: 3 },
    { id: 'destroyer', name: 'Destroyer', size: 2 },
  ];
  const SHIP_INDEX = Object.fromEntries(FLEET.map((s, i) => [s.id, i]));
  const COLS = 'ABCDEFGHIJ';
  const cellName = (i) => COLS[i % SIZE] + (Math.floor(i / SIZE) + 1);
  const rowOf = (i) => Math.floor(i / SIZE), colOf = (i) => i % SIZE;

  // Every way each ship can sit on the board: PLACE[shipIndex] = array of arrays of cell indices.
  const PLACE = FLEET.map((s) => {
    const out = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (c + s.size <= SIZE) out.push(Array.from({ length: s.size }, (_, k) => r * SIZE + c + k));
      if (r + s.size <= SIZE) out.push(Array.from({ length: s.size }, (_, k) => (r + k) * SIZE + c));
    }
    return out;
  });
  // COVER[shipIndex][cell] = the placements of that ship that include the cell.
  const COVER = PLACE.map((list) => {
    const by = Array.from({ length: N }, () => []);
    for (const p of list) for (const c of p) by[c].push(p);
    return by;
  });

  function rng(seed) { // mulberry32: small, fast, reproducible
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pickOne = (arr, rand) => arr[Math.floor(rand() * arr.length)];

  const newState = () => ({ cells: new Uint8Array(N), sunk: {} });
  const cloneState = (s) => ({ cells: s.cells.slice(), sunk: { ...s.sunk } });
  const afloat = (state) => FLEET.map((s, i) => i).filter((i) => !(FLEET[i].id in state.sunk));
  const allSunk = (state) => Object.keys(state.sunk).length === FLEET.length;

  // Placements of a sunk ship that fit what we know: all hits, and including the sinking shot.
  function sunkCandidates(state, id) {
    const k = SHIP_INDEX[id], last = state.sunk[id];
    return PLACE[k].filter((p) => p.includes(last) && p.every((c) => state.cells[c] === 2));
  }
  // Best guess at which hit cells belong to which sunk ship (first fit, most constrained ship first).
  // Returns Int8Array: ship index for claimed cells, -1 elsewhere.
  function claimedShips(state) {
    const owner = new Int8Array(N).fill(-1);
    const ids = Object.keys(state.sunk).map((id) => ({ id, c: sunkCandidates(state, id) })).sort((a, b) => a.c.length - b.c.length);
    for (const { id, c } of ids) {
      const p = c.find((pl) => pl.every((x) => owner[x] < 0));
      if (p) for (const x of p) owner[x] = SHIP_INDEX[id];
    }
    return owner;
  }
  const claimedCells = (state) => claimedShips(state).map((o) => (o >= 0 ? 1 : 0));

  // ---------- sampling consistent layouts ----------
  // A layout: { grid: Int8Array(100) of ship index or -1, ships: [cells of each ship] }.
  // Keeps only layouts that agree with every miss, hit and sunk report.
  // Approximate: the sampler favours covering known hits, so treat results as estimates.
  function sample(state, n, rand, opts = {}) {
    const cells = state.cells;
    const hits = [];
    for (let i = 0; i < N; i++) if (cells[i] === 2) hits.push(i);
    const sunkIds = Object.keys(state.sunk);
    const sunkCand = {};
    for (const id of sunkIds) {
      sunkCand[id] = sunkCandidates(state, id);
      if (!sunkCand[id].length) return { layouts: [], tries: 0, impossible: true };
    }
    const open = afloat(state);
    const pCover = opts.pCover ?? 0.9;
    const maxTries = opts.maxTries ?? n * 60;
    const layouts = [];
    let tries = 0;
    const ok = (p, occ, allowAllHit) => {
      let hitCount = 0;
      for (const c of p) { if (cells[c] === 1 || occ[c]) return false; if (cells[c] === 2) hitCount++; }
      return allowAllHit || hitCount < p.length; // a ship fully hit would already have been reported sunk
    };
    while (layouts.length < n && tries < maxTries) {
      tries++;
      const occ = new Uint8Array(N);
      const ships = new Array(FLEET.length);
      const uncovered = new Set(hits);
      let good = true;
      for (const id of sunkIds) {
        const opts2 = sunkCand[id].filter((p) => p.every((c) => !occ[c]));
        if (!opts2.length) { good = false; break; }
        const p = pickOne(opts2, rand);
        ships[SHIP_INDEX[id]] = p;
        for (const c of p) { occ[c] = 1; uncovered.delete(c); }
      }
      if (!good) continue;
      const order = open.slice();
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const k of order) {
        let p = null;
        if (uncovered.size && rand() < pCover) {
          const h = pickOne([...uncovered], rand);
          const o = COVER[k][h].filter((q) => ok(q, occ, false));
          if (o.length) p = pickOne(o, rand);
        }
        for (let a = 0; !p && a < 40; a++) {
          const q = PLACE[k][Math.floor(rand() * PLACE[k].length)];
          if (ok(q, occ, false)) p = q;
        }
        if (!p) { good = false; break; }
        ships[k] = p;
        for (const c of p) { occ[c] = 1; uncovered.delete(c); }
      }
      if (!good || uncovered.size) continue;
      const grid = new Int8Array(N).fill(-1);
      ships.forEach((p, k) => { for (const c of p) grid[c] = k; });
      layouts.push({ grid, ships });
    }
    return { layouts, tries, impossible: false };
  }

  // ---------- what each possible shot would tell us ----------
  // For every cell not yet shot: chance of a hit, of sinking each ship, bits of information.
  // Outcomes of a shot: 0 = miss, 1 = hit (ship not sunk), 2 + k = hit that sinks ship k.
  const OUTCOMES = 2 + FLEET.length;
  function analyze(state, layouts) {
    const n = layouts.length;
    const cells = state.cells;
    const counts = new Float64Array(N * OUTCOMES);
    const perShip = FLEET.map(() => new Float64Array(N)); // chance ship k covers the cell
    for (const L of layouts) {
      const missing = L.ships.map((p) => p.reduce((a, c) => a + (cells[c] === 2 ? 0 : 1), 0));
      for (let c = 0; c < N; c++) {
        const k = L.grid[c];
        if (k >= 0) perShip[k][c]++;
        if (cells[c] !== 0) continue;
        counts[c * OUTCOMES + (k < 0 ? 0 : missing[k] === 1 ? 2 + k : 1)]++;
      }
    }
    const out = new Array(N).fill(null);
    for (let c = 0; c < N; c++) {
      if (cells[c] !== 0 || !n) continue;
      let bits = 0;
      const o = [];
      for (let j = 0; j < OUTCOMES; j++) {
        const x = counts[c * OUTCOMES + j];
        o.push(x);
        if (x) bits -= (x / n) * Math.log2(x / n);
      }
      out[c] = { cell: c, pMiss: o[0] / n, pHit: 1 - o[0] / n, pSink: o.slice(2).reduce((a, b) => a + b, 0) / n, bits, counts: o };
    }
    const ship = perShip.map((a) => a.map((x) => (n ? x / n : 0)));
    return { n, cells: out, ship };
  }

  // ---------- simple (no sampling) density heuristic ----------
  // Counts the ways every afloat ship could cover each cell; placements through known hits count far more.
  function density(state) {
    const cells = state.cells, claimed = claimedCells(state);
    const score = new Float64Array(N);
    for (const k of afloat(state)) {
      for (const p of PLACE[k]) {
        let hit = 0, bad = false;
        for (const c of p) { if (cells[c] === 1 || claimed[c]) { bad = true; break; } if (cells[c] === 2) hit++; }
        if (bad || hit === p.length) continue;
        const w = hit ? 40 * hit : 1;
        for (const c of p) if (cells[c] === 0) score[c] += w;
      }
    }
    return score;
  }

  // ---------- choosing a shot ----------
  const unknownCells = (state) => { const u = []; for (let i = 0; i < N; i++) if (!state.cells[i]) u.push(i); return u; };
  const argmax = (cellsList, f, rand) => {
    let best = -Infinity, ties = [];
    for (const c of cellsList) { const v = f(c); if (v > best + 1e-12) { best = v; ties = [c]; } else if (Math.abs(v - best) <= 1e-12) ties.push(c); }
    return pickOne(ties, rand);
  };
  function huntShot(state, rand) {
    const cells = state.cells, claimed = claimedCells(state);
    const unresolved = [];
    for (let i = 0; i < N; i++) if (cells[i] === 2 && !claimed[i]) unresolved.push(i);
    const unknown = unknownCells(state);
    if (unresolved.length) {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      const cand = new Map();
      for (const h of unresolved) for (const [dr, dc] of dirs) {
        const r = rowOf(h) + dr, c = colOf(h) + dc;
        if (r < 0 || c < 0 || r >= SIZE || c >= SIZE || cells[r * SIZE + c]) continue;
        // how many unresolved hits already sit in a straight line behind this neighbour
        let run = 0, rr = rowOf(h), cc = colOf(h);
        while (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && cells[rr * SIZE + cc] === 2 && !claimed[rr * SIZE + cc]) { run++; rr -= dr; cc -= dc; }
        cand.set(r * SIZE + c, Math.max(cand.get(r * SIZE + c) || 0, run));
      }
      if (cand.size) return argmax([...cand.keys()], (c) => cand.get(c), rand);
    }
    const parity = unknown.filter((c) => (rowOf(c) + colOf(c)) % 2 === 0);
    return pickOne(parity.length ? parity : unknown, rand);
  }

  // `an` may be passed in if the caller already sampled (the lab does).
  function pickFromAnalysis(an, kind, rand) {
    const list = an.cells.filter(Boolean);
    if (!list.length) return null;
    const f = kind === 'info' ? (e) => e.bits : (e) => e.pHit;
    return argmax(list.map((e) => e.cell), (c) => f(an.cells[c]), rand);
  }
  const STRATEGIES = {
    random:  { name: 'Random', blurb: 'any square not yet shot' },
    hunt:    { name: 'Hunt & target', blurb: 'a checkerboard search, then circles every hit' },
    density: { name: 'Placement count', blurb: 'the square the most ship placements pass through' },
    sample:  { name: 'Best odds', blurb: 'the square most likely to hold a ship, from sampled layouts' },
    info:    { name: 'Most information', blurb: 'the shot whose result splits the sampled layouts best' },
  };
  function pickShot(state, strategy, rand, opts = {}) {
    if (strategy === 'random') return pickOne(unknownCells(state), rand);
    if (strategy === 'hunt') return huntShot(state, rand);
    if (strategy === 'density') { const s = density(state); return argmax(unknownCells(state), (c) => s[c], rand); }
    const smp = sample(state, opts.n || 150, rand);
    if (smp.layouts.length < 10) { const s = density(state); return argmax(unknownCells(state), (c) => s[c], rand); }
    return pickFromAnalysis(analyze(state, smp.layouts), strategy, rand);
  }

  // ---------- playing a whole game against a hidden layout ----------
  function randomLayout(rand) {
    for (;;) {
      const occ = new Uint8Array(N), ships = [];
      let good = true;
      for (let k = 0; k < FLEET.length && good; k++) {
        let p = null;
        for (let a = 0; a < 60 && !p; a++) { const q = pickOne(PLACE[k], rand); if (q.every((c) => !occ[c])) p = q; }
        if (!p) good = false; else { ships.push(p); for (const c of p) occ[c] = 1; }
      }
      if (good) {
        const grid = new Int8Array(N).fill(-1);
        ships.forEach((p, k) => { for (const c of p) grid[c] = k; });
        return { grid, ships };
      }
    }
  }
  // Shoot `cell` in a hidden layout and update the state. Returns what the game would say.
  function applyShot(layout, state, cell) {
    const k = layout.grid[cell];
    if (k < 0) { state.cells[cell] = 1; return { result: 'miss' }; }
    state.cells[cell] = 2;
    if (layout.ships[k].every((c) => state.cells[c] === 2)) { state.sunk[FLEET[k].id] = cell; return { result: 'sunk', ship: FLEET[k].id }; }
    return { result: 'hit' };
  }
  function playGame(layout, strategy, rand, opts = {}) {
    const state = newState(), shots = [];
    while (!allSunk(state) && shots.length < N) {
      const cell = pickShot(state, strategy, rand, opts);
      shots.push({ cell, ...applyShot(layout, state, cell) });
    }
    return { shots, count: shots.length };
  }

  // ---------- how many layouts are there? ----------
  // Estimate log2 of the number of legal fleet layouts: (placement choices) x (chance none overlap).
  function estimateTotalBits(rand, trials = 200000) {
    let okc = 0;
    const occ = new Uint8Array(N);
    for (let t = 0; t < trials; t++) {
      occ.fill(0); let good = true;
      for (let k = 0; k < FLEET.length && good; k++) {
        const p = pickOne(PLACE[k], rand);
        for (const c of p) { if (occ[c]) { good = false; break; } occ[c] = 1; }
      }
      if (good) okc++;
    }
    const choices = PLACE.reduce((a, l) => a * l.length, 1);
    return Math.log2(choices) + Math.log2(okc / trials);
  }

  return { SIZE, N, FLEET, SHIP_INDEX, COLS, STRATEGIES, PLACE, COVER, OUTCOMES, cellName, rowOf, colOf, rng, newState, cloneState, afloat, allSunk,
    sunkCandidates, claimedCells, claimedShips, sample, analyze, density, pickShot, pickFromAnalysis, randomLayout, applyShot, playGame, estimateTotalBits, unknownCells };
});
