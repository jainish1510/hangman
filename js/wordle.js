// Wordle engine. Works in the browser (window.Wordle) and in Node (require).
// A feedback pattern is a base-3 number over 5 tiles: 0 grey, 1 yellow, 2 green (tile 0 is the least significant digit).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Wordle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const L = 5, P = 243;

  // Feedback for `guess` against `answer`, with the real rule for repeated letters:
  // greens first, then each yellow uses up one unmatched copy of the letter in the answer.
  const cnt = new Int8Array(26), res5 = new Int8Array(5);
  function pattern(guess, answer) {
    cnt.fill(0);
    for (let i = 0; i < L; i++) {
      const g = guess.charCodeAt(i), a = answer.charCodeAt(i);
      if (g === a) res5[i] = 2; else { res5[i] = 0; cnt[a - 97]++; }
    }
    for (let i = 0; i < L; i++) {
      if (res5[i] === 0) { const g = guess.charCodeAt(i) - 97; if (cnt[g] > 0) { res5[i] = 1; cnt[g]--; } }
    }
    return res5[0] + 3 * res5[1] + 9 * res5[2] + 27 * res5[3] + 81 * res5[4];
  }
  const digits = (p) => [p % 3, Math.floor(p / 3) % 3, Math.floor(p / 9) % 3, Math.floor(p / 27) % 3, Math.floor(p / 81) % 3];
  const fromDigits = (d) => d[0] + 3 * d[1] + 9 * d[2] + 27 * d[3] + 81 * d[4];
  const WIN = 242;

  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Words still possible after the guesses so far. history = [{ word, pat }]
  function filter(words, history) {
    return words.filter((w) => history.every((h) => pattern(h.word, w) === h.pat));
  }

  // How a guess splits the candidates: counts[pattern] plus bits and expected leftover.
  function split(guess, cands) {
    const counts = new Int32Array(P);
    for (const w of cands) counts[pattern(guess, w)]++;
    const n = cands.length;
    let bits = 0, sq = 0;
    for (let p = 0; p < P; p++) {
      const c = counts[p]; if (!c) continue;
      const q = c / n; bits -= q * Math.log2(q); sq += c * c;
    }
    return { guess, counts, bits, expected: sq / n, isCand: 0 };
  }

  // Letter-frequency score: how common each (letter, position) is among the candidates.
  function freqScorer(cands) {
    const pos = Array.from({ length: L }, () => ({}));
    const any = {};
    for (const w of cands) {
      const seen = new Set();
      for (let i = 0; i < L; i++) {
        pos[i][w[i]] = (pos[i][w[i]] || 0) + 1;
        if (!seen.has(w[i])) { seen.add(w[i]); any[w[i]] = (any[w[i]] || 0) + 1; }
      }
    }
    return (w) => {
      let s = 0; const seen = new Set();
      for (let i = 0; i < L; i++) {
        s += (pos[i][w[i]] || 0);
        if (!seen.has(w[i])) { seen.add(w[i]); s += (any[w[i]] || 0); }
      }
      return s;
    };
  }

  // Guesses worth testing. Small candidate sets: all of them plus a few probes. Large: a sample of
  // words that cover many common letters (cheap to rank) plus candidates, so the first move is fast.
  function probePool(allWords, cands, max = 450) {
    const score = freqScorer(cands);
    const uniq = (w) => new Set(w).size;
    const ranked = allWords.map((w) => ({ w, s: score(w) * (uniq(w) === 5 ? 1.25 : 1) })).sort((a, b) => b.s - a.s);
    return ranked.slice(0, max).map((x) => x.w);
  }

  // Many candidates: the best-looking probe words plus a thin sample of the candidates themselves.
  function bigPool(words, cands, probes) {
    const stride = Math.max(1, Math.ceil(cands.length / 150));
    return probePool(words, cands, probes).concat(cands.length > 700 ? cands.filter((_, i) => i % stride === 0) : cands);
  }

  const STRATEGIES = {
    random: { name: 'Random candidate', note: 'Guess any word that could still be right.' },
    freq: { name: 'Common letters', note: 'Guess the possible word with the most common letters in the most common places.' },
    hard: { name: 'Best possible word', note: 'Among words that could still be right, pick the one that splits the rest best.' },
    info: { name: 'Most information', note: 'Pick any word, right or not, that splits the possible words best.' },
  };

  // Rank guesses for a strategy. Returns { guess, an } where an is the split of that guess.
  // `words` = every word we allow as a guess; `cands` = still possible answers.
  function choose(strategy, words, cands, rand, opts = {}) {
    if (cands.length === 1) return { guess: cands[0] };
    if (strategy === 'random') return { guess: cands[Math.floor(rand() * cands.length)] };
    if (strategy === 'freq') {
      const sc = freqScorer(cands); let best = null, bs = -1;
      for (const w of cands) { const s = sc(w); if (s > bs) { bs = s; best = w; } }
      return { guess: best };
    }
    const candSet = new Set(cands);
    let pool;
    if (strategy === 'hard') pool = cands.length > 700 ? cands.filter((_, i) => i % Math.ceil(cands.length / 700) === 0) : cands;
    else pool = cands.length <= 120 ? words : bigPool(words, cands, opts.probes || 450);
    let best = null, key = -1;
    const seen = new Set();
    for (const g of pool) {
      if (seen.has(g)) continue; seen.add(g);
      const an = split(g, cands);
      const isC = candSet.has(g);
      // Prefer information; among near ties prefer a word that could be the answer.
      const k = an.bits + (isC ? 1 / cands.length : 0) + (isC ? 0.0001 : 0);
      if (k > key) { key = k; best = { guess: g, an }; }
    }
    return best;
  }

  // Top suggestions for the UI (always by information, with expected leftover).
  function suggest(words, cands, k = 5) {
    if (cands.length === 1) return [{ guess: cands[0], bits: 0, expected: 1, isCand: 1 }];
    const candSet = new Set(cands);
    const pool = cands.length <= 120 ? words : bigPool(words, cands, cands.length > 700 ? 450 : 300);
    const seen = new Set(), out = [];
    for (const g of pool) {
      if (seen.has(g)) continue; seen.add(g);
      const an = split(g, cands); an.isCand = candSet.has(g) ? 1 : 0; out.push(an);
    }
    out.sort((a, b) => (b.bits + (b.isCand ? 1 / cands.length : 0)) - (a.bits + (a.isCand ? 1 / cands.length : 0)));
    return out.slice(0, k);
  }

  // Play one whole game. Memoises each position by its history so repeated games are cheap.
  function playGame(secret, strategy, words, answers, rand, memo, maxGuesses = 8) {
    const history = [], rows = [];
    let cands = answers;
    for (let t = 0; t < maxGuesses; t++) {
      const key = strategy + '|' + history.map((h) => h.word + h.pat).join(',');
      let g = strategy === 'random' ? null : memo && memo.get(key);
      if (!g) {
        g = choose(strategy, words, cands, rand).guess;
        if (strategy !== 'random' && memo) memo.set(key, g);
      }
      if (strategy === 'random') g = cands[Math.floor(rand() * cands.length)];
      const pat = pattern(g, secret);
      history.push({ word: g, pat }); rows.push({ word: g, pat, left: 0 });
      cands = filter(cands, [{ word: g, pat }]);
      rows[rows.length - 1].left = cands.length;
      if (pat === WIN) return { count: t + 1, rows, solved: true };
    }
    return { count: maxGuesses + 1, rows, solved: false };
  }

  return { L, P, WIN, pattern, digits, fromDigits, rng, filter, split, freqScorer, probePool, STRATEGIES, choose, suggest, playGame };
});
