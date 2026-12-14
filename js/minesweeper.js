// Minesweeper engine. Works in the browser (window.Minesweeper) and in Node (require).
// Board cell index = row * W + col. A "state" is { cells: Int8Array } where -1 = still hidden and 0..8 = a revealed number.
// analyze() counts EVERY way the mines could be placed that agrees with the numbers, exactly, and from that gets
// each hidden cell's chance of holding a mine. The count of arrangements is what shrinks as you play.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Minesweeper = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  let W = 9, H = 9, M = 10, N = 81, NB = [];
  const PRESETS = {
    beginner: { name: 'Beginner 9×9, 10 mines', w: 9, h: 9, m: 10 },
    intermediate: { name: 'Intermediate 16×16, 40 mines', w: 16, h: 16, m: 40 },
    expert: { name: 'Expert 30×16, 99 mines', w: 30, h: 16, m: 99 },
  };
  const LIMITS = { minW: 5, maxW: 30, minH: 5, maxH: 24, maxFill: 0.35 };
  const api = {};

  function configure(w = 9, h = 9, m = 10) {
    W = w; H = h; M = m; N = w * h;
    NB = Array.from({ length: N }, (_, i) => {
      const r = Math.floor(i / W), c = i % W, out = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < H && cc >= 0 && cc < W) out.push(rr * W + cc);
      }
      return out;
    });
    Object.assign(api, { W, H, M, N, NB });
  }
  const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const cellName = (i) => W <= 26 ? COLS[i % W] + (Math.floor(i / W) + 1) : 'R' + (Math.floor(i / W) + 1) + 'C' + (i % W + 1);

  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const newState = () => ({ cells: new Int8Array(N).fill(-1) });

  // ---- binomials (as doubles; log-gamma-free table, fine up to about 700 cells) ----
  const logFact = [0];
  const lf = (n) => { while (logFact.length <= n) logFact.push(logFact[logFact.length - 1] + Math.log(logFact.length)); return logFact[n]; };
  const choose = (n, k) => (k < 0 || k > n ? 0 : Math.exp(lf(n) - lf(k) - lf(n - k)));

  // ---- the exact analysis ----
  const NODE_MAX = 3000000, STORE_MAX = 40000;
  function analyze(state, opts = {}) {
    const cells = state.cells;
    let unknownCount = 0;
    for (let i = 0; i < N; i++) if (cells[i] < 0) unknownCount++;
    // constraints: each revealed number with hidden neighbours
    const cons = [], seen = new Set();
    for (let r = 0; r < N; r++) {
      if (cells[r] < 0) continue;
      const u = NB[r].filter((x) => cells[x] < 0);
      if (!u.length) { if (cells[r] > 0) return { impossible: true }; continue; }
      if (cells[r] > u.length) return { impossible: true };
      const key = u.join(',') + ':' + cells[r];
      if (seen.has(key)) continue; seen.add(key);
      cons.push({ cells: u, need: cells[r] });
    }
    // components of hidden cells linked by constraints
    const parent = new Map();
    const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    for (const c of cons) for (const x of c.cells) if (!parent.has(x)) parent.set(x, x);
    for (const c of cons) for (let k = 1; k < c.cells.length; k++) { const a = find(c.cells[0]), b = find(c.cells[k]); if (a !== b) parent.set(a, b); }
    const groups = new Map();
    for (const x of parent.keys()) { const g = find(x); if (!groups.has(g)) groups.set(g, { cells: [], cons: [] }); groups.get(g).cells.push(x); }
    for (const c of cons) groups.get(find(c.cells[0])).cons.push(c);
    const comps = [...groups.values()];
    const frontierCount = parent.size, interior = unknownCount - frontierCount;
    let approx = false;

    for (const comp of comps) {
      // order cells so that constraints close early (breadth first)
      const cs = comp.cells.slice().sort((a, b) => a - b);
      const idx = new Map(cs.map((c, i) => [c, i]));
      const cons2 = comp.cons.map((c) => ({ ix: c.cells.map((x) => idx.get(x)), need: c.need, mines: 0, left: c.cells.length }));
      const of = cs.map(() => []);
      cons2.forEach((c, ci) => c.ix.forEach((i) => of[i].push(ci)));
      const n = cs.length;
      const order = []; const placed = new Array(n).fill(false);
      for (let s = 0; s < n; s++) {
        if (placed[s]) continue;
        const q = [s]; placed[s] = true;
        while (q.length) {
          const a = q.shift(); order.push(a);
          for (const ci of of[a]) for (const b of cons2[ci].ix) if (!placed[b]) { placed[b] = true; q.push(b); }
        }
      }
      const cnt = [], cm = [], sols = [];
      let leaves = 0, nodes = 0, stored = true, failed = false;
      const asg = new Uint8Array(n);
      const kmax = Math.min(M, n);
      const rec = (d, k) => {
        if (failed) return;
        if (++nodes > NODE_MAX) { failed = true; return; }
        if (d === n) {
          if (!cnt[k]) { cnt[k] = 0; cm[k] = new Float64Array(n); sols[k] = []; }
          cnt[k]++;
          for (let i = 0; i < n; i++) if (asg[i]) cm[k][i]++;
          leaves++;
          if (stored) { if (leaves > STORE_MAX) { stored = false; sols.forEach((a, j) => (sols[j] = [])); } else sols[k].push(Uint8Array.from(asg)); }
          return;
        }
        const v = order[d];
        for (let val = 0; val <= 1; val++) {
          if (val === 1 && k + 1 > kmax) continue;
          let ok = true;
          for (const ci of of[v]) { const c = cons2[ci]; c.left--; c.mines += val; }
          for (const ci of of[v]) { const c = cons2[ci]; if (c.mines > c.need || c.mines + c.left < c.need) { ok = false; break; } }
          if (ok) { asg[v] = val; rec(d + 1, k + val); asg[v] = 0; }
          for (const ci of of[v]) { const c = cons2[ci]; c.left++; c.mines -= val; }
        }
      };
      rec(0, 0);
      for (let k = 0; k < cnt.length; k++) if (!cnt[k]) cnt[k] = 0;
      Object.assign(comp, { cs, cnt, cm, sols, stored: stored && !failed, failed, n });
      if (!failed && !cnt.length) return { impossible: true };
      if (failed) approx = true;
    }
    if (approx) return { approx: true, unknownCount, interior, probs: null, comps, impossible: false };

    // combine the components with the global mine count
    const polys = comps.map((c) => c.cnt.map((x) => x || 0));
    const conv = (a, b) => { const out = new Array(a.length + b.length - 1).fill(0); for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j]; return out; };
    const restOf = (skip) => { let p = [1]; polys.forEach((q, j) => { if (j !== skip) p = conv(p, q); }); return p; };
    const full = restOf(-1);
    let Z = 0, Ef = 0;
    for (let f = 0; f < full.length; f++) { if (!full[f]) continue; const w = full[f] * choose(interior, M - f); Z += w; Ef += w * (M - f); }
    if (!(Z > 0)) return { impossible: true };
    const probs = new Float64Array(N).fill(NaN);
    for (let i = 0; i < N; i++) if (cells[i] < 0) probs[i] = interior ? Ef / Z / interior : 0;
    comps.forEach((comp, j) => {
      const rest = restOf(j), S = [];
      for (let k = 0; k < comp.cnt.length; k++) { let s = 0; for (let f = 0; f < rest.length; f++) if (rest[f]) s += rest[f] * choose(interior, M - k - f); S[k] = s; }
      comp.cs.forEach((cell, i) => { let p = 0; for (let k = 0; k < comp.cnt.length; k++) if (comp.cnt[k]) p += comp.cm[k][i] * S[k]; probs[cell] = p / Z; });
    });
    const safe = [], mines = [];
    for (let i = 0; i < N; i++) if (cells[i] < 0) { if (probs[i] < 1e-9) safe.push(i); else if (probs[i] > 1 - 1e-9) mines.push(i); }
    const out = { probs, safe, mines, Z, bits: Math.log2(Z), unknownCount, interior, comps, approx: false, frontier: frontierCount, impossible: false };
    out.sample = (n, rand) => sample(out, n, rand);
    out.canSample = comps.every((c) => c.stored);
    return out;
  }

  // Uniform random mine layouts that agree with everything revealed. Needs the stored solutions.
  function sample(an, n, rand) {
    if (!an.canSample) return null;
    const comps = an.comps, I = an.interior, polys = comps.map((c) => c.cnt.map((x) => x || 0));
    const conv = (a, b) => { const out = new Array(a.length + b.length - 1).fill(0); for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j]; return out; };
    const suf = new Array(comps.length + 1); suf[comps.length] = [1];
    for (let j = comps.length - 1; j >= 0; j--) suf[j] = conv(polys[j], suf[j + 1]);
    const hidden = [], inter = [];
    const fr = new Set(); comps.forEach((c) => c.cs.forEach((x) => fr.add(x)));
    const out = [];
    for (let t = 0; t < n; t++) {
      const layout = new Uint8Array(N); let used = 0;
      comps.forEach((comp, j) => {
        const ws = comp.cnt.map((c, k) => { if (!c) return 0; let s = 0; const sf = suf[j + 1]; for (let f = 0; f < sf.length; f++) if (sf[f]) s += sf[f] * choose(I, M - used - k - f); return c * s; });
        const tot = ws.reduce((a, b) => a + b, 0); let r = rand() * tot, k = 0;
        for (; k < ws.length; k++) { r -= ws[k]; if (r <= 0 && ws[k] > 0) break; }
        if (k >= ws.length) k = ws.length - 1;
        const list = comp.sols[k], pick = list[Math.floor(rand() * list.length)];
        pick.forEach((v, i) => { if (v) layout[comp.cs[i]] = 1; });
        used += k;
      });
      if (!inter.length) for (let i = 0; i < N; i++) if (an.probs && !Number.isNaN(an.probs[i]) && !fr.has(i)) inter.push(i);
      const pool = inter.slice(); let left = M - used;
      for (let k = 0; k < left && k < pool.length; k++) { const q = k + Math.floor(rand() * (pool.length - k)); const tmp = pool[k]; pool[k] = pool[q]; pool[q] = tmp; layout[pool[k]] = 1; }
      out.push(layout);
    }
    return out;
  }

  // ---- real games (for practice and for simulations) ----
  function genMines(first, rand) {
    const mines = new Uint8Array(N), ban = new Set([first].concat(NB[first]));
    let allowed = []; for (let i = 0; i < N; i++) if (!ban.has(i)) allowed.push(i);
    if (allowed.length < M) { allowed = []; for (let i = 0; i < N; i++) if (i !== first) allowed.push(i); }
    for (let k = 0; k < M; k++) { const q = k + Math.floor(rand() * (allowed.length - k)); const t = allowed[k]; allowed[k] = allowed[q]; allowed[q] = t; mines[allowed[k]] = 1; }
    return mines;
  }
  const countAround = (mines, i) => NB[i].reduce((a, x) => a + mines[x], 0);
  // Reveal a cell (and flood outwards from zeros). Returns true if it was a mine.
  function reveal(mines, state, cell) {
    if (state.cells[cell] >= 0) return false;
    if (mines[cell]) return true;
    const stack = [cell];
    while (stack.length) {
      const c = stack.pop(); if (state.cells[c] >= 0) continue;
      const v = countAround(mines, c); state.cells[c] = v;
      if (v === 0) for (const x of NB[c]) if (state.cells[x] < 0 && !mines[x]) stack.push(x);
    }
    return false;
  }
  const revealedCount = (s) => { let k = 0; for (let i = 0; i < N; i++) if (s.cells[i] >= 0) k++; return k; };
  const won = (s) => revealedCount(s) === N - M;

  const STRATEGIES = {
    random: { name: 'Random click', note: 'Click any hidden square.' },
    local: { name: 'Simple rules', note: 'Use the two basic rules (a number met, a number needing all its neighbours), else click at random.' },
    safest: { name: 'Safest square', note: 'Exact odds for every square: click a certain safe one, else the lowest mine chance.' },
    smart: { name: 'Safest, then opens most', note: 'Like Safest square, but among near-equal odds prefer the square most likely to show a 0 and open the board.' },
  };

  // the chance that a hidden cell shows a 0 (all of its hidden neighbours are safe), assuming independence
  function zeroChance(an, state, c) {
    let p = 1; for (const x of NB[c]) if (state.cells[x] < 0) p *= 1 - an.probs[x];
    return p * (1 - an.probs[c]);
  }
  function localStep(state, minesKnown, rand) {
    // returns { safe: [...] } after growing minesKnown; or {} when stuck
    let safe = new Set(), changed = true;
    while (changed) {
      changed = false;
      for (let r = 0; r < N; r++) {
        const v = state.cells[r]; if (v < 0) continue;
        const hid = NB[r].filter((x) => state.cells[x] < 0 && !safe.has(x));
        if (!hid.length) continue;
        const flagged = hid.filter((x) => minesKnown.has(x)).length, rest = hid.filter((x) => !minesKnown.has(x)), need = v - flagged;
        if (need === 0 && rest.length) { rest.forEach((x) => safe.add(x)); changed = true; }
        else if (need === rest.length && rest.length) { rest.forEach((x) => minesKnown.add(x)); changed = true; }
      }
    }
    return [...safe];
  }

  // One game from a secret { mines, first }. rows[] holds a text picture after each step.
  function snapshot(state, mines, boom, click) {
    let s = '';
    for (let i = 0; i < N; i++) s += state.cells[i] >= 0 ? String(state.cells[i]) : boom && mines[i] ? '*' : '?';
    return { board: s, click: click === undefined ? -1 : click };
  }
  function playGame(secret, strategy, rand, maxSteps = 400) {
    const state = newState(), { mines, first } = secret, rows = [];
    reveal(mines, state, first); rows.push({ ...snapshot(state, mines, false, first), risky: false, label: 'First click' });
    let gambles = 0; const known = new Set();
    for (let step = 0; step < maxSteps; step++) {
      if (won(state)) return { count: gambles, rows, solved: true, gambles };
      let picks = [], risky = false, p = 0;
      const hidden = []; for (let i = 0; i < N; i++) if (state.cells[i] < 0) hidden.push(i);
      if (strategy === 'random') { picks = [hidden[Math.floor(rand() * hidden.length)]]; risky = true; }
      else if (strategy === 'local') {
        const safe = localStep(state, known, rand);
        if (safe.length) picks = safe;
        else { const cand = hidden.filter((x) => !known.has(x)); picks = [cand[Math.floor(rand() * cand.length)]]; risky = true; }
      } else {
        const an = analyze(state);
        if (an.impossible || an.approx) { const cand = hidden; picks = [cand[Math.floor(rand() * cand.length)]]; risky = true; }
        else if (an.safe.length) picks = an.safe;
        else {
          let best = -1, bp = 2;
          for (const c of hidden) if (an.probs[c] < bp - 1e-12) { bp = an.probs[c]; best = c; }
          if (strategy === 'smart') { let bz = -1; for (const c of hidden) if (an.probs[c] <= bp + 0.02) { const z = zeroChance(an, state, c) - (an.probs[c] - bp) * 2; if (z > bz) { bz = z; best = c; } } }
          picks = [best]; risky = true; p = an.probs[best];
        }
      }
      if (risky) gambles++;
      let boom = false;
      for (const c of picks) if (reveal(mines, state, c)) { boom = true; break; }
      rows.push({ ...snapshot(state, mines, boom, picks[0]), risky, p, label: risky ? 'Gamble' : 'Safe by logic' });
      if (boom) return { count: 1000, rows, solved: false, gambles };
    }
    return { count: 1000, rows, solved: false, gambles };
  }
  const newSecret = (rand) => { const first = Math.floor(rand() * N); return { mines: genMines(first, rand), first }; };

  configure();
  Object.assign(api, { PRESETS, LIMITS, configure, cellName, rng, newState, analyze, sample, genMines, countAround, reveal, revealedCount, won, STRATEGIES, playGame, newSecret, choose, zeroChance });
  return api;
});
