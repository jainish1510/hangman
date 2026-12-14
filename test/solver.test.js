const test = require('node:test');
const assert = require('node:assert');
const S = require('../js/solver.js');

const W = ['cat', 'car', 'cot', 'bat', 'dog', 'coc', 'tat', 'rat', 'tar', 'cats'];
const st = (pattern, wrong = []) => ({ length: pattern.length, pattern, wrong });

test('keeps only the right length', () => {
  assert.deepStrictEqual(S.filterWords(W, st([null, null, null, null])), ['cats']);
});

test('removes words with wrong letters', () => {
  const r = S.filterWords(W, st([null, null, null], ['c', 'd']));
  assert.deepStrictEqual(r, ['bat', 'tat', 'rat', 'tar']);
});

test('matches revealed positions', () => {
  const r = S.filterWords(W, st(['c', null, null]));
  assert.ok(r.every((w) => w[0] === 'c'));
});

test('a revealed letter cannot also hide in a blank', () => {
  // c _ _ : "coc" has another c in a blank, so it is out.
  const r = S.filterWords(W, st(['c', null, null]));
  assert.ok(!r.includes('coc'));
  // t revealed at the end of "tat": the first t is in a blank, so "tat" is out.
  const r2 = S.filterWords(W, st([null, null, 't']));
  assert.ok(r2.includes('cat') && !r2.includes('tat'));
});

test('masks and splits group by position, including nowhere', () => {
  assert.strictEqual(S.maskOf('tat', 't'), 0b101);
  assert.strictEqual(S.maskOf('dog', 't'), 0);
  const cands = ['cat', 'bat', 'dog', 'tat'];
  const g = S.split(cands, 'a');
  assert.deepStrictEqual(g.map((x) => [x.mask, x.count]), [[2, 3], [0, 1]]);
});

test('analyze: hit chance and bits', () => {
  const cands = ['cat', 'bat', 'dog', 'cow'];
  const an = S.analyze(cands, st([null, null, null]));
  assert.strictEqual(an.a.hit, 0.5);
  assert.strictEqual(an.a.bits, 1);        // 50/50 split = 1 bit
  assert.strictEqual(an.z.bits, 0);        // never appears = no information
  assert.strictEqual(an.c.groups, 2);
  assert.ok(!('c' in S.analyze(cands, st(['c', null, null]))));
});

test('strategies pick differently', () => {
  const cands = ['aab', 'abb', 'bab', 'bba', 'zzz'];
  const an = S.analyze(cands, st([null, null, null]));
  assert.strictEqual(S.rank(an, 'safe')[0].hit, Math.max(...Object.values(an).map((e) => e.hit)));
  assert.strictEqual(S.rank(an, 'fixed')[0].letter, 'e'); // first in the standard order, even if it can't hit
});

test('applyGroup reveals letters or records a miss', () => {
  const s = st([null, null, null]);
  assert.deepStrictEqual(S.applyGroup(s, 't', 0b101).pattern, ['t', null, 't']);
  assert.deepStrictEqual(S.applyGroup(s, 'q', 0).wrong, ['q']);
});
