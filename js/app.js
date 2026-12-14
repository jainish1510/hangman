(function () {
  const S = window.Solver;
  const $ = (s) => document.querySelector(s);
  const fmt = (n) => n.toLocaleString('en-US');
  const pct = (x) => (x >= 0.995 && x < 1 ? '99.5' : x < 0.001 && x > 0 ? '<0.1' : (x * 100).toFixed(x < 0.1 ? 1 : 0)) + '%';
  const U = (c) => c.toUpperCase();

  // ---- word list ----
  const common = window.WORDS_COMMON.split(' ');
  let extra = null;
  let byLen = {};
  function buildIndex() {
    byLen = {};
    const add = (list) => { for (const w of list) (byLen[w.length] ||= []).push(w); };
    add(common);
    if (st.full && extra) add(extra);
  }

  // ---- state ----
  const st = {
    length: 6, maxMiss: 6, pattern: Array(6).fill(null), wrong: [],
    strategy: 'safe', metric: 'hit', full: false,
    sel: null,        // selected blank index
    inspect: null,    // letter whose split is previewed
    open: null,       // open split group mask
    moreGroups: false, // show the small groups too
  };
  const hist = [];
  let cands = [], an = {}, ranked = [], best = null;

  const snap = () => hist.push(JSON.stringify({ pattern: st.pattern, wrong: st.wrong }));
  function commit(next) { snap(); st.pattern = next.pattern; st.wrong = next.wrong; st.sel = null; st.inspect = null; st.open = null; st.moreGroups = false; render(); }

  // ---- compute ----
  function compute() {
    cands = S.filterWords(byLen[st.length] || [], st);
    an = S.analyze(cands, st);
    ranked = cands.length > 1 ? S.rank(an, st.strategy) : [];
    best = ranked[0] || null;
    if (!st.inspect || !an[st.inspect]) st.inspect = best ? best.letter : null;
  }

  // ---- render ----
  function render() {
    compute();
    $('#lenOut').textContent = st.length;
    $('#missOut').textContent = st.maxMiss;
    $('#listInfo').textContent = '(' + fmt((byLen[st.length] || []).length) + ' words this long)';
    renderTiles(); renderKeys(); renderBest(); renderSplit();
    $('#undo').disabled = !hist.length;
    document.querySelectorAll('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.metric === st.metric));
  }

  function renderTiles() {
    const t = $('#tiles');
    t.innerHTML = st.pattern.map((c, i) =>
      `<button class="tile ${c ? 'filled' : 'blank'} ${st.sel === i ? 'sel' : ''}" data-i="${i}" aria-label="${c ? 'Letter ' + U(c) + ' in position ' + (i + 1) + ', tap to clear' : 'Blank ' + (i + 1) + ', tap to select'}">${c || ''}</button>`).join('');
    $('#tileHint').textContent = st.sel !== null
      ? `Blank ${st.sel + 1} selected: tap a letter below to place it.`
      : 'Tap a blank, then a letter, to enter what your game shows. Tap a filled tile to clear it. If a letter shows more than once, fill every spot.';
    $('#wrongChips').innerHTML = st.wrong.map((l) => `<button class="chip" data-wrong="${l}" aria-label="Wrong letter ${U(l)}, tap to remove">${l}</button>`).join('') || '<span class="muted">none yet</span>';
    const left = st.maxMiss - st.wrong.length;
    $('#missCount').textContent = left >= 0 ? `${left} of ${st.maxMiss} misses left` : `${-left} over the limit`;
  }

  // Blue ramp by value / max; returns background + text colour.
  function shade(v, max) {
    const t = max > 0 ? Math.min(1, v / max) : 0;
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const l = dark ? 20 + t * 45 : 96 - t * 52;
    const bg = `hsl(222 70% ${l}%)`;
    const fg = (dark ? l > 45 : l > 62) ? '#10131a' : '#fff';
    return `background:${bg};color:${fg}`;
  }

  function renderKeys() {
    const key = st.metric === 'hit' ? 'hit' : 'bits';
    const max = Math.max(0, ...Object.values(an).map((e) => e[key]));
    const shown = new Set(st.pattern.filter(Boolean));
    $('#keys').innerHTML = S.ALPHABET.map((l) => {
      const e = an[l];
      if (!e) {
        const wrong = st.wrong.includes(l);
        return `<button class="key used ${wrong ? 'wrong' : ''}" disabled aria-label="${U(l)} already ${wrong ? 'marked wrong' : 'revealed'}"><b>${l}</b><small>${wrong ? 'miss' : shown.has(l) ? 'shown' : ''}</small></button>`;
      }
      const val = key === 'hit' ? pct(e.hit) : e.bits.toFixed(2);
      const label = `${U(l)}: ${key === 'hit' ? pct(e.hit) + ' hit chance' : e.bits.toFixed(2) + ' bits'}`;
      return `<button class="key ${st.inspect === l ? 'insp' : ''} ${best && best.letter === l ? 'best' : ''}" data-key="${l}" style="${shade(e[key], max)}" aria-label="${label}${best && best.letter === l ? ', recommended' : ''}"><b>${l}</b><small>${val}</small></button>`;
    }).join('');
    $('#keyHint').textContent = st.sel !== null
      ? 'Placing a letter in the selected blank.'
      : 'Shade = ' + (key === 'hit' ? 'chance the letter is in the word' : 'information the guess gives (bits)') + '. ★ = recommended. Tap a key to preview its split.';
  }

  function renderBest() {
    const el = $('#best');
    const strat = S.STRATEGIES[st.strategy];
    if (!cands.length) {
      el.innerHTML = '<h2>No words match</h2><p class="why">Nothing in the word list fits these clues. Check for a mistyped letter (tap a tile or a wrong-letter chip to fix it)' + (st.full ? '.' : ', or switch on the full word list.') + '</p>';
      return;
    }
    if (cands.length === 1) {
      el.innerHTML = `<h2>Only one word left</h2><p class="why ok-box">It must be <b>${U(cands[0])}</b>.</p>`;
      return;
    }
    const e = best;
    const g = S.split(cands, e.letter);
    const top = g.filter((x) => x.mask).slice(0, 1)[0];
    const miss = g.find((x) => x.mask === 0);
    const overLimit = st.wrong.length >= st.maxMiss;
    el.innerHTML = `
      <h2>Next guess · ${strat.name}</h2>
      <div class="big">
        <div class="letter" aria-label="Guess ${U(e.letter)}">${e.letter}</div>
        <div class="stats">
          <div class="stat"><b>${pct(e.hit)}</b><span>chance it hits</span></div>
          <div class="stat"><b>${e.bits.toFixed(2)}</b><span>bits of information</span></div>
          <div class="stat"><b>${fmt(Math.round(e.expected))}</b><span>words left, on average</span></div>
        </div>
      </div>
      <p class="why">${U(e.letter)} appears in <b>${fmt(e.count)}</b> of the <b>${fmt(cands.length)}</b> words left, so a miss costs you with probability <b>${pct(1 - e.hit)}</b>${miss ? ` (${fmt(miss.count)} words)` : ''}.
      ${top ? `If it hits, the likeliest spot is <span class="gpat">${patternOf(e.letter, top.mask)}</span> (${pct(top.p)}).` : ''}
      This strategy picks ${strat.blurb}.</p>
      ${overLimit ? '<p class="why" style="color:var(--miss)">You are already at your miss limit.</p>' : ''}`;
  }

  function patternOf(letter, mask) {
    return st.pattern.map((c, i) => c || (mask & (1 << i) ? letter : '_')).join(' ');
  }

  const SHOW = 8;
  const words = (n) => fmt(n) + (n === 1 ? ' word' : ' words');
  function renderSplit() {
    const el = $('#splitCard');
    const l = st.inspect;
    if (!l || !cands.length) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; return; }
    const groups = S.split(cands, l);
    const n = cands.length;
    const per = Math.max(1, Math.ceil(n / 500));
    const e = an[l];
    el.innerHTML = `
      <div class="row-between">
        <h2>Split view · letter ${U(l)}</h2>
        <button id="markWrong">Mark ${U(l)} as a miss</button>
      </div>
      <p class="hint" style="margin-top:0">Each dot is ${per === 1 ? 'one word' : fmt(per) + ' words'}. Groups show where ${U(l)} would appear. ${e.groups} groups · ${e.bits.toFixed(2)} bits · previewing only until you apply a group.</p>
      ${groups.slice(0, SHOW).map((g) => groupHtml(g, l, per)).join('')}
      ${groups.length > SHOW ? (st.moreGroups
        ? groups.slice(SHOW).map((g) => groupHtml(g, l, per)).join('') + '<p><button id="lessGroups">Hide the smaller groups</button></p>'
        : `<p><button id="moreGroups">Show ${groups.length - SHOW} smaller groups (${fmt(groups.slice(SHOW).reduce((a, g) => a + g.count, 0))} words)</button></p>`) : ''}
      <p class="legend">Round blue dots = ${U(l)} hits. Square orange dots = ${U(l)} is nowhere (a miss).</p>`;
  }

  function groupHtml(g, l, per) {
    const isMiss = g.mask === 0;
    const open = st.open === g.mask;
    const dots = Math.max(1, Math.round(g.count / per));
    const pat = isMiss ? `no ${U(l)} · miss` : patternOf(l, g.mask);
    return `<div class="group ${isMiss ? 'miss' : ''} ${open ? 'open' : ''}">
      <button class="ghead" data-group="${g.mask}" aria-expanded="${open}">
        <span class="gpat">${pat}</span>
        <span class="gnum">${words(g.count)} · ${pct(g.p)}</span>
      </button>
      <div class="dots" aria-hidden="true">${'<i class="dot"></i>'.repeat(dots)}</div>
      ${open ? `<div class="gbody">
        <div class="words">${g.words.slice(0, 80).map((w) => `<span>${w}</span>`).join('')}${g.count > 80 ? `<span class="muted">+${fmt(g.count - 80)} more</span>` : ''}</div>
        <div class="actions"><button class="primary" data-apply="${g.mask}">${isMiss ? `Apply: ${U(l)} is a miss` : `Apply as my clue`}</button></div>
      </div>` : ''}
    </div>`;
  }

  // ---- events ----
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('button'); if (!t) return;
    if (t.dataset.i !== undefined) {
      const i = +t.dataset.i;
      if (st.pattern[i]) { const p = st.pattern.slice(); p[i] = null; commit({ pattern: p, wrong: st.wrong }); }
      else { st.sel = st.sel === i ? null : i; render(); }
    } else if (t.dataset.key) {
      const l = t.dataset.key;
      if (st.sel !== null) { const p = st.pattern.slice(); p[st.sel] = l; commit({ pattern: p, wrong: st.wrong }); }
      else { st.inspect = l; st.open = null; st.moreGroups = false; render(); }
    } else if (t.dataset.wrong) {
      commit({ pattern: st.pattern, wrong: st.wrong.filter((x) => x !== t.dataset.wrong) });
    } else if (t.dataset.group !== undefined) {
      const m = +t.dataset.group; st.open = st.open === m ? null : m; render();
    } else if (t.dataset.apply !== undefined) {
      commit(S.applyGroup(st, st.inspect, +t.dataset.apply));
    } else if (t.id === 'moreGroups' || t.id === 'lessGroups') {
      st.moreGroups = t.id === 'moreGroups'; render();
    } else if (t.id === 'markWrong') {
      commit(S.applyGroup(st, st.inspect, 0));
    } else if (t.dataset.metric) {
      st.metric = t.dataset.metric; render();
    }
  });

  function newGame(len) {
    st.length = len; st.pattern = Array(len).fill(null); st.wrong = []; st.sel = null; st.inspect = null; st.open = null; st.moreGroups = false; hist.length = 0;
  }
  $('#lenDown').onclick = () => { if (st.length > 2) { newGame(st.length - 1); render(); } };
  $('#lenUp').onclick = () => { if (st.length < 15) { newGame(st.length + 1); render(); } };
  $('#missDown').onclick = () => { if (st.maxMiss > 1) { st.maxMiss--; render(); } };
  $('#missUp').onclick = () => { if (st.maxMiss < 12) { st.maxMiss++; render(); } };
  $('#reset').onclick = () => { newGame(st.length); render(); };
  $('#undo').onclick = () => {
    const s = hist.pop(); if (!s) return;
    const o = JSON.parse(s); st.pattern = o.pattern; st.wrong = o.wrong; st.sel = null; st.inspect = null; st.open = null; st.moreGroups = false; render();
  };
  const sel = $('#strategy');
  sel.innerHTML = Object.entries(S.STRATEGIES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  sel.value = st.strategy;
  sel.onchange = () => { st.strategy = sel.value; st.inspect = null; render(); };
  $('#fullList').onchange = (ev) => {
    const on = ev.target.checked;
    const apply = () => { st.full = on; buildIndex(); st.inspect = null; st.open = null; render(); };
    if (on && !extra) {
      const s = document.createElement('script');
      s.src = 'data/words-full.js';
      s.onload = () => { extra = window.WORDS_EXTRA.split(' '); apply(); };
      s.onerror = () => { ev.target.checked = false; alert('Could not load the full word list.'); };
      document.head.appendChild(s);
    } else apply();
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());

  window.__blank = { st, hist };
  buildIndex();
  render();
})();
