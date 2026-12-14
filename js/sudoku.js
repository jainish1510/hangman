// Sudoku engine. Works in the browser (window.Sudoku) and in Node (require).
// A grid is an Int8Array(81): 0 = empty, 1..9 = digit. Candidates are a Uint16Array(81) of bitmasks (bit d = digit d is possible).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sudoku = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ROW = (i) => Math.floor(i / 9), COL = (i) => i % 9, BOX = (i) => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);
  const UNITS = [];                                       // 27 units: 9 rows, 9 columns, 9 boxes
  for (let r = 0; r < 9; r++) UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) UNITS.push(Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)));
  const UNIT_NAME = (u) => (u < 9 ? `row ${u + 1}` : u < 18 ? `column ${u - 8}` : `box ${u - 17}`);
  const PEERS = Array.from({ length: 81 }, (_, i) => { const s = new Set(); for (const u of UNITS) if (u.includes(i)) u.forEach((x) => x !== i && s.add(x)); return [...s]; });
  const ALL = 0x3fe;                                      // bits 1..9
  const bitCount = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const digitsOf = (m) => { const out = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) out.push(d); return out; };
  const cellName = (i) => 'r' + (ROW(i) + 1) + 'c' + (COL(i) + 1);

  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A working position: the grid plus what each empty cell could still be.
  function fromGrid(grid) {
    const g = Int8Array.from(grid), c = new Uint16Array(81);
    for (let i = 0; i < 81; i++) {
      if (g[i]) { c[i] = 0; continue; }
      let m = ALL; for (const p of PEERS[i]) if (g[p]) m &= ~(1 << g[p]);
      c[i] = m;
    }
    return { grid: g, cands: c };
  }
  const clone = (s) => ({ grid: s.grid.slice(), cands: s.cands.slice() });
  function place(s, i, d) {
    s.grid[i] = d; s.cands[i] = 0;
    for (const p of PEERS[i]) s.cands[p] &= ~(1 << d);
  }
  const validGrid = (g) => { for (const u of UNITS) { let seen = 0; for (const i of u) if (g[i]) { const b = 1 << g[i]; if (seen & b) return false; seen |= b; } } return true; };
  const contradiction = (s) => { for (let i = 0; i < 81; i++) if (!s.grid[i] && !s.cands[i]) return true; return false; };
  const solved = (s) => { for (let i = 0; i < 81; i++) if (!s.grid[i]) return false; return true; };
  // How much is still undecided: the sum over empty cells of log2(number of candidates).
  const bits = (s) => { let t = 0; for (let i = 0; i < 81; i++) if (!s.grid[i]) t += Math.log2(Math.max(1, bitCount(s.cands[i]))); return t; };

  // ---- logical techniques. Each returns a step or null.
  // step = { tech, level, text, cells (to highlight), place: {cell, digit} | null, elim: [{cell, digit}] }
  const T = {};
  T.nakedSingle = (s) => {
    for (let i = 0; i < 81; i++) if (!s.grid[i] && bitCount(s.cands[i]) === 1) { const d = digitsOf(s.cands[i])[0]; return { tech: 'Naked single', level: 1, cells: [i], place: { cell: i, digit: d }, elim: [], text: `${cellName(i)} can only be ${d}: every other digit is already in its row, column or box.` }; }
    return null;
  };
  T.hiddenSingle = (s) => {
    for (let u = 0; u < 27; u++) for (let d = 1; d <= 9; d++) {
      let at = -1, n = 0;
      for (const i of UNITS[u]) if (!s.grid[i] && (s.cands[i] & (1 << d))) { at = i; n++; }
      if (n === 1) return { tech: 'Hidden single', level: 1, cells: [at], place: { cell: at, digit: d }, elim: [], text: `In ${UNIT_NAME(u)}, the digit ${d} fits in only one square: ${cellName(at)}.` };
    }
    return null;
  };
  // pointing / claiming: a digit confined to one line (or box) inside a box (or line) leaves the rest of that line (or box)
  T.locked = (s) => {
    for (let u = 18; u < 27; u++) for (let d = 1; d <= 9; d++) {
      const at = UNITS[u].filter((i) => !s.grid[i] && (s.cands[i] & (1 << d)));
      if (at.length < 2) continue;
      for (const kind of [0, 1]) {
        const key = kind ? COL : ROW;
        if (!at.every((i) => key(i) === key(at[0]))) continue;
        const line = kind ? 9 + COL(at[0]) : ROW(at[0]);
        const elim = UNITS[line].filter((i) => BOX(i) !== u - 18 && !s.grid[i] && (s.cands[i] & (1 << d))).map((i) => ({ cell: i, digit: d }));
        if (elim.length) return { tech: 'Pointing pair', level: 2, cells: at, place: null, elim, text: `In ${UNIT_NAME(u)}, the digit ${d} can only go along ${UNIT_NAME(line)}, so ${d} cannot be anywhere else in ${UNIT_NAME(line)}.` };
      }
    }
    for (let line = 0; line < 18; line++) for (let d = 1; d <= 9; d++) {
      const at = UNITS[line].filter((i) => !s.grid[i] && (s.cands[i] & (1 << d)));
      if (at.length < 2 || !at.every((i) => BOX(i) === BOX(at[0]))) continue;
      const elim = UNITS[18 + BOX(at[0])].filter((i) => !UNITS[line].includes(i) && !s.grid[i] && (s.cands[i] & (1 << d))).map((i) => ({ cell: i, digit: d }));
      if (elim.length) return { tech: 'Box-line reduction', level: 2, cells: at, place: null, elim, text: `In ${UNIT_NAME(line)}, the digit ${d} can only be inside ${UNIT_NAME(18 + BOX(at[0]))}, so ${d} cannot be anywhere else in that box.` };
    }
    return null;
  };
  T.nakedPair = (s) => {
    for (let u = 0; u < 27; u++) {
      const cs = UNITS[u].filter((i) => !s.grid[i] && bitCount(s.cands[i]) === 2);
      for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) {
        if (s.cands[cs[a]] !== s.cands[cs[b]]) continue;
        const m = s.cands[cs[a]], elim = [];
        for (const i of UNITS[u]) if (i !== cs[a] && i !== cs[b] && !s.grid[i]) for (const d of digitsOf(m & s.cands[i])) elim.push({ cell: i, digit: d });
        if (elim.length) { const ds = digitsOf(m); return { tech: 'Naked pair', level: 2, cells: [cs[a], cs[b]], place: null, elim, text: `${cellName(cs[a])} and ${cellName(cs[b])} are the only squares in ${UNIT_NAME(u)} that can be ${ds[0]} or ${ds[1]}, so those digits leave the other squares there.` }; }
      }
    }
    return null;
  };
  T.hiddenPair = (s) => {
    for (let u = 0; u < 27; u++) for (let d1 = 1; d1 <= 9; d1++) for (let d2 = d1 + 1; d2 <= 9; d2++) {
      const w1 = UNITS[u].filter((i) => !s.grid[i] && (s.cands[i] & (1 << d1))), w2 = UNITS[u].filter((i) => !s.grid[i] && (s.cands[i] & (1 << d2)));
      if (w1.length !== 2 || w2.length !== 2 || w1[0] !== w2[0] || w1[1] !== w2[1]) continue;
      const keep = (1 << d1) | (1 << d2), elim = [];
      for (const i of w1) for (const d of digitsOf(s.cands[i] & ~keep)) elim.push({ cell: i, digit: d });
      if (elim.length) return { tech: 'Hidden pair', level: 2, cells: w1, place: null, elim, text: `In ${UNIT_NAME(u)}, ${d1} and ${d2} fit only in ${cellName(w1[0])} and ${cellName(w1[1])}, so those two squares can hold nothing else.` };
    }
    return null;
  };
  T.xwing = (s) => {
    for (const rows of [true, false]) for (let d = 1; d <= 9; d++) {
      const lines = [];
      for (let l = 0; l < 9; l++) {
        const u = rows ? UNITS[l] : UNITS[9 + l], at = u.filter((i) => !s.grid[i] && (s.cands[i] & (1 << d))).map((i) => (rows ? COL(i) : ROW(i)));
        if (at.length === 2) lines.push({ l, at });
      }
      for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
        if (lines[a].at[0] !== lines[b].at[0] || lines[a].at[1] !== lines[b].at[1]) continue;
        const elim = [];
        for (const k of lines[a].at) for (let l = 0; l < 9; l++) if (l !== lines[a].l && l !== lines[b].l) { const i = rows ? l * 9 + k : k * 9 + l; if (!s.grid[i] && (s.cands[i] & (1 << d))) elim.push({ cell: i, digit: d }); }
        if (elim.length) {
          const cells = []; for (const l of [lines[a].l, lines[b].l]) for (const k of lines[a].at) cells.push(rows ? l * 9 + k : k * 9 + l);
          return { tech: 'X-Wing', level: 3, cells, place: null, elim, text: `The digit ${d} sits in just two places in each of two ${rows ? 'rows' : 'columns'}, in the same two ${rows ? 'columns' : 'rows'}. It must take one corner of each diagonal, so ${d} leaves the rest of those ${rows ? 'columns' : 'rows'}.` };
        }
      }
    }
    return null;
  };
  const LEVELS = [null, [T.nakedSingle, T.hiddenSingle], [T.nakedSingle, T.hiddenSingle, T.locked, T.nakedPair, T.hiddenPair], [T.nakedSingle, T.hiddenSingle, T.locked, T.nakedPair, T.hiddenPair, T.xwing]];
  function nextStep(s, level = 3) { for (const f of LEVELS[level]) { const r = f(s); if (r) return r; } return null; }
  function apply(s, step) {
    if (step.place) place(s, step.place.cell, step.place.digit);
    for (const e of step.elim) s.cands[e.cell] &= ~(1 << e.digit);
  }
  // run logic until stuck. returns { steps }
  function runLogic(s, level, opts = {}) {
    const steps = []; let guard = 0;
    while (!solved(s) && !contradiction(s) && guard++ < 600) {
      const st = nextStep(s, level); if (!st) break;
      apply(s, st); steps.push(st);
      if (opts.stopAfterPlace && st.place) break;
    }
    return steps;
  }

  // ---- counting and finding solutions (backtracking, fewest candidates first)
  function search(s, limit, out) {
    let best = -1, bc = 10;
    for (let i = 0; i < 81; i++) if (!s.grid[i]) { const c = bitCount(s.cands[i]); if (c === 0) return 0; if (c < bc) { bc = c; best = i; if (c === 1) break; } }
    if (best < 0) { if (out && !out.sol) out.sol = s.grid.slice(); return 1; }
    let n = 0;
    for (const d of digitsOf(s.cands[best])) {
      const t = clone(s); place(t, best, d);
      n += search(t, limit - n, out);
      if (n >= limit) return n;
    }
    return n;
  }
  const countSolutions = (grid, limit = 2) => (validGrid(grid) ? search(fromGrid(grid), limit, null) : 0);
  function solveGrid(grid) { const out = {}; if (!validGrid(grid)) return null; search(fromGrid(grid), 1, out); return out.sol || null; }

  // ---- making puzzles with exactly one solution
  function fullGrid(rand) {
    const s = fromGrid(new Int8Array(81));
    const rec = (st) => {
      let best = -1, bc = 10;
      for (let i = 0; i < 81; i++) if (!st.grid[i]) { const c = bitCount(st.cands[i]); if (c === 0) return null; if (c < bc) { bc = c; best = i; } }
      if (best < 0) return st.grid;
      const ds = digitsOf(st.cands[best]);
      for (let k = ds.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [ds[k], ds[j]] = [ds[j], ds[k]]; }
      for (const d of ds) { const t = clone(st); place(t, best, d); const r = rec(t); if (r) return r; }
      return null;
    };
    return rec(s);
  }
  function generate(rand, clues = 30) {
    const sol = fullGrid(rand), grid = sol.slice();
    const order = Array.from({ length: 81 }, (_, i) => i);
    for (let k = 80; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
    let left = 81;
    for (const i of order) {
      if (left <= clues) break;
      const keep = grid[i]; grid[i] = 0;
      if (countSolutions(grid, 2) !== 1) grid[i] = keep; else left--;
    }
    return { puzzle: grid, solution: sol, clues: left };
  }

  const STRATEGIES = {
    singles: { name: 'Singles only', note: 'Only “the only digit here” and “the only place for this digit”.' },
    pairs: { name: '+ Pairs and locked digits', note: 'Adds pointing pairs, box-line reduction, naked and hidden pairs.' },
    xwing: { name: '+ X-Wing', note: 'Adds X-Wing on top of the above.' },
    guess: { name: 'Logic + smart guess', note: 'Logic first; when stuck, guess in the square with the fewest options and back up on a contradiction.' },
    brute: { name: 'Brute force', note: 'No logic: fill squares in order, back up on a contradiction.' },
  };

  // Play one puzzle with a strategy. count = wrong guesses that had to be undone (0 = solved by logic alone). Unsolved logic-only runs get 1000.
  function playGame(puzzle, strategy, rand, maxRows = 70) {
    const s = fromGrid(puzzle), start = Array.from(puzzle).join(''), rows = [];
    const snap = (label) => { if (rows.length < maxRows) rows.push({ board: Array.from(s.grid).join(''), label }); };
    if (strategy === 'singles' || strategy === 'pairs' || strategy === 'xwing') {
      const lvl = strategy === 'singles' ? 1 : strategy === 'pairs' ? 2 : 3;
      let guard = 0;
      while (!solved(s) && guard++ < 700) { const st = nextStep(s, lvl); if (!st) break; apply(s, st); if (st.place) snap(st.tech); }
      return { count: solved(s) ? 0 : 1000, rows, solved: solved(s), start };
    }
    let backtracks = 0, nodes = 0;
    const dfs = (st, depth) => {
      if (++nodes > 200000) return null;
      if (strategy === 'guess') { runLogic(st, 3); }
      else { // brute: only forced digits from the row/column/box rule, none of it counted as logic
        for (let i = 0; i < 81; i++) if (!st.grid[i] && !st.cands[i]) return null;
      }
      if (contradiction(st)) return null;
      if (solved(st)) return st;
      let pick = -1;
      if (strategy === 'guess') { let bc = 10; for (let i = 0; i < 81; i++) if (!st.grid[i]) { const c = bitCount(st.cands[i]); if (c < bc) { bc = c; pick = i; } } }
      else { for (let i = 0; i < 81; i++) if (!st.grid[i]) { pick = i; break; } }
      for (const d of digitsOf(st.cands[pick])) {
        const t = clone(st); place(t, pick, d);
        if (depth === 0 || rows.length < maxRows) { s.grid.set(t.grid); snap(`Guess ${d} in ${cellName(pick)}`); }
        const r = dfs(t, depth + 1);
        if (r) return r;
        backtracks++;
      }
      return null;
    };
    const res = dfs(clone(s), 0);
    if (res) { s.grid.set(res.grid); snap('Solved'); }
    return { count: res ? backtracks : 1000, rows, solved: !!res, start };
  }

  return { UNITS, PEERS, ROW, COL, BOX, ALL, UNIT_NAME, cellName, rng, bitCount, digitsOf, fromGrid, clone, place, validGrid, contradiction, solved, bits, nextStep, apply, runLogic,
    countSolutions, solveGrid, fullGrid, generate, STRATEGIES, playGame, LEVELS };
});
