// Spelling Bee engine. Works in the browser (window.Bee) and in Node (require).
// Seven letters, one in the centre. Words have 4+ letters, use only those letters, and include the centre letter.
// 4-letter words score 1; longer words score their length; a pangram (uses all seven) earns 7 extra.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bee = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const bit = (ch) => 1 << (ch.charCodeAt(0) - 97);
  const maskOf = (w) => { let m = 0; for (let i = 0; i < w.length; i++) m |= 1 << (w.charCodeAt(i) - 97); return m; };
  const pop = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const parse = (str) => { const s = String(str).toLowerCase().replace(/[^a-z]/g, ''); return s.length === 7 && new Set(s).size === 7 ? { centre: s[0], letters: s, outer: s.slice(1).split('').sort().join('') } : null; };
  const isPangram = (w, letters) => maskOf(w) === maskOf(letters);
  const score = (w, letters) => (w.length === 4 ? 1 : w.length) + (isPangram(w, letters) ? 7 : 0);
  // all solutions, sorted: pangrams first? No: alphabetical.
  function solve(words, p) {
    const all = maskOf(p.letters), c = bit(p.centre), out = [];
    for (const w of words) {
      if (w.length < 4) continue;
      const m = maskOf(w);
      if ((m & ~all) === 0 && (m & c)) out.push({ w, pts: score(w, p.letters), pangram: m === all });
    }
    return out.sort((a, b) => (a.w < b.w ? -1 : 1));
  }
  const RANKS = [['Beginner', 0], ['Good Start', 0.02], ['Moving Up', 0.05], ['Good', 0.08], ['Solid', 0.15], ['Nice', 0.25], ['Great', 0.4], ['Amazing', 0.5], ['Genius', 0.7], ['Queen Bee', 1]];
  const rankFor = (frac) => { let r = RANKS[0]; for (const x of RANKS) if (frac + 1e-9 >= x[1]) r = x; return r[0]; };
  // the "hint grid": how many words start with each letter, by length
  function hintGrid(sols) {
    const by = {};
    for (const s of sols) { const f = s.w[0], l = Math.min(s.w.length, 12); by[f] = by[f] || {}; by[f][l] = (by[f][l] || 0) + 1; }
    return by;
  }
  // The best letter sets in a word list: every pangram's seven letters, each letter tried as the centre.
  function findBest(words, topN = 30, minWords = 20) {
    const ws = words.filter((w) => w.length >= 4 && /^[a-z]+$/.test(w)).map((w) => ({ w, m: maskOf(w) }));
    const sets = new Set(); for (const x of ws) if (pop(x.m) === 7) sets.add(x.m);
    const res = [];
    for (const set of sets) {
      const inside = ws.filter((x) => (x.m & ~set) === 0);
      for (let c = 0; c < 26; c++) {
        if (!(set & (1 << c))) continue;
        let n = 0, pts = 0, pan = 0;
        for (const x of inside) if (x.m & (1 << c)) { n++; const p = (x.w.length === 4 ? 1 : x.w.length) + (x.m === set ? 7 : 0); pts += p; if (x.m === set) pan++; }
        if (n >= minWords) { let l = ''; for (let k = 0; k < 26; k++) if (set & (1 << k) && k !== c) l += String.fromCharCode(97 + k); res.push({ centre: String.fromCharCode(97 + c), outer: l, words: n, points: pts, pangrams: pan }); }
      }
    }
    res.sort((a, b) => b.points - a.points);
    return res.slice(0, topN);
  }
  return { parse, maskOf, isPangram, score, solve, RANKS, rankFor, hintGrid, findBest };
});
