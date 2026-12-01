(function () {
  var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "tabs.css?v=2"; document.head.appendChild(l);
  var cur = location.pathname.split("/").pop() || "statics.html", q = location.search;
  var items = [["statics.html", "Статика"], ["circuits.html", "Электричество"], ["optics.html", "Оптика"], ["kinematics.html", "Кинематика"]];
  var old = document.getElementById("back"); if (old) old.remove();
  var box = document.createElement("div"); box.id = "tabs";
  items.forEach(function (it) { var a = document.createElement("a"); a.textContent = it[0] ? it[1] : it[1] + " · скоро";
    if (it[0]) { a.href = it[0] + q; if (it[0] === cur) a.className = "on"; } else a.className = "soon"; box.appendChild(a); });
  document.getElementById("head").appendChild(box);
})();
