# Blank Theory

A hangman solver lab. Enter the blanks and wrong letters from your game; it recommends the next letter and shows why.

- **Solver lab**: word tiles, letter heatmap, split view, shrinking funnel and position map.
- **Strategy bench**: win rates for four strategies (plus your own letter order) and a side-by-side race.
- **The math**: hit chance, splits and bits, with live worked examples.

Static site, no build step: open `index.html` (or serve the folder).

```bash
npm install            # dev only: word list package
npm run build:words    # regenerate data/words-*.js (SCOWL via wordlist-english)
PER_LENGTH=500 node scripts/simulate.js   # regenerate data/sim.js
npm test
```

Simulation assumption: secret words are drawn from the common word list (SCOWL levels 10/20/35) and the solver knows that list. Every strategy plays the same secret words.
