// Solver lab: tiles, heatmap, split view, funnel and position map.
window.Lab = (function () {
  const S = window.Solver;
  const { $, $$, fmt, pct, U, plural, tween, countTo } = window.UI;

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
  const pool = (len) => byLen[len] || [];

  // ---- state ----
  const st = {
    length: 6, maxMiss: 6, pattern: Array(6).fill(null), wrong: [],
    strategy: 'safe', metric: 'hit', full: false,
    sel: null,         // selected blank (placing a letter)
    inspect: null,     // letter whose split is previewed
    open: null,        // open split group mask
    moreGroups: false, // show small groups too
    notice: '',        // one-line message under the controls
    posSel: null,      // position inspected in the position map
  };
  // The funnel: one entry per step. log[0] is the start.
  let log = [];
  let cands = [], an = {}, ranked = [], best = null;
  let splitKey = '';

  const remainingFor = (pattern, wrong) => S.filterWords(pool(st.length), { length: st.length, pattern, wrong }).length;

  function newGame(len) {
    st.length = len; st.pattern = Array(len).fill(null); st.wrong = [];
    st.sel = null; st.inspect = null; st.open = null; st.moreGroups = false; st.posSel = null;
    log = [{ pattern: st.pattern, wrong: st.wrong, label: 'Start', kind: 'start', remaining: pool(len).length }];
    buildKeys(); buildPos();
  }

  function commit(next, label, kind) {
    st.pattern = next.pattern; st.wrong = next.wrong;
    st.sel = null; st.inspect = null; st.open = null; st.moreGroups = false;
    log.push({ pattern: st.pattern, wrong: st.wrong, label, kind, remaining: remainingFor(st.pattern, st.wrong) });
    render();
  }
  function goTo(k) {
    if (k < 0 || k >= log.length) return;
    log.length = k + 1;
    const e = log[k];
    st.pattern = e.pattern; st.wrong = e.wrong;
    st.sel = null; st.inspect = null; st.open = null; st.moreGroups = false;
    render();
  }
  const positionsText = (mask) => { const p = []; for (let i = 0; i < st.length; i++) if (mask & (1 << i)) p.push(i + 1); return p.join(', '); };

  // ---- compute ----
  function compute() {
    cands = S.filterWords(pool(st.length), st);
    an = S.analyze(cands, st);
    ranked = cands.length > 1 ? S.rank(an, st.strategy) : [];
    best = ranked[0] || null;
    if (!st.inspect || !an[st.inspect]) st.inspect = best ? best.letter : null;
  }

  // ---- render ----
  function render() {
    compute();
    if (!cands.length && !st.full) {
      // Nothing in the common list fits: try the full list instead of just giving up.
      if (extra) { if (extraFits().length) return setFull(true, 'No common word fits these clues, so the full word list is on now.'); }
      else loadExtra((ok) => ok && render());
    }
    const nt = $('#notice'); nt.hidden = !st.notice; nt.textContent = st.notice;
    $('#lenOut').textContent = st.length;
    $('#missOut').textContent = st.maxMiss;
    $('#listInfo').textContent = '(' + fmt(pool(st.length).length) + ' words this long)';
    renderTiles(); renderKeys(); renderBest(); renderPos(); renderSplit(); renderFunnel();
    $('#undo').disabled = log.length < 2;
    $$('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.metric === st.metric));
  }

  function renderTiles() {
    $('#tiles').innerHTML = st.pattern.map((c, i) =>
      `<button class="tile ${c ? 'filled' : 'blank'} ${st.sel === i ? 'sel' : ''} ${st.posSel === i ? 'posel' : ''}" data-i="${i}" aria-label="${c ? 'Letter ' + U(c) + ' in position ' + (i + 1) + ', tap to clear' : 'Blank ' + (i + 1) + ', tap to select'}">${c || ''}</button>`).join('');
    $('#tileHint').textContent = st.sel !== null
      ? `Blank ${st.sel + 1} selected: tap a letter below to place it.`
      : 'Tap a blank, then a letter, to enter what your game shows. Tap a filled tile to clear it. If a letter shows more than once, fill every spot.';
    $('#wrongChips').innerHTML = st.wrong.map((l) => `<button class="chip" data-wrong="${l}" aria-label="Wrong letter ${U(l)}, tap to remove">${l}</button>`).join('') || '<span class="muted">none yet</span>';
    const left = st.maxMiss - st.wrong.length;
    $('#missCount').textContent = left >= 0 ? `${left} of ${st.maxMiss} misses left` : `${-left} over the limit`;
    $('#missBar').innerHTML = Array.from({ length: Math.max(st.maxMiss, st.wrong.length) }, (_, i) =>
      `<i class="${i < st.wrong.length ? (i >= st.maxMiss ? 'over' : 'used') : ''}"></i>`).join('');
  }

  // Blue ramp by value / max; returns background + text colour.
  function shade(v, max) {
    const t = max > 0 ? Math.min(1, v / max) : 0;
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const l = dark ? 20 + t * 45 : 96 - t * 52;
    return { bg: `hsl(222 70% ${l}%)`, fg: (dark ? l > 45 : l > 62) ? '#10131a' : '#fff' };
  }

  // 26 persistent keys, updated in place so shading animates.
  function buildKeys() {
    $('#keys').innerHTML = S.ALPHABET.map((l) => `<button class="key" data-key="${l}"><b>${l}</b><small></small></button>`).join('');
  }
  function renderKeys() {
    const key = st.metric === 'hit' ? 'hit' : 'bits';
    const max = Math.max(0, ...Object.values(an).map((e) => e[key]));
    const shown = new Set(st.pattern.filter(Boolean));
    $$('#keys .key').forEach((el) => {
      const l = el.dataset.key, e = an[l];
      const small = el.querySelector('small');
      if (!e) {
        const wrong = st.wrong.includes(l);
        el.className = 'key used' + (wrong ? ' wrong' : '');
        el.disabled = true; el.style.background = ''; el.style.color = '';
        small.textContent = wrong ? 'miss' : shown.has(l) ? 'shown' : '';
        el.setAttribute('aria-label', `${U(l)} already ${wrong ? 'marked wrong' : 'revealed'}`);
        return;
      }
      const sh = shade(e[key], max);
      const isBest = best && best.letter === l;
      el.className = 'key' + (st.inspect === l ? ' insp' : '') + (isBest ? ' best' : '');
      el.disabled = false;
      el.style.background = sh.bg; el.style.color = sh.fg;
      small.textContent = key === 'hit' ? pct(e.hit) : e.bits.toFixed(2);
      el.setAttribute('aria-label', `${U(l)}: ${key === 'hit' ? pct(e.hit) + ' hit chance' : e.bits.toFixed(2) + ' bits'}${isBest ? ', recommended' : ''}`);
    });
    $('#keyHint').textContent = st.sel !== null
      ? 'Placing a letter in the selected blank.'
      : 'Shade = ' + (key === 'hit' ? 'chance the letter is in the word' : 'information the guess gives (bits)') + '. ★ = recommended. Tap a key to preview its split.';
  }

  function patternOf(letter, mask) {
    return st.pattern.map((c, i) => c || (mask & (1 << i) ? letter : '_')).join(' ');
  }

  function moreHint() {
    const n = extraFits().length;
    return n ? `<br><span class="muted">${plural(n, 'more word')} fit in the full list (rarer words). <button id="useFull" class="linkbtn">Include them</button></span>` : '';
  }

  function renderBest() {
    const main = $('#bestMain'), alt = $('#bestAlt');
    const strat = S.STRATEGIES[st.strategy];
    if (cands.length < 2) {
      main.hidden = true; alt.hidden = false;
      alt.innerHTML = !cands.length
        ? '<h2>No words match</h2><p class="why">Nothing in the word list fits these clues. Check for a mistyped letter (tap a tile or a wrong-letter chip to fix it)' + (st.full ? '.' : ', or switch on the full word list.') + '</p>'
        : `<h2>Only one word left</h2><p class="why ok-box">It must be <b>${U(cands[0])}</b>.</p><p class="why">${moreHint()}</p>`;
      return;
    }
    main.hidden = false; alt.hidden = true;
    const e = best;
    const g = S.split(cands, e.letter);
    const top = g.find((x) => x.mask);
    const miss = g.find((x) => x.mask === 0);
    $('#bestTitle').textContent = 'Next guess · ' + strat.name;
    const L = $('#bestLetter');
    if (L.textContent !== e.letter) { L.textContent = e.letter; L.classList.remove('flip'); void L.offsetWidth; L.classList.add('flip'); }
    countTo($('#sHit'), e.hit, pct);
    countTo($('#sBits'), e.bits, (v) => v.toFixed(2));
    countTo($('#sLeft'), e.expected, fmt);
    $('#why').innerHTML = `${U(e.letter)} appears in <b>${fmt(e.count)}</b> of the <b>${fmt(cands.length)}</b> words left, so a miss happens with probability <b>${pct(1 - e.hit)}</b>${miss ? ` (${plural(miss.count, 'word')})` : ''}.
      ${top ? `If it hits, the likeliest spot is <span class="gpat">${patternOf(e.letter, top.mask)}</span> (${pct(top.p)}).` : ''}
      This strategy picks ${strat.blurb}.${moreHint()}${st.wrong.length >= st.maxMiss ? '<br><span style="color:var(--miss)">You are already at your miss limit.</span>' : ''}`;
  }

  // ---- funnel ----
  function renderFunnel() {
    const box = $('#funnel');
    const n0 = Math.max(2, log[0].remaining);
    const width = (n) => (n <= 1 ? 1.5 : Math.max(2, (Math.log10(n) / Math.log10(n0)) * 100));
    const rows = log.map((e, i) => ({ ...e, i }));
    if (cands.length > 1 && st.inspect && an[st.inspect]) {
      rows.push({ ghost: true, label: `If you guess ${U(st.inspect)}`, remaining: an[st.inspect].expected, kind: 'ghost', i: log.length });
    }
    while (box.children.length < rows.length) {
      const r = document.createElement('button');
      r.className = 'frow';
      r.innerHTML = '<span class="fl"></span><span class="fbar"><i></i></span><span class="fn"></span>';
      box.appendChild(r);
    }
    while (box.children.length > rows.length) box.lastChild.remove();
    rows.forEach((r, k) => {
      const el = box.children[k];
      const last = r.i === log.length - 1 && !r.ghost;
      el.className = 'frow ' + r.kind + (last ? ' current' : '');
      el.disabled = !!r.ghost || last;
      el.dataset.step = r.ghost ? '' : r.i;
      el.querySelector('.fl').textContent = r.label;
      el.querySelector('i').style.width = width(r.remaining) + '%';
      const prev = k > 0 && !r.ghost ? log[k - 1].remaining : (r.ghost ? log[log.length - 1].remaining : null);
      const drop = prev && prev > 0 ? Math.round((1 - r.remaining / prev) * 100) : null;
      el.querySelector('.fn').textContent = (r.ghost ? '≈ ' : '') + fmt(r.remaining) + (drop !== null && drop > 0 ? `  −${drop}%` : '');
      el.setAttribute('aria-label', `${r.label}: ${fmt(r.remaining)} words left${last ? ' (current)' : r.ghost ? ' on average (preview)' : ', tap to go back to this step'}`);
    });
  }

  // ---- position map ----
  const TOP = 5;
  function buildPos() {
    const box = $('#posmap');
    box.style.setProperty('--n', st.length);
    box.innerHTML = Array.from({ length: st.length }, (_, i) => `
      <button class="pcol" data-pos="${i}" aria-label="Blank ${i + 1}">
        <span class="phead"></span>
        ${Array.from({ length: TOP }, () => '<span class="prow"><b></b><span class="pbar"><i></i></span><em></em></span>').join('')}
      </button>`).join('');
  }
  function posFreq() {
    const n = cands.length;
    return st.pattern.map((c, i) => {
      if (c || !n) return null;
      const cnt = {};
      for (const w of cands) cnt[w[i]] = (cnt[w[i]] || 0) + 1;
      return Object.entries(cnt).map(([l, k]) => ({ l, p: k / n })).sort((a, b) => b.p - a.p || a.l.localeCompare(b.l));
    });
  }
  function renderPos() {
    const freq = posFreq();
    const maxP = Math.max(0.0001, ...freq.map((f) => (f ? f[0].p : 0)));
    $$('#posmap .pcol').forEach((col, i) => {
      const f = freq[i];
      col.classList.toggle('sel', st.posSel === i);
      col.classList.toggle('locked', !!st.pattern[i]);
      col.querySelector('.phead').textContent = st.pattern[i] ? st.pattern[i] : i + 1;
      $$('.prow', col).forEach((row, r) => {
        const item = f && f[r];
        row.style.visibility = item ? 'visible' : 'hidden';
        if (!item) return;
        row.querySelector('b').textContent = item.l;
        row.querySelector('i').style.width = (item.p / maxP) * 100 + '%';
        row.querySelector('em').textContent = pct(item.p);
      });
      col.setAttribute('aria-label', st.pattern[i] ? `Position ${i + 1} is ${U(st.pattern[i])}` : f ? `Blank ${i + 1}: top letters ${f.slice(0, 3).map((x) => U(x.l) + ' ' + pct(x.p)).join(', ')}` : `Blank ${i + 1}`);
    });
    const d = $('#posDetail');
    const i = st.posSel;
    if (i === null || !freq[i]) d.textContent = 'Bars are scaled to the biggest value. Blank positions only.';
    else d.innerHTML = `<b>Blank ${i + 1}</b> top letters: ` + freq[i].slice(0, 10).map((x) => `${U(x.l)} ${pct(x.p)}`).join(' · ');
  }

  // ---- split view ----
  const SHOW = 8;
  function renderSplit() {
    const el = $('#splitCard');
    const l = st.inspect;
    if (!l || !cands.length) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; splitKey = ''; return; }
    const key = l + '|' + cands.length + '|' + st.pattern.join('') + st.wrong.join('');
    const animate = key !== splitKey; splitKey = key;
    const groups = S.split(cands, l);
    const n = cands.length;
    const per = Math.max(1, Math.ceil(n / 500));
    const e = an[l];
    const rest = groups.slice(SHOW);
    el.innerHTML = `
      <div class="row-between">
        <h2>Split view · letter ${U(l)}</h2>
        <button id="markWrong">Mark ${U(l)} as a miss</button>
      </div>
      <p class="hint" style="margin-top:0">Each dot is ${per === 1 ? 'one word' : fmt(per) + ' words'}. Groups show where ${U(l)} would appear. ${e.groups} groups · ${e.bits.toFixed(2)} bits · a preview until you apply a group.</p>
      <div class="splitwrap ${animate ? 'animate' : ''}">
      ${groups.slice(0, SHOW).map((g, k) => groupHtml(g, l, per, k)).join('')}
      ${rest.length ? (st.moreGroups
        ? rest.map((g, k) => groupHtml(g, l, per, k)).join('') + '<p><button id="lessGroups">Hide the smaller groups</button></p>'
        : `<p><button id="moreGroups">Show ${rest.length} smaller groups (${plural(rest.reduce((a, g) => a + g.count, 0), 'word')})</button></p>`) : ''}
      </div>
      <p class="legend">Round blue dots = ${U(l)} hits. Square orange dots = ${U(l)} is nowhere (a miss).</p>`;
  }

  function groupHtml(g, l, per, k) {
    const isMiss = g.mask === 0;
    const open = st.open === g.mask;
    const dots = Math.max(1, Math.round(g.count / per));
    const pat = isMiss ? `no ${U(l)} · miss` : patternOf(l, g.mask);
    return `<div class="group ${isMiss ? 'miss' : ''} ${open ? 'open' : ''}" style="--d:${Math.min(k, 10) * 55}ms">
      <button class="ghead" data-group="${g.mask}" aria-expanded="${open}">
        <span class="gpat">${pat}</span>
        <span class="gnum">${plural(g.count, 'word')} · ${pct(g.p)}</span>
      </button>
      <div class="dots" aria-hidden="true">${'<i class="dot"></i>'.repeat(dots)}</div>
      ${open ? `<div class="gbody">
        <div class="words">${g.words.slice(0, 80).map((w) => `<span>${w}</span>`).join('')}${g.count > 80 ? `<span class="muted">+${fmt(g.count - 80)} more</span>` : ''}</div>
        <div class="actions"><button class="primary" data-apply="${g.mask}">${isMiss ? `Apply: ${U(l)} is a miss` : 'Apply as my clue'}</button></div>
      </div>` : ''}
    </div>`;
  }

  // ---- full word list ----
  let loading = null;
  function loadExtra(cb) {
    if (extra) return cb && cb(true);
    if (!loading) {
      loading = [];
      const s = document.createElement('script');
      s.src = 'data/words-full.js';
      s.onload = () => { extra = window.WORDS_EXTRA.split(' '); const l = loading; loading = null; l.forEach((f) => f(true)); };
      s.onerror = () => { const l = loading; loading = null; l.forEach((f) => f(false)); };
      document.head.appendChild(s);
    }
    if (cb) loading.push(cb);
  }
  function setFull(on, notice) {
    const apply = () => {
      st.full = on; buildIndex(); st.inspect = null; st.open = null; st.notice = notice || '';
      $('#fullList').checked = on;
      log.forEach((e) => { e.remaining = e.kind === 'start' ? pool(st.length).length : remainingFor(e.pattern, e.wrong); });
      render();
    };
    if (on && !extra) loadExtra((ok) => { if (ok) apply(); else { $('#fullList').checked = false; st.notice = 'Could not load the full word list.'; render(); } });
    else apply();
  }
  // How many extra words (beyond the common list) fit the current clues.
  const extraFits = () => (extra && !st.full ? S.filterWords(extra, st) : []);

  // ---- events ----
  function onClick(ev) {
    const t = ev.target.closest('button'); if (!t || !t.closest('#page-lab')) return;
    if (t.dataset.i !== undefined) {
      const i = +t.dataset.i;
      if (st.pattern[i]) { const p = st.pattern.slice(); const c = p[i]; p[i] = null; commit({ pattern: p, wrong: st.wrong }, `Cleared ${U(c)}`, 'edit'); }
      else { st.sel = st.sel === i ? null : i; render(); }
    } else if (t.dataset.key) {
      const l = t.dataset.key;
      if (st.sel !== null) { const p = st.pattern.slice(); p[st.sel] = l; commit({ pattern: p, wrong: st.wrong }, `Placed ${U(l)} at ${st.sel + 1}`, 'edit'); }
      else { st.inspect = l; st.open = null; st.moreGroups = false; render(); }
    } else if (t.dataset.wrong) {
      commit({ pattern: st.pattern, wrong: st.wrong.filter((x) => x !== t.dataset.wrong) }, `Removed miss ${U(t.dataset.wrong)}`, 'edit');
    } else if (t.dataset.group !== undefined) {
      const m = +t.dataset.group; st.open = st.open === m ? null : m; render();
    } else if (t.dataset.apply !== undefined) {
      const m = +t.dataset.apply, l = st.inspect;
      commit(S.applyGroup(st, l, m), m ? `${U(l)} at ${positionsText(m)}` : `${U(l)} · miss`, m ? 'hit' : 'miss');
    } else if (t.id === 'markWrong') {
      commit(S.applyGroup(st, st.inspect, 0), `${U(st.inspect)} · miss`, 'miss');
    } else if (t.id === 'useFull') {
      setFull(true, '');
    } else if (t.id === 'moreGroups' || t.id === 'lessGroups') {
      st.moreGroups = t.id === 'moreGroups'; render();
    } else if (t.dataset.metric) {
      st.metric = t.dataset.metric; render();
    } else if (t.dataset.pos !== undefined) {
      const i = +t.dataset.pos; st.posSel = st.posSel === i ? null : i; render();
    } else if (t.dataset.step) {
      goTo(+t.dataset.step);
    }
  }

  function init() {
    document.addEventListener('click', onClick);
    $('#lenDown').onclick = () => { if (st.length > 2) { newGame(st.length - 1); render(); } };
    $('#lenUp').onclick = () => { if (st.length < 15) { newGame(st.length + 1); render(); } };
    $('#missDown').onclick = () => { if (st.maxMiss > 1) { st.maxMiss--; render(); } };
    $('#missUp').onclick = () => { if (st.maxMiss < 12) { st.maxMiss++; render(); } };
    $('#reset').onclick = () => { newGame(st.length); render(); };
    $('#undo').onclick = () => goTo(log.length - 2);
    const sel = $('#strategy');
    sel.innerHTML = Object.entries(S.STRATEGIES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    sel.value = st.strategy;
    sel.onchange = () => { st.strategy = sel.value; st.inspect = null; render(); };
    $('#fullList').onchange = (ev) => setFull(ev.target.checked);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
    buildIndex();
    newGame(st.length);
    render();
    setTimeout(() => loadExtra(() => render()), 600); // so the full list is ready when it is needed
  }

  return { init, pool: (len) => common.filter((w) => w.length === len), common, st };
})();
