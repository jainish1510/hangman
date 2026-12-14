// Mastermind pages: solver (pegs, best guess, split view, funnel) and strategy bench.
(function () {
  const M = window.Mastermind, K = window.Kit;
  const { $, fmt, pct } = window.UI;
  const esc = K.esc;
  // Eight colours, each with its own symbol so colour is never the only cue.
  const COL = [
    ['Red', '#d93a3a', '●'], ['Blue', '#2f6fe0', '▲'], ['Green', '#2a9a52', '■'], ['Yellow', '#e0b020', '◆'],
    ['Purple', '#8a4fd6', '★'], ['Orange', '#ee7d2a', '✚'], ['Teal', '#14a3a3', '▼'], ['Pink', '#e0559c', '♥'],
  ];
  const MSER = Object.keys(M.STRATEGIES).map((k, i) => ({ key: k, name: M.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle'][i] }));
  const peg = (c, cls = '') => `<i class="peg ${cls}" style="--pc:${COL[c][1]}" title="${COL[c][0]}">${COL[c][2]}</i>`;
  const row = (code, cls = '') => `<span class="prow2 ${cls}" aria-label="${code.map((c) => COL[c][0]).join(', ')}">${code.map((c) => peg(c)).join('')}</span>`;
  const fb = (b, w, pegs) => `<span class="fbpegs" aria-label="${b} right place, ${w} right colour wrong place">${'<i class="kb"></i>'.repeat(b)}${'<i class="kw"></i>'.repeat(w)}${'<i class="ke"></i>'.repeat(Math.max(0, pegs - b - w))}</span>`;
  const OKCOMBO = (p, c) => Math.pow(c, p) <= M.MAX_CODES;

  const cfgState = { pegs: 4, colours: 6 };
  const listeners = [];
  function setConfig(p, c) { cfgState.pegs = p; cfgState.colours = c; M.configure(p, c); listeners.forEach((f) => f()); }

  const Lab = (function () {
    let host, history = [], draft = [], bw = { b: 0, w: 0 }, strat = 'info', open = null, sel = null, an = null, last = null;
    const memo = new Map(), log2 = (n) => Math.log2(Math.max(1, n));

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Mastermind setup">
        <label>Pegs in the code <select id="mmPegs"></select></label>
        <label>Colours <select id="mmCols"></select></label>
        <label>Suggest by <select id="mmStrat"></select></label>
        <span class="grow"></span><button id="mmUndo">Undo</button><button id="mmReset">Reset</button>
      </section>
      <div id="mmNote" class="callout" hidden></div>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="Your guesses"><div class="row-between"><h2>Your guesses</h2><span id="mmCount" class="muted"></span></div>
            <div id="mmBoard" class="mmboard"></div>
            <div class="mmentry" id="mmEntry">
              <p class="hint" style="margin:0 0 6px">1 · Pick the pegs you played</p>
              <div class="mmslots" id="mmSlots"></div><div class="mmpal" id="mmPal"></div>
              <p class="hint" style="margin:10px 0 6px">2 · How many pegs did the game give back?</p>
              <div class="mmfb"><span class="stepper"><button id="mmBm" aria-label="Fewer black pegs">−</button><b id="mmB">0</b><button id="mmBp" aria-label="More black pegs">+</button></span> <span class="kb big"></span> right colour, right place
                <span class="stepper"><button id="mmWm" aria-label="Fewer white pegs">−</button><b id="mmW">0</b><button id="mmWp" aria-label="More white pegs">+</button></span> <span class="kw big"></span> right colour, wrong place</div>
              <div class="actions" style="margin-top:10px"><button class="primary" id="mmAdd">Add guess</button><button id="mmClear">Clear</button></div>
              <p class="hint" id="mmHint"></p>
            </div></section>
        </div>
        <div class="col">
          <section class="card best" aria-live="polite" id="mmBest"></section>
          <section class="card splitwrap" id="mmSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How many codes are still possible after each guess (bar length is bits on a log scale). Tap a step to go back to it.</p>
        <div id="mmFunnel" class="funnel"></div></section>
      <section class="card" aria-label="Possible codes"><h2>Possible codes <span class="muted" id="mmLeft"></span></h2><div id="mmCodes" class="mmcodes"></div></section>`;
      $('#mmStrat', host).innerHTML = Object.entries(M.STRATEGIES).map(([k, v]) => `<option value="${k}" ${k === strat ? 'selected' : ''}>${v.name}</option>`).join('');
      $('#mmStrat', host).onchange = (e) => { strat = e.target.value; sel = null; open = null; render(); };
      $('#mmPegs', host).onchange = (e) => { let p = +e.target.value, c = cfgState.colours; while (!OKCOMBO(p, c)) c--; setConfig(p, c); };
      $('#mmCols', host).onchange = (e) => { let c = +e.target.value, p = cfgState.pegs; while (!OKCOMBO(p, c)) p--; setConfig(p, c); };
      $('#mmUndo', host).onclick = () => { history.pop(); sel = null; open = null; render(); };
      $('#mmReset', host).onclick = () => fresh();
      $('#mmClear', host).onclick = () => { draft = []; bw = { b: 0, w: 0 }; render(); };
      const clamp = () => { const P = M.PEGS; bw.b = Math.max(0, Math.min(P, bw.b)); bw.w = Math.max(0, Math.min(P - bw.b, bw.w)); };
      $('#mmBm', host).onclick = () => { bw.b--; clamp(); render(); }; $('#mmBp', host).onclick = () => { bw.b++; clamp(); render(); };
      $('#mmWm', host).onclick = () => { bw.w--; clamp(); render(); }; $('#mmWp', host).onclick = () => { bw.w++; clamp(); render(); };
      $('#mmAdd', host).onclick = () => { history.push({ code: draft.slice(), i: M.outIndex(bw.b, bw.w), b: bw.b, w: bw.w }); draft = []; bw = { b: 0, w: 0 }; sel = null; open = null; render(); };
      host.addEventListener('click', (ev) => {
        const p = ev.target.closest('[data-pal]'); if (p) { if (draft.length < M.PEGS) { draft.push(+p.dataset.pal); render(); } return; }
        const s = ev.target.closest('[data-slot]'); if (s) { draft.splice(+s.dataset.slot, 1); render(); return; }
        const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
        const u = ev.target.closest('[data-use]'); if (u) { draft = u.dataset.use.split('').map(Number); render(); return; }
        const a = ev.target.closest('[data-apply]'); if (a) { const [b, w] = a.dataset.apply.split('-').map(Number); history.push({ code: a.dataset.code.split('').map(Number), i: M.outIndex(b, w), b, w }); draft = []; open = null; sel = null; render(); return; }
        const q = ev.target.closest('[data-sel]'); if (q) { sel = q.dataset.sel; open = null; render(); return; }
      });
      renderSelects();
    }
    function renderSelects() {
      $('#mmPegs', host).innerHTML = [3, 4, 5].map((n) => `<option value="${n}" ${n === cfgState.pegs ? 'selected' : ''}>${n} pegs</option>`).join('');
      $('#mmCols', host).innerHTML = [3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${n === cfgState.colours ? 'selected' : ''}>${n} colours</option>`).join('');
    }
    function fresh() { history = []; draft = []; bw = { b: 0, w: 0 }; open = null; sel = null; memo.clear(); renderSelects(); render(); }
    listeners.push(() => { if (host) fresh(); });

    const hkey = () => history.map((h) => h.code.join('') + ':' + h.i).join(',') + '|' + cfgState.pegs + cfgState.colours + strat;
    function compute() {
      const cands = M.filter(M.CODES, history), k = hkey();
      if (!memo.has(k)) {
        if (!cands.length) memo.set(k, { list: [], pick: null });
        else { const list = M.suggest(cands, M.rng(history.length + 5), 5); memo.set(k, { list, pick: strat === 'info' ? list[0].guess : M.choose(strat, cands, M.rng(history.length + 9)).guess }); }
      }
      return { cands, ...memo.get(k) };
    }
    const done = () => history.length && history[history.length - 1].b === M.PEGS;

    function renderBoard() {
      const P = M.PEGS;
      $('#mmBoard', host).innerHTML = history.length ? history.map((h, i) => `<div class="mmline"><span class="muted">${i + 1}</span>${row(h.code)}${fb(h.b, h.w, P)}</div>`).join('') : '<p class="hint" style="margin:0 0 8px">No guesses yet. The best first guess is suggested on the right.</p>';
      $('#mmCount', host).textContent = `${history.length} ${history.length === 1 ? 'guess' : 'guesses'}`;
      $('#mmEntry', host).hidden = !!done();
      $('#mmSlots', host).innerHTML = Array.from({ length: P }, (_, i) => draft[i] !== undefined ? `<button class="slot" data-slot="${i}" aria-label="Remove peg ${i + 1}">${peg(draft[i])}</button>` : '<span class="slot empty"></span>').join('');
      $('#mmPal', host).innerHTML = Array.from({ length: M.COLOURS }, (_, c) => `<button class="palb" data-pal="${c}" aria-label="${COL[c][0]}" ${draft.length >= P ? 'disabled' : ''}>${peg(c)}</button>`).join('');
      $('#mmB', host).textContent = bw.b; $('#mmW', host).textContent = bw.w;
      $('#mmBm', host).disabled = bw.b <= 0; $('#mmBp', host).disabled = bw.b >= P; $('#mmWm', host).disabled = bw.w <= 0; $('#mmWp', host).disabled = bw.b + bw.w >= P;
      const ok = draft.length === P && M.legal(bw.b, bw.w);
      $('#mmAdd', host).disabled = !ok;
      $('#mmHint', host).textContent = draft.length < P ? `Tap ${P - draft.length} more colour${P - draft.length === 1 ? '' : 's'}.` : !M.legal(bw.b, bw.w) ? `${bw.b} black and ${bw.w} white is impossible with ${P} pegs. Change the numbers.` : 'Ready. Add the guess.';
    }
    function renderNote(c) {
      const el = $('#mmNote', host);
      if (history.length && !c.cands.length) { el.hidden = false; el.textContent = 'No code fits all those answers. A black or white count is probably wrong. Undo the last guess and check.'; } else el.hidden = true;
    }
    function renderBest(c) {
      const el = $('#mmBest', host);
      if (done()) { el.innerHTML = `<h2>Solved</h2><div class="big">${row(history[history.length - 1].code, 'lg')}</div><p class="why">Cracked in ${history.length} ${history.length === 1 ? 'guess' : 'guesses'}.</p>`; an = null; return; }
      if (!c.pick) { el.innerHTML = '<h2>Next guess</h2><p class="hint">Nothing fits.</p>'; an = null; return; }
      const g = sel ? sel.split('').map(Number) : c.pick;
      an = M.split(g, c.cands);
      const isC = c.cands.some((x) => x.join('') === g.join(''));
      const e = an.expected;
      el.innerHTML = `<h2>${sel ? 'Preview' : 'Next guess'} · ${esc(M.STRATEGIES[strat].name)}</h2>
        <div class="big"><button class="usec" data-use="${g.join('')}" aria-label="Copy this guess into the entry">${row(g, 'lg')}</button>
          <div class="stats"><div class="stat"><b>${fmt(c.cands.length)}</b><span>codes left</span></div><div class="stat"><b>${an.bits.toFixed(2)}</b><span>bits expected</span></div>
          <div class="stat"><b>${an.worst}</b><span>worst case left</span></div></div></div>
        <p class="why">${isC ? 'This guess could be the code.' : 'This guess cannot be the code, but splits the rest well.'} ${c.cands.length === 1 ? 'Only one code fits.' : `On average it leaves about ${e < 10 ? e.toFixed(1) : fmt(e)} of ${fmt(c.cands.length)} codes; at worst ${an.worst}. ${esc(M.STRATEGIES[strat].note)}`} Tap the guess to copy it into the entry.</p>
        ${c.list.length > 1 ? `<p class="hint" style="margin-bottom:4px">Other strong guesses (tap to preview):</p><div class="alts">${c.list.map((x) => `<button class="alt ${x.guess.join('') === g.join('') ? 'on' : ''}" data-sel="${x.guess.join('')}">${row(x.guess, 'sm')} <em>${x.bits.toFixed(2)}b</em></button>`).join('')}</div>` : ''}`;
    }
    function renderSplit() {
      const el = $('#mmSplit', host), c = last;
      if (!an || !c || c.cands.length < 2) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; return; }
      const n = c.cands.length, per = Math.max(1, Math.ceil(n / 300)), P = M.PEGS;
      const gs = []; for (let b = 0; b <= P; b++) for (let w = 0; w + b <= P; w++) { const x = an.counts[M.outIndex(b, w)]; if (x) gs.push({ b, w, x }); }
      gs.sort((a, b) => b.x - a.x);
      const groups = gs.map((g, i) => ({ id: g.b + '-' + g.w, x: g.x, plain: `${g.b} black ${g.w} white`, colour: g.b === P ? 'var(--good)' : K.GROUP_COLOURS[i % 5],
        label: fb(g.b, g.w, P), body: bodyFor(g, c) }));
      el.innerHTML = K.splitHtml({ title: `Split view · guess ${row(an.guess, 'sm')}`, hint: `Each dot is ${per === 1 ? 'one code' : fmt(per) + ' codes'}. The guess sorts the ${fmt(n)} codes into ${gs.length} groups by the pegs the game would give back. ${an.bits.toFixed(2)} bits. Open a group to see sample codes, or apply it if that is what you got.`,
        n, per, unit: ['code', 'codes'], groups, openId: open, legend: 'Black peg = right colour in the right place. White peg = right colour, wrong place. Grey = nothing.' });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function bodyFor(g, c) {
      const list = c.cands.filter((x) => { const f = M.feedback(an.guess, x); return f.b === g.b && f.w === g.w; });
      return `<div class="mmcodes">${list.slice(0, 10).map((x) => row(x, 'sm')).join('')}</div>${list.length > 10 ? `<p class="hint">… +${fmt(list.length - 10)} more</p>` : ''}<div class="actions"><button class="primary" data-apply="${g.b}-${g.w}" data-code="${an.guess.join('')}">Apply: this is what I got</button></div>`;
    }
    function renderFunnel(c) {
      const total = M.CODES.length, T = log2(total), rows = [{ label: 'Start', frac: 1, text: `${fmt(total)} codes`, kind: 'start' }];
      let cur = M.CODES;
      history.forEach((h, i) => { cur = M.filter(cur, [h]); rows.push({ label: `Guess ${i + 1}`, frac: log2(cur.length) / T, text: `${fmt(cur.length)} code${cur.length === 1 ? '' : 's'}`, kind: h.b === M.PEGS ? 'start' : 'hit', current: i === history.length - 1, aria: `Guess ${i + 1}: ${cur.length} codes left` }); });
      if (an && c.cands.length > 1) rows.push({ label: 'If you play the suggestion', frac: log2(an.expected) / T, text: `≈ ${an.expected < 10 ? an.expected.toFixed(1) : fmt(an.expected)} codes`, kind: 'ghost', ghost: true });
      K.funnel($('#mmFunnel', host), rows, (k) => { if (k < rows.length - 1) { history = history.slice(0, k); open = null; sel = null; render(); } });
    }
    function renderCodes(c) {
      $('#mmLeft', host).textContent = `· ${fmt(c.cands.length)} of ${fmt(M.CODES.length)}`;
      $('#mmCodes', host).innerHTML = c.cands.slice(0, 48).map((x) => `<button class="usec" data-use="${x.join('')}" aria-label="Copy into entry">${row(x, 'sm')}</button>`).join('') + (c.cands.length > 48 ? `<span class="muted">+ ${fmt(c.cands.length - 48)} more</span>` : '');
    }
    function render() {
      const c = compute(); last = c;
      $('#mmUndo', host).disabled = !history.length;
      renderBoard(); renderNote(c); renderBest(c); renderSplit(); renderFunnel(c); renderCodes(c);
    }
    return { init() { host = $('#page-mm'); build(); render(); }, onShow() {} };
  })();

  const Bench = (function () {
    let kit = null, host;
    const memo = new Map();
    const cfg = () => ({
      host, id: 'mmb', title: 'Guesses to crack the code, by strategy', unit: 'guesses', secretName: 'code',
      intro: 'Each strategy played the same hidden codes. The chart shows the share cracked within a number of guesses.',
      strategies: MSER, xmax: () => 8, rand: M.rng,
      precomputed: () => (window.MM_SIM && cfgState.pegs === 4 && cfgState.colours === 6 ? window.MM_SIM : null),
      describe: () => `${cfgState.pegs} pegs, ${cfgState.colours} colours (${fmt(M.CODES.length)} possible codes). Change the setup on the Solver page.`,
      newSecret: (r) => M.CODES[Math.floor(r() * M.CODES.length)],
      play: (sec, k, r) => M.playGame(sec, k, r, memo, 14),
      secretHtml: (s) => `The hidden code is a secret until a strategy finds it.`,
      lane: (res, t) => {
        let h = '';
        for (let i = 0; i < 8; i++) h += i < t ? `<div class="mmline sm">${row(res.rows[i].code, 'sm')}${fb(res.rows[i].b, res.rows[i].w, M.PEGS)}</div>` : `<div class="mmline sm"><span class="prow2 sm">${Array.from({ length: M.PEGS }, () => '<i class="peg empty"></i>').join('')}</span></div>`;
        return h + `<p class="hint" style="margin:4px 0 0">${t ? fmt(res.rows[t - 1].left) + ' codes left' : 'Waiting'}</p>`;
      },
    });
    listeners.push(() => { memo.clear(); if (kit) kit.reset(); });
    return { init() { host = $('#page-mmbench'); kit = K.bench(cfg()); }, onShow() { kit.show(); if (!kit.hasResult()) kit.auto(); } };
  })();

  window.MastermindPage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
