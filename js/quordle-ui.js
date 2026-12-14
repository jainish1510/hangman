// Quordle pages: four Wordle boards solved together (solver) and strategy bench.
(function () {
  const W = window.Wordle, Q = window.Quordle, K = window.Kit;
  const { $, fmt } = window.UI;
  const esc = K.esc;
  const base = () => window.WORDS_COMMON.split(' ').filter((w) => w.length === 5);
  const MARK = ['grey', 'yellow', 'green'];
  const SER = Object.keys(Q.STRATEGIES).map((k, i) => ({ key: k, name: Q.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle'][i] }));
  let common = null, extra = null, useExtra = false;
  const words = () => { if (!common) common = base(); return useExtra && extra ? common.concat(extra) : common; };
  function loadExtra(cb) {
    if (extra) return cb();
    const s = document.createElement('script'); s.src = 'data/words-full.js';
    s.onload = () => { extra = window.WORDS_EXTRA.split(' ').filter((w) => w.length === 5); cb(); };
    document.head.appendChild(s);
  }
  const tiles = (word, d, cls = '') => `<span class="wrow ${cls}" aria-label="${esc(word)} ${d.map((x) => MARK[x]).join(' ')}">${[...word].map((ch, i) => `<i class="wt g${d[i]}">${esc(ch)}</i>`).join('')}</span>`;
  const mini = (p) => `<span class="wrow mini" aria-label="${W.digits(p).map((x) => MARK[x]).join(' ')}">${W.digits(p).map((x) => `<i class="wt g${x}"></i>`).join('')}</span>`;
  const log2 = (n) => Math.log2(Math.max(1, n));
  const bits = (arr) => arr.reduce((a, n) => a + (n > 1 ? log2(n) : 0), 0);

  // ------------------------------------------------------------------ solver
  const Lab = (function () {
    let host, history = [], pending = null, strat = 'joint', sel = null, tab = 0, open = null, last = null;
    const memo = new Map();
    const solvedAt = (b, h = history) => h.findIndex((r) => r.pats[b] === W.WIN);
    const isSolved = (b, h = history) => solvedAt(b, h) >= 0;
    const candsFor = (b, h = history) => { let c = words(); for (const r of h) { if (isSolved(b, h) && h.indexOf(r) > solvedAt(b, h)) break; c = W.filter(c, [{ word: r.word, pat: r.pats[b] }]); } return c; };

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Quordle options">
        <label>Suggest by <select id="qdStrat"></select></label>
        <label class="check"><input type="checkbox" id="qdExtra"> Include more rare words</label>
        <span class="grow"></span><button id="qdUndo">Undo</button><button id="qdReset">Reset</button>
      </section>
      <div id="qdNotice" class="callout" hidden></div>
      <section class="card" aria-label="Your four boards">
        <div class="row-between"><h2>Your four boards</h2><span id="qdCount" class="muted"></span></div>
        <div id="qdBoards" class="qboards"></div>
        <form id="qdForm" class="wform" autocomplete="off"><input id="qdInput" maxlength="5" placeholder="Type the 5-letter word you guessed" aria-label="Word you guessed" spellcheck="false" autocapitalize="none"><button class="primary" id="qdAdd" type="submit">Add guess</button></form>
        <p class="hint" id="qdHint"></p>
        <div id="qdActions" class="actions" hidden><button class="primary" id="qdConfirm">Confirm colours</button><button id="qdCancel">Cancel</button></div>
      </section>
      <div class="cols">
        <div class="col"><section class="card best" aria-live="polite" id="qdBest"></section>
          <section class="card" aria-label="Possible words"><h2>Possible words <span class="muted" id="qdLeft"></span></h2><div id="qdWords"></div></section></div>
        <div class="col"><section class="card splitwrap" id="qdSplit" aria-label="Split view"></section></div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">Total bits left across the unsolved boards (log scale). Tap a step to go back to it.</p>
        <div id="qdFunnel" class="funnel"></div></section>`;
      $('#qdStrat', host).innerHTML = Object.entries(Q.STRATEGIES).map(([k, v]) => `<option value="${k}" ${k === strat ? 'selected' : ''}>${v.name}</option>`).join('');
      $('#qdStrat', host).onchange = (e) => { strat = e.target.value; sel = null; open = null; render(); };
      $('#qdExtra', host).onchange = (e) => { const on = e.target.checked; if (on) loadExtra(() => { useExtra = true; fresh(); }); else { useExtra = false; fresh(); } };
      $('#qdUndo', host).onclick = () => { if (pending) pending = null; else history.pop(); sel = null; open = null; render(); };
      $('#qdReset', host).onclick = () => { history = []; pending = null; sel = null; open = null; render(); };
      $('#qdForm', host).onsubmit = (e) => { e.preventDefault(); addWord($('#qdInput', host).value); };
      $('#qdConfirm', host).onclick = () => { history.push({ word: pending.word, pats: pending.d.map((d, b) => (d ? W.fromDigits(d) : W.WIN)) }); pending = null; sel = null; open = null; render(); };
      $('#qdCancel', host).onclick = () => { pending = null; render(); };
      host.addEventListener('click', (ev) => {
        const t = ev.target.closest('[data-pt]'); if (t && pending) { const [b, i] = t.dataset.pt.split(',').map(Number); pending.d[b][i] = (pending.d[b][i] + 1) % 3; render(); return; }
        const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
        const u = ev.target.closest('[data-use]'); if (u) { addWord(u.dataset.use); return; }
        const s = ev.target.closest('[data-sel]'); if (s) { sel = s.dataset.sel; open = null; render(); return; }
        const tb = ev.target.closest('[data-tab]'); if (tb) { tab = +tb.dataset.tab; open = null; renderSplit(); return; }
      });
    }
    function fresh() { history = []; pending = null; sel = null; open = null; memo.clear(); render(); if (window.QuordlePage && window.QuordlePage.Bench.reset) window.QuordlePage.Bench.reset(); }
    function allDone() { return [0, 1, 2, 3].every((b) => isSolved(b)); }
    function addWord(w) {
      w = String(w).trim().toLowerCase();
      if (!/^[a-z]{5}$/.test(w)) { $('#qdHint', host).textContent = 'Type exactly five letters (a–z).'; return; }
      if (allDone() || history.length >= 9) return;
      pending = { word: w, d: [0, 1, 2, 3].map((b) => (isSolved(b) ? null : [0, 0, 0, 0, 0])) };
      $('#qdInput', host).value = ''; open = null; render();
    }
    const key = () => history.map((h) => h.word + h.pats.join('.')).join(',') + '|' + useExtra + '|' + strat;
    function compute() {
      const boards = [0, 1, 2, 3].map((b) => candsFor(b)), k = key();
      const live = [0, 1, 2, 3].filter((b) => !isSolved(b) && boards[b].length);
      if (!memo.has(k)) {
        let list = [], pick = null;
        if (live.length) {
          const lc = live.map((b) => boards[b]);
          list = Q.suggest(words(), lc, 5);
          pick = strat === 'joint' ? list[0].guess : Q.choose(strat, words(), lc, W.rng(history.length + 11)).guess;
        }
        memo.set(k, { list, pick });
      }
      return { boards, live, ...memo.get(k) };
    }

    function renderBoards(c) {
      let out = '';
      for (let b = 0; b < 4; b++) {
        const sAt = solvedAt(b);
        let rows = '';
        for (let r = 0; r < 9; r++) {
          if (history[r] && (sAt < 0 || r <= sAt)) rows += tiles(history[r].word, W.digits(history[r].pats[b]), 'sm');
          else if (r === history.length && pending && pending.d[b]) rows += `<span class="wrow sm pend">${[...pending.word].map((ch, i) => `<button class="wt g${pending.d[b][i]} tap" data-pt="${b},${i}" aria-label="Board ${b + 1}, ${esc(ch)} letter ${i + 1}, ${MARK[pending.d[b][i]]}. Tap to change">${esc(ch)}</button>`).join('')}</span>`;
          else if (sAt >= 0 && r > sAt) continue;
          else rows += `<span class="wrow sm">${'<i class="wt empty"></i>'.repeat(5)}</span>`;
        }
        out += `<div class="qb ${sAt >= 0 ? 'done' : ''}"><div class="qbh"><b>Board ${b + 1}</b><span class="muted">${sAt >= 0 ? `solved in ${sAt + 1}` : fmt(c.boards[b].length) + ' left'}</span></div>${rows}</div>`;
      }
      $('#qdBoards', host).innerHTML = out;
      $('#qdCount', host).textContent = `${history.length} of 9 guesses`;
      $('#qdActions', host).hidden = !pending;
      $('#qdAdd', host).disabled = !!pending || allDone() || history.length >= 9;
      $('#qdInput', host).disabled = !!pending;
      $('#qdHint', host).innerHTML = pending ? 'Tap tiles on each board to match the colours: grey → yellow → green. A board that is all green is solved. Then confirm.' : allDone() ? `<span class="ok-box">All four solved in ${history.length}!</span>` : history.length >= 9 ? 'Out of guesses.' : 'Type your guess, then set the colours it got on each of the four boards. Or tap a suggested word.';
    }
    function renderWords(c) {
      const el = $('#qdWords', host);
      $('#qdLeft', host).textContent = `· ${fmt(words().length)} in the list`;
      el.innerHTML = [0, 1, 2, 3].map((b) => isSolved(b) ? `<p class="hint"><b>Board ${b + 1}</b>: solved.</p>` : `<p class="hint" style="margin:8px 0 4px"><b>Board ${b + 1}</b> · ${fmt(c.boards[b].length)}</p><div class="wchips">${c.boards[b].length ? c.boards[b].slice(0, 30).map((w) => `<button class="chipw" data-use="${w}">${w}</button>`).join('') + (c.boards[b].length > 30 ? `<span class="muted">+ ${fmt(c.boards[b].length - 30)} more</span>` : '') : 'None.'}</div>`).join('');
    }
    function notice(c) {
      const el = $('#qdNotice', host), bad = [0, 1, 2, 3].filter((b) => !isSolved(b) && history.length && c.boards[b].length === 0);
      if (bad.length) {
        el.hidden = false;
        el.innerHTML = `No word fits the colours on board ${bad.map((b) => b + 1).join(', ')}. Check the colours, or ${useExtra ? 'the word may be missing from my list' : '<button id="qdMore">include more rare words</button>'}.`;
        const x = $('#qdMore', host); if (x) x.onclick = () => { $('#qdExtra', host).checked = true; loadExtra(() => { useExtra = true; fresh(); }); };
      } else el.hidden = true;
    }
    function renderBest(c) {
      const el = $('#qdBest', host);
      if (allDone()) { el.innerHTML = `<h2>Solved</h2><p class="why">All four words found in ${history.length} guesses.</p>`; return; }
      if (!c.pick) { el.innerHTML = '<h2>Next guess</h2><p class="hint">Nothing fits yet.</p>'; return; }
      const g = sel || c.pick, lc = c.live.map((b) => c.boards[b]);
      const per = lc.map((cs) => W.split(g, cs));
      const tot = per.reduce((a, s) => a + s.bits, 0);
      const poss = c.live.filter((b) => c.boards[b].includes(g));
      el.innerHTML = `<h2>${sel ? 'Preview' : 'Next guess'} · ${esc(Q.STRATEGIES[strat].name)}</h2>
        <div class="big"><button class="wrow bigw" data-use="${g}" aria-label="Use ${g}">${[...g].map((ch) => `<i class="wt">${esc(ch)}</i>`).join('')}</button>
          <div class="stats"><div class="stat"><b>${c.live.length}</b><span>boards open</span></div>
          <div class="stat"><b>${tot.toFixed(2)}</b><span>bits expected</span></div>
          <div class="stat"><b>${(9 - history.length)}</b><span>guesses left</span></div></div></div>
        <p class="why">${poss.length ? `<b>${esc(g)}</b> could be the answer on board ${poss.map((b) => b + 1).join(', ')}.` : `<b>${esc(g)}</b> cannot be an answer anywhere, but splits the open boards well.`} Bits per board: ${c.live.map((b, i) => `${b + 1}: ${per[i].bits.toFixed(1)}`).join(' · ')}. ${esc(Q.STRATEGIES[strat].note)} Tap the word to use it.</p>
        ${c.list.length > 1 ? `<p class="hint" style="margin-bottom:4px">Other strong guesses (tap to preview):</p><div class="alts">${c.list.map((x) => `<button class="alt ${x.guess === g ? 'on' : ''}" data-sel="${x.guess}">${esc(x.guess)} <em>${x.bits.toFixed(1)}b</em></button>`).join('')}</div>` : ''}`;
      c.guess = g;
    }
    function renderSplit() {
      const el = $('#qdSplit', host), c = last;
      if (!c || !c.guess || !c.live.length) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; return; }
      if (!c.live.includes(tab)) tab = c.live[0];
      const cs = c.boards[tab], g = c.guess, an = W.split(g, cs), n = cs.length, per = Math.max(1, Math.ceil(n / 300));
      const gs = []; for (let p = 0; p < W.P; p++) if (an.counts[p]) gs.push({ p, x: an.counts[p] });
      gs.sort((a, b) => b.x - a.x);
      const top = gs.slice(0, 8), rest = gs.slice(8), restN = rest.reduce((a, x) => a + x.x, 0);
      const groups = top.map((x, i) => ({ id: String(x.p), x: x.x, colour: x.p === W.WIN ? 'var(--good)' : K.GROUP_COLOURS[i % 5], plain: 'pattern ' + x.p, label: mini(x.p),
        body: (() => { const ws = cs.filter((w) => W.pattern(g, w) === x.p); return `<p class="wlist">${ws.slice(0, 24).map(esc).join(' · ')}${ws.length > 24 ? ` … +${ws.length - 24} more` : ''}</p>`; })() }));
      if (restN) groups.push({ id: 'rest', x: restN, colour: 'var(--muted)', plain: 'other patterns', label: `<span class="muted">${rest.length} rarer patterns</span>`, body: '<p class="hint">Less likely colour results.</p>' });
      const tabs = `<div class="qtabs" role="tablist">${c.live.map((b) => `<button role="tab" class="${b === tab ? 'on' : ''}" aria-selected="${b === tab}" data-tab="${b}">Board ${b + 1} <em>${fmt(c.boards[b].length)}</em></button>`).join('')}</div>`;
      el.innerHTML = tabs + (n < 2 ? '<p class="hint">Only one word fits on this board.</p>' : K.splitHtml({ title: `Split view · ${esc(g)} on board ${tab + 1}`, hint: `Each dot is ${per === 1 ? 'one word' : fmt(per) + ' words'}. The same guess sorts every open board; pick a board above to see how it splits that one (${an.bits.toFixed(2)} bits).`,
        n, per, unit: ['word', 'words'], groups, openId: open, legend: 'Each row of squares is one possible colour result on this board.' }));
    }
    function renderFunnel(c) {
      const start = 4 * log2(words().length), rows = [{ label: 'Start', frac: 1, text: '4 boards', kind: 'start' }];
      history.forEach((h, i) => {
        const hh = history.slice(0, i + 1), left = [0, 1, 2, 3].map((b) => (isSolved(b, hh) ? 0 : candsFor(b, hh).length));
        rows.push({ label: h.word, frac: bits(left) / start, text: left.every((x) => x === 0) ? 'all solved' : left.map((x) => (x ? fmt(x) : '✓')).join(' · '), kind: i === history.length - 1 && allDone() ? 'start' : 'hit', current: i === history.length - 1 && !pending, aria: `${h.word}: ${left.join(', ')} words left` });
      });
      K.funnel($('#qdFunnel', host), rows, (k) => { if (k < rows.length - 1 && k >= 0) { history = history.slice(0, k); pending = null; sel = null; open = null; render(); } });
    }
    function render() {
      const c = compute(); last = c;
      $('#qdExtra', host).checked = useExtra;
      $('#qdUndo', host).disabled = !history.length && !pending;
      renderBoards(c); renderWords(c); notice(c); renderBest(c); renderSplit(); renderFunnel(c);
    }
    return { init() { host = $('#page-qd'); build(); render(); }, onShow() {} };
  })();

  // ------------------------------------------------------------------ bench
  const Bench = (function () {
    let kit = null, host;
    const memo = new Map();
    const cfg = () => ({
      host, id: 'qdb', title: 'Guesses to solve all four, by strategy', unit: 'guesses', secretName: 'four-word set', xmin: 4, gameOptions: [20, 40, 60], gameDefault: 20,
      intro: 'Each strategy played the same sets of four hidden words, with nine guesses allowed. Sets not finished in nine count as a fail.',
      strategies: SER, xmax: () => 9, rand: W.rng,
      precomputed: () => (window.QD_SIM && !useExtra ? window.QD_SIM : null),
      describe: () => `Answers drawn from ${fmt(words().length)} common five-letter words.`,
      newSecret: (r) => [0, 1, 2, 3].map(() => words()[Math.floor(r() * words().length)]),
      play: (sec, k, r) => { const g = Q.playGame(sec, k, words(), words(), r, memo, 9); return g.solved ? g : { ...g, count: 10 }; },
      legendStat: (res, key) => window.UI.pct((res.wins ? res.wins[key] : res.counts[key].slice(0, res.xmax + 1).reduce((a, b) => a + b, 0)) / res.games),
      secretHtml: () => 'The four hidden words are a secret until found.',
      lane: (res, t) => {
        let h = '';
        for (let i = 0; i < 9; i++) h += i < t ? `<div class="qlane"><b>${esc(res.rows[i].word)}</b>${res.rows[i].pats.map(mini).join('')}</div>` : `<div class="qlane muted">·····</div>`;
        return h + `<p class="hint" style="margin:4px 0 0">${t ? 'Words left: ' + res.rows[t - 1].left.map((x) => (x ? fmt(x) : '✓')).join(' · ') : 'Waiting'}</p>`;
      },
    });
    return { init() { host = $('#page-qdbench'); kit = K.bench(cfg()); }, onShow() { kit.show(); }, reset() { memo.clear(); kit.reset(); } };
  })();

  window.QuordlePage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
