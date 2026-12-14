const test = require('node:test');
const assert = require('node:assert');
global.window = {}; require('../data/words-common.js');
const W = require('../js/wordle.js');
const words = global.window.WORDS_COMMON.split(' ').filter((w) => w.length === 5);

const show = (p) => W.digits(p).map((d) => 'bgy'[d === 0 ? 0 : d === 2 ? 1 : 2]).join('');   // b grey, g green, y yellow
test('pattern: basic and repeated-letter rules', () => {
  assert.strictEqual(show(W.pattern('crane', 'crane')), 'ggggg');
  assert.strictEqual(W.pattern('crane', 'crane'), W.WIN);
  assert.strictEqual(show(W.pattern('speed', 'abide')), 'bbyby');   // only one E can be yellow; D is yellow
  assert.strictEqual(show(W.pattern('speed', 'erase')), 'ybyyb');
  assert.strictEqual(show(W.pattern('allee', 'eagle')), 'yybyg');
  assert.strictEqual(show(W.pattern('llama', 'hello')), 'yybbb');
  assert.strictEqual(show(W.pattern('hello', 'llama')), 'bbyyb');
  assert.strictEqual(show(W.pattern('aaaaa', 'bacon')), 'bgbbb');
  assert.strictEqual(show(W.pattern('lolly', 'hello')), 'byggb');
});
test('pattern is consistent with a brute-force definition', () => {
  const r = W.rng(5);
  for (let t = 0; t < 2000; t++) {
    const g = words[Math.floor(r() * words.length)], a = words[Math.floor(r() * words.length)];
    const d = W.digits(W.pattern(g, a));
    const cnt = {}; for (const ch of a) cnt[ch] = (cnt[ch] || 0) + 1;
    for (let i = 0; i < 5; i++) if (g[i] === a[i]) cnt[g[i]]--;
    for (let i = 0; i < 5; i++) {
      if (g[i] === a[i]) assert.strictEqual(d[i], 2);
      else if (cnt[g[i]] > 0) { assert.strictEqual(d[i], 1); cnt[g[i]]--; } else assert.strictEqual(d[i], 0);
    }
    assert.strictEqual(W.fromDigits(d), W.pattern(g, a));
  }
});
test('the answer always survives its own feedback; split counts add up', () => {
  const secret = words[1234];
  let c = words;
  for (const g of ['crane', 'slout', 'pinky']) c = W.filter(c, [{ word: g, pat: W.pattern(g, secret) }]);
  assert.ok(c.includes(secret));
  const sp = W.split('crane', words);
  assert.strictEqual(sp.counts.reduce((a, b) => a + b, 0), words.length);
  assert.ok(sp.bits > 4 && sp.bits < Math.log2(243) + 0.01);
});
test('every strategy solves a sample of secrets and info beats random', () => {
  const memo = new Map(), r = W.rng(3), mean = {};
  const secrets = Array.from({ length: 25 }, () => words[Math.floor(r() * words.length)]);
  for (const s of Object.keys(W.STRATEGIES)) {
    let tot = 0;
    for (const sec of secrets) {
      const g = W.playGame(sec, s, words, words, W.rng(9), memo, 10);
      assert.ok(g.solved, s + ' failed on ' + sec);
      assert.strictEqual(g.rows[g.rows.length - 1].word, sec);
      tot += g.count;
    }
    mean[s] = tot / secrets.length;
  }
  assert.ok(mean.info < mean.random, JSON.stringify(mean));
  assert.ok(mean.info < 4.6, JSON.stringify(mean));
});
