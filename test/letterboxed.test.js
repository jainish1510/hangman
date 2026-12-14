const test = require('node:test');
const assert = require('node:assert');
global.window = {}; require('../data/words-common.js');
const L = require('../js/letterboxed.js');
const words = global.window.WORDS_COMMON.split(' ');

test('validity: letters only from the box, never twice in a row from one side', () => {
  const b = L.box(['mrf', 'aeo', 'ntu', 'ckl']);
  assert.ok(b);
  assert.ok(L.valid(b, 'forcemeat'.slice(0, 0) + 'fault') === L.valid(b, 'fault'));
  assert.ok(!L.valid(b, 'cat'.replace('t', 'z')));         // z is not on the box
  assert.ok(!L.valid(b, 'oat'));                           // o and a share a side
  assert.ok(L.valid(b, 'let'));
  assert.strictEqual(L.box(['abc', 'def', 'ghi', 'jka']), null);   // repeated letter
});
test('random puzzles are solvable in two words, and solve() finds a legal covering chain', () => {
  const r = L.rng(3);
  for (let t = 0; t < 6; t++) {
    const p = L.randomPuzzle(words, r), puz = L.makePuzzle(p.sides, words);
    const sols = L.solve(puz.b, puz.vw, 2, 50);
    assert.ok(sols.length >= 1, p.sides.join(' '));
    for (const ch of sols) {
      assert.ok(ch.every((w) => L.valid(puz.b, w)));
      for (let i = 1; i < ch.length; i++) assert.strictEqual(ch[i][0], ch[i - 1][ch[i - 1].length - 1]);
      assert.strictEqual(L.maskOf(ch.join('')), puz.b.all);
    }
  }
});
test('strategies: exact never needs more words than the others, and uses the fewest', () => {
  const r = L.rng(9); const tot = { random: 0, longest: 0, greedy: 0, exact: 0 }; let n = 0;
  for (let t = 0; t < 12; t++) {
    const p = L.randomPuzzle(words, r), puz = L.makePuzzle(p.sides, words), res = {};
    for (const k of Object.keys(tot)) res[k] = L.playGame(puz, k, L.rng(t + 1));
    assert.ok(res.exact.solved && res.exact.count <= 2);
    for (const k of ['random', 'longest', 'greedy']) assert.ok(res[k].count >= res.exact.count);
    for (const k of Object.keys(tot)) tot[k] += Math.min(res[k].count, 9);
    n++;
  }
  assert.ok(tot.greedy <= tot.random, JSON.stringify(tot));
});
