/* System Design Interview playbook — app shell.
   Data-driven single page: LESSONS / QUIZ / GLOSSARY come from window.SDI_DATA (inlined at build time).
   Progress lives in localStorage (falls back to window.name when storage is blocked). */
(function () {
"use strict";
const D = window.SDI_DATA;
const LESSONS = D.LESSONS, QUIZ = D.QUIZ, GLOSSARY = D.GLOSSARY, META = D.META || {};
const KEY = "sdiPlaybook.v1";
const LEVEL = {must: "Must know", good: "Good to know", background: "Background · skim"};
const QTYPE = {concept: "Concept check", tradeoff: "Trade-off", scenario: "Pick the best architecture", calc: "Estimation", factcheck: "Fact-check"};
const LBY = Object.fromEntries(LESSONS.map(l => [l.id, l]));
const QBY = {}; QUIZ.forEach(q => (QBY[q.ch] = QBY[q.ch] || []).push(q));
const QID = Object.fromEntries(QUIZ.map(q => [q.id, q]));
const ALLCARDS = LESSONS.flatMap(l => (l.cards || []).map(c => Object.assign({ch: l.id}, c)));
const ALLDRILLS = LESSONS.flatMap(l => (l.drills || []).map(d => Object.assign({ch: l.id}, d)));
const ALLERRATA = LESSONS.flatMap(l => (l.errata || []).map(e => Object.assign({ch: l.id}, e)));
const ALLTOPICS = LESSONS.reduce((n, l) => n + l.topics.length, 0);

// ---------- storage: localStorage, falling back to window.name (survives reloads in this tab) ----------
const store = (() => {
  let mode = "local";
  try { const k = "__sdipb_test"; localStorage.setItem(k, "1"); localStorage.removeItem(k); } catch (e) { mode = "tab"; }
  function read() {
    try {
      if (mode === "local") return JSON.parse(localStorage.getItem(KEY) || "null");
      const w = JSON.parse(window.name || "{}"); return w[KEY] || null;
    } catch (e) { return null; }
  }
  function write(v) {
    try {
      if (mode === "local") localStorage.setItem(KEY, JSON.stringify(v));
      else { let w = {}; try { w = JSON.parse(window.name || "{}"); } catch (e) {} w[KEY] = v; window.name = JSON.stringify(w); }
    } catch (e) { mode = "tab"; }
  }
  return {read, write, get mode() { return mode; }};
})();
function blank() { return {topics: {}, cards: {}, drills: {}, q: {}, quizBest: {}, mocks: [], started: new Date().toISOString()}; }
let st = Object.assign(blank(), store.read() || {});
function save() { st.updated = new Date().toISOString(); store.write(st); }

// ---------- helpers ----------
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const strip = (h) => String(h).replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const bar = (p, ok, low) => `<div class="bar ${ok ? "ok" : low ? "low" : ""}"><div style="width:${Math.max(0, Math.min(100, Math.round(p)))}%"></div></div>`;
function ring(p) {
  const r = 22, c = 2 * Math.PI * r, off = c * (1 - p / 100);
  return `<div class="ringwrap"><progress class="sr" max="100" value="${Math.round(p)}" aria-label="Overall progress">${Math.round(p)}%</progress><svg class="ring" viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="${r}" fill="none" stroke="var(--muted)" stroke-width="6"/><circle cx="27" cy="27" r="${r}" fill="none" stroke="${p >= 100 ? "var(--ok)" : "var(--primary)"}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 27 27)"/><text x="27" y="31" text-anchor="middle" font-size="12" font-weight="600" fill="currentColor">${Math.round(p)}%</text></svg></div>`;
}
function tick(done, total) {
  if (total && done >= total) return `<span class="tick done" aria-hidden="true">✓</span>`;
  if (done > 0) return `<span class="tick part" style="--p:${Math.round(100 * done / total)}%" aria-hidden="true"></span>`;
  return `<span class="tick" aria-hidden="true"></span>`;
}
const chLabel = (l) => l.num ? `Ch ${l.num}` : "Start";
const lessonDone = (l) => l.topics.filter(t => st.topics[t.id]).length;
function chStats(l) {
  const qs = QBY[l.id] || [], tried = qs.filter(q => st.q[q.id]);
  const cards = l.cards || [], drills = l.drills || [];
  return {
    topics: l.topics.length, topicsDone: lessonDone(l),
    qs: qs.length, tried: tried.length, mastered: qs.filter(q => st.q[q.id] && st.q[q.id].last).length,
    attempts: tried.reduce((n, q) => n + st.q[q.id].n, 0), right: tried.reduce((n, q) => n + st.q[q.id].right, 0),
    wrongNow: qs.filter(q => st.q[q.id] && !st.q[q.id].last).length,
    cards: cards.length, got: cards.filter(c => st.cards[c.id] === "got").length, shaky: cards.filter(c => st.cards[c.id] === "shaky").length,
    drills: drills.length, drillsDone: drills.filter(d => st.drills[d.id]).length,
  };
}
function totals() {
  const doneTopics = LESSONS.reduce((n, l) => n + lessonDone(l), 0);
  const lessonsDone = LESSONS.filter(l => lessonDone(l) === l.topics.length).length;
  const mastered = QUIZ.filter(q => st.q[q.id] && st.q[q.id].last).length;
  const wrong = QUIZ.filter(q => st.q[q.id] && !st.q[q.id].last);
  const got = ALLCARDS.filter(c => st.cards[c.id] === "got").length;
  const shaky = ALLCARDS.filter(c => st.cards[c.id] === "shaky").length;
  const drills = ALLDRILLS.filter(d => st.drills[d.id]).length;
  const overall = 100 * (doneTopics / Math.max(1, ALLTOPICS) * 0.5 + mastered / Math.max(1, QUIZ.length) * 0.3 +
    got / Math.max(1, ALLCARDS.length) * 0.15 + drills / Math.max(1, ALLDRILLS.length) * 0.05);
  return {doneTopics, lessonsDone, mastered, wrong, got, shaky, drills, overall};
}
function weakAreas() {
  const out = [];
  for (const l of LESSONS) {
    const S = chStats(l), why = [];
    let score = 0;
    if (S.attempts >= 3) { const acc = S.right / S.attempts; if (acc < 0.7) { why.push(`quiz accuracy ${Math.round(acc * 100)}% (${S.right}/${S.attempts} answers)`); score += (0.7 - acc) * 10 + 1; } }
    if (S.wrongNow) { why.push(`${S.wrongNow} question${S.wrongNow > 1 ? "s" : ""} last answered wrong`); score += S.wrongNow * 0.6; }
    if (S.shaky) { why.push(`${S.shaky} follow-up card${S.shaky > 1 ? "s" : ""} marked shaky`); score += S.shaky * 0.8; }
    if (why.length) out.push({l, why, score, S});
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------- routing ----------
let view = {name: "home"};
function parseHash() {
  let h = location.hash.replace(/^#\/?/, "");
  try { h = decodeURIComponent(h); } catch (e) {}
  const p = h.split("/");
  switch (p[0]) {
    case "ch": if (LBY[p[1]]) return {name: "lesson", id: p[1], topic: p[2]}; break;
    case "quiz": return p[1] && LBY[p[1]] ? {name: "quiz", id: p[1]} : {name: "quizhub"};
    case "review": case "mock": case "drills": case "errata": case "whatif": case "glossary": case "cheats": return {name: p[0]};
    case "cards": return {name: "cards", id: LBY[p[1]] ? p[1] : undefined};
    case "search": return {name: "search", q: p.slice(1).join("/")};
  }
  return {name: "home"};
}
function hashFor(v) {
  switch (v.name) {
    case "lesson": return "#/ch/" + v.id + (v.topic ? "/" + v.topic : "");
    case "quiz": return "#/quiz/" + v.id;
    case "quizhub": return "#/quiz";
    case "cards": return "#/cards" + (v.id ? "/" + v.id : "");
    case "search": return "#/search/" + encodeURIComponent(v.q || "");
    case "home": return "#/home";
    default: return "#/" + v.name;
  }
}
function go(v) {
  const h = hashFor(v);
  if (location.hash === h) { view = v; render(); } else location.hash = h;
}
window.addEventListener("hashchange", () => { view = parseHash(); render(); });

// ---------- cleanup registry for widgets with timers ----------
let cleanups = [];
function onCleanup(fn) { cleanups.push(fn); }
function cleanup() { cleanups.forEach(f => { try { f(); } catch (e) {} }); cleanups = []; }

// ---------- sidebar ----------
function navActive(v) {
  const n = view.name;
  if (v.name === "lesson") return n === "lesson" && view.id === v.id;
  if (v.name === "quizhub") return n === "quizhub" || n === "quiz" || (n === "practice" && run && run.key !== "review");
  if (v.name === "review") return n === "review" || (n === "practice" && run && run.key === "review");
  if (v.name === "mock") return n === "mock" || n === "mockrun" || n === "mockresult";
  return n === v.name;
}
const ICO = {
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>`,
  review: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  mock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2"/><path d="M9 2h6"/></svg>`,
  cards: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h10M7 13h6"/></svg>`,
  drills: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h2M14 10h2M8 14h2M14 14h2M8 18h8"/></svg>`,
  cheats: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16M4 10h16M4 15h10M4 20h8"/></svg>`,
  whatif: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`,
  errata: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c5.5 0 10-4.5 10-10S17.5 2 12 2 2 6.5 2 12s4.5 10 10 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
  glossary: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
};
const ico = (k) => `<span class="ico" aria-hidden="true">${ICO[k] || ""}</span>`;
function renderNav() {
  const T = totals();
  const item = (inner, v, label) => `<a class="navitem ${navActive(v) ? "active" : ""}" href="${hashFor(v)}"${navActive(v) ? ' aria-current="page"' : ""}${label ? ` aria-label="${esc(label)}"` : ""}>${inner}</a>`;
  let h = `<button type="button" class="btn small navclose" data-act="closenav">Close menu</button><div class="brand"><div><div class="b-kicker">Interactive Edition</div><h1>System Design Interview</h1><small>Alex Xu · 2nd Edition</small></div><div class="b-prog"><div class="b-progrow"><span>Progress</span><b>${Math.round(T.overall)}%</b></div>${bar(T.overall, T.overall >= 100)}</div></div>`;
  h += `<div class="navsave">${store.mode === "local" ? `<span class="savedot"></span>Progress saved locally` : `<span class="savedot warn"></span>Tab-only storage · use Export`}</div>`;
  h += item(`${ico("home")} Overview &amp; progress`, {name: "home"});
  let part = "";
  for (const l of LESSONS) {
    if (l.part !== part) { part = l.part; h += `<div class="navsec">${esc(part)}</div>`; }
    const d = lessonDone(l), n = l.topics.length;
    h += item(`${tick(d, n)}<span>${l.num ? `<span class="chn">${l.num}.</span> ` : ""}${esc(l.nav || l.title)}</span><span class="cnt">${d}/${n}</span>`, {name: "lesson", id: l.id},
      `${l.num ? "Chapter " + l.num + ": " : ""}${l.title}, ${d} of ${n} topics done`);
  }
  h += `<div class="navsec">Practice</div>`;
  h += item(`${tick(T.mastered, QUIZ.length)}<span>Chapter quizzes</span><span class="cnt">${T.mastered}/${QUIZ.length}</span>`, {name: "quizhub"});
  h += item(`${ico("review")} Review mistakes<span class="cnt">${T.wrong.length}</span>`, {name: "review"});
  h += item(`${ico("mock")} Timed mock test`, {name: "mock"});
  h += item(`${ico("cards")} Interview follow-ups<span class="cnt">${T.got}/${ALLCARDS.length}</span>`, {name: "cards"});
  h += item(`${ico("drills")} Estimation drills<span class="cnt">${T.drills}/${ALLDRILLS.length}</span>`, {name: "drills"});
  h += `<div class="navsec">Reference</div>`;
  h += item(`${ico("cheats")} Cheat sheet`, {name: "cheats"});
  h += item(`${ico("whatif")} Roads not taken`, {name: "whatif"});
  h += item(`${ico("errata")} Errata ledger<span class="cnt">${ALLERRATA.length}</span>`, {name: "errata"});
  h += item(`${ico("glossary")} Glossary<span class="cnt">${GLOSSARY.length}</span>`, {name: "glossary"});
  h += item(`${ico("search")} Search`, {name: "search", q: ""});
  const cur = themeGet();
  h += `<div class="navsec">Theme</div><div class="themeseg" role="group" aria-label="Colour theme">${[["", "System"], ["light", "Light"], ["dark", "Dark"]].map(([v, t]) => `<button type="button" data-act="theme" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join("")}</div>`;
  $("#nav").innerHTML = h;
}

// ---------- theme (meta-driven; see dark-mode-toggle guidance) ----------
function themeGet() { try { return localStorage.getItem("color-scheme") || ""; } catch (e) { return ""; } }
function themeSet(v) {
  try { if (v) localStorage.setItem("color-scheme", v); else localStorage.removeItem("color-scheme"); } catch (e) {}
  const m = $('meta[name="color-scheme"]'); if (m) m.content = v || "light dark";
}
window.addEventListener("storage", (e) => {
  if (e.key === "color-scheme") { const m = $('meta[name="color-scheme"]'); if (m) m.content = e.newValue || "light dark"; renderNav(); }
  if (e.key === KEY && e.newValue) { try { st = Object.assign(blank(), JSON.parse(e.newValue)); render(); } catch (err) {} }
});

// ---------- mobile drawer ----------
const mq = window.matchMedia("(max-width: 900px)");
function syncDrawerRole() {
  const nav = $("#nav");
  if (mq.matches) { nav.setAttribute("role", "dialog"); nav.setAttribute("aria-label", "Chapters and tools"); }
  else { nav.removeAttribute("role"); nav.removeAttribute("aria-modal"); closeNav(true); }
}
function openNav() {
  document.body.classList.add("navopen"); $("#main").inert = true; $("#nav").setAttribute("aria-modal", "true");
  $("#menubtn").setAttribute("aria-expanded", "true");
  const a = $("#nav .navitem.active") || $("#nav .navitem"); if (a) a.focus();
}
function closeNav(silent) {
  if (!document.body.classList.contains("navopen")) return;
  document.body.classList.remove("navopen"); $("#main").inert = false; $("#nav").removeAttribute("aria-modal");
  $("#menubtn").setAttribute("aria-expanded", "false"); if (!silent) $("#menubtn").focus();
}
mq.addEventListener("change", syncDrawerRole);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeNav(); });

// ---------- shared fragments ----------
function checkBtn(on, id, labelOn, labelOff) { return `<button type="button" class="check ${on ? "on" : ""}" data-act="tick" data-id="${id}" aria-pressed="${on}"><span class="box" aria-hidden="true">${on ? "✓" : ""}</span><span class="lbl">${on ? labelOn : labelOff}</span></button>`; }
function errataHtml(e, withCh) {
  const src = (e.src || []).map(([t, u]) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)).join(" · ");
  return `<div class="errata" id="e-${e.id}"><div class="eh">Fact-check${withCh ? " · " + esc(chLabel(LBY[e.ch])) : ""} <span class="et">— ${e.title}</span></div><div class="eb"><div class="said"><span class="lbl">The book says</span>${e.book}</div><div class="truth"><span class="lbl">Correction</span>${e.truth}</div></div>${src ? `<div class="es">Verified against: ${src}</div>` : ""}</div>`;
}
function cardHtml(c, withCh) {
  const s = st.cards[c.id] || "";
  return `<details class="mockcard ${s}" data-card="${c.id}"><summary><span><span class="who">Interviewer follow-up${withCh ? " · " + esc(chLabel(LBY[c.ch])) : ""}${c.tag ? " · " + esc(c.tag) : ""}</span>${c.q}</span><span class="flip">Reveal answer</span></summary><div class="ans content"><span class="lvl">Strong interview answer</span>${c.a}<div class="rate"><span>How did your answer compare?</span><button type="button" class="btn small" data-act="rate" data-id="${c.id}" data-v="got" aria-pressed="${s === "got"}">Nailed it</button><button type="button" class="btn small" data-act="rate" data-id="${c.id}" data-v="shaky" aria-pressed="${s === "shaky"}">Revisit</button></div></div></details>`;
}
function drillHtml(d, withCh) {
  const done = !!st.drills[d.id];
  const steps = d.steps.map((s, i) => `<div class="dstep" hidden><span class="sn">Step ${i + 1} of ${d.steps.length}</span>${s}</div>`).join("");
  return `<div class="drill ${done ? "done" : ""}" data-drill="${d.id}"><div class="dh2"><h4>${done ? "<span class=\"d-tag\">Done</span> " : ""}${withCh ? esc(chLabel(LBY[d.ch])) + " · " : ""}${d.title}</h4><button type="button" class="btn small primary" data-act="reveal">Reveal step 1</button><button type="button" class="btn small" data-act="revealall">Show all</button></div><div class="dbody content">${d.prompt}<p class="think">Try it on paper first. Round aggressively, label your units.</p>${steps}<div class="dstep danswer" hidden><span class="sn">Answer</span>${d.answer}</div></div></div>`;
}
function optionOrder(q) { return shuffle(q.options.map((_, i) => i)); }
function qcheckHtml(q) {
  const order = optionOrder(q);
  return `<div class="qcheck" data-q="${q.id}"><div class="qh">Quick check · ${esc(QTYPE[q.type] || "Concept check")}</div><div class="qq">${q.q}</div>${order.map((oi, j) => `<button type="button" class="opt" data-act="qpick" data-oi="${oi}"><b>${String.fromCharCode(65 + j)}.</b> ${q.options[oi].t}</button>`).join("")}</div>`;
}
function answeredOpts(q, order, picked) {
  return order.map((oi, j) => {
    const o = q.options[oi], cls = o.ok ? "correct" : oi === picked ? "wrong" : "";
    const mark = o.ok ? "✓" : oi === picked ? "✗" : "";
    return `<button type="button" class="opt ${cls}" disabled>${mark ? `<span class="mark">${mark}</span>` : ""}<b>${String.fromCharCode(65 + j)}.</b> ${o.t}${o.why ? `<span class="why">${oi === picked && !o.ok ? "<b>Why not:</b> " : o.ok ? "<b>Why:</b> " : ""}${o.why}</span>` : ""}</button>`;
  }).join("");
}
const srcLine = (q) => q.src ? `<div class="muted" style="font-size:12.5px;margin-top:6px">Source: ${/^https?:\/\//.test(q.src) ? `<a href="${esc(q.src)}" target="_blank" rel="noopener">${esc(q.src)}</a>` : esc(q.src)}</div>` : "";

// ---------- home ----------
function renderHome() {
  const T = totals();
  const next = LESSONS.find(l => lessonDone(l) < l.topics.length);
  let h = `<div class="card"><div class="eyebrow">Your study playbook</div><h2 class="title">System Design Interview — An Insider's Guide <span class="muted" style="font-weight:500;font-size:18px">(2nd ed., Alex Xu)</span></h2>
    <p class="summary">All 16 chapters, rebuilt as a hands-on course: every concept, diagram and estimate from the book; the <b>roads the interviewer didn't take</b>; the book's mistakes <b>fixed and flagged</b>; and quizzes, drills and mock-interview cards that remember where you're weak. Work through the chapters in order, tick each topic once it makes sense, then test yourself.</p>
    ${next ? `<div class="row" style="margin-top:18px"><a class="btn primary" href="${hashFor({name: "lesson", id: next.id})}">${T.doneTopics ? "Continue" : "Start reading"}: ${esc(next.title)}</a><a class="btn" href="#/quiz">Chapter quizzes</a><a class="btn" href="#/mock">Mock test</a></div>` : `<div class="callout tip" style="margin-top:14px">Every topic is ticked. Take the mock test and clear your shaky cards.</div>`}</div>`;
  h += `<div class="grid4" style="margin-bottom:18px">
    <div class="stat"><b>${Math.round(T.overall)}%</b><span>overall progress</span></div>
    <div class="stat"><b>${T.doneTopics}/${ALLTOPICS}</b><span>topics read</span></div>
    <div class="stat"><b>${T.mastered}/${QUIZ.length}</b><span>quiz questions mastered</span></div>
    <div class="stat"><b>${T.got}/${ALLCARDS.length}</b><span>follow-ups nailed</span></div></div>`;
  const errCount = LESSONS.reduce((n, l) => n + (l.errata || []).length, 0);
  const wifCount = LESSONS.reduce((n, l) => n + (l.whatifs || []).length, 0);
  const drillCount = LESSONS.reduce((n, l) => n + (l.drills || []).length, 0);
  h += `<div class="card"><h3>Beyond the printed book</h3>
    <div class="kv">
      <div><a href="#/errata"><b>${errCount} book errata fixed</b></a><span>Arithmetic errors, schema typos, and outdated claims corrected in-place with RFC and paper citations.</span></div>
      <div><a href="#/whatif"><b>${wifCount} roads not taken</b></a><span>Every scoping Q&amp;A fork replayed with the alternative architecture when the interviewer pivots.</span></div>
      <div><a href="#/drills"><b>${drillCount} drills &amp; live simulators</b></a><span>Interactive Token Bucket, Consistent Hash Ring, Quorum, Vector Clock, Snowflake, Trie, and Delta-Sync labs.</span></div>
      <div><a href="#/cards"><b>${ALLCARDS.length} follow-ups &amp; ${QUIZ.length} quizzes</b></a><span>Active recall with per-option explanations, step-by-step estimation drills, and timed mock exams.</span></div>
    </div></div>`;
  const weak = weakAreas().slice(0, 5);
  h += `<div class="card"><h3>Where you're weak right now</h3>${weak.length ? `<p class="muted" style="margin:0 0 6px;font-size:13.5px">Ranked from your quiz answers and the cards you marked to revisit.</p>` + weak.map(w =>
    `<div class="lessonrow"><div class="t"><a href="${hashFor({name: "lesson", id: w.l.id})}">${esc(chLabel(w.l))} · ${esc(w.l.title)}</a><small>${esc(w.why.join(" · "))}</small></div>${w.S.qs ? `<button type="button" class="btn small primary" data-act="practice" data-ch="${w.l.id}" data-mode="weak">Practise</button>` : ""}<a class="btn small" href="${hashFor({name: "lesson", id: w.l.id})}">Re-read</a></div>`).join("")
    : `<p class="muted" style="margin:0;font-size:13.5px">Nothing flagged yet. Answer some quiz questions and rate a few follow-up cards, and this list fills in with the chapters that need another pass.</p>`}</div>`;
  let rows = "", part = "";
  for (const l of LESSONS) {
    if (l.part !== part) { part = l.part; rows += `<div class="eyebrow" style="margin:14px 0 4px">${esc(part)}</div>`; }
    const S = chStats(l), d = S.topicsDone, n = S.topics;
    const bits = [];
    if (S.qs) bits.push(`quiz ${S.mastered}/${S.qs} mastered${st.quizBest[l.id] != null ? ` (best ${st.quizBest[l.id]}%)` : ""}`);
    if (S.cards) bits.push(`cards ${S.got}/${S.cards}`);
    if (S.drills) bits.push(`drills ${S.drillsDone}/${S.drills}`);
    rows += `<div class="lessonrow">${tick(d, n)}<div class="t"><a href="${hashFor({name: "lesson", id: l.id})}">${l.num ? l.num + ". " : ""}${esc(l.title)}</a><small>${esc(strip(l.summary))}</small>${bits.length ? `<small style="margin-top:2px">${esc(bits.join(" · "))}</small>` : ""}</div><div style="width:140px">${bar(100 * d / n, d === n)}</div><span class="muted" style="font-size:12.5px;width:78px;text-align:right">${d}/${n} · ${l.minutes}m</span></div>`;
  }
  h += `<div class="card"><h3>Chapters</h3><p class="muted" style="margin:0;font-size:13.5px">A chapter gets a green check when all its topics are ticked. Total study time: about ${Math.max(1, Math.round(LESSONS.reduce((n, l) => n + l.minutes, 0) / 60))} hour${Math.round(LESSONS.reduce((n, l) => n + l.minutes, 0) / 60) > 1 ? "s" : ""}, quizzes and drills included.</p>${rows}</div>`;
  const mocks = st.mocks.slice(-5).reverse().map(m => `<div class="lessonrow"><div class="t">${new Date(m.at).toLocaleString()}<small>${esc((m.weak || []).length ? "Weakest: " + m.weak.join(", ") : "No weak chapter")}</small></div><b>${m.score}/${m.total}</b></div>`).join("");
  h += `<div class="grid2"><div class="card"><h3>How this playbook works</h3><ul class="remember" style="padding-left:20px;margin:6px 0">
      <li><b>Read</b> a topic, then tick it. Quick checks inside the chapter test you while it's fresh.</li>
      <li><span class="badge whatif" style="margin:0">Road not taken</span> sections replay the scoping Q&amp;A with the <i>other</i> answer.</li>
      <li><span class="badge fix" style="margin:0">Fact-check</span> notes show what the book said vs. what's true, with sources.</li>
      <li><b>Flip</b> the interviewer follow-up cards only after answering out loud.</li></ul></div>
    <div class="card"><h3>Mock tests</h3>${mocks || `<p class="muted" style="font-size:13.5px;margin:0">None yet. The mock test is 25 questions across all chapters, 30 minutes, with results at the end.</p>`}</div></div>`;
  h += `<div class="card"><h3>Your progress data</h3><p class="muted" style="font-size:13.5px;margin:0">${store.mode === "local" ? "Progress saves automatically in this browser." : "This view blocks browser storage, so progress lasts only while this tab is open. Export it before closing, and import it next time."} Last saved: ${st.updated ? new Date(st.updated).toLocaleString() : "never"}.</p>
    <div class="row" style="margin-top:12px"><button type="button" class="btn" data-act="export">⬇ Export progress</button><button type="button" class="btn" data-act="import">⬆ Import progress</button><button type="button" class="btn" data-act="reset">Reset everything</button><input type="file" id="impf" accept=".json,application/json" hidden></div></div>`;
  $("#main").innerHTML = h;
}

// ---------- lesson (chapter) ----------
// ?only=<topic-id> renders a single topic card (handy for screenshots and for sharing one card).
const ONLY = (() => { try { return new URLSearchParams(location.search).get("only"); } catch (e) { return null; } })();
function lessonHeadMeta(l) { const d = lessonDone(l), n = l.topics.length; return `<span>⏱ about ${l.minutes} min</span><span>${n} topics</span><span id="lp">${d}/${n} ticked</span>${bar(100 * d / n, d === n)}`; }
function compareTable(l) {
  return `<div class="tw" tabindex="0" role="region" aria-label="${esc(l.compare.title || "Comparison table")}"><table><thead><tr>${l.compare.head.map(c => `<th scope="col">${c}</th>`).join("")}</tr></thead><tbody>${l.compare.rows.map(r => `<tr>${r.map((c, k) => k === 0 ? `<th scope="row">${c}</th>` : `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function renderLesson(id, focusTopic) {
  const i = LESSONS.findIndex(l => l.id === id), l = LESSONS[i];
  const S = chStats(l);
  let h = `<div class="card"><div class="eyebrow">${esc(l.part)} · ${l.num ? `Chapter ${l.num} of ${META.chapters || 16}` : "Orientation"}${l.pages ? ` · book pp. ${esc(l.pages)}` : ""}</div><h2 class="title">${esc(l.title)}</h2><p class="summary">${l.summary}</p>
    <div class="legend"><span>Labels:</span><span class="badge must">${LEVEL.must}</span><span class="badge good">${LEVEL.good}</span><span class="badge background">${LEVEL.background}</span><span class="badge whatif">Road not taken</span></div>
    <div class="meta" id="lmeta">${lessonHeadMeta(l)}</div>
    <nav class="toc" aria-label="Topics in this chapter">${l.topics.map((t, j) => `<a href="${hashFor({name: "lesson", id, topic: t.id})}" data-act="jump" data-id="${t.id}" class="${st.topics[t.id] ? "done" : ""}">${j + 1}. ${esc(t.nav || t.title)}</a>`).join("")}</nav></div>`;
  const shown = ONLY && l.topics.some(t => t.id === ONLY) ? l.topics.filter(t => t.id === ONLY) : l.topics;
  shown.forEach((t) => {
    const j = l.topics.indexOf(t), on = !!st.topics[t.id];
    const checks = QUIZ.filter(q => q.at === t.id).map(qcheckHtml).join("");
    const badge = t.kind === "whatif" ? `<span class="badge whatif">Road not taken</span>` : t.level ? `<span class="badge ${t.level}">${LEVEL[t.level]}</span>` : "";
    h += `<section class="card topic k-${t.kind || "core"} ${on ? "done" : ""}" id="${t.id}" aria-labelledby="h-${t.id}"><div class="topichead"><span class="num" aria-hidden="true">${on ? "✓" : j + 1}</span><h3 id="h-${t.id}">${t.title}</h3>${badge}</div><div class="content">${t.html}${checks}</div>
      ${checkBtn(on, t.id, "Got it, ticked", "I understand this: tick it")}</section>`;
  });
  if (l.compare) h += `<div class="card"><h3>${esc(l.compare.title || "At a glance")}</h3>${compareTable(l)}</div>`;
  if (l.drills && l.drills.length) h += `<div class="card"><h3>Back-of-the-envelope drills</h3><p class="muted" style="margin:0 0 6px;font-size:13.5px">Estimate first, then reveal one step at a time. A drill counts once you've walked through every step.</p>${l.drills.map(d => drillHtml(d)).join("")}</div>`;
  if (l.cards && l.cards.length) h += `<div class="card"><h3>If the interviewer pushes further</h3><p class="muted" style="margin:0 0 6px;font-size:13.5px">Answer out loud for 60–90 seconds first, then reveal the answer and rate yourself honestly.</p>${l.cards.map(c => cardHtml(c)).join("")}</div>`;
  if (l.errata && l.errata.length) h += `<div class="card"><h3>Fact-check ledger for this chapter</h3><p class="muted" style="margin:0 0 6px;font-size:13.5px">${l.errata.length} place${l.errata.length > 1 ? "s" : ""} where this playbook corrects or updates the book. The main text above already uses the corrected version.</p>${l.errata.map(e => `<details class="faq"><summary>${e.title}</summary><div class="ans">${errataHtml(e)}</div></details>`).join("")}</div>`;
  if (l.remember && l.remember.length) h += `<div class="card"><h3>Key takeaways</h3><ul class="remember">${l.remember.map(r => `<li>${r}</li>`).join("")}</ul></div>`;
  if (QBY[id]) h += `<div class="card"><h3>Chapter quiz</h3><p class="muted" style="margin:0;font-size:13.5px">${S.qs} questions covering concepts, trade-offs, architecture choices, and quick estimates. Every option explains itself.</p><div class="meta"><span>Mastered ${S.mastered}/${S.qs}</span>${bar(100 * S.mastered / S.qs, S.mastered === S.qs)}<span>Best ${st.quizBest[id] != null ? st.quizBest[id] + "%" : "—"}</span></div><div class="row" style="margin-top:12px"><button type="button" class="btn primary" data-act="practice" data-ch="${id}" data-mode="all">Start the ${S.qs}-question quiz</button>${S.mastered && S.mastered < S.qs ? `<button type="button" class="btn" data-act="practice" data-ch="${id}" data-mode="weak">Only the ${S.qs - S.mastered} not mastered yet</button>` : ""}</div></div>`;
  if (l.sources && l.sources.length) h += `<div class="card"><h3>Further reading &amp; sources</h3><ul>${l.sources.map(([t, u]) => `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)}</li>`).join("")}</ul></div>`;
  h += `<div class="row">${i > 0 ? `<a class="btn" href="${hashFor({name: "lesson", id: LESSONS[i - 1].id})}">← ${esc(LESSONS[i - 1].nav || LESSONS[i - 1].title)}</a>` : ""}<span class="spacer"></span>${i < LESSONS.length - 1 ? `<a class="btn primary" href="${hashFor({name: "lesson", id: LESSONS[i + 1].id})}">${esc(LESSONS[i + 1].nav || LESSONS[i + 1].title)} →</a>` : `<a class="btn primary" href="#/mock">Take the mock test →</a>`}</div>`;
  $("#main").innerHTML = h;
  if (focusTopic) { const el = document.getElementById(focusTopic); if (el) { el.scrollIntoView(); return true; } }
  return false;
}

// ---------- practice quizzes ----------
let run = null;
function record(q, ok) { const r = st.q[q.id] || {n: 0, right: 0}; r.n++; if (ok) r.right++; r.last = ok; st.q[q.id] = r; save(); }
function startPractice(title, qs, key, back) {
  run = {title, qs: shuffle(qs), i: 0, score: 0, picked: null, key, back: back || {name: "quizhub"}, order: null};
  view = {name: "practice"}; cleanup(); renderNav(); renderPractice(); window.scrollTo(0, 0);
}
function renderPractice() {
  if (run.i >= run.qs.length) {
    const p = pct(run.score, run.qs.length);
    if (run.key && run.key !== "review" && run.full) st.quizBest[run.key] = Math.max(st.quizBest[run.key] || 0, p);
    save(); renderNav();
    $("#main").innerHTML = `<div class="card"><div class="eyebrow">${esc(run.title)}</div><h2 class="title">${run.score}/${run.qs.length} correct (${p}%)</h2><p class="summary">${p >= 80 ? "Great work. That's interview-ready on this material." : p >= 60 ? "A decent base. Re-read the topics behind the ones you missed, then run it again." : "Have another look at the chapter, then try again. The explanations on each option are the fastest way back."}</p><div class="row" style="margin-top:14px"><button type="button" class="btn primary" data-act="again">Try again</button><a class="btn" href="#/review">Review my mistakes</a><a class="btn" href="${hashFor(run.back)}">Back</a></div></div>`;
    return;
  }
  const q = run.qs[run.i], answered = run.picked !== null;
  if (!run.order) run.order = optionOrder(q);
  const l = LBY[q.ch];
  const opts = answered ? answeredOpts(q, run.order, run.picked)
    : run.order.map((oi, j) => `<button type="button" class="opt" data-act="pick" data-oi="${oi}"><b>${String.fromCharCode(65 + j)}.</b> ${q.options[oi].t}</button>`).join("");
  const ok = answered && q.options[run.picked].ok;
  const fb = answered ? `<div class="callout ${ok ? "tip" : "warn"}" role="status"><b>${ok ? "✓ Correct." : "✗ Not quite."}</b> ${ok ? "Skim the other options too: knowing why they fail is half the interview." : "The green option is the one to remember, and each option says why it does or doesn't hold."}${srcLine(q)}${!ok && q.at ? `<div style="margin-top:6px;font-size:13px"><a href="${hashFor({name: "lesson", id: q.ch, topic: q.at})}">Re-read the topic this came from →</a></div>` : ""}</div>` : "";
  $("#main").innerHTML = `<div class="row muted" style="font-size:13px;margin-bottom:8px"><span>${esc(run.title)}</span><span class="spacer"></span><span>Question ${run.i + 1} of ${run.qs.length} · ${run.score} correct</span></div>${bar(100 * run.i / run.qs.length)}<div style="height:14px"></div>
    <div class="card"><div class="eyebrow">${esc(chLabel(l))} · ${esc(l.title)} · ${esc(QTYPE[q.type] || "Concept check")}</div><h3 style="font-size:18px;margin:6px 0 10px;line-height:1.4" id="qtext" tabindex="-1">${q.q}</h3>${opts}${fb}${answered ? `<div class="row"><span class="spacer"></span><button type="button" class="btn primary" data-act="nextq" id="nq">${run.i + 1 < run.qs.length ? "Next question →" : "See results"}</button></div>` : `<p class="think" style="margin:8px 0 0">Tip: press 1–${q.options.length} to answer.</p>`}</div>`;
  if (answered) { const b = $("#nq"); if (b) b.focus(); }
}
function pickPractice(oi) {
  if (!run || run.picked !== null) return;
  const q = run.qs[run.i]; run.picked = oi; const ok = !!q.options[oi].ok; if (ok) run.score++;
  record(q, ok); renderNav(); renderPractice();
}
function renderQuizHub() {
  const T = totals();
  let rows = "", part = "";
  for (const l of LESSONS) {
    const S = chStats(l); if (!S.qs) continue;
    if (l.part !== part) { part = l.part; rows += `<div class="eyebrow" style="margin:14px 0 4px">${esc(part)}</div>`; }
    const acc = S.attempts ? Math.round(100 * S.right / S.attempts) : null;
    rows += `<div class="lessonrow">${tick(S.mastered, S.qs)}<div class="t"><a href="${hashFor({name: "quiz", id: l.id})}">${l.num ? l.num + ". " : ""}${esc(l.title)}</a><small>${S.qs} questions · best ${st.quizBest[l.id] != null ? st.quizBest[l.id] + "%" : "not taken yet"}${acc != null ? ` · lifetime accuracy ${acc}%` : ""}</small></div><div style="width:140px">${bar(100 * S.mastered / S.qs, S.mastered === S.qs, acc != null && acc < 70)}</div><button type="button" class="btn small primary" data-act="practice" data-ch="${l.id}" data-mode="all">Start</button></div>`;
  }
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Test yourself</div><h2 class="title">Chapter quizzes</h2><p class="summary">${QUIZ.length} questions across the book. After each answer you see whether you were right and why every option does or doesn't work. A question is "mastered" when your latest answer to it is correct.</p><div class="meta"><span>Mastered ${T.mastered}/${QUIZ.length}</span>${bar(100 * T.mastered / QUIZ.length, T.mastered === QUIZ.length)}</div>
    <div class="row" style="margin-top:14px"><button type="button" class="btn" data-act="practice" data-ch="*" data-mode="mix">Shuffle 15 from anywhere</button><a class="btn" href="#/review">Review my mistakes (${T.wrong.length})</a><a class="btn" href="#/mock">Timed mock test</a></div></div><div class="card">${rows}</div>`;
}
function renderQuizIntro(k) {
  const l = LBY[k], qs = QBY[k] || [], un = qs.filter(q => !(st.q[q.id] && st.q[q.id].last));
  const kinds = {}; qs.forEach(q => kinds[q.type] = (kinds[q.type] || 0) + 1);
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Test yourself · ${esc(chLabel(l))}</div><h2 class="title">Quiz: ${esc(l.title)}</h2><p class="summary">${qs.length} multiple-choice questions (${Object.entries(kinds).map(([t, n]) => `${n} ${esc((QTYPE[t] || t).toLowerCase())}`).join(", ")}). After each one you see whether you were right, and why each option holds or fails.</p>
    <div class="meta"><span>Mastered ${qs.length - un.length}/${qs.length}</span>${bar(100 * (qs.length - un.length) / Math.max(1, qs.length))}<span>Best ${st.quizBest[k] != null ? st.quizBest[k] + "%" : "—"}</span></div>
    <div class="row" style="margin-top:16px"><button type="button" class="btn primary" data-act="practice" data-ch="${k}" data-mode="all">Start all ${qs.length} questions</button>${un.length && un.length < qs.length ? `<button type="button" class="btn" data-act="practice" data-ch="${k}" data-mode="weak">Only the ${un.length} not mastered yet</button>` : ""}<a class="btn" href="${hashFor({name: "lesson", id: k})}">Re-read the chapter</a></div></div>`;
}
function renderReview() {
  const w = totals().wrong;
  if (!w.length) { $("#main").innerHTML = `<div class="card"><div class="eyebrow">Test yourself</div><h2 class="title">Review my mistakes</h2><p class="summary">Nothing to review. Your latest answer to every question you've tried was correct.</p></div>`; return; }
  const by = {}; w.forEach(q => (by[q.ch] = by[q.ch] || []).push(q));
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Test yourself</div><h2 class="title">Review my mistakes</h2><p class="summary">${w.length} question${w.length > 1 ? "s" : ""} where your latest answer was wrong.</p><div class="row" style="margin-top:12px"><button type="button" class="btn primary" data-act="practice" data-ch="*" data-mode="review">Practise these now</button></div></div>` +
    Object.keys(by).map(ch => `<div class="card"><h3><a href="${hashFor({name: "lesson", id: ch})}">${esc(chLabel(LBY[ch]))} · ${esc(LBY[ch].title)}</a></h3><ul>${by[ch].map(q => `<li>${q.q}${q.at ? ` <a class="muted" href="${hashFor({name: "lesson", id: ch, topic: q.at})}">(re-read)</a>` : ""}</li>`).join("")}</ul></div>`).join("");
}
function practiceFrom(ch, mode) {
  if (mode === "review") { const w = totals().wrong; if (w.length) { startPractice("Review my mistakes", w, "review", {name: "review"}); } return; }
  if (mode === "mix") { startPractice("Mixed practice", shuffle(QUIZ).slice(0, 15), null, {name: "quizhub"}); return; }
  const l = LBY[ch], qs = QBY[ch] || [];
  if (mode === "weak") {
    const un = qs.filter(q => !(st.q[q.id] && st.q[q.id].last));
    startPractice(`Quiz: ${l.title} (not mastered)`, un.length ? un : qs, ch, {name: "quiz", id: ch}); return;
  }
  startPractice(`Quiz: ${l.title}`, qs, ch, {name: "quiz", id: ch}); run.full = true;
}

// ---------- mock test ----------
let mock = null, timer = null;
const MOCK_N = 25, MOCK_MIN = 30;
function renderMockIntro() {
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Test yourself</div><h2 class="title">Mock test</h2><ul><li>${MOCK_N} questions drawn from every chapter (at least one each), in random order.</li><li>${MOCK_MIN}-minute timer. You don't see answers until you submit.</li><li>Results break down by chapter and explain every question. Your answers also count toward quiz mastery and your weak-area list.</li></ul><button type="button" class="btn primary" data-act="startmock">Start the mock test</button></div>`;
}
function startMock() {
  const chs = shuffle(Object.keys(QBY)); let qs = [], used = new Set();
  for (const ch of chs) { if (qs.length >= MOCK_N) break; const q = shuffle(QBY[ch])[0]; qs.push(q); used.add(q.id); }
  const rest = shuffle(QUIZ.filter(q => !used.has(q.id)));
  while (qs.length < MOCK_N && rest.length) qs.push(rest.pop());
  mock = {qs: shuffle(qs), ans: {}, i: 0, end: Date.now() + MOCK_MIN * 60 * 1000, order: {}};
  mock.qs.forEach(q => mock.order[q.id] = optionOrder(q));
  view = {name: "mockrun"}; cleanup(); renderNav();
  clearInterval(timer); timer = setInterval(() => { if (!mock) return clearInterval(timer); const left = mock.end - Date.now(); if (left <= 0) { clearInterval(timer); submitMock(); } else if ($("#tmr")) $("#tmr").textContent = fmtT(left); }, 1000);
  renderMock(); window.scrollTo(0, 0);
}
const fmtT = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function renderMock() {
  const q = mock.qs[mock.i], order = mock.order[q.id];
  const opts = order.map((oi, j) => `<button type="button" class="opt ${mock.ans[q.id] === oi ? "picked" : ""}" data-act="mpick" data-oi="${oi}" aria-pressed="${mock.ans[q.id] === oi}"><b>${String.fromCharCode(65 + j)}.</b> ${q.options[oi].t}</button>`).join("");
  const dots = mock.qs.map((x, j) => `<button type="button" data-act="mgo" data-j="${j}" class="${j === mock.i ? "cur" : mock.ans[x.id] != null ? "ans" : ""}" aria-label="Question ${j + 1}${mock.ans[x.id] != null ? ", answered" : ""}">${j + 1}</button>`).join("");
  $("#main").innerHTML = `<div class="row" style="margin-bottom:10px"><h2 class="title" style="margin:0">Mock test</h2><span class="spacer"></span><span class="pill">⏱ <span id="tmr">${fmtT(mock.end - Date.now())}</span></span><span class="muted" style="font-size:13px">${Object.keys(mock.ans).length}/${mock.qs.length} answered</span></div>
    <div class="row qnav" style="gap:6px;margin-bottom:14px">${dots}</div>
    <div class="card"><div class="eyebrow">Question ${mock.i + 1} of ${mock.qs.length}</div><h3 style="font-size:18px;margin:6px 0 10px;line-height:1.4">${q.q}</h3>${opts}
    <div class="row" style="margin-top:8px">${mock.i > 0 ? `<button type="button" class="btn" data-act="mgo" data-j="${mock.i - 1}">← Previous</button>` : ""}<span class="spacer"></span>${mock.i < mock.qs.length - 1 ? `<button type="button" class="btn primary" data-act="mgo" data-j="${mock.i + 1}">Next →</button>` : ""}<button type="button" class="btn ${mock.i === mock.qs.length - 1 ? "primary" : ""}" data-act="msubmit">Submit test</button></div></div>`;
}
function submitMock() {
  clearInterval(timer); const m = mock; mock = null;
  let score = 0; const by = {};
  for (const q of m.qs) {
    const a = m.ans[q.id], ok = a != null && !!q.options[a].ok; if (ok) score++;
    (by[q.ch] = by[q.ch] || [0, 0])[1]++; if (ok) by[q.ch][0]++;
    if (a != null) record(q, ok);
  }
  const weak = Object.entries(by).filter(([, v]) => v[0] < v[1]).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]).slice(0, 3).map(([k]) => chLabel(LBY[k]));
  st.mocks.push({at: new Date().toISOString(), score, total: m.qs.length, by, weak}); save();
  view = {name: "mockresult"}; renderNav();
  const p = pct(score, m.qs.length);
  const secs = LESSONS.filter(l => by[l.id]).map(l => { const v = by[l.id]; return `<div style="margin:8px 0"><div class="row" style="font-size:14px"><a href="${hashFor({name: "lesson", id: l.id})}">${esc(chLabel(l))} · ${esc(l.title)}</a><span class="spacer"></span><b>${v[0]}/${v[1]}</b></div>${bar(100 * v[0] / v[1], v[0] === v[1], v[0] / v[1] < 0.5)}</div>`; }).join("");
  const det = m.qs.map((q, j) => { const a = m.ans[q.id], ok = a != null && !!q.options[a].ok; return `<details class="faq"><summary><span class="res-tag ${ok ? "ok" : "bad"}">${ok ? "Correct" : "Missed"}</span> ${j + 1}. ${strip(q.q)}</summary><div class="ans content">${a == null ? `<p><i>Not answered.</i></p>` : ""}${answeredOpts(q, m.order[q.id], a == null ? -1 : a)}${srcLine(q)}</div></details>`; }).join("");
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Mock test results</div><h2 class="title">${score}/${m.qs.length} (${p}%)</h2><p class="summary">${p >= 80 ? "Strong result. You can hold your own when the interviewer starts pulling threads." : p >= 60 ? "A good base. Revisit the chapters below that are under 100%." : "Re-read your weakest chapters, then try again. The per-option explanations below tell you exactly what to fix."}</p>${secs}<div class="row" style="margin-top:14px"><button type="button" class="btn primary" data-act="startmock">New mock test</button><a class="btn" href="#/review">Review my mistakes</a></div></div><div class="card"><h3>Every question, explained</h3>${det}</div>`;
  window.scrollTo(0, 0);
}

// ---------- cards, drills, errata, what-if, glossary, search ----------
let cardFilter = {q: "", state: "all"};
function renderCards(ch) {
  const f = cardFilter.q.toLowerCase();
  const items = ALLCARDS.filter(c => (!ch || c.ch === ch) && (!f || strip(c.q + " " + c.a).toLowerCase().includes(f)) &&
    (cardFilter.state === "all" || (cardFilter.state === "new" ? !st.cards[c.id] : st.cards[c.id] === cardFilter.state)));
  const T = totals();
  const chips = [`<a class="chip" href="#/cards" aria-pressed="${!ch}">All chapters</a>`].concat(LESSONS.filter(l => (l.cards || []).length).map(l => `<a class="chip" href="#/cards/${l.id}" aria-pressed="${ch === l.id}">${esc(chLabel(l))}</a>`)).join("");
  const states = [["all", "All"], ["new", "Not rated"], ["shaky", "Shaky"], ["got", "Nailed"]].map(([v, t]) => `<button type="button" class="chip" data-act="cardstate" data-v="${v}" aria-pressed="${cardFilter.state === v}">${t}</button>`).join("");
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Mock interview</div><h2 class="title">Interviewer follow-up cards</h2><p class="summary">The questions a good interviewer asks once your whiteboard looks finished. Answer each one out loud, then flip it and compare against a Staff-level answer.</p><div class="meta"><span>${T.got}/${ALLCARDS.length} nailed · ${T.shaky} shaky</span>${bar(100 * T.got / Math.max(1, ALLCARDS.length), T.got === ALLCARDS.length)}</div>
    <input class="search" id="cs" type="search" placeholder="Search questions and answers…" aria-label="Search cards" value="${esc(cardFilter.q)}" style="margin-top:14px"><div class="chips">${chips}</div><div class="chips">${states}</div></div>
    <div id="cardlist">${items.map(c => cardHtml(c, true)).join("") || `<p class="muted">No cards match.</p>`}</div>`;
  const cs = $("#cs"); cs.oninput = () => { cardFilter.q = cs.value; const pos = cs.selectionStart; renderCards(ch); const n = $("#cs"); n.focus(); n.setSelectionRange(pos, pos); };
}
function renderDrills() {
  const T = totals();
  let h = `<div class="card"><div class="eyebrow">Estimation gym</div><h2 class="title">Back-of-the-envelope drills</h2><p class="summary">Every estimation drill in the playbook, in one place. The skill is the process: state assumptions, round hard, carry units, sanity-check the answer.</p><div class="meta"><span>${T.drills}/${ALLDRILLS.length} walked through</span>${bar(100 * T.drills / Math.max(1, ALLDRILLS.length), T.drills === ALLDRILLS.length)}</div></div>`;
  for (const l of LESSONS) if ((l.drills || []).length) h += `<div class="card"><h3><a href="${hashFor({name: "lesson", id: l.id})}">${esc(chLabel(l))} · ${esc(l.title)}</a></h3>${l.drills.map(d => drillHtml(d)).join("")}</div>`;
  $("#main").innerHTML = h;
}
function renderErrata() {
  let h = `<div class="card"><div class="eyebrow">Reference</div><h2 class="title">Errata ledger</h2><p class="summary">${ALLERRATA.length} places where the book is wrong, outdated or oversimplified, and what this playbook teaches instead. Each note was checked against a primary source (RFCs, vendor docs, the original papers). The chapter text already uses the corrected version; this page is the audit trail.</p></div>`;
  for (const l of LESSONS) if ((l.errata || []).length) h += `<div class="card"><h3><a href="${hashFor({name: "lesson", id: l.id})}">${esc(chLabel(l))} · ${esc(l.title)}</a> <span class="muted" style="font-weight:400;font-size:13px">${l.errata.length} note${l.errata.length > 1 ? "s" : ""}</span></h3>${l.errata.map(e => errataHtml(Object.assign({ch: l.id}, e))).join("")}</div>`;
  $("#main").innerHTML = h;
}
function renderWhatIf() {
  let h = `<div class="card"><div class="eyebrow">Reference</div><h2 class="title">Roads not taken</h2><p class="summary">In almost every chapter the interviewer narrows the problem to one path. These are the forks: what the design looks like if the answer had gone the other way, and when you'd pick that road in real life.</p></div>`;
  for (const l of LESSONS) {
    const ws = l.whatifs || []; if (!ws.length) continue;
    h += `<div class="card"><h3><a href="${hashFor({name: "lesson", id: l.id, topic: ws[0].topic})}">${esc(chLabel(l))} · ${esc(l.title)}</a></h3><ul>${ws.map(w => `<li><a href="${hashFor({name: "lesson", id: l.id, topic: w.topic})}">${esc(w.title)}</a>${w.taken ? ` <span class="muted">— book chose: ${esc(w.taken)}</span>` : ""}</li>`).join("")}</ul></div>`;
  }
  $("#main").innerHTML = h;
}
function renderCheats() {
  let h = `<div class="card"><div class="eyebrow">Reference</div><h2 class="title">Cheat sheet</h2><p class="summary">Every chapter's “Remember” list and comparison table on one page. Read it the night before. If a line doesn't ring a bell, follow the link back to the chapter.</p></div>`;
  for (const l of LESSONS) {
    if (!(l.remember || []).length && !l.compare) continue;
    h += `<div class="card"><h3><a href="${hashFor({name: "lesson", id: l.id})}">${esc(chLabel(l))} · ${esc(l.title)}</a></h3>${(l.remember || []).length ? `<ul class="remember">${l.remember.map(r => `<li>${r}</li>`).join("")}</ul>` : ""}${l.compare ? `<details class="faq"><summary>${esc(l.compare.title || "At a glance")}</summary><div class="ans">${compareTable(l)}</div></details>` : ""}</div>`;
  }
  $("#main").innerHTML = h;
}
function renderGlossary(filter) {
  filter = filter || "";
  const f = filter.toLowerCase();
  const rows = GLOSSARY.filter(([t, d]) => !f || (t + " " + strip(d)).toLowerCase().includes(f)).sort((a, b) => a[0].localeCompare(b[0]));
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Reference</div><h2 class="title">Glossary</h2><p class="summary">Plain-English meanings of the terms used in this playbook (${GLOSSARY.length} entries).</p><input class="search" id="gs" type="search" placeholder="Search terms…" aria-label="Search glossary" value="${esc(filter)}" style="margin-top:14px"></div>
    <div class="card"><div class="tw" tabindex="0" role="region" aria-label="Glossary"><table><tbody>${rows.map(([t, d, ch]) => `<tr><th scope="row" style="width:26%">${esc(t)}</th><td>${d}${ch && LBY[ch] ? ` <a class="muted" style="font-size:12px;white-space:nowrap" href="${hashFor({name: "lesson", id: ch})}">${esc(chLabel(LBY[ch]))}</a>` : ""}</td></tr>`).join("") || `<tr><td class="muted">No terms match.</td></tr>`}</tbody></table></div></div>`;
  const gs = $("#gs"); gs.oninput = () => { const v = gs.value, pos = gs.selectionStart; renderGlossary(v); const n = $("#gs"); n.focus(); n.setSelectionRange(pos, pos); };
}
let SEARCH_IDX = null;
function searchIndex() {
  if (SEARCH_IDX) return SEARCH_IDX;
  const idx = [];
  for (const l of LESSONS) {
    for (const t of l.topics) idx.push({kind: "Topic", ch: l.id, title: strip(t.title), text: strip(t.html), v: {name: "lesson", id: l.id, topic: t.id}});
    for (const c of l.cards || []) idx.push({kind: "Follow-up card", ch: l.id, title: strip(c.q), text: strip(c.a), v: {name: "cards", id: l.id}});
    for (const e of l.errata || []) idx.push({kind: "Errata", ch: l.id, title: strip(e.title), text: strip(e.book + " " + e.truth), v: {name: "errata"}});
    for (const d of l.drills || []) idx.push({kind: "Drill", ch: l.id, title: strip(d.title), text: strip(d.prompt), v: {name: "drills"}});
  }
  for (const [t, d, ch] of GLOSSARY) idx.push({kind: "Glossary", ch, title: t, text: strip(d), v: {name: "glossary"}});
  idx.forEach(x => { x.lt = x.title.toLowerCase(); x.lx = x.text.toLowerCase(); });
  return (SEARCH_IDX = idx);
}
function searchResults(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length || terms.join("").length < 2) return [];
  const out = [];
  for (const x of searchIndex()) {
    let score = 0, ok = true, at = -1;
    for (const t of terms) {
      const a = x.lt.indexOf(t), b = x.lx.indexOf(t);
      if (a < 0 && b < 0) { ok = false; break; }
      if (a >= 0) score += 5; if (b >= 0) { score += 1; if (at < 0) at = b; }
    }
    if (!ok) continue;
    if (x.kind === "Topic") score += 2;
    const s = Math.max(0, at - 70), snip = (s > 0 ? "…" : "") + x.text.slice(s, s + 190) + (x.text.length > s + 190 ? "…" : "");
    out.push({x, score, snip});
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 60);
}
function renderSearch(q) {
  q = q || "";
  const res = searchResults(q);
  const hi = (s) => { let h = esc(s); q.split(/\s+/).filter(t => t.length > 1).forEach(t => { h = h.replace(new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig"), "<mark>$1</mark>"); }); return h; };
  $("#main").innerHTML = `<div class="card"><div class="eyebrow">Reference</div><h2 class="title">Search everything</h2><p class="summary">Searches every topic, follow-up card, drill, errata note and glossary entry.</p><input class="search" id="ss" type="search" placeholder="e.g. sliding window, quorum, fanout, 301…" aria-label="Search the playbook" value="${esc(q)}" style="margin-top:14px"></div>
    <div class="card" id="sres">${q.trim().length < 2 ? `<p class="muted" style="margin:0">Type at least two characters.</p>` : res.length ? res.map(r => `<div class="lessonrow"><div class="t"><a href="${hashFor(r.x.v)}">${hi(r.x.title)}</a><small>${esc(r.x.kind)}${r.x.ch && LBY[r.x.ch] ? " · " + esc(chLabel(LBY[r.x.ch])) + " · " + esc(LBY[r.x.ch].title) : ""}</small><small>${hi(r.snip)}</small></div></div>`).join("") : `<p class="muted" style="margin:0">No matches.</p>`}</div>`;
  const ss = $("#ss"); let tm = null;
  ss.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { const v = ss.value, pos = ss.selectionStart; history.replaceState(null, "", hashFor({name: "search", q: v})); view = {name: "search", q: v}; renderSearch(v); const n = $("#ss"); n.focus(); n.setSelectionRange(pos, pos); }, 140); };
}

// ---------- in-place updates ----------
function refreshLessonHead() {
  if (view.name !== "lesson") return;
  const l = LBY[view.id], m = $("#lmeta"); if (m) m.innerHTML = lessonHeadMeta(l);
  $$(".toc a").forEach(a => a.classList.toggle("done", !!st.topics[a.dataset.id]));
}
function revealDrill(box, all) {
  const steps = $$(".dstep", box), id = box.dataset.drill;
  let hidden = steps.filter(s => s.hidden);
  if (all) hidden.forEach(s => s.hidden = false); else if (hidden.length) hidden[0].hidden = false;
  hidden = steps.filter(s => s.hidden);
  const btn = $('[data-act="reveal"]', box);
  if (!hidden.length) {
    if (btn) { btn.textContent = "Hide steps"; btn.dataset.act = "hidesteps"; btn.classList.remove("primary"); }
    if (!st.drills[id]) { st.drills[id] = new Date().toISOString(); save(); box.classList.add("done"); renderNav(); }
  } else if (btn) {
    const nextIdx = steps.length - hidden.length + 1;
    btn.textContent = hidden.length === 1 ? "Reveal the answer" : `Reveal step ${nextIdx}`;
  }
}

// ---------- event delegation ----------
const ACT = {
  theme(b) { themeSet(b.dataset.v); renderNav(); },
  menu() { document.body.classList.contains("navopen") ? closeNav() : openNav(); },
  closenav() { closeNav(); },
  skip(b, e) { e.preventDefault(); const m = $("#main"); m.focus(); m.scrollIntoView(); },
  tick(b) {
    const id = b.dataset.id; if (st.topics[id]) delete st.topics[id]; else st.topics[id] = new Date().toISOString(); save();
    const on = !!st.topics[id], card = b.closest(".topic");
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); $(".box", b).textContent = on ? "✓" : ""; $(".lbl", b).textContent = on ? "Got it, ticked" : "I understand this: tick it";
    if (card) { card.classList.toggle("done", on); const l = LBY[view.id]; const j = l.topics.findIndex(t => t.id === id); $(".num", card).textContent = on ? "✓" : j + 1; }
    renderNav(); refreshLessonHead();
  },
  jump(b, e) { e.preventDefault(); const el = document.getElementById(b.dataset.id); if (el) { el.scrollIntoView({behavior: "smooth", block: "start"}); history.replaceState(null, "", b.getAttribute("href")); const hd = $("h3", el); if (hd) { hd.tabIndex = -1; hd.focus({preventScroll: true}); } } },
  rate(b) {
    const id = b.dataset.id, v = b.dataset.v, box = b.closest(".mockcard");
    if (st.cards[id] === v) delete st.cards[id]; else st.cards[id] = v; save();
    const s = st.cards[id] || ""; box.classList.remove("got", "shaky"); if (s) box.classList.add(s);
    $$('[data-act="rate"]', box).forEach(x => x.setAttribute("aria-pressed", x.dataset.v === s));
    renderNav();
  },
  reveal(b) { revealDrill(b.closest(".drill"), false); },
  revealall(b) { revealDrill(b.closest(".drill"), true); },
  hidesteps(b) { const box = b.closest(".drill"); $$(".dstep", box).forEach(s => s.hidden = true); b.textContent = "Reveal step 1"; b.dataset.act = "reveal"; b.classList.add("primary"); },
  qpick(b) {
    const box = b.closest(".qcheck"), q = QID[box.dataset.q], oi = +b.dataset.oi, ok = !!q.options[oi].ok;
    const order = $$(".opt", box).map(x => +x.dataset.oi);
    record(q, ok);
    box.innerHTML = `<div class="qh">Quick check · ${ok ? "✓ correct" : "✗ not quite"}</div><div class="qq">${q.q}</div>${answeredOpts(q, order, oi)}${srcLine(q)}<div class="row" style="margin-top:6px"><button type="button" class="btn small" data-act="qretry">Try again</button></div>`;
    renderNav();
  },
  qretry(b) { const box = b.closest(".qcheck"), q = QID[box.dataset.q]; const tmp = document.createElement("div"); tmp.innerHTML = qcheckHtml(q); box.replaceWith(tmp.firstElementChild); },
  practice(b) { practiceFrom(b.dataset.ch, b.dataset.mode); },
  pick(b) { pickPractice(+b.dataset.oi); },
  nextq() { run.i++; run.picked = null; run.order = null; renderPractice(); window.scrollTo(0, 0); const t = $("#qtext"); if (t) t.focus({preventScroll: true}); },
  again() { const r = run; startPractice(r.title, r.qs, r.key, r.back); run.full = r.full; },
  startmock() { startMock(); },
  mpick(b) { const q = mock.qs[mock.i]; mock.ans[q.id] = +b.dataset.oi; renderMock(); },
  mgo(b) { mock.i = +b.dataset.j; renderMock(); },
  msubmit() { const un = mock.qs.length - Object.keys(mock.ans).length; if (!un || confirm(`${un} question(s) unanswered. Submit anyway?`)) submitMock(); },
  cardstate(b) { cardFilter.state = b.dataset.v; renderCards(view.id); },
  export() { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], {type: "application/json"})); a.download = "sdi_playbook_progress.json"; document.body.appendChild(a); a.click(); a.remove(); },
  import() { $("#impf").click(); },
  reset() { if (confirm("Reset all progress (ticks, quiz history, card ratings)?")) { st = blank(); save(); render(); } },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b && ACT[b.dataset.act]) { ACT[b.dataset.act](b, e); return; }
  const fig = e.target.closest("figure.fig.zoomable .figscroll");
  if (fig) { openDiagramModal(fig.closest("figure.fig")); return; }
  if (document.body.classList.contains("navopen") && (e.target.closest("#nav a") || !e.target.closest("#nav"))) closeNav(true);
});
function openDiagramModal(fig) {
  const svg = fig && fig.querySelector("svg.dg");
  if (!svg) return;
  let dlg = $("#dgModal");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "dgModal";
    dlg.className = "dg-modal";
    dlg.innerHTML = `<div class="dg-mhead"><span id="dgMcap"></span><span class="spacer"></span><button type="button" class="btn small" id="dgMclose">Close (Esc)</button></div><div class="dg-mbody" id="dgMbody"></div>`;
    document.body.appendChild(dlg);
    dlg.querySelector("#dgMclose").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });
  }
  const cap = fig.querySelector("figcaption");
  dlg.querySelector("#dgMcap").textContent = cap ? cap.textContent : "Diagram";
  const body = dlg.querySelector("#dgMbody");
  body.innerHTML = "";
  body.appendChild(svg.cloneNode(true));
  if (typeof dlg.showModal === "function") dlg.showModal();
}
function markZoomable() {
  $$("#main figure.fig").forEach(f => { if (f.querySelector("svg.dg")) f.classList.add("zoomable"); });
}
document.addEventListener("change", (e) => {
  if (e.target.id === "impf") { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { st = Object.assign(blank(), JSON.parse(t)); save(); render(); } catch (err) { alert("That isn't a valid progress file."); } }); }
});
document.addEventListener("keydown", (e) => {
  if (view.name !== "practice" || !run || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (run.picked === null && run.i < run.qs.length) {
    const k = /^[1-9]$/.test(e.key) ? +e.key - 1 : /^[a-fA-F]$/.test(e.key) ? e.key.toLowerCase().charCodeAt(0) - 97 : -1;
    if (k >= 0 && run.order && k < run.order.length) { e.preventDefault(); pickPractice(run.order[k]); }
  }
});

// ---------- render ----------
function render() {
  cleanup();
  if (view.name !== "mockrun" && mock) { clearInterval(timer); mock = null; }
  if (view.name !== "practice") run = null;
  renderNav();
  let scrolled = false;
  switch (view.name) {
    case "lesson": scrolled = renderLesson(view.id, view.topic); break;
    case "quizhub": renderQuizHub(); break;
    case "quiz": renderQuizIntro(view.id); break;
    case "review": renderReview(); break;
    case "mock": renderMockIntro(); break;
    case "cards": renderCards(view.id); break;
    case "drills": renderDrills(); break;
    case "errata": renderErrata(); break;
    case "whatif": renderWhatIf(); break;
    case "glossary": renderGlossary(""); break;
    case "cheats": renderCheats(); break;
    case "search": renderSearch(view.q); break;
    default: view = {name: "home"}; renderHome();
  }
  if (window.SDI_WIDGETS) window.SDI_WIDGETS.hydrate($("#main"), onCleanup);
  markZoomable();
  if (!scrolled) window.scrollTo(0, 0);
  const l = view.name === "lesson" ? LBY[view.id] : null;
  document.title = (l ? (l.num ? `Ch ${l.num}: ` : "") + l.title + " · " : "") + "System Design Interview playbook";
}
// keep widgets alive after partial re-renders of #main
const _mo = new MutationObserver(() => { if (window.SDI_WIDGETS) window.SDI_WIDGETS.hydrate($("#main"), onCleanup); });
window.SDI_APP = {go, render, state: () => st, LESSONS, QUIZ, startPractice, practiceFrom, startMock, submitMock, pickPractice, get run() { return run; }, get mock() { return mock; }, ACT};
view = parseHash();
syncDrawerRole();
render();
_mo.observe($("#main"), {childList: true});
})();
