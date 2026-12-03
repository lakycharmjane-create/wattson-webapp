// «Обоснования» — мини-приложение: как записывать объяснение решения по критериям ФИПИ.
// Два режима на подтему (данные — explain_data.js, их строит tools/build_explain.py из module/explain_data):
//  • «Допущения»: показано условие/допущение («Нить невесома»), выбираешь верное следствие;
//  • «Собери объяснение»: шаги эталонного объяснения — на каждом выбираешь верную формулировку из трёх,
//    верные формулировки складываются в готовое объяснение.
// Ошибки в «Допущениях» возвращаются в конец очереди; в итоге — список ошибок.

const tg = window.Telegram ? window.Telegram.WebApp : null;
const inTelegram = Boolean(tg && tg.initData);
if (tg) { tg.ready(); tg.expand(); try { if (tg.isVersionAtLeast && tg.isVersionAtLeast("7.7")) tg.disableVerticalSwipes(); } catch (e) {} }

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function haptic(kind) {
  if (!inTelegram || !tg.HapticFeedback) return;
  if (kind === "tap") tg.HapticFeedback.selectionChanged(); else tg.HapticFeedback.notificationOccurred(kind);
}

const DATA = window.EXPLAIN || [];
const COLORS = ["#1cb0f6", "#a560e8", "#f28c28", "#58cc02", "#ff6b81"];
const SUBS = {};
DATA.forEach((t) => t.subtopics.forEach((s) => { SUBS[s.id] = { topic: t, sub: s }; }));

let S = null;        // текущее занятие
let lastStart = null; // что запускать по «Ещё раз»

function show(id) { ["picker", "lesson", "done"].forEach((x) => $(x).classList.toggle("hidden", x !== id)); window.scrollTo(0, 0); }

// ------------------------------------------------------------------ выбор подтемы
function renderPicker() {
  const box = $("topics"); box.innerHTML = "";
  DATA.forEach((t, i) => {
    const g = document.createElement("div"); g.className = "exgroup";
    g.innerHTML = `<div class="exhead" style="background:${COLORS[i % COLORS.length]}"><span>${t.emoji}</span><b>${esc(t.title)}</b><button class="mix">🧩 весь раздел</button></div>`;
    g.querySelector(".mix").onclick = () => startDrill(t.subtopics, t.title);
    t.subtopics.forEach((s) => {
      const b = document.createElement("button"); b.className = "subbtn";
      b.innerHTML = `<span>${esc(s.title)}</span><small>🧩${s.drill.length} · 📝${s.steps.length}</small>`;
      b.onclick = () => openSheet(s.id);
      g.appendChild(b);
    });
    box.appendChild(g);
  });
}

function openSheet(sid) {
  const { sub } = SUBS[sid];
  const bx = $("sheetBox");
  bx.innerHTML = `<div class="sheettitle">${esc(sub.title)}</div><div class="lead">${esc(sub.lead)}</div>
    <button class="btn" id="shDrill">🧩 Допущения (${sub.drill.length})</button>
    <button class="btn blue" id="shBuild">📝 Собери объяснение (${sub.steps.length} шагов)</button>
    <button class="btn ghostbtn" id="shRead">📖 Эталонное объяснение</button>
    <button class="btn ghostbtn" id="shClose">Закрыть</button>`;
  $("sheet").classList.remove("hidden");
  $("shDrill").onclick = () => { closeSheet(); startDrill([sub], sub.title); };
  $("shBuild").onclick = () => { closeSheet(); startBuild(sub); };
  $("shClose").onclick = closeSheet;
  $("shRead").onclick = () => {
    bx.innerHTML = `<div class="sheettitle">${esc(sub.title)}</div>
      <div class="taskbox"><b>Задача</b>${esc(sub.example)}</div>
      <div class="etalon">${sub.steps.map((s) => `<div class="bsent"><i>${esc(s.l)}</i>${esc(s.t)}</div>`).join("")}</div>
      <button class="btn blue" id="shBuild2">📝 Собрать самому</button>
      <button class="btn ghostbtn" id="shBack">Назад</button>`;
    $("shBuild2").onclick = () => { closeSheet(); startBuild(sub); };
    $("shBack").onclick = () => openSheet(sid);
  };
}
function closeSheet() { $("sheet").classList.add("hidden"); }
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet")) closeSheet(); });

// ------------------------------------------------------------------ занятие
function startDrill(subs, title) {
  lastStart = () => startDrill(subs, title);
  const items = [];
  subs.forEach((s) => s.drill.forEach((d) => items.push({ kind: "drill", sid: s.id, stitle: s.title, d, firstTry: true })));
  S = { kind: "drill", title, queue: shuffle(items), total: items.length, done: 0, errors: [], pick: -1, opts: [], answered: false };
  show("lesson"); next();
}

function startBuild(sub) {
  lastStart = () => startBuild(sub);
  const items = sub.steps.map((s, i) => ({ kind: "step", s, i }));
  S = { kind: "build", sub, title: sub.title, queue: items, total: items.length, done: 0, errors: [], built: [], pick: -1, opts: [], answered: false };
  show("lesson"); next();
}

function progress() { $("progFill").style.width = Math.round((S.done / S.total) * 100) + "%"; }

function next() {
  const item = S.queue[0];
  if (!item) return finish();
  progress();
  S.pick = -1; S.answered = false;
  const fb = $("feedback"); fb.innerHTML = ""; $("footer").className = "footer";
  const act = $("action"); act.textContent = "Проверить"; act.disabled = true; act.className = "btn";
  const ex = $("exercise");
  if (item.kind === "drill") {
    const d = item.d;
    S.opts = shuffle([{ t: d.ok, ok: true }].concat(d.bad.slice(0, 3).map((t) => ({ t, ok: false }))));
    ex.innerHTML = `<div class="kicker">Допущение · ${esc(item.stitle)}</div>
      <div class="premise">${esc(d.q)}</div><p class="ask">Что из этого следует?</p><div class="options txt" id="opts"></div>`;
  } else {
    const s = item.s;
    S.opts = shuffle([{ t: s.t, ok: true }].concat(s.bad.slice(0, 2).map((t) => ({ t, ok: false }))));
    const built = S.built.map((b) => `<div class="bsent ${b.miss ? "miss" : ""}"><i>${esc(b.l)}</i>${esc(b.t)}</div>`).join("");
    ex.innerHTML = `<div class="kicker">Собери объяснение · шаг ${item.i + 1} из ${S.total}</div>
      <div class="taskbox"><b>Задача</b>${esc(S.sub.example)}</div>
      ${built ? `<div class="built">${built}</div>` : ""}
      <div class="kicker">${esc(s.l)}</div><p class="ask">Выбери верную формулировку:</p><div class="options txt" id="opts"></div>`;
  }
  const box = $("opts");
  S.opts.forEach((o, i) => {
    const b = document.createElement("button"); b.className = "opt"; b.textContent = o.t;
    b.onclick = () => { if (S.answered) return; S.pick = i; haptic("tap"); [...box.children].forEach((c, k) => c.classList.toggle("pick", k === i)); act.disabled = false; };
    box.appendChild(b);
  });
}

$("action").onclick = () => {
  if (!S) return;
  const act = $("action");
  if (S.answered) { next(); return; }
  const item = S.queue[0], ok = S.opts[S.pick].ok;
  S.answered = true;
  const box = $("opts");
  [...box.children].forEach((c, k) => { c.classList.remove("pick"); c.style.pointerEvents = "none"; if (S.opts[k].ok) c.classList.add("ok"); else if (k === S.pick) c.classList.add("bad"); });
  const note = item.kind === "drill" ? item.d.why : item.s.note;
  $("footer").className = "footer " + (ok ? "good" : "bad");
  $("feedback").innerHTML = `<div class="title">${ok ? "Верно!" : "Неверно"}</div>${note ? `<div class="legend">${esc(note)}</div>` : ""}`;
  haptic(ok ? "success" : "error");
  act.disabled = false; act.className = "btn" + (ok ? "" : " red"); act.textContent = "Дальше";
  S.queue.shift();
  if (item.kind === "drill") {
    if (ok) S.done++;
    else {
      if (item.firstTry) S.errors.push(item);
      item.firstTry = false;
      S.queue.push(item);                 // ошибка — вернуть в конец
    }
  } else {
    S.done++;
    S.built.push({ l: item.s.l, t: item.s.t, miss: !ok });
    if (!ok) S.errors.push(item);
  }
  progress();
};

function finish() {
  progress();
  show("done");
  const n = S.kind === "drill" ? S.total : S.total;
  const wrong = S.errors.length;
  $("doneCount").textContent = n;
  $("doneAcc").textContent = Math.round(((n - wrong) / n) * 100) + "%";
  $("doneTitle").textContent = wrong === 0 ? "Без ошибок!" : "Готово!";
  const bt = $("doneBuilt");
  if (S.kind === "build") {
    bt.classList.remove("hidden");
    bt.innerHTML = `<div class="kicker">Твоё объяснение</div>` + S.built.map((b) => `<div class="bsent ${b.miss ? "miss" : ""}"><i>${esc(b.l)}</i>${esc(b.t)}</div>`).join("");
  } else { bt.classList.add("hidden"); bt.innerHTML = ""; }
  const bad = $("doneBad");
  bad.innerHTML = wrong ? `<div class="kicker">Над чем поработать</div>` + S.errors.map((it) =>
    it.kind === "drill"
      ? `<div class="row"><b>${esc(it.d.q)}</b>${esc(it.d.ok)}</div>`
      : `<div class="row"><b>${esc(it.s.l)}</b>${esc(it.s.t)}</div>`).join("") : "";
  haptic(wrong ? "warning" : "success");
}

$("quit").onclick = () => { S = null; show("picker"); };
$("toPicker").onclick = () => { S = null; show("picker"); };
$("again").onclick = () => { if (lastStart) lastStart(); };

// ------------------------------------------------------------------ старт
renderPicker();
(() => {
  const m = /[?&]s=([A-Za-z0-9_]+)/.exec(location.search);
  if (m && SUBS[m[1]]) openSheet(m[1]);
})();
