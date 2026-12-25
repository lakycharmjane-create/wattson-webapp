/* Wattson — слой движения: бегунок вкладок (shared layout) и блик за курсором. Без зависимостей. */
(function () {
  'use strict';
  // --- бегунок вкладок
  function initTabs(nav) {
    if (nav.querySelector('.tab-ind')) return;
    var ind = document.createElement('span');
    ind.className = 'tab-ind no-anim';
    nav.insertBefore(ind, nav.firstChild);
    nav.classList.add('has-ind');
    function place(anim) {
      var on = nav.querySelector('button.on');
      if (!on || !on.offsetWidth) { ind.style.opacity = '0'; return; }
      ind.style.opacity = '1';
      ind.classList.toggle('no-anim', !anim);
      ind.style.width = on.offsetWidth + 'px'; ind.style.height = on.offsetHeight + 'px';
      ind.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    }
    place(false);
    new MutationObserver(function () { place(true); }).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', function () { place(false); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { place(false); });
  }
  // --- блик за курсором
  var SPOT = '.wnd, .statcard, .stat, .row, .topRow, .chestCell';
  function tag(root) { root.querySelectorAll(SPOT).forEach(function (e) { e.classList.add('spot'); }); }
  var fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  function boot() {
    if (document.body.hasAttribute('data-own-motion')) return;
    document.querySelectorAll('.tabs').forEach(initTabs);
    if (!fine) return;
    tag(document);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) { m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.matches(SPOT)) n.classList.add('spot');
        tag(n);
      }); });
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('pointermove', function (e) {
      var t = e.target.closest && e.target.closest('.spot');
      if (!t) return;
      var r = t.getBoundingClientRect();
      t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
