/* Мир 1: оформление окон как в Windows 98 — значок в заголовке, меню «Файл Правка Вид Справка», строка состояния,
   активное/неактивное окно (серый заголовок у тех, где не нажимали). Только разметка; вид задаёт world1.css. */
(function () {
  'use strict';
  if (!document.body || document.body.getAttribute('data-world') !== '1') return;
  var ic = function (n) { return '<svg class="ic" aria-hidden="true"><use href="icons.svg?v=3#i-' + n + '"/></svg>'; };
  var MENU = '<div class="menubar" aria-hidden="true"><span><u>Ф</u>айл</span><span><u>П</u>равка</span><span><u>В</u>ид</span><span><u>С</u>правка</span></div>';
  var STATUS = function (t) { return '<div class="statusbar" aria-hidden="true"><span>' + t + '</span><span class="grip"></span></div>'; };

  var wins = [].slice.call(document.querySelectorAll('.card.wnd.step'));
  var icons = ['clock', 'coin', 'swords'], status = ['Настройки режима', 'Готово', 'Выбери соперника'];
  wins.forEach(function (w, i) {
    var head = w.querySelector(':scope > .stepHead'); if (!head) return;
    var num = head.querySelector('.num'); if (num) num.innerHTML = ic(icons[i % 3]);
    head.insertAdjacentHTML('afterend', MENU);
    w.insertAdjacentHTML('beforeend', STATUS(status[i % 3]));
  });

  var hero = document.querySelector('.hero.wnd');
  if (hero && !hero.querySelector('.stepHead')) {
    var body = document.createElement('div'); body.className = 'heroBody';
    while (hero.firstChild) body.appendChild(hero.firstChild);
    hero.innerHTML = '<div class="stepHead"><i class="num">' + ic('cat') + '</i><div class="grow"><b>Дуэль - Wattson</b></div></div>' + MENU;
    hero.appendChild(body); hero.insertAdjacentHTML('beforeend', STATUS('Готов к игре'));
  }

  var all = [].slice.call(document.querySelectorAll('.card.wnd, .hero.wnd'));
  function activate(w) { all.forEach(function (x) { x.classList.toggle('active', x === w); }); }
  var start = document.querySelector('.card.play') || all[0]; if (start) activate(start);
  document.addEventListener('pointerdown', function (e) { var w = e.target.closest && e.target.closest('.card.wnd, .hero.wnd'); if (w) activate(w); }, true);
})();
