// Routing for the Split Lab hub. Each game has a few pages; the hash names a page (ASCII, no slashes).
(function () {
  const { $, $$ } = window.UI;
  const GAMES = {
    hangman: { title: 'Hangman', pages: [
      { hash: 'hangman', el: 'lab', label: 'Solver lab' },
      { hash: 'hangman-bench', el: 'bench', label: 'Strategy bench' },
      { hash: 'hangman-math', el: 'math', label: 'The math' } ] },
    wordle: { title: 'Wordle', pages: [
      { hash: 'wordle', el: 'wd', label: 'Solver' },
      { hash: 'wordle-bench', el: 'wdbench', label: 'Strategy bench' } ] },
    mastermind: { title: 'Mastermind', pages: [
      { hash: 'mastermind', el: 'mm', label: 'Solver' },
      { hash: 'mastermind-bench', el: 'mmbench', label: 'Strategy bench' } ] },
    minesweeper: { title: 'Minesweeper', pages: [
      { hash: 'minesweeper', el: 'ms', label: 'Solver' },
      { hash: 'minesweeper-bench', el: 'msbench', label: 'Strategy bench' } ] },
  };
  const LEGACY = { lab: 'hangman', bench: 'hangman-bench', math: 'hangman-math' };
  const shown = {};
  function route() {
    let h = location.hash.replace('#', '');
    h = LEGACY[h] || h;
    let game = 'hangman', page = GAMES.hangman.pages[0];
    for (const [g, d] of Object.entries(GAMES)) for (const p of d.pages) if (p.hash === h) { game = g; page = p; }
    $$('.page').forEach((el) => { el.hidden = el.id !== 'page-' + page.el; });
    $$('.games a').forEach((a) => a.setAttribute('aria-current', a.dataset.game === game ? 'page' : 'false'));
    $('#subtabs').innerHTML = GAMES[game].pages.map((p) => `<a href="#${p.hash}" aria-current="${p.hash === page.hash ? 'page' : 'false'}">${p.label}</a>`).join('');
    document.title = `${GAMES[game].title} · Split Lab`;
    if (!shown[page.el]) { shown[page.el] = true; const f = { bench: window.Bench.onShow, }[page.el]; if (f) f(); }
    const again = { wdbench: window.WordlePage.Bench.onShow, mmbench: window.MastermindPage.Bench.onShow, msbench: window.MinesweeperPage.Bench.onShow }[page.el];
    if (again) again();
  }
  window.addEventListener('hashchange', route);
  window.Lab.init();
  window.Bench.init();
  window.MathPage.init();
  window.WordlePage.init();
  window.MastermindPage.init();
  window.MinesweeperPage.init();
  route();
})();
