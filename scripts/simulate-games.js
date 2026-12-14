// Plays Wordle and Mastermind with every strategy and saves data/wd-sim.js and data/mm-sim.js.
// Every strategy plays the SAME secrets, so the comparison is paired.
const fs = require('fs');
const path = require('path');
global.window = {};
require('../data/words-common.js');
const W = require('../js/wordle.js');
const M = require('../js/mastermind.js');
const write = (name, v, g) => fs.writeFileSync(path.join(__dirname, '..', 'data', name), `window.${g}=${JSON.stringify(v)};\n`);

// --- Wordle: 400 random answers from the common 5-letter words
{
  const words = window.WORDS_COMMON.split(' ').filter((w) => w.length === 5);
  const GAMES = +process.env.WGAMES || 400, XMAX = 8, r = W.rng(20261215);
  const secrets = Array.from({ length: GAMES }, () => words[Math.floor(r() * words.length)]);
  const counts = {}, sums = {}, memo = new Map(), t0 = Date.now();
  for (const s of Object.keys(W.STRATEGIES)) {
    counts[s] = new Array(XMAX + 2).fill(0); sums[s] = 0;
    secrets.forEach((sec, i) => { const g = W.playGame(sec, s, words, words, W.rng(i + 1), memo, 12); counts[s][Math.min(g.count, XMAX + 1)]++; sums[s] += g.count; });
    console.log('wordle', s, ((counts[s].reduce((a, c, k) => a + c * k, 0)) / GAMES).toFixed(2), (Date.now() - t0) / 1000 + 's');
  }
  write('wd-sim.js', { games: GAMES, xmax: XMAX, counts, sums, words: words.length, source: 'precomputed' }, 'WD_SIM');
}
// --- Mastermind: every one of the 1,296 codes (4 pegs, 6 colours)
{
  M.configure(4, 6);
  const XMAX = 8, counts = {}, sums = {}, memo = new Map(), t0 = Date.now();
  for (const s of Object.keys(M.STRATEGIES)) {
    counts[s] = new Array(XMAX + 2).fill(0); sums[s] = 0;
    M.CODES.forEach((code, i) => { const g = M.playGame(code, s, M.rng(i + 1), memo, 14); counts[s][Math.min(g.count, XMAX + 1)]++; sums[s] += g.count; });
    console.log('mastermind', s, ((counts[s].reduce((a, c, k) => a + c * k, 0)) / 1296).toFixed(3), (Date.now() - t0) / 1000 + 's');
  }
  write('mm-sim.js', { games: 1296, xmax: XMAX, counts, sums, pegs: 4, colours: 6, source: 'every possible code' }, 'MM_SIM');
}
// --- Minesweeper: beginner board (9x9, 10 mines), the same secrets for every strategy
{
  const S = require('../js/minesweeper.js');
  S.configure(9, 9, 10);
  const GAMES = +process.env.MGAMES || 600, XMAX = 6, r = S.rng(20261216);
  const secrets = Array.from({ length: GAMES }, () => S.newSecret(r));
  const counts = {}, wins = {}, t0 = Date.now();
  for (const s of Object.keys(S.STRATEGIES)) {
    counts[s] = new Array(XMAX + 2).fill(0); wins[s] = 0;
    secrets.forEach((sec, i) => { const g = S.playGame(sec, s, S.rng(i + 1)); counts[s][Math.min(g.count, XMAX + 1)]++; if (g.solved) wins[s]++; });
    console.log('minesweeper', s, 'win rate', (wins[s] / GAMES).toFixed(3), (Date.now() - t0) / 1000 + 's');
  }
  write('ms-sim.js', { games: GAMES, xmin: 0, xmax: XMAX, counts, wins, source: 'precomputed, beginner board' }, 'MS_SIM');
}
