// Mastermind engine. Works in the browser (window.Mastermind) and in Node (require).
// A code is an array of colour numbers 0..colours-1 (repeats allowed). Feedback = { b, w }:
// b = right colour in the right place (black peg), w = right colour in the wrong place (white peg).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Mastermind = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  let PEGS = 4, COLOURS = 6, CODES = [], KEYS = [];
  const MAX_CODES = 8000;

  function configure(pegs = 4, colours = 6) {
    if (Math.pow(colours, pegs) > MAX_CODES) throw new Error('too many codes');
    PEGS = pegs; COLOURS = colours;
    CODES = [];
    const total = Math.pow(colours, pegs);
    for (let i = 0; i < total; i++) {
      const c = []; let x = i;
      for (let k = 0; k < pegs; k++) { c.push(x % colours); x = Math.floor(x / colours); }
      CODES.push(c);
    }
    // Feedback outcomes, in a fixed order: index = b*(pegs+1)+w, only legal pairs are used.
    KEYS = [];
    for (let b = 0; b <= pegs; b++) for (let w = 0; w + b <= pegs; w++) if (!(b === pegs - 1 && w === 1)) KEYS.push({ b, w });
    return { pegs, colours, total };
  }
  const outIndex = (b, w) => b * (PEGS + 1) + w;
  const OUT = () => (PEGS + 1) * (PEGS + 1);

  function feedback(guess, code) {
    let b = 0;
    const gc = new Array(COLOURS).fill(0), cc = new Array(COLOURS).fill(0);
    for (let i = 0; i < PEGS; i++) {
      if (guess[i] === code[i]) b++; else { gc[guess[i]]++; cc[code[i]]++; }
    }
    let w = 0;
    for (let c = 0; c < COLOURS; c++) w += Math.min(gc[c], cc[c]);
    return { b, w, i: outIndex(b, w) };
  }
  const legal = (b, w) => b + w <= PEGS && !(b === PEGS - 1 && w === 1);

  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const filter = (cands, history) => cands.filter((c) => history.every((h) => feedback(h.code, c).i === h.i));

  function split(guess, cands) {
    const counts = new Int32Array(OUT());
    for (const c of cands) counts[feedback(guess, c).i]++;
    const n = cands.length;
    let bits = 0, sq = 0, worst = 0;
    for (let k = 0; k < counts.length; k++) {
      const c = counts[k]; if (!c) continue;
      const q = c / n; bits -= q * Math.log2(q); sq += c * c; if (c > worst) worst = c;
    }
    return { guess, counts, bits, expected: sq / n, worst };
  }

  const STRATEGIES = {
    random: { name: 'Random consistent', note: 'Guess any code that fits every answer so far.' },
    worst: { name: 'Worst case (Knuth)', note: 'Pick the guess whose biggest group is smallest.' },
    expected: { name: 'Expected size', note: 'Pick the guess that leaves the fewest codes on average.' },
    info: { name: 'Most information', note: 'Pick the guess with the most bits from the answer.' },
  };

  // Guesses to test: everything when the code space is small, else a sample plus the candidates.
  function pool(cands, rand) {
    if (CODES.length <= 1500) return CODES;
    const out = cands.length > 300 ? cands.filter((_, i) => i % Math.ceil(cands.length / 300) === 0) : cands.slice();
    const r = rand || (() => 0.5);
    for (let i = 0; i < 350; i++) out.push(CODES[Math.floor(r() * CODES.length)]);
    return out;
  }

  // Better = smaller for worst/expected, bigger for info. Candidates win ties (they might be the code).
  function choose(strategy, cands, rand, firstOnly) {
    if (cands.length === 1) return { guess: cands[0] };
    if (strategy === 'random') return { guess: cands[Math.floor(rand() * cands.length)] };
    const set = new Set(cands.map((c) => c.join('')));
    let best = null, bk = Infinity;
    for (const g of pool(cands, rand)) {
      const an = split(g, cands), isC = set.has(g.join('')) ? 1 : 0;
      const k = (strategy === 'worst' ? an.worst * 1e6 + an.expected : strategy === 'expected' ? an.expected : -an.bits) - isC * 1e-6 * 1;
      if (k < bk - 1e-12) { bk = k; best = { guess: g, an }; }
    }
    return best;
  }

  // Top guesses by information, for the UI.
  function suggest(cands, rand, k = 5) {
    const set = new Set(cands.map((c) => c.join('')));
    const out = [];
    for (const g of pool(cands, rand)) { const an = split(g, cands); an.isCand = set.has(g.join('')) ? 1 : 0; out.push(an); }
    out.sort((a, b) => (b.bits + b.isCand * 1e-6) - (a.bits + a.isCand * 1e-6));
    return out.slice(0, k);
  }

  function playGame(secret, strategy, rand, memo, maxGuesses = 12) {
    const rows = [], history = [];
    let cands = CODES;
    for (let t = 0; t < maxGuesses; t++) {
      const key = strategy + '|' + history.map((h) => h.code.join('') + ':' + h.i).join(',');
      let g = strategy === 'random' ? null : memo && memo.get(key);
      if (!g) { g = choose(strategy, cands, rand).guess; if (strategy !== 'random' && memo) memo.set(key, g); }
      const fb = feedback(g, secret);
      history.push({ code: g, i: fb.i }); rows.push({ code: g, b: fb.b, w: fb.w, left: 0 });
      cands = filter(cands, [{ code: g, i: fb.i }]);
      rows[rows.length - 1].left = cands.length;
      if (fb.b === PEGS) return { count: t + 1, rows, solved: true };
    }
    return { count: maxGuesses + 1, rows, solved: false };
  }

  configure();
  const api = { configure, feedback, legal, rng, filter, split, STRATEGIES, choose, suggest, playGame, outIndex, MAX_CODES };
  Object.defineProperties(api, { PEGS: { get: () => PEGS }, COLOURS: { get: () => COLOURS }, CODES: { get: () => CODES }, KEYS: { get: () => KEYS } });
  return api;
});
