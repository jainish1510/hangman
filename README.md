# Split Lab

Game solvers that work by splitting what is still possible. Each guess sorts the possible answers into groups by what the game would reply, and the solver keeps only the group you land in. Static site, no build step: open `index.html` (or serve the folder).

## Games

**Hangman** (`#hangman`)
- Solver lab: word tiles, letter heatmap, split view, shrinking funnel, position map.
- Strategy bench: win rate by strategy, your own letter order, strategy race.
- The math: hit chance, splits and bits with live examples.

**Wordle** (`#wordle`): type guesses, tap tiles to set the colours, get the word that splits the remaining answers best (strategies: random, common letters, best possible word, most information). **Mastermind** (`#mastermind`): 3–5 pegs, 3–8 colours, with worst-case, expected-size and information strategies. **Guess Who** (`#guesswho`): 8–24 made-up faces; ask the yes/no question that splits them closest to half. Each has a Solver page and a Strategy bench (win-rate chart and race), built from `js/kit.js`. `node scripts/simulate-games.js` rebuilds `data/wd-sim.js` and `data/mm-sim.js`.

**Battleship** (`#battleship`)
- Solver: tap shots on a 10x10 board (miss / hit / sunk ship). Live probability heatmap, suggested shot, split view of what a shot would tell you, funnel of bits learned.
- Strategy bench: shots-to-win chart for 5 strategies and a side-by-side race on one hidden fleet.
- How it works: exact placement counts and why chasing information backfires when every shot counts.

To add a game: write an engine in `js/<game>.js` (UMD, with tests in `test/`), a UI file, add its pages to the `GAMES` table in `js/main.js`, and a button in the `.games` nav in `index.html`.

## Commands

```bash
npm install                                  # dev only: word list package
npm run build:words                          # data/words-*.js (SCOWL via wordlist-english)
PER_LENGTH=500 node scripts/simulate.js      # data/sim.js (hangman)
GAMES=400 node scripts/simulate-battleship.js  # data/bs-sim.js (battleship)
npm test
```

## Notes on the numbers

- Hangman: secret words come from the common word list and the solver knows that list; every strategy plays the same secrets.
- Battleship: board 5×5 to 14×14 and your own fleet (up to 8 ships, each 1 or 2 squares wide and as long as you set, presets included; classic is 5, 4, 3, 3, 2 on 10×10). Probabilities are estimated from about 1,500 sampled fleets that agree with your reports (the sampler favours covering known hits, so treat them as estimates). The precomputed strategy chart covers the classic setup (same 400 hidden fleets for every strategy); other setups run a quick simulation in your browser.
