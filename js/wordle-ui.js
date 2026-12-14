// Wordle pages: solver (tiles, best guess, split view, funnel) and strategy bench.
(function () {
  const W = window.Wordle, K = window.Kit;
  const { $, $$, fmt, pct, countTo } = window.UI;
  const esc = K.esc;
  const base = () => window.WORDS_COMMON.split(' ').filter((w) => w.length === 5);
  const MARK = ['grey', 'yellow', 'green'];
  const WSER = Object.keys(W.STRATEGIES).map((k, i) => ({ key: k, name: W.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle'][i] }));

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

  // ------------------------------------------------------------------ solver
  const Lab = (function () {
    let host, history = [], pending = null, strat = 'info', open = null, hist = [], sel = null, an = null;
    const log2 = (n) => Math.log2(Math.max(1, n));
    const memo = new Map();

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Wordle options">
        <label>Suggest by <select id="wdStrat"></select></label>
        <label class="check"><input type="checkbox" id="wdExtra"> Include more rare words</label>
        <span class="grow"></span><button id="wdUndo">Undo</button><button id="wdReset">Reset</button>
      </section>
      <div id="wdNotice" class="callout" hidden></div>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="Your guesses">
            <div class="row-between"><h2>Your guesses</h2><span id="wdCount" class="muted"></span></div>
            <div id="wdBoard" class="wboard"></div>
            <form id="wdForm" class="wform" autocomplete="off"><input id="wdInput" maxlength="5" placeholder="Type the 5-letter word you guessed" aria-label="Word you guessed" spellcheck="false" autocapitalize="none"><button class="primary" id="wdAdd" type="submit">Add guess</button></form>
            <p class="hint" id="wdHint"></p>
            <div id="wdActions" class="actions" hidden><button class="primary" id="wdConfirm">Confirm colours</button><button id="wdCancel">Cancel</button></div>
          </section>
          <section class="card" aria-label="Possible words"><h2>Possible words <span class="muted" id="wdLeft"></span></h2><div id="wdWords" class="wchips"></div></section>
        </div>
        <div class="col">
          <section class="card best" aria-live="polite" id="wdBest"></section>
          <section class="card splitwrap" id="wdSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How many possible words are left after each guess (bar length is bits on a log scale). Tap a step to go back to it.</p>
        <div id="wdFunnel" class="funnel"></div></section>`;
      $('#wdStrat', host).innerHTML = Object.entries(W.STRATEGIES).map(([k, v]) => `<option value="${k}" ${k === strat ? 'selected' : ''}>${v.name}</option>`).join('');
      $('#wdStrat', host).onchange = (e) => { strat = e.target.value; open = null; sel = null; render(); };
      $('#wdExtra', host).onchange = (e) => { const on = e.target.checked; if (on) loadExtra(() => { useExtra = true; fresh(); }); else { useExtra = false; fresh(); } };
      $('#wdUndo', host).onclick = () => { if (pending) pending = null; else history.pop(); open = null; sel = null; render(); };
      $('#wdReset', host).onclick = () => { history = []; pending = null; open = null; sel = null; render(); };
      $('#wdForm', host).onsubmit = (e) => { e.preventDefault(); addWord($('#wdInput', host).value); };
      $('#wdConfirm', host).onclick = confirm;
      $('#wdCancel', host).onclick = () => { pending = null; render(); };
      host.addEventListener('click', (ev) => {
        const t = ev.target.closest('[data-pt]'); if (t && pending) { pending.d[+t.dataset.pt] = (pending.d[+t.dataset.pt] + 1) % 3; render(); return; }
        const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
        const u = ev.target.closest('[data-use]'); if (u) { addWord(u.dataset.use); return; }
        const a = ev.target.closest('[data-apply]'); if (a) { history.push({ word: a.dataset.word, pat: +a.dataset.apply }); pending = null; open = null; sel = null; render(); return; }
        const s = ev.target.closest('[data-sel]'); if (s) { sel = s.dataset.sel; open = null; render(); return; }
      });
    }
    function fresh() { history = []; pending = null; open = null; sel = null; memo.clear(); render(); if (window.WordlePage && window.WordlePage.Bench.reset) window.WordlePage.Bench.reset(); }
    function addWord(w) {
      w = String(w).trim().toLowerCase();
      if (!/^[a-z]{5}$/.test(w)) { $('#wdHint', host).textContent = 'Type exactly five letters (a–z).'; return; }
      if (history.length && history[history.length - 1].pat === W.WIN) return;
      pending = { word: w, d: [0, 0, 0, 0, 0] }; $('#wdInput', host).value = ''; open = null; render();
    }
    function confirm() { history.push({ word: pending.word, pat: W.fromDigits(pending.d) }); pending = null; open = null; sel = null; render(); }

    const key = () => history.map((h) => h.word + h.pat).join(',') + '|' + useExtra + '|' + strat;
    function compute() {
      const all = words(), cands = W.filter(all, history), k = key();
      if (!memo.has(k)) {
        let list, pick;
        if (cands.length === 0) { list = []; pick = null; }
        else {
          list = W.suggest(all, cands, 5);
          pick = strat === 'info' ? list[0].guess : W.choose(strat, all, cands, W.rng(history.length + 11)).guess;
        }
        memo.set(k, { list, pick });
      }
      return { all, cands, ...memo.get(k) };
    }

    function renderBoard(c) {
      let h = '';
      for (let r = 0; r < 6; r++) {
        if (history[r]) h += tiles(history[r].word, W.digits(history[r].pat), 'locked');
        else if (r === history.length && pending) h += `<span class="wrow pend">${[...pending.word].map((ch, i) => `<button class="wt g${pending.d[i]} tap" data-pt="${i}" aria-label="${esc(ch)} letter ${i + 1}, ${MARK[pending.d[i]]}. Tap to change">${esc(ch)}</button>`).join('')}</span>`;
        else h += `<span class="wrow">${'<i class="wt empty"></i>'.repeat(5)}</span>`;
      }
      $('#wdBoard', host).innerHTML = h + (history.length > 6 ? `<p class="hint">… and ${history.length - 6} more guesses</p>` : '');
      $('#wdCount', host).textContent = `${history.length} ${history.length === 1 ? 'guess' : 'guesses'}`;
      $('#wdActions', host).hidden = !pending;
      $('#wdAdd', host).disabled = !!pending;
      $('#wdInput', host).disabled = !!pending;
      $('#wdHint', host).innerHTML = pending ? 'Tap each tile to match the colours Wordle showed: grey → yellow → green. Then confirm.' : history.length && history[history.length - 1].pat === W.WIN ? `<span class="ok-box">Solved in ${history.length}!</span>` : 'Type your guess, then tell me the colours you got. Or tap a suggested word.';
    }
    function renderWords(c) {
      const n = c.cands.length, el = $('#wdWords', host);
      $('#wdLeft', host).textContent = `· ${fmt(n)} of ${fmt(c.all.length)}`;
      el.innerHTML = n === 0 ? '<p class="hint">None.</p>' : c.cands.slice(0, 90).map((w) => `<button class="chipw" data-use="${w}" title="Guess ${w}">${w}</button>`).join('') + (n > 90 ? `<span class="muted">+ ${fmt(n - 90)} more</span>` : '');
    }
    function notice(c) {
      const el = $('#wdNotice', host);
      if (c.cands.length === 0 && history.length) {
        el.hidden = false;
        el.innerHTML = `No word in my list fits all those colours. Check the colours, or ${useExtra ? 'the word may be missing from my list' : '<button id="wdMore">include more rare words</button>'}.`;
        const b = $('#wdMore', host); if (b) b.onclick = () => { $('#wdExtra', host).checked = true; loadExtra(() => { useExtra = true; fresh(); }); };
      } else el.hidden = true;
    }
    function renderBest(c) {
      const el = $('#wdBest', host), done = history.length && history[history.length - 1].pat === W.WIN;
      if (done) { el.innerHTML = `<h2>Solved</h2><div class="big"><div class="wrow big">${[...history[history.length - 1].word].map((ch) => `<i class="wt g2">${esc(ch)}</i>`).join('')}</div></div><p class="why">The word was <b>${esc(history[history.length - 1].word)}</b>, found in ${history.length} guesses.</p>`; an = null; return; }
      if (!c.pick) { el.innerHTML = '<h2>Next guess</h2><p class="hint">Nothing fits yet.</p>'; an = null; return; }
      const g = sel && c.cands.length ? sel : c.pick;
      an = W.split(g, c.cands);
      const isC = c.cands.includes(g);
      el.innerHTML = `<h2>${sel ? 'Preview' : 'Next guess'} · ${esc(W.STRATEGIES[strat].name)}</h2>
        <div class="big"><button class="wrow bigw" data-use="${g}" aria-label="Use ${g}">${[...g].map((ch) => `<i class="wt">${esc(ch)}</i>`).join('')}</button>
          <div class="stats"><div class="stat"><b>${fmt(c.cands.length)}</b><span>words left</span></div>
          <div class="stat"><b>${an.bits.toFixed(2)}</b><span>bits expected</span></div>
          <div class="stat"><b>${an.expected < 10 ? an.expected.toFixed(1) : fmt(an.expected)}</b><span>left on average</span></div></div></div>
        <p class="why">${isC ? `<b>${esc(g)}</b> could be the answer.` : `<b>${esc(g)}</b> cannot be the answer, but splits the rest well.`} ${c.cands.length === 1 ? 'Only one word fits.' : `On average it leaves about ${an.expected < 10 ? an.expected.toFixed(1) : fmt(an.expected)} of ${fmt(c.cands.length)} words. ${esc(W.STRATEGIES[strat].note)}`} Tap the word to use it.</p>
        ${c.list.length > 1 ? `<p class="hint" style="margin-bottom:4px">Other strong guesses (tap to preview):</p><div class="alts">${c.list.map((x) => `<button class="alt ${x.guess === g ? 'on' : ''}" data-sel="${x.guess}">${esc(x.guess)} <em>${x.bits.toFixed(2)}b</em></button>`).join('')}</div>` : ''}`;
    }
    function renderSplit() {
      const el = $('#wdSplit', host), c = last;
      if (!an || !c || c.cands.length < 2) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; return; }
      const n = c.cands.length, per = Math.max(1, Math.ceil(n / 300));
      const gs = []; for (let p = 0; p < W.P; p++) if (an.counts[p]) gs.push({ p, x: an.counts[p] });
      gs.sort((a, b) => b.x - a.x);
      const top = gs.slice(0, 8), rest = gs.slice(8), restN = rest.reduce((a, g) => a + g.x, 0);
      const groups = top.map((g, i) => ({ id: String(g.p), x: g.x, colour: g.p === W.WIN ? 'var(--good)' : K.GROUP_COLOURS[i % 5], plain: 'pattern ' + g.p,
        label: mini(g.p), body: bodyFor(g, c) }));
      if (restN) groups.push({ id: 'rest', x: restN, colour: 'var(--muted)', plain: 'other patterns', label: `<span class="muted">${rest.length} rarer patterns</span>`, body: '<p class="hint">These are less likely. Tell me the real colours and I will narrow it down.</p>' });
      el.innerHTML = K.splitHtml({ title: `Split view · guess ${esc(an.guess)}`, hint: `Each dot is ${per === 1 ? 'one word' : fmt(per) + ' words'}. The guess sorts the ${fmt(n)} words into ${gs.length} groups by the colours Wordle would show. ${an.bits.toFixed(2)} bits. Open a group to see its words, or apply it if that is what you got.`,
        n, per, unit: ['word', 'words'], groups, openId: open, legend: 'Each row of squares is one possible colour result. The bigger the group, the more words share it.' });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function bodyFor(g, c) {
      const ws = c.cands.filter((w) => W.pattern(an.guess, w) === g.p);
      return `<p class="wlist">${ws.slice(0, 24).map(esc).join(' · ')}${ws.length > 24 ? ` … +${ws.length - 24} more` : ''}</p><div class="actions"><button class="primary" data-apply="${g.p}" data-word="${esc(an.guess)}">Apply: this is what I got</button></div>`;
    }
    function renderFunnel(c) {
      const T = log2(words().length), rows = [{ label: 'Start', frac: 1, text: `${fmt(words().length)} words`, kind: 'start' }];
      let cur = words();
      history.forEach((h, i) => {
        cur = W.filter(cur, [h]);
        rows.push({ label: `${h.word}`, frac: log2(cur.length) / T, text: `${fmt(cur.length)} word${cur.length === 1 ? '' : 's'}`, kind: h.pat === W.WIN ? 'start' : 'hit', current: i === history.length - 1 && !pending, aria: `${h.word}: ${cur.length} words left` });
      });
      if (an && c.cands.length > 1) rows.push({ label: `If you guess ${an.guess}`, frac: log2(an.expected) / T, text: `≈ ${an.expected < 10 ? an.expected.toFixed(1) : fmt(an.expected)} words`, kind: 'ghost', ghost: true });
      K.funnel($('#wdFunnel', host), rows, (k) => { if (k < rows.length - 1 && k >= 0) { history = history.slice(0, k); pending = null; open = null; sel = null; render(); } });
    }

    let last = null;
    function render() {
      const c = compute(); last = c;
      $('#wdExtra', host).checked = useExtra;
      $('#wdUndo', host).disabled = !history.length && !pending;
      renderBoard(c); renderWords(c); notice(c); renderBest(c); renderSplit(); renderFunnel(c);
    }
    return { init() { host = $('#page-wd'); build(); render(); }, onShow() {} };
  })();

  // ------------------------------------------------------------------ bench
  const Bench = (function () {
    let kit = null, host;
    const ans = () => words();
    const memo = new Map();
    const cfg = () => ({
      host, id: 'wdb', title: 'Guesses to solve, by strategy', unit: 'guesses', secretName: 'word',
      intro: 'Each strategy played the same hidden words. The chart shows the share solved within a number of guesses; the further up and to the left, the better.',
      strategies: WSER, xmax: () => 8, rand: W.rng,
      precomputed: () => (window.WD_SIM && !useExtra ? window.WD_SIM : null),
      describe: () => `Answers drawn from ${fmt(ans().length)} common five-letter words.`,
      newSecret: (r) => ans()[Math.floor(r() * ans().length)],
      play: (sec, k, r) => W.playGame(sec, k, ans(), ans(), r, memo, 12),
      secretHtml: () => 'The hidden word is a secret until a strategy finds it.',
      lane: (res, t, secret) => {
        let h = '';
        for (let i = 0; i < 6; i++) h += i < t ? tiles(res.rows[i].word, W.digits(res.rows[i].pat), 'sm') : `<span class="wrow sm">${'<i class="wt empty"></i>'.repeat(5)}</span>`;
        return h + `<p class="hint" style="margin:4px 0 0">${t ? fmt(res.rows[t - 1].left) + ' words left' : 'Waiting'}${res.rows.length > 6 && t > 6 ? ' · ' + (t - 6) + ' more guesses' : ''}</p>`;
      },
    });
    return { init() { host = $('#page-wdbench'); kit = K.bench(cfg()); }, onShow() { kit.show(); }, reset() { memo.clear(); kit.reset(); } };
  })();

  window.WordlePage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
