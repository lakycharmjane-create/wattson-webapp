// Дуэли — мини-игра. Вся логика игры — в боте (module/duel_online.py); здесь только экран и кнопки.
// Связь: сокет на сервер Cloudflare (board_worker, DuelHub) -> бот. Сообщения — JSON {t: "тип", …}.
"use strict";

const tg = window.Telegram ? window.Telegram.WebApp : null;
if (tg) {
  try { tg.ready(); tg.expand(); } catch (e) {}
  try { if (tg.isVersionAtLeast && tg.isVersionAtLeast("7.7")) tg.disableVerticalSwipes(); } catch (e) {}
  try { tg.setHeaderColor("#434343"); tg.setBackgroundColor("#434343"); } catch (e) {}
}
const Q = new URLSearchParams(location.search);
const WS_URL = Q.get("ws") || "wss://wattson-board.wattson-board.workers.dev/duel";
const INIT = tg ? tg.initData : "";
let joinId = Q.get("j");
if (joinId) { try { history.replaceState(null, "", location.pathname + "?ws=" + encodeURIComponent(WS_URL)); } catch (e) {} }

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hap = (k) => { try { if (!tg || !tg.HapticFeedback) return; if (k === "light") tg.HapticFeedback.impactOccurred("light"); else tg.HapticFeedback.notificationOccurred(k); } catch (e) {} };
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ITEM_ORDER = ["smoke", "clock", "shield", "hint", "peek", "marker"];
// пиксельные иконки из icons.svg (эмодзи в интерфейсе не используем)
const IC_MAP = { coin: "p_coin", flame: "p_adv", swords: "p_classic", chest: "p_chest", trophy: "p_star", question: "p_rules", smoke: "p_smoke", clock: "p_blitz", shield: "p_shield", bulb: "p_bulb", eye: "p_eye", marker: "p_marker", chat: "p_friend", cat: "p_cat", board: "p_board" };   // цветные пиксельные версии
const ic = (n, c) => `<svg class="ic ${c || ""}" aria-hidden="true"><use href="icons.svg?v=7#i-${IC_MAP[n] || n}"/></svg>`;
const ITEM_ICON = { smoke: "smoke", clock: "clock", shield: "shield", hint: "bulb", peek: "eye", marker: "marker" };
const itemIc = (k, c) => ic(ITEM_ICON[k] || "gift", c);
const DEF_CFG = { rounds: 3, level: 0, seconds: 240, section: "", items: true };
const PRESETS = [
  { ico: "p_blitz", name: "Блиц", sub: "1 задача · 2 мин", cfg: { rounds: 1, level: 0, seconds: 120, section: "", items: true } },
  { ico: "p_classic", name: "Классика", sub: "до 2 побед", cfg: { ...DEF_CFG } },
  { ico: "p_marathon", name: "Марафон", sub: "до 3 побед", cfg: { rounds: 5, level: 0, seconds: 360, section: "", items: true } },
  { ico: "p_basic", name: "Базовый", sub: "только 1 уровень", cfg: { rounds: 3, level: 1, seconds: 240, section: "", items: true } },
  { ico: "p_adv", name: "Повышенный", sub: "только 2 уровень", cfg: { rounds: 3, level: 2, seconds: 360, section: "", items: true } },
];
const LEVEL_NAMES = { 0: "Любой", 1: "1 · базовый", 2: "2 · повышенный" };
let savedCfg = {}; try { savedCfg = JSON.parse(store.get("wd_cfg", "{}")) || {}; } catch (e) {}

// ------------------------------------------------------------------ состояние
const S = { me: null, stake: parseInt(store.get("wd_stake", "0"), 10) || 0, invite: null, modal: null, pendingChest: null, rematch: null, screen: "",
            cfg: { ...DEF_CFG, ...savedCfg }, modeOpen: store.get("wd_modeopen", "0") === "1" };
let ZOOM = parseFloat(store.get("wd_zoom", "1")) || 1;
let D = null;                 // текущая дуэль
let endTimer = null, countTimers = [];

// ------------------------------------------------------------------ экраны
function show(name) {
  S.screen = name;
  document.querySelectorAll(".screen").forEach((el) => el.classList.toggle("on", el.id === "s-" + name));
  if (tg) {
    try { (name === "battle" || name === "vs") ? tg.enableClosingConfirmation() : tg.disableClosingConfirmation(); } catch (e) {}
  }
}
function toast(text, bad) {
  const el = $("#toast");
  el.textContent = text; el.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add("hidden"), 2800);
  if (bad) hap("error");
}
function hue(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function avatar(name, bot, cls) {
  if (bot) return `<div class="av cat ${cls || ""}"><img src="cat.png" alt=""></div>`;
  return `<div class="av ${cls || ""}">${esc(String(name || "?").trim().charAt(0).toUpperCase())}</div>`;
}
function setAv(sel, name, bot, cls) { $(sel).outerHTML = avatar(name, bot, cls).replace('class="av', `id="${sel.slice(1)}" class="av`); }
function leagueText(l, rating) { return `${l.name} · ${rating}${l.next ? " / " + l.next : ""}`; }
function confetti(parent) {
  const box = document.createElement("div"); box.className = "confetti";
  const cols = ["#FFFF55", "#75FB4E", "#75FBFE", "#EC337F", "#F08750", "#8180F8"];
  for (let i = 0; i < 44; i++) {
    const p = document.createElement("i");
    p.style.cssText = `left:${Math.random() * 100}%;--c:${cols[i % cols.length]};--x:${(Math.random() - .5) * 120}px;--r:${Math.random() * 720}deg;--d:${2 + Math.random() * 2}s;--w:${Math.random() * .6}s`;
    box.appendChild(p);
  }
  parent.appendChild(box); setTimeout(() => box.remove(), 5000);
}
function countTo(el, from, to, ms) {
  const t0 = performance.now();
  (function f(t) { const k = Math.min(1, (t - t0) / ms); el.textContent = Math.round(from + (to - from) * k); if (k < 1) requestAnimationFrame(f); })(t0);
}

// ------------------------------------------------------------------ связь
let ws = null, retryT = null, pingT = null, tries = 0, gaveUp = false;
function setConn(title, text, retry) {
  $("#connTitle").textContent = title; $("#connText").textContent = text || "";
  $("#connBtn").classList.toggle("hidden", !retry);
  show("conn");
}
function net(on) {
  let el = $("#net");
  if (!el) { el = document.createElement("div"); el.id = "net"; el.className = "toast bad"; el.textContent = "Связь потеряна, переподключаемся…"; $("#app").appendChild(el); }
  el.classList.toggle("hidden", !on);
}
function connect() {
  clearTimeout(retryT);
  if (!INIT) return setConn("Открой через Telegram", "Дуэли работают только внутри приложения Telegram — нажми кнопку «Дуэли» в боте.");
  try { ws = new WebSocket(WS_URL); } catch (e) { return later(); }
  const mine = ws;
  ws.onopen = () => {
    tries = 0; net(false);
    send({ t: "auth", init: INIT, join: joinId }); joinId = null;
    clearInterval(pingT); pingT = setInterval(() => { try { mine.send("ping"); } catch (e) {} }, 25000);
  };
  ws.onmessage = (e) => { if (e.data === "pong") return; let m; try { m = JSON.parse(e.data); } catch (x) { return; } try { onMsg(m); } catch (err) { console.error(err); } };
  ws.onclose = () => { if (mine !== ws) return; clearInterval(pingT); ws = null; later(); };
  ws.onerror = () => {};
}
function later() {
  if (gaveUp) return;
  tries++;
  if (S.screen === "" || S.screen === "conn") setConn("Подключаемся…", tries > 2 ? "Связь есть не сразу — подожди пару секунд" : "");
  else net(true);
  retryT = setTimeout(connect, Math.min(800 * tries, 5000));
}
function send(m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; }
document.addEventListener("visibilitychange", () => { if (!document.hidden && !ws) { tries = 0; connect(); } });
$("#connBtn").onclick = () => { gaveUp = false; tries = 0; connect(); };

// ------------------------------------------------------------------ сообщения от бота
function onMsg(m) {
  switch (m.t) {
    case "offline": try { ws && ws.close(); } catch (e) {} ws = null; if (S.screen === "battle" || S.screen === "vs") net(true); else setConn("Бот сейчас не в сети", "Подожди немного — как только бот вернётся, дуэли заработают сами."); clearTimeout(retryT); retryT = setTimeout(connect, 4000); break;
    case "authfail": gaveUp = true; setConn("Не удалось войти", "Закрой приложение и открой снова кнопкой в боте.", true); break;
    case "unreg": gaveUp = true; setConn("Сначала знакомство", "Напиши боту /start, выбери класс и ник — и возвращайся на дуэли!"); break;
    case "replaced": gaveUp = true; setConn("Открыто в другом окне", "Дуэли открыты на другом устройстве или в другом окне.", true); break;
    case "me": onMe(m); break;
    case "queued": showQueue(m); break;
    case "idle": if (S.screen === "queue") goLobby(); break;
    case "invited": S.invite = m; showInvite(); break;
    case "match": showVS(m); break;
    case "go": startCount(m.ms); break;
    case "round": onRound(m); break;
    case "wrong": onWrong(m); break;
    case "opp": onOpp(m); break;
    case "smoke": startSmoke(m); break;
    case "clock": if (D) { D.deadline -= m.ms; flash(`${m.by} украл у тебя ${Math.round(m.ms / 1000)} секунд`, "warn"); hap("error"); } break;
    case "hint": if (D) { D.hint = m.text; renderStatus(); } break;
    case "toast": toast(m.text, m.bad); break;
    case "inv": onInv(m); break;
    case "score": if (D) { setScore(m.score); } break;
    case "rend": onRend(m); break;
    case "end": onEnd(m); break;
    case "emote": bubble("opp", m.e); break;
    case "chat": addChat("opp", String(m.text || "")); break;
    case "opp_board": onOppBoard(m.on); break;
    case "peek": startPeek(m); break;
    case "graffiti": startPeek(m, true); break;
    case "gf_on": if (D) { flash("Соперник рисует у тебя на доске — через " + Math.round(m.ms / 1000) + " с всё сотрётся", "warn"); hap("error"); } break;
    case "gf_off": if (D) { flash("Каракули соперника стёрлись", "good"); } break;
    case "opp_gone": if (D) { $(".pl.opp").classList.add("gone"); flash("Соперник вышел из приложения — ждём до минуты", "warn"); } break;
    case "opp_back": if (D) { $(".pl.opp").classList.remove("gone"); flash("Соперник вернулся", "good"); } break;
    case "rematch_wait": S.rematch = "wait"; renderRematch(); break;
    case "rematch_offer": S.rematch = { name: m.name, stake: m.stake }; renderRematch(); hap("light"); toast(`${m.name} просит реванш!`); break;
    case "top": renderTop(m); break;
  }
}

function onMe(m) {
  S.me = m;
  if (m.toast) toast(m.toast.text, m.toast.bad);
  if (m.in_duel) return;                                   // экран выберет снимок дуэли
  if (S.screen === "battle" || S.screen === "vs") { toast("Дуэль уже закончилась, пока тебя не было", true); D = null; }
  if (S.screen === "queue") clearInterval(qTimer);
  if (m.invite && m.invite_links) { S.invite = { id: m.invite.id, stake: m.invite.stake, cfg_text: m.invite.cfg_text, ...m.invite_links }; if (S.screen === "conn" || S.screen === "") return showInvite(); }
  if (["conn", "", "queue", "battle", "vs"].includes(S.screen) || (S.screen === "invite" && !m.invite)) goLobby();
  else if (S.screen === "lobby") renderLobby();
  if (S.modal && S.modal !== "opening" && S.modal !== "gift") renderModal();
  if (m.opened) revealChest(m.opened);
  if (m.gift) giftModal(m.gift);
}

// ------------------------------------------------------------------ лобби
function goLobby() { S.rematch = null; D = null; resetBoard(); closeModal(); renderLobby(); show("lobby"); }
function renderLobby() {
  const me = S.me; if (!me) return;
  $("#lbAv").outerHTML = avatar(me.name, false).replace('class="av', 'id="lbAv" class="av');
  $("#lbName").textContent = me.name;
  $("#lbLeague").textContent = leagueText(me.league, me.rating);
  const lg = me.league, pct = lg.next ? Math.max(4, Math.min(100, (me.rating - lg.lo) / (lg.next - lg.lo) * 100)) : 100;
  $("#lbBar").style.width = pct + "%";
  $("#lbCoins").innerHTML = ic("coin") + " " + me.coins;
  const st = $("#lbStreak"); st.classList.toggle("hidden", !me.streak); st.innerHTML = ic("flame") + " " + me.streak;
  fixCfg();
  renderMode();
  if (me.coins < S.stake) S.stake = 0;
  $("#stakes").innerHTML = me.stakes.map((s) => `<button class="stake ${s === S.stake ? "on" : ""}" data-stake="${s}" ${me.coins < s ? "disabled" : ""}>${s ? s + " " + ic("coin") : "Без ставки"}</button>`).join("");
  const same = "Подберём соперника с такими же настройками. Не найдём за 20 секунд — поиграешь с Ваттсоном";
  $("#playHint").textContent = S.stake ? `Ставка ${S.stake} монет с каждого: победитель забирает банк (10% сгорает). Если никого нет — тренировка без ставки.` : same;
  $("#bag").innerHTML = ITEM_ORDER.map((k) => `<span title="${esc(itemTitle(k))}">${itemIc(k)} ${me.inv[k] || 0}</span>`).join("");
  const n = me.chests.length; const b = $("#chestBadge"); b.classList.toggle("hidden", !n); b.textContent = n;
  const lines = [];
  if (me.first_win) lines.push("Первая победа дня — золотой сундук");
  if (me.streak >= 1) lines.push(`Серия побед: ${me.streak}. Каждая третья подряд — золотой сундук`);
  if (me.bot_left > 0) lines.push(`За победу над Ваттсоном — монетки (ещё ${me.bot_left} раз сегодня)`);
  $("#dailyHint").innerHTML = lines.map(esc).join("<br>");
}
$("#stakes").onclick = (e) => { const b = e.target.closest("[data-stake]"); if (!b || b.disabled) return; S.stake = +b.dataset.stake; store.set("wd_stake", S.stake); renderLobby(); hap("light"); };
$("#playBtn").onclick = () => { hap("light"); send({ t: "queue", stake: S.stake, cfg: S.cfg }); };
$("#trainBtn").onclick = () => send({ t: "train", cfg: S.cfg });
$("#inviteBtn").onclick = () => send({ t: "invite", stake: S.stake, cfg: S.cfg });
$("#chestsBtn").onclick = () => openModal("chests");
$("#shopBtn").onclick = () => openModal("shop");
$("#topBtn").onclick = () => { openModal("top"); send({ t: "top" }); };
$("#rulesBtn").onclick = () => openModal("rules");

// ------------------------------------------------------------------ режим дуэли (настройки)
const OPTS_DEF = { rounds: [1, 3, 5, 7], seconds: [120, 240, 360, 600], level: [0, 1, 2],
  section: [["", "все разделы"], ["1", "механика"], ["2", "МКТ и термодинамика"], ["3", "электродинамика"], ["4", "квантовая физика"]] };
const optsOf = () => (S.me && S.me.opts) || OPTS_DEF;            // пока бот не обновлён и не прислал настройки — берём обычные
const poolOf = (c) => { const p = S.me && S.me.pool; return p && p[c.level] && p[c.level][c.section] != null ? p[c.level][c.section] : 99; };
const sameCfg = (a, b) => ["rounds", "level", "seconds", "section", "items"].every((k) => a[k] === b[k]);
function cfgText(c) {
  const sec = optsOf().section.find((x) => x[0] === c.section);
  const w = c.rounds === 1 ? "раунд" : c.rounds < 5 ? "раунда" : "раундов";
  return `${c.rounds} ${w} · ${c.seconds / 60} мин · ${c.level ? (c.level === 1 ? "базовый уровень" : "повышенный уровень") : "любой уровень"} · ${sec ? sec[1] : "все разделы"}${c.items ? "" : " · без предметов"}`;
}
function fixCfg() {                                       // сохранённые настройки могли устареть: возвращаем всё допустимое
  const o = optsOf(), c = S.cfg;
  if (!o.rounds.includes(c.rounds)) c.rounds = DEF_CFG.rounds;
  if (!o.seconds.includes(c.seconds)) c.seconds = DEF_CFG.seconds;
  if (!o.level.includes(c.level)) c.level = 0;
  if (!o.section.some((x) => x[0] === c.section)) c.section = "";
  c.items = c.items !== false;
  const n = poolOf(c); if (c.rounds > n) c.rounds = [...o.rounds].reverse().find((r) => r <= n) || 1;
}
function renderMode() {
  const o = optsOf(), c = S.cfg, n = poolOf(c);
  $("#presets").innerHTML = PRESETS.map((p, i) => `<button class="preset ${sameCfg(p.cfg, c) ? "on" : ""}" data-p="${i}"><span class="ico">${ic(p.ico, "l")}</span><b>${p.name}</b><small>${p.sub}</small></button>`).join("");
  const chips = (key, list) => `<div class="chips">${list.map(([v, t, dis]) => `<button class="chip2 ${c[key] === v ? "on" : ""}" data-k="${key}" data-v="${esc(v)}" ${dis ? "disabled" : ""}>${esc(t)}</button>`).join("")}</div>`;
  $("#modeBody").innerHTML =
    `<div class="opt"><div class="ol">Раундов<small>победа — до ${(c.rounds >> 1) + 1}</small></div>${chips("rounds", o.rounds.map((r) => [r, String(r), r > n]))}</div>
     <div class="opt"><div class="ol">Сложность задач</div>${chips("level", o.level.map((l) => [l, LEVEL_NAMES[l]]))}</div>
     <div class="opt"><div class="ol">Время на задачу</div>${chips("seconds", o.seconds.map((t) => [t, t / 60 + " мин"]))}</div>
     <div class="opt"><div class="ol">Раздел физики</div>${chips("section", o.section.map(([k, t]) => [k, k ? t[0].toUpperCase() + t.slice(1) : "Все"]))}</div>
     <div class="opt"><div class="ol">Предметы <small>шашка, часики, щит, подсказка, подглядеть, маркер</small></div>${chips("items", [[true, "Можно"], [false, "Без предметов"]])}</div>`;
  $("#modeSum").innerHTML = `${esc(cfgText(c))}<br><span class="muted">Подходит задач в банке: ${n}</span>`;
  $("#modeCard").classList.toggle("open", S.modeOpen);
  $("#modeToggle").textContent = S.modeOpen ? "Свернуть" : "Настроить";
}
function setCfg(next) { S.cfg = next; store.set("wd_cfg", JSON.stringify(S.cfg)); fixCfg(); renderMode(); renderLobby(); hap("light"); }
$("#modeToggle").onclick = () => { S.modeOpen = !S.modeOpen; store.set("wd_modeopen", S.modeOpen ? "1" : "0"); renderMode(); };
$("#presets").onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) setCfg({ ...PRESETS[+b.dataset.p].cfg }); };
$("#modeBody").onclick = (e) => {
  const b = e.target.closest("[data-k]"); if (!b || b.disabled) return;
  const k = b.dataset.k, raw = b.dataset.v;
  setCfg({ ...S.cfg, [k]: k === "section" ? raw : k === "items" ? raw === "true" : +raw });
};

// ------------------------------------------------------------------ поиск и вызов друга
let qTimer = null;
function showQueue(m) {
  show("queue");
  const t0 = Date.now(); clearInterval(qTimer);
  $("#qCfg").textContent = m.cfg_text || "";
  const upd = () => { const s = Math.floor((Date.now() - t0) / 1000); $("#qBar").style.width = Math.min(100, (Date.now() - t0) / (m.wait * 10)) + "%"; $("#qText").textContent = `Ждём уже ${s} с · Ваттсон выйдет через ${Math.max(0, m.wait - s)} с` + (m.stake ? " (без ставки)" : ""); };
  upd(); qTimer = setInterval(upd, 500);
}
$("#qCancel").onclick = () => { clearInterval(qTimer); send({ t: "unqueue" }); goLobby(); };
function showInvite() {
  const iv = S.invite; if (!iv) return;
  $("#invLink").textContent = iv.link;
  $("#invCfg").textContent = iv.cfg_text || "";
  $("#invText").textContent = "Отправь ссылку другу — дуэль начнётся, как только он зайдёт." + (iv.stake ? ` Ставка: ${iv.stake} монет с каждого.` : "");
  show("invite");
}
$("#invShare").onclick = () => { const u = S.invite && S.invite.share; if (!u) return; if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u, "_blank"); };
$("#invCopy").onclick = async () => {
  const link = S.invite && S.invite.link; if (!link) return;
  try { await navigator.clipboard.writeText(link); } catch (e) { const t = document.createElement("textarea"); t.value = link; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (x) {} t.remove(); }
  toast("Ссылка скопирована");
};
$("#invCancel").onclick = () => { send({ t: "cancel_invite" }); S.invite = null; goLobby(); };

// ------------------------------------------------------------------ «VS» и отсчёт
function newDuel(m) {
  return { did: m.did, you: m.you, opp: m.opp, stake: m.stake, rounds: m.rounds, need: m.need, total: m.seconds, score: [0, 0], round: 0,
           deadline: 0, results: [], inv: null, att: 2, gapUntil: 0, shield: false, ans: "", lockUntil: 0, smoke: null, hint: null,
           roundActive: false, sentAt: 0, rendNext: 0, oppWrong: 0, ended: false,
           cfg: m.cfg || { ...DEF_CFG }, cfgText: m.cfg_text || "", board: m.board || null, oppBoard: false, img: "", peeks: 0, peekGap: 0, marker: 1 };
}
function showVS(m) {
  clearTimeout(endTimer); closeModal();
  const keep = D && D.did === m.did;
  if (!keep) resetBoard();
  D = keep ? Object.assign(D, { you: m.you, opp: m.opp, board: m.board || D.board }) : newDuel(m);
  S.rematch = null;
  const side = (p) => `${avatar(p.name, p.bot, "xl")}<div class="n">${esc(p.name)}</div><div class="l">${p.bot ? "тренер" : esc(p.league.name + " · " + p.rating)}</div>`;
  $("#vsYou").innerHTML = side(m.you); $("#vsOpp").innerHTML = side(m.opp);
  $("#vsStake").innerHTML = m.stake ? `Ставка ${m.stake} ${ic("coin")} · банк ${2 * m.stake}` : "Без ставки";
  $("#vsCfg").textContent = m.cfg_text || "";
  $("#vsCount").textContent = "";
  show("vs"); hap("light");
  buildBattleHeader();
}
function startCount(ms) {
  countTimers.forEach(clearTimeout); countTimers = [];
  const el = $("#vsCount"); let n = Math.max(1, Math.round(ms / 1000));
  const step = () => { el.textContent = n > 0 ? n : "СТАРТ"; el.classList.remove("tick"); void el.offsetWidth; el.classList.add("tick"); hap("light"); if (n-- > 0) countTimers.push(setTimeout(step, 1000)); };
  step();
}
function buildBattleHeader() {
  setAv("#hYouAv", D.you.name, false, "sm"); setAv("#hOppAv", D.opp.name, D.opp.bot, "sm");
  $("#hYouName").textContent = D.you.name; $("#hOppName").textContent = D.opp.name;
  $(".pl.opp").classList.remove("gone");
  setScore(D.score);
}

// ------------------------------------------------------------------ бой
function setScore(sc) {
  D.score = sc; $("#hYouScore").textContent = sc[0]; $("#hOppScore").textContent = sc[1];
  const pips = []; for (let i = 0; i < D.rounds; i++) pips.push(`<i class="${D.results[i] || ""} ${i === D.round - 1 && D.roundActive ? "cur" : ""}"></i>`);
  $("#pips").innerHTML = pips.join("");
}
function onRound(m) {
  countTimers.forEach(clearTimeout);
  if (!D) D = newDuel({ did: "", you: { name: S.me ? S.me.name : "Ты" }, opp: { name: "Соперник" }, stake: 0, rounds: m.of, need: (m.of >> 1) + 1, seconds: Math.round(m.ms / 1000) });
  D.round = m.n; D.deadline = performance.now() + m.ms; D.roundActive = true; D.ans = ""; D.lockUntil = 0; D.smoke = null; D.hint = null; D.oppWrong = 0;
  while (D.results.length < m.n - 1) D.results.push("");
  D.results.length = m.n - 1;
  $("#roundEnd").classList.add("hidden"); $("#emotes").classList.add("hidden");
  const cw = $("#cardwrap"); cw.className = "cardwrap"; $("#scr").scrollTop = 0;
  // на телефоне условие перестроено (крупный текст в узкой колонке), на большом экране показываем исходник — он чёткий и так
  const wide = window.matchMedia("(min-width: 900px)").matches;
  D.cardImg = m.img; D.fullImg = m.img_full || ""; D.orig = wide && !!D.fullImg;
  $("#taskImg").src = D.orig ? D.fullImg : m.img; D.img = m.img_full || m.img;
  $("#zOrig").classList.remove("on"); $("#zOrig").classList.toggle("hidden", !D.fullImg || wide);
  applyZoom();
  setScore(m.score);
  renderItems(); updateAnswer(); renderStatus();
  show("battle"); syncChat();
  flash(`Раунд ${m.n} из ${m.of}`, "info");
  postRound(); renderBoard(); updateAnswer();
  tick();
}
function canAnswer() { return D && D.roundActive && performance.now() >= D.lockUntil && performance.now() < D.deadline; }
function updateAnswer() {
  const t = $("#ansText"); t.textContent = D && D.ans ? D.ans.replace("-", "−") : "ответ"; t.className = D && D.ans ? "" : "ph";
  const ok = canAnswer(); $("#pad").classList.toggle("off", !ok); $("#answer").classList.toggle("off", !ok);
  $("#bAnsGo").disabled = !ok; $("#bAnsIn").classList.toggle("off", !ok);
}
function pressKey(k) {
  if (!canAnswer()) return;
  if (k === "BACK") D.ans = D.ans.slice(0, -1);
  else if (k === "OK") { submitAnswer(); return; }
  else if (D.ans.length < 12) { if (k === "-" && D.ans.length) return; if (k === "," && (D.ans.includes(",") || !D.ans)) { if (!D.ans) D.ans = "0"; else return; } D.ans += k; }
  hap("light"); updateAnswer();
}
function submitAnswer() {
  if (!D.ans || performance.now() - D.sentAt < 700) return;
  D.sentAt = performance.now(); send({ t: "answer", text: D.ans });
  flash("Проверяем…", "info");
}
$("#pad").onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) pressKey(b.dataset.k); };
document.addEventListener("keydown", (e) => {
  if (S.screen !== "battle" || !D) return;
  if (/INPUT|TEXTAREA/.test(e.target.tagName)) { if (e.key === "Escape") e.target.blur(); return; }
  if (e.code === "KeyB") { B.open ? closeBoard() : openBoard(); return; }
  if (e.key === "Escape" && B.open) { closeBoard(); return; }
  if (B.open) return;
  if (/^[0-9]$/.test(e.key)) pressKey(e.key); else if (e.key === "," || e.key === ".") pressKey(","); else if (e.key === "-") pressKey("-");
  else if (e.key === "Backspace") pressKey("BACK"); else if (e.key === "Enter") pressKey("OK");
});
function onWrong(m) {
  if (!D) return;
  D.lockUntil = performance.now() + m.ms; if (!m.quiet) { D.ans = ""; $("#bAnsIn").value = ""; $("#answer").classList.add("bad"); setTimeout(() => $("#answer").classList.remove("bad"), 450); hap("error"); }
  $("#status").querySelectorAll("[data-f]").forEach((x) => x.remove());
  updateAnswer(); tick();
}
function onOpp(m) {
  if (!D) return;
  if (m.ev === "wrong") { D.oppWrong++; const el = $(".pl.opp"); el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); flash("Соперник ошибся", "good"); }
}
function flash(text, cls) {
  if (B.open) { toast(text, cls === "warn"); return; }          // за доской строка состояния закрыта — показываем всплывашкой
  const st = $("#status"); const c = document.createElement("span"); c.className = "chip " + (cls || ""); c.textContent = text; c.dataset.f = "1";
  st.querySelectorAll("[data-f]").forEach((x) => x.remove());
  st.appendChild(c); setTimeout(() => c.remove(), 2600);
}
function renderStatus() {
  const st = $("#status"); st.querySelectorAll("[data-h]").forEach((x) => x.remove());
  if (D && D.hint) { const c = document.createElement("span"); c.className = "chip info"; c.dataset.h = "1"; c.textContent = "Подсказка: " + D.hint; st.prepend(c); }
}
function renderItems() {
  if (!D) return;
  const inv = D.inv || (S.me && S.me.inv) || {}, now = performance.now(), on = D.cfg.items;
  const att = (k) => (k === "smoke" || k === "clock");
  const list = ITEM_ORDER.filter((k) => on && ((k !== "peek" && k !== "marker") || !D.opp.bot));
  const items = list.map((k) => {
    const n = inv[k] || 0;
    const cd = (att(k) && (D.att <= 0 || D.gapUntil > now)) || (k === "peek" && (D.peeks <= 0 || D.peekGap > now)) || (k === "marker" && D.marker <= 0);
    const cls = (n ? "" : "empty ") + (cd ? "cd " : "") + (k === "shield" && D.shield ? "on" : "");
    return `<button class="it ${cls}" data-item="${k}" title="${esc(itemTitle(k))}">${itemIc(k)}<small>${n}</small></button>`;
  }).join("") || `<span class="noitems">без предметов</span>`;
  const chatBtn = `<button class="it" data-act="chat" title="Чат с соперником">${ic("chat")}${D.unread ? `<small class="unread">${D.unread}</small>` : ""}</button>`;
  const quitBtn = `<button class="it" data-act="quit" title="Выйти из дуэли">${ic("door")}</button>`;
  const chatInline = window.matchMedia("(min-width: 900px)").matches;     // на широком экране чат уже открыт справа — кнопка не нужна
  $("#items").innerHTML = items + `<button class="it" data-act="emote" title="Реакция">${ic("cat")}</button>` + (chatInline ? "" : chatBtn) + quitBtn;
  $("#bItems").innerHTML = (on ? items : "") + chatBtn + quitBtn;
}
function itemTitle(k) { const it = S.me && S.me.shop && S.me.shop.find((x) => x.key === k); return it ? `${it.name}: ${it.desc}` : k; }
function onInv(m) {
  if (!D) { if (S.me) { S.me.inv = m.inv; S.me.coins = m.coins; } return; }
  D.inv = m.inv; D.att = m.att; D.shield = m.shield; D.gapUntil = performance.now() + (m.gap || 0);
  D.peeks = m.peeks == null ? 2 : m.peeks; D.peekGap = performance.now() + (m.peek_gap || 0); D.marker = m.marker == null ? 1 : m.marker;
  renderItems(); renderBoard();
  if (m.gap) setTimeout(renderItems, m.gap + 50);
  if (m.peek_gap) setTimeout(renderItems, m.peek_gap + 50);
}
$("#bItems").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.item) { send({ t: "item", item: b.dataset.item }); hap("light"); }
  else if (b.dataset.act === "chat") openChat();
  else if (b.dataset.act === "quit") askQuit();
};
$("#items").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.item) { send({ t: "item", item: b.dataset.item }); hap("light"); }
  else if (b.dataset.act === "quit") askQuit();
  else if (b.dataset.act === "chat") openChat();
  else if (b.dataset.act === "emote") {
    const box = $("#emotes");
    if (box.classList.contains("hidden")) { box.innerHTML = ((S.me && S.me.emotes) || ["GG", "ХА", "ОГО", "ДА", "НЕТ", "ДУМАЮ"]).map((x) => `<button data-e="${x}">${x}</button>`).join(""); box.classList.remove("hidden"); }
    else box.classList.add("hidden");
  }
};
// ------------------------------------------------------------------ выход из дуэли (с подтверждением) и чат с соперником
function askQuit() {
  if (!D || D.ended) return;
  $("#emotes").classList.add("hidden"); closeChat();
  S.modal = "quit";
  const stake = D.stake ? ` Ставка (${D.stake} монет) уйдёт сопернику.` : "";
  sheet("Выйти из дуэли?", `<p>Тебе засчитают поражение.${stake}</p>
    <div class="quitRow"><button class="btn green" data-close="1">Остаться</button><button class="btn red" id="quitYes">Выйти</button></div>`);
  $("#modal").classList.remove("hidden");
}
$("#sheet").addEventListener("click", (e) => {
  if (!e.target.closest("#quitYes")) return;
  closeModal(); send({ t: "quit", confirm: true }); hap("warning");
});
let chatPop = false;                                       // выезжающее окно чата открыто (телефон или доска на весь экран)
const chatOpen = () => !$("#chat").classList.contains("hidden");
function syncChat() {                                      // на большом экране чат стоит справа постоянно, пока не открыта доска на весь экран
  const c = $("#chat"), inl = window.matchMedia("(min-width: 900px)").matches && !B.open && S.screen === "battle" && !!D && !D.ended;
  c.classList.toggle("inline", inl); c.classList.toggle("hidden", !inl && !chatPop);
  if (inl) { D.unread = 0; renderChat(); }
}
window.addEventListener("resize", () => { if (D) { syncChat(); renderItems(); } });
function renderChat() {
  const log = $("#chatLog"), list = (D && D.chat) || [];
  log.innerHTML = list.length ? list.map((c) => `<div class="cm ${c.who}"><span>${esc(c.text)}</span></div>`).join("")
    : `<p class="muted chatEmpty">Напиши сопернику — он увидит сообщение сразу. Будь вежлив.</p>`;
  log.scrollTop = log.scrollHeight;
}
function openChat() {
  if (!D || D.ended) return;
  $("#emotes").classList.add("hidden");
  if (!$("#chat").classList.contains("inline")) chatPop = true;
  D.unread = 0; renderItems(); syncChat(); renderChat();
  setTimeout(() => $("#chatIn").focus(), 60);
}
function closeChat() { chatPop = false; if (D) syncChat(); else $("#chat").classList.add("hidden"); $("#chatIn").blur(); }
function addChat(who, text) {
  if (!D || !text) return;
  (D.chat = D.chat || []).push({ who, text }); if (D.chat.length > 60) D.chat.shift();
  if (who === "opp" && !chatOpen()) { D.unread = (D.unread || 0) + 1; flash(D.opp.name + ": " + (text.length > 50 ? text.slice(0, 50) + "…" : text), "info"); hap("light"); renderItems(); }
  if (chatOpen()) renderChat();
}
$("#chatX").onclick = closeChat;
let chatSentAt = 0;
$("#chatForm").onsubmit = (e) => {
  e.preventDefault();
  const inp = $("#chatIn"), text = inp.value.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!text || !D || D.ended) return;
  if (performance.now() - chatSentAt < 900) { toast("Не так быстро"); return; }
  chatSentAt = performance.now();
  if (!send({ t: "chat", text })) { toast("Нет связи, попробуй ещё раз", true); return; }
  addChat("you", text); inp.value = ""; inp.focus();
};

$("#emotes").onclick = (e) => { const b = e.target.closest("[data-e]"); if (!b) return; send({ t: "emote", e: b.dataset.e }); bubble("you", b.dataset.e); $("#emotes").classList.add("hidden"); };
function bubble(who, e) {
  const el = $(`.pl.${who} .bubble`); if (!el) return;
  el.textContent = e; el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), 2500);      // иначе при возврате на экран эмоция «проигралась» бы снова
  if (who === "opp") hap("light");
}

// таймер, пауза после ошибки, дым, обратный отсчёт до следующего раунда
function tick() {
  if (S.screen !== "battle" || !D) return;
  const now = performance.now();
  if (D.roundActive) {
    const rem = Math.max(0, (D.deadline - now) / 1000);
    $("#timer").textContent = `${Math.floor(rem / 60)}:${String(Math.floor(rem % 60)).padStart(2, "0")}`;
    $("#bTimer").textContent = $("#timer").textContent; $("#bTimer").classList.toggle("low", rem < 30);
    $("#timer").classList.toggle("low", rem < 30); $(".tbar").classList.toggle("low", rem < 30);
    $("#tbar").style.width = (Math.min(1, rem / D.total) * 100) + "%";
    const locked = now < D.lockUntil, lm = $("#lockMask");
    lm.classList.toggle("hidden", !(locked || rem <= 0));
    $("#lockText").textContent = rem <= 0 ? "Твоё время вышло — ждём соперника" : `Неверно! Подожди ${Math.ceil((D.lockUntil - now) / 1000)} с`;
    const bl = $("#bLock"); bl.classList.toggle("hidden", !(locked || rem <= 0)); bl.textContent = $("#lockText").textContent;
    updateAnswer();
    if (D.smoke) smokeStep(now);
  } else { $("#lockMask").classList.add("hidden"); $("#bLock").classList.add("hidden"); }
  const rn = $("#rNext"); if (rn) rn.textContent = Math.max(0, Math.ceil((D.rendNext - now) / 1000));
}
setInterval(tick, 250);

// дымовая шашка: условие перемешано (по зерну от бота), поверх дым; через стадии становится читаемее
function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function startSmoke(m) {
  if (!D) return;
  D.smoke = { start: performance.now() - (m.total - m.ms), total: m.total, seed: m.seed, stage: -1 };
  boardPost({ dm: "smoke", a: 0.93 });
  flash(`${m.by || "Соперник"} бросил дымовую шашку`, "warn"); hap("error");
  smokeStep(performance.now());
}
function smokeStep(now) {
  const s = D.smoke, el = (now - s.start) / s.total, cw = $("#cardwrap");
  if (el >= 1) { D.smoke = null; boardPost({ dm: "smoke", a: 0 }); cw.classList.remove("smoking"); cw.classList.add("fade"); setTimeout(() => cw.classList.remove("fade"), 900); flash("Дым рассеялся", "good"); return; }
  const stage = el >= 0.83 ? 2 : el >= 0.5 ? 1 : 0;
  cw.classList.add("smoking"); cw.classList.remove("fade");
  if (stage !== s.stage) { s.stage = stage; drawSmoke(stage, s.seed); boardPost({ dm: "smoke", a: [0.93, 0.72, 0.45][stage] }); }
}
function drawSmoke(stage, seed) {
  const img = $("#taskImg"), cv = $("#smokeCv");
  if (!img.naturalWidth) { img.onload = () => D && D.smoke && drawSmoke(stage, seed); return; }
  const w = Math.min(img.naturalWidth, 900), h = Math.round(img.naturalHeight * w / img.naturalWidth);
  cv.width = w; cv.height = h; const ctx = cv.getContext("2d"), rnd = mulberry(seed);
  const cols = 3, rows = 4, n = cols * rows, order = [...Array(n).keys()];
  if (stage === 0) { for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } }
  else if (stage === 1) { for (let k = 0; k < 3; k++) { const i = Math.floor(rnd() * n); let j = Math.floor(rnd() * n); if (j === i) j = (j + 1) % n; [order[i], order[j]] = [order[j], order[i]]; } }
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  const tw = w / cols, th = h / rows, sw = img.naturalWidth / cols, sh = img.naturalHeight / rows;
  for (let d = 0; d < n; d++) { const s = order[d]; ctx.drawImage(img, (s % cols) * sw, Math.floor(s / cols) * sh, sw, sh, (d % cols) * tw, Math.floor(d / cols) * th, tw + 1, th + 1); }
  const alpha = [0.62, 0.45, 0.27][stage], clouds = [9, 7, 5][stage];
  for (let i = 0; i < clouds; i++) {
    const rx = w * (0.12 + rnd() * 0.25), ry = h * (0.1 + rnd() * 0.22), cx = rnd() * w, cy = rnd() * h;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, `rgba(110,110,125,${alpha})`); g.addColorStop(1, "rgba(110,110,125,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  cv.style.filter = `blur(${[3, 2, 1][stage]}px)`;
}

// итог раунда
function onRend(m) {
  if (!D) return;
  D.roundActive = false; D.smoke = null; $("#cardwrap").classList.remove("smoking"); boardPost({ dm: "smoke", a: 0 }); endPeek();
  D.results[m.n - 1] = m.winner === "you" ? "w" : m.winner === "opp" ? "l" : "d";
  setScore(m.score); D.rendNext = performance.now() + (m.next || 0);
  const w = m.winner, last = Math.max(...m.score) >= D.need;
  const ico = w === "you" ? "trophy" : w === "opp" ? "cross" : "hourglass", ttl = w === "you" ? "Ты первый" : w === "opp" ? "Соперник раньше" : "Время вышло";
  $("#rCard").innerHTML = `<div class="rpanel ${w}"><div class="rico">${ic(ico, "xl")}</div><div class="big ${w}">${ttl}</div>
    <div class="rscore"><b>${m.score[0]}</b><i>:</i><b>${m.score[1]}</b></div>
    <div class="ans">Ответ <b>${esc(m.answer)}</b></div>
    ${last ? "" : `<div class="rnext"><span class="rbar"><i style="animation-duration:${Math.max(1, (m.next || 0) / 1000)}s"></i></span><span>Следующий раунд через <b id="rNext">${Math.ceil((m.next || 0) / 1000)}</b> с</span></div>`}</div>`;
  $("#roundEnd").classList.remove("hidden"); $("#emotes").classList.add("hidden");
  if (w === "you") { hap("success"); confetti($("#s-battle")); } else hap("error");
}

// ------------------------------------------------------------------ итог дуэли
function onEnd(m) {
  if (D) { D.ended = true; syncChat(); }
  clearTimeout(endTimer);
  const go = () => { showResult(m); };
  endTimer = setTimeout(go, S.screen === "battle" && !$("#roundEnd").classList.contains("hidden") ? 2600 : 300);
  if (D) { D.ended = true; D.roundActive = false; }
  endBoard();
}
function showResult(m) {
  const sc = $("#s-result"), r = m.result;
  const title = { win: "ПОБЕДА", loss: "Поражение", draw: "Ничья", void: "Не засчитана" }[r] || "Конец";
  const sub = r === "void" ? esc(m.why || "") : m.why === "opp_quit" ? "Соперник сдался" : m.why === "me_quit" ? "Ты сдался" : `против ${esc(m.opp)}`;
  let rows = "";
  if (m.rating) {
    const d = m.rating.new - m.rating.old, up = m.rating.league_new.name !== m.rating.league_old.name;
    rows += `<div class="stat"><span>Рейтинг</span><b><span id="rNow">${m.rating.old}</span> <span class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : "−"}${Math.abs(d)}</span></b></div>`;
    if (up) rows += `<div class="stat"><span>${d > 0 ? "Новая лига" : "Лига изменилась"}</span><b>${esc(m.rating.league_new.name)}</b></div>`;
  }
  if (m.coins && m.coins.delta) rows += `<div class="stat"><span>Монетки</span><b class="${m.coins.delta > 0 ? "up" : "down"}">${m.coins.delta > 0 ? "+" : "−"}${Math.abs(m.coins.delta)}</b></div>`;
  if (r === "win" && m.streak >= 2) rows += `<div class="stat"><span>Серия побед</span><b>${m.streak}</b></div>`;
  if (m.note) rows += `<p class="hint">${esc(m.note)}</p>`;
  if (m.chest) {
    const g = m.chest.kind === "gold";
    rows += `<div class="chestDrop"><span class="ico">${ic(g ? "gift" : "chest", "xl")}</span><div class="grow"><b>${g ? "Золотой сундук" : "Сундучок"}</b><br><small>${m.chest.first ? "Первая победа дня" : m.chest.streak_bonus ? "Три победы подряд" : "За победу в дуэли"}</small></div><button class="btn gold" data-open="${m.chest.id}">Открыть</button></div>`;
  }
  if (m.chest_note) rows += `<p class="hint">${esc(m.chest_note)}</p>`;
  const ico = { win: "trophy", loss: "cross", draw: "swords", void: "question" }[r] || "swords";
  const myName = (D && D.you && D.you.name) || (S.me && S.me.name) || "Ты";
  sc.innerHTML = `<div class="resHero ${r}"><div class="rEmoji">${ic(ico, "xxl")}</div><div class="banner ${r}">${title}</div><div class="muted">${sub}</div></div>
    ${D && D.cfgText ? `<div class="cfgLine">${esc(D.cfgText)}</div>` : ""}
    ${r === "void" ? "" : `<div class="scorePanel ${r}"><div class="sp"><b>${m.score[0]}</b><small>${esc(myName)}</small></div><span>:</span><div class="sp"><b>${m.score[1]}</b><small>${esc(m.opp || "Соперник")}</small></div></div>`}
    <div class="cardrow">${rows}</div>
    <div class="btns">${m.can_rematch ? `<button class="btn red" id="rematchBtn">Реванш</button>` : ""}<button class="btn ghost" id="toLobby">В лобби</button></div>`;
  S.rematch = null; renderRematch();
  show("result");
  if (r === "win") { confetti(sc); hap("success"); } else hap(r === "loss" ? "error" : "light");
  if (m.rating) countTo($("#rNow"), m.rating.old, m.rating.new, 900);
  if (S.me) { S.me.coins = m.coins ? m.coins.total : S.me.coins; }
  tg && tg.disableClosingConfirmation && tg.disableClosingConfirmation();
}
function renderRematch() {
  const b = $("#rematchBtn"); if (!b) return;
  const r = S.rematch;
  b.disabled = r === "wait";
  b.textContent = r === "wait" ? "Ждём ответа…" : r ? `Принять реванш от ${r.name}` : "Реванш";
  b.classList.toggle("pulse", !!r && r !== "wait");
}
$("#s-result").onclick = (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.id === "toLobby") { send({ t: "me" }); goLobby(); }
  else if (t.id === "rematchBtn") send({ t: "rematch" });
  else if (t.dataset.open) { S.pendingChest = true; openChest(+t.dataset.open, t.closest(".chestDrop").querySelector("b").textContent.includes("Золот") ? "gold" : "wood"); t.closest(".chestDrop").remove(); }
};

// ------------------------------------------------------------------ окна: сундуки, магазин, топ, правила
function openModal(name) { S.modal = name; renderModal(); $("#modal").classList.remove("hidden"); }
function closeModal() { S.modal = null; $("#modal").classList.add("hidden"); }
$("#modal").onclick = (e) => { if (e.target.id === "modal" || e.target.closest(".x")) closeModal(); };
function sheet(title, body) { $("#sheet").innerHTML = `<h2><span>${title}</span><button class="x" aria-label="Закрыть">${ic("cross")}</button></h2>${body}`; }
function renderModal() {
  const me = S.me; if (!me) return;
  if (S.modal === "shop") {
    sheet("Магазин", `<p>У тебя ${ic("coin")} <b>${me.coins}</b>. Предметы тратятся в дуэлях.</p>` + me.shop.map((it) =>
      `<div class="shopRow"><span class="ico">${itemIc(it.key, "l")}</span><div class="t"><b>${esc(it.name)}</b><small>В рюкзаке: ${me.inv[it.key] || 0}. ${esc(it.desc)}</small></div>
       <button class="btn gold" data-buy="${it.key}" ${me.coins < it.price ? "disabled" : ""}>${it.price} ${ic("coin")}</button></div>`).join("") +
      `<p class="hint">Монетки зарабатываются решением задач в боте и на общей доске, а ещё — сундуками за победы.</p>`);
  } else if (S.modal === "chests") {
    const ch = me.chests;
    sheet("Сундуки", ch.length ? `<div class="chestGrid">${ch.map((c) => `<div class="chestCell ${c.kind}" data-chest="${c.id}" data-kind="${c.kind}"><span class="ico">${ic(c.kind === "gold" ? "gift" : "chest", "xl")}</span><b>${c.kind === "gold" ? "Золотой" : "Обычный"}</b></div>`).join("")}</div><p class="hint">Нажми на сундук, чтобы открыть.</p>`
      : `<div class="empty">Сундуков пока нет.<br>Побеждай в дуэлях — за победу над человеком дают сундук!</div>`);
    $("#sheet").insertAdjacentHTML("beforeend", `<p class="hint">Сегодня можно получить ещё сундуков: ${me.chests_left}. ${me.first_win ? "Первая победа дня — золотой сундук." : ""}</p>`);
  } else if (S.modal === "rules") {
    sheet("Правила", `<div class="rulesGrid">
      <div class="rl"><span>${ic("swords", "l")}</span><div><b>Раунд</b><p>Вам обоим даётся одна задача из банка ФИПИ. Кто первым введёт верный ответ — берёт раунд. Ошибся — пауза 8 секунд.</p></div></div>
      <div class="rl"><span>${ic("clock", "l")}</span><div><b>Режим</b><p>Раундов от 1 до 7 (побеждает тот, кто выиграл больше половины), сложность, время и раздел. Соперника ищем с таким же режимом, друга можно позвать с любым.</p></div></div>
      <div class="rl"><span>${ic("board", "l")}</span><div><b>Доска</b><p>Кнопка «Доска» открывает твою личную доску с условием — соперник её не видит. Если вы оба на досках, экран делится пополам, а чужая половина закрыта.</p></div></div>
      <div class="rl"><span>${ic("smoke", "l")}</span><div><b>Предметы</b><p>Шашка перемешивает условие у соперника, часики отнимают 15 секунд, щит гасит атаку, подсказка даёт «коридор» ответа, «подглядеть» открывает на 10 секунд чужую доску — но он узнает об этом. Маркер даёт 30 секунд рисовать красным на доске соперника, потом всё стирается (один раз за дуэль).</p></div></div>
      <div class="rl"><span>${ic("gift", "l")}</span><div><b>Награды</b><p>Победа над человеком меняет рейтинг и приносит сундук (до 5 в день). Первая победа дня и каждая третья подряд — золотой сундук.</p></div></div>
      <div class="rl"><span>${ic("coin", "l")}</span><div><b>Ставки</b><p>Победитель забирает банк, 10% сгорает. Дуэль, брошенную до конца первого раунда, не засчитываем.</p></div></div>
      <div class="rl"><span>${ic("cat", "l")}</span><div><b>Ваттсон</b><p>Тренер: рейтинг не меняется, но за победу дают монетки.</p></div></div>
    </div>`);
  } else if (S.modal === "top") {
    sheet("Лучшие дуэлянты", `<div id="topBody" class="empty">Загружаем…</div>`);
  }
}
$("#sheet").onclick = (e) => {
  const buy = e.target.closest("[data-buy]"); if (buy) { send({ t: "buy", item: buy.dataset.buy }); hap("light"); return; }
  const ch = e.target.closest("[data-chest]"); if (ch) openChest(+ch.dataset.chest, ch.dataset.kind);
  if (e.target.closest("[data-close]")) closeModal();
};
function renderTop(m) {
  if (S.modal !== "top") return;
  const body = $("#topBody"); if (!body) return;
  body.className = "";
  body.innerHTML = m.top.length ? m.top.map((r, i) => `<div class="topRow ${r.me ? "me" : ""}"><span class="rk">${i + 1}</span>${avatar(r.name, false, "sm")}<span class="tn">${esc(r.name)}</span><span class="lgn">${esc(r.league || "")}</span><b>${r.rating}</b></div>`).join("")
    + `<p class="hint">${m.place ? `Ты на ${m.place} месте из ${m.total}` : "Сыграй первую дуэль с человеком — и попадёшь в таблицу!"}</p>` : `<div class="empty">Пока никто не сыграл. Будь первым!</div>`;
}
function openChest(id, kind) {
  S.modal = "opening"; $("#modal").classList.remove("hidden");
  sheet("", `<div class="openAnim"><div class="box shake">${ic(kind === "gold" ? "gift" : "chest", "xxl")}</div><p>Открываем…</p></div>`);
  S.pendingChest = { t0: Date.now() };
  send({ t: "chest", id });
}
async function revealChest(res) {
  const wait = S.pendingChest ? Math.max(0, 900 - (Date.now() - S.pendingChest.t0)) : 0;
  await sleep(wait); S.pendingChest = null;
  const loot = [];
  if (res.coins) loot.push(`<span>${ic("coin")} +${res.coins}</span>`);
  (res.items || []).forEach((k) => loot.push(`<span>${itemIc(k)} +1</span>`));
  S.modal = "opening"; $("#modal").classList.remove("hidden");
  sheet("", `<div class="openAnim"><div class="box">${ic(res.kind === "gold" ? "gift" : "chest", "xxl")}</div><div class="loot">${loot.join("")}</div><button class="btn gold" data-close="1">Круто!</button></div>`);
  hap("success"); confetti($("#modal"));
}
function giftModal(g) {
  S.modal = "gift";
  sheet("Стартовый набор", `<p>Добро пожаловать на дуэли! Мы положили тебе в рюкзак: ${Object.keys(g).map((k) => `${itemIc(k)} ×${g[k]}`).join(", ")}.</p><button class="btn gold" data-close="1">Поехали!</button>`);
  $("#modal").classList.remove("hidden");
}

// ------------------------------------------------------------------ увеличение условия
function applyZoom() { $("#cardInner").style.width = Math.round(ZOOM * 100) + "%"; }
function setZoom(z) { ZOOM = Math.max(0.75, Math.min(3, z)); store.set("wd_zoom", String(ZOOM)); applyZoom(); hap("light"); }
$("#zIn").onclick = () => setZoom(ZOOM + 0.25);
$("#zOut").onclick = () => setZoom(ZOOM - 0.25);
$("#zOrig").onclick = () => {
  if (!D || !D.fullImg) return;
  D.orig = !D.orig; $("#taskImg").src = D.orig ? D.fullImg : D.cardImg; $("#zOrig").classList.toggle("on", D.orig);
  ZOOM = 1; applyZoom(); $("#scr").scrollTo(0, 0); hap("light");
};
applyZoom();

// ------------------------------------------------------------------ доска внутри дуэли
// У каждого игрока своя закрытая комната на сервере доски. Свою доску рисуем в iframe (board.html?dm=1); чужая закрыта,
// пока не куплено «подглядеть» — тогда сервер открывает её на 10 секунд только для чтения.
const B = { open: false, ready: false, peekT: null };
const boardUrl = (room, ws, extra) => `board.html?room=${encodeURIComponent(room)}&ws=${encodeURIComponent(ws)}&dm=1${extra || ""}&v=42`;
function boardPost(msg) { try { const w = $("#bMine").contentWindow; if (w && B.ready) w.postMessage(msg, location.origin); } catch (e) {} }
function postRound() { if (D && D.img && D.roundActive) boardPost({ dm: "round", n: D.round, img: D.img }); }
window.addEventListener("message", (e) => {
  if (e.origin !== location.origin || !e.data || e.data.dm !== "ready" || e.source !== $("#bMine").contentWindow) return;
  B.ready = true; postRound();
  if (D && D.smoke) boardPost({ dm: "smoke", a: 0.8 });
});
function openBoard() {
  if (!D || D.ended || S.screen !== "battle") return;
  if (!D.board || !D.board.room || !D.board.ws) return toast("Доска сейчас недоступна", true);
  const f = $("#bMine");
  B.open = true; syncChat(); $("#bview").classList.remove("hidden"); $("#emotes").classList.add("hidden");           // сначала показать окно — иначе доска загрузится «нулевой ширины»
  if (!f.getAttribute("src")) f.src = boardUrl(D.board.room, D.board.ws, `&n=${encodeURIComponent(D.you.name)}`);
  send({ t: "board", on: true }); renderBoard(); hap("light");
}
function closeBoard() {
  if (!B.open) return;
  B.open = false; syncChat(); $("#bview").classList.add("hidden"); endPeek(); document.activeElement && document.activeElement.blur && document.activeElement.blur();
  send({ t: "board", on: false }); renderBoard();
}
function resetBoard() {                                     // совсем новая дуэль или выход в лобби: iframe-ы выбрасываем
  B.open = false; B.ready = false; endPeek();
  $("#bview").classList.add("hidden");
  const m = $("#bMine"); m.removeAttribute("src"); try { m.src = "about:blank"; m.removeAttribute("src"); } catch (e) {}
  $("#bOppPane").classList.add("hidden"); $("#bsplit").classList.remove("two");
}
function endBoard() {                                       // дуэль закончилась: комнату стираем, окно закрываем
  boardPost({ dm: "end" }); B.open = false; $("#bview").classList.add("hidden"); endPeek();
  setTimeout(() => { if (D && D.ended || !D) resetBoard(); }, 500);
}
function onOppBoard(on) {
  if (!D) return;
  const was = D.oppBoard; D.oppBoard = !!on;
  if (on && !was && B.open) flash("Соперник тоже сел за доску", "info");
  renderBoard();
}
function renderBoard() {
  if (!D) return;
  const human = !D.opp.bot, two = human && (D.oppBoard || !!B.peek);
  $("#bOppPane").classList.toggle("hidden", !two); $("#bsplit").classList.toggle("two", two);
  $("#oppDot").classList.toggle("hidden", !(human && D.oppBoard));
  $("#bScore").textContent = `${D.score[0]} : ${D.score[1]}`;
  $("#bOppTitle").textContent = "Доска: " + D.opp.name;
  $("#bOppSub").textContent = B.peek ? (B.peek.gf ? "рисуешь красным" : "подглядываешь") : "закрыта";
  const n = (D.inv && D.inv.peek) || 0, can = D.cfg.items && n > 0 && D.peeks > 0;
  $("#bPeekN").textContent = D.cfg.items ? `· ${n} шт.` : "";
  $("#bPeek").disabled = !D.cfg.items; $("#bPeek").classList.toggle("dim", !can);
  $("#bPeek").title = D.cfg.items ? "Открыть доску соперника на 10 секунд" : "В этой дуэли предметы отключены";
}
function startPeek(m, gf) {                               // gf — маркер: та же панель, но можно рисовать (красным), и время на экране своё
  if (!D) return;
  endPeek();
  if (!B.open) openBoard();
  B.peek = { until: performance.now() + m.ms, gf: !!gf };
  const f = $("#bOpp"); f.src = boardUrl(m.room, m.ws, gf ? "&gf=1" : "&ro=1"); f.classList.remove("hidden");
  $("#bCover").classList.add("hidden"); $("#peekTimer").classList.remove("hidden");
  const upd = () => { const left = Math.ceil((B.peek.until - performance.now()) / 1000); if (left <= 0) return endPeek(); $("#peekTimer").textContent = `${B.peek.gf ? "Рисуй! Ещё" : "Ещё"} ${left} с`; };
  upd(); B.peekT = setInterval(upd, 250); renderBoard(); hap("light");
}
function endPeek() {
  clearInterval(B.peekT); B.peekT = null; B.peek = null;
  const f = $("#bOpp"); f.classList.add("hidden"); f.removeAttribute("src"); try { f.src = "about:blank"; f.removeAttribute("src"); } catch (e) {}
  $("#bCover").classList.remove("hidden"); $("#peekTimer").classList.add("hidden");
  if (D) renderBoard();
}
$("#boardBtn").onclick = () => openBoard();
$("#bBack").onclick = () => closeBoard();
$("#bPeek").onclick = () => send({ t: "item", item: "peek" });
function boardAnswer() {
  const v = $("#bAnsIn").value.trim().replace(/[−–—]/g, "-").replace(".", ",");
  if (!v || !canAnswer()) return;
  D.ans = v; submitAnswer();
}
$("#bAnsGo").onclick = boardAnswer;
$("#bAnsIn").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); boardAnswer(); } });
$("#bAnsIn").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/[^0-9.,\-−eE]/g, ""); });

connect();
