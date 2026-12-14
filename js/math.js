// The math page: worked examples that recompute live.
window.MathPage = (function () {
  const S = window.Solver;
  const { $, fmt, pct, U } = window.UI;
  const TOY = ['tree', 'ever', 'tent', 'step', 'lime', 'dust', 'moat', 'bold'];
  const ms = { letter: 'e', p: 0.5, len: 5 };
  const p1 = (x) => (Math.round(x * 1000) / 10).toString() + '%'; // 62.5%, not 63%
  const pat = (l, mask) => Array.from({ length: 4 }, (_, i) => (mask & (1 << i) ? l : '_')).join(' ');
  const hl = (w, l) => [...w].map((c) => (c === l ? `<mark>${c}</mark>` : c)).join('');
  const log2 = (p) => (p > 0 ? Math.log2(p) : 0);
  const H = (p) => -(p * log2(p) + (1 - p) * log2(1 - p));

  function renderToy() {
    const l = ms.letter;
    const letters = [...new Set(TOY.join(''))].sort();
    $('#mPick').innerHTML = letters.map((c) => `<button data-pick="${c}" aria-pressed="${c === l}">${c}</button>`).join('');
    const hits = TOY.filter((w) => w.includes(l));
    $('#mWords').innerHTML = TOY.map((w) => `<span class="mw ${w.includes(l) ? 'hit' : 'miss'}">${hl(w, l)}<small>${w.includes(l) ? '✓' : '✗'}</small></span>`).join('');
    $('#mHit').innerHTML = `${U(l)} is in <b>${hits.length}</b> of <b>${TOY.length}</b> words, so hit chance = ${hits.length}/${TOY.length} = <b>${p1(hits.length / TOY.length)}</b>. A miss has chance ${p1(1 - hits.length / TOY.length)}.`;

    const g = S.split(TOY, l), n = TOY.length;
    $('#mSplit').innerHTML = `<p class="hint">The same eight words, grouped by where <b>${U(l)}</b> lands:</p>` + g.map((x) => `
      <div class="group ${x.mask ? '' : 'miss'}"><div class="ghead static"><span class="gpat">${x.mask ? pat(l, x.mask) : 'no ' + U(l) + ' · miss'}</span><span class="gnum">${x.count} of ${n} · ${p1(x.p)}</span></div>
      <div class="dots" aria-hidden="true">${'<i class="dot"></i>'.repeat(x.count)}</div><div class="words">${x.words.map((w) => `<span>${hl(w, l)}</span>`).join('')}</div></div>`).join('') +
      `<p class="callout">${g.length} groups. Once your game answers, only the words in that one group remain.</p>`;

    let total = 0;
    const rows = g.map((x) => {
      const t = -x.p * log2(x.p); total += t;
      return `<tr><td class="mono">${x.mask ? pat(l, x.mask) : 'no ' + U(l)}</td><td>${x.count}/${n}</td><td>${x.p.toFixed(3)}</td><td>${log2(x.p).toFixed(3)}</td><td>${t.toFixed(3)}</td></tr>`;
    }).join('');
    $('#mBitsTable').innerHTML = `<table class="mtable"><thead><tr><th>Group</th><th>Words</th><th><i>p</i></th><th>log₂ <i>p</i></th><th>−<i>p</i>·log₂ <i>p</i></th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th colspan="4">Total for letter ${U(l)}</th><th>${total.toFixed(3)} bits</th></tr></tfoot></table>
      <p class="hint">With 8 words, the most any guess can give is log₂ 8 = 3 bits (every word in its own group).</p>`;
  }

  // Binary entropy curve with a movable point.
  function drawCurve() {
    const W = Math.max(300, Math.min(520, $('#mCurve').parentElement.clientWidth || 520)), Hh = W < 420 ? 200 : 240, m = { l: 44, r: 16, t: 14, b: 40 };
    $('#mCurve').setAttribute('viewBox', `0 0 ${W} ${Hh}`);
    const x = (p) => m.l + p * (W - m.l - m.r), y = (b) => m.t + (1 - b) * (Hh - m.t - m.b);
    let s = '';
    for (const v of [0, 0.5, 1]) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="axis">${v}</text>`;
    for (const v of [0, 0.25, 0.5, 0.75, 1]) s += `<text x="${x(v)}" y="${Hh - m.b + 18}" text-anchor="middle" class="axis">${v * 100}%</text>`;
    s += `<text x="${(m.l + W - m.r) / 2}" y="${Hh - 4}" text-anchor="middle" class="axtitle">Share of words that contain the letter (hit chance)</text>`;
    s += `<text transform="translate(12 ${(m.t + Hh - m.b) / 2}) rotate(-90)" text-anchor="middle" class="axtitle">Bits</text>`;
    s += `<path d="${Array.from({ length: 101 }, (_, i) => (i ? 'L' : 'M') + x(i / 100).toFixed(1) + ' ' + y(H(i / 100)).toFixed(1)).join('')}" fill="none" stroke="var(--s1)" stroke-width="2.5"/>`;
    const p = ms.p, b = H(p);
    s += `<line x1="${x(p)}" x2="${x(p)}" y1="${y(0)}" y2="${y(b)}" class="cross"/><line x1="${m.l}" x2="${x(p)}" y1="${y(b)}" y2="${y(b)}" class="cross"/>`;
    s += window.UI.marker('circle', x(p), y(b), 12, 'var(--s1)');
    s += `<text x="${Math.min(x(p) + 12, W - 90)}" y="${y(b) - 12}" class="endlabel">${b.toFixed(2)} bits</text>`;
    $('#mCurve').innerHTML = s;
    $('#mpOut').textContent = pct(p);
    $('#mCurveNote').innerHTML = p === 0 || p === 1
      ? `If the letter is in ${p ? 'every word' : 'none of the words'}, the guess tells you nothing: <b>0 bits</b>.`
      : `A ${pct(p)} hit chance means a ${pct(1 - p)} chance of a miss, and the guess is worth <b>${b.toFixed(2)} bits</b>. The most it can give with two groups is 1 bit, at 50/50.`;
  }

  function renderCompare() {
    const L = ms.len;
    $('#m4Out').textContent = L;
    const cands = window.Lab.common.filter((w) => w.length === L);
    const an = S.analyze(cands, { length: L, pattern: Array(L).fill(null), wrong: [] });
    const list = Object.values(an);
    const byHit = list.slice().sort((a, b) => b.hit - a.hit), byBits = list.slice().sort((a, b) => b.bits - a.bits);
    const show = [...new Set([...byHit.slice(0, 5), ...byBits.slice(0, 5)].map((e) => e.letter))].sort((a, b) => an[b].hit - an[a].hit);
    const maxBits = byBits[0].bits;
    const safe = byHit[0], info = byBits[0];
    $('#m4Body').innerHTML = `<table class="mtable cmp"><thead><tr><th>Letter</th><th>Hit chance</th><th>Bits</th></tr></thead><tbody>${show.map((l) => {
      const e = an[l];
      return `<tr><th class="mono">${U(l)}${l === safe.letter ? ' <small>safest</small>' : ''}${l === info.letter ? ' <small>most info</small>' : ''}</th>
        <td><span class="cbar"><i style="width:${e.hit * 100}%"></i></span> ${pct(e.hit)}</td>
        <td><span class="cbar b2"><i style="width:${(e.bits / maxBits) * 100}%"></i></span> ${e.bits.toFixed(2)}</td></tr>`;
    }).join('')}</tbody></table>
      <p class="callout">On the first guess for ${L}-letter words (${fmt(cands.length)} words), the <b>safest</b> letter is <b>${U(safe.letter)}</b> (${pct(safe.hit)} hit chance, ${safe.bits.toFixed(2)} bits). The <b>most informative</b> is <b>${U(info.letter)}</b> (${info.bits.toFixed(2)} bits, ${pct(info.hit)} hit chance).
      ${safe.letter === info.letter ? 'Here they agree. The strategies differ later, when fewer words are left.' : `${U(info.letter)} misses ${pct(1 - info.hit)} of the time against ${pct(1 - safe.hit)} for ${U(safe.letter)}.`}
      The Strategy bench shows what these choices cost over whole games.</p>`;
  }

  function init() {
    $('#mPick').onclick = (e) => { const b = e.target.closest('[data-pick]'); if (b) { ms.letter = b.dataset.pick; renderToy(); } };
    $('#mp').oninput = (e) => { ms.p = +e.target.value / 100; drawCurve(); };
    $('#m4').oninput = (e) => { ms.len = +e.target.value; renderCompare(); };
    window.addEventListener('resize', drawCurve);
    renderToy(); drawCurve(); renderCompare();
  }
  return { init };
})();
