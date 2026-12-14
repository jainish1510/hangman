// Letter Boxed pages: solver (box drawing, chain builder, split view, funnel) and strategy bench.
(function () {
  const L = window.LetterBoxed, K = window.Kit;
  const { $, fmt, pct } = window.UI;
  const esc = K.esc;
  const LSER = Object.keys(L.STRATEGIES).map((k, i) => ({ key: k, name: L.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle'][i] }));
  const CHAIN_COLOURS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s1)', 'var(--s2)', 'var(--s3)'];
  const base = () => window.WORDS_COMMON.split(' ');
  let extra = null, useExtra = false;
  const words = () => (useExtra && extra ? base().concat(extra) : base());
  function loadExtra(cb) {
    if (extra) return cb();
    const s = document.createElement('script'); s.src = 'data/words-full.js';
    s.onload = () => { extra = window.WORDS_EXTRA.split(' ').filter((w) => /^[a-z]+$/.test(w)); cb(); };
    document.head.appendChild(s);
  }
  // letter positions around a 300x300 square: side 0 top, 1 right, 2 bottom, 3 left
  const SZ = 300, PAD = 54, SPAN = SZ - 2 * PAD;
  function pos(side, k) {
    const t = PAD + SPAN * (k + 1) / 4 + (k - 1) * 0 + 0, off = 0;
    const a = PAD + SPAN * (k + 0.5) / 3;
    return side === 0 ? [a, PAD] : side === 1 ? [SZ - PAD, a] : side === 2 ? [SZ - a, SZ - PAD] : [PAD, SZ - a];
  }

  const Lab = (function () {
    let host, sides = ['mrf', 'aeo', 'ntu', 'ckl'], puz = null, chain = [], sols = [], open = null, last = null, hint = null;
    const letterPos = () => { const m = {}; sides.forEach((s, i) => [...s].forEach((ch, k) => (m[ch] = pos(i, k)))); return m; };
    const cover = () => { let m = 0; for (const w of chain) m |= L.maskOf(w); return m; };

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Letter Boxed setup">
        <div class="lbsides" id="lbInputs">${['Top', 'Right', 'Bottom', 'Left'].map((n, i) => `<label>${n}<input class="lbin" id="lbS${i}" maxlength="3" spellcheck="false" autocomplete="off" aria-label="${n} side letters"></label>`).join('')}</div>
        <button class="primary" id="lbUse">Use these letters</button><button id="lbRandom">Random puzzle</button>
        <label class="check"><input type="checkbox" id="lbExtra"> Include more rare words</label>
        <span class="grow"></span><button id="lbUndo">Undo</button><button id="lbClear">Clear chain</button>
      </section>
      <div id="lbNote" class="callout" hidden></div>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="The box"><div class="row-between"><h2>The box</h2><span id="lbCount" class="muted"></span></div>
            <svg id="lbSvg" class="lbsvg" viewBox="0 0 ${SZ} ${SZ}" role="img" aria-label="Letter box"></svg>
            <p class="lbchain" id="lbChain"></p><p class="hint" id="lbHint"></p></section>
        </div>
        <div class="col">
          <section class="card best" aria-live="polite" id="lbBest"></section>
          <section class="card splitwrap" id="lbSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How many of the 12 letters are still unused after each word. Zero means you win. Tap a step to go back to it.</p>
        <div id="lbFunnel" class="funnel"></div></section>`;
      $('#lbUse', host).onclick = () => { const s = [0, 1, 2, 3].map((i) => $('#lbS' + i, host).value.toLowerCase().replace(/[^a-z]/g, '')); load(s); };
      $('#lbRandom', host).onclick = randomPuzzle;
      $('#lbExtra', host).onchange = (e) => { if (e.target.checked) loadExtra(() => { useExtra = true; load(sides); window.LetterBoxedPage.Bench.reset(); }); else { useExtra = false; load(sides); window.LetterBoxedPage.Bench.reset(); } };
      $('#lbUndo', host).onclick = () => { chain.pop(); open = null; render(); };
      $('#lbClear', host).onclick = () => { chain = []; open = null; render(); };
      host.addEventListener('click', (ev) => {
        const w = ev.target.closest('[data-word]'); if (w) { chain.push(w.dataset.word); open = null; render(); return; }
        const s = ev.target.closest('[data-sol]'); if (s) { chain = sols[+s.dataset.sol].slice(); open = null; render(); return; }
        const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
      });
    }
    function load(s) {
      const b = L.box(s);
      const note = $('#lbNote', host);
      if (!b) { note.hidden = false; note.textContent = 'I need four sides of three different letters each, twelve different letters in all (a to z).'; return; }
      note.hidden = true; sides = s; puz = L.makePuzzle(s, words()); chain = []; open = null;
      s.forEach((v, i) => ($('#lbS' + i, host).value = v));
      sols = L.solve(puz.b, puz.vw, 3, 40); hint = null;
      render();
    }
    function randomPuzzle() { const p = L.randomPuzzle(words(), Math.random.bind(Math)); if (p) load(p.sides); }

    function render() {
      const m = cover(), left = 12 - L.pop(m & puz.b.all), pos2 = letterPos();
      // svg
      let s = `<rect x="${PAD}" y="${PAD}" width="${SPAN}" height="${SPAN}" rx="6" class="lbrect"/>`;
      chain.forEach((w, wi) => { const pts = [...w].map((ch) => pos2[ch]); s += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${CHAIN_COLOURS[wi % 8]}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" opacity=".85"/>`; });
      sides.forEach((side, i) => [...side].forEach((ch, k) => { const [x, y] = pos(i, k), used = m & (1 << (ch.charCodeAt(0) - 97)); s += `<g><circle cx="${x}" cy="${y}" r="17" class="lbdot ${used ? 'used' : ''}"/><text x="${x}" y="${y + 6}" text-anchor="middle" class="lbletter ${used ? 'used' : ''}">${ch.toUpperCase()}</text></g>`; }));
      $('#lbSvg', host).innerHTML = s;
      $('#lbCount', host).textContent = `${12 - left} of 12 letters used`;
      $('#lbChain', host).innerHTML = chain.length ? chain.map((w, i) => `<span class="lbw" style="border-color:${CHAIN_COLOURS[i % 8]}">${esc(w)}</span>`).join(' → ') : '<span class="muted">No words yet. Pick a word from the groups on the right.</span>';
      const lastLetter = chain.length ? chain[chain.length - 1].slice(-1) : null;
      $('#lbHint', host).textContent = left === 0 ? `All twelve letters used in ${chain.length} word${chain.length === 1 ? '' : 's'}.` : lastLetter ? `The next word must start with ${lastLetter.toUpperCase()}.` : 'The first word can start with any letter.';
      $('#lbUndo', host).disabled = !chain.length; $('#lbClear', host).disabled = !chain.length;
      $('#lbExtra', host).checked = useExtra;
      renderBest(left); renderSplit(); renderFunnel(left);
    }
    function nextOptions() {
      const lastLetter = chain.length ? chain[chain.length - 1].slice(-1) : null, m = cover();
      return puz.vw.filter((x) => (!lastLetter || x.first === lastLetter) && !chain.includes(x.w)).map((x) => ({ ...x, gain: L.pop(x.mask & ~m) }));
    }
    function renderBest(left) {
      const el = $('#lbBest', host);
      el.innerHTML = `<h2>${left === 0 ? 'Solved' : 'Shortest answers'}</h2>
        <div class="stats"><div class="stat"><b>${fmt(puz.vw.length)}</b><span>legal words</span></div><div class="stat"><b>${sols.length ? sols[0].length : '?'}</b><span>words in the shortest chain</span></div><div class="stat"><b>${left}</b><span>letters left</span></div></div>
        <p class="why">${left === 0 ? 'You covered all twelve letters.' : sols.length ? `The shortest ways to use all 12 letters take <b>${sols[0].length}</b> words. Tap one to see it drawn, or build your own chain with the groups below.` : 'No chain of three words or fewer covers every letter with this word list. Try including rare words, or other letters.'}</p>
        <div class="alts">${sols.slice(0, 8).map((c, i) => `<button class="alt" data-sol="${i}">${c.map(esc).join(' → ')}</button>`).join('')}</div>`;
    }
    function renderSplit() {
      const el = $('#lbSplit', host), opts = nextOptions(), left = 12 - L.pop(cover() & puz.b.all);
      if (left === 0) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing left to split. Clear the chain to try another route.</p>'; return; }
      if (!opts.length) { el.innerHTML = '<h2>Split view</h2><p class="hint">Dead end: no unused legal word starts with that letter. Undo the last word.</p>'; return; }
      const by = new Map(); opts.forEach((o) => { if (!by.has(o.gain)) by.set(o.gain, []); by.get(o.gain).push(o); });
      const gs = [...by.entries()].sort((a, b) => b[0] - a[0]);
      const groups = gs.map(([g, list], i) => ({ id: String(g), x: list.length, plain: `${g} new letters`, colour: g === left ? 'var(--good)' : K.GROUP_COLOURS[i % 5],
        label: `<span class="msbadge">+${g} new letter${g === 1 ? '' : 's'}</span>`,
        body: `<div class="lbwords">${list.sort((a, b) => b.w.length - a.w.length).slice(0, 18).map((o) => `<button class="chipw" data-word="${o.w}">${esc(o.w)}</button>`).join('')}</div>${list.length > 18 ? `<p class="hint">… +${list.length - 18} more</p>` : ''}` }));
      const n = opts.length, per = Math.max(1, Math.ceil(n / 250));
      el.innerHTML = K.splitHtml({ title: 'Split view · the next word', hint: `${fmt(n)} legal words could come next${chain.length ? ` (starting with ${chain[chain.length - 1].slice(-1).toUpperCase()})` : ''}. They sort into groups by how many unused letters they cover. Open a group and tap a word to add it.`, n, per, unit: ['word', 'words'], groups, openId: open, legend: 'Each dot is ' + (per === 1 ? 'one word' : fmt(per) + ' words') + '. The green group would finish the puzzle.' });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function renderFunnel(left) {
      const rows = [{ label: 'Start', frac: 1, text: '12 letters left', kind: 'start' }]; let m = 0;
      chain.forEach((w, i) => { m |= L.maskOf(w); const lf = 12 - L.pop(m & puz.b.all); rows.push({ label: w, frac: lf / 12, text: `${lf} letter${lf === 1 ? '' : 's'} left`, kind: lf === 0 ? 'start' : 'hit', current: i === chain.length - 1 }); });
      const opts = left ? nextOptions() : [];
      if (opts.length) { const best = opts.reduce((a, o) => (o.gain > a.gain ? o : a), opts[0]); rows.push({ label: `If you play ${best.w}`, frac: (left - best.gain) / 12, text: `${left - best.gain} left`, kind: 'ghost', ghost: true }); }
      K.funnel($('#lbFunnel', host), rows, (k) => { if (k < rows.length - 1) { chain = chain.slice(0, k); open = null; render(); } });
    }
    return { init() { host = $('#page-lb'); build(); load(sides); }, onShow() {}, load, words };
  })();

  const Bench = (function () {
    let kit = null, host;
    const cfg = () => ({
      host, id: 'lbb', title: 'Words needed, by strategy', unit: 'words', ytitle: 'Puzzles solved', xmin: 1, secretName: 'puzzle',
      intro: 'Each strategy builds a chain of words that must use all 12 letters. The chart shows the share of puzzles finished within a number of words. Puzzles all have a 2-word answer.',
      strategies: LSER, xmax: () => 6, rand: L.rng,
      precomputed: () => (window.LB_SIM && !useExtra ? window.LB_SIM : null),
      describe: () => 'Same puzzles for every strategy.',
      newSecret: (r) => { const p = L.randomPuzzle(Lab.words(), r); return L.makePuzzle(p.sides, Lab.words()); },
      play: (sec, k, r) => L.playGame(sec, k, r),
      legendStat: (res, key) => pct((res.wins ? res.wins[key] : res.counts[key].slice(0, res.xmax + 1).reduce((a, b) => a + b, 0)) / res.games),
      secretHtml: (p) => `Puzzle letters: <b class="mono">${p.b.sides.map((s) => s.toUpperCase()).join(' · ')}</b>`,
      doneText: (r) => (r.solved ? `Done in ${r.count}` : 'Stuck'),
      resultText: (r) => (r.solved ? `${r.count} words` : 'stuck'),
      lane: (res, t) => {
        const row = t ? res.rows[t - 1] : null, cov = row ? row.covered : 0;
        return `<div class="lbdots">${Array.from({ length: 12 }, (_, i) => `<i class="${i < cov ? 'on' : ''}"></i>`).join('')}</div>
          <p class="lbchain sm">${res.rows.slice(0, t).map((r) => esc(r.word)).join(' → ') || '<span class="muted">Waiting</span>'}</p>
          <p class="hint" style="margin:4px 0 0">${t ? cov + ' of 12 letters used' : ''}</p>`;
      },
    });
    return { init() { host = $('#page-lbbench'); kit = K.bench(cfg()); }, onShow() { kit.show(); }, reset() { if (kit) kit.reset(); } };
  })();

  window.LetterBoxedPage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
