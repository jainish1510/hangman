// Minesweeper pages: solver (odds heat board, best click, split view, funnel) and strategy bench.
(function () {
  const S = window.Minesweeper, K = window.Kit;
  const { $, fmt, pct } = window.UI;
  const esc = K.esc;
  const MSER = Object.keys(S.STRATEGIES).map((k, i) => ({ key: k, name: S.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle'][i] }));
  const NUMCOL = ['', '#2457d6', '#1f8a4c', '#c8372d', '#6a4ce2', '#9a3412', '#0e8a8a', '#1b1f27', '#667085'];
  const B0 = { w: 9, h: 9, m: 10 };
  const withBeginner = (fn) => { const keep = { w: S.W, h: S.H, m: S.M }; S.configure(B0.w, B0.h, B0.m); try { return fn(); } finally { S.configure(keep.w, keep.h, keep.m); } };

  const cfg = { preset: 'beginner', w: 9, h: 9, m: 10 };
  const listeners = [];
  function setBoard(preset, w, h, m) {
    cfg.preset = preset; cfg.w = w; cfg.h = h; cfg.m = m; S.configure(w, h, m);
    listeners.forEach((f) => f());
  }
  const maxMines = (w, h) => Math.floor(w * h * S.LIMITS.maxFill);

  const Lab = (function () {
    let host, mode = 'practice', tool = 'reveal', truth = null, lost = false, history = [], sel = null, open = null, nums = true, last = null, T = 1;
    const cache = new Map();

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Minesweeper setup">
        <label>Board <select id="msPreset"></select></label>
        <span id="msCustom" class="mscustom" hidden>
          <label>Width <input type="number" id="msW" min="${S.LIMITS.minW}" max="${S.LIMITS.maxW}"></label>
          <label>Height <input type="number" id="msH" min="${S.LIMITS.minH}" max="${S.LIMITS.maxH}"></label>
          <label>Mines <input type="number" id="msM" min="1"></label></span>
        <label>Mode <select id="msMode"><option value="practice">Practice (I play a hidden board)</option><option value="assist">Assist my real game</option></select></label>
        <label class="check"><input type="checkbox" id="msNums" checked> Show odds on squares</label>
        <span class="grow"></span><button id="msUndo">Undo</button><button id="msReset">New board</button>
      </section>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="Board">
            <div class="row-between"><h2>Board</h2><span id="msCount" class="muted"></span></div>
            <div class="seg" id="msTool" role="group" aria-label="What a tap does"><button data-tool="reveal" aria-pressed="true">Reveal</button><button data-tool="inspect" aria-pressed="false">Inspect odds</button></div>
            <div class="msscroll"><div id="msBoard" class="msboard" role="grid" aria-label="Minesweeper board"></div></div>
            <div id="msPanel" class="mspanel" hidden></div>
            <p class="hint" id="msHint"></p>
            <div class="mslegend" aria-hidden="true"><span><i class="mscell sw safe"></i> certain safe</span><span><i class="mscell sw low"></i> low odds</span><span><i class="mscell sw high"></i> high odds</span><span><i class="mscell sw mine"></i> certain mine</span></div>
          </section>
        </div>
        <div class="col">
          <section class="card best" aria-live="polite" id="msBest"></section>
          <section class="card splitwrap" id="msSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How many ways the mines could still be placed after each step, in bits (a log scale). Tap a step to go back to it.</p>
        <div id="msFunnel" class="funnel"></div></section>`;
      const sp = $('#msPreset', host);
      sp.innerHTML = Object.entries(S.PRESETS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('') + '<option value="custom">Custom size</option>';
      sp.onchange = (e) => {
        const k = e.target.value;
        if (k === 'custom') { $('#msCustom', host).hidden = false; applyCustom(); }
        else { $('#msCustom', host).hidden = true; const p = S.PRESETS[k]; setBoard(k, p.w, p.h, p.m); }
      };
      ['msW', 'msH', 'msM'].forEach((id) => ($('#' + id, host).onchange = applyCustom));
      $('#msMode', host).onchange = (e) => { mode = e.target.value; fresh(); };
      $('#msNums', host).onchange = (e) => { nums = e.target.checked; render(); };
      $('#msUndo', host).onclick = undo;
      $('#msReset', host).onclick = () => fresh();
      $('#msTool', host).onclick = (e) => { const b = e.target.closest('[data-tool]'); if (b) { tool = b.dataset.tool; sel = null; render(); } };
      host.addEventListener('click', onClick);
      listeners.push(() => { if (host) { syncControls(); fresh(); } });
    }
    function syncControls() {
      $('#msPreset', host).value = cfg.preset;
      $('#msCustom', host).hidden = cfg.preset !== 'custom';
      $('#msW', host).value = cfg.w; $('#msH', host).value = cfg.h; $('#msM', host).value = cfg.m;
    }
    function applyCustom() {
      const L = S.LIMITS, w = Math.max(L.minW, Math.min(L.maxW, +$('#msW', host).value || cfg.w)), h = Math.max(L.minH, Math.min(L.maxH, +$('#msH', host).value || cfg.h));
      const m = Math.max(1, Math.min(maxMines(w, h), +$('#msM', host).value || cfg.m));
      setBoard('custom', w, h, m);
    }

    function fresh() {
      truth = null; lost = false; sel = null; open = null; cache.clear();
      const st = S.newState();
      history = [{ cells: st.cells, label: 'Start', bits: null }];
      T = Math.log2(S.choose(S.N, S.M));
      $('#msMode', host).value = mode;
      render();
    }
    const cur = () => history[history.length - 1];
    const state = () => ({ cells: cur().cells });
    function push(cells, label) { history.push({ cells, label, bits: null }); sel = null; open = null; render(); }
    function undo() { if (history.length > 1) { history.pop(); lost = false; sel = null; open = null; render(); } }

    function analysis() {
      const k = cur().cells.join(',') + '|' + S.W + 'x' + S.H + 'x' + S.M;
      if (!cache.has(k)) {
        const an = S.analyze(state());
        let best = null;
        if (!an.impossible && !an.approx) {
          const hid = []; for (let i = 0; i < S.N; i++) if (cur().cells[i] < 0) hid.push(i);
          if (hid.length) {
            if (an.safe.length) best = an.safe.reduce((a, c) => (S.zeroChance(an, state(), c) > S.zeroChance(an, state(), a) ? c : a), an.safe[0]);
            else { let bp = 2; for (const c of hid) if (an.probs[c] < bp - 1e-12) { bp = an.probs[c]; best = c; } let bz = -1; for (const c of hid) if (an.probs[c] <= bp + 0.02) { const z = S.zeroChance(an, state(), c) - (an.probs[c] - bp) * 2; if (z > bz) { bz = z; best = c; } } }
          }
        }
        cache.set(k, { an, best });
      }
      return cache.get(k);
    }
    const isWon = () => truth ? S.won(state()) : false;
    const hiddenLeft = () => { let n = 0; const c = cur().cells; for (let i = 0; i < S.N; i++) if (c[i] < 0) n++; return n; };

    // ----- taps -----
    function onClick(ev) {
      const cell = ev.target.closest('[data-c]');
      if (cell && host.contains(cell) && cell.closest('#msBoard')) { tap(+cell.dataset.c); return; }
      const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
      const nb = ev.target.closest('[data-num]'); if (nb) { setNumber(sel, +nb.dataset.num); return; }
      const ap = ev.target.closest('[data-apply]'); if (ap) { setNumber(+ap.dataset.cell, +ap.dataset.apply); return; }
      if (ev.target.closest('[data-clear]')) { const c = cur().cells.slice(); c[sel] = -1; push(c, `${S.cellName(sel)} cleared`); return; }
      if (ev.target.closest('[data-cancel]')) { sel = null; render(); return; }
      if (ev.target.closest('[data-go]')) { const c = +ev.target.closest('[data-go]').dataset.go; sel = c; if (mode === 'practice') { tool = 'reveal'; doReveal(c); } else render(); return; }
    }
    function tap(c) {
      if (lost || isWon()) return;
      const known = cur().cells[c] >= 0;
      if (mode === 'practice') {
        if (tool === 'inspect' || known) { sel = known ? null : c; open = null; render(); return; }
        doReveal(c);
      } else { sel = c; open = null; render(); }
    }
    function doReveal(c) {
      const st = { cells: cur().cells.slice() };
      if (!truth) truth = S.genMines(c, Math.random.bind(Math));
      const before = S.revealedCount(st);
      if (S.reveal(truth, st, c)) { lost = true; history.push({ cells: st.cells, label: `${S.cellName(c)} was a mine`, boom: true, bits: null }); sel = null; render(); return; }
      const gained = S.revealedCount(st) - before;
      push(st.cells, `Opened ${S.cellName(c)}${gained > 1 ? ` (+${gained} squares)` : ` → ${st.cells[c]}`}`);
    }
    function setNumber(c, v) {
      const cells = cur().cells.slice(); cells[c] = v;
      push(cells, `${S.cellName(c)} = ${v}`);
    }

    // ----- drawing -----
    function renderBoard(a) {
      const el = $('#msBoard', host), cells = cur().cells, an = a.an, small = S.W <= 16;
      el.style.setProperty('--cols', S.W);
      el.dataset.size = S.W > 16 ? 'xl' : S.W > 9 ? 'l' : 'm';
      let h = '';
      for (let i = 0; i < S.N; i++) {
        const v = cells[i], name = S.cellName(i);
        if (v >= 0) { h += `<button class="mscell open n${v}" data-c="${i}" style="${v ? `color:${NUMCOL[v]}` : ''}" aria-label="${name}, ${v}">${v || ''}</button>`; continue; }
        if (lost && truth && truth[i]) { h += `<button class="mscell boom" data-c="${i}" aria-label="${name}, mine" disabled>✹</button>`; continue; }
        let cls = 'mscell hid', style = '', txt = '', label = `${name}, hidden`;
        if (an && an.probs && !an.impossible) {
          const p = an.probs[i];
          if (p < 1e-9) { cls += ' safe'; txt = '✓'; label += ', certainly safe'; }
          else if (p > 1 - 1e-9) { cls += ' mine'; txt = '⚑'; label += ', certainly a mine'; }
          else { style = `background:color-mix(in srgb, var(--mdanger) ${Math.round(p * 100)}%, var(--mlow))`; if (nums && small) txt = Math.round(p * 100); label += `, ${Math.round(p * 100)} percent mine`; }
        }
        if (i === a.best && !lost) cls += ' best';
        if (i === sel) cls += ' sel';
        h += `<button class="${cls}" data-c="${i}" style="${style}" aria-label="${label}">${txt}</button>`;
      }
      el.innerHTML = h;
      const hid = hiddenLeft();
      $('#msCount', host).textContent = `${hid} hidden · ${S.M} mines`;
      $$tool();
      const panel = $('#msPanel', host);
      if (mode === 'assist' && sel !== null) {
        const known = cells[sel] >= 0, nb = S.NB[sel].length;
        panel.hidden = false;
        panel.innerHTML = `<b>${S.cellName(sel)}</b> · what number does the game show here?<div class="msnums">${Array.from({ length: 9 }, (_, n) => `<button data-num="${n}" ${n > nb ? 'disabled' : ''} style="color:${NUMCOL[n] || 'inherit'}">${n}</button>`).join('')}</div><div class="actions">${known ? '<button data-clear="1">Back to hidden</button>' : ''}<button data-cancel="1">Cancel</button></div>`;
      } else panel.hidden = true;
      $('#msHint', host).innerHTML = lost ? '<b>Boom.</b> That square was a mine. Undo to step back, or start a new board.' : isWon() ? '<span class="ok-box">Cleared the board. Nice.</span>' : mode === 'practice' ? (tool === 'reveal' ? 'Tap a hidden square to open it. The colours show how likely each one is to hide a mine. ★ marks the suggestion.' : 'Inspect mode: tap a hidden square to see how it would split the possible mine layouts.') : 'Tap a square, then enter the number your game shows there. Squares you have not told me about stay hidden.';
    }
    const $$tool = () => host.querySelectorAll('#msTool button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));

    function renderBest(a) {
      const el = $('#msBest', host), an = a.an;
      if (lost) { el.innerHTML = '<h2>Game over</h2><p class="hint">Undo the last click or start a new board.</p>'; return; }
      if (isWon()) { el.innerHTML = '<h2>Cleared</h2><p class="why">Every safe square is open.</p>'; return; }
      if (an.impossible) { el.innerHTML = '<h2>Check the numbers</h2><p class="why">No arrangement of mines fits these numbers. A number was probably entered wrongly. Undo the last entry.</p>'; return; }
      if (an.approx) { el.innerHTML = '<h2>Too many arrangements</h2><p class="why">This edge is too tangled to count exactly in your browser. Use the basic rules, or open a square elsewhere to simplify it.</p>'; return; }
      if (a.best === null || a.best === undefined) { el.innerHTML = '<h2>Next click</h2><p class="hint">Nothing left to open.</p>'; return; }
      const p = an.probs[a.best], safeN = an.safe.length, mineN = an.mines.length;
      el.innerHTML = `<h2>Next click</h2>
        <div class="big"><div class="letter cellname ${p < 1e-9 ? 'ok' : ''}">${S.cellName(a.best)}</div>
          <div class="stats"><div class="stat"><b>${p < 1e-9 ? 'Safe' : pct(p)}</b><span>chance of a mine</span></div>
          <div class="stat"><b>2^${an.bits.toFixed(1)}</b><span>layouts left</span></div>
          <div class="stat"><b>${safeN} / ${mineN}</b><span>certain safe / mine</span></div></div></div>
        <p class="why">${safeN ? `<b>${plural(safeN, 'square')}</b> can be opened with no risk at all. The suggestion is the one most likely to open up the board.` : `No square is certain. The lowest mine chance anywhere is <b>${pct(p)}</b>; ties go to the square most likely to show a 0.`} The odds come from counting every way the ${S.M} mines could sit, exactly.</p>
        ${mode === 'practice' ? `<div class="actions"><button class="primary" data-go="${a.best}">${safeN ? 'Open it for me' : 'Take the gamble'}</button></div>` : ''}`;
    }
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

    function target(a) { return sel !== null && cur().cells[sel] < 0 ? sel : a.best; }
    function renderSplit(a) {
      a = a || last; const el = $('#msSplit', host), c = target(a);
      if (!a || lost || isWon() || c === null || c === undefined || a.an.impossible || a.an.approx) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split right now.</p>'; return; }
      const an = a.an, p = an.probs[c], n = 1500, per = 25;
      const groups = [];
      let samples = an.canSample ? S.sample(an, 900, Math.random.bind(Math)) : null;
      if (samples) {
        const cnt = new Array(9).fill(0); let safeN = 0;
        for (const l of samples) if (!l[c]) { cnt[S.NB[c].reduce((x, y) => x + l[y], 0)]++; safeN++; }
        for (let k = 0; k <= 8; k++) if (cnt[k]) groups.push({ id: String(k), x: Math.max(0.0001, (cnt[k] / Math.max(1, safeN)) * (1 - p) * n), plain: 'shows ' + k, k });
      } else if (1 - p > 1e-9) groups.push({ id: 'safe', x: (1 - p) * n, plain: 'safe', k: null });
      if (p > 1e-9) groups.push({ id: 'mine', x: p * n, plain: 'mine', k: 'mine' });
      groups.sort((x, y) => y.x - x.x);
      const view = groups.map((g, i) => ({ id: g.id, x: g.x, plain: g.plain, colour: g.k === 'mine' ? 'var(--mdanger)' : K.GROUP_COLOURS[i % 5],
        label: g.k === 'mine' ? '<span class="msbadge boom">Mine</span>' : g.k === null ? '<span class="msbadge">Safe</span>' : `<span class="msbadge" style="color:${NUMCOL[g.k] || 'inherit'}">${g.k === 0 ? '0 · opens up' : g.k}</span>`,
        body: g.k === 'mine' ? '<p class="hint" style="margin:0">The click ends the game.</p>' : g.k === null ? '' : `<p class="hint" style="margin:0 0 6px">${g.k} of its ${S.NB[c].filter((x) => cur().cells[x] < 0).length} hidden neighbours would be mines.</p>${mode === 'assist' ? `<div class="actions"><button class="primary" data-apply="${g.k}" data-cell="${c}">Apply: it shows ${g.k}</button></div>` : ''}` }));
      const chance = p < 1e-9 ? 'is safe' : `hides a mine with chance ${pct(p)}`;
      el.innerHTML = K.splitHtml({ title: `Split view · click ${S.cellName(c)}`, hint: `${S.cellName(c)} ${chance}. If it is safe, it shows a number. Each dot is ${per} of ${fmt(n)} equally likely worlds; the groups are what the game would answer. ${samples ? '' : 'The preview is too big to sample here, so only mine or safe is shown.'}`,
        n, per, unit: ['world', 'worlds'], groups: view, openId: open, legend: 'A world is one full arrangement of mines that fits everything shown. Taller groups are more likely answers.' });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function renderFunnel(a) {
      const rows = [];
      history.forEach((h, i) => {
        let bits = h.bits;
        if (bits === null) { const an = i === history.length - 1 ? a.an : S.analyze({ cells: h.cells }); bits = an.impossible || an.approx ? null : an.bits; h.bits = bits; }
        const prev = i ? history[i - 1].bits : null;
        rows.push({ label: h.label, frac: bits === null ? 1 : bits / T, text: bits === null ? '—' : `2^${bits.toFixed(1)}${prev !== null && prev !== undefined && i ? `  −${(prev - bits).toFixed(1)}b` : ''}`, kind: i === 0 ? 'start' : h.boom ? 'miss' : 'hit', current: i === history.length - 1, aria: `${h.label}` });
      });
      K.funnel($('#msFunnel', host), rows, (k) => { if (k < history.length - 1) { history = history.slice(0, k + 1); lost = false; sel = null; open = null; render(); } });
    }
    function render() {
      const a = analysis(); last = a;
      $('#msUndo', host).disabled = history.length < 2;
      renderBoard(a); renderBest(a); renderSplit(a); renderFunnel(a);
    }
    return { init() { host = $('#page-ms'); build(); syncControls(); fresh(); }, onShow() {} };
  })();

  const Bench = (function () {
    let kit = null, host;
    const cfgB = () => ({
      host, id: 'msb', title: 'Games won, by strategy', unit: 'gambles', ytitle: 'Games won', xmin: 0, secretName: 'board',
      intro: 'A gamble is a click that was not certain to be safe. The chart shows the share of games won using at most this many gambles. Where a line ends is the strategy’s win rate. Boards are Beginner (9×9, 10 mines); the first click is always safe and opens a patch.',
      strategies: MSER, xmax: () => 6, rand: S.rng,
      precomputed: () => window.MS_SIM || null,
      describe: () => 'Same boards and first clicks for every strategy.',
      newSecret: (r) => withBeginner(() => S.newSecret(r)),
      play: (sec, k, r) => withBeginner(() => S.playGame(sec, k, r)),
      legendStat: (res, key) => pct((res.wins ? res.wins[key] : res.counts[key].slice(0, res.xmax + 1).reduce((a, b) => a + b, 0)) / res.games),
      secretHtml: () => 'Same hidden board and same first click for everyone.',
      doneText: (r) => (r.solved ? `Won · ${r.gambles} ${r.gambles === 1 ? 'gamble' : 'gambles'}` : 'Hit a mine'),
      resultText: (r) => (r.solved ? `won with ${r.gambles}` : 'lost'),
      lane: (res, t) => {
        const row = t ? res.rows[t - 1] : null, board = row ? row.board : '?'.repeat(81);
        let h = '<div class="msmini">';
        for (let i = 0; i < 81; i++) {
          const ch = board[i], cls = ch === '?' ? 'h' : ch === '*' ? 'x' : 'o';
          h += `<i class="${cls} ${row && row.click === i ? 'last' : ''}" ${ch > '0' && ch <= '8' ? `style="color:${NUMCOL[+ch]}"` : ''}>${ch > '0' && ch <= '8' ? ch : ''}</i>`;
        }
        h += '</div>';
        const note = !row ? 'Waiting' : t >= res.rows.length ? (res.solved ? 'Cleared the board' : 'Hit a mine') : row.risky ? `Gamble · ${Math.round((row.p || 0) * 100) || '?'}% mine` : 'Safe by logic';
        return h + `<p class="hint" style="margin:6px 0 0">${note}</p>`;
      },
    });
    return { init() { host = $('#page-msbench'); kit = K.bench(cfgB()); }, onShow() { kit.show(); } };
  })();

  window.MinesweeperPage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
