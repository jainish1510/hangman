const test = require('node:test');
const assert = require('node:assert');
global.window = {}; require('../data/words-common.js');
const W = require('../js/wordle.js'), Q = require('../js/quordle.js');
const words = global.window.WORDS_COMMON.split(' ').filter((w) => w.length === 5);

test('every strategy solves all four boards, and rows replay correctly', () => {
  const r = W.rng(2), memo = new Map();
  for (let g = 0; g < 4; g++) {
    const secrets = [0, 1, 2, 3].map(() => words[Math.floor(r() * words.length)]);
    for (const s of Object.keys(Q.STRATEGIES)) {
      const res = Q.playGame(secrets, s, words, words, W.rng(g + 5), memo, 14);
      assert.ok(res.solved, s);
      res.rows.forEach((row) => secrets.forEach((sec, i) => assert.strictEqual(row.pats[i], W.pattern(row.word, sec))));
      const last = res.rows[res.rows.length - 1];
      assert.ok(last.solved.every((x) => x > 0));
      assert.strictEqual(res.count, res.rows.length);
    }
  }
});
test('joint information beats random on average, and needs at least 4 guesses', () => {
  const r = W.rng(7), memo = new Map(), tot = { random: 0, joint: 0 }; const n = 8;
  for (let g = 0; g < n; g++) {
    const secrets = [0, 1, 2, 3].map(() => words[Math.floor(r() * words.length)]);
    for (const s of Object.keys(tot)) { const res = Q.playGame(secrets, s, words, words, W.rng(g), memo, 20); assert.ok(res.count >= 4); tot[s] += res.count; }
  }
  assert.ok(tot.joint < tot.random, JSON.stringify(tot));
});
