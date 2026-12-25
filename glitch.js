/* Мир 1: глитч-«сборка» текста как в моушн-референсе (видео 1152×720): слова по очереди вспыхивают цветными блоками
   с красно-голубым разносом, затем встают на место. Запускается при показе экрана и при выводе итога. */
(function () {
  'use strict';
  if (!document.body || document.body.getAttribute('data-world') !== '1') return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var PAL = [['#0000F6', '#FFFFFF'], ['#EA3323', '#FFFFFF'], ['#377E22', '#FFFFFF'], ['#75147D', '#FFFFFF'], ['#3B06F6', '#FFFFFF'],
             ['#FFFF55', '#000000'], ['#75FB4E', '#000000'], ['#75FBFE', '#000000'], ['#F08750', '#000000']];
  var TARGETS = '.h-pixel, .hero p, .stepHead b, .vsSide .n, .banner, .vsText, .rpanel .big, .chestDrop b';

  function run(el) {
    if (!el || el._gBusy) return;
    var text = el.textContent;
    if (!text.trim() || el.children.length && !el.querySelector('.gw')) return;
    el._gBusy = true;
    el.textContent = '';
    var spans = [];
    text.split(/(\s+)/).forEach(function (w) {
      if (!w) return;
      if (/^\s+$/.test(w)) { el.appendChild(document.createTextNode(w)); return; }
      var s = document.createElement('span'); s.className = 'gw'; s.textContent = w; s.style.visibility = 'hidden';
      el.appendChild(s); spans.push(s);
    });
    var step = Math.max(40, Math.min(90, 520 / Math.max(1, spans.length)));
    spans.forEach(function (s, i) {
      setTimeout(function () {
        var c = PAL[Math.floor(Math.random() * PAL.length)];
        s.style.visibility = 'visible'; s.classList.add('gblock');
        s.style.setProperty('--gb', c[0]); s.style.setProperty('--gf', c[1]); s.style.setProperty('--gr', (Math.random() * 6 - 3).toFixed(1) + 'deg');
        setTimeout(function () { s.classList.remove('gblock'); s.classList.add('grgb'); }, 130);
        setTimeout(function () {
          s.classList.remove('grgb');
          if (i === spans.length - 1) { el.textContent = text; el._gBusy = false; }
        }, 300);
      }, i * step);
    });
  }
  function runIn(root) { if (root.matches && root.matches(TARGETS)) run(root); (root.querySelectorAll ? root.querySelectorAll(TARGETS) : []).forEach(run); }

  var app = document.getElementById('app') || document.body;
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === 'attributes') {
        var t = m.target;
        if (t.classList && t.classList.contains('screen') && t.classList.contains('on') && !/(^|\s)on(\s|$)/.test(m.oldValue || '')) runIn(t);
        if (t.classList && t.classList.contains('overlay') && !t.classList.contains('hidden') && /hidden/.test(m.oldValue || '')) runIn(t);
      } else {
        m.addedNodes.forEach(function (n) {
          if (n.nodeType !== 1 || n.classList.contains('gw')) return;
          var scr = n.closest && n.closest('#s-result'); if (scr) runIn(n);
        });
      }
    });
  }).observe(app, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true, childList: true });
})();
