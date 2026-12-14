// Strategy bench: win-rate chart, own letter order, strategy race.
window.Bench = (function () {
  const S = window.Solver;
  const { $, $$, fmt, pct, U, tween, SERIES, marker } = window.UI;
  const SIM = window.SIM;
  const LENS = Object.keys(SIM.lengths).map(Number).sort((a, b) => a - b);
  const KEYS = ['fixed', 'safe', 'info', 'balanced', 'own'];
  const NAMES = { ...Object.fromEntries(Object.entries(SERIES).map(([k, v]) => [k, v.name])) };

  const bs = { miss: 6, mode: 'length', len: 6, visible: { fixed: true, safe: true, info: true, balanced: true, own: true }, order: '', hover: null };

  // ---------- data ----------
  const ownCache = {};
  function ownHist(L) {
    const k = bs.order + '|' + L;
    if (!ownCache[k]) {
      const h = Array(27).fill(0);
      for (const w of SIM.lengths[L].words) h[S.orderMisses(w, bs.order.split(''))]++;
      ownCache[k] = h;
    }
    return ownCache[k];
  }
  const hist = (key, L) => (key === 'own' ? ownHist(L) : SIM.lengths[L].hist[key]);
  function winRate(key, L, M) {
    const h = hist(key, L); let c = 0;
    for (let i = 0; i <= Math.min(M, 26); i++) c += h[i];
    return c / SIM.lengths[L].n;
  }
  const activeKeys = () => KEYS.filter((k) => (k !== 'own' || bs.order) && bs.visible[k]);
  const xs = () => (bs.mode === 'length' ? LENS : Array.from({ length: 11 }, (_, i) => i));
  function targets() {
    const out = {};
    for (const k of KEYS) {
      if (k === 'own' && !bs.order) continue;
      out[k] = xs().map((x) => (bs.mode === 'length' ? winRate(k, x, bs.miss) : winRate(k, bs.len, x)));
    }
    return out;
  }

  // ---------- chart ----------
  let W = 640, H = 360;
  const M = { l: 46, r: 126, t: 14, b: 44 };
  let cur = {}, tgt = {}, cancel = null;
  const px = (i, n) => M.l + (n <= 1 ? 0 : (i * (W - M.l - M.r)) / (n - 1));
  const py = (v) => M.t + (1 - v) * (H - M.t - M.b);

  function draw() {
    const svg = $('#chart');
    const cw = $('#chartwrap').clientWidth;
    W = Math.max(300, Math.min(760, cw || 640)); H = W < 500 ? 300 : 360;
    M.r = W < 500 ? 112 : 126; M.l = W < 500 ? 40 : 46;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const act = activeKeys();
    const n = xs().length;
    let s = '';
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      s += `<line x1="${M.l}" x2="${W - M.r}" y1="${py(v)}" y2="${py(v)}" class="grid"/><text x="${M.l - 8}" y="${py(v) + 4}" text-anchor="end" class="axis">${v * 100}%</text>`;
    }
    xs().forEach((x, i) => { s += `<text x="${px(i, n)}" y="${H - M.b + 18}" text-anchor="middle" class="axis">${x}</text>`; });
    s += `<text x="${(M.l + W - M.r) / 2}" y="${H - 6}" text-anchor="middle" class="axtitle">${bs.mode === 'length' ? 'Word length (letters)' : 'Misses allowed'}</text>`;
    if (W >= 500) s += `<text transform="translate(12 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle" class="axtitle">Games won</text>`;
    if (bs.hover !== null) s += `<line x1="${px(bs.hover, n)}" x2="${px(bs.hover, n)}" y1="${M.t}" y2="${H - M.b}" class="cross"/>`;
    // lines, then markers on top
    for (const k of act) {
      const v = cur[k]; if (!v) continue;
      s += `<path d="${v.map((y, i) => (i ? 'L' : 'M') + px(i, n).toFixed(1) + ' ' + py(y).toFixed(1)).join('')}" fill="none" stroke="${SERIES[k].color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    for (const k of act) {
      const v = cur[k]; if (!v) continue;
      v.forEach((y, i) => { s += marker(SERIES[k].shape, px(i, n), py(y), bs.hover === i ? 11 : 8, SERIES[k].color); });
    }
    // direct labels at the right end, nudged apart
    const ends = act.filter((k) => cur[k]).map((k) => ({ k, y: py(cur[k][n - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);
    for (const e of ends) {
      s += marker(SERIES[e.k].shape, W - M.r + 12, e.y, 8, SERIES[e.k].color);
      s += `<text x="${W - M.r + 22}" y="${e.y + 4}" class="endlabel">${NAMES[e.k]}</text>`;
    }
    svg.innerHTML = s;
    svg.setAttribute('aria-label', `Win rate chart, ${bs.mode === 'length' ? `by word length with ${bs.miss} misses allowed` : `by misses allowed for ${bs.len}-letter words`}. See the table view for exact values.`);
  }

  function update(animate = true) {
    tgt = targets();
    if (cancel) cancel();
    const from = {};
    for (const k in tgt) from[k] = cur[k] && cur[k].length === tgt[k].length ? cur[k].slice() : tgt[k].slice();
    cancel = tween(0, 1, animate ? 550 : 0, (t) => {
      for (const k in tgt) cur[k] = tgt[k].map((v, i) => from[k][i] + (v - from[k][i]) * t);
      draw();
    });
    renderLegend(); renderTable(); renderOwnInfo();
  }

  function renderLegend() {
    $('#legend').innerHTML = KEYS.filter((k) => k !== 'own' || bs.order).map((k) => `
      <button class="lg" data-lg="${k}" aria-pressed="${!!bs.visible[k]}">
        <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true"><path d="M1 7H25" stroke="${SERIES[k].color}" stroke-width="2.5" stroke-linecap="round"/>${marker(SERIES[k].shape, 13, 7, 8, SERIES[k].color)}</svg>
        ${NAMES[k]}
      </button>`).join('');
  }

  function renderTable() {
    const act = KEYS.filter((k) => tgt[k]);
    $('#chartTable').innerHTML = `<table><thead><tr><th>${bs.mode === 'length' ? 'Length' : 'Misses'}</th>${act.map((k) => `<th>${NAMES[k]}</th>`).join('')}</tr></thead><tbody>
      ${xs().map((x, i) => `<tr><th>${x}</th>${act.map((k) => `<td>${pct(tgt[k][i])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function showTip(i, clientX) {
    const wrap = $('#chartwrap'), tip = $('#tip');
    const n = xs().length;
    const act = activeKeys().filter((k) => tgt[k]).sort((a, b) => tgt[b][i] - tgt[a][i]);
    tip.innerHTML = `<b>${bs.mode === 'length' ? i18len(xs()[i]) : xs()[i] + ' misses allowed'}</b>` + act.map((k) =>
      `<div><svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">${marker(SERIES[k].shape, 7, 6, 7, SERIES[k].color, 'transparent')}</svg>${NAMES[k]} <b>${pct(tgt[k][i])}</b></div>`).join('');
    tip.hidden = false;
    const r = wrap.getBoundingClientRect();
    const x = (px(i, n) / W) * r.width;
    tip.style.left = Math.min(Math.max(8, x + 12), r.width - tip.offsetWidth - 8) + 'px';
    tip.style.top = '8px';
  }
  const i18len = (L) => L + '-letter words';

  function hoverAt(clientX) {
    const r = $('#chart').getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * W;
    const n = xs().length;
    const i = Math.max(0, Math.min(n - 1, Math.round(((x - M.l) / (W - M.l - M.r)) * (n - 1))));
    if (i !== bs.hover) { bs.hover = i; draw(); }
    showTip(i, clientX);
  }
  function leave() { bs.hover = null; $('#tip').hidden = true; draw(); }

  // ---------- own letter order ----------
  function setOrder(str) {
    bs.order = [...new Set(str.toLowerCase().replace(/[^a-z]/g, '').split(''))].join('');
    if ($('#ownOrder').value !== str) $('#ownOrder').value = bs.order || str.replace(/[^A-Za-z]/g, '');
    update();
    refreshRace();
  }
  function freqOrder() {
    const c = {};
    for (const w of window.Lab.common) for (const l of new Set(w)) c[l] = (c[l] || 0) + 1;
    return S.ALPHABET.slice().sort((a, b) => c[b] - c[a]).join('');
  }
  function renderOwnInfo() {
    const el = $('#ownInfo');
    if (!bs.order) { el.textContent = 'Nothing entered yet. Your order will appear in the chart as its own line.'; return; }
    const full = [...new Set([...bs.order, ...S.FIXED_ORDER, ...S.ALPHABET])].join('');
    const L = bs.mode === 'length' ? 6 : bs.len, Mx = bs.miss;
    el.innerHTML = `Full order used: <span class="mono">${full}</span><br>On ${L}-letter words with ${Mx} misses allowed, your order wins <b>${pct(winRate('own', L, Mx))}</b> of games; the standard order wins <b>${pct(winRate('fixed', L, Mx))}</b>; the best strategy (${NAMES[bestKey(L, Mx)]}) wins <b>${pct(winRate(bestKey(L, Mx), L, Mx))}</b>.`;
  }
  const bestKey = (L, Mx) => ['safe', 'info', 'balanced'].sort((a, b) => winRate(b, L, Mx) - winRate(a, L, Mx))[0];

  // ---------- race ----------
  const R = { secret: '', dict: [], traces: {}, lanes: {}, t: 0, T: 0, timer: null, built: false };

  function orderTrace(secret, dict, order) {
    const n = secret.length;
    let cands = dict.slice();
    const pattern = Array(n).fill(null), wrong = [], steps = [];
    for (const l of [...new Set([...order.split(''), ...S.FIXED_ORDER, ...S.ALPHABET])]) {
      if (pattern.every(Boolean)) break;
      const mask = S.maskOf(secret, l);
      if (mask) { for (let i = 0; i < n; i++) if (mask & (1 << i)) pattern[i] = l; } else wrong.push(l);
      cands = cands.filter((w) => S.maskOf(w, l) === mask);
      steps.push({ letter: l, mask, hit: mask !== 0, remaining: cands.length, pattern: pattern.slice(), wrong: wrong.slice() });
    }
    return { steps, misses: wrong.length, solved: true };
  }

  function laneKeys() { return ['fixed', 'safe', 'info', 'balanced'].concat(bs.order ? ['own'] : []); }

  function setSecret(word) {
    word = word.toLowerCase().replace(/[^a-z]/g, '');
    if (word.length < 2 || word.length > 15) { $('#rMsg').textContent = 'Enter a word of 2 to 15 letters.'; return; }
    stop();
    const base = window.Lab.common.filter((w) => w.length === word.length);
    const inList = base.includes(word);
    R.secret = word; R.dict = inList ? base : base.concat(word);
    $('#secret').value = word;
    $('#rMsg').textContent = inList ? '' : `"${word}" is not in the common word list, so it was added for this race.`;
    R.traces = {};
    for (const k of laneKeys()) R.traces[k] = k === 'own' ? orderTrace(word, R.dict, bs.order) : S.playGame(word, R.dict, k, Infinity);
    R.t = 0; buildLanes(); computeLens(); paintLanes();
  }

  // Lane length: steps until solved, or until misses exceed the limit.
  function computeLens() {
    R.T = 0;
    for (const k of laneKeys()) {
      const tr = R.traces[k]; if (!tr) continue;
      let len = tr.steps.length, lost = false, m = 0;
      for (let i = 0; i < tr.steps.length; i++) { if (!tr.steps[i].hit) m++; if (m > bs.miss) { len = i + 1; lost = true; break; } }
      R.lanes[k] = { len, lost }; R.T = Math.max(R.T, len);
    }
  }

  function buildLanes() {
    const n = R.secret.length;
    $('#lanes').innerHTML = laneKeys().map((k) => `
      <div class="lane" data-lane="${k}">
        <div class="lhead"><svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">${marker(SERIES[k].shape, 9, 7, 9, SERIES[k].color)}</svg><b>${NAMES[k]}</b><span class="lstat"></span></div>
        <div class="ltiles">${Array.from({ length: n }, () => '<span class="ltile"></span>').join('')}</div>
        <div class="lguess"></div>
        <div class="lrem"><span class="lrbar"><i></i></span><span class="lrn"></span></div>
      </div>`).join('');
  }

  function paintLanes() {
    $('#rMiss').textContent = bs.miss;
    const n0 = Math.max(2, R.dict.length);
    for (const k of laneKeys()) {
      const el = $(`#lanes .lane[data-lane="${k}"]`); if (!el) continue;
      const tr = R.traces[k], info = R.lanes[k];
      const j = Math.min(R.t, info.len);
      const step = j ? tr.steps[j - 1] : null;
      const pattern = step ? step.pattern : Array(R.secret.length).fill(null);
      $$('.ltile', el).forEach((tEl, i) => {
        const c = pattern[i] || '';
        if (tEl.textContent !== c) { tEl.textContent = c; tEl.classList.toggle('on', !!c); if (c) { tEl.classList.remove('pop'); void tEl.offsetWidth; tEl.classList.add('pop'); } }
      });
      const guesses = tr.steps.slice(0, j);
      const missCount = guesses.filter((s) => !s.hit).length;
      $('.lguess', el).innerHTML = guesses.map((s) => `<span class="gchip ${s.hit ? 'hit' : 'miss'}" title="${s.hit ? 'hit' : 'miss'}">${s.letter}${s.hit ? '✓' : '✗'}</span>`).join('') || '<span class="muted">no guesses yet</span>';
      const rem = step ? step.remaining : R.dict.length;
      $('.lrbar i', el).style.width = (rem <= 1 ? 1.5 : Math.max(2, (Math.log10(rem) / Math.log10(n0)) * 100)) + '%';
      $('.lrn', el).textContent = fmt(rem) + (rem === 1 ? ' word left' : ' words left');
      const done = j >= info.len;
      el.classList.toggle('done', done);
      el.classList.toggle('lost', done && info.lost);
      el.classList.toggle('won', done && !info.lost);
      $('.lstat', el).textContent = done ? (info.lost ? `Out of misses (${missCount})` : `Solved · ${missCount} ${missCount === 1 ? 'miss' : 'misses'}`) : `${missCount} ${missCount === 1 ? 'miss' : 'misses'}`;
    }
    const finished = R.t >= R.T;
    $('#rSummary').textContent = finished && R.T
      ? 'Result: ' + laneKeys().map((k) => `${NAMES[k]} ${R.lanes[k].lost ? 'lost' : R.traces[k].misses + (R.traces[k].misses === 1 ? ' miss' : ' misses')}`).join(' · ')
      : `Step ${Math.min(R.t, R.T)} of ${R.T}`;
    $('#rPlay').textContent = R.timer ? '⏸ Pause' : (finished && R.T ? '↻ Replay' : '▶ Play');
    $('#rBack').disabled = R.t === 0;
    $('#rStep').disabled = finished;
  }

  function stop() { if (R.timer) { clearInterval(R.timer); R.timer = null; } }
  function tick() { if (R.t < R.T) R.t++; paintLanes(); if (R.t >= R.T) { stop(); paintLanes(); } }
  function play() {
    if (R.timer) { stop(); paintLanes(); return; }
    if (R.t >= R.T) { R.t = 0; paintLanes(); }
    R.timer = setInterval(tick, +$('#rSpeed').value);
    tick();
  }
  function randomWord() {
    const pool = window.Lab.common.filter((w) => w.length >= 5 && w.length <= 10);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ---------- init ----------
  function init() {
    $('#bMiss').oninput = (e) => { bs.miss = +e.target.value; $('#bMissOut').textContent = bs.miss; update(); computeLens(); R.t = Math.min(R.t, R.T); paintLanes(); };
    $('#bLen').oninput = (e) => { bs.len = +e.target.value; $('#bLenOut').textContent = bs.len; update(); };
    $$('[data-bmode]').forEach((b) => b.onclick = () => {
      bs.mode = b.dataset.bmode; bs.hover = null; $('#tip').hidden = true;
      $$('[data-bmode]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      $('#bLenWrap').hidden = bs.mode !== 'misses';
      cur = {}; update();
    });
    $('#legend').onclick = (e) => { const b = e.target.closest('[data-lg]'); if (!b) return; bs.visible[b.dataset.lg] = !bs.visible[b.dataset.lg]; renderLegend(); draw(); };
    const wrap = $('#chartwrap');
    wrap.addEventListener('pointermove', (e) => hoverAt(e.clientX));
    wrap.addEventListener('pointerdown', (e) => hoverAt(e.clientX));
    wrap.addEventListener('pointerleave', leave);
    $('#chart').setAttribute('tabindex', '0');
    $('#chart').addEventListener('keydown', (e) => {
      const n = xs().length;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); bs.hover = Math.max(0, Math.min(n - 1, (bs.hover === null ? (e.key === 'ArrowRight' ? -1 : n) : bs.hover) + (e.key === 'ArrowRight' ? 1 : -1))); draw(); showTip(bs.hover); }
      if (e.key === 'Escape') leave();
    });
    $('#ownOrder').oninput = (e) => setOrder(e.target.value);
    $$('[data-preset]').forEach((b) => b.onclick = () => {
      const p = b.dataset.preset;
      const v = p === 'standard' ? S.FIXED_ORDER.join('') : p === 'freq' ? freqOrder() : p === 'alpha' ? S.ALPHABET.join('') : '';
      $('#ownOrder').value = v; setOrder(v);
    });
    // race
    $('#rGo').onclick = () => setSecret($('#secret').value);
    $('#secret').onkeydown = (e) => { if (e.key === 'Enter') setSecret(e.target.value); };
    $('#rRand').onclick = () => setSecret(randomWord());
    $('#rPlay').onclick = play;
    $('#rStep').onclick = () => { stop(); tick(); };
    $('#rBack').onclick = () => { stop(); R.t = Math.max(0, R.t - 1); paintLanes(); };
    $('#rRestart').onclick = () => { stop(); R.t = 0; paintLanes(); };
    $('#rSpeed').onchange = () => { if (R.timer) { stop(); play(); } };
    window.addEventListener('resize', () => { if (!$('#page-bench').hidden) draw(); });
    update(false);
    setSecret('garden');
  }

  // After the own order changes, keep the race in step.
  function refreshRace() { if (R.secret) { const keep = R.t; setSecret(R.secret); R.t = Math.min(keep, R.T); paintLanes(); } }

  return { init, onShow: () => { update(false); }, refreshRace, bs };
})();
