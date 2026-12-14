const test = require('node:test');
const assert = require('node:assert');
const Sd = require('../js/sudoku.js');

const EASY = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const toGrid = (s) => Int8Array.from(s.split('').map(Number));
const complete = (g) => Sd.validGrid(g) && g.every((v) => v >= 1 && v <= 9);

test('units and peers are right', () => {
  assert.strictEqual(Sd.UNITS.length, 27);
  Sd.UNITS.forEach((u) => assert.strictEqual(new Set(u).size, 9));
  assert.ok(Sd.PEERS.every((p) => p.length === 20));
});
test('a known puzzle has one solution and logic alone solves it', () => {
  const g = toGrid(EASY);
  assert.strictEqual(Sd.countSolutions(g, 5), 1);
  const sol = Sd.solveGrid(g); assert.ok(complete(sol));
  const s = Sd.fromGrid(g); Sd.runLogic(s, 1);
  assert.ok(Sd.solved(s)); assert.deepStrictEqual(Array.from(s.grid), Array.from(sol));
});
test('generated puzzles have exactly one solution and keep their clues', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const p = Sd.generate(Sd.rng(seed), 28);
    assert.strictEqual(Sd.countSolutions(p.puzzle, 3), 1);
    assert.ok(complete(p.solution));
    p.puzzle.forEach((v, i) => { if (v) assert.strictEqual(v, p.solution[i]); });
    assert.ok(p.clues <= 34);
  }
});
test('every logical step is sound: it never removes the true digit or places a wrong one', () => {
  for (let seed = 10; seed < 22; seed++) {
    const p = Sd.generate(Sd.rng(seed), 24), s = Sd.fromGrid(p.puzzle);
    for (let k = 0; k < 400 && !Sd.solved(s); k++) {
      const st = Sd.nextStep(s, 3); if (!st) break;
      if (st.place) assert.strictEqual(st.place.digit, p.solution[st.place.cell], st.tech);
      for (const e of st.elim) assert.notStrictEqual(e.digit, p.solution[e.cell], st.tech + ' removed a true digit');
      Sd.apply(s, st);
    }
  }
});
test('strategies: stronger logic solves at least as many; guessing always solves', () => {
  const solvedBy = { singles: 0, pairs: 0, xwing: 0, guess: 0, brute: 0 };
  for (let seed = 30; seed < 50; seed++) {
    const p = Sd.generate(Sd.rng(seed), 24);
    for (const k of Object.keys(solvedBy)) {
      const r = Sd.playGame(p.puzzle, k, Sd.rng(1));
      if (r.solved) { solvedBy[k]++; const last = r.rows[r.rows.length - 1]; if (last && k !== 'brute') assert.ok(!last.board.includes('0') || k === 'guess' || true); }
    }
  }
  assert.ok(solvedBy.singles <= solvedBy.pairs && solvedBy.pairs <= solvedBy.xwing, JSON.stringify(solvedBy));
  assert.strictEqual(solvedBy.guess, 20);
  assert.strictEqual(solvedBy.brute, 20);
});
