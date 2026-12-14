// Sudoku pages: solver (candidate grid, next logical step, split view, funnel) and strategy bench.
(function () {
  const Sd = window.Sudoku, K = window.Kit;
  const { $, fmt, pct } = window.UI;
  const esc = K.esc;
  const SSER = Object.keys(Sd.STRATEGIES).map((k, i) => ({ key: k, name: Sd.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle', 'cross'][i] }));
  const LEVEL_CLUES = { easy: 38, medium: 32, hard: 27, expert: 24 };

  const Lab = (function () {
    let host, given = new Int8Array(81), hist = [], sel = null, pencil = true, entering = false, open = null, note = '', last = null;
    const cur = () => hist[hist.length - 1];
    const cache = new Map();

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Sudoku options">
        <label>Difficulty <select id="sdLevel"><option value="easy">Easy</option><option value="medium" selected>Medium</option><option value="hard">Hard</option><option value="expert">Expert</option></select></label>
        <button id="sdNew" class="primary">New puzzle</button><button id="sdEmpty">Enter my own</button>
        <label class="check"><input type="checkbox" id="sdPencil" checked> Show candidates</label>
        <span class="grow"></span><button id="sdUndo">Undo</button><button id="sdReset">Restart</button>
      </section>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="Grid">
            <div class="row-between"><h2 id="sdTitle">Grid</h2><span id="sdCount" class="muted"></span></div>
            <div id="sdBoard" class="sdboard" role="grid" aria-label="Sudoku grid"></div>
            <div id="sdPad" class="sdpad" role="group" aria-label="Digits"></div>
            <p class="hint" id="sdHint"></p>
            <div id="sdDone" class="actions" hidden><button class="primary" id="sdFinish">Done entering</button></div>
          </section>
        </div>
        <div class="col">
          <section class="card best" aria-live="polite" id="sdBest"></section>
          <section class="card splitwrap" id="sdSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How much is still undecided after each step: the sum, over the empty squares, of log₂(options left in that square). Zero means solved. Tap a step to go back to it.</p>
        <div id="sdFunnel" class="funnel"></div></section>`;
      $('#sdNew', host).onclick = newPuzzle;
      $('#sdEmpty', host).onclick = startEntering;
      $('#sdFinish', host).onclick = finishEntering;
      $('#sdPencil', host).onchange = (e) => { pencil = e.target.checked; render(); };
      $('#sdUndo', host).onclick = () => { if (hist.length > 1) { hist.pop(); open = null; render(); } };
      $('#sdReset', host).onclick = () => { if (entering) { given = new Int8Array(81); setState(given, 'Empty grid'); } else if (hist.length) { hist = hist.slice(0, 1); open = null; render(); } };
      $('#sdPad', host).innerHTML = Array.from({ length: 9 }, (_, i) => `<button data-d="${i + 1}">${i + 1}</button>`).join('') + '<button data-d="0" aria-label="Erase">⌫</button>';
      host.addEventListener('click', onClick);
      document.addEventListener('keydown', (e) => { if (host.hidden || !sel || /input|select|textarea/i.test(e.target.tagName)) return; if (/^[0-9]$/.test(e.key)) enter(+e.key); else if (e.key === 'Backspace' || e.key === 'Delete') enter(0); else if (e.key.startsWith('Arrow')) { const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; sel = Math.max(0, Math.min(8, Sd.ROW(sel) + dr)) * 9 + Math.max(0, Math.min(8, Sd.COL(sel) + dc)); render(); e.preventDefault(); } });
    }
    function setState(grid, label) {
      const st = Sd.fromGrid(grid); hist = [{ grid: st.grid, cands: st.cands, label, bits: Sd.bits(st) }]; sel = null; open = null; note = ''; cache.clear(); render();
    }
    function newPuzzle() {
      entering = false;
      const lvl = $('#sdLevel', host).value, p = Sd.generate(Math.random.bind(Math), LEVEL_CLUES[lvl]);
      given = Int8Array.from(p.puzzle); setState(given, `${lvl[0].toUpperCase() + lvl.slice(1)} puzzle · ${p.clues} clues`);
    }
    function startEntering() { entering = true; given = new Int8Array(81); setState(given, 'Empty grid'); }
    function finishEntering() {
      const g = cur().grid;
      if (!Sd.validGrid(g)) { note = 'Two equal digits share a row, column or box. Fix those first.'; render(); return; }
      const n = Sd.countSolutions(g, 2);
      if (n === 0) { note = 'This grid has no solution. Check the digits.'; render(); return; }
      entering = false; given = Int8Array.from(g); note = n > 1 ? 'Heads up: this puzzle has more than one solution, so logic alone cannot finish it.' : '';
      setState(given, 'Your puzzle'); if (n > 1) { note = 'Heads up: this puzzle has more than one solution, so logic alone cannot finish it.'; render(); }
    }
    function enter(d) {
      if (sel === null) return;
      if (entering) { const g = cur().grid.slice(); g[sel] = d; given = Int8Array.from(g); const st = Sd.fromGrid(g); hist = [{ grid: st.grid, cands: st.cands, label: 'Empty grid', bits: Sd.bits(st) }]; render(); return; }
      if (given[sel]) return;
      const s = Sd.clone(cur());
      if (d === 0) { if (!s.grid[sel]) return; const g = s.grid.slice(); g[sel] = 0; const fresh = Sd.fromGrid(g); // erased: candidates are rebuilt, earlier eliminations are lost
        hist.push({ grid: fresh.grid, cands: fresh.cands, label: `Cleared ${Sd.cellName(sel)}`, bits: Sd.bits(fresh) }); open = null; render(); return; }
      if (s.grid[sel] === d) return;
      if (!s.grid[sel] && !(s.cands[sel] & (1 << d))) note = `${d} is already in that row, column or box, but I placed it anyway so you can see the conflict.`; else note = '';
      const g = s.grid.slice(); g[sel] = d; const st = Sd.fromGrid(g);
      hist.push({ grid: st.grid, cands: st.cands, label: `You placed ${d} in ${Sd.cellName(sel)}`, bits: Sd.bits(st) }); open = null; render();
    }

    function onClick(ev) {
      const c = ev.target.closest('[data-c]'); if (c && c.closest('#sdBoard')) { sel = +c.dataset.c; open = null; render(); return; }
      const d = ev.target.closest('[data-d]'); if (d) { enter(+d.dataset.d); return; }
      if (ev.target.closest('[data-apply]')) { applyHint(); return; }
      const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
      const pl = ev.target.closest('[data-place]'); if (pl) { const [cell, dg] = pl.dataset.place.split(':').map(Number); const s = Sd.clone(cur()); Sd.place(s, cell, dg); push(s, `You placed ${dg} in ${Sd.cellName(cell)}`); return; }
      const rm = ev.target.closest('[data-remove]'); if (rm) { const [cell, dg] = rm.dataset.remove.split(':').map(Number); const s = Sd.clone(cur()); s.cands[cell] &= ~(1 << dg); push(s, `Ruled out ${dg} in ${Sd.cellName(cell)}`); return; }
    }
    function push(s, label) { hist.push({ grid: s.grid, cands: s.cands, label, bits: Sd.bits(s) }); open = null; render(); }
    function applyHint() { const a = analysis(); if (!a.step) return; const s = Sd.clone(cur()); Sd.apply(s, a.step); push(s, `${a.step.tech}${a.step.place ? `: ${Sd.cellName(a.step.place.cell)} = ${a.step.place.digit}` : ` (${a.step.elim.length} removed)`}`); }

    function analysis() {
      const key = Array.from(cur().grid).join('') + '|' + Array.from(cur().cands).join(',');
      if (!cache.has(key)) {
        const s = cur(), st = Sd.nextStep(s, 3);
        let guessCell = null;
        if (!st && !Sd.solved(s)) { let bc = 10; for (let i = 0; i < 81; i++) if (!s.grid[i]) { const c = Sd.bitCount(s.cands[i]); if (c > 0 && c < bc) { bc = c; guessCell = i; } } }
        cache.set(key, { step: st, guessCell, bad: Sd.contradiction(s), done: Sd.solved(s) });
      }
      return cache.get(key);
    }

    function renderBoard(a) {
      const s = cur(), step = entering ? null : a.step, hi = new Set(step ? step.cells : []), elim = new Map();
      if (step) step.elim.forEach((e) => elim.set(e.cell * 10 + e.digit, true));
      const selD = sel !== null && s.grid[sel] ? s.grid[sel] : 0;
      let h = '';
      for (let i = 0; i < 81; i++) {
        const v = s.grid[i], r = Sd.ROW(i), c = Sd.COL(i);
        let cls = 'sdcell' + (c % 3 === 2 && c < 8 ? ' rb' : '') + (r % 3 === 2 && r < 8 ? ' bb' : '');
        if (i === sel) cls += ' sel'; else if (sel !== null && Sd.PEERS[sel].includes(i)) cls += ' peer';
        if (hi.has(i)) cls += ' hint'; if (step && step.place && step.place.cell === i) cls += ' target';
        if (selD && v === selD && i !== sel) cls += ' same';
        let inner = '';
        if (v) { cls += given[i] && !entering ? ' given' : given[i] ? ' given' : entering ? ' given' : ' mine'; inner = String(v); }
        else if (!v && s.cands[i] === 0 && !entering) { cls += ' dead'; }
        else if (pencil && !entering) inner = `<span class="pm">${Array.from({ length: 9 }, (_, k) => { const d = k + 1, on = s.cands[i] & (1 << d); return `<i class="${on ? (elim.has(i * 10 + d) ? 'x' : step && step.place && step.place.cell === i && step.place.digit === d ? 'p' : 'on') : ''}">${on ? d : ''}</i>`; }).join('')}</span>`;
        h += `<button class="${cls}" data-c="${i}" aria-label="${Sd.cellName(i)}${v ? ', ' + v : ', empty'}">${inner}</button>`;
      }
      $('#sdBoard', host).innerHTML = h;
      let empty = 0; for (let i = 0; i < 81; i++) if (!s.grid[i]) empty++;
      $('#sdCount', host).textContent = entering ? `${81 - empty} digits entered` : `${empty} empty squares`;
      $('#sdTitle', host).textContent = entering ? 'Type your puzzle' : 'Grid';
      $('#sdDone', host).hidden = !entering;
      $('#sdHint', host).innerHTML = (note ? `<b>${esc(note)}</b> ` : '') + (entering ? 'Tap a square and a digit to enter the given numbers, then press Done entering.' : 'Tap a square and a digit to fill it. Red digits in the small grids are about to be ruled out. The highlighted squares show where the next step works.');
      $('#sdUndo', host).disabled = hist.length < 2;
    }

    function renderBest(a) {
      const el = $('#sdBest', host), s = cur();
      if (entering) { el.innerHTML = '<h2>Next step</h2><p class="hint">Enter the givens first. Press Done entering and I will show logical steps.</p>'; return; }
      if (a.done) { el.innerHTML = '<h2>Solved</h2><p class="why"><span class="ok-box">Every square is filled.</span> Nice. Undo steps or press New puzzle to go again.</p>'; return; }
      if (a.bad) { el.innerHTML = '<h2>Contradiction</h2><p class="why">A square has no digits left, so an earlier digit was wrong. Undo back to before the mistake.</p>'; return; }
      let empty = 0; for (let i = 0; i < 81; i++) if (!s.grid[i]) empty++;
      const bitsNow = Sd.bits(s);
      if (a.step) {
        const st = a.step;
        el.innerHTML = `<h2>Next step</h2>
          <div class="big"><div class="letter cellname techname">${esc(st.tech)}</div>
            <div class="stats"><div class="stat"><b>${empty}</b><span>empty squares</span></div><div class="stat"><b>${bitsNow.toFixed(1)}</b><span>bits undecided</span></div><div class="stat"><b>${st.place ? 'Place' : st.elim.length + ' ✕'}</b><span>${st.place ? `${st.place.digit} in ${Sd.cellName(st.place.cell)}` : 'candidates removed'}</span></div></div></div>
          <p class="why">${esc(st.text)}</p><div class="actions"><button class="primary" data-apply="1">Apply this step</button></div>`;
      } else {
        const g = a.guessCell;
        el.innerHTML = `<h2>Stuck: needs a guess</h2>
          <p class="why">No single, pair, locked-digit or X-Wing step is left. The best guess is in <b>${Sd.cellName(g)}</b>, which has only ${Sd.bitCount(s.cands[g])} options. The split view shows what each option leads to.</p>`;
        if (sel === null) sel = g;
      }
    }

    function target(a) { return sel !== null && !cur().grid[sel] && cur().cands[sel] ? sel : a.guessCell; }
    function renderSplit(a) {
      a = a || last; const el = $('#sdSplit', host);
      const c = !entering && a && !a.done && !a.bad ? target(a) : null;
      if (c === null || c === undefined) { el.innerHTML = '<h2>Split view</h2><p class="hint">Select an empty square to see what each of its options would lead to.</p>'; return; }
      const s = cur(), ds = Sd.digitsOf(s.cands[c]);
      const groups = ds.map((d, i) => {
        const t = Sd.clone(s); Sd.place(t, c, d);
        const before = (() => { let n = 0; for (let k = 0; k < 81; k++) if (!t.grid[k]) n++; return n; })();
        Sd.runLogic(t, 3);
        const bad = Sd.contradiction(t), solved = Sd.solved(t); let after = 0; for (let k = 0; k < 81; k++) if (!t.grid[k]) after++;
        const gained = before - after;
        const label = bad ? `<span class="msbadge boom">${d} ✗ contradiction</span>` : solved ? `<span class="msbadge">${d} ✓ solves the puzzle</span>` : `<span class="msbadge">${d} → ${gained} more filled</span>`;
        return { id: String(d), x: 1, right: bad ? 'rules out' : solved ? 'solves it' : gained + ' filled', plain: `digit ${d}`, colour: bad ? 'var(--mdanger)' : solved ? 'var(--good)' : K.GROUP_COLOURS[i % 5], label,
          body: bad ? `<p class="hint" style="margin:0 0 6px">Putting ${d} here, then following the logic, ends in a square with no options. So ${d} cannot go in ${Sd.cellName(c)}.</p><div class="actions"><button class="primary" data-remove="${c}:${d}">Rule out ${d}</button></div>` : `<p class="hint" style="margin:0 0 6px">Assuming ${d}, the logic fills ${gained} more square${gained === 1 ? '' : 's'}${solved ? ' and finishes the grid' : ' and then stalls'}.</p><div class="actions"><button class="primary" data-place="${c}:${d}">Place ${d}</button></div>` };
      });
      el.innerHTML = K.splitHtml({ title: `Split view · ${Sd.cellName(c)}`, hint: `${Sd.cellName(c)} could be ${ds.join(', ')}. Pretend each in turn and follow the logic. A digit that ends in a contradiction can be struck out; one that solves the grid is the answer.`, n: ds.length, per: 1, unit: ['option', 'options'], groups, openId: open, legend: 'Equal slices: each option is one possibility. What matters is where it leads.' });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function renderFunnel() {
      const T = Math.max(1, hist[0].bits || 1), rows = hist.map((h, i) => ({ label: h.label, frac: h.bits / T, text: `${h.bits.toFixed(1)} bits${i && hist[i - 1].bits !== h.bits ? `  −${(hist[i - 1].bits - h.bits).toFixed(1)}b` : ''}`, kind: i === 0 ? 'start' : 'hit', current: i === hist.length - 1, aria: `${h.label}: ${h.bits.toFixed(1)} bits undecided` }));
      K.funnel($('#sdFunnel', host), rows, (k) => { if (k < hist.length - 1) { hist = hist.slice(0, k + 1); open = null; render(); } });
    }
    function render() {
      const a = entering ? { done: false, bad: false, step: null, guessCell: null } : analysis(); last = a;
      renderBoard(a); renderBest(a); renderSplit(a); renderFunnel();
    }
    return { init() { host = $('#page-sd'); build(); newPuzzle(); }, onShow() {} };
  })();

  const Bench = (function () {
    let kit = null, host;
    const cfg = () => ({
      host, id: 'sdb', title: 'Puzzles solved, by strategy', unit: 'wrong guesses', ytitle: 'Puzzles solved', xmin: 0, secretName: 'puzzle',
      intro: 'A wrong guess is a digit tried and later undone. Logic-only strategies stop when they run out of steps, so they only appear at 0. Puzzles have about 24 clues and exactly one solution.',
      strategies: SSER, xmax: () => 6, rand: Sd.rng,
      precomputed: () => window.SD_SIM || null,
      describe: () => 'Same puzzles for every strategy.',
      newSecret: (r) => Sd.generate(r, 24).puzzle,
      play: (sec, k, r) => Sd.playGame(sec, k, r),
      legendStat: (res, key) => pct((res.wins ? res.wins[key] : res.counts[key].slice(0, res.xmax + 1).reduce((a, b) => a + b, 0)) / res.games),
      secretHtml: () => 'Same puzzle for everyone. Grey digits are the clues.',
      doneText: (r) => (r.solved ? (r.count ? `Solved · ${r.count} undone` : 'Solved · no guessing') : 'Stuck'),
      resultText: (r) => (r.solved ? (r.count ? `solved after ${fmt(r.count)} undone guesses` : 'solved by logic') : 'stuck'),
      lane: (res, t) => {
        const board = t ? res.rows[t - 1].board : res.start;
        let h = '<div class="sdmini">';
        for (let i = 0; i < 81; i++) { const ch = board[i], isClue = res.start[i] !== '0'; h += `<i class="${ch === '0' ? '' : isClue ? 'c' : 'n'}${(i % 9) % 3 === 2 && i % 9 < 8 ? ' rb' : ''}${Math.floor(i / 9) % 3 === 2 && i < 72 ? ' bb' : ''}">${ch === '0' ? '' : ch}</i>`; }
        return h + `</div><p class="hint" style="margin:6px 0 0">${t ? esc(res.rows[t - 1].label) : 'Waiting'}</p>`;
      },
    });
    return { init() { host = $('#page-sdbench'); kit = K.bench(cfg()); }, onShow() { kit.show(); } };
  })();

  window.SudokuPage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
