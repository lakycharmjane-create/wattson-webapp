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


  // полноэкранный глитч при переходе на дуэль: цветные полосы-разрывы, красно-голубой разнос и дёрганье экрана
  var BARS = ['#EA3323', '#75FBFE', '#0000F6', '#FFFF55', '#75FB4E', '#FFFFFF'];
  function screenGlitch(ms) {
    var app = document.getElementById('app'); if (!app || document.getElementById('gfx')) return;
    var fx = document.createElement('div'); fx.id = 'gfx'; document.body.appendChild(fx);
    var t0 = performance.now(), prev = 0;
    function frame(now) {
      var k = now - t0;
      if (k >= ms) { fx.remove(); app.style.transform = ''; app.style.filter = ''; return; }
      if (now - prev > 55) {
        prev = now; var html = '';
        for (var i = 0; i < 7; i++) {
          var top = Math.random() * 100, h = 2 + Math.random() * 14, c = BARS[Math.floor(Math.random() * BARS.length)];
          html += '<i style="top:' + top.toFixed(1) + '%;height:' + h.toFixed(1) + '%;background:' + c + ';opacity:' + (0.35 + Math.random() * 0.55).toFixed(2) + ';left:' + (Math.random() < .5 ? 0 : (Math.random() * 30).toFixed(0)) + '%;right:' + (Math.random() < .5 ? 0 : (Math.random() * 30).toFixed(0)) + '%"></i>';
        }
        fx.innerHTML = html;
        var fade = 1 - k / ms, dx = (Math.random() * 2 - 1) * 14 * fade;
        app.style.transform = 'translateX(' + dx.toFixed(1) + 'px) skewX(' + ((Math.random() * 2 - 1) * 4 * fade).toFixed(1) + 'deg)';
        app.style.filter = 'drop-shadow(' + (4 * fade).toFixed(1) + 'px 0 #EA3323) drop-shadow(' + (-4 * fade).toFixed(1) + 'px 0 #75FBFE)';
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  window.screenGlitch = screenGlitch;
  setTimeout(function () { screenGlitch(600); }, 380);          // вход в арену

  var app = document.getElementById('app') || document.body;
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === 'attributes') {
        var t = m.target;
        if (t.classList && t.classList.contains('screen') && t.classList.contains('on') && !/(^|\s)on(\s|$)/.test(m.oldValue || '')) runIn(t);
        if (t.id === 's-vs' && t.classList.contains('on') && !/(^|\s)on(\s|$)/.test(m.oldValue || '')) screenGlitch(720);
        if (t.id === 's-battle' && t.classList.contains('on') && !/(^|\s)on(\s|$)/.test(m.oldValue || '')) screenGlitch(420);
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
