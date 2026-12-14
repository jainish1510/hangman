// Letter Boxed engine. Works in the browser (window.LetterBoxed) and in Node (require).
// Twelve letters sit on the four sides of a square. A word may only use those letters, and two letters in a row
// must come from different sides. Each word starts with the last letter of the one before. Use every letter.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LetterBoxed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const bit = (ch) => 1 << (ch.charCodeAt(0) - 97);
  const maskOf = (w) => { let m = 0; for (const ch of w) m |= bit(ch); return m; };
  const pop = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };

  // sides: array of 4 strings of 3 letters. Returns { sideOf, all (mask) } or null if letters are not 12 distinct a-z.
  function box(sides) {
    const sideOf = {}, flat = sides.join('');
    if (sides.length !== 4 || !sides.every((s) => /^[a-z]{3}$/.test(s)) || new Set(flat).size !== 12) return null;
    sides.forEach((s, i) => [...s].forEach((ch) => (sideOf[ch] = i)));
    return { sides, sideOf, all: maskOf(flat) };
  }
  function valid(b, w) {
    if (w.length < 3) return false;
    for (let i = 0; i < w.length; i++) { if (!(w[i] in b.sideOf)) return false; if (i && b.sideOf[w[i]] === b.sideOf[w[i - 1]]) return false; }
    return true;
  }
  const validWords = (b, words) => words.filter((w) => valid(b, w)).map((w) => ({ w, mask: maskOf(w), first: w[0], last: w[w.length - 1] }));

  // Shortest chains covering every letter, up to maxWords words, at most `limit` results.
  function solve(b, vw, maxWords = 3, limit = 200) {
    const byFirst = {}; vw.forEach((x) => (byFirst[x.first] = byFirst[x.first] || []).push(x));
    const out = [];
    for (let k = 1; k <= maxWords && out.length < limit; k++) {
      const rec = (chain, mask) => {
        if (out.length >= limit) return;
        if (chain.length === k) { if (mask === b.all) out.push(chain.map((x) => x.w)); return; }
        const rest = k - chain.length - 1;
        const need = pop(b.all & ~mask);
        if (need > (rest + 1) * 12) return;
        const list = chain.length ? byFirst[chain[chain.length - 1].last] || [] : vw;
        for (const x of list) {
          if (chain.some((c) => c.w === x.w)) continue;
          const nm = mask | x.mask;
          if (rest === 0 && nm !== b.all) continue;
          chain.push(x); rec(chain, nm); chain.pop();
        }
      };
      rec([], 0);
      if (out.length) break;        // shortest length found
    }
    return out;
  }

  const STRATEGIES = {
    random: { name: 'Random chain', note: 'Any legal word that continues the chain.' },
    longest: { name: 'Longest word', note: 'Always play the longest legal word.' },
    greedy: { name: 'Most new letters', note: 'Play the word that covers the most letters not yet used.' },
    exact: { name: 'Shortest chain (search)', note: 'Look ahead and play the chain that uses the fewest words.' },
  };

  // Plays a puzzle. count = words used (1000 if the chain got stuck or passed 8 words).
  function playGame(puz, strategy, rand, maxWords = 8) {
    const { b, vw } = puz, rows = []; let mask = 0, chain = [];
    if (strategy === 'exact') {
      const sol = solve(b, vw, 4, 1);
      if (!sol.length) return { count: 1000, rows, solved: false };
      let m = 0; sol[0].forEach((w, i) => { m |= maskOf(w); rows.push({ word: w, covered: pop(m) }); });
      return { count: sol[0].length, rows, solved: true };
    }
    const byFirst = {}; vw.forEach((x) => (byFirst[x.first] = byFirst[x.first] || []).push(x));
    for (let t = 0; t < maxWords; t++) {
      let list = chain.length ? (byFirst[chain[chain.length - 1].last] || []) : vw;
      list = list.filter((x) => !chain.some((c) => c.w === x.w));
      if (!list.length) return { count: 1000, rows, solved: false };
      let pick;
      if (strategy === 'random') pick = list[Math.floor(rand() * list.length)];
      else if (strategy === 'longest') pick = list.reduce((a, x) => (x.w.length > a.w.length ? x : a), list[0]);
      else pick = list.reduce((a, x) => (pop(x.mask & ~mask) > pop(a.mask & ~mask) || (pop(x.mask & ~mask) === pop(a.mask & ~mask) && x.w.length > a.w.length) ? x : a), list[0]);
      chain.push(pick); mask |= pick.mask; rows.push({ word: pick.w, covered: pop(mask) });
      if (mask === b.all) return { count: chain.length, rows, solved: true };
    }
    return { count: 1000, rows, solved: false };
  }

  // A random puzzle that has a two-word solution: pick two chained words, spread their 12 letters onto the sides.
  function randomPuzzle(words, rand) {
    const cand = words.filter((w) => w.length >= 4 && w.length <= 9 && /^[a-z]+$/.test(w));
    const byFirst = {}; cand.forEach((w) => (byFirst[w[0]] = byFirst[w[0]] || []).push(w));
    for (let attempt = 0; attempt < 40000; attempt++) {
      const a = cand[Math.floor(rand() * cand.length)], next = byFirst[a[a.length - 1]];
      if (!next) continue;
      const c = next[Math.floor(rand() * next.length)], letters = new Set(a + c);
      if (letters.size !== 12) continue;
      for (let tr = 0; tr < 500; tr++) {
        const arr = [...letters]; for (let k = 11; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [arr[k], arr[j]] = [arr[j], arr[k]]; }
        const sides = [0, 1, 2, 3].map((s) => arr.slice(s * 3, s * 3 + 3).sort().join('')), b = box(sides);
        if (b && valid(b, a) && valid(b, c)) return { sides, hint: [a, c] };
      }
    }
    return null;
  }
  const makePuzzle = (sides, words) => { const b = box(sides); return b ? { b, vw: validWords(b, words) } : null; };

  return { rng, maskOf, pop, box, valid, validWords, solve, STRATEGIES, playGame, randomPuzzle, makePuzzle };
});
