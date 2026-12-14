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
  // The board and fleet are configurable: call configure({ size, sizes }) to change them.
  // Everything below reads these live values, and the exported object is updated in place.
  const api = {};
  let SIZE = 10, N = 100, FLEET = [], SHIP_INDEX = {}, PLACE = [], COVER = [];
  const COLS = 'ABCDEFGHIJKLMNO';
  const SHIP_NAMES = {
    1: ['Scout', 'Dinghy', 'Raft'], 2: ['Destroyer', 'Patrol boat', 'Skiff'], 3: ['Cruiser', 'Submarine', 'Corvette'],
    4: ['Battleship', 'Frigate', 'Gunboat'], 5: ['Carrier', 'Liner', 'Barge'], 6: ['Dreadnought', 'Flagship', 'Galleon'],
    7: ['Leviathan', 'Titan', 'Behemoth'], 8: ['Colossus', 'Goliath', 'Mammoth'],
  };
  const PRESETS = {
    classic: { name: 'Classic (5, 4, 3, 3, 2)', sizes: [5, 4, 3, 3, 2] },
    quick: { name: 'Quick (3, 2, 2)', sizes: [3, 2, 2] },
    mini: { name: 'Mini (3, 2)', sizes: [3, 2] },
    big: { name: 'Big fleet (6, 5, 4, 3, 3, 2)', sizes: [6, 5, 4, 3, 3, 2] },
    wide: { name: 'Wide ships (4×2, 3×2, 3, 2)', sizes: [{ len: 4, wide: 2 }, { len: 3, wide: 2 }, 3, 2] },
  };
  // A ship is a rectangle: length `len` and width `wide` (1 or 2). A plain number means a 1-wide ship.
  const WIDE_NAMES = { 2: ['Pontoon', 'Raft'], 3: ['Ferry', 'Tug'], 4: ['Tanker', 'Trawler'], 5: ['Freighter', 'Whaler'], 6: ['Supertanker', 'Carrier group'], 7: ['Dock', 'Platform'], 8: ['Island', 'Atoll'], 9: ['Harbour', 'Bay'], 10: ['Archipelago', 'Reef'] };
  const norm = (s) => {
    const len = Math.max(1, Math.round(typeof s === 'number' ? s : s.len)), wide = typeof s === 'number' ? 1 : (s.wide >= 2 ? 2 : 1);
    return { len, wide: len < 2 ? 1 : wide };
  };
  const shipKey = (s) => s.len + 'x' + s.wide;
  // Ships from a list (numbers or {len, wide}), biggest first. Names come from a table; repeats use the next name.
  function makeFleet(specs) {
    const seen = {};
    return specs.map(norm).sort((a, b) => b.len * b.wide - a.len * a.wide || b.len - a.len).map((sp, i) => {
      const k = shipKey(sp), n = (seen[k] = (seen[k] || 0) + 1) - 1;
      const pool = (sp.wide === 2 ? WIDE_NAMES[sp.len] : SHIP_NAMES[sp.len]) || [sp.wide === 2 ? `Wide ship ${sp.len}` : 'Ship ' + sp.len];
      return { id: 's' + i, name: pool[n] || `${pool[0]} ${n + 1}`, len: sp.len, wide: sp.wide, size: sp.len * sp.wide };
    });
  }
  function configure({ size = 10, sizes = PRESETS.classic.sizes } = {}) {
    SIZE = size; N = size * size;
    FLEET = makeFleet(sizes);
    SHIP_INDEX = Object.fromEntries(FLEET.map((f, i) => [f.id, i]));
    // Every way each ship can sit on the board: PLACE[shipIndex] = array of arrays of cell indices.
    PLACE = FLEET.map((f) => {
      const out = [];
      const rect = (h, w) => {
        for (let r = 0; r + h <= SIZE; r++) for (let c = 0; c + w <= SIZE; c++) {
          const cells = [];
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push((r + y) * SIZE + c + x);
          out.push(cells);
        }
      };
      rect(f.wide, f.len);                       // lying along a row
      if (f.len !== f.wide) rect(f.len, f.wide); // standing along a column
      return out;
    });
    // COVER[shipIndex][cell] = the placements of that ship that include the cell.
    COVER = PLACE.map((list) => {
      const by = Array.from({ length: N }, () => []);
      for (const p of list) for (const c of p) by[c].push(p);
      return by;
    });
    Object.assign(api, { SIZE, N, FLEET, SHIP_INDEX, PLACE, COVER, OUTCOMES: 2 + FLEET.length, COLS: COLS.slice(0, SIZE) });
  }
  const cellName = (i) => COLS[i % SIZE] + (Math.floor(i / SIZE) + 1);
  const rowOf = (i) => Math.floor(i / SIZE), colOf = (i) => i % SIZE;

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
  function analyze(state, layouts) {
    const OUTCOMES = 2 + FLEET.length;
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
  // Estimate log2 of the number of legal fleet layouts. Place the ships one at a time at random among the
  // spots still free and multiply the number of choices at each step; the average of that product over many
  // tries is an unbiased estimate of the count.
  function estimateTotalBits(rand, trials = 3000) {
    let sum = 0;
    const occ = new Uint8Array(N);
    for (let t = 0; t < trials; t++) {
      occ.fill(0);
      let w = 1;
      for (let k = 0; k < FLEET.length && w > 0; k++) {
        const free = PLACE[k].filter((p) => p.every((c) => !occ[c]));
        if (!free.length) { w = 0; break; }
        w *= free.length;
        for (const c of pickOne(free, rand)) occ[c] = 1;
      }
      sum += w;
    }
    return sum > 0 ? Math.log2(sum / trials) : 0;
  }

  Object.assign(api, { PRESETS, STRATEGIES, makeFleet, shipKey, norm, configure, cellName, rowOf, colOf, rng, newState, cloneState, afloat, allSunk,
    sunkCandidates, claimedCells, claimedShips, sample, analyze, density, pickShot, pickFromAnalysis, randomLayout, applyShot, playGame,
    estimateTotalBits, unknownCells, getConfig: () => ({ size: SIZE, sizes: FLEET.map((f) => ({ len: f.len, wide: f.wide })) }) });
  configure();
  return api;
});
