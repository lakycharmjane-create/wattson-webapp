// 🔍 Конструктор задач: оптика. Предмет, тонкие линзы (собирающая, рассеивающая), зеркала (плоское, вогнутое, выпуклое).
// Лучи строятся по-настоящему (параксиальная оптика): выходят из вершины предмета, преломляются/отражаются в каждом элементе,
// изображение находится как пересечение лучей (или их продолжений). Рисунок можно отправить на доску.
"use strict";
const $ = (id) => document.getElementById(id);
const EMBED = /[?&]embed=1/.test(location.search);
const tg = !EMBED && window.Telegram ? window.Telegram.WebApp : null;
try { if (tg) { tg.ready(); tg.expand(); } } catch (e) {}

const W = 1000, H = 640, AX = 320, CM = 8, HALF = 150;       // сцена, ось, пикселей в сантиметре, половина высоты элемента
const INK = "#434343", RED = "#E5484D", BLUE = "#5B8DEF", ORG = "#F2994A", GREEN = "#6BA368";
const fmt = (x) => String(+Number(x).toPrecision(4)).replace(".", ",");
const num = (v) => { const x = parseFloat(String(v).replace(",", ".")); return Number.isFinite(x) ? x : null; };
const snap = (v) => Math.round(v / 10) * 10;

let scene = { parts: [], seq: 1 };
let sel = null, tool = "select", drag = null, hist = [], redoS = [];
const byId = (id) => scene.parts.find((p) => p.id === id);
const TYPE = { obj: "Предмет", lens: "Линза", mir: "Зеркало" };
function elName(p) { return p.kind === "lens" ? (p.F > 0 ? "собирающая линза" : "рассеивающая линза") : p.F === 0 ? "плоское зеркало" : p.F > 0 ? "вогнутое зеркало" : "выпуклое зеркало"; }
function addPart(kind, x, extra) {
  const cnt = scene.parts.filter((p) => p.kind === kind).length + 1;
  const p = Object.assign({ id: scene.seq++, kind, x }, kind === "obj" ? { h: 4 } : kind === "lens" ? { F: 10 } : { F: 0 }, extra || {});
  scene.parts.push(p); return p;
}

// ---------------------------------------------------------------- лучи (параксиально)
// u — наклон луча (dy на единицу пути), y вверх; σ = +1 вправо, −1 влево
function traceRay(x0, y0, u0) {
  const pts = [{ x: x0, y: y0 }], els = scene.parts.filter((p) => p.kind !== "obj");
  let x = x0, y = y0, u = u0, s = 1, last = null, dead = false;
  for (let it = 0; it < 10; it++) {
    let nxt = null, nd = 1e9;
    for (const e of els) { const d = s * (e.x - x); if (d > 1e-6 && d < nd) { nd = d; nxt = e; } }
    if (!nxt) break;
    const yy = y + u * nd;
    if (Math.abs(yy) > HALF) { pts.push({ x: nxt.x, y: Math.max(-HALF, Math.min(HALF, yy)) }); dead = true; break; }
    x = nxt.x; y = yy; pts.push({ x, y });
    const F = nxt.F === 0 ? Infinity : nxt.F * CM;
    u = isFinite(F) ? u - y / F : u;
    if (nxt.kind === "mir") s = -s;
    last = { x, y, u, s };
  }
  const end = s > 0 ? W : 0, lx = pts[pts.length - 1];
  if (!dead) { const xs = lx.x, ys = lx.y; pts.push({ x: end, y: ys + u * Math.abs(end - xs) }); }
  return { pts, last: dead ? null : last || { x: x0, y: y0, u: u0, s: 1 }, u, s, dead };
}
function compute() {
  const o = scene.parts.find((p) => p.kind === "obj"), els = scene.parts.filter((p) => p.kind !== "obj").sort((a, b) => a.x - b.x);
  if (!o) return null;
  const right = els.filter((e) => e.x > o.x + 1);
  if (!right.length) return { o, rays: [], img: null };
  const y0 = o.h * CM, e1 = right[0], rays = [];
  const add = (u, col) => { const r = traceRay(o.x, y0, u); rays.push(Object.assign(r, { col })); };
  add(0, ORG); add(-y0 / (e1.x - o.x), ORG);
  const F1 = e1.F * CM;
  if (e1.F !== 0) { const xf = e1.x - F1; if (Math.abs(o.x - xf) > 3) add(y0 / (o.x - xf), ORG); } else add(-y0 * 0.5 / (e1.x - o.x), ORG);
  let img = null; const live = rays.filter((r) => !r.dead && r.last);
  if (live.length >= 2) {
    const a = live[0], b = live[1], m1 = a.last.u * a.last.s, m2 = b.last.u * b.last.s;
    if (Math.abs(m1 - m2) < 1e-7 || a.last.s !== b.last.s) img = { inf: true };
    else {
      const xs = (b.last.y - a.last.y + m1 * a.last.x - m2 * b.last.x) / (m1 - m2), ys = a.last.y + m1 * (xs - a.last.x);
      img = { x: xs, y: ys, real: a.last.s * (xs - a.last.x) > 0 && b.last.s * (xs - b.last.x) > 0, s: a.last.s, ref: a.last };
      if (Math.abs(xs) > 5000) img = { inf: true };
    }
  }
  return { o, rays, img, first: e1, single: right.length === 1 };
}

// ---------------------------------------------------------------- рисование
function arrowTo(c, x0, y0, x1, y1, col, lw, dash) {
  const a = Math.atan2(y1 - y0, x1 - x0); c.save(); c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw;
  if (dash) c.setLineDash(dash);
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - 6 * Math.cos(a), y1 - 6 * Math.sin(a)); c.stroke(); c.setLineDash([]);
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - 14 * Math.cos(a - 0.42), y1 - 14 * Math.sin(a - 0.42)); c.lineTo(x1 - 14 * Math.cos(a + 0.42), y1 - 14 * Math.sin(a + 0.42)); c.closePath(); c.fill(); c.restore();
}
function text(c, s, x, y, size = 15, col = INK, align = "center", bold = true) {
  c.save(); c.font = `${bold ? 800 : 600} ${size}px "Segoe UI", system-ui, sans-serif`; c.textAlign = align; c.textBaseline = "middle";
  c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)"; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); c.restore();
}
function drawElem(c, p, picked) {
  const col = picked ? ORG : INK; c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = picked ? 5 : 4; c.lineCap = "round"; c.lineJoin = "round";
  const x = p.x, top = AX - HALF, bot = AX + HALF;
  if (p.kind === "lens") {
    c.beginPath(); c.moveTo(x, top); c.lineTo(x, bot); c.stroke();
    const d = p.F > 0 ? 1 : -1;                                 // собирающая: стрелки наружу; рассеивающая: внутрь
    for (const [ey, sg] of [[top, 1], [bot, -1]]) { c.beginPath(); c.moveTo(x - 12, ey + sg * 14 * d); c.lineTo(x, ey); c.lineTo(x + 12, ey + sg * 14 * d); c.stroke(); }
  } else if (p.F === 0) {
    c.beginPath(); c.moveTo(x, top); c.lineTo(x, bot); c.stroke(); c.lineWidth = 2; for (let y = top + 10; y < bot; y += 16) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 12, y - 10); c.stroke(); }
  } else {
    const R = Math.max(HALF * 1.05, 2 * Math.abs(p.F) * CM), ph = Math.asin(Math.min(1, HALF / R)), sg = p.F > 0 ? 1 : -1;   // вогнутое: центр слева
    c.beginPath(); for (let i = -20; i <= 20; i++) { const f = ph * i / 20, px = sg > 0 ? x - R + R * Math.cos(f) : x + R - R * Math.cos(f), py = AX + R * Math.sin(f); i === -20 ? c.moveTo(px, py) : c.lineTo(px, py); } c.stroke();
    c.lineWidth = 2; for (let i = -18; i <= 18; i += 3) { const f = ph * i / 20, px = sg > 0 ? x - R + R * Math.cos(f) : x + R - R * Math.cos(f), py = AX + R * Math.sin(f); c.beginPath(); c.moveTo(px, py); c.lineTo(px + 11, py - 8); c.stroke(); }
  }
  c.restore();
}
function paint(c, ui, res, opt) {
  c.lineJoin = "round"; c.lineCap = "round";
  c.save(); c.strokeStyle = "#9a9aa4"; c.lineWidth = 2; c.setLineDash([10, 7]); c.beginPath(); c.moveTo(0, AX); c.lineTo(W, AX); c.stroke(); c.restore();
  for (const p of scene.parts) if (p.kind !== "obj") drawElem(c, p, ui && sel === p.id);
  const els = scene.parts.filter((p) => p.kind !== "obj");
  if (opt.focus) for (const p of els) {
    if (p.F === 0) continue; const F = p.F * CM, pts = p.kind === "lens" ? [[p.x - F, "F"], [p.x + F, "F"], [p.x - 2 * F, "2F"], [p.x + 2 * F, "2F"]] : [[p.x - F, "F"], [p.x - 2 * F, "R"]];
    for (const [fx, l] of pts) { if (fx < 8 || fx > W - 8) continue; c.fillStyle = INK; c.beginPath(); c.arc(fx, AX, 4.5, 0, 6.2832); c.fill(); text(c, l, fx, AX + 20, 14, "#6B6B72", "center", true); }
  }
  if (res && opt.rays) {
    for (const r of res.rays) {
      c.save(); c.strokeStyle = r.col; c.lineWidth = 3; c.lineJoin = "round";
      c.beginPath(); r.pts.forEach((q, i) => (i ? c.lineTo(q.x, AX - q.y) : c.moveTo(q.x, AX - q.y))); c.stroke(); c.restore();
      const a = r.pts[0], b = r.pts[1]; if (b) { const mx = (a.x + b.x) / 2, my = AX - (a.y + b.y) / 2, ang = Math.atan2(-(b.y - a.y), b.x - a.x); c.fillStyle = r.col; c.save(); c.translate(mx, my); c.rotate(ang); c.beginPath(); c.moveTo(7, 0); c.lineTo(-6, -6); c.lineTo(-6, 6); c.closePath(); c.fill(); c.restore(); }
    }
    const im = res.img;
    if (im && !im.inf) for (const r of res.rays) if (!r.dead && r.last && !im.real) {      // продолжения лучей назад — штрихом
      c.save(); c.strokeStyle = r.col; c.globalAlpha = .75; c.lineWidth = 2.5; c.setLineDash([8, 6]); c.beginPath(); c.moveTo(r.last.x, AX - r.last.y); c.lineTo(im.x, AX - im.y); c.stroke(); c.restore();
    }
  }
  if (res && res.o) {
    const o = res.o, y = o.h * CM; arrowTo(c, o.x, AX, o.x, AX - y, RED, 5);
    text(c, o.name || "предмет", o.x, AX - y + (y >= 0 ? -18 : 18), 14, RED, "center", true);
    if (res.img && !res.img.inf && opt.rays) {
      const im = res.img; arrowTo(c, im.x, AX, im.x, AX - im.y, BLUE, 5, im.real ? null : [9, 6]);
      text(c, im.real ? "изображение" : "мнимое изображение", im.x, AX - im.y + (im.y >= 0 ? -18 : 18), 14, BLUE, "center", true);
    }
  }
}

// ---------------------------------------------------------------- холст
const cv = $("cv"), ctx = cv.getContext("2d");
let dpr = 1, S = 1, OX = 0, OY = 0, cssW = 0, cssH = 0, dirty = true, cur = null;
function resize() { const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1; cssW = r.width; cssH = r.height; cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr); S = Math.min(cssW / W, cssH / H); OX = (cssW - W * S) / 2; OY = (cssH - H * S) / 2; dirty = true; }
window.addEventListener("resize", resize);
const opts = () => ({ rays: $("showR").checked, focus: $("showF").checked });
function render() {
  if (dirty) {
    dirty = false; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cssW, cssH); ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * OX, dpr * OY);
    ctx.fillStyle = "#e4e4ea"; for (let gx = 0; gx <= W; gx += 40) for (let gy = 0; gy <= H; gy += 40) { ctx.beginPath(); ctx.arc(gx, gy, 1.8, 0, 6.2832); ctx.fill(); }
    if (!scene.parts.length) text(ctx, "Поставь предмет и линзу или зеркало — или возьми пример", W / 2, AX - 60, 21, "#8A8A8A", "center", false);
    paint(ctx, true, cur, opts());
  }
  requestAnimationFrame(render);
}
const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - OX) / S, y: (e.clientY - r.top - OY) / S }; };
const invalidate = () => { dirty = true; };

// ---------------------------------------------------------------- история
const lsGet = (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
function commit() { const s = JSON.stringify(scene); if (hist[hist.length - 1] === s) return; hist.push(s); if (hist.length > 80) hist.shift(); redoS = []; lsSet("optics_scene", s); syncUI(); }
function restore(s) { scene = JSON.parse(s); sel = null; lsSet("optics_scene", s); syncUI(); }
function undo() { if (hist.length < 2) return; redoS.push(hist.pop()); restore(hist[hist.length - 1]); }
function redo() { if (!redoS.length) return; const s = redoS.pop(); hist.push(s); restore(s); }

// ---------------------------------------------------------------- свойства и результат
const inp = (k, v) => `<input type="text" data-k="${k}" inputmode="decimal" value="${v == null ? "" : fmt(v)}" autocomplete="off">`;
const fld = (label, input, unit) => `<div class="fld"><label>${label}</label>${input}${unit ? `<span class="u">${unit}</span>` : ""}</div>`;
function nextRight(o) { return scene.parts.filter((p) => p.kind !== "obj" && p.x > o.x + 1).sort((a, b) => a.x - b.x)[0]; }
function renderProps() {
  const p = sel && byId(sel), el = $("props");
  if (!p) { el.innerHTML = `<div class="empty">Нажми на предмет, линзу или зеркало, чтобы задать числа. Выбери деталь сверху и нажми на оптическую ось, чтобы поставить её. Детали двигаются вдоль оси. Лучи и изображение строятся сами.</div>`; return; }
  let h = `<div class="empty" style="margin-bottom:4px"><b>${p.kind === "obj" ? "Предмет" : elName(p)}</b></div>`;
  if (p.kind === "obj") {
    h += fld("Высота предмета h", inp("h", p.h), "см");
    const e = nextRight(p); if (e) h += fld("Расстояние до «" + elName(e) + "» d", inp("d", (e.x - p.x) / CM), "см");
  } else if (p.F !== 0) {
    h += fld("Фокусное расстояние F", inp("F", Math.abs(p.F)), "см");
    const o = scene.parts.find((q) => q.kind === "obj"); if (o && o.x < p.x) h += fld("Расстояние от предмета d", inp("dd", (p.x - o.x) / CM), "см");
  } else { const o = scene.parts.find((q) => q.kind === "obj"); if (o && o.x < p.x) h += fld("Расстояние от предмета d", inp("dd", (p.x - o.x) / CM), "см"); }
  h += `<div class="row"><button class="btn red" id="del">Удалить</button></div>`;
  el.innerHTML = h;
  el.querySelectorAll("input[data-k]").forEach((i) => {
    const k = i.dataset.k;
    i.oninput = () => {
      const v = num(i.value); if (v == null || v <= 0) return;
      if (k === "h") p.h = Math.sign(p.h || 1) * v; else if (k === "F") p.F = Math.sign(p.F || 1) * v;
      else if (k === "d") { const e = nextRight(p); if (e) { p.x = Math.max(20, e.x - v * CM); } }
      else if (k === "dd") { const o = scene.parts.find((q) => q.kind === "obj"); if (o) p.x = Math.min(W - 20, o.x + v * CM); }
      cur = compute(); refreshGiven(); updateResult(); invalidate();
    };
    i.onchange = () => { commit(); };
  });
  $("del").onclick = () => { scene.parts = scene.parts.filter((q) => q.id !== p.id); sel = null; commit(); };
}
function givenLines() {
  const L = [], o = scene.parts.find((p) => p.kind === "obj"), els = scene.parts.filter((p) => p.kind !== "obj").sort((a, b) => a.x - b.x);
  if (o) L.push(`Предмет высотой h = ${fmt(o.h)} см`);
  els.forEach((e, i) => {
    const nm = elName(e)[0].toUpperCase() + elName(e).slice(1), idx = els.length > 1 ? ` ${i + 1}` : "";
    L.push(e.F === 0 ? `${nm}${idx}` : `${nm}${idx}: F = ${fmt(Math.abs(e.F))} см`);
    if (o && o.x < e.x) { const prev = i === 0 ? o : els[i - 1]; if (e.x > prev.x) L.push(`Расстояние ${i === 0 ? "от предмета до" : "между элементами:"} ${i === 0 ? "элемента" : ""} ${fmt((e.x - prev.x) / CM)} см`.replace("  ", " ")); }
  });
  return L;
}
function refreshGiven() { const l = givenLines(); $("given").textContent = l.length ? l.join("\n") : "Пока ничего нет."; }
function updateResult() {
  const el = $("forces"), r = cur; const L = [];
  if (!r || !r.o) L.push("Поставь предмет.");
  else if (!r.rays.length) L.push("Справа от предмета нет линзы или зеркала.");
  else if (!r.img) L.push("Лучи не дошли до конца (предмет слишком высоко или рядом с краем).");
  else if (r.img.inf) L.push("Лучи выходят параллельно: изображение в бесконечности (предмет в фокусе).");
  else {
    const im = r.img, G = im.y / (r.o.h * CM), f = Math.abs(im.x - im.ref.x) / CM;
    L.push(`Изображение: ${im.real ? "действительное" : "мнимое"}, ${G < 0 ? "перевёрнутое" : "прямое"}, ${Math.abs(G) > 1.02 ? "увеличенное" : Math.abs(G) < 0.98 ? "уменьшенное" : "равное предмету"}`);
    L.push(`Расстояние от последнего элемента: f = ${fmt(f)} см${im.real ? "" : " (мнимое: лучи не пересекаются, пересекаются их продолжения)"}`);
    L.push(`Размер: H = ${fmt(Math.abs(im.y) / CM)} см, увеличение Γ = ${fmt(Math.abs(G))}`);
    if (r.single && r.first.F !== 0) {
      const d = (r.first.x - r.o.x) / CM, F = r.first.F, fi = r.first.kind === "lens" ? 1 / (1 / F - 1 / d) : 1 / (1 / F - 1 / d);
      L.push(`Проверка по формуле: 1/F = 1/d + 1/f → f = ${isFinite(fi) ? fmt(fi) : "∞"} см${fi < 0 ? " (минус — мнимое)" : ""}`);
    }
  }
  el.textContent = L.join("\n");
}
function syncUI() {
  $("undo").disabled = hist.length < 2; $("redo").disabled = !redoS.length; $("clear").disabled = !scene.parts.length;
  cur = compute(); renderProps(); refreshGiven(); updateResult(); hintUpdate(); invalidate();
}
const HINTS = { obj: "Нажми на оптическую ось слева: там встанет предмет.", lensC: "Нажми на ось справа от предмета: встанет собирающая линза.", lensD: "Нажми на ось: встанет рассеивающая линза.", mirF: "Нажми на ось: встанет плоское зеркало.", mirC: "Нажми на ось: встанет вогнутое зеркало.", mirX: "Нажми на ось: встанет выпуклое зеркало." };
function hintUpdate() {
  $("hint").textContent = tool === "select" ? (scene.parts.length ? "Нажми на деталь — справа её числа. Тяни вдоль оси, чтобы двигать." : "") : HINTS[tool] || "";
  $("hint").parentNode.classList.toggle("none", !$("hint").textContent);
}
function setTool(t) { tool = t; document.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === t)); hintUpdate(); invalidate(); }
document.querySelectorAll("[data-tool]").forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
$("undo").onclick = undo; $("redo").onclick = redo;
$("clear").onclick = () => { if (!scene.parts.length) return; scene.parts = []; sel = null; commit(); };
$("showR").onchange = $("showF").onchange = invalidate; $("capt").onchange = () => { scene.capt = $("capt").checked; };

// ---------------------------------------------------------------- ввод
function hitPart(x, y) {
  let best = null, bd = 18;
  for (const p of scene.parts) {
    const h = p.kind === "obj" ? Math.abs(p.h) * CM : HALF, y0 = p.kind === "obj" ? AX - Math.max(0, p.h) * CM : AX - h, y1 = p.kind === "obj" ? AX - Math.min(0, p.h) * CM : AX + h;
    const d = Math.abs(x - p.x) + (y < y0 ? y0 - y : y > y1 ? y - y1 : 0); if (d < bd) { bd = d; best = p; }
  }
  return best;
}
cv.addEventListener("pointerdown", (e) => {
  const w = toWorld(e); cv.setPointerCapture(e.pointerId);
  if (tool === "select") {
    const p = hitPart(w.x, w.y); sel = p ? p.id : null; renderProps(); invalidate();
    if (p) drag = { id: p.id, sx: snap(w.x), x0: p.x, moved: false };
    return;
  }
  const x = Math.max(20, Math.min(W - 20, snap(w.x)));
  if (tool === "obj") { const old = scene.parts.find((q) => q.kind === "obj"); if (old) old.x = x; else sel = addPart("obj", x).id; if (old) sel = old.id; }
  else { const el = { lensC: ["lens", 10], lensD: ["lens", -10], mirF: ["mir", 0], mirC: ["mir", 10], mirX: ["mir", -10] }[tool]; sel = addPart(el[0], x, { F: el[1] }).id; }
  commit(); setTool("select");
});
cv.addEventListener("pointermove", (e) => {
  if (!drag) return; const w = toWorld(e), p = byId(drag.id); if (!p) return;
  const nx = Math.max(20, Math.min(W - 20, drag.x0 + snap(w.x) - drag.sx)); if (nx !== p.x) { p.x = nx; drag.moved = true; cur = compute(); updateResult(); invalidate(); }
});
const endPointer = () => { if (drag) { const m = drag.moved; drag = null; if (m) commit(); } };
cv.addEventListener("pointerup", endPointer); cv.addEventListener("pointercancel", endPointer);
window.addEventListener("keydown", (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.key === "Delete" || e.key === "Backspace") && sel) { scene.parts = scene.parts.filter((q) => q.id !== sel); sel = null; commit(); }
  else if (e.key === "Escape") setTool("select");
});

// ---------------------------------------------------------------- примеры
const X0 = 240;
const PRESETS = {
  "Собирающая линза: предмет дальше 2F": () => { addPart("obj", X0, { h: 4 }); addPart("lens", X0 + 30 * CM, { F: 10 }); },
  "Собирающая линза: между F и 2F": () => { addPart("obj", X0, { h: 3 }); addPart("lens", X0 + 15 * CM, { F: 10 }); },
  "Собирающая линза: предмет ближе F (лупа)": () => { addPart("obj", X0 + 20 * CM, { h: 3 }); addPart("lens", X0 + 28 * CM, { F: 12 }); },
  "Собирающая линза: предмет в 2F": () => { addPart("obj", X0, { h: 4 }); addPart("lens", X0 + 20 * CM, { F: 10 }); },
  "Рассеивающая линза": () => { addPart("obj", X0, { h: 5 }); addPart("lens", X0 + 25 * CM, { F: -12 }); },
  "Плоское зеркало": () => { addPart("obj", X0, { h: 4 }); addPart("mir", X0 + 24 * CM, { F: 0 }); },
  "Вогнутое зеркало": () => { addPart("obj", X0 + 10 * CM, { h: 3 }); addPart("mir", X0 + 50 * CM, { F: 10 }); },
  "Выпуклое зеркало": () => { addPart("obj", X0 + 10 * CM, { h: 4 }); addPart("mir", X0 + 45 * CM, { F: -12 }); },
  "Две линзы (система)": () => { addPart("obj", X0 - 40, { h: 3 }); addPart("lens", X0 + 20 * CM - 40, { F: 10 }); addPart("lens", X0 + 40 * CM, { F: 8 }); },
};
for (const k of Object.keys(PRESETS)) { const op = document.createElement("option"); op.value = k; op.textContent = k; $("presets").appendChild(op); }
$("presets").onchange = () => { const k = $("presets").value; $("presets").value = ""; if (!k) return; scene.parts = []; sel = null; PRESETS[k](); commit(); };

// ---------------------------------------------------------------- экспорт
function bounds() {
  let x0 = 1e9, x1 = -1e9; const r = cur;
  for (const p of scene.parts) { x0 = Math.min(x0, p.x - 60); x1 = Math.max(x1, p.x + 60); }
  if (r && r.img && !r.img.inf) { x0 = Math.min(x0, r.img.x - 80); x1 = Math.max(x1, r.img.x + 80); }
  if (r) for (const q of r.rays) for (const pt of q.pts) { if (pt.x >= 0 && pt.x <= W) { x0 = Math.min(x0, Math.min(pt.x, x0)); x1 = Math.max(x1, Math.max(pt.x, x1)); } }
  x0 = Math.max(0, x0 - 20); x1 = Math.min(W, x1 + 20);
  return { x0, x1, y0: AX - HALF - 50, y1: AX + HALF + 50 };
}
function exportCanvas(maxPx) {
  if (!scene.parts.length) return null;
  const b = bounds(), bw = b.x1 - b.x0, lines = scene.capt !== false ? givenLines() : [], capH = lines.length ? 26 * lines.length + 60 : 0;
  const scale = Math.min(2, maxPx / Math.max(bw, b.y1 - b.y0 + capH)), c = document.createElement("canvas");
  c.width = Math.round(Math.max(bw, 600) * scale); c.height = Math.round((b.y1 - b.y0 + capH) * scale);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.setTransform(scale, 0, 0, scale, -b.x0 * scale, -b.y0 * scale);
  g.save(); g.beginPath(); g.rect(b.x0, b.y0, c.width / scale, b.y1 - b.y0); g.clip(); paint(g, false, cur, { rays: $("showR").checked, focus: $("showF").checked }); g.restore();
  if (lines.length) {
    g.setTransform(scale, 0, 0, scale, 0, 0); const top = b.y1 - b.y0 + 14, ph = 26 * lines.length + 40, cw = c.width / scale;
    g.fillStyle = "#FEF1E2"; g.beginPath(); g.roundRect(12, top - 6, cw - 24, ph, 14); g.fill(); g.fillStyle = "#F2994A"; g.beginPath(); g.roundRect(12, top - 6, 9, ph, 5); g.fill();
    const plain = (t, x, y, size, col) => { g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`; g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(t, x, y); };
    plain("Дано", 36, top + 14, 18, "#D97C26"); lines.forEach((l, i) => plain(l, 36, top + 40 + i * 26, 17, INK));
  }
  return c;
}
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("show"), 2200); }
$("save").onclick = () => { const c = exportCanvas(1800); if (!c) { toast("Сначала поставь предмет и линзу"); return; } c.toBlob((bl) => { const a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = "optika.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png"); };
if (EMBED) {
  $("toBoard").style.display = ""; $("save").style.display = "none";
  $("toBoard").onclick = () => { let c = exportCanvas(1400); if (!c) { toast("Сначала поставь предмет и линзу"); return; } let data = c.toDataURL("image/png"); if (data.length > 900000) { c = exportCanvas(1000); data = c.toDataURL("image/jpeg", 0.9); } parent.postMessage({ type: "statics_png", data, w: c.width, h: c.height }, "*"); };
}

// ---------------------------------------------------------------- старт
try { const s = lsGet("optics_scene"); if (s) { const d = JSON.parse(s); if (d && Array.isArray(d.parts)) scene = d; } } catch (e) {}
resize(); commit(); setTool("select"); requestAnimationFrame(render);
window.__optics = { get scene() { return scene; }, compute, PRESETS, exportCanvas, givenLines };

window.applyScheme = (d) => { scene = d.scene; sel = null; commit(); };
