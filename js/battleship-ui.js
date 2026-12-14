// Battleship pages: setup, solver (board, heatmap, split view, funnel), strategy bench (chart, race), how it works.
(function () {
  const B = window.Battleship;
  const { $, $$, fmt, pct, plural, countTo, marker } = window.UI;
  const SIM = window.BS_SIM;                       // precomputed for the classic 10x10 game only
  const spec = (f) => ({ len: f.len, wide: f.wide });
  const fleetOf = (list) => B.makeFleet(list).map(spec);          // normalised, biggest first
  const CLASSIC = { size: 10, sizes: fleetOf([5, 4, 3, 3, 2]) };

  // ---------------------------------------------------------------------
  // Shared setup: board size + fleet (each ship is 1 or 2 squares wide)
  // ---------------------------------------------------------------------
  const cfg = { size: 10, sizes: CLASSIC.sizes.slice(), preset: 'classic' };
  const listeners = [];
  const shipText = (x) => (x.wide === 2 ? `${x.len}×2` : String(x.len));
  const area = (sp) => sp.len * sp.wide;
  const cellsOf = (sizes) => sizes.reduce((a, b) => a + area(b), 0);
  const keyOf = (sizes) => sizes.map((x) => x.len + 'x' + x.wide).join(',');
  const isClassic = () => cfg.size === CLASSIC.size && keyOf(cfg.sizes) === keyOf(CLASSIC.sizes);
  const MAX_SHIPS = 8, MAX_BOARD = 14, MAX_FILL = 0.4;
  const maxLen = () => Math.min(cfg.size, 10);
  const maxCells = () => Math.floor(cfg.size * cfg.size * MAX_FILL);
  const presetOf = () => Object.entries(B.PRESETS).find(([, v]) => keyOf(fleetOf(v.sizes)) === keyOf(cfg.sizes))?.[0] || 'custom';
  let bitsCache = {};
  function totalBits() {
    if (isClassic() && SIM) return SIM.totalBits;
    const key = cfg.size + ':' + keyOf(cfg.sizes);
    if (!(key in bitsCache)) bitsCache[key] = B.estimateTotalBits(B.rng(5), 2500);
    return bitsCache[key];
  }
  // Ship marks on the board: the initial letter when all initials differ, else the ship number.
  function sym(k) {
    const ini = B.FLEET.map((f) => f.name[0]);
    return new Set(ini).size === ini.length ? ini[k] : String(k + 1);
  }
  const blocks = (f) => `<span class="blocks w${f.wide}" style="--len:${f.len}" aria-hidden="true">${'<i></i>'.repeat(f.len * f.wide)}</span>`;
  function fit() { // trim the fleet until it fits the board
    cfg.sizes = fleetOf(cfg.sizes.map((x) => ({ len: Math.min(x.len, maxLen()), wide: x.wide })));
    while (cfg.sizes.length > 1 && cellsOf(cfg.sizes) > maxCells()) cfg.sizes.pop();
    for (let g = 0; g < 100 && cellsOf(cfg.sizes) > maxCells(); g++) {   // still too big: shrink the biggest ship
      const x = cfg.sizes[0];
      if (x.wide === 2 && x.len <= 2) x.wide = 1; else if (x.len > 1) x.len--; else break;
      cfg.sizes = fleetOf(cfg.sizes);
    }
  }
  function renderSetup() {
    $('#bsSize').innerHTML = Array.from({ length: MAX_BOARD - 4 }, (_, i) => i + 5).map((n) => `<option value="${n}" ${n === cfg.size ? 'selected' : ''}>${n} × ${n}</option>`).join('');
    $('#bsPreset').innerHTML = Object.entries(B.PRESETS).map(([k, v]) => `<option value="${k}" ${k === cfg.preset ? 'selected' : ''}>${v.name}</option>`).join('') + `<option value="custom" ${cfg.preset === 'custom' ? 'selected' : ''}>Custom</option>`;
    const fleet = B.makeFleet(cfg.sizes), room = maxCells() - cellsOf(cfg.sizes);
    $('#bsShips').innerHTML = fleet.map((f, i) => `<span class="shipchip" title="${f.name}">
        <span class="sname">${f.name}</span>${blocks(f)}
        <span class="sctl"><button data-sd="${i}" aria-label="Make the ${f.name} shorter" ${f.len <= 1 ? 'disabled' : ''}>−</button><b title="Length">${f.len}</b>
        <button data-su="${i}" aria-label="Make the ${f.name} longer" ${f.len >= maxLen() || room < f.wide ? 'disabled' : ''}>+</button>
        <button data-sw="${i}" class="wbtn" aria-label="${f.name} is ${f.wide} wide. Switch to ${3 - f.wide} wide" ${f.len < 2 || (f.wide === 1 && room < f.len) ? 'disabled' : ''}>${f.wide} wide</button>
        <button data-sx="${i}" aria-label="Remove the ${f.name}" ${fleet.length <= 1 ? 'disabled' : ''}>✕</button></span></span>`).join('')
      + `<button id="bsAdd" ${fleet.length >= MAX_SHIPS || room < 1 ? 'disabled' : ''}>+ Add ship</button>`;
    const cells = cellsOf(cfg.sizes), N = cfg.size * cfg.size;
    $('#bsSetupInfo').innerHTML = `${cfg.size}×${cfg.size} board · ${plural(cfg.sizes.length, 'ship')} covering ${cells} of ${N} squares (${pct(cells / N)}) · about 2^${totalBits().toFixed(1)} possible layouts.
      <span class="muted">Changing the setup starts a new game. Each ship is 1 or 2 squares wide. Limits: up to ${MAX_SHIPS} ships, each up to ${maxLen()} long, covering at most ${pct(MAX_FILL)} of the board.</span>`;
  }
  function applyConfig() {
    fit();
    cfg.preset = presetOf();
    B.configure({ size: cfg.size, sizes: cfg.sizes });
    renderSetup();
    listeners.forEach((f) => f());
  }
  function initSetup() {
    $('#bsSize').onchange = (e) => { cfg.size = +e.target.value; applyConfig(); };
    $('#bsPreset').onchange = (e) => {
      cfg.preset = e.target.value;
      if (cfg.preset !== 'custom') cfg.sizes = fleetOf(B.PRESETS[cfg.preset].sizes);
      applyConfig();
    };
    $('#bsSetup').addEventListener('click', (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      const d = t.dataset;
      const list = cfg.sizes.map((x) => ({ ...x }));
      if (d.sd !== undefined) list[+d.sd].len--;
      else if (d.su !== undefined) list[+d.su].len++;
      else if (d.sw !== undefined) list[+d.sw].wide = 3 - list[+d.sw].wide;
      else if (d.sx !== undefined) list.splice(+d.sx, 1);
      else if (t.id === 'bsAdd') list.push({ len: Math.max(1, Math.min(2, maxCells() - cellsOf(list))), wide: 1 });
      else return;
      cfg.sizes = fleetOf(list);
      applyConfig();
    });
    renderSetup();
  }

  // Blue ramp by value / max (same look as the hangman heatmap).
  function shade(v, max) {
    const t = max > 0 ? Math.min(1, v / max) : 0;
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const l = dark ? 20 + t * 45 : 96 - t * 52;
    return { bg: `hsl(222 70% ${l}%)`, fg: (dark ? l > 45 : l > 62) ? '#10131a' : '#fff' };
  }
  const boardHeader = () => '<span class="bh"></span>' + [...B.COLS].map((l) => `<span class="bh">${l}</span>`).join('');
  const sizeClass = (el) => { el.style.setProperty('--bn', B.SIZE); el.dataset.n = B.SIZE; };

  // =====================================================================
  // SOLVER
  // =====================================================================
  const BsLab = (function () {
    const SAMPLES = 1500;
    const st = { strategy: 'sample', metric: 'hit', nums: true, sel: null, open: null };
    let state, log, layouts = [], an = null, dens = null, best = null, impossible = false, board = null;

    function newGame() {
      state = B.newState();
      log = [{ cells: state.cells.slice(), sunk: {}, label: 'Start', kind: 'start', cum: 0 }];
      st.sel = null; st.open = null; st.metric = 'hit';
    }
    const shots = () => log.length - 1;

    function compute() {
      const rand = B.rng(1000 + log.length);
      const smp = B.sample(state, SAMPLES, rand);
      impossible = !!smp.impossible;
      layouts = smp.layouts;
      dens = B.density(state);
      an = layouts.length >= 30 ? B.analyze(state, layouts) : null;
      best = null;
      if (B.allSunk(state)) return;
      if (an && (st.strategy === 'sample' || st.strategy === 'info')) best = B.pickFromAnalysis(an, st.strategy, rand);
      else best = B.pickShot(state, st.strategy === 'hunt' ? 'hunt' : 'density', rand);
    }

    function metricOptions() {
      const o = [['hit', 'Hit chance'], ['bits', 'Bits of information'], ['dens', 'Placement count (no sampling)']];
      for (const k of B.afloat(state)) o.push(['ship:' + k, B.FLEET[k].name + ' only']);
      return o;
    }
    function value(c) {
      const m = st.metric;
      if (m === 'dens' || !an) return dens[c];
      const e = an.cells[c]; if (!e) return 0;
      if (m === 'bits') return e.bits;
      if (m.startsWith('ship:')) return an.ship[+m.slice(5)][c];
      return e.pHit;
    }
    function label(v, maxD) {
      const m = !an ? 'dens' : st.metric;
      if (m === 'bits') return v.toFixed(1);
      if (m === 'dens') return maxD ? String(Math.round((v / maxD) * 100)) : '0';
      return v > 0 && v < 0.005 ? '<1' : String(Math.round(v * 100));
    }

    function buildBoard() {
      board = $('#bsBoard'); sizeClass(board);
      let s = boardHeader();
      for (let r = 0; r < B.SIZE; r++) {
        s += `<span class="bh">${r + 1}</span>`;
        for (let c = 0; c < B.SIZE; c++) s += `<button class="bc" data-c="${r * B.SIZE + c}"><span class="bv"></span></button>`;
      }
      board.innerHTML = s;
      board.setAttribute('aria-label', `${B.SIZE} by ${B.SIZE} board`);
    }
    function renderBoard() {
      const owner = B.claimedShips(state);
      let max = 0, maxD = 0;
      for (let c = 0; c < B.N; c++) if (!state.cells[c]) { max = Math.max(max, value(c)); maxD = Math.max(maxD, dens[c]); }
      $$('.bc', board).forEach((el) => {
        const c = +el.dataset.c, v = state.cells[c], nm = B.cellName(c);
        const bv = el.firstChild;
        let cls = 'bc';
        if (v === 1) { cls += ' miss'; bv.textContent = '•'; el.style.background = ''; el.style.color = ''; el.setAttribute('aria-label', nm + ': miss'); }
        else if (v === 2) {
          const k = owner[c];
          cls += k >= 0 ? ' sunk' : ' hit';
          bv.textContent = k >= 0 ? sym(k) : '✕';
          el.style.background = ''; el.style.color = '';
          el.setAttribute('aria-label', nm + (k >= 0 ? ': part of the sunk ' + B.FLEET[k].name : ': hit'));
        } else {
          const val = value(c), sh = shade(val, max);
          el.style.background = sh.bg; el.style.color = sh.fg;
          bv.textContent = st.nums ? label(val, maxD) : '';
          el.setAttribute('aria-label', `${nm}: ${an ? pct(an.cells[c].pHit) + ' hit chance' : 'not shot'}${best === c ? ', recommended' : ''}`);
        }
        if (best === c) cls += ' best';
        if (st.sel === c) cls += ' sel';
        if (log.length > 1 && log[log.length - 1].cell === c) cls += ' last';
        el.className = cls;
      });
    }

    function renderPanel() {
      const p = $('#bsPanel'), c = st.sel;
      if (c === null) { p.hidden = true; return; }
      p.hidden = false;
      const nm = B.cellName(c);
      if (!state.cells[c]) {
        const e = an && an.cells[c];
        p.innerHTML = `<div class="bpl"><b>${nm}</b> <span class="muted">${e ? pct(e.pHit) + ' chance of a hit' : 'not shot yet'}</span></div>
          <p class="hint" style="margin:4px 0 8px">What did the game say about ${nm}?</p>
          <div class="actions"><button class="primary" data-res="miss">Miss</button><button class="primary" data-res="hit">Hit</button>
          ${B.afloat(state).map((k) => `<button data-res="sunk:${B.FLEET[k].id}" title="This shot sank the ${B.FLEET[k].name}">Sunk ${B.FLEET[k].name}</button>`).join('')}
          <button data-res="cancel">Cancel</button></div>`;
      } else {
        const i = log.findIndex((e) => e.cell === c);
        p.innerHTML = `<div class="bpl"><b>${nm}</b> <span class="muted">was reported as ${state.cells[c] === 1 ? 'a miss' : 'a hit'} (shot ${i}).</span></div>
          <div class="actions" style="margin-top:8px"><button data-back="${i - 1}">Go back to before this shot</button><button data-res="cancel">Close</button></div>`;
      }
    }

    function renderFleet() {
      $('#bsFleet').innerHTML = B.FLEET.map((s) => {
        const sunk = s.id in state.sunk;
        return `<div class="ship ${sunk ? 'sunk' : 'afloat'}" title="${s.name}, ${s.size} squares"><b>${s.name}</b>${blocks(s)}<em>${sunk ? 'Sunk' : 'Afloat'}</em></div>`;
      }).join('');
      const hits = state.cells.reduce((a, v) => a + (v === 2), 0), misses = state.cells.reduce((a, v) => a + (v === 1), 0);
      $('#bsCount').textContent = `Shots ${shots()} · hits ${hits} · misses ${misses}`;
      $('#bsHint').textContent = !layouts.length || !an
        ? (impossible ? '' : 'Colours are a rough placement count: too few sampled fleets fit the reports for exact odds.')
        : `Colour = ${$('#bsMetric').selectedOptions[0] ? $('#bsMetric').selectedOptions[0].textContent.toLowerCase() : ''}, estimated from ${fmt(layouts.length)} sampled fleets that fit everything you reported. ★ = suggested shot. Tap a square to enter its result.`;
    }

    function renderBest() {
      const main = $('#bsBestMain'), alt = $('#bsBestAlt');
      const strat = B.STRATEGIES[st.strategy];
      if (B.allSunk(state)) {
        main.hidden = true; alt.hidden = false;
        alt.innerHTML = `<h2>Fleet sunk</h2><p class="why ok-box">All ${B.FLEET.length === 1 ? 'the' : B.FLEET.length} ship${B.FLEET.length === 1 ? '' : 's'} went down in <b>${shots()}</b> shots.</p>`; return;
      }
      if (impossible) {
        main.hidden = true; alt.hidden = false;
        alt.innerHTML = '<h2>These reports do not fit</h2><p class="why">No arrangement of the fleet matches everything you entered (for example a sunk ship with too few hits). Use Undo, or tap an earlier funnel step to go back.</p>'; return;
      }
      main.hidden = false; alt.hidden = true;
      $('#bsBestTitle').textContent = 'Next shot · ' + strat.name;
      const el = $('#bsBestCell'), nm = B.cellName(best);
      if (el.textContent !== nm) { el.textContent = nm; el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip'); }
      const e = an && an.cells[best];
      if (e) {
        countTo($('#bsHit'), e.pHit, pct);
        countTo($('#bsBits'), e.bits, (v) => v.toFixed(2));
        const k = B.FLEET.map((_, i) => i).filter((i) => an.ship[i][best] > 0).sort((a, b) => an.ship[b][best] - an.ship[a][best]);
        $('#bsWhy').innerHTML = `${nm} is covered by a ship in <b>${pct(e.pHit)}</b> of the ${fmt(an.n)} sampled fleets that fit your reports, so it misses with probability <b>${pct(e.pMiss)}</b>.
          ${k.length ? `If it hits, the likeliest ship is the ${B.FLEET[k[0]].name} (${pct(an.ship[k[0]][best] / e.pHit)} of hits).` : ''}
          ${e.pSink > 0.005 ? `It sinks a ship in ${pct(e.pSink)} of fleets.` : ''}
          This strategy picks ${strat.blurb}.`;
      } else {
        $('#bsHit').textContent = '–'; $('#bsBits').textContent = '–';
        $('#bsWhy').innerHTML = `${nm} has the most ship placements through it (an approximate count, because very few sampled fleets fit your reports).`;
      }
      countTo($('#bsAfloat'), B.afloat(state).length, (v) => String(Math.round(v)));
    }

    const outcomeLabel = (j) => (j === 0 ? 'Miss · empty water' : j === 1 ? 'Hit · ship not sunk' : `Hit · sinks the ${B.FLEET[j - 2].name}`);
    const outcomeOf = (L, c) => {
      const k = L.grid[c]; if (k < 0) return 0;
      const missing = L.ships[k].reduce((a, x) => a + (state.cells[x] === 2 ? 0 : 1), 0);
      return missing === 1 ? 2 + k : 1;
    };
    function renderSplit() {
      const el = $('#bsSplit'), c = st.sel !== null && !state.cells[st.sel] ? st.sel : best;
      if (c === null || c === undefined || !an || !an.cells[c]) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; return; }
      const e = an.cells[c], n = an.n, nm = B.cellName(c);
      const per = Math.max(1, Math.ceil(n / 400));
      const groups = e.counts.map((x, j) => ({ j, x })).filter((g) => g.x > 0).sort((a, b) => b.x - a.x);
      el.innerHTML = `
        <h2>Split view · shot at ${nm}</h2>
        <p class="hint" style="margin-top:0">Each dot is ${per === 1 ? 'one sampled fleet' : fmt(per) + ' sampled fleets'}. The shot sorts the ${fmt(n)} fleets into ${groups.length} group${groups.length === 1 ? '' : 's'} by what the game would answer. ${e.bits.toFixed(2)} bits · a preview until you apply a result.</p>
        <div class="stack" role="img" aria-label="${groups.map((g) => outcomeLabel(g.j) + ' ' + pct(g.x / n)).join(', ')}">${groups.map((g) => `<i class="o${g.j === 0 ? 'm' : g.j === 1 ? 'h' : 's'}" style="flex:${g.x}" title="${outcomeLabel(g.j)}"></i>`).join('')}</div>
        ${groups.map((g, i) => groupHtml(g, c, n, per, i)).join('')}
        <p class="legend">Gray squares = miss. Blue dots = hit, ship still afloat. Dark dots = the shot sinks a ship.</p>`;
    }
    function groupHtml(g, c, n, per, i) {
      const open = st.open === g.j, kind = g.j === 0 ? 'miss' : g.j === 1 ? 'hitg' : 'sinkg';
      let body = '';
      if (open) {
        let extra = '';
        if (g.j === 1) {
          const t = new Array(B.FLEET.length).fill(0), tot = { v: 0 };
          for (const L of layouts) if (outcomeOf(L, c) === 1) { t[L.grid[c]]++; tot.v++; }
          extra = `<p class="hint" style="margin:6px 0">Which ship it would be: ${t.map((x, k) => ({ x, k })).filter((o) => o.x).sort((a, b) => b.x - a.x).map((o) => `${B.FLEET[o.k].name} ${pct(o.x / tot.v)}`).join(' · ')}</p>`;
        }
        const res = g.j === 0 ? 'miss' : g.j === 1 ? 'hit' : 'sunk:' + B.FLEET[g.j - 2].id;
        body = `<div class="gbody">${extra}<div class="actions"><button class="primary" data-apply="${res}" data-cell="${c}">Apply: ${outcomeLabel(g.j)}</button></div></div>`;
      }
      return `<div class="group ${kind} ${open ? 'open' : ''}" style="--d:${Math.min(i, 6) * 60}ms">
        <button class="ghead" data-group="${g.j}" aria-expanded="${open}"><span class="gpat">${outcomeLabel(g.j)}</span><span class="gnum">${plural(g.x, 'fleet')} · ${pct(g.x / n)}</span></button>
        <div class="dots" aria-hidden="true">${'<i class="dot"></i>'.repeat(Math.max(1, Math.round(g.x / per)))}</div>${body}</div>`;
    }

    function renderFunnel() {
      const box = $('#bsFunnel'), TOTAL = totalBits();
      const rows = log.map((e, i) => ({ ...e, i, remain: Math.max(0, TOTAL - e.cum) }));
      const c = st.sel !== null && !state.cells[st.sel] ? st.sel : best;
      if (an && c !== null && c !== undefined && an.cells[c] && !B.allSunk(state)) {
        const last = log[log.length - 1];
        rows.push({ ghost: true, kind: 'ghost', label: `If you shoot ${B.cellName(c)}`, remain: Math.max(0, TOTAL - last.cum - an.cells[c].bits), delta: an.cells[c].bits, i: log.length });
      }
      while (box.children.length < rows.length) {
        const r = document.createElement('button'); r.className = 'frow';
        r.innerHTML = '<span class="fl"></span><span class="fbar"><i></i></span><span class="fn"></span>'; box.appendChild(r);
      }
      while (box.children.length > rows.length) box.lastChild.remove();
      rows.forEach((r, k) => {
        const el = box.children[k], current = !r.ghost && r.i === log.length - 1;
        el.className = 'frow ' + r.kind + (current ? ' current' : '');
        el.disabled = !!r.ghost || current;
        el.dataset.step = r.ghost ? '' : r.i;
        el.querySelector('.fl').textContent = r.label;
        el.querySelector('i').style.width = Math.max(2, (r.remain / TOTAL) * 100) + '%';
        const d = r.ghost ? r.delta : r.bitsGained;
        el.querySelector('.fn').textContent = (r.ghost ? '≈ ' : '') + '2^' + r.remain.toFixed(1) + (d ? `  −${d.toFixed(2)}b` : '');
        el.setAttribute('aria-label', `${r.label}: about 2 to the power ${r.remain.toFixed(1)} fleets left${current ? ' (current)' : r.ghost ? ' on average (preview)' : ', tap to go back to this step'}`);
      });
    }

    function renderControls() {
      const sel = $('#bsMetric'), opts = metricOptions();
      if (!opts.some((o) => o[0] === st.metric)) st.metric = 'hit';
      sel.innerHTML = opts.map(([v, t]) => `<option value="${v}" ${v === st.metric ? 'selected' : ''}>${t}</option>`).join('');
      $('#bsUndo').disabled = log.length < 2;
    }

    function render() {
      compute();
      renderControls(); renderBoard(); renderPanel(); renderFleet(); renderBest(); renderSplit(); renderFunnel();
    }

    function shoot(cell, res) {
      const k = res.startsWith('sunk:') ? B.SHIP_INDEX[res.slice(5)] : -1;
      const j = res === 'miss' ? 0 : res === 'hit' ? 1 : 2 + k;
      const e = an && an.cells[cell];
      let bitsGained = 0;
      if (e) { const p = (e.counts[j] || 0) / an.n; bitsGained = -Math.log2(p > 0 ? p : 1 / (2 * an.n)); }
      const cells = state.cells.slice(), sunk = { ...state.sunk };
      cells[cell] = res === 'miss' ? 1 : 2;
      if (k >= 0) sunk[res.slice(5)] = cell;
      state = { cells, sunk };
      const nm = B.cellName(cell);
      log.push({ cells: cells.slice(), sunk: { ...sunk }, cell, kind: res === 'miss' ? 'miss' : res === 'hit' ? 'hit' : 'sunkk',
        label: `${nm} · ${res === 'miss' ? 'miss' : res === 'hit' ? 'hit' : 'sunk ' + B.FLEET[k].name}`, bitsGained, cum: log[log.length - 1].cum + bitsGained });
      st.sel = null; st.open = null;
      render();
    }
    function goTo(i) {
      if (i < 0 || i >= log.length) return;
      log.length = i + 1;
      state = { cells: log[i].cells.slice(), sunk: { ...log[i].sunk } };
      st.sel = null; st.open = null; render();
    }
    function reset() { newGame(); buildBoard(); render(); }

    function init() {
      newGame(); buildBoard();
      $('#bsStrategy').innerHTML = Object.entries(B.STRATEGIES).filter(([k]) => k !== 'random').map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
      $('#bsStrategy').value = st.strategy;
      $('#bsStrategy').onchange = (e) => { st.strategy = e.target.value; st.sel = null; render(); };
      $('#bsMetric').onchange = (e) => { st.metric = e.target.value; render(); };
      $('#bsNums').onchange = (e) => { st.nums = e.target.checked; render(); };
      $('#bsUndo').onclick = () => goTo(log.length - 2);
      $('#bsReset').onclick = () => { newGame(); render(); };
      $('#page-bs').addEventListener('click', (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.dataset.c !== undefined) { const c = +t.dataset.c; st.sel = st.sel === c ? null : c; st.open = null; render(); }
        else if (t.dataset.res) { if (t.dataset.res === 'cancel') { st.sel = null; render(); } else shoot(st.sel, t.dataset.res); }
        else if (t.dataset.back !== undefined) goTo(+t.dataset.back);
        else if (t.dataset.group !== undefined) { const j = +t.dataset.group; st.open = st.open === j ? null : j; renderSplit(); }
        else if (t.dataset.apply) shoot(+t.dataset.cell, t.dataset.apply);
        else if (t.dataset.step) goTo(+t.dataset.step);
      });
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
      listeners.push(reset);
      render();
    }
    return { init, onShow() {} };
  })();

  // =====================================================================
  // BENCH: chart + race
  // =====================================================================
  const STRATS = ['random', 'hunt', 'density', 'sample', 'info'];
  const BSER = {
    random: { color: 'var(--s1)', shape: 'circle' }, hunt: { color: 'var(--s2)', shape: 'square' },
    density: { color: 'var(--s3)', shape: 'diamond' }, sample: { color: 'var(--s4)', shape: 'triangle' }, info: { color: 'var(--s5)', shape: 'cross' },
  };
  const sName = (k) => B.STRATEGIES[k].name;

  const BsBench = (function () {
    const bs = { budget: 50, visible: Object.fromEntries(STRATS.map((k) => [k, true])), hover: null, first: true };
    let MIN = 17, MAX = 100, W = 640, H = 360;
    const M = { l: 46, r: 16, t: 14, b: 44 };
    let data = null;              // { games, counts, mean } for the current setup, or null
    const live = {};              // quick simulations by setup key
    let cum = {};
    const key = () => cfg.size + ':' + keyOf(cfg.sizes);

    function setData(d) {
      data = d; cum = {};
      if (d) for (const k of STRATS) { let c = 0; cum[k] = d.counts[k].map((x) => (c += x) / d.games); }
    }
    const rate = (k, s) => cum[k][Math.min(B.N, Math.max(0, s))];
    const px = (s) => M.l + ((s - MIN) / (MAX - MIN)) * (W - M.l - M.r);
    const py = (v) => M.t + (1 - v) * (H - M.t - M.b);

    function loadForSetup() {
      MIN = cellsOf(cfg.sizes); MAX = B.N;
      const sl = $('#bsBudget'); sl.min = MIN; sl.max = MAX;
      bs.budget = Math.max(MIN, Math.min(MAX, Math.round(MIN + (MAX - MIN) * 0.4))); sl.value = bs.budget;
      setData(isClassic() && SIM ? SIM : live[key()] || null);
      bs.first = true; bs.hover = null;
      $('#bsBoardDesc').textContent = `${cfg.size}×${cfg.size} board with ${cfg.sizes.length} ships (${cfg.sizes.map(shipText).join(', ')})`;
      $('#bsMinShots').textContent = MIN;
      $('#bsGames').textContent = data ? data.games : '';
      $('#bsSimBar').hidden = isClassic() && !!SIM;
      $('#bsSimNote').textContent = data ? `Quick simulation for this setup: ${data.games} games per strategy.` : 'The charts below were precomputed for the classic game (10×10, ships 5-4-3-3-2). For this setup, run a quick simulation.';
      $('#bsChartWrap').hidden = !data;
      $('#bsChartEmpty').hidden = !!data;
      $('#bsLegend').hidden = !data;
      $('#bsTable').innerHTML = '';
    }

    function draw() {
      if (!data) return;
      const svg = $('#bsChart'), cw = $('#bsChartWrap').clientWidth;
      W = Math.max(300, Math.min(760, cw || 640)); H = W < 500 ? 300 : 360; M.l = W < 500 ? 40 : 46;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      let s = '';
      for (const v of [0, 0.25, 0.5, 0.75, 1]) s += `<line x1="${M.l}" x2="${W - M.r}" y1="${py(v)}" y2="${py(v)}" class="grid"/><text x="${M.l - 8}" y="${py(v) + 4}" text-anchor="end" class="axis">${v * 100}%</text>`;
      const ticks = [...new Set([MIN, ...[0.25, 0.5, 0.75].map((f) => Math.round(MIN + (MAX - MIN) * f)), MAX])];
      for (const x of ticks) s += `<text x="${px(x)}" y="${H - M.b + 18}" text-anchor="middle" class="axis">${x}</text>`;
      s += `<text x="${(M.l + W - M.r) / 2}" y="${H - 6}" text-anchor="middle" class="axtitle">Shots allowed</text>`;
      if (W >= 500) s += `<text transform="translate(12 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle" class="axtitle">Games won</text>`;
      s += `<line x1="${px(bs.budget)}" x2="${px(bs.budget)}" y1="${M.t}" y2="${H - M.b}" class="cross budget"/>`;
      if (bs.hover !== null) s += `<line x1="${px(bs.hover)}" x2="${px(bs.hover)}" y1="${M.t}" y2="${H - M.b}" class="cross"/>`;
      const act = STRATS.filter((k) => bs.visible[k]);
      for (const k of act) {
        const d = []; for (let x = MIN; x <= MAX; x++) d.push((x === MIN ? 'M' : 'L') + px(x).toFixed(1) + ' ' + py(rate(k, x)).toFixed(1));
        s += `<path d="${d.join('')}" fill="none" stroke="${BSER[k].color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1" class="${bs.first ? 'drawin' : ''}"/>`;
      }
      for (const k of act) s += marker(BSER[k].shape, px(bs.budget), py(rate(k, bs.budget)), 10, BSER[k].color);
      if (bs.hover !== null) for (const k of act) s += marker(BSER[k].shape, px(bs.hover), py(rate(k, bs.hover)), 8, BSER[k].color);
      svg.innerHTML = s;
      svg.setAttribute('aria-label', `Games won within a shot budget. At ${bs.budget} shots: ` + STRATS.map((k) => `${sName(k)} ${pct(rate(k, bs.budget))}`).join(', '));
      bs.first = false;
    }
    function legend() {
      if (!data) return;
      $('#bsLegend').innerHTML = STRATS.map((k) => `<button class="lg" data-lg="${k}" aria-pressed="${bs.visible[k]}">
        <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true"><path d="M1 7H25" stroke="${BSER[k].color}" stroke-width="2.5" stroke-linecap="round"/>${marker(BSER[k].shape, 13, 7, 8, BSER[k].color)}</svg>
        ${sName(k)} <b>${pct(rate(k, bs.budget))}</b></button>`).join('');
      $('#bsBudgetOut').textContent = bs.budget;
    }
    function table() {
      if (!data) return;
      const b = [0.2, 0.4, 0.6, 0.8, 1].map((f) => Math.round(MIN + (MAX - MIN) * f));
      $('#bsTable').innerHTML = `<table><thead><tr><th>Shots allowed</th>${STRATS.map((k) => `<th>${sName(k)}</th>`).join('')}</tr></thead><tbody>
        ${b.map((x) => `<tr><th>${x}</th>${STRATS.map((k) => `<td>${pct(rate(k, x))}</td>`).join('')}</tr>`).join('')}
        <tr><th>Average shots</th>${STRATS.map((k) => `<td>${data.mean[k].toFixed(1)}</td>`).join('')}</tr></tbody></table>`;
    }
    function tip(s) {
      const tp = $('#bsTip'), wrap = $('#bsChartWrap');
      const act = STRATS.filter((k) => bs.visible[k]).sort((a, b) => rate(b, s) - rate(a, s));
      tp.innerHTML = `<b>${s} shots allowed</b>` + act.map((k) => `<div><svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">${marker(BSER[k].shape, 7, 6, 7, BSER[k].color, 'transparent')}</svg>${sName(k)} <b>${pct(rate(k, s))}</b></div>`).join('');
      tp.hidden = false;
      const r = wrap.getBoundingClientRect();
      tp.style.left = Math.min(Math.max(8, px(s) + 12), r.width - tp.offsetWidth - 8) + 'px'; tp.style.top = '8px';
    }
    function at(clientX) {
      const r = $('#bsChart').getBoundingClientRect(), x = ((clientX - r.left) / r.width) * W;
      return Math.max(MIN, Math.min(MAX, Math.round(MIN + ((x - M.l) / (W - M.l - M.r)) * (MAX - MIN))));
    }
    const refresh = () => { legend(); draw(); table(); };

    // ---- quick simulation for custom setups (runs in small slices so the page stays responsive) ----
    let simRun = 0;
    function runSim() {
      const games = +$('#bsSimGames').value, id = ++simRun, k0 = key();
      const counts = Object.fromEntries(STRATS.map((k) => [k, Array(B.N + 1).fill(0)]));
      const sums = Object.fromEntries(STRATS.map((k) => [k, 0]));
      const total = games * STRATS.length;
      let done = 0, si = 0, g = 0;
      $('#bsSimBtn').disabled = true;
      const prog = $('#bsSimProg'); prog.hidden = false; prog.max = total; prog.value = 0;
      const step = () => {
        if (id !== simRun || key() !== k0) { $('#bsSimBtn').disabled = false; prog.hidden = true; return; } // setup changed: abandon
        const t0 = performance.now();
        while (si < STRATS.length && performance.now() - t0 < 30) {
          const strat = STRATS[si], rand = B.rng(77 * 1000 + g);
          const layout = B.randomLayout(B.rng(20261214 + g));
          const n = B.playGame(layout, strat, B.rng(99 + g), { n: 80 }).count;
          counts[strat][n]++; sums[strat] += n; done++;
          if (++g >= games) { g = 0; si++; }
        }
        prog.value = done;
        if (si < STRATS.length) { setTimeout(step, 0); return; }
        live[k0] = { games, counts, mean: Object.fromEntries(STRATS.map((k) => [k, sums[k] / games])) };
        $('#bsSimBtn').disabled = false; prog.hidden = true;
        loadForSetup(); refresh();
      };
      setTimeout(step, 0);
    }

    // ---- race ----
    const R = { seed: 7, layout: null, traces: {}, t: 0, T: 0, timer: null, cells: {}, ready: false, token: 0 };
    function buildLanes() {
      $('#bsLanes').innerHTML = STRATS.map((k) => `<div class="lane" data-lane="${k}">
        <div class="lhead"><svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">${marker(BSER[k].shape, 9, 7, 9, BSER[k].color)}</svg><b>${sName(k)}</b><span class="lstat"></span></div>
        <div class="mini" style="--bn:${B.SIZE}">${Array.from({ length: B.N }, () => '<i class="mc"></i>').join('')}</div>
        <div class="lmeta"></div></div>`).join('');
      for (const k of STRATS) R.cells[k] = $$(`#bsLanes .lane[data-lane="${k}"] .mc`);
    }
    function newFleet(seed) {
      stop(); R.seed = seed; R.ready = false; R.t = 0;
      const token = ++R.token;
      R.layout = B.randomLayout(B.rng(seed));
      R.traces = {}; $('#bsRMsg').textContent = 'Working out each strategy’s shots…';
      let i = 0;
      const next = () => {
        if (token !== R.token) return;
        if (i >= STRATS.length) { R.ready = true; R.T = Math.max(...STRATS.map((k) => R.traces[k].count)); $('#bsRMsg').textContent = ''; paint(); return; }
        const k = STRATS[i++];
        R.traces[k] = B.playGame(R.layout, k, B.rng(seed * 31 + i), { n: 120 });
        setTimeout(next, 0);
      };
      paint(); setTimeout(next, 20);
    }
    function paint() {
      const show = $('#bsShowFleet').checked;
      for (const k of STRATS) {
        const els = R.cells[k], tr = R.traces[k];
        const n = tr ? Math.min(R.t, tr.count) : 0;
        for (let c = 0; c < B.N; c++) { els[c].className = 'mc' + (show && R.layout.grid[c] >= 0 ? ' fleet' : ''); els[c].textContent = ''; }
        let sunk = 0;
        for (let i = 0; i < n; i++) {
          const s = tr.shots[i], el = els[s.cell];
          el.className = 'mc ' + (s.result === 'miss' ? 'miss' : 'hit');
          el.textContent = s.result === 'miss' ? '•' : '✕';
          if (s.result === 'sunk') { sunk++; for (const c of R.layout.ships[B.SHIP_INDEX[s.ship]]) els[c].className = 'mc hit sunk'; }
        }
        if (n) els[tr.shots[n - 1].cell].classList.add('last');
        const lane = $(`#bsLanes .lane[data-lane="${k}"]`), done = tr && n >= tr.count;
        lane.classList.toggle('won', !!done);
        $('.lstat', lane).textContent = !tr ? 'thinking…' : done ? `Won in ${tr.count} shots` : `${n} shots`;
        $('.lmeta', lane).textContent = tr ? `Ships sunk ${sunk} of ${B.FLEET.length}` : '';
      }
      const fin = R.ready && R.t >= R.T;
      $('#bsRSummary').textContent = !R.ready ? '' : fin
        ? 'Result: ' + STRATS.slice().sort((a, b) => R.traces[a].count - R.traces[b].count).map((k) => `${sName(k)} ${R.traces[k].count} shots`).join(' · ')
        : `Shot ${Math.min(R.t, R.T)} of ${R.T}`;
      $('#bsPlay').textContent = R.timer ? '⏸ Pause' : (fin && R.T ? '↻ Replay' : '▶ Play');
      $('#bsBack').disabled = R.t === 0; $('#bsStep').disabled = fin || !R.ready;
    }
    function stop() { if (R.timer) { clearInterval(R.timer); R.timer = null; } }
    function tick() { if (R.t < R.T) R.t++; paint(); if (R.t >= R.T) { stop(); paint(); } }
    function play() {
      if (!R.ready) return;
      if (R.timer) { stop(); paint(); return; }
      if (R.t >= R.T) { R.t = 0; paint(); }
      R.timer = setInterval(tick, +$('#bsSpeed').value); tick();
    }

    let started = false;
    function setup() { loadForSetup(); refresh(); buildLanes(); newFleet(R.seed); }
    function onShow() { if (started) return; started = true; setup(); }
    function reset() { simRun++; if (started) setup(); else loadForSetup(); }
    function init() {
      if (!SIM) return;
      $('#bsBudget').oninput = (e) => { bs.budget = +e.target.value; legend(); draw(); };
      $('#bsLegend').onclick = (e) => { const b = e.target.closest('[data-lg]'); if (!b) return; bs.visible[b.dataset.lg] = !bs.visible[b.dataset.lg]; legend(); draw(); };
      const wrap = $('#bsChartWrap');
      const hov = (e) => { if (!data) return; bs.hover = at(e.clientX); draw(); tip(bs.hover); };
      wrap.addEventListener('pointermove', hov);
      wrap.addEventListener('pointerdown', hov);
      wrap.addEventListener('click', (e) => { if (!data) return; $('#bsBudget').value = bs.budget = at(e.clientX); legend(); draw(); });
      wrap.addEventListener('pointerleave', () => { bs.hover = null; $('#bsTip').hidden = true; draw(); });
      $('#bsChart').setAttribute('tabindex', '0');
      $('#bsChart').addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault(); bs.budget = Math.max(MIN, Math.min(MAX, bs.budget + (e.key === 'ArrowRight' ? 1 : -1)));
          $('#bsBudget').value = bs.budget; legend(); draw();
        }
      });
      window.addEventListener('resize', () => { if (!$('#page-bsbench').hidden) draw(); });
      $('#bsSimBtn').onclick = runSim;
      $('#bsNew').onclick = () => newFleet(Math.floor(Math.random() * 1e6) + 1);
      $('#bsShowFleet').onchange = paint;
      $('#bsPlay').onclick = play;
      $('#bsStep').onclick = () => { stop(); tick(); };
      $('#bsBack').onclick = () => { stop(); R.t = Math.max(0, R.t - 1); paint(); };
      $('#bsRestart').onclick = () => { stop(); R.t = 0; paint(); };
      $('#bsSpeed').onchange = () => { if (R.timer) { stop(); play(); } };
      listeners.push(reset);
      loadForSetup();
    }
    return { init, onShow };
  })();

  // =====================================================================
  // HOW IT WORKS: exact placement counts
  // =====================================================================
  const BsHow = (function () {
    function counts(k) {
      const a = new Float64Array(B.N);
      for (const j of k === 'all' ? B.FLEET.map((_, i) => i) : [+k]) for (const p of B.PLACE[j]) for (const c of p) a[c]++;
      return a;
    }
    function render() {
      const k = $('#bshShip').value, a = counts(k), max = Math.max(...a);
      $$('.bc', $('#bshBoard')).forEach((el) => { const c = +el.dataset.c, sh = shade(a[c], max); el.style.background = sh.bg; el.style.color = sh.fg; el.firstChild.textContent = String(a[c]); });
      const name = k === 'all' ? 'the whole fleet' : 'the ' + B.FLEET[+k].name;
      const total = k === 'all' ? B.PLACE.reduce((s, l) => s + l.length, 0) : B.PLACE[+k].length;
      $('#bshNote').innerHTML = `For ${name}, the busiest squares lie on up to <b>${fmt(max)}</b> placements, but a corner square only on <b>${fmt(a[0])}</b>. (${fmt(total)} placements in all.) The more placements a square is on, the more likely an unseen ship covers it.`;
    }
    function build() {
      const box = $('#bshBoard'); sizeClass(box);
      let s = boardHeader();
      for (let r = 0; r < B.SIZE; r++) { s += `<span class="bh">${r + 1}</span>`; for (let c = 0; c < B.SIZE; c++) s += `<span class="bc" data-c="${r * B.SIZE + c}"><span class="bv"></span></span>`; }
      box.innerHTML = s;
      $('#bshShip').innerHTML = '<option value="all">Whole fleet</option>' + B.FLEET.map((f, i) => `<option value="${i}">${f.name} (${shipText(f)})</option>`).join('');
      $('#bshTotal').textContent = '2^' + totalBits().toFixed(1);
      if (SIM) { $('#bshMeanInfo').textContent = Math.round(SIM.mean.info); $('#bshMeanBest').textContent = Math.round(SIM.mean.sample); }
    }
    function init() { build(); $('#bshShip').onchange = render; listeners.push(() => { build(); render(); }); }
    return { init, onShow: render };
  })();

  window.BsSetup = { init: initSetup };
  window.BsLab = BsLab; window.BsBench = BsBench; window.BsHow = BsHow;
})();
