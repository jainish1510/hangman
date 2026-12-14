const test = require('node:test');
const assert = require('node:assert');
const S = require('../js/minesweeper.js');

// brute force: every placement of M mines (on hidden cells) that matches the revealed numbers
function brute(state) {
  const hidden = []; for (let i = 0; i < S.N; i++) if (state.cells[i] < 0) hidden.push(i);
  const layouts = [];
  const rec = (i, left, cur) => {
    if (left === 0) { const m = new Uint8Array(S.N); cur.forEach((c) => (m[c] = 1)); if (consistent(m, state)) layouts.push(m); return; }
    if (hidden.length - i < left) return;
    cur.push(hidden[i]); rec(i + 1, left - 1, cur); cur.pop(); rec(i + 1, left, cur);
  };
  rec(0, S.M, []);
  return layouts;
}
function consistent(m, state) {
  for (let r = 0; r < S.N; r++) if (state.cells[r] >= 0 && S.countAround(m, r) !== state.cells[r]) return false;
  return true;
}
function play(w, h, mines, seed, steps) {
  S.configure(w, h, mines);
  const r = S.rng(seed), sec = S.newSecret(r), st = S.newState();
  S.reveal(sec.mines, st, sec.first);
  for (let k = 0; k < steps; k++) { const hid = []; for (let i = 0; i < S.N; i++) if (st.cells[i] < 0 && !sec.mines[i]) hid.push(i); if (!hid.length) break; S.reveal(sec.mines, st, hid[Math.floor(r() * hid.length)]); }
  return { st, sec };
}

test('exact probabilities match brute force on small boards', () => {
  for (const [w, h, m, seed, steps] of [[4, 4, 3, 1, 1], [5, 4, 4, 2, 0], [4, 5, 5, 3, 2], [5, 5, 5, 7, 1], [6, 4, 6, 9, 1]]) {
    const { st } = play(w, h, m, seed, steps);
    const an = S.analyze(st), all = brute(st);
    assert.ok(Math.abs(an.Z - all.length) < 1e-6 * all.length, `${w}x${h}: Z ${an.Z} vs ${all.length}`);
    for (let i = 0; i < S.N; i++) if (st.cells[i] < 0) {
      const p = all.reduce((a, l) => a + l[i], 0) / all.length;
      assert.ok(Math.abs(an.probs[i] - p) < 1e-9, `${w}x${h} cell ${i}: ${an.probs[i]} vs ${p}`);
    }
    assert.ok(Math.abs(an.bits - Math.log2(all.length)) < 1e-9);
  }
  S.configure();
});
test('an empty board has C(N, M) arrangements', () => {
  S.configure(9, 9, 10);
  const an = S.analyze(S.newState());
  assert.ok(Math.abs(an.Z / S.choose(81, 10) - 1) < 1e-9);
  assert.ok(Math.abs(an.probs[0] - 10 / 81) < 1e-9);
});
test('certain cells are never wrong and samples agree with the numbers', () => {
  S.configure(9, 9, 10);
  for (let seed = 1; seed <= 12; seed++) {
    const { st, sec } = play(9, 9, 10, seed, 3);
    const an = S.analyze(st);
    for (const c of an.safe) assert.strictEqual(sec.mines[c], 0);
    for (const c of an.mines) assert.strictEqual(sec.mines[c], 1);
    if (an.canSample) for (const l of an.sample(40, S.rng(seed))) {
      assert.ok(consistent(l, st)); assert.strictEqual(l.reduce((a, b) => a + b, 0), 10);
      for (let i = 0; i < S.N; i++) if (st.cells[i] >= 0) assert.strictEqual(l[i], 0);
    }
  }
});
test('sampled mine frequencies follow the exact odds', () => {
  const { st } = play(5, 5, 5, 4, 1);
  const an = S.analyze(st), ls = an.sample(6000, S.rng(1)), freq = new Float64Array(S.N);
  ls.forEach((l) => l.forEach((v, i) => (freq[i] += v / ls.length)));
  for (let i = 0; i < S.N; i++) if (st.cells[i] < 0) assert.ok(Math.abs(freq[i] - an.probs[i]) < 0.03, `${i}: ${freq[i]} vs ${an.probs[i]}`);
  S.configure();
});
test('contradictory numbers are reported', () => {
  S.configure(5, 5, 3);
  const st = S.newState(); st.cells[0] = 5;     // a corner has only 3 neighbours
  assert.ok(S.analyze(st).impossible);
  S.configure();
});
test('games: first click is safe, flood fill is right, exact strategies beat random', () => {
  S.configure(9, 9, 10);
  const r = S.rng(11);
  for (let t = 0; t < 30; t++) { const sec = S.newSecret(r); assert.strictEqual(sec.mines[sec.first], 0); assert.strictEqual(sec.mines.reduce((a, b) => a + b, 0), 10); }
  const wins = {};
  for (const s of Object.keys(S.STRATEGIES)) {
    wins[s] = 0;
    for (let g = 0; g < 40; g++) { const sec = S.newSecret(S.rng(500 + g)); const res = S.playGame(sec, s, S.rng(g + 1)); if (res.solved) wins[s]++; }
  }
  assert.ok(wins.safest > wins.random + 15, JSON.stringify(wins));
  assert.ok(wins.safest >= wins.local, JSON.stringify(wins));
});
