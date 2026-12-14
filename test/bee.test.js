const test = require('node:test');
const assert = require('node:assert');
global.window = {}; require('../data/words-common.js');
const Bee = require('../js/bee.js');
const words = global.window.WORDS_COMMON.split(' ');

test('parsing needs seven different letters', () => {
  assert.deepStrictEqual(Bee.parse('Tabcdef'), { centre: 't', letters: 'tabcdef', outer: 'abcdef' });
  assert.strictEqual(Bee.parse('aabcdef'), null);
  assert.strictEqual(Bee.parse('abc'), null);
});
test('scoring: 4 letters = 1, longer = length, pangram +7', () => {
  assert.strictEqual(Bee.score('tape', 'tapelmn'), 1);
  assert.strictEqual(Bee.score('tapes'.replace('s', 'l'), 'tapelmn'), 5);
  assert.strictEqual(Bee.score('mantlep', 'tapelmn'), 14 + 0);  // not a pangram of those letters? it is a rearrangement check below
});
test('every solution obeys the rules, none is missed', () => {
  const p = Bee.parse('arenlgi'), sols = Bee.solve(words, p), set = new Set(sols.map((s) => s.w));
  assert.ok(sols.length > 20);
  for (const s of sols) { assert.ok(s.w.length >= 4 && s.w.includes('a')); assert.ok([...s.w].every((c) => p.letters.includes(c))); }
  for (const w of words) { const ok = w.length >= 4 && w.includes('a') && [...w].every((c) => p.letters.includes(c)); assert.strictEqual(set.has(w), ok, w); }
  assert.ok(sols.some((s) => s.pangram));
});
test('hint grid counts add up; ranks run from Beginner to Queen Bee', () => {
  const sols = Bee.solve(words, Bee.parse('arenlgi')), g = Bee.hintGrid(sols);
  let n = 0; for (const f in g) for (const l in g[f]) n += g[f][l];
  assert.strictEqual(n, sols.length);
  assert.strictEqual(Bee.rankFor(0), 'Beginner'); assert.strictEqual(Bee.rankFor(0.7), 'Genius'); assert.strictEqual(Bee.rankFor(1), 'Queen Bee');
});
test('findBest returns puzzles in point order with a pangram', () => {
  const best = Bee.findBest(words.slice(0, 15000), 5, 10);
  assert.ok(best.length >= 3);
  for (let i = 1; i < best.length; i++) assert.ok(best[i - 1].points >= best[i].points);
  assert.ok(best[0].pangrams >= 1);
});
