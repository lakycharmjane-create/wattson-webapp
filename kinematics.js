// 📈 Конструктор задач: кинематика. Режим 1 — движение по прямой (несколько тел, графики x(t), v(t), a(t), встречи).
// Режим 2 — бросок под углом к горизонту (траектория, время полёта, дальность, высота). Время можно листать ползунком или запустить.
"use strict";
const $ = (id) => document.getElementById(id);
const EMBED = /[?&]embed=1/.test(location.search);
const tg = !EMBED && window.Telegram ? window.Telegram.WebApp : null;
try { if (tg) { tg.ready(); tg.expand(); } } catch (e) {}

const W = 1000, H = 640;
const INK = "#434343", RED = "#E5484D", BLUE = "#5B8DEF", ORG = "#F2994A", GREEN = "#6BA368", PUR = "#8B5CC8", GRAY = "#8A8A8A";
const COLORS = [RED, BLUE, GREEN, PUR, ORG];
const fmt = (x) => String(+Number(x).toPrecision(4)).replace(".", ",");
const num = (v) => { const x = parseFloat(String(v).replace(",", ".")); return Number.isFinite(x) ? x : null; };
const snapq = (v, q) => Math.round(v / q) * q;

let scene = { mode: "line", bodies: [], seq: 1, T: 10, t: 0, g: 10, graph: "x", proj: { v0: 20, ang: 45, h0: 0 } };
let sel = null, hist = [], redoS = [], drag = null, playing = false, lastTs = 0;
const bodyById = (id) => scene.bodies.find((b) => b.id === id);
const colorOf = (b) => COLORS[scene.bodies.indexOf(b) % COLORS.length];
// Тело либо равноускоренное (x0, v0, a), либо задано ломаной v(t) по точкам b.pts = [[t, v], ...] (одинаковые t — скачок скорости; до первой точки и после последней скорость постоянна).
function segAt(p, t) { for (let i = 1; i < p.length; i++) if (t < p[i][0]) return i; return 0; }
function vAt(b, t) {
  if (!b.pts) return b.v0 + b.a * t;
  const p = b.pts, i = segAt(p, t); if (t < p[0][0]) return p[0][1]; if (!i) return p[p.length - 1][1];
  const [t0, v0] = p[i - 1], [t1, v1] = p[i]; return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
}
function aAt(b, t) {
  if (!b.pts) return b.a; const p = b.pts, i = segAt(p, t); if (t < p[0][0] || !i) return 0;
  const [t0, v0] = p[i - 1], [t1, v1] = p[i]; return t1 === t0 ? 0 : (v1 - v0) / (t1 - t0);
}
function xAt(b, t) {
  if (!b.pts) return b.x0 + b.v0 * t + 0.5 * b.a * t * t;
  const p = b.pts; let x = b.x0, tc = Math.min(0, p[0][0]), vc = p[0][1];
  if (t <= p[0][0]) return x + p[0][1] * t;
  x += p[0][1] * p[0][0]; tc = p[0][0];
  for (let i = 1; i < p.length; i++) {
    const [t1, v1] = p[i], te = Math.min(t, t1); if (t1 === tc) { vc = v1; continue; }
    const ve = vc + (v1 - vc) * (te - tc) / (t1 - tc); x += (vc + ve) / 2 * (te - tc);
    if (t <= t1) return x; tc = t1; vc = v1;
  }
  return x + vc * (t - tc);
}
// моменты, в которые стоит взять точку при рисовании графика: равномерная сетка + изломы ломаной
function sampleTimes(b, T, N) {
  const ts = []; for (let i = 0; i <= N; i++) ts.push(T * i / N);
  if (b.pts) for (const q of b.pts) if (q[0] > 0 && q[0] < T) ts.push(q[0] - 1e-7, q[0] + 1e-7);
  return ts.sort((a, c) => a - c);
}

function addBody(extra) {
  const n = scene.bodies.length + 1;
  const b = Object.assign({ id: scene.seq++, name: String(n), x0: 0, v0: 5, a: 0 }, extra || {}); scene.bodies.push(b); return b;
}
// ---------------------------------------------------------------- проекция
function projCalc() {
  const p = scene.proj, g = scene.g, a = p.ang * Math.PI / 180, vx = +(p.v0 * Math.cos(a)).toFixed(9), vy = p.v0 * Math.sin(a), h = Math.max(0, p.h0);
  const disc = vy * vy + 2 * g * h, Tf = (vy + Math.sqrt(Math.max(0, disc))) / g, tUp = vy > 0 ? vy / g : 0;
  return { vx, vy, Tf, L: +(vx * Tf).toFixed(9), Hmax: h + (vy > 0 ? vy * vy / (2 * g) : 0), tUp, h, g };
}
const tMax = () => (scene.mode === "proj" ? Math.max(0.1, projCalc().Tf) : scene.T);

// ---------------------------------------------------------------- рисование: общее
function arrowTo(c, x0, y0, x1, y1, col, lw = 3, dash) {
  const a = Math.atan2(y1 - y0, x1 - x0); c.save(); c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw;
  if (dash) c.setLineDash(dash);
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - 5 * Math.cos(a), y1 - 5 * Math.sin(a)); c.stroke(); c.setLineDash([]);
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - 13 * Math.cos(a - 0.42), y1 - 13 * Math.sin(a - 0.42)); c.lineTo(x1 - 13 * Math.cos(a + 0.42), y1 - 13 * Math.sin(a + 0.42)); c.closePath(); c.fill(); c.restore();
}
function text(c, s, x, y, size = 14, col = INK, align = "center", bold = true) {
  c.save(); c.font = `${bold ? 800 : 600} ${size}px "Segoe UI", system-ui, sans-serif`; c.textAlign = align; c.textBaseline = "middle";
  c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)"; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); c.restore();
}
function niceStep(range, n) { const r = range / n, p = Math.pow(10, Math.floor(Math.log10(r))), m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
const tick = (v) => fmt(Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6));

// ---------------------------------------------------------------- режим «прямая»
const SC = { x0: 60, x1: 960, gy: 285 };       // сцена
const GR = { x0: 100, x1: 950, y0: 380, y1: 560 };  // график
function lineRange() {
  let lo = 0, hi = 0, first = true; const T = scene.T;
  for (const b of scene.bodies) for (let i = 0; i <= 60; i++) { const x = xAt(b, T * i / 60); if (first) { lo = hi = x; first = false; } lo = Math.min(lo, x); hi = Math.max(hi, x); }
  for (const b of scene.bodies) { lo = Math.min(lo, b.x0); hi = Math.max(hi, b.x0); }
  if (hi - lo < 10) { const m = (hi + lo) / 2; lo = m - 5; hi = m + 5; } const pad = (hi - lo) * 0.08; return [lo - pad, hi + pad];
}
function drawScene(c, ui) {
  const [lo, hi] = lineRange(), sx = (x) => SC.x0 + (x - lo) / (hi - lo) * (SC.x1 - SC.x0), t = scene.t;
  c.save(); c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.moveTo(SC.x0 - 20, SC.gy); c.lineTo(SC.x1 + 10, SC.gy); c.stroke();
  const st = niceStep(hi - lo, 9); for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) { const x = sx(v); c.beginPath(); c.moveTo(x, SC.gy); c.lineTo(x, SC.gy + 9); c.stroke(); text(c, tick(v), x, SC.gy + 24, 13, "#6B6B72", "center", true); }
  text(c, "x, м", SC.x1 + 14, SC.gy + 24, 14, INK, "center", true); c.restore();
  const smp = (b) => sampleTimes(b, scene.T, 40), vmax = Math.max(1e-9, ...scene.bodies.flatMap((b) => smp(b).map((q) => Math.abs(vAt(b, q))))), amax = Math.max(1e-9, ...scene.bodies.flatMap((b) => smp(b).map((q) => Math.abs(aAt(b, q)))));
  scene.bodies.forEach((b, i) => {
    const col = colorOf(b);
    for (let k = 0; k <= scene.T + 1e-9; k += scene.T <= 12 ? 1 : scene.T / 10) { const x = sx(xAt(b, k)); c.fillStyle = col; c.globalAlpha = .35; c.beginPath(); c.arc(x, SC.gy - 5, 3.5, 0, 6.2832); c.fill(); c.globalAlpha = 1; }
    const x = sx(xAt(b, t)), top = SC.gy - 31 - i * 48;
    c.fillStyle = col; c.globalAlpha = .9; c.strokeStyle = INK; c.lineWidth = ui && sel === b.id ? 5 : 3.5; if (ui && sel === b.id) c.strokeStyle = ORG;
    if (i) { c.save(); c.strokeStyle = col; c.globalAlpha = .5; c.setLineDash([3, 5]); c.lineWidth = 2; c.beginPath(); c.moveTo(x, top + 26); c.lineTo(x, SC.gy); c.stroke(); c.restore(); }
    c.beginPath(); c.roundRect(x - 24, top, 48, 26, 7); c.fill(); c.globalAlpha = 1; c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(x - 12, top + 27, 4.5, 0, 6.2832); c.arc(x + 12, top + 27, 4.5, 0, 6.2832); c.fill();
    text(c, b.name, x, top + 13, 16, "#fff", "center", true);
    if ($("showV").checked) {
      const v = vAt(b, t), a = aAt(b, t), yv = top - 8;
      if (Math.abs(v) > 1e-6) { const L = Math.max(16, Math.abs(v) / vmax * 110) * Math.sign(v); arrowTo(c, x, yv, x + L, yv, BLUE, 3.5); text(c, "v", x + L + Math.sign(L) * 12, yv - 9, 13, BLUE); }
      if (Math.abs(a) > 1e-6) { const L = Math.max(16, Math.abs(a) / amax * 90) * Math.sign(a), y2 = yv - 12; arrowTo(c, x, y2, x + L, y2, RED, 3.5); text(c, "a", x + L + Math.sign(L) * 12, y2 - 9, 13, RED); }
    }
  });
}
function drawGraph(c, ui) {
  const T = scene.T, g = scene.graph, f = g === "x" ? xAt : g === "v" ? vAt : aAt, N = 100;
  let lo = 0, hi = 0; for (const b of scene.bodies) for (const t of sampleTimes(b, T, N)) { const v = f(b, t); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const px = (t) => GR.x0 + t / T * (GR.x1 - GR.x0), py = (v) => GR.y1 - (v - lo) / (hi - lo) * (GR.y1 - GR.y0);
  c.save(); c.strokeStyle = "#e4e4ea"; c.lineWidth = 1.5; c.fillStyle = "#6B6B72";
  const sy = niceStep(hi - lo, 6), st = niceStep(T, 10);
  for (let v = Math.ceil(lo / sy) * sy; v <= hi; v += sy) { c.beginPath(); c.moveTo(GR.x0, py(v)); c.lineTo(GR.x1, py(v)); c.stroke(); text(c, tick(v), GR.x0 - 10, py(v), 13, "#6B6B72", "right", true); }
  for (let t = 0; t <= T + 1e-9; t += st) { c.beginPath(); c.moveTo(px(t), GR.y0); c.lineTo(px(t), GR.y1); c.stroke(); text(c, tick(t), px(t), GR.y1 + 16, 13, "#6B6B72", "center", true); }
  c.strokeStyle = INK; c.lineWidth = 3; const y0 = Math.max(GR.y0, Math.min(GR.y1, py(0)));
  c.beginPath(); c.moveTo(GR.x0, y0); c.lineTo(GR.x1 + 6, y0); c.stroke(); c.beginPath(); c.moveTo(GR.x0, GR.y0 - 8); c.lineTo(GR.x0, GR.y1); c.stroke();
  c.restore();
  arrowTo(c, GR.x1 - 4, y0, GR.x1 + 14, y0, INK, 3); arrowTo(c, GR.x0, GR.y0 + 4, GR.x0, GR.y0 - 14, INK, 3);
  text(c, "t, с", GR.x1 + 12, y0 + 16, 14, INK); text(c, g === "x" ? "x, м" : g === "v" ? "v, м/с" : "a, м/с²", GR.x0 + 6, GR.y0 - 18, 14, INK, "left");
  scene.bodies.forEach((b) => {
    c.save(); c.strokeStyle = colorOf(b); c.lineWidth = 4; c.lineJoin = "round"; c.beginPath();
    sampleTimes(b, T, N).forEach((t, i) => { const X = px(t), Y = py(f(b, t)); i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.stroke();
    if (ui || true) { const tt = Math.min(scene.t, T), X = px(tt), Y = py(f(b, tt)); c.fillStyle = colorOf(b); c.strokeStyle = "#fff"; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, 7, 0, 6.2832); c.fill(); c.stroke(); }
    c.restore();
  });
  c.save(); c.strokeStyle = ORG; c.lineWidth = 2.5; c.setLineDash([7, 6]); const tx = px(Math.min(scene.t, T)); c.beginPath(); c.moveTo(tx, GR.y0); c.lineTo(tx, GR.y1); c.stroke(); c.restore();
  if (g === "x") for (const m of meetings()) { const X = px(m.t), Y = py(m.x); c.fillStyle = "#fff"; c.strokeStyle = INK; c.lineWidth = 3.5; c.beginPath(); c.arc(X, Y, 8, 0, 6.2832); c.fill(); c.stroke(); text(c, `t = ${fmt(m.t)} с`, X, Y - 20, 13, INK); }
}
function meetings() {
  const out = [], T = scene.T, B = scene.bodies;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    if (B[i].pts || B[j].pts) {   // хотя бы одно тело задано ломаной — ищем встречи численно
      const d = (t) => xAt(B[i], t) - xAt(B[j], t), M = 600; let prev = d(0);
      for (let k = 1; k <= M; k++) { const t1 = T * k / M, cur = d(t1); if (prev === 0 || prev * cur < 0) { let lo = T * (k - 1) / M, hi = t1; for (let z = 0; z < 40; z++) { const mid = (lo + hi) / 2; (d(lo) * d(mid) <= 0) ? (hi = mid) : (lo = mid); } if (!out.length || out[out.length - 1].i !== i || out[out.length - 1].j !== j || Math.abs(out[out.length - 1].t - hi) > 1e-3) out.push({ i, j, t: hi, x: xAt(B[i], hi) }); } prev = cur; }
      continue;
    }
    const A = 0.5 * (B[i].a - B[j].a), Bq = B[i].v0 - B[j].v0, C = B[i].x0 - B[j].x0, roots = [];
    if (Math.abs(A) < 1e-9) { if (Math.abs(Bq) > 1e-9) roots.push(-C / Bq); } else { const D = Bq * Bq - 4 * A * C; if (D >= 0) { roots.push((-Bq + Math.sqrt(D)) / (2 * A)); if (D > 1e-12) roots.push((-Bq - Math.sqrt(D)) / (2 * A)); } }
    for (const t of roots) if (t >= -1e-9 && t <= T + 1e-9) out.push({ i, j, t: Math.max(0, t), x: xAt(B[i], Math.max(0, t)) });
  }
  return out.sort((a, b) => a.t - b.t);
}

// ---------------------------------------------------------------- режим «бросок»
function drawProj(c) {
  const P = projCalc(), p = scene.proj, g = scene.g;
  const x0 = 80, gy = 560, availW = 860, availH = 400, s = Math.min(availW / Math.max(P.L, 1), availH / Math.max(P.Hmax, 1)) * 0.92, X = (x) => x0 + x * s, Y = (y) => gy - y * s;
  c.save(); c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(30, gy); c.lineTo(980, gy); c.stroke();
  c.lineWidth = 2; for (let x = 30; x < 980; x += 18) { c.beginPath(); c.moveTo(x, gy); c.lineTo(x - 10, gy + 12); c.stroke(); }
  if (P.h > 0) { c.fillStyle = "#EEF0F6"; c.strokeStyle = INK; c.lineWidth = 3.5; c.beginPath(); c.rect(x0 - 58, Y(P.h), 58, P.h * s); c.fill(); c.stroke(); }
  c.setLineDash([3, 9]); c.lineCap = "round"; c.strokeStyle = GRAY; c.lineWidth = 3; c.beginPath();
  for (let i = 0; i <= 80; i++) { const t = P.Tf * i / 80, xx = X(P.vx * t), yy = Y(P.h + P.vy * t - 0.5 * g * t * t); i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); c.setLineDash([]); c.restore();
  if (P.Hmax > P.h + 0.01) { const tx = X(P.vx * P.tUp); c.save(); c.strokeStyle = "#b8b8c2"; c.lineWidth = 2; c.setLineDash([6, 5]); c.beginPath(); c.moveTo(tx, Y(P.Hmax)); c.lineTo(tx, gy); c.stroke(); c.restore(); text(c, `H = ${fmt(P.Hmax)} м`, tx + 8, Y(P.Hmax / 2), 14, GREEN, "left"); }
  text(c, `L = ${fmt(P.L)} м`, X(P.L / 2), gy + 30, 15, GREEN);
  arrowTo(c, X(0), gy + 46, X(P.L), gy + 46, GREEN, 3); arrowTo(c, X(P.L), gy + 46, X(0), gy + 46, GREEN, 3);
  const t = Math.min(scene.t, P.Tf), bx = X(P.vx * t), by = Y(P.h + P.vy * t - 0.5 * g * t * t), vy = P.vy - g * t, vs = 3.2;
  if ($("showV").checked) { arrowTo(c, bx, by, bx + P.vx * vs, by, ORG, 3, [6, 4]); arrowTo(c, bx, by, bx, by - vy * vs, ORG, 3, [6, 4]); arrowTo(c, bx, by, bx + P.vx * vs, by - vy * vs, BLUE, 4.5); text(c, "v", bx + P.vx * vs + 12, by - vy * vs - 10, 15, BLUE); }
  c.fillStyle = RED; c.strokeStyle = INK; c.lineWidth = 3.5; c.beginPath(); c.arc(bx, by, 11, 0, 6.2832); c.fill(); c.stroke();
  const a = p.ang * Math.PI / 180; if ($("showV").checked && t < 1e-9 && p.v0 > 0) { c.save(); c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.arc(bx, by, 42, 0, -a, true); c.stroke(); c.restore(); text(c, `${fmt(p.ang)}°`, bx + 54, by - 10 - 12 * Math.sin(a), 14, INK, "left"); }
}

// ---------------------------------------------------------------- холст
const cv = $("cv"), ctx = cv.getContext("2d");
let dpr = 1, S = 1, OX = 0, OY = 0, cssW = 0, cssH = 0, dirty = true;
function resize() { const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1; cssW = r.width; cssH = r.height; cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr); S = Math.min(cssW / W, cssH / H); OX = (cssW - W * S) / 2; OY = (cssH - H * S) / 2; dirty = true; }
window.addEventListener("resize", resize);
function paint(c, ui) {
  c.lineJoin = "round"; c.lineCap = "round";
  if (scene.mode === "proj") { drawProj(c); return; }
  if (!scene.bodies.length) { text(c, "Нажми «Тело» сверху или выбери пример", W / 2, H / 2 - 40, 21, GRAY, "center", false); return; }
  drawScene(c, ui); drawGraph(c, ui);
}
function render(ts) {
  if (playing) { const dt = Math.min(0.05, (ts - lastTs) / 1000); scene.t += dt * (scene.mode === "proj" ? 1 : Math.max(1, scene.T / 10)); if (scene.t >= tMax()) { scene.t = tMax(); stopPlay(); } syncTime(); dirty = true; }
  lastTs = ts;
  if (dirty) {
    dirty = false; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cssW, cssH); ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * OX, dpr * OY);
    ctx.fillStyle = "#e4e4ea"; for (let gx = 0; gx <= W; gx += 40) for (let gy = 0; gy <= H; gy += 40) { ctx.beginPath(); ctx.arc(gx, gy, 1.6, 0, 6.2832); ctx.fill(); }
    paint(ctx, true);
  }
  requestAnimationFrame(render);
}
const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - OX) / S, y: (e.clientY - r.top - OY) / S }; };
const invalidate = () => { dirty = true; };

// ---------------------------------------------------------------- время
function syncTime() { const T = tMax(); $("tSlider").value = Math.round(scene.t / T * 1000); $("tv").textContent = fmt(+scene.t.toFixed(2)); updateResult(); }
$("tSlider").oninput = () => { scene.t = $("tSlider").value / 1000 * tMax(); $("tv").textContent = fmt(+scene.t.toFixed(2)); updateResult(); invalidate(); };
function stopPlay() { playing = false; $("play").classList.remove("on"); $("play").querySelector(".t").textContent = "Пуск"; }
$("play").onclick = () => { if (playing) { stopPlay(); return; } if (scene.t >= tMax() - 1e-6) scene.t = 0; playing = true; $("play").classList.add("on"); $("play").querySelector(".t").textContent = "Пауза"; };

// ---------------------------------------------------------------- история
const lsGet = (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const snapJSON = () => { const o = { ...scene, t: 0 }; return JSON.stringify(o); };
function commit() { const s = snapJSON(); if (hist[hist.length - 1] === s) return; hist.push(s); if (hist.length > 80) hist.shift(); redoS = []; lsSet("kin_scene", s); syncUI(); }
function restore(s) { const t = scene.t; scene = JSON.parse(s); scene.t = Math.min(t, tMax()); sel = null; lsSet("kin_scene", s); syncUI(); }
function undo() { if (hist.length < 2) return; redoS.push(hist.pop()); restore(hist[hist.length - 1]); }
function redo() { if (!redoS.length) return; const s = redoS.pop(); hist.push(s); restore(s); }

// ---------------------------------------------------------------- свойства и результат
const inp = (k, v) => `<input type="text" data-k="${k}" inputmode="decimal" value="${v == null ? "" : fmt(v)}" autocomplete="off">`;
const fld = (label, input, unit) => `<div class="fld"><label>${label}</label>${input}${unit ? `<span class="u">${unit}</span>` : ""}</div>`;
function renderProps() {
  const el = $("props");
  if (scene.mode === "proj") {
    const p = scene.proj;
    el.innerHTML = fld("Начальная скорость v₀", inp("v0", p.v0), "м/с") + fld("Угол к горизонту α", inp("ang", p.ang), "°") + fld("Начальная высота h₀", inp("h0", p.h0), "м") + fld("g", `<select data-k="g"><option value="10"${scene.g === 10 ? " selected" : ""}>10 м/с²</option><option value="9.8"${scene.g === 9.8 ? " selected" : ""}>9,8 м/с²</option></select>`);
    el.querySelectorAll("[data-k]").forEach((i) => { const k = i.dataset.k; if (i.tagName === "SELECT") { i.onchange = () => { scene.g = +i.value; syncTimeRange(); commit(); }; return; }
      i.oninput = () => { const v = num(i.value); if (v == null) return; if (k === "v0" && v <= 0) return; if (k === "ang" && (v < -90 || v > 90)) return; if (k === "h0" && v < 0) return; p[k] = v; syncTimeRange(); invalidate(); refreshGiven(); };
      i.onchange = () => commit(); });
    return;
  }
  const b = sel && bodyById(sel);
  if (!b) { el.innerHTML = `<div class="empty">Добавь тела кнопкой «Тело» и нажми на тело, чтобы задать x₀, v₀ и a. Тело можно перетащить по оси. Время листай ползунком или нажми «Пуск». Длительность опыта:</div>` + fld("Время T", inp("T", scene.T), "с"); bindT(el); return; }
  if (b.pts) {
    el.innerHTML = `<div class="empty" style="margin-bottom:4px"><b>Тело ${b.name}</b> — скорость задана графиком</div>` + fld("Название", `<input type="text" data-k="name" value="${b.name}" autocomplete="off">`) + fld("Начальная координата x₀", inp("x0", b.x0), "м") + `<div class="fld"><label>Точки графика v(t): «время:скорость»</label><input type="text" data-k="pts" value="${ptsStr(b.pts)}" autocomplete="off"></div><div class="empty">Между точками скорость меняется линейно. Два раза одно время — скачок скорости.</div>` + fld("Время T", inp("T", scene.T), "с") + `<div class="row"><button class="btn red" id="del">Удалить</button></div>`;
    el.querySelectorAll("input[data-k]").forEach((i) => { const k = i.dataset.k; if (k === "T") return;
      i.oninput = () => { if (k === "name") b.name = i.value.slice(0, 3); else if (k === "pts") { const q = parsePts(i.value); if (!q) return; b.pts = q; b.v0 = q[0][1]; } else { const v = num(i.value); if (v == null) return; b[k] = v; } invalidate(); refreshGiven(); updateResult(); };
      i.onchange = () => commit(); });
    bindT(el); $("del").onclick = () => { scene.bodies = scene.bodies.filter((q) => q.id !== b.id); sel = null; commit(); }; return;
  }
  el.innerHTML = `<div class="empty" style="margin-bottom:4px"><b>Тело ${b.name}</b></div>` + fld("Название", `<input type="text" data-k="name" value="${b.name}" autocomplete="off">`) + fld("Начальная координата x₀", inp("x0", b.x0), "м") + fld("Начальная скорость v₀", inp("v0", b.v0), "м/с") + fld("Ускорение a", inp("a", b.a), "м/с²") + `<div class="empty">Скорость и ускорение со знаком: минус — против оси x.</div>` + fld("Время T", inp("T", scene.T), "с") + `<div class="row"><button class="btn red" id="del">Удалить</button></div>`;
  el.querySelectorAll("input[data-k]").forEach((i) => { const k = i.dataset.k;
    if (k === "T") return; i.oninput = () => { if (k === "name") { b.name = i.value.slice(0, 3); } else { const v = num(i.value); if (v == null) return; b[k] = v; } invalidate(); refreshGiven(); updateResult(); };
    i.onchange = () => commit(); });
  bindT(el); $("del").onclick = () => { scene.bodies = scene.bodies.filter((q) => q.id !== b.id); sel = null; commit(); };
}
const ptsStr = (p) => p.map((q) => `${fmt(q[0])}:${fmt(q[1])}`).join("; ");
function parsePts(str) {
  const out = []; for (const part of String(str).split(/;+/)) { const m = part.trim().split(/[:\s]+/); if (m.length !== 2) { if (part.trim() === "") continue; return null; } const t = num(m[0]), v = num(m[1]); if (t == null || v == null || t < 0) return null; out.push([t, v]); }
  if (out.length < 2) return null; for (let i = 1; i < out.length; i++) if (out[i][0] < out[i - 1][0]) return null; return out;
}
function bindT(el) { const i = el.querySelector('input[data-k="T"]'); if (!i) return; i.oninput = () => { const v = num(i.value); if (v == null || v <= 0 || v > 600) return; scene.T = v; scene.t = Math.min(scene.t, v); syncTime(); invalidate(); }; i.onchange = () => commit(); }
function syncTimeRange() { scene.t = Math.min(scene.t, tMax()); syncTime(); }
function givenLines() {
  if (scene.mode === "proj") { const p = scene.proj, L = [`Тело брошено с начальной скоростью v₀ = ${fmt(p.v0)} м/с под углом α = ${fmt(p.ang)}° к горизонту`]; L.push(p.h0 > 0 ? `Начальная высота h₀ = ${fmt(p.h0)} м` : "Бросок с поверхности земли"); L.push(`g = ${fmt(scene.g)} м/с², сопротивлением воздуха пренебречь`); return L; }
  const L = scene.bodies.map((b) => b.pts ? `Тело ${b.name}: x₀ = ${fmt(b.x0)} м, скорость по графику: ${b.pts.map((q) => `(${fmt(q[0])}; ${fmt(q[1])})`).join(", ")}` : `Тело ${b.name}: x₀ = ${fmt(b.x0)} м, v₀ = ${fmt(b.v0)} м/с${b.a ? `, a = ${fmt(b.a)} м/с²` : " (равномерно)"}`);
  if (L.length) L.push("Ось x направлена вправо");
  return L;
}
function refreshGiven() { const l = givenLines(); $("given").textContent = l.length ? l.join("\n") : "Пока ничего нет."; }
function updateResult() {
  const L = [], t = scene.t;
  if (scene.mode === "proj") {
    const P = projCalc(), tt = Math.min(t, P.Tf), vy = P.vy - P.g * tt;
    L.push(`Время полёта: ${fmt(P.Tf)} с`, `Дальность: ${fmt(P.L)} м`, `Максимальная высота: ${fmt(P.Hmax)} м${P.vy > 0 ? ` (через ${fmt(P.tUp)} с)` : ""}`, `Скорость при падении: ${fmt(Math.hypot(P.vx, P.vy - P.g * P.Tf))} м/с`, "", `В момент t = ${fmt(+tt.toFixed(2))} с:`, `x = ${fmt(P.vx * tt)} м, y = ${fmt(P.h + P.vy * tt - 0.5 * P.g * tt * tt)} м`, `vₓ = ${fmt(P.vx)} м/с, v_y = ${fmt(vy)} м/с, v = ${fmt(Math.hypot(P.vx, vy))} м/с`);
  } else {
    if (!scene.bodies.length) L.push("Добавь тело.");
    for (const b of scene.bodies) {
      const v = vAt(b, t), x = xAt(b, t), stop = !b.pts && b.a !== 0 && -b.v0 / b.a > 0 && -b.v0 / b.a <= scene.T ? `, останавливается при t = ${fmt(-b.v0 / b.a)} с` : "";
      L.push(`Тело ${b.name}: x = ${fmt(+x.toFixed(3))} м, v = ${fmt(+v.toFixed(3))} м/с${b.pts ? `, a = ${fmt(+aAt(b, t).toFixed(3))} м/с²` : ""}${stop}`);
    }
    const m = meetings(); if (scene.bodies.length > 1) L.push("", m.length ? m.map((q) => `Встреча тел ${scene.bodies[q.i].name} и ${scene.bodies[q.j].name}: t = ${fmt(+q.t.toFixed(3))} с, x = ${fmt(+q.x.toFixed(3))} м`).join("\n") : "Тела не встречаются за время T.");
  }
  $("forces").textContent = L.join("\n");
}
function syncUI() {
  document.querySelectorAll("[data-line]").forEach((e) => (e.style.display = scene.mode === "line" ? "" : "none"));
  $("undo").disabled = hist.length < 2; $("redo").disabled = !redoS.length; $("clear").disabled = scene.mode === "line" && !scene.bodies.length;
  $("mode").value = scene.mode; document.querySelectorAll("[data-graph]").forEach((b) => { b.classList.toggle("on", b.dataset.graph === scene.graph); b.style.display = scene.mode === "line" ? "" : "none"; });
  $("addB").style.display = scene.mode === "line" ? "" : "none";
  renderProps(); refreshGiven(); syncTimeRange(); hintUpdate(); invalidate();
}
function hintUpdate() {
  $("hint").textContent = scene.mode === "proj" ? "Меняй скорость и угол справа — траектория перестроится." : scene.bodies.length ? "Тяни тело по оси, чтобы изменить x₀. Нажми — справа его числа." : "";
  $("hint").parentNode.classList.toggle("none", !$("hint").textContent);
}
document.querySelectorAll("[data-graph]").forEach((b) => (b.onclick = () => { scene.graph = b.dataset.graph; commit(); syncUI(); }));
$("mode").onchange = () => { scene.mode = $("mode").value; scene.t = 0; stopPlay(); sel = null; commit(); };
$("addB").onclick = () => { if (scene.bodies.length >= 5) return; const b = addBody({ x0: scene.bodies.length * 5, v0: 5 - scene.bodies.length * 2 }); sel = b.id; commit(); };
$("undo").onclick = undo; $("redo").onclick = redo;
$("clear").onclick = () => { scene.bodies = []; sel = null; scene.t = 0; commit(); };
$("showV").onchange = invalidate; $("capt").onchange = () => { scene.capt = $("capt").checked; };

// ---------------------------------------------------------------- ввод (перетаскивание тел)
function hitBody(w) {
  if (scene.mode !== "line") return null; const [lo, hi] = lineRange(), sx = (x) => SC.x0 + (x - lo) / (hi - lo) * (SC.x1 - SC.x0);
  for (const b of [...scene.bodies].reverse()) { const x = sx(xAt(b, scene.t)); if (Math.abs(w.x - x) < 30 && w.y > SC.gy - 60 && w.y < SC.gy + 12) return b; } return null;
}
cv.addEventListener("pointerdown", (e) => { const w = toWorld(e); cv.setPointerCapture(e.pointerId); const b = hitBody(w); sel = b ? b.id : null; renderProps(); invalidate(); if (b) { const [lo, hi] = lineRange(); drag = { id: b.id, w0: w.x, x0: b.x0, k: (hi - lo) / (SC.x1 - SC.x0), moved: false, lo, hi }; } });
cv.addEventListener("pointermove", (e) => { if (!drag) return; const b = bodyById(drag.id); if (!b) return; const w = toWorld(e), nx = snapq(drag.x0 + (w.x - drag.w0) * drag.k, 0.5); if (nx !== b.x0) { b.x0 = nx; drag.moved = true; renderProps(); refreshGiven(); updateResult(); invalidate(); } });
const endPtr = () => { if (drag) { const m = drag.moved; drag = null; if (m) commit(); } };
cv.addEventListener("pointerup", endPtr); cv.addEventListener("pointercancel", endPtr);
window.addEventListener("keydown", (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.key === "Delete" || e.key === "Backspace") && sel && scene.mode === "line") { scene.bodies = scene.bodies.filter((q) => q.id !== sel); sel = null; commit(); }
});

// ---------------------------------------------------------------- примеры
const PRESETS = {
  "Равномерное движение": () => { scene.mode = "line"; scene.T = 10; scene.bodies = []; addBody({ x0: 0, v0: 4, a: 0 }); },
  "Равноускоренное: разгон": () => { scene.mode = "line"; scene.T = 8; scene.bodies = []; addBody({ x0: 0, v0: 0, a: 2 }); },
  "Торможение до остановки": () => { scene.mode = "line"; scene.T = 8; scene.bodies = []; addBody({ x0: 0, v0: 12, a: -3 }); },
  "Встреча навстречу": () => { scene.mode = "line"; scene.T = 10; scene.bodies = []; addBody({ x0: 0, v0: 3, a: 0 }); addBody({ x0: 30, v0: -2, a: 0 }); },
  "Погоня: догнать": () => { scene.mode = "line"; scene.T = 12; scene.bodies = []; addBody({ x0: 0, v0: 10, a: 0 }); addBody({ x0: 20, v0: 0, a: 2 }); },
  "Два тела с ускорением": () => { scene.mode = "line"; scene.T = 10; scene.bodies = []; addBody({ x0: 0, v0: 0, a: 2 }); addBody({ x0: 40, v0: 4, a: -1 }); },
  "Бросок под углом 45°": () => { scene.mode = "proj"; scene.proj = { v0: 20, ang: 45, h0: 0 }; },
  "Горизонтальный бросок с высоты": () => { scene.mode = "proj"; scene.proj = { v0: 10, ang: 0, h0: 20 }; },
  "Тело брошено вверх": () => { scene.mode = "proj"; scene.proj = { v0: 20, ang: 90, h0: 0 }; },
};
for (const k of Object.keys(PRESETS)) { const op = document.createElement("option"); op.value = k; op.textContent = k; $("presets").appendChild(op); }
$("presets").onchange = () => { const k = $("presets").value; $("presets").value = ""; if (!k) return; stopPlay(); sel = null; scene.t = 0; PRESETS[k](); commit(); };

// ---------------------------------------------------------------- экспорт
function exportCanvas(maxPx) {
  if (scene.mode === "line" && !scene.bodies.length) return null;
  const lines = scene.capt !== false ? givenLines() : [], capH = lines.length ? 26 * lines.length + 60 : 0, bw = W, bh = 640;
  const scale = Math.min(2, maxPx / Math.max(bw, bh + capH)), c = document.createElement("canvas"); c.width = Math.round(bw * scale); c.height = Math.round((bh + capH) * scale);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.setTransform(scale, 0, 0, scale, 0, 0); paint(g, false);
  if (lines.length) {
    const top = bh + 10, ph = 26 * lines.length + 40; g.fillStyle = "#FEF1E2"; g.beginPath(); g.roundRect(12, top - 6, bw - 24, ph, 14); g.fill(); g.fillStyle = "#F2994A"; g.beginPath(); g.roundRect(12, top - 6, 9, ph, 5); g.fill();
    const plain = (t, x, y, size, col) => { g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`; g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(t, x, y); };
    plain("Дано", 36, top + 14, 18, "#D97C26"); lines.forEach((l, i) => plain(l, 36, top + 40 + i * 26, 17, INK));
  }
  return c;
}
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("show"), 2200); }
$("save").onclick = () => { const c = exportCanvas(1800); if (!c) { toast("Сначала добавь тело"); return; } c.toBlob((bl) => { const a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = "kinematika.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png"); };
if (EMBED) {
  $("toBoard").style.display = ""; $("save").style.display = "none";
  $("toBoard").onclick = () => { let c = exportCanvas(1400); if (!c) { toast("Сначала добавь тело"); return; } let data = c.toDataURL("image/png"); if (data.length > 900000) { c = exportCanvas(1000); data = c.toDataURL("image/jpeg", 0.9); } parent.postMessage({ type: "statics_png", data, w: c.width, h: c.height }, "*"); };
}

// ---------------------------------------------------------------- старт
try { const s = lsGet("kin_scene"); if (s) { const d = JSON.parse(s); if (d && Array.isArray(d.bodies)) { scene = Object.assign(scene, d); scene.t = 0; } } } catch (e) {}
resize(); commit(); requestAnimationFrame(render);
window.__kin = { get scene() { return scene; }, PRESETS, meetings, projCalc, exportCanvas };

window.applyScheme = (d) => { scene = Object.assign({ mode: "line", bodies: [], seq: 99, T: 10, t: 0, g: 10, graph: "x", proj: { v0: 20, ang: 45, h0: 0 } }, d.scene); scene.t = 0; sel = null; commit(); };
