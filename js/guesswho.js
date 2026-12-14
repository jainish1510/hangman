// "Guess Who" engine: find a hidden character with yes/no questions about how they look.
// Works in the browser (window.GuessWho) and in Node (require). All characters are made up.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GuessWho = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const NAMES = ['Ada', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jo', 'Kai', 'Lena', 'Milo', 'Nora', 'Omar', 'Pia', 'Quin', 'Rosa', 'Sam', 'Tess', 'Uma', 'Vic', 'Wren', 'Zed'];
  const pick = (r, list) => list[Math.floor(r() * list.length)];

  // 24 distinct characters from a fixed seed, so every visit shows the same cast.
  function makeCast() {
    const r = rng(4242), seen = new Set(), out = [];
    while (out.length < NAMES.length) {
      const hair = pick(r, ['black', 'brown', 'brown', 'blonde', 'blonde', 'red', 'grey', 'bald']);
      const c = {
        name: NAMES[out.length], hair,
        style: hair === 'bald' ? 'none' : pick(r, ['short', 'short', 'long', 'curly']),
        glasses: r() < 0.3, hat: r() < 0.2, beard: r() < 0.25, tash: r() < 0.2, earrings: r() < 0.25,
        eyes: pick(r, ['blue', 'brown', 'brown', 'green']), smile: r() < 0.55, skin: pick(r, ['light', 'medium', 'dark']),
      };
      if (c.hat && c.hair === 'bald') c.hat = false;
      const key = Object.entries(c).filter(([k]) => k !== 'name').map(([, v]) => v).join('|');
      if (seen.has(key)) continue; seen.add(key); out.push(c);
    }
    return out;
  }
  const CAST = makeCast();

  const QUESTIONS = [];
  for (const h of ['black', 'brown', 'blonde', 'red', 'grey']) QUESTIONS.push({ key: 'hair:' + h, text: `Does it have ${h} hair?`, test: (c) => c.hair === h });
  QUESTIONS.push({ key: 'bald', text: 'Is it bald?', test: (c) => c.hair === 'bald' });
  QUESTIONS.push({ key: 'long', text: 'Does it have long hair?', test: (c) => c.style === 'long' });
  QUESTIONS.push({ key: 'curly', text: 'Does it have curly hair?', test: (c) => c.style === 'curly' });
  for (const [k, t] of [['glasses', 'Does it wear glasses?'], ['hat', 'Does it wear a hat?'], ['beard', 'Does it have a beard?'], ['tash', 'Does it have a moustache?'], ['earrings', 'Does it wear earrings?']]) QUESTIONS.push({ key: k, text: t, test: (c) => c[k] });
  for (const e of ['blue', 'brown', 'green']) QUESTIONS.push({ key: 'eyes:' + e, text: `Does it have ${e} eyes?`, test: (c) => c.eyes === e });
  QUESTIONS.push({ key: 'smile', text: 'Is it smiling?', test: (c) => c.smile });
  QUESTIONS.push({ key: 'skin:light', text: 'Is its skin light?', test: (c) => c.skin === 'light' });
  QUESTIONS.push({ key: 'skin:dark', text: 'Is its skin dark?', test: (c) => c.skin === 'dark' });
  const nameQ = (name) => ({ key: 'name:' + name, text: `Is it ${name}?`, test: (c) => c.name === name, isName: true });

  const STRATEGIES = {
    random: { name: 'Random question', note: 'Ask any question that still tells the faces apart.' },
    fixed: { name: 'Fixed order', note: 'Work down one set list of questions, hair colour first.' },
    info: { name: 'Most even split', note: 'Ask the question that cuts the faces closest to half and half.' },
    name: { name: 'Name them one by one', note: 'Ask "Is it Ada?", "Is it Ben?" and so on.' },
  };

  const split = (q, cands) => {
    let yes = 0; for (const c of cands) if (q.test(c)) yes++;
    const n = cands.length, no = n - yes;
    let bits = 0; for (const x of [yes, no]) if (x) bits -= (x / n) * Math.log2(x / n);
    return { q, yes, no, bits };
  };
  const useful = (q, cands) => { const s = split(q, cands); return s.yes > 0 && s.no > 0; };
  // Questions open at this moment (a name question for each remaining face, plus the look questions).
  const options = (cands) => QUESTIONS.concat(cands.map((c) => nameQ(c.name))).filter((q) => useful(q, cands));

  function choose(strategy, cands, rand) {
    if (strategy === 'name') return nameQ(cands[0].name);
    const opts = QUESTIONS.filter((q) => useful(q, cands));
    if (!opts.length) return nameQ(cands[0].name);     // faces that look alike: fall back to names
    if (strategy === 'random') return opts[Math.floor(rand() * opts.length)];
    if (strategy === 'fixed') return opts[0];
    let best = opts[0], bb = -1;
    for (const q of opts) { const b = split(q, cands).bits; if (b > bb + 1e-12) { bb = b; best = q; } }
    // a name question beats everything only when two faces are left
    return cands.length === 2 ? nameQ(cands[0].name) : best;
  }

  // Questions asked until one face is left. Rows hold what happened, for the race view.
  function playGame(secret, strategy, cast, rand) {
    let cands = cast.slice(); const rows = [];
    let guard = 0;
    while (cands.length > 1 && guard++ < 60) {
      const q = choose(strategy, cands, rand), yes = q.test(secret);
      const next = cands.filter((c) => q.test(c) === yes);
      rows.push({ text: q.text, yes, left: next.length, names: next.map((c) => c.name) });
      cands = next;
    }
    return { count: rows.length, rows, solved: cands.length === 1 && cands[0] === secret };
  }

  return { rng, CAST, QUESTIONS, STRATEGIES, nameQ, split, options, choose, playGame };
});
