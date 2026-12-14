// Blank Theory solver. Works in the browser (window.Solver) and in Node (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Solver = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');
  // Standard order of common English letters (the "fixed order" strategy).
  const FIXED_ORDER = 'etaoinshrdlcumwfgypbvkjxqz'.split('');

  function revealedSet(pattern) {
    return new Set(pattern.filter(Boolean));
  }

  // Steps 1-3: right length, no wrong letters, matches revealed positions.
  // A revealed letter can't also be hiding in a blank.
  function filterWords(words, state) {
    const { length, pattern, wrong } = state;
    const bad = new Set(wrong);
    const shown = revealedSet(pattern);
    const out = [];
    outer: for (const w of words) {
      if (w.length !== length) continue;
      for (let i = 0; i < length; i++) {
        const c = w[i];
        if (bad.has(c)) continue outer;
        const p = pattern[i];
        if (p) { if (c !== p) continue outer; }
        else if (shown.has(c)) continue outer;
      }
      out.push(w);
    }
    return out;
  }

  function unusedLetters(state) {
    const used = revealedSet(state.pattern);
    for (const l of state.wrong) used.add(l);
    return ALPHABET.filter((l) => !used.has(l));
  }

  // Bitmask of positions where `letter` appears in `word` (0 = nowhere).
  function maskOf(word, letter) {
    let m = 0;
    for (let i = 0; i < word.length; i++) if (word[i] === letter) m |= 1 << i;
    return m;
  }

  // Step 4: for each unused letter, group the words by where it appears.
  // One pass over the words: each word's per-letter masks are computed together.
  // Returns one entry per letter with hit chance, bits and expected leftover words.
  function analyze(cands, state) {
    const n = cands.length;
    const unused = unusedLetters(state);
    const tables = {};
    for (const l of unused) tables[l] = new Map();
    const m = new Int32Array(128);
    for (const w of cands) {
      for (let i = 0; i < w.length; i++) m[w.charCodeAt(i)] |= 1 << i;
      for (let i = 0; i < w.length; i++) {
        const code = w.charCodeAt(i);
        const mask = m[code];
        if (mask) {
          m[code] = 0;
          const t = tables[w[i]];
          if (t) t.set(mask, (t.get(mask) || 0) + 1);
        }
      }
    }
    const out = {};
    for (const letter of unused) {
      const t = tables[letter];
      let hits = 0, bits = 0, expected = 0;
      for (const c of t.values()) {
        hits += c;
        const p = c / n;
        bits -= p * Math.log2(p);
        expected += p * c;
      }
      const miss = n - hits;
      if (miss > 0) {
        const p = miss / n;
        bits -= p * Math.log2(p);
        expected += p * miss;
      }
      out[letter] = {
        letter,
        count: hits,                // words containing the letter
        hit: n ? hits / n : 0,
        bits: n ? bits : 0,
        expected: n ? expected : 0, // average words left after this guess
        groups: t.size + (miss > 0 ? 1 : 0),
      };
    }
    return out;
  }

  // The groups for one letter, biggest first, each with its words.
  function split(cands, letter) {
    const map = new Map();
    for (const w of cands) {
      const m = maskOf(w, letter);
      if (!map.has(m)) map.set(m, []);
      map.get(m).push(w);
    }
    const n = cands.length;
    return [...map.entries()]
      .map(([mask, words]) => ({ mask, words, count: words.length, p: words.length / n }))
      .sort((a, b) => b.count - a.count || a.mask - b.mask);
  }

  // Step 5: score and rank. Higher score = better.
  const STRATEGIES = {
    fixed:    { name: 'Fixed order',      blurb: 'next letter in a standard list of common English letters' },
    safe:     { name: 'Safest hit',       blurb: 'the letter in the most remaining words' },
    info:     { name: 'Most information', blurb: 'the letter that splits the remaining words best' },
    balanced: { name: 'Balanced',         blurb: 'splits well without much risk of a miss (bits × hit chance)' },
  };

  function rank(an, strategy) {
    const list = Object.values(an);
    const score = {
      fixed: (e) => -FIXED_ORDER.indexOf(e.letter),
      safe: (e) => e.hit,
      info: (e) => e.bits,
      balanced: (e) => e.bits * e.hit,
    }[strategy];
    // A letter that is in every word at the same spots (certain hit, 0 bits) changes nothing about which
    // words are left, and guessing it never costs a miss, so it goes last. This gets the letter that
    // actually tells the words apart in front of you sooner, without changing the miss count.
    const free = (e) => strategy !== 'fixed' && e.hit === 1 && e.bits === 0;
    return list
      .map((e) => ({ ...e, score: score(e) }))
      .sort((a, b) => free(a) - free(b) || b.score - a.score || b.hit - a.hit || a.letter.localeCompare(b.letter));
  }

  // Apply a group as a clue: reveal the letter at those positions, or mark it wrong.
  function applyGroup(state, letter, mask) {
    const pattern = state.pattern.slice();
    const wrong = state.wrong.slice();
    if (mask === 0) wrong.push(letter);
    else for (let i = 0; i < pattern.length; i++) if (mask & (1 << i)) pattern[i] = letter;
    return { ...state, pattern, wrong };
  }

  function pickLetter(cands, state, strategy) {
    if (strategy === 'fixed') return FIXED_ORDER.find((l) => unusedLetters(state).includes(l));
    return rank(analyze(cands, state), strategy)[0].letter;
  }

  // Play a whole game on `secret` with a built-in strategy. `dict` is every word the
  // solver considers possible. Stops when solved, or when misses exceed maxMiss.
  function playGame(secret, dict, strategy, maxMiss = Infinity) {
    const n = secret.length;
    let cands = dict.filter((w) => w.length === n);
    const state = { length: n, pattern: Array(n).fill(null), wrong: [] };
    const steps = [];
    let misses = 0;
    while (state.pattern.some((c) => !c)) {
      const letter = cands.length > 1 || strategy === 'fixed'
        ? pickLetter(cands, state, strategy)
        : unusedLetters(state).find((l) => secret.includes(l)); // one word left: spell it out
      const mask = maskOf(secret, letter);
      if (mask === 0) { misses++; state.wrong.push(letter); } else
        for (let i = 0; i < n; i++) if (mask & (1 << i)) state.pattern[i] = letter;
      const before = cands.length;
      cands = cands.filter((w) => maskOf(w, letter) === mask);
      steps.push({ letter, mask, hit: mask !== 0, before, remaining: cands.length, pattern: state.pattern.slice(), wrong: state.wrong.slice() });
      if (misses > maxMiss) return { steps, misses, solved: false };
    }
    return { steps, misses, solved: true };
  }

  // Misses a fixed letter order takes on `word` (letters missing from `order` follow the standard order).
  function orderMisses(word, order) {
    const need = new Set(word);
    const full = [...new Set([...order, ...FIXED_ORDER, ...ALPHABET])];
    let left = need.size, misses = 0;
    for (const l of full) {
      if (need.has(l)) { if (--left === 0) return misses; } else misses++;
    }
    return misses;
  }

  return { pickLetter, playGame, orderMisses, ALPHABET, FIXED_ORDER, STRATEGIES, filterWords, unusedLetters, maskOf, analyze, split, rank, applyGroup };
});
