# Split Lab

Game solvers that work by splitting what is still possible. Each guess sorts the possible answers into groups by what the game would reply, and the solver keeps only the group you land in. Static site, no build step: open `index.html` (or serve the folder).

## Games

**Hangman** (`#hangman`)
- Solver lab: word tiles, letter heatmap, split view, shrinking funnel, position map.
- Strategy bench: win rate by strategy, your own letter order, strategy race.
- The math: hit chance, splits and bits with live examples.

**Wordle** (`#wordle`): type guesses, tap tiles to set the colours, get the word that splits the remaining answers best (strategies: random, common letters, best possible word, most information). **Mastermind** (`#mastermind`): 3–5 pegs, 3–8 colours, with worst-case, expected-size and information strategies. **Minesweeper** (`#minesweeper`): exact mine odds for every square (all mine layouts are counted), the safest click, a split view of what a click would show, and a funnel of how many layouts remain. Practice on a hidden board or enter a real game's numbers. `node scripts/simulate-games.js` rebuilds `data/wd-sim.js`, `data/mm-sim.js` and `data/ms-sim.js`. Each game has a Solver page and a Strategy bench built from `js/kit.js`.

To add a game: write an engine in `js/<game>.js` (UMD, with tests in `test/`), a UI file, add its pages to the `GAMES` table in `js/main.js`, and a button in the `.games` nav in `index.html`.

## Commands

```bash
npm install                                  # dev only: word list package
npm run build:words                          # data/words-*.js (SCOWL via wordlist-english)
PER_LENGTH=500 node scripts/simulate.js      # data/sim.js (hangman)
node scripts/simulate-games.js               # data/wd-sim.js, mm-sim.js, ms-sim.js
npm test
```

## Notes on the numbers

- Hangman: secret words come from the common word list and the solver knows that list; every strategy plays the same secrets.
- Minesweeper: odds are exact (a count of every mine layout that fits the numbers); the strategy chart uses 600 Beginner boards with the same first click for every strategy. Wordle and Mastermind use the same fixed secrets for every strategy; Mastermind covers all 1,296 codes.
