/* Стикеры-вырезки Мира 1 (§9.3): ставятся по углам, «шлёпаются» при показе, подпрыгивают при тапе. */
(function () {
  var app = document.getElementById('app'); if (!app) return;
  var box = document.createElement('div'); box.className = 'w1-stickers'; box.setAttribute('aria-hidden', 'true');
  var S = [ // имя, ширина, верх/низ, лево/право, поворот, задержка
    ['duck', 70, 'top:54px', 'right:6px', -10, .2], ['cherry', 56, 'bottom:120px', 'left:2px', 8, .35],
    ['phone', 46, 'top:150px', 'left:-4px', -14, .5], ['fish', 62, 'bottom:70px', 'right:4px', 12, .65],
    ['clover', 48, 'top:330px', 'right:-6px', 6, .8], ['camera', 60, 'bottom:210px', 'right:30px', -6, .95]
  ];
  S.forEach(function (s) {
    var im = new Image(); im.src = 'img/w1/stickers/' + s[0] + '.png'; im.alt = '';
    im.style.cssText = s[2] + ';' + s[3] + ';--w:' + s[1] + 'px;--r:' + s[4] + 'deg;--d:' + s[5] + 's';
    box.appendChild(im);
  });
  app.insertBefore(box, app.firstChild);
  document.addEventListener('pointerdown', function (e) {
    var im = box.querySelector('img:hover'); if (im) { im.classList.remove('hop'); void im.offsetWidth; im.classList.add('hop'); }
  });
})();
