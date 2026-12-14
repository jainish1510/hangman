// Quordle engine: four Wordle boards at once, one shared guess each turn, nine guesses in all.
// Works in the browser (window.Quordle, needs window.Wordle) and in Node (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./wordle.js'));
  else root.Quordle = factory(root.Wordle);
})(typeof self !== 'undefined' ? self : this, function (W) {
  const MAX = 9;
  const STRATEGIES = {
    random: { name: 'Random candidate', note: 'Guess any word that could still be an answer on some board.' },
    focus: { name: 'One board at a time', note: 'Solve the boards in order, using the best Wordle guess for the first unsolved one.' },
    joint: { name: 'Most information (all boards)', note: 'Pick the word whose colours split all unsolved boards best, added together.' },
    finish: { name: 'Information, then finish', note: 'Like the all-boards guess, but take a word that could be an answer when it is nearly as informative.' },
  };
  const sub = (c, n = 500) => (c.length > n ? c.filter((_, i) => i % Math.ceil(c.length / n) === 0) : c);

  // Candidate guesses worth scoring: good probes for each unsolved board plus a few of their candidates.
  function pool(words, boards) {
    const set = new Set();
    for (const c of boards) {
      if (c.length <= 60) c.forEach((w) => set.add(w));
      else { W.probePool(words, c, 110).forEach((w) => set.add(w)); sub(c, 50).forEach((w) => set.add(w)); }
    }
    if (boards.every((c) => c.length <= 40)) for (const w of W.probePool(words, [].concat(...boards), 150)) set.add(w);
    return [...set];
  }
  // Score of a guess = sum over unsolved boards of the bits it earns on that board.
  function scored(words, boards) {
    const subs = boards.map((c) => sub(c)), out = [];
    for (const g of pool(words, boards)) {
      let bits = 0, isCand = 0, exp = 0;
      subs.forEach((c, i) => { const s = W.split(g, c); bits += s.bits; exp += Math.log2(Math.max(1, s.expected)); if (boards[i].includes(g)) isCand = 1; });
      out.push({ guess: g, bits, isCand, expLog: exp });
    }
    return out;
  }
  function choose(strategy, words, boards, rand) {
    const live = boards.filter((c) => c.length > 1 || true).map((c, i) => ({ c, i })).filter((x) => x.c.length >= 1);
    if (strategy === 'random') { const x = live[Math.floor(rand() * live.length)]; return { guess: x.c[Math.floor(rand() * x.c.length)] }; }
    if (strategy === 'focus') { const x = live[0]; return { guess: W.choose('info', words, x.c, rand, { probes: 200 }).guess }; }
    const list = scored(words, live.map((x) => x.c));
    list.sort((a, b) => b.bits - a.bits);
    if (strategy === 'finish') {
      const best = list[0].bits, near = list.find((x) => x.isCand && x.bits >= best * 0.9);
      return { guess: (near || list[0]).guess, list };
    }
    // joint: prefer a possible answer only on exact ties
    return { guess: list[0].guess, list };
  }
  // The suggestions for the UI: top by information.
  function suggest(words, boards, k = 5) {
    const list = scored(words, boards.filter((c) => c.length));
    list.sort((a, b) => (b.bits + b.isCand * 1e-3) - (a.bits + a.isCand * 1e-3));
    return list.slice(0, k);
  }

  // Play four secrets at once. count = guesses used (1000 if not all four solved in 9).
  function playGame(secrets, strategy, words, answers, rand, memo, maxGuesses = MAX) {
    let boards = secrets.map(() => answers), solved = secrets.map(() => 0);
    const rows = [], hist = [];
    for (let t = 0; t < maxGuesses; t++) {
      const live = boards.map((c, i) => (solved[i] ? null : c)).filter(Boolean);
      const key = strategy + '|' + hist.join(',');
      let g = strategy === 'random' ? null : memo && memo.get(key);
      if (!g) { g = choose(strategy, words, live, rand).guess; if (strategy !== 'random' && memo) memo.set(key, g); }
      const pats = secrets.map((s) => W.pattern(g, s));
      boards = boards.map((c, i) => (solved[i] ? c : W.filter(c, [{ word: g, pat: pats[i] }])));
      const wasSolved = solved.slice();
      secrets.forEach((s, i) => { if (!solved[i] && pats[i] === W.WIN) solved[i] = t + 1; });
      rows.push({ word: g, pats, left: boards.map((c, i) => (wasSolved[i] ? 0 : c.length)), solved: solved.slice() });
      hist.push(g + pats.join('.'));
      if (solved.every(Boolean)) return { count: t + 1, rows, solved: true };
    }
    return { count: 1000, rows, solved: false };
  }
  return { MAX, STRATEGIES, choose, suggest, playGame };
});
