// Page routing (#lab, #bench, #math) and start-up.
(function () {
  const { $, $$ } = window.UI;
  const pages = ['lab', 'bench', 'math'];
  let benchShown = false;
  function show() {
    const h = location.hash.replace('#', '');
    const name = pages.includes(h) ? h : 'lab';
    pages.forEach((p) => { $('#page-' + p).hidden = p !== name; });
    $$('.tabs a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === name ? 'page' : 'false'));
    if (name === 'bench' && !benchShown) { benchShown = true; window.Bench.onShow(); }
  }
  window.addEventListener('hashchange', show);
  window.Lab.init();
  window.Bench.init();
  window.MathPage.init();
  show();
})();
