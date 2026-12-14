// Builds data/words-common.js and data/words-full.js from the wordlist-english package (SCOWL).
// common = frequency levels 10, 20, 35 (everyday words)
// full   = the extra levels 40, 50, 55, 60, 70 (added on top of common; 70 holds rare words such as "boxful")
const fs = require('fs');
const path = require('path');
const w = require('wordlist-english');
const ok = (x) => /^[a-z]{2,15}$/.test(x);
const seen = new Set();
function take(levels) {
  const out = [];
  for (const l of levels) for (const x of w['english/' + l]) if (ok(x) && !seen.has(x)) { seen.add(x); out.push(x); }
  return out;
}
const common = take([10, 20, 35]);
const extra = take([40, 50, 55, 60, 70]);
const dir = path.join(__dirname, '..', 'data');
fs.writeFileSync(path.join(dir, 'words-common.js'), 'window.WORDS_COMMON="' + common.join(' ') + '";\n');
fs.writeFileSync(path.join(dir, 'words-full.js'), 'window.WORDS_EXTRA="' + extra.join(' ') + '";\n');
console.log('common', common.length, 'extra', extra.length);
