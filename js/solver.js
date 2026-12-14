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
  // Returns one entry per letter with hit chance, bits and expected leftover words.
  function analyze(cands, state) {
    const n = cands.length;
    const out = {};
    for (const letter of unusedLetters(state)) {
      const counts = new Map();
      for (const w of cands) {
        const m = maskOf(w, letter);
        counts.set(m, (counts.get(m) || 0) + 1);
      }
      let bits = 0, expected = 0;
      for (const c of counts.values()) {
        const p = c / n;
        bits -= p * Math.log2(p);
        expected += p * c;
      }
      const miss = counts.get(0) || 0;
      out[letter] = {
        letter,
        count: n - miss,           // words containing the letter
        hit: n ? (n - miss) / n : 0,
        bits: n ? bits : 0,
        expected: n ? expected : 0, // average words left after this guess
        groups: counts.size,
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
    return list
      .map((e) => ({ ...e, score: score(e) }))
      .sort((a, b) => b.score - a.score || b.hit - a.hit || a.letter.localeCompare(b.letter));
  }

  // Apply a group as a clue: reveal the letter at those positions, or mark it wrong.
  function applyGroup(state, letter, mask) {
    const pattern = state.pattern.slice();
    const wrong = state.wrong.slice();
    if (mask === 0) wrong.push(letter);
    else for (let i = 0; i < pattern.length; i++) if (mask & (1 << i)) pattern[i] = letter;
    return { ...state, pattern, wrong };
  }

  return { ALPHABET, FIXED_ORDER, STRATEGIES, filterWords, unusedLetters, maskOf, analyze, split, rank, applyGroup };
});
