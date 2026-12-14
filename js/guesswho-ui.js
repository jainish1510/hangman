// Guess Who pages: solver (faces, best question, split view, funnel) and strategy bench.
(function () {
  const G = window.GuessWho, K = window.Kit;
  const { $, fmt, pct } = window.UI;
  const esc = K.esc;
  const SKIN = { light: '#f4d6bb', medium: '#d9a77c', dark: '#8d5a3b' };
  const HAIR = { black: '#262220', brown: '#6b4328', blonde: '#e3be55', red: '#c4501e', grey: '#b9bcc4', bald: '#000' };
  const EYE = { blue: '#3d7be0', brown: '#5a3a22', green: '#2a9a52' };
  const GSER = Object.keys(G.STRATEGIES).map((k, i) => ({ key: k, name: G.STRATEGIES[k].name, color: `var(--s${i + 1})`, shape: ['circle', 'square', 'diamond', 'triangle'][i] }));

  // A small drawn face. Every feature maps to one question, so the picture and the questions always agree.
  function face(c) {
    const hc = HAIR[c.hair], bald = c.hair === 'bald';
    let s = `<svg viewBox="0 0 60 72" class="face" aria-hidden="true">`;
    if (!bald && c.style === 'long') s += `<path d="M10 34C8 14 20 6 30 6s22 8 20 28l2 30H8z" fill="${hc}"/>`;
    s += `<rect x="25" y="52" width="10" height="12" fill="${SKIN[c.skin]}"/><path d="M8 72c0-10 10-14 22-14s22 4 22 14z" fill="var(--s${(c.name.charCodeAt(0) % 5) + 1})"/>`;
    s += `<ellipse cx="30" cy="34" rx="17" ry="20" fill="${SKIN[c.skin]}"/>`;
    if (c.earrings) s += `<circle cx="12.5" cy="42" r="2.4" fill="#e6b422" stroke="#8a6a00" stroke-width=".6"/><circle cx="47.5" cy="42" r="2.4" fill="#e6b422" stroke="#8a6a00" stroke-width=".6"/>`;
    if (c.beard) s += `<path d="M13 38c0 18 8 24 17 24s17-6 17-24c-3 8-9 11-17 11S16 46 13 38z" fill="${bald ? '#4a3a30' : hc}"/>`;
    if (!bald) {
      if (c.style === 'curly') s += `<g fill="${hc}"><circle cx="16" cy="22" r="7"/><circle cx="24" cy="15" r="7.5"/><circle cx="34" cy="14" r="7.5"/><circle cx="43" cy="20" r="7"/><circle cx="46" cy="30" r="5"/><circle cx="14" cy="31" r="5"/></g>`;
      else s += `<path d="M12 32C11 16 20 11 30 11s19 5 18 21c-4-7-10-11-18-11s-14 4-18 11z" fill="${hc}"/>`;
    }
    if (c.hat) s += `<rect x="14" y="8" width="32" height="12" rx="4" fill="#2f3f5f"/><rect x="9" y="18" width="42" height="4.5" rx="2" fill="#2f3f5f"/>`;
    s += `<circle cx="23" cy="34" r="2.6" fill="#fff"/><circle cx="37" cy="34" r="2.6" fill="#fff"/><circle cx="23" cy="34" r="1.6" fill="${EYE[c.eyes]}"/><circle cx="37" cy="34" r="1.6" fill="${EYE[c.eyes]}"/>`;
    if (c.glasses) s += `<g fill="none" stroke="#1b1f27" stroke-width="1.4"><circle cx="23" cy="34" r="5.2"/><circle cx="37" cy="34" r="5.2"/><path d="M28.2 34h3.6"/></g>`;
    if (c.tash) s += `<path d="M22 44c3-3 5-1.5 8-1.5s5-1.5 8 1.5c-2 2-5 .8-8 .8s-6 1.2-8-.8z" fill="${bald ? '#4a3a30' : hc}"/>`;
    s += c.smile ? `<path d="M23 47c3 4 11 4 14 0" fill="none" stroke="#5a2a22" stroke-width="1.6" stroke-linecap="round"/>` : `<path d="M25 48.5h10" stroke="#5a2a22" stroke-width="1.6" stroke-linecap="round"/>`;
    return s + '</svg>';
  }

  let size = 24;
  const cast = () => G.CAST.slice(0, size);

  const Lab = (function () {
    let host, steps = [], strat = 'info', sel = null, open = null, last = null;
    const log2 = (n) => Math.log2(Math.max(1, n));
    // steps = [{ q (question object), yes (bool) }]
    const remaining = (upto) => { let c = cast(); for (const s of steps.slice(0, upto)) c = c.filter((x) => s.q.test(x) === s.yes); return c; };

    function build() {
      host.innerHTML = `
      <section class="card controls" aria-label="Guess Who options">
        <label>Faces <select id="gwN"><option value="8">8 faces</option><option value="16">16 faces</option><option value="24" selected>24 faces</option></select></label>
        <label>Suggest by <select id="gwStrat"></select></label>
        <span class="grow"></span><button id="gwUndo">Undo</button><button id="gwReset">Reset</button>
      </section>
      <div class="cols">
        <div class="col">
          <section class="card" aria-label="The faces"><div class="row-between"><h2>The faces</h2><span id="gwCount" class="muted"></span></div>
            <div id="gwGrid" class="gwgrid"></div>
            <p class="hint" id="gwHint"></p></section>
        </div>
        <div class="col">
          <section class="card best" aria-live="polite" id="gwBest"></section>
          <section class="card splitwrap" id="gwSplit" aria-label="Split view"></section>
        </div>
      </div>
      <section class="card" aria-label="All questions"><h2>Every question, ranked</h2>
        <p class="hint" style="margin-top:0">Bars show how much each question tells you right now, in bits. A perfect half-and-half split is 1 bit. Tap one to preview it.</p><div id="gwQs" class="gwqs"></div></section>
      <section class="card" aria-label="Shrinking funnel"><h2>Shrinking funnel</h2>
        <p class="hint" style="margin-top:0">How many faces are left after each answer (bar length is bits on a log scale). Tap a step to go back to it.</p>
        <div id="gwFunnel" class="funnel"></div></section>`;
      $('#gwStrat', host).innerHTML = Object.entries(G.STRATEGIES).map(([k, v]) => `<option value="${k}" ${k === strat ? 'selected' : ''}>${v.name}</option>`).join('');
      $('#gwStrat', host).onchange = (e) => { strat = e.target.value; sel = null; render(); };
      $('#gwN', host).onchange = (e) => { size = +e.target.value; steps = []; sel = null; open = null; render(); if (benchReset) benchReset(); };
      $('#gwUndo', host).onclick = () => { steps.pop(); sel = null; open = null; render(); };
      $('#gwReset', host).onclick = () => { steps = []; sel = null; open = null; render(); };
      host.addEventListener('click', (ev) => {
        const y = ev.target.closest('[data-ans]'); if (y) { answer(y.dataset.ans === 'yes'); return; }
        const q = ev.target.closest('[data-q]'); if (q) { sel = q.dataset.q; open = null; render(); return; }
        const g = ev.target.closest('[data-group]'); if (g) { open = open === g.dataset.group ? null : g.dataset.group; renderSplit(); return; }
      });
    }
    const qByKey = (key, cands) => key.startsWith('name:') ? G.nameQ(key.slice(5)) : G.QUESTIONS.find((q) => q.key === key);
    function answer(yes) { if (!last || !last.q) return; steps.push({ q: last.q, yes }); sel = null; open = null; render(); }

    function compute() {
      const cands = remaining(steps.length), opts = G.options(cands).map((q) => G.split(q, cands));
      opts.sort((a, b) => b.bits - a.bits);
      let q = null;
      if (cands.length > 1) {
        if (sel) q = qByKey(sel, cands);
        if (!q || !G.split(q, cands).yes && !G.split(q, cands).no) q = G.choose(strat, cands, G.rng(steps.length + 3));
      }
      return { cands, opts, q, an: q ? G.split(q, cands) : null };
    }

    function renderGrid(c) {
      const set = new Set(c.cands.map((x) => x.name)), preview = c.q && c.cands.length > 1;
      $('#gwGrid', host).innerHTML = cast().map((ch) => {
        const alive = set.has(ch.name), yes = preview && alive && c.q.test(ch);
        return `<figure class="fcard ${alive ? '' : 'out'} ${preview && alive ? (yes ? 'yes' : 'no') : ''}">${face(ch)}<figcaption>${esc(ch.name)}${preview && alive ? `<b>${yes ? 'yes' : 'no'}</b>` : ''}${alive ? '' : '<span class="x" aria-hidden="true">✕</span>'}</figcaption></figure>`;
      }).join('');
      $('#gwCount', host).textContent = `${c.cands.length} of ${cast().length} left`;
      $('#gwHint', host).textContent = c.cands.length === 1 ? '' : preview ? 'Blue = yes, orange = no for the question on the right. Answer it to cross faces out.' : '';
    }
    function renderBest(c) {
      const el = $('#gwBest', host);
      if (c.cands.length === 1) { el.innerHTML = `<h2>Found it</h2><div class="big">${face(c.cands[0]).replace('class="face"', 'class="face lg"')}<div><b class="gwname">${esc(c.cands[0].name)}</b><p class="why" style="margin:4px 0 0">Identified after ${steps.length} ${steps.length === 1 ? 'question' : 'questions'}.</p></div></div>`; return; }
      if (!c.q) { el.innerHTML = '<h2>Next question</h2><p class="hint">No question tells these faces apart. They look identical.</p>'; return; }
      const a = c.an, n = c.cands.length;
      el.innerHTML = `<h2>${sel ? 'Preview' : 'Next question'} · ${esc(G.STRATEGIES[strat].name)}</h2>
        <p class="gwq">${esc(c.q.text)}</p>
        <div class="stats"><div class="stat"><b>${n}</b><span>faces left</span></div><div class="stat"><b>${a.bits.toFixed(2)}</b><span>bits (1.00 is perfect)</span></div><div class="stat"><b>${a.yes} / ${a.no}</b><span>if yes / if no</span></div></div>
        <div class="actions" style="margin-top:12px"><button class="primary" data-ans="yes">Yes</button><button class="primary alt2" data-ans="no">No</button></div>
        <p class="why">${esc(G.STRATEGIES[strat].note)} A yes keeps ${a.yes} of ${n} faces, a no keeps ${a.no}. You need at least ${Math.ceil(log2(n))} more questions in the worst case.</p>`;
    }
    function renderSplit(c) {
      c = c || last; const el = $('#gwSplit', host);
      if (!c || !c.q || c.cands.length < 2) { el.innerHTML = '<h2>Split view</h2><p class="hint">Nothing to split yet.</p>'; return; }
      const a = c.an, n = c.cands.length, yes = c.cands.filter((x) => c.q.test(x)), no = c.cands.filter((x) => !c.q.test(x));
      const names = (l) => `<p class="wlist">${l.map((x) => esc(x.name)).join(' · ')}</p>`;
      const groups = [{ id: 'yes', x: a.yes, colour: 'var(--s1)', plain: 'Yes', label: 'Yes', body: names(yes) + '<div class="actions"><button class="primary" data-ans="yes">Apply: the answer was yes</button></div>' },
        { id: 'no', x: a.no, colour: 'var(--s2)', plain: 'No', label: 'No', body: names(no) + '<div class="actions"><button class="primary" data-ans="no">Apply: the answer was no</button></div>' }].filter((g) => g.x);
      el.innerHTML = K.splitHtml({ title: 'Split view', hint: `The question “${esc(c.q.text)}” sorts the ${n} faces into two groups. ${a.bits.toFixed(2)} bits. Open a group to see who is in it.`, n, per: 1, unit: ['face', 'faces'], groups, openId: open, legend: 'Each dot is one face.' });
      el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
    }
    function renderQs(c) {
      const el = $('#gwQs', host);
      if (c.cands.length < 2) { el.innerHTML = '<p class="hint">Nothing left to ask.</p>'; return; }
      const list = c.opts.filter((o) => !o.q.isName).concat(c.opts.filter((o) => o.q.isName).slice(0, 1));
      el.innerHTML = list.map((o) => `<button class="gwqrow ${c.q && o.q.key === c.q.key ? 'on' : ''}" data-q="${esc(o.q.key)}" aria-label="${esc(o.q.text)} ${o.bits.toFixed(2)} bits">
        <span class="gwt">${esc(o.q.text)}</span><span class="fbar"><i style="width:${Math.max(2, o.bits * 100)}%"></i></span><span class="fn">${o.bits.toFixed(2)}b · ${o.yes}/${o.no}</span></button>`).join('')
        + `<p class="hint">Asking about a name (“Is it Ada?”) splits ${c.cands.length} faces into 1 and ${c.cands.length - 1}: only ${(c.opts.find((o) => o.q.isName) || { bits: 0 }).bits.toFixed(2)} bits.</p>`;
    }
    function renderFunnel(c) {
      const T = log2(cast().length), rows = [{ label: 'Start', frac: 1, text: `${cast().length} faces`, kind: 'start' }];
      steps.forEach((s, i) => { const n = remaining(i + 1).length; rows.push({ label: `${s.q.text.replace(/\?$/, '')} · ${s.yes ? 'yes' : 'no'}`, frac: log2(n) / T, text: `${n} face${n === 1 ? '' : 's'}`, kind: s.yes ? 'hit' : 'miss', current: i === steps.length - 1, aria: `${s.q.text} ${s.yes ? 'yes' : 'no'}: ${n} faces left` }); });
      if (c.q && c.cands.length > 1) { const a = c.an, e = (a.yes * a.yes + a.no * a.no) / c.cands.length; rows.push({ label: 'If you ask the suggestion', frac: log2(e) / T, text: `≈ ${e.toFixed(1)} faces`, kind: 'ghost', ghost: true }); }
      K.funnel($('#gwFunnel', host), rows, (k) => { if (k < rows.length - 1) { steps = steps.slice(0, k); sel = null; open = null; render(); } });
    }
    function render() {
      const c = compute(); last = c;
      $('#gwUndo', host).disabled = !steps.length;
      renderGrid(c); renderBest(c); renderSplit(c); renderQs(c); renderFunnel(c);
    }
    let benchReset = null;
    return { init() { host = $('#page-gw'); build(); render(); }, onShow() {}, setBenchReset(f) { benchReset = f; } };
  })();

  const Bench = (function () {
    let kit = null, host;
    const cfg = () => ({
      host, id: 'gwb', title: 'Questions to find the face, by strategy', unit: 'questions', secretName: 'face',
      intro: 'Every face was the hidden one equally often (random strategies were played five times each). The chart shows the share of games solved within a number of questions. Nobody can beat log₂(faces) on average.',
      strategies: GSER, xmax: () => cast().length - 1, rand: G.rng,
      precomputed: () => null,
      secrets: () => { const out = []; for (let r = 0; r < 5; r++) cast().forEach((c) => out.push(c)); return out; },
      describe: () => `${cast().length} faces, ${G.QUESTIONS.length} look questions. The best possible average is ${Math.log2(cast().length).toFixed(2)} questions.`,
      newSecret: (r) => cast()[Math.floor(r() * cast().length)],
      play: (sec, k, r) => G.playGame(sec, k, cast(), r),
      secretHtml: (s) => `<span class="gwsecret">The hidden face is a secret until a strategy finds it.</span>`,
      lane: (res, t, secret) => {
        const left = t ? res.rows[t - 1].names : cast().map((c) => c.name), set = new Set(left);
        return `<div class="gwmini">${cast().map((c) => `<i class="${set.has(c.name) ? 'in' : 'out'} ${t && t >= res.rows.length && c === secret ? 'target' : ''}" title="${esc(c.name)}"></i>`).join('')}</div>
          <p class="hint" style="margin:6px 0 0">${t ? esc(res.rows[t - 1].text) + ' <b>' + (res.rows[t - 1].yes ? 'Yes' : 'No') + '</b> · ' + left.length + ' left' : 'Waiting'}</p>`;
      },
    });
    return { init() { host = $('#page-gwbench'); kit = K.bench(cfg()); Lab.setBenchReset(() => kit.reset()); }, onShow() { kit.show(); if (!kit.hasResult()) kit.auto(); } };
  })();

  window.GuessWhoPage = { Lab, Bench, init() { Lab.init(); Bench.init(); } };
})();
