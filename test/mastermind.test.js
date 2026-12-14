const test = require('node:test');
const assert = require('node:assert');
const M = require('../js/mastermind.js');

test('feedback follows the real rules, including repeated colours', () => {
  M.configure(4, 6);
  assert.deepStrictEqual(M.feedback([0, 1, 2, 3], [0, 1, 2, 3]), { b: 4, w: 0, i: M.outIndex(4, 0) });
  const f = (g, c) => { const r = M.feedback(g, c); return [r.b, r.w]; };
  assert.deepStrictEqual(f([0, 0, 1, 1], [1, 1, 0, 0]), [0, 4]);
  assert.deepStrictEqual(f([0, 0, 0, 0], [0, 1, 2, 3]), [1, 0]);   // one right colour, no extra whites
  assert.deepStrictEqual(f([0, 1, 1, 2], [1, 0, 3, 3]), [0, 2]);
  assert.deepStrictEqual(f([0, 0, 1, 2], [0, 1, 0, 3]), [1, 2]);
  assert.deepStrictEqual(f([5, 5, 5, 5], [0, 1, 2, 3]), [0, 0]);
});
test('feedback is symmetric and all codes are listed once', () => {
  M.configure(4, 6);
  assert.strictEqual(M.CODES.length, 1296);
  assert.strictEqual(new Set(M.CODES.map((c) => c.join(''))).size, 1296);
  const r = M.rng(2);
  for (let t = 0; t < 500; t++) {
    const a = M.CODES[Math.floor(r() * 1296)], b = M.CODES[Math.floor(r() * 1296)];
    const x = M.feedback(a, b), y = M.feedback(b, a);
    assert.strictEqual(x.b, y.b); assert.strictEqual(x.w, y.w);
  }
  // 14 reachable answers in 4-peg mastermind (15 combinations minus the impossible 3 black 1 white)
  const seen = new Set(); for (const c of M.CODES) seen.add(M.feedback([0, 0, 1, 2], c).i);
  assert.ok(seen.size <= 14);
});
test('worst-case strategy solves every code of 4 pegs 6 colours within 5 guesses (Knuth)', () => {
  M.configure(4, 6);
  const memo = new Map(); let worst = 0, tot = 0;
  for (const code of M.CODES) { const g = M.playGame(code, 'worst', M.rng(1), memo, 10); assert.ok(g.solved); worst = Math.max(worst, g.count); tot += g.count; }
  assert.ok(worst <= 5, 'worst ' + worst);
  assert.ok(tot / 1296 < 4.5, 'mean ' + tot / 1296);
});
test('other strategies solve everything, other board sizes work', () => {
  M.configure(3, 5);
  const memo = new Map(), r = M.rng(4);
  for (const s of Object.keys(M.STRATEGIES)) for (const code of M.CODES.filter((_, i) => i % 7 === 0)) {
    const g = M.playGame(code, s, r, memo, 12); assert.ok(g.solved, s);
    assert.deepStrictEqual(g.rows[g.rows.length - 1].code, code);
  }
  M.configure(5, 6);   // 7776 codes: sampled pools
  const g = M.playGame([1, 2, 3, 4, 5], 'info', M.rng(1), new Map(), 12); assert.ok(g.solved && g.count <= 8);
  M.configure(4, 6);
});
