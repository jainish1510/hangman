// Shared pieces for the guessing-game pages (Wordle, Mastermind, Minesweeper, Sudoku, Letter Boxed, Spelling Bee):
// shrinking funnel, split view, and the strategy bench (win-rate chart + race).
window.Kit = (function () {
  const { $, $$, fmt, pct, marker } = window.UI;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const GROUP_COLOURS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];

  // ---------- shrinking funnel ----------
  // rows: [{ label, frac (0..1 bar width), text, kind, current, ghost, aria }]. onStep(i) is called when a past row is tapped.
  function funnel(box, rows, onStep) {
    while (box.children.length < rows.length) {
      const r = document.createElement('button'); r.className = 'frow';
      r.innerHTML = '<span class="fl"></span><span class="fbar"><i></i></span><span class="fn"></span>'; box.appendChild(r);
    }
    while (box.children.length > rows.length) box.lastChild.remove();
    rows.forEach((r, k) => {
      const el = box.children[k];
      el.className = 'frow ' + (r.kind || '') + (r.current ? ' current' : '');
      el.disabled = !!r.ghost || !!r.current;
      el.onclick = () => { if (!el.disabled && onStep) onStep(k); };
      el.querySelector('.fl').textContent = r.label;
      el.querySelector('i').style.width = Math.max(2, r.frac * 100) + '%';
      el.querySelector('.fn').textContent = r.text;
      el.setAttribute('aria-label', r.aria || `${r.label}: ${r.text}`);
    });
  }

  // ---------- split view ----------
  // groups: [{ id, label (html), x (count), colour, body (html shown when open) }]
  function splitHtml({ title, hint, n, per, unit, groups, openId, legend }) {
    const total = groups.reduce((a, g) => a + g.x, 0) || 1;
    return `<h2>${title}</h2><p class="hint" style="margin-top:0">${hint}</p>
      <div class="stack" role="img" aria-label="${esc(groups.map((g) => g.plain + ' ' + pct(g.x / total)).join(', '))}">${groups.map((g) => `<i style="flex:${g.x};background:${g.colour}" title="${esc(g.plain)}"></i>`).join('')}</div>
      ${groups.map((g, i) => {
        const open = openId === g.id;
        return `<div class="group cg ${open ? 'open' : ''}" style="--gc:${g.colour};--d:${Math.min(i, 6) * 60}ms">
          <button class="ghead" data-group="${esc(g.id)}" aria-expanded="${open}"><span class="gpat">${g.label}</span><span class="gnum">${g.right !== undefined ? g.right : `${fmt(g.x)} ${g.x === 1 ? unit[0] : unit[1]} · ${pct(g.x / total)}`}</span></button>
          <div class="dots" aria-hidden="true">${'<i class="dot"></i>'.repeat(Math.max(1, Math.min(300, Math.round(g.x / per))))}</div>
          ${open ? `<div class="gbody">${g.body || ''}</div>` : ''}</div>`;
      }).join('')}${legend ? `<p class="legend">${legend}</p>` : ''}`;
  }

  // ---------- strategy bench ----------
  // cfg: { host, id, title, intro, unit, strategies:[{key,name,color,shape}], xmax(), precomputed(), describe(),
  //        newSecret(rand), play(secret,key,rand,memo) -> {count, rows, solved}, lane(res, t, secret) -> html,
  //        secretHtml(secret), games: default sim games, rand(seed) }
  function bench(cfg) {
    const id = cfg.id, host = cfg.host, S = cfg.strategies;
    host.innerHTML = `
      <section class="card">
        <h2>${cfg.title}</h2>
        <p class="hint" style="margin-top:0">${cfg.intro} <b id="${id}Desc"></b></p>
        <div class="simbar"><p class="hint" id="${id}Note" style="margin:0"></p>
          <div class="actions"${cfg.secrets ? ' hidden' : ''}><label class="check">Games per strategy <select id="${id}N">${(cfg.gameOptions||[50,100,200,400]).map((v,i,a)=>`<option${v===(cfg.gameDefault||100)?' selected':''}>${v}</option>`).join('')}</select></label>
            <button id="${id}Run" class="primary">Run simulation</button><progress id="${id}Prog" hidden></progress></div></div>
        <div id="${id}Legend" class="legend-row" role="group" aria-label="Show or hide strategies"></div>
        <div class="chartwrap"><svg id="${id}Chart" class="kchart" viewBox="0 0 640 340" role="img" aria-label="Share of games solved within a number of ${cfg.unit}"></svg><div id="${id}Tip" class="tip" hidden></div></div>
        <details class="tableview"><summary>Table view</summary><div id="${id}Table"></div></details>
      </section>
      <section class="card">
        <h2>Strategy race</h2>
        <p class="hint" style="margin-top:0">Every strategy plays the same hidden ${cfg.secretName} at once.</p>
        <div class="racectl"><button id="${id}New">New hidden ${cfg.secretName}</button><span class="grow"></span>
          <button id="${id}Restart" aria-label="Restart">⏮</button><button id="${id}Back" aria-label="Step back">◀</button>
          <button id="${id}Play" class="primary">▶ Play</button><button id="${id}Step" aria-label="Step forward">▶|</button>
          <select id="${id}Speed" aria-label="Speed"><option value="900">Slow</option><option value="450" selected>Medium</option><option value="180">Fast</option></select></div>
        <p class="hint" id="${id}Secret"></p>
        <div id="${id}Lanes" class="klanes"></div>
        <p class="hint" id="${id}Sum" aria-live="polite"></p>
      </section>`;
    const q = (s) => $('#' + id + s, host);
    const memo = new Map();
    const st = { res: null, hidden: new Set(), hover: null, token: 0 };
    const R = { secret: null, traces: {}, t: 0, T: 1, timer: null, seed: 1 };
    const sname = (k) => S.find((s) => s.key === k).name;

    const x0 = () => (st.res && st.res.xmin !== undefined ? st.res.xmin : 1);
    const cum = (k) => { const c = st.res.counts[k], out = new Array(st.res.xmax + 1).fill(0); let a = 0; for (let x = x0(); x <= st.res.xmax; x++) { a += c[x] || 0; out[x] = a / st.res.games; } return out; };
    const mean = (k) => { if (st.res.sums) return st.res.sums[k] / st.res.games; const c = st.res.counts[k]; let t = 0, n = 0; for (let x = 1; x < c.length; x++) { t += x * (c[x] || 0); n += c[x] || 0; } return t / Math.max(1, n); };

    function legend() {
      q('Legend').innerHTML = S.map((s) => `<button class="lg" data-k="${s.key}" aria-pressed="${!st.hidden.has(s.key)}" style="border:2px solid ${s.color}">
        <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true"><path d="M1 7H25" stroke="${s.color}" stroke-width="2.5" stroke-linecap="round"/>${marker(s.shape, 13, 7, 8, s.color)}</svg>
        ${s.name} <b>${st.res ? (cfg.legendStat ? cfg.legendStat(st.res, s.key) : mean(s.key).toFixed(2)) : '–'}</b></button>`).join('');
      $$('button', q('Legend')).forEach((b) => (b.onclick = () => { const k = b.dataset.k; st.hidden.has(k) ? st.hidden.delete(k) : st.hidden.add(k); legend(); chart(); }));
    }

    let W = 640, H = 340; const M = { l: 46, r: 16, t: 14, b: 44 };
    function chart() {
      const svg = q('Chart'); if (!st.res) { svg.innerHTML = ''; return; }
      const cw = svg.parentElement.clientWidth; W = Math.max(300, Math.min(760, cw || 640)); H = W < 500 ? 300 : 340; M.l = W < 500 ? 38 : 46;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const X = st.res.xmax, X0 = x0(), px = (x) => M.l + ((x - X0) / Math.max(1, X - X0)) * (W - M.l - M.r), py = (v) => H - M.b - v * (H - M.t - M.b);
      let s = '';
      for (const v of [0, 0.25, 0.5, 0.75, 1]) s += `<line x1="${M.l}" x2="${W - M.r}" y1="${py(v)}" y2="${py(v)}" class="grid"/><text x="${M.l - 8}" y="${py(v) + 4}" text-anchor="end" class="axis">${v * 100}%</text>`;
      const step = X > 14 ? 2 : 1;
      for (let x = X0; x <= X; x += step) s += `<text x="${px(x)}" y="${H - M.b + 18}" text-anchor="middle" class="axis">${x}</text>`;
      s += `<text x="${(M.l + W - M.r) / 2}" y="${H - 6}" text-anchor="middle" class="axtitle">${cfg.unit} allowed</text>`;
      if (W >= 500) s += `<text transform="translate(12 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle" class="axtitle">${cfg.ytitle || 'Games solved'}</text>`;
      const act = S.filter((x) => !st.hidden.has(x.key));
      for (const sr of act) {
        const c = cum(sr.key); let d = '';
        for (let x = X0; x <= X; x++) d += (x === X0 ? 'M' : 'L') + px(x).toFixed(1) + ' ' + py(c[x]).toFixed(1);
        s += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
        for (let x = X0; x <= X; x++) s += marker(sr.shape, px(x), py(c[x]), 7, sr.color);
      }
      if (st.hover !== null) { s += `<line x1="${px(st.hover)}" x2="${px(st.hover)}" y1="${M.t}" y2="${H - M.b}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>`; for (const sr of act) s += marker(sr.shape, px(st.hover), py(cum(sr.key)[st.hover]), 9, sr.color); }
      svg.innerHTML = s;
      const from = (ev) => { const r = svg.getBoundingClientRect(), x = ((ev.clientX - r.left) / r.width) * W; return Math.max(X0, Math.min(X, Math.round(X0 + ((x - M.l) / (W - M.l - M.r)) * (X - X0)))); };
      svg.onpointermove = (ev) => { st.hover = from(ev); chart(); const tp = q('Tip'); tp.hidden = false;
        tp.innerHTML = `<b>${st.hover} ${cfg.unit} allowed</b>` + act.map((sr) => `<div><svg width="14" height="12" aria-hidden="true">${marker(sr.shape, 7, 6, 7, sr.color, 'transparent')}</svg>${sr.name} <b>${pct(cum(sr.key)[st.hover])}</b></div>`).join('');
        const r = svg.parentElement.getBoundingClientRect(); tp.style.left = Math.min(Math.max(8, ev.clientX - r.left + 12), r.width - tp.offsetWidth - 8) + 'px'; tp.style.top = '8px'; };
      svg.onpointerleave = () => { st.hover = null; q('Tip').hidden = true; chart(); };
    }
    function table() {
      const X = st.res.xmax; let h = `<table><thead><tr><th>${cfg.unit} allowed</th>${S.map((s) => `<th>${s.name}</th>`).join('')}</tr></thead><tbody>`;
      const cs = Object.fromEntries(S.map((s) => [s.key, cum(s.key)]));
      for (let x = x0(); x <= X; x++) h += `<tr><td>${x}</td>${S.map((s) => `<td>${pct(cs[s.key][x])}</td>`).join('')}</tr>`;
      h += `<tr><th>${cfg.legendStat ? 'Overall' : 'Average'}</th>${S.map((s) => `<th>${cfg.legendStat ? cfg.legendStat(st.res, s.key) : mean(s.key).toFixed(2)}</th>`).join('')}</tr></tbody></table>`;
      q('Table').innerHTML = h;
    }
    function paint() { q('Desc').textContent = cfg.describe(); legend(); chart(); if (st.res) table(); q('Note').textContent = st.res ? `${fmt(st.res.games)} games per strategy${st.res.source ? ' · ' + st.res.source : ''}. Every strategy played the same hidden ${cfg.secretName}s.` : 'No results yet for this setup. Run the simulation to compare the strategies.'; }

    function useResult(r) { st.res = r; paint(); }
    function run() {
      const token = ++st.token, rand = cfg.rand(1000 + +q('N').value);
      let secrets = [];
      if (cfg.secrets) secrets = cfg.secrets(); else for (let i = 0; i < +q('N').value; i++) secrets.push(cfg.newSecret(rand));
      const n = secrets.length;
      const xmax = cfg.xmax(), counts = {}, sums = {}, wins = {}; S.forEach((s) => { counts[s.key] = new Array(xmax + 2).fill(0); sums[s.key] = 0; wins[s.key] = 0; });
      const prog = q('Prog'); prog.hidden = false; prog.max = n * S.length; prog.value = 0; q('Run').disabled = true;
      let si = 0, gi = 0;
      (function slice() {
        if (token !== st.token) return;
        const t0 = performance.now();
        while (si < S.length && performance.now() - t0 < 30) {
          const k = S[si].key, r = cfg.play(secrets[gi], k, cfg.rand(7 + gi), memo);
          counts[k][Math.min(r.count, xmax + 1)]++; sums[k] += r.count; if (r.solved) wins[k]++;
          if (++gi >= n) { gi = 0; si++; }
        }
        prog.value = si * n + gi;
        if (si < S.length) { setTimeout(slice, 0); return; }
        prog.hidden = true; q('Run').disabled = false;
        useResult({ games: n, xmin: cfg.xmin === undefined ? 1 : cfg.xmin, xmax, counts, sums, wins, source: 'simulated just now' });
      })();
    }

    // ---- race ----
    function raceCompute() {
      R.traces = {}; R.t = 0;
      S.forEach((s) => (R.traces[s.key] = cfg.play(R.secret, s.key, cfg.rand(R.seed * 31 + 3), memo)));
      R.T = Math.max(...S.map((s) => R.traces[s.key].rows.length), 1);
      q('Secret').innerHTML = cfg.secretHtml(R.secret);
      q('Lanes').innerHTML = S.map((s) => `<div class="klane" data-k="${s.key}"><div class="kl-h"><svg width="14" height="12" aria-hidden="true">${marker(s.shape, 7, 6, 8, s.color)}</svg><b>${s.name}</b><em></em></div><div class="kl-b"></div></div>`).join('');
      racePaint();
    }
    function racePaint() {
      let done = 0, best = Infinity;
      S.forEach((s) => { const r = R.traces[s.key]; if (R.t >= r.rows.length && r.solved) best = Math.min(best, r.count); });
      S.forEach((s) => {
        const r = R.traces[s.key], el = $(`.klane[data-k="${s.key}"]`, q('Lanes')), t = Math.min(R.t, r.rows.length), fin = R.t >= r.rows.length;
        $('.kl-b', el).innerHTML = cfg.lane(r, t, R.secret);
        $('em', el).textContent = fin ? (cfg.doneText ? cfg.doneText(r) : r.solved ? `Solved in ${r.count}` : 'Not solved') : `${t} so far`;
        el.classList.toggle('done', fin && r.solved); el.classList.toggle('win', fin && r.solved && r.count === best);
        if (fin) done++;
      });
      q('Sum').textContent = R.t >= R.T ? 'Result: ' + S.map((s) => ({ s, r: R.traces[s.key] })).sort((a, b) => a.r.count - b.r.count || (b.r.solved - a.r.solved)).map((o) => `${o.s.name} ${cfg.resultText ? cfg.resultText(o.r) : o.r.solved ? o.r.count : 'not solved'}`).join(' · ') : `Step ${R.t} of ${R.T}`;
      q('Play').textContent = R.timer ? '⏸ Pause' : R.t >= R.T ? '↻ Replay' : '▶ Play';
    }
    const stop = () => { if (R.timer) { clearInterval(R.timer); R.timer = null; } };
    function play() {
      if (R.timer) { stop(); racePaint(); return; }
      if (R.t >= R.T) R.t = 0;
      R.timer = setInterval(() => { R.t++; racePaint(); if (R.t >= R.T) { stop(); racePaint(); } }, +q('Speed').value); racePaint();
    }
    function newRace() { stop(); R.seed++; R.secret = cfg.newSecret(cfg.rand(R.seed * 977)); raceCompute(); }

    q('Run').onclick = run;
    q('New').onclick = newRace;
    q('Play').onclick = play;
    q('Step').onclick = () => { stop(); R.t = Math.min(R.T, R.t + 1); racePaint(); };
    q('Back').onclick = () => { stop(); R.t = Math.max(0, R.t - 1); racePaint(); };
    q('Restart').onclick = () => { stop(); R.t = 0; racePaint(); };
    q('Speed').onchange = () => { if (R.timer) { stop(); play(); } };
    window.addEventListener('resize', () => { if (!host.hidden && host.offsetParent) chart(); });

    return {
      show() { if (!R.secret) newRace(); if (!st.res) { const p = cfg.precomputed(); if (p) useResult(p); else paint(); } else chart(); },
      reset() { stop(); st.token++; q('Prog').hidden = true; q('Run').disabled = false; memo.clear(); st.res = null; const p = cfg.precomputed(); if (p) useResult(p); else paint(); R.secret = null; if (host.offsetParent) { newRace(); } },
      auto() { run(); },
      hasResult() { return !!st.res; },
    };
  }

  return { esc, funnel, splitHtml, bench, GROUP_COLOURS };
})();
