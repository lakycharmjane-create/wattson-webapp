(function () {
  var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "tabs.css?v=4"; document.head.appendChild(l);
  var cur = location.pathname.split("/").pop() || "statics.html", q = location.search;
  var items = [["statics.html", "Статика"], ["circuits.html", "Электричество"], ["optics.html", "Оптика"], ["kinematics.html", "Кинематика"]];
  var old = document.getElementById("back"); if (old) old.remove();
  var box = document.createElement("div"); box.id = "tabs";
  items.forEach(function (it) { var a = document.createElement("a"); a.textContent = it[0] ? it[1] : it[1] + " · скоро";
    if (it[0]) { a.href = it[0] + q.replace(/[?&]scheme=[^&]*/, "").replace(/^&/, "?"); if (it[0] === cur) a.className = "on"; } else a.className = "soon"; box.appendChild(a); });
  var head = document.getElementById("head"); head.appendChild(box);

  // ---- загрузка схемы задачи ФИПИ по номеру
  var embed = /[?&]embed=1/.test(q);
  var f = document.createElement("div"); f.id = "fipi"; f.innerHTML = '<input id="fipiId" placeholder="№ ФИПИ" maxlength="12" autocomplete="off"><button id="fipiGo" title="Загрузить схему задачи ФИПИ">Схема</button>';
  head.appendChild(f);
  var taskBox = document.createElement("div"); taskBox.id = "task"; var side = document.getElementById("side"); if (side) side.insertBefore(taskBox, side.firstChild);
  function toastMsg(t) { var el = document.getElementById("toast"); if (!el) return; el.textContent = t; el.classList.add("show"); setTimeout(function () { el.classList.remove("show"); }, 3200); }
  function norm(s) { return String(s || "").trim().toUpperCase().replace(/[^0-9A-ZА-Я]/g, ""); }
  function showTask(d) { taskBox.style.display = "block"; taskBox.innerHTML = ""; var b = document.createElement("b"); b.textContent = "Задача ФИПИ " + d.id; taskBox.appendChild(b); taskBox.appendChild(document.createTextNode(d.text || "")); if (d.note) { var n = document.createElement("i"); n.style.cssText = "display:block;margin-top:6px;font-size:12px;opacity:.8"; n.textContent = d.note; taskBox.appendChild(n); } }
  function apply(d) {
    if (d.page + ".html" !== cur) { location.href = d.page + ".html?" + (embed ? "embed=1&" : "") + "scheme=" + d.id; return; }
    if (typeof window.applyScheme === "function") { window.applyScheme(d); showTask(d); }
  }
  function load(id) {
    id = norm(id); if (!id) return;
    fetch("schemes/" + id + ".json?v=" + Date.now()).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { d.id = id; apply(d); })
      .catch(function () { toastMsg("Схемы для задачи " + id + " пока нет. Построй рисунок вручную."); });
  }
  document.getElementById("fipiGo").onclick = function () { load(document.getElementById("fipiId").value); };
  document.getElementById("fipiId").onkeydown = function (e) { if (e.key === "Enter") load(this.value); };
  var m = /[?&]scheme=([0-9A-Za-z]+)/.exec(q); if (m) setTimeout(function () { load(m[1]); }, 50);
})();
