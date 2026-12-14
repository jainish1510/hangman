// Spelling Bee pages: solver (honeycomb, hint grid, split by first letter, funnel) and the best letter sets.
(function () {
  const Bee = window.Bee, K = window.Kit;
  const { $, fmt, pct } = window.UI;
  const esc = K.esc;
  const base = () => window.WORDS_COMMON.split(' ');
  let extra = null, useExtra = false;
  const words = () => (useExtra && extra ? base().concat(extra) : base());
  function loadExtra(cb) {
    if (extra) return cb();
    const s = document.createElement('script'); s.src = 'data/words-full.js';
    s.onload = () => { extra = window.WORDS_EXTRA.split(' ').filter((w) => /^[a-z]+$/.test(w)); cb(); };
    document.head.appendChild(s);
  }
  // Pointy-top honeycomb: centre plus six around it.
  const HEX = [[150, 140], [150, 62], [217, 101], [217, 179], [150, 218], [83, 179], [83, 101]];
  const hexPath = (cx, cy, r = 38) => Array.from({ length: 6 }, (_, k) => { const a = Math.PI / 3 * k + Math.PI / 6; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
  const honeycomb = (p, order, small) => `<svg viewBox="0 0 300 280" class="${small ? 'hexsvg sm' : 'hexsvg'}" role="img" aria-label="Letters: ${p.letters.split('').join(' ')}, centre ${p.centre}">${order.map((ch, i) => `<g><polygon points="${hexPath(HEX[i][0], HEX[i][1])}" class="hex ${i === 0 ? 'centre' : ''}"/><text x="${HEX[i][0]}" y="${HEX[i][1] + 9}" text-anchor="middle" class="hexl ${i === 0 ? 'centre' : ''}">${ch.toUpperCase()}</text></g>`).join('')}</svg>`;

  const Lab = (function () {
    let host, p = Bee.parse('arenlgi'), order = null, sols = [], found = new Set(), foundOrder = [], open = null, total = 0, last = null;

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Spelling Bee setup">
        <label>Seven letters, centre first <input id="beeIn" maxlength="7" class="beein" spellcheck="false" autocomplete="off" aria-label="Seven letters, centre first"></label>
        <button class="primary" id="beeUse">Use these</button><button id="beeRandom">Random good puzzle</button>
        <label class="check"><input type="checkbox" id="beeExtra"> Include more rare words</label>
        <span class="grow"></span><button id="beeUndo">Undo</button><button id="beeClear">Clear found</button>
      </section>
      <div id="beeNote" class="callout" hidden></div>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="The hive"><div class="row-between"><h2>The hive</h2><button id="beeShuffle" aria-label="Shuffle outer letters">⟳ Shuffle</button></div>
            <div id="beeHex"></div>
            <div class="beeprog"><div class="row-between"><b id="beeRank"></b><span id="beePts" class="muted"></span></div><div class="beebar"><i id="beeFill"></i><span class="tick t1"></span></div></div>
            <form class="wform" id="beeForm" autocomplete="off"><input id="beeWord" placeholder="A word you found" aria-label="A word you found" spellcheck="false" autocapitalize="none"><button type="submit" class="primary">Mark found</button></form>
            <p class="hint" id="beeHint"></p></section>
          <section class="card" aria-label="Hint grid"><h2>Hint grid <span class="muted" id="beeGridNote"></span></h2><div id="beeGrid" class="tableview"></div></section>
        </div>
        <div class="col">
          <section class="card best" id="beeBest" aria-live="polite"></section>
          <section class="card splitwrap" id="beeSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How many words are left to find after each one you mark (bar length is bits on a log scale). Tap a step to go back.</p>
        <div id="beeFunnel" class="funnel"></div></section>`;
      $('#beeUse', host).onclick = () => load($('#beeIn', host).value);
      $('#beeRandom', host).onclick = () => { const best = window.BEE_BEST || []; const b = best[Math.floor(Math.random() * best.length)]; if (b) load(b.centre + b.outer); };
      $('#beeExtra', host).onchange = (e) => { const go = () => { useExtra = e.target.checked; load(p.letters); }; if (e.target.checked) loadExtra(go); else go(); };
      $('#beeShuffle', host).onclick = () => { const o = order.slice(1); for (let k = o.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [o[k], o[j]] = [o[j], o[k]]; } order = [order[0]].concat(o); render(); };
      $('#beeUndo', host).onclick = () => { const w = foundOrder.pop(); if (w) found.delete(w); open = null; render(); };
      $('#beeClear', host).onclick = () => { found.clear(); foundOrder = []; open = null; render(); };
      $('#beeForm', host).onsubmit = (e) => { e.preventDefault(); const w = $('#beeWord', host).value.trim().toLowerCase(); $('#beeWord', host).value = ''; mark(w); };
      host.addEventListener('click', (ev) => {
        const w = ev.target.closest('[data-w]'); if (w) { toggle(w.dataset.w); return; }
        const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
      });
    }
    const isSol = (w) => sols.some((s) => s.w === w);
    function mark(w) {
      const hintEl = $('#beeHint', host);
      if (!w) return;
      if (!isSol(w)) { hintEl.textContent = `“${w}” is not in my word list for these letters (it needs 4+ letters, the centre letter, and only the seven letters).`; return; }
      if (found.has(w)) { hintEl.textContent = `You already have “${w}”.`; return; }
      found.add(w); foundOrder.push(w); open = null; render();
    }
    function toggle(w) { if (found.has(w)) { found.delete(w); foundOrder = foundOrder.filter((x) => x !== w); } else { found.add(w); foundOrder.push(w); } render(); }
    function load(str) {
      const q = Bee.parse(str), note = $('#beeNote', host);
      if (!q) { note.hidden = false; note.textContent = 'Type seven different letters. The first one is the centre letter.'; return; }
      note.hidden = true; p = q; order = [q.centre].concat(q.outer.split('')); sols = Bee.solve(words(), q); total = sols.reduce((a, s) => a + s.pts, 0);
      found = new Set(); foundOrder = []; open = null; $('#beeIn', host).value = q.letters; $('#beeExtra', host).checked = useExtra; render();
    }
    const pointsFound = () => sols.filter((s) => found.has(s.w)).reduce((a, s) => a + s.pts, 0);

    function render() {
      const pts = pointsFound(), frac = total ? pts / total : 0;
      $('#beeHex', host).innerHTML = honeycomb(p, order);
      $('#beeRank', host).textContent = Bee.rankFor(frac);
      $('#beePts', host).textContent = `${pts} of ${total} points`;
      $('#beeFill', host).style.width = Math.min(100, frac * 100) + '%';
      $('#beeHint', host).textContent = `${found.size} of ${sols.length} words found.`;
      $('#beeUndo', host).disabled = !foundOrder.length; $('#beeClear', host).disabled = !foundOrder.length;
      renderBest(); renderGrid(); renderSplit(); renderFunnel();
    }
    function renderBest() {
      const pan = sols.filter((s) => s.pangram), el = $('#beeBest', host), left = sols.filter((s) => !found.has(s.w));
      el.innerHTML = `<h2>All the words</h2>
        <div class="stats"><div class="stat"><b>${sols.length}</b><span>words</span></div><div class="stat"><b>${total}</b><span>points</span></div><div class="stat"><b>${pan.length}</b><span>pangram${pan.length === 1 ? '' : 's'}</span></div></div>
        <p class="why">${pan.length ? `Pangrams (use all seven letters, +7 points): ${pan.map((s) => `<button class="chipw ${found.has(s.w) ? 'done' : ''}" data-w="${s.w}">${esc(s.w)}</button>`).join(' ')}` : 'No pangram in my word list for these letters.'}</p>
        <p class="hint">${left.length ? `${left.length} words left to find. Open a first-letter group below to see them; tap a word to mark it found.` : 'You found every word. Queen Bee!'}</p>`;
    }
    function renderGrid() {
      const left = sols.filter((s) => !found.has(s.w)), g = Bee.hintGrid(left), lens = [...new Set(left.map((s) => Math.min(s.w.length, 12)))].sort((a, b) => a - b), firsts = Object.keys(g).sort();
      $('#beeGridNote', host).textContent = '· words still to find';
      $('#beeGrid', host).innerHTML = firsts.length ? `<div><table><thead><tr><th></th>${lens.map((l) => `<th>${l}${l === 12 ? '+' : ''}</th>`).join('')}<th>Σ</th></tr></thead><tbody>${firsts.map((f) => `<tr><th>${f.toUpperCase()}</th>${lens.map((l) => `<td>${g[f][l] || '–'}</td>`).join('')}<td><b>${Object.values(g[f]).reduce((a, b) => a + b, 0)}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Nothing left.</p>';
    }
    function renderSplit() {
      const el = $('#beeSplit', host), left = sols.filter((s) => !found.has(s.w));
      if (!left.length) { el.innerHTML = '<h2>Split view</h2><p class="hint">Every word is found.</p>'; return; }
      const by = {}; left.forEach((s) => (by[s.w[0]] = by[s.w[0]] || []).push(s));
      const gs = Object.entries(by).sort((a, b) => b[1].length - a[1].length);
      const groups = gs.map(([f, list], i) => ({ id: f, x: list.length, plain: 'starts with ' + f, colour: K.GROUP_COLOURS[i % 5], label: `<span class="msbadge">${f.toUpperCase()}…</span>`,
        body: `<div class="lbwords">${list.map((s) => `<button class="chipw ${s.pangram ? 'pan' : ''}" data-w="${s.w}" title="${s.pts} points">${esc(s.w)}</button>`).join('')}</div>` }));
      const n = left.length, per = Math.max(1, Math.ceil(n / 250));
      el.innerHTML = K.splitHtml({ title: 'Split view · by first letter', hint: `The ${n} words still to find split into ${gs.length} groups by their first letter. Searching one group at a time is the fastest way to finish.`, n, per, unit: ['word', 'words'], groups, openId: open, legend: 'Pangrams are outlined. Each dot is ' + (per === 1 ? 'one word.' : fmt(per) + ' words.') });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function renderFunnel() {
      const T = Math.max(1, Math.log2(Math.max(2, sols.length))), rows = [{ label: 'Start', frac: 1, text: `${sols.length} words`, kind: 'start' }]; let n = sols.length;
      foundOrder.forEach((w, i) => { n--; rows.push({ label: w, frac: Math.log2(Math.max(1, n)) / T, text: `${n} left`, kind: 'hit', current: i === foundOrder.length - 1 }); });
      K.funnel($('#beeFunnel', host), rows, (k) => { if (k < rows.length - 1) { foundOrder.slice(k).forEach((w) => found.delete(w)); foundOrder = foundOrder.slice(0, k); open = null; render(); } });
    }
    return { init() { host = $('#page-bee'); build(); load('arenlgi'); }, onShow() {}, load };
  })();

  const Best = (function () {
    let host;
    function init() {
      host = $('#page-beebest');
      const list = window.BEE_BEST || [], max = Math.max(1, ...list.map((b) => b.points));
      host.innerHTML = `<section class="card"><h2>The richest letter sets</h2>
        <p class="hint" style="margin-top:0">I tried every group of seven letters that spells a pangram in the common word list, with each letter as the centre, and ranked them by total points. A good puzzle has several pangrams and many words. Tap one to open it in the solver.</p>
        <div class="beebest">${list.map((b, i) => `<a class="beecard" href="#bee" data-set="${b.centre}${b.outer}"><span class="rk">${i + 1}</span>
          ${honeycomb({ letters: b.centre + b.outer, centre: b.centre }, [b.centre].concat(b.outer.split('')), true)}
          <span class="bm"><b>${fmt(b.points)}</b> points · ${b.words} words · ${b.pangrams} pangram${b.pangrams === 1 ? '' : 's'}</span>
          <span class="fbar"><i style="width:${(b.points / max) * 100}%"></i></span></a>`).join('')}</div></section>`;
      host.addEventListener('click', (e) => { const a = e.target.closest('[data-set]'); if (a) setTimeout(() => Lab.load(a.dataset.set), 0); });
    }
    return { init, onShow() {} };
  })();

  window.BeePage = { Lab, Best, init() { Lab.init(); Best.init(); } };
})();
