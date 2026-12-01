// ⚡ Конструктор задач: электрические цепи. Провода, источники, резисторы, лампы, ключи, амперметр и вольтметр.
// Рисуешь мышью/пальцем от точки до точки сетки; в режиме «Опыт» токи и напряжения считаются сами (метод узловых потенциалов).
"use strict";
const $ = (id) => document.getElementById(id);
const EMBED = /[?&]embed=1/.test(location.search);
const tg = !EMBED && window.Telegram ? window.Telegram.WebApp : null;
try { if (tg) { tg.ready(); tg.expand(); } } catch (e) {}

const W = 1000, H = 640, G = 40;                   // сцена и шаг сетки
const INK = "#434343", FILL = "#D9E4F7", RED = "#E5484D", BLUE = "#5B8DEF", SEL = "#F2994A", GREEN = "#6BA368", YEL = "#FFE9A3";
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const sub = (s) => String(s || "").replace(/(\D)(\d+)$/u, (m, a, d) => a + [...d].map((c) => SUB[c]).join(""));
const fmt = (x) => String(+Number(x).toPrecision(4)).replace(".", ",");
const num = (v) => { const x = parseFloat(String(v).replace(",", ".")); return Number.isFinite(x) ? x : null; };
const snap = (v) => Math.round(v / G) * G;

let scene = { parts: [], seq: 1 };
let sel = null, tool = "select", sim = false, drawing = null, drag = null, hist = [], redoS = [];
const byId = (id) => scene.parts.find((p) => p.id === id);
const nid = () => scene.seq++;
const NAMES = { bat: "ε", res: "R", lamp: "L", sw: "K", amp: "A", volt: "V", wire: "" };
const TYPE = { bat: "Источник", res: "Резистор", lamp: "Лампа", sw: "Ключ", amp: "Амперметр", volt: "Вольтметр", wire: "Провод" };
const MIN_LEN = { bat: 80, res: 120, lamp: 80, sw: 80, amp: 80, volt: 80, wire: G };

function addPart(kind, a, b, extra) {
  const cnt = scene.parts.filter((p) => p.kind === kind).length + 1;
  const p = Object.assign({ id: nid(), kind, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } },
    kind === "bat" ? { emf: 12, r: 0, name: "ε" + cnt } : kind === "res" ? { R: 10, name: "R" + cnt } : kind === "lamp" ? { R: 10, name: "L" + cnt } :
    kind === "sw" ? { closed: true, name: "K" + (cnt > 1 ? cnt : "") } : kind === "amp" ? { name: "A" + (cnt > 1 ? cnt : "") } : kind === "volt" ? { name: "V" + (cnt > 1 ? cnt : "") } : {}, extra || {});
  scene.parts.push(p); return p;
}

// ---------------------------------------------------------------- расчёт: узловые потенциалы
const RW = 1e-7;                                    // сопротивление провода/ключа/амперметра
function solve() {
  const bats = scene.parts.filter((p) => p.kind === "bat");
  if (!bats.length) return null;
  const idx = new Map(); const nodeOf = (pt) => { const k = pt.x + "," + pt.y; if (!idx.has(k)) idx.set(k, idx.size); return idx.get(k); };
  const br = [];                                    // ветви: {p, i, j, g, e}
  for (const p of scene.parts) {
    const i = nodeOf(p.a), j = nodeOf(p.b); let g = 0, e = 0;
    if (p.kind === "wire" || p.kind === "amp") g = 1 / RW; else if (p.kind === "sw") g = p.closed ? 1 / RW : 0;
    else if (p.kind === "res" || p.kind === "lamp") g = 1 / Math.max(RW, p.R || RW); else if (p.kind === "volt") g = 1e-12;
    else if (p.kind === "bat") { g = 1 / Math.max(RW, p.r || 0); e = p.emf || 0; }
    br.push({ p, i, j, g, e });
  }
  const n = idx.size, gnd = nodeOf(bats[0].a);
  const A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (const b of br) {
    if (!b.g || b.i === b.j) continue;
    A[b.i][b.i] += b.g; A[b.j][b.j] += b.g; A[b.i][b.j] -= b.g; A[b.j][b.i] -= b.g;
    A[b.i][n] -= b.g * b.e; A[b.j][n] += b.g * b.e;
  }
  for (let k = 0; k < n; k++) A[k][k] += 1e-15;
  for (let c = 0; c <= n; c++) A[gnd][c] = 0; A[gnd][gnd] = 1;
  for (let c = 0; c < n; c++) {                      // Гаусс с выбором главного элемента
    let m = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    if (Math.abs(A[m][c]) < 1e-24) continue; [A[c], A[m]] = [A[m], A[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  const V = A.map((row, i) => (Math.abs(row[i]) > 1e-18 ? row[n] / row[i] : 0));
  const res = new Map();
  for (const b of br) { const U = V[b.i] - V[b.j], I = b.g ? b.g * (U + b.e) : 0; res.set(b.p.id, { U, I, uT: b.p.kind === "bat" ? V[b.j] - V[b.i] : null }); }
  return res;
}

// ---------------------------------------------------------------- рисование
function arrow(c, x0, y0, x1, y1, col, lw = 3) {
  const a = Math.atan2(y1 - y0, x1 - x0); c.save(); c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw;
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - 6 * Math.cos(a), y1 - 6 * Math.sin(a)); c.stroke();
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - 11 * Math.cos(a - 0.45), y1 - 11 * Math.sin(a - 0.45)); c.lineTo(x1 - 11 * Math.cos(a + 0.45), y1 - 11 * Math.sin(a + 0.45)); c.closePath(); c.fill(); c.restore();
}
function text(c, s, x, y, size = 15, col = INK, align = "center", bold = true, halo = true) {
  c.save(); c.font = `${bold ? 800 : 600} ${size}px "Segoe UI", system-ui, sans-serif`; c.textAlign = align; c.textBaseline = "middle";
  if (halo) { c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)"; c.strokeText(s, x, y); }
  c.fillStyle = col; c.fillText(s, x, y); c.restore();
}
function pill(c, s, x, y, col) {
  c.save(); c.font = '800 13px "Segoe UI", system-ui, sans-serif'; const w = c.measureText(s).width + 14;
  c.fillStyle = "rgba(255,255,255,.96)"; c.strokeStyle = col; c.lineWidth = 2.2; c.beginPath(); c.roundRect(x - w / 2, y - 11, w, 22, 8); c.fill(); c.stroke(); c.restore();
  text(c, s, x, y, 13, col, "center", true, false);
}
let maxLampP = 0;
function drawPart(c, p, picked, r) {
  const dx = p.b.x - p.a.x, dy = p.b.y - p.a.y, L = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx), col = picked ? SEL : INK;
  c.save(); c.translate(p.a.x, p.a.y); c.rotate(ang); c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = col; c.fillStyle = "#fff"; c.lineWidth = picked ? 5.5 : 4;
  const mid = L / 2, lead = (a, b) => { c.beginPath(); c.moveTo(a, 0); c.lineTo(b, 0); c.stroke(); };
  if (p.kind === "wire") lead(0, L);
  else if (p.kind === "res") { lead(0, mid - 30); lead(mid + 30, L); c.beginPath(); c.roundRect(mid - 30, -12, 60, 24, 5); c.fillStyle = "#fff"; c.fill(); c.stroke(); }
  else if (p.kind === "lamp") {
    lead(0, mid - 18); lead(mid + 18, L); const P = r ? r.I * r.I * p.R : 0, k = maxLampP > 0 ? Math.min(1, P / maxLampP) : 0;
    if (sim && k > 0.02) { const gr = c.createRadialGradient(mid, 0, 4, mid, 0, 46); gr.addColorStop(0, `rgba(255,214,90,${0.75 * k})`); gr.addColorStop(1, "rgba(255,214,90,0)"); c.fillStyle = gr; c.beginPath(); c.arc(mid, 0, 46, 0, 6.2832); c.fill(); }
    c.fillStyle = sim && k > 0.02 ? `rgb(255,${Math.round(246 - 40 * k)},${Math.round(209 - 110 * k)})` : YEL; c.beginPath(); c.arc(mid, 0, 18, 0, 6.2832); c.fill(); c.stroke();
    c.lineWidth = picked ? 4 : 3; c.beginPath(); c.moveTo(mid - 12.7, -12.7); c.lineTo(mid + 12.7, 12.7); c.moveTo(mid + 12.7, -12.7); c.lineTo(mid - 12.7, 12.7); c.stroke();
  } else if (p.kind === "bat") {
    lead(0, mid - 7); lead(mid + 7, L);
    c.lineWidth = picked ? 7 : 6; c.beginPath(); c.moveTo(mid - 7, -11); c.lineTo(mid - 7, 11); c.stroke();      // «−» короткая толстая
    c.lineWidth = picked ? 4.5 : 3.5; c.beginPath(); c.moveTo(mid + 7, -22); c.lineTo(mid + 7, 22); c.stroke();    // «+» длинная
    c.save(); c.rotate(-ang); const s = (x, y) => ({ x: Math.cos(ang) * x - Math.sin(ang) * y, y: Math.sin(ang) * x + Math.cos(ang) * y });
    const pp = s(mid + 22, -20), mm = s(mid - 22, -20); text(c, "+", pp.x, pp.y, 18, RED, "center", true, false); text(c, "−", mm.x, mm.y, 20, BLUE, "center", true, false); c.restore();
  } else if (p.kind === "sw") {
    lead(0, mid - 24); lead(mid + 24, L); c.beginPath(); c.arc(mid - 24, 0, 4.5, 0, 6.2832); c.fillStyle = "#fff"; c.fill(); c.stroke(); c.beginPath(); c.arc(mid + 24, 0, 4.5, 0, 6.2832); c.fill(); c.stroke();
    c.lineWidth = picked ? 5.5 : 4.5; c.beginPath(); c.moveTo(mid - 24, 0); if (p.closed) c.lineTo(mid + 24, 0); else c.lineTo(mid + 18, -20); c.stroke();
  } else if (p.kind === "amp" || p.kind === "volt") {
    lead(0, mid - 20); lead(mid + 20, L); c.beginPath(); c.arc(mid, 0, 20, 0, 6.2832); c.fillStyle = "#fff"; c.fill(); c.stroke();
    c.save(); c.translate(mid, 0); c.rotate(-ang); text(c, p.kind === "amp" ? "A" : "V", 0, 1, 21, p.kind === "amp" ? RED : BLUE, "center", true, false); c.restore();
  }
  c.restore();
}
function drawLabel(c, p, r) {
  if (p.kind === "wire") return;
  const mx = (p.a.x + p.b.x) / 2, my = (p.a.y + p.b.y) / 2, ang = Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x), nx = Math.sin(ang), ny = -Math.cos(ang);
  const up = ny < -0.01 || (Math.abs(ny) < 0.01 && nx > 0) ? 1 : -1;
  let s = sub(p.name || "");
  if (p.kind === "res" || p.kind === "lamp") s += ` = ${fmt(p.R)} Ом`; else if (p.kind === "bat") s += ` = ${fmt(p.emf)} В`;
  const off = p.kind === "bat" ? 36 : 30;
  if (!(p.kind === "amp" || p.kind === "volt") || !sim) text(c, s, mx + nx * up * off + (Math.abs(nx) > 0.5 ? 0 : 0), my + ny * up * off, 15, INK, Math.abs(nx) > 0.5 ? (up * nx > 0 ? "left" : "right") : "center");
  if (p.kind === "bat" && p.r > 0) text(c, `r = ${fmt(p.r)} Ом`, mx + nx * up * off, my + ny * up * off + (Math.abs(nx) > 0.5 ? 20 : 20), 13, "#8A8A8A", Math.abs(nx) > 0.5 ? (up * nx > 0 ? "left" : "right") : "center", false);
  if (sim && r) {
    const ox = mx - nx * up * 34, oy = my - ny * up * 34;
    if (p.kind === "amp") pill(c, `${fmt(Math.abs(r.I))} А`, mx + nx * up * 34, my + ny * up * 34, RED);
    else if (p.kind === "volt") pill(c, `${fmt(Math.abs(r.U))} В`, mx + nx * up * 34, my + ny * up * 34, BLUE);
    else if (scene.showV !== false && p.kind !== "wire") {
      const lines = []; if (p.kind === "bat") { lines.push(`U = ${fmt(Math.abs(r.uT))} В`, `I = ${fmt(Math.abs(r.I))} А`); } else if (p.kind !== "sw" || p.closed) { lines.push(`I = ${fmt(Math.abs(r.I))} А`, `U = ${fmt(Math.abs(r.U))} В`); }
      lines.forEach((t, i) => pill(c, t, ox, oy + (i - (lines.length - 1) / 2) * 24, i ? BLUE : RED));
    }
  }
}
function drawCurrentArrows(c, p, r) {
  if (!r || Math.abs(r.I) < 1e-6 || p.kind === "volt") return;
  const s = Math.sign(r.I), dx = p.b.x - p.a.x, dy = p.b.y - p.a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L * s, uy = dy / L * s;
  const k = p.kind === "wire" ? 0.5 : 0.5, cx = p.a.x + dx * k, cy = p.a.y + dy * k;
  if (p.kind === "wire") { if (L >= 80) arrow(c, cx - ux * 8, cy - uy * 8, cx + ux * 14, cy + uy * 14, SEL, 3.5); return; }
  const off = p.kind === "bat" ? 56 : 42; arrow(c, cx + ux * (off - 12) + uy * 0, cy + uy * (off - 12), cx + ux * (off + 14), cy + uy * (off + 14), SEL, 3.5);
}
function paint(c, ui, res) {
  c.lineJoin = "round"; c.lineCap = "round";
  maxLampP = 0; if (res) for (const p of scene.parts) if (p.kind === "lamp") { const r = res.get(p.id); if (r) maxLampP = Math.max(maxLampP, r.I * r.I * p.R); }
  const endpoints = new Map();
  for (const p of scene.parts) for (const q of [p.a, p.b]) { const k = q.x + "," + q.y; endpoints.set(k, (endpoints.get(k) || 0) + 1); }
  for (const p of scene.parts) drawPart(c, p, ui && sel === p.id, res && res.get(p.id));
  for (const [k, n] of endpoints) if (n >= 3) { const [x, y] = k.split(",").map(Number); c.fillStyle = INK; c.beginPath(); c.arc(x, y, 6.5, 0, 6.2832); c.fill(); }
  for (const p of scene.parts) drawLabel(c, p, res && res.get(p.id));
  if (res && sim) for (const p of scene.parts) drawCurrentArrows(c, p, res.get(p.id));
  if (ui && drawing) { const q = { id: 0, kind: drawing.kind, a: drawing.a, b: drawing.b, R: 10, closed: true }; c.globalAlpha = 0.6; drawPart(c, q, false, null); c.globalAlpha = 1; }
  if (ui && !sim && (tool !== "select" || drawing)) { c.fillStyle = "rgba(242,153,74,.5)"; for (const k of endpoints.keys()) { const [x, y] = k.split(",").map(Number); c.beginPath(); c.arc(x, y, 5, 0, 6.2832); c.fill(); } }
}

// ---------------------------------------------------------------- холст
const cv = $("cv"), ctx = cv.getContext("2d");
let dpr = 1, S = 1, OX = 0, OY = 0, cssW = 0, cssH = 0, dirty = true, cur = null;
function resize() { const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1; cssW = r.width; cssH = r.height; cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr); S = Math.min(cssW / W, cssH / H); OX = (cssW - W * S) / 2; OY = (cssH - H * S) / 2; dirty = true; }
window.addEventListener("resize", resize);
function render() {
  if (dirty) {
    dirty = false; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cssW, cssH); ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * OX, dpr * OY);
    ctx.fillStyle = "#e4e4ea"; for (let gx = 0; gx <= W; gx += G) for (let gy = 0; gy <= H; gy += G) { ctx.beginPath(); ctx.arc(gx, gy, 1.8, 0, 6.2832); ctx.fill(); }
    if (!scene.parts.length) text(ctx, "Выбери деталь сверху и проведи мышью от точки до точки — или возьми пример", W / 2, H / 2, 21, "#8A8A8A", "center", true, false);
    paint(ctx, true, sim ? cur : null);
  }
  requestAnimationFrame(render);
}
const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - OX) / S, y: (e.clientY - r.top - OY) / S }; };
const invalidate = () => { dirty = true; };

// ---------------------------------------------------------------- история
const lsGet = (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
function commit() { const s = JSON.stringify(scene); if (hist[hist.length - 1] === s) return; hist.push(s); if (hist.length > 80) hist.shift(); redoS = []; lsSet("circuits_scene", s); syncUI(); }
function restore(s) { scene = JSON.parse(s); sel = null; lsSet("circuits_scene", s); syncUI(); }
function undo() { if (hist.length < 2) return; redoS.push(hist.pop()); restore(hist[hist.length - 1]); }
function redo() { if (!redoS.length) return; const s = redoS.pop(); hist.push(s); restore(s); }

// ---------------------------------------------------------------- свойства
const inp = (k, v, num_) => `<input type="text" data-k="${k}" ${num_ ? 'inputmode="decimal" data-num="1"' : ""} value="${num_ ? (v == null ? "" : fmt(v)) : String(v ?? "").replace(/"/g, "&quot;")}" autocomplete="off">`;
const fld = (label, input, unit) => `<div class="fld"><label>${label}</label>${input}${unit ? `<span class="u">${unit}</span>` : ""}</div>`;
function renderProps() {
  const p = sel && byId(sel), el = $("props");
  if (!p) { el.innerHTML = `<div class="empty">Нажми на деталь, чтобы задать её значения. Рисуй мышью или пальцем от точки к точке сетки. «Опыт» включает цепь: токи и напряжения считаются сами. В опыте можно нажимать на ключ.</div>`; return; }
  let h = `<div class="empty" style="margin-bottom:4px"><b>${TYPE[p.kind]}</b></div>`;
  if (p.kind !== "wire") h += fld("Обозначение", inp("name", p.name));
  if (p.kind === "bat") h += fld("ЭДС ε", inp("emf", p.emf, 1), "В") + fld("Внутр. сопротивление r", inp("r", p.r, 1), "Ом");
  if (p.kind === "res" || p.kind === "lamp") h += fld("Сопротивление R", inp("R", p.R, 1), "Ом");
  if (p.kind === "sw") h += fld("Ключ замкнут", `<input type="checkbox" data-k="closed" ${p.closed ? "checked" : ""}>`);
  if (p.kind === "bat") h += `<div class="row"><button class="btn ghost" id="flip">Поменять полярность</button></div>`;
  if (p.kind === "amp") h += `<div class="empty">Идеальный амперметр: сопротивление равно нулю — включай последовательно.</div>`;
  if (p.kind === "volt") h += `<div class="empty">Идеальный вольтметр: сопротивление бесконечно — включай параллельно участку.</div>`;
  h += `<div class="row"><button class="btn red" id="del">Удалить</button></div>`;
  el.innerHTML = h;
  el.querySelectorAll("input[data-k]").forEach((i) => {
    const k = i.dataset.k;
    if (i.type === "checkbox") i.onchange = () => { p[k] = i.checked; commit(); invalidate(); refreshGiven(); };
    else i.oninput = () => { if (i.dataset.num) { const v = num(i.value); if (v == null || v < 0) return; p[k] = v; } else p[k] = i.value; invalidate(); refreshGiven(); };
    i.onchange = i.type === "checkbox" ? i.onchange : () => { commit(); };
  });
  const d = $("del"); if (d) d.onclick = () => { scene.parts = scene.parts.filter((q) => q.id !== p.id); sel = null; commit(); };
  const f = $("flip"); if (f) f.onclick = () => { [p.a, p.b] = [p.b, p.a]; commit(); invalidate(); };
}
function givenLines() {
  const L = []; const bats = scene.parts.filter((p) => p.kind === "bat"), rs = scene.parts.filter((p) => p.kind === "res"), ls = scene.parts.filter((p) => p.kind === "lamp");
  for (const b of bats) L.push(`Источник ${sub(b.name)}: ЭДС ${fmt(b.emf)} В${b.r > 0 ? `, внутреннее сопротивление ${fmt(b.r)} Ом` : ", внутреннее сопротивление не учитывать"}`);
  for (const r of rs) L.push(`${sub(r.name)} = ${fmt(r.R)} Ом`);
  for (const l of ls) L.push(`Лампа ${sub(l.name)}: сопротивление ${fmt(l.R)} Ом`);
  for (const k of scene.parts.filter((p) => p.kind === "sw")) L.push(`Ключ ${sub(k.name)} ${k.closed ? "замкнут" : "разомкнут"}`);
  if (scene.parts.some((p) => p.kind === "amp" || p.kind === "volt")) L.push("Приборы идеальные");
  if (scene.parts.length) L.push("Провода идеальные");
  return L;
}
function refreshGiven() { const l = givenLines(); $("given").textContent = l.length ? l.join("\n") : "Пока ничего нет."; }
function updateForces() {
  if (!sim) return; const el = $("forces"); const lines = [];
  if (!cur) { lines.push("Добавь источник — тогда появятся токи и напряжения."); } else {
    for (const p of scene.parts) { if (["wire"].includes(p.kind)) continue; const r = cur.get(p.id); if (!r) continue;
      if (p.kind === "volt") lines.push(`${sub(p.name)}: ${fmt(Math.abs(r.U))} В`); else if (p.kind === "amp") lines.push(`${sub(p.name)}: ${fmt(Math.abs(r.I))} А`);
      else if (p.kind === "bat") lines.push(`${sub(p.name)}: на зажимах ${fmt(Math.abs(r.uT))} В, ток ${fmt(Math.abs(r.I))} А`);
      else if (p.kind === "sw") lines.push(`${sub(p.name)}: ${p.closed ? "замкнут" : "разомкнут"}`);
      else lines.push(`${sub(p.name)}: I = ${fmt(Math.abs(r.I))} А, U = ${fmt(Math.abs(r.U))} В, P = ${fmt(r.I * r.I * p.R)} Вт`); }
  }
  el.textContent = lines.join("\n");
}
function syncUI() {
  $("undo").disabled = hist.length < 2; $("redo").disabled = !redoS.length; $("clear").disabled = !scene.parts.length;
  cur = solve(); renderProps(); refreshGiven(); updateForces(); hintUpdate(); invalidate();
}
const HINTS = { wire: "Проведи провод от точки до точки (можно под прямым углом, по клеткам).", bat: "Проведи от точки до точки: поставится источник. Длинная пластина — «+».", res: "Проведи резистор от точки до точки.", lamp: "Проведи лампу от точки до точки.", sw: "Проведи ключ от точки до точки.", amp: "Амперметр включают последовательно.", volt: "Вольтметр включают параллельно участку." };
function hintUpdate() {
  $("hint").textContent = sim ? "Опыт: нажми на ключ, чтобы замкнуть или разомкнуть цепь." : tool === "select" ? (scene.parts.length ? "Нажми на деталь — справа её свойства. Тяни, чтобы переместить." : "") : HINTS[tool] || "";
  $("hint").parentNode.classList.toggle("none", !$("hint").textContent);
}
function setTool(t) { tool = t; drawing = null; document.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === t)); hintUpdate(); invalidate(); }
document.querySelectorAll("[data-tool]").forEach((b) => (b.onclick = () => { if (!sim) setTool(b.dataset.tool); }));
$("undo").onclick = undo; $("redo").onclick = redo;
$("clear").onclick = () => { if (!scene.parts.length || sim) return; scene.parts = []; sel = null; commit(); };
function setSim(on) { sim = on; document.body.classList.toggle("sim", sim); $("simBtn").classList.toggle("on", sim); $("simBtn").querySelector(".t").textContent = sim ? "Остановить" : "Опыт"; syncUI(); }
$("simBtn").onclick = () => setSim(!sim);
$("showV").onchange = () => { scene.showV = $("showV").checked; invalidate(); };
$("capt").onchange = () => { scene.capt = $("capt").checked; };

// ---------------------------------------------------------------- ввод
function hitPart(x, y) {
  let best = null, bd = 14;
  for (const p of scene.parts) { const dx = p.b.x - p.a.x, dy = p.b.y - p.a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p.a.x) * dx + (y - p.a.y) * dy) / l2)), d = Math.hypot(x - (p.a.x + dx * t), y - (p.a.y + dy * t)); if (d < bd) { bd = d; best = p; } }
  return best;
}
function endFor(a, x, y, kind) {                    // конец детали: по оси, не короче MIN_LEN
  let dx = x - a.x, dy = y - a.y; if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
  let len = Math.hypot(dx, dy); const min = MIN_LEN[kind] || G;
  if (len < min) { if (len < G / 2) return { x: a.x + (kind === "wire" ? 0 : min), y: a.y }; const k = min / len; dx *= k; dy *= k; }
  return { x: snap(a.x + dx), y: snap(a.y + dy) };
}
cv.addEventListener("pointerdown", (e) => {
  const w = toWorld(e); cv.setPointerCapture(e.pointerId);
  if (sim) { const p = hitPart(w.x, w.y); if (p && p.kind === "sw") { p.closed = !p.closed; commit(); } return; }
  if (tool === "select") {
    const p = hitPart(w.x, w.y); sel = p ? p.id : null; renderProps(); invalidate();
    if (p) drag = { id: p.id, sx: snap(w.x), sy: snap(w.y), a: { ...p.a }, b: { ...p.b }, moved: false };
  } else { const a = { x: snap(w.x), y: snap(w.y) }; drawing = { kind: tool, a, b: a, raw: w }; invalidate(); }
});
cv.addEventListener("pointermove", (e) => {
  const w = toWorld(e);
  if (drawing) { drawing.b = endFor(drawing.a, w.x, w.y, drawing.kind); invalidate(); }
  else if (drag) { const p = byId(drag.id); if (!p) return; const dx = snap(w.x) - drag.sx, dy = snap(w.y) - drag.sy; if (dx || dy) drag.moved = true; p.a = { x: drag.a.x + dx, y: drag.a.y + dy }; p.b = { x: drag.b.x + dx, y: drag.b.y + dy }; invalidate(); }
});
const endPointer = () => {
  if (drawing) { const d = drawing; drawing = null; if (d.b.x !== d.a.x || d.b.y !== d.a.y) { const p = addPart(d.kind, d.a, d.b); sel = p.id; commit(); } invalidate(); }
  if (drag) { const was = drag.moved; drag = null; if (was) commit(); }
};
cv.addEventListener("pointerup", endPointer); cv.addEventListener("pointercancel", endPointer);
window.addEventListener("keydown", (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.key === "Delete" || e.key === "Backspace") && sel && !sim) { scene.parts = scene.parts.filter((q) => q.id !== sel); sel = null; commit(); }
  else if (e.key === "Escape") { drawing = null; setTool("select"); }
  else if (e.key.toLowerCase() === "v") setTool("select");
});

// ---------------------------------------------------------------- примеры
function P(kind, ax, ay, bx, by, extra) { return addPart(kind, { x: ax, y: ay }, { x: bx, y: by }, extra); }
const PRESETS = {
  "Последовательное соединение": () => { P("bat", 240, 440, 240, 240, { emf: 12 }); P("amp", 240, 240, 320, 240); P("wire", 320, 240, 360, 240); P("res", 360, 240, 520, 240, { R: 2 }); P("wire", 520, 240, 640, 240); P("wire", 640, 240, 640, 280); P("res", 640, 280, 640, 400, { R: 4 }); P("wire", 640, 400, 640, 440); P("wire", 640, 440, 240, 440); },
  "Параллельное соединение": () => { P("bat", 240, 440, 240, 240, { emf: 12 }); P("amp", 240, 240, 320, 240); P("wire", 320, 240, 440, 240); P("wire", 440, 240, 600, 240); P("wire", 440, 240, 440, 280); P("res", 440, 280, 440, 400, { R: 6 }); P("wire", 440, 400, 440, 440); P("wire", 600, 240, 600, 280); P("res", 600, 280, 600, 400, { R: 3 }); P("wire", 600, 400, 600, 440); P("wire", 600, 440, 440, 440); P("wire", 440, 440, 240, 440); },
  "Смешанное соединение": () => { P("bat", 240, 440, 240, 240, { emf: 12 }); P("wire", 240, 240, 280, 240); P("res", 280, 240, 440, 240, { R: 4 }); P("wire", 440, 240, 480, 240); P("wire", 480, 240, 640, 240); P("wire", 480, 240, 480, 280); P("res", 480, 280, 480, 400, { R: 6 }); P("wire", 480, 400, 480, 440); P("wire", 640, 240, 640, 280); P("res", 640, 280, 640, 400, { R: 3 }); P("wire", 640, 400, 640, 440); P("wire", 640, 440, 480, 440); P("wire", 480, 440, 240, 440); },
  "Лампа и ключ": () => { P("bat", 240, 440, 240, 240, { emf: 6 }); P("wire", 240, 240, 360, 240); P("sw", 360, 240, 480, 240, { closed: false }); P("wire", 480, 240, 640, 240); P("wire", 640, 240, 640, 280); P("lamp", 640, 280, 640, 400, { R: 6 }); P("wire", 640, 400, 640, 440); P("wire", 640, 440, 240, 440); },
  "Амперметр и вольтметр": () => { P("bat", 240, 440, 240, 240, { emf: 12, r: 1 }); P("wire", 240, 240, 280, 240); P("amp", 280, 240, 360, 240); P("wire", 360, 240, 440, 240); P("res", 440, 240, 600, 240, { R: 5 }); P("wire", 600, 240, 640, 240); P("wire", 640, 240, 640, 440); P("wire", 640, 440, 240, 440); P("wire", 440, 240, 440, 320); P("volt", 440, 320, 600, 320); P("wire", 600, 320, 600, 240); },
  "Источник с внутренним сопротивлением": () => { P("bat", 240, 440, 240, 240, { emf: 12, r: 1 }); P("wire", 240, 240, 360, 240); P("res", 360, 240, 520, 240, { R: 5 }); P("wire", 520, 240, 640, 240); P("wire", 640, 240, 640, 440); P("wire", 640, 440, 240, 440); },
};
for (const k of Object.keys(PRESETS)) { const op = document.createElement("option"); op.value = k; op.textContent = k; $("presets").appendChild(op); }
$("presets").onchange = () => { const k = $("presets").value; $("presets").value = ""; if (!k || sim) return; if (scene.parts.length && !confirmClear()) return; scene.parts = []; sel = null; PRESETS[k](); commit(); };
function confirmClear() { return true; }

// ---------------------------------------------------------------- экспорт
function bounds() {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of scene.parts) for (const q of [p.a, p.b]) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  return { x0: x0 - 70, y0: y0 - 70, x1: x1 + 110, y1: y1 + 70 };
}
function exportCanvas(maxPx) {
  if (!scene.parts.length) return null;
  const b = bounds(), bw = b.x1 - b.x0, lines = scene.capt !== false ? givenLines() : [], capH = lines.length ? 26 * lines.length + 60 : 0;
  const scale = Math.min(2, maxPx / Math.max(bw, b.y1 - b.y0 + capH)), c = document.createElement("canvas");
  c.width = Math.round(bw * scale); c.height = Math.round((b.y1 - b.y0 + capH) * scale);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.setTransform(scale, 0, 0, scale, -b.x0 * scale, -b.y0 * scale);
  const keep = sel, ks = sim; sel = null; sim = false; paint(g, false, null); sel = keep; sim = ks;
  if (lines.length) {
    g.setTransform(scale, 0, 0, scale, 0, 0); const top = b.y1 - b.y0 + 14, ph = 26 * lines.length + 40;
    g.fillStyle = "#FEF1E2"; g.beginPath(); g.roundRect(12, top - 6, bw - 24, ph, 14); g.fill(); g.fillStyle = "#F2994A"; g.beginPath(); g.roundRect(12, top - 6, 9, ph, 5); g.fill();
    const plain = (t, x, y, size, col) => { g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`; g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(t, x, y); };
    plain("Дано", 36, top + 14, 18, "#D97C26"); lines.forEach((l, i) => plain(l, 36, top + 40 + i * 26, 17, INK));
    const need = Math.max(...lines.map((l) => g.measureText(l).width)) + 64;
    if (need > c.width / scale) { const c2 = document.createElement("canvas"); c2.width = Math.round(need * scale); c2.height = c.height; const g2 = c2.getContext("2d"); g2.fillStyle = "#fff"; g2.fillRect(0, 0, c2.width, c2.height); g2.drawImage(c, 0, 0); return c2; }
  }
  return c;
}
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("show"), 2200); }
$("save").onclick = () => { const c = exportCanvas(1800); if (!c) { toast("Сначала нарисуй цепь"); return; } c.toBlob((bl) => { const a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = "cep.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png"); };
if (EMBED) {
  $("toBoard").style.display = ""; $("save").style.display = "none";
  $("toBoard").onclick = () => { let c = exportCanvas(1400); if (!c) { toast("Сначала нарисуй цепь"); return; } let data = c.toDataURL("image/png"); if (data.length > 900000) { c = exportCanvas(1000); data = c.toDataURL("image/jpeg", 0.9); } parent.postMessage({ type: "statics_png", data, w: c.width, h: c.height }, "*"); };
}

// ---------------------------------------------------------------- старт
try { const s = lsGet("circuits_scene"); if (s) { const d = JSON.parse(s); if (d && Array.isArray(d.parts)) scene = d; } } catch (e) {}
resize(); commit(); setTool("select"); requestAnimationFrame(render);
window.__circuits = { get scene() { return scene; }, solve, PRESETS, setSim, exportCanvas, givenLines };

window.applyScheme = (d) => { scene = d.scene; sel = null; commit(); };
