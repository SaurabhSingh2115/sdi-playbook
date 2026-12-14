/* System Design Interview playbook — interactive widgets.
   window.SDI_WIDGETS.hydrate(root, onCleanup) upgrades .calc[data-calc] and .widget[data-widget] placeholders.
   No eval / new Function anywhere: calculator formulas go through the small parser below. */
(function () {
"use strict";
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const $ = (s, r) => r.querySelector(s);
const $$ = (s, r) => Array.from(r.querySelectorAll(s));
let uid = 0;

// ---------- number formatting ----------
const nf = (x, d) => x.toLocaleString("en-US", {maximumFractionDigits: d == null ? 2 : d});
function sig(x, n) {
  if (!isFinite(x)) return "—";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1000) return nf(Math.round(x), 0);
  return nf(x, Math.min(8, Math.max(0, (n || 3) - 1 - Math.floor(Math.log10(a)))));
}
function si(x) {
  if (!isFinite(x)) return "—";
  const a = Math.abs(x), U = [[1e18, "quintillion"], [1e15, "quadrillion"], [1e12, "trillion"], [1e9, "billion"], [1e6, "million"]];
  for (const [v, nm] of U) if (a >= v) return sig(x / v, 3) + " " + nm;
  return sig(x, 3);
}
function bytes(x) {
  if (!isFinite(x)) return "—";
  const U = ["bytes", "KB", "MB", "GB", "TB", "PB", "EB", "ZB"]; let i = 0, a = Math.abs(x);
  while (a >= 1000 && i < U.length - 1) { a /= 1000; i++; }
  return sig(Math.sign(x) * a, 3) + " " + U[i];
}
function dur(s) {
  if (!isFinite(s)) return "—";
  const a = Math.abs(s);
  if (a < 1e-6) return sig(s * 1e9, 3) + " ns";
  if (a < 1e-3) return sig(s * 1e6, 3) + " µs";
  if (a < 1) return sig(s * 1e3, 3) + " ms";
  if (a < 120) return sig(s, 3) + " s";
  if (a < 7200) return sig(s / 60, 3) + " min";
  if (a < 172800) return sig(s / 3600, 3) + " hours";
  if (a < 86400 * 730) return sig(s / 86400, 3) + " days";
  return sig(s / (86400 * 365), 3) + " years";
}
const usd = (x) => !isFinite(x) ? "—" : "$" + (Math.abs(x) >= 100 ? nf(Math.round(x), 0) : nf(x, 2));
const FMT = {int: (x) => isFinite(x) ? nf(Math.round(x), 0) : "—", num: (x) => sig(x, 4), si, bytes, pct: (x) => sig(x, 4) + "%", dur, usd};
function parseNum(s) {
  s = String(s).trim().replace(/[,_\s]/g, "");
  const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(k|m|b|t|%)?$/i.exec(s);
  if (!m) return NaN;
  const mult = {k: 1e3, m: 1e6, b: 1e9, t: 1e12, "%": 1}[(m[2] || "").toLowerCase()] || 1;
  return parseFloat(m[1]) * mult;
}
const fmtIn = (v) => Math.abs(v) >= 1e15 ? String(v) : v.toLocaleString("en-US", {maximumFractionDigits: 8});

// ---------- tiny expression compiler: numbers, names, + - * / % ^, comparisons, f(a, b) ----------
const FN = {min: Math.min, max: Math.max, ceil: Math.ceil, floor: Math.floor, round: (x) => Math.floor(x + 0.5), log2: Math.log2, log10: Math.log10,
  ln: Math.log, sqrt: Math.sqrt, pow: Math.pow, abs: Math.abs, pick: (c, a, b) => (c ? a : b)};
const BP = {"<": 1, ">": 1, "<=": 1, ">=": 1, "==": 1, "!=": 1, "+": 2, "-": 2, "*": 3, "/": 3, "%": 3, "^": 5};
const BIN = {"+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b, "^": (a, b) => Math.pow(a, b),
  "<": (a, b) => +(a < b), ">": (a, b) => +(a > b), "<=": (a, b) => +(a <= b), ">=": (a, b) => +(a >= b), "==": (a, b) => +(a === b), "!=": (a, b) => +(a !== b)};
function compile(src) {
  const toks = [], re = /\s*(?:(\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_]\w*)|(<=|>=|==|!=|\*\*|[-+*\/%^(),<>]))/y;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos; const m = re.exec(src);
    if (!m) { if (/^\s*$/.test(src.slice(pos))) break; throw new Error("Unexpected '" + src.slice(pos, pos + 10) + "'"); }
    pos = re.lastIndex;
    toks.push(m[1] != null ? {t: "n", v: parseFloat(m[1].replace(/_/g, ""))} : m[2] != null ? {t: "id", v: m[2]} : {t: "op", v: m[3] === "**" ? "^" : m[3]});
  }
  let i = 0;
  const isOp = (v) => i < toks.length && toks[i].t === "op" && toks[i].v === v;
  const expect = (v) => { if (!isOp(v)) throw new Error("Expected '" + v + "'"); i++; };
  function prefix() {
    const t = toks[i++]; if (!t) throw new Error("Formula ends too early");
    if (t.t === "n") return () => t.v;
    if (t.t === "id") {
      if (isOp("(")) {
        i++; const args = [];
        if (!isOp(")")) for (;;) { args.push(expr(0)); if (isOp(",")) { i++; continue; } break; }
        expect(")");
        const f = FN[t.v]; if (!f) throw new Error("Unknown function " + t.v);
        return (env) => f.apply(null, args.map(a => a(env)));
      }
      return (env) => { if (!(t.v in env)) throw new Error("Unknown name " + t.v); return env[t.v]; };
    }
    if (t.v === "(") { const e = expr(0); expect(")"); return e; }
    if (t.v === "-") { const e = expr(4); return (env) => -e(env); }
    if (t.v === "+") return expr(4);
    throw new Error("Unexpected '" + t.v + "'");
  }
  function expr(minbp) {
    let left = prefix();
    for (;;) {
      const t = toks[i]; if (!t || t.t !== "op" || !(t.v in BP) || BP[t.v] < minbp) break;
      i++; const right = expr(t.v === "^" ? BP[t.v] : BP[t.v] + 1), l = left, f = BIN[t.v];
      left = (env) => f(l(env), right(env));
    }
    return left;
  }
  const out = expr(0);
  if (i < toks.length) throw new Error("Unexpected '" + toks[i].v + "'");
  return out;
}

// ---------- generic calculator ----------
function mountCalc(box) {
  let cfg;
  try { cfg = JSON.parse(box.dataset.calc); } catch (e) { box.classList.add("calc-error"); box.innerHTML = `<div class="cnote">Calculator config error: ${esc(e.message)}</div>`; return; }
  const id = "calc" + (++uid);
  const outs = cfg.outputs.map(o => { try { return Object.assign({}, o, {fn: compile(String(o.expr))}); } catch (e) { box.classList.add("calc-error"); return Object.assign({}, o, {err: e.message}); } });
  box.innerHTML = `<div class="ch"><span aria-hidden="true">🧮</span><span>${esc(box.dataset.title || "Calculator")}</span><span class="spacer"></span><button type="button" class="btn small" data-reset>Reset</button></div>
    <div class="cgrid"><div class="cin">${cfg.inputs.map((inp, k) => `<label for="${id}-${k}"><span>${inp.label}${inp.unit || inp.hint ? `<small>${[inp.unit, inp.hint].filter(Boolean).join(" · ")}</small>` : ""}</span><input id="${id}-${k}" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-id="${esc(inp.id)}" value="${esc(fmtIn(inp.value))}"></label>`).join("")}
    <p class="think" style="margin:8px 0 0">Change any number. Shortcuts like <code>150M</code>, <code>2k</code> or <code>1e9</code> work.</p></div>
    <div class="cout" role="status"></div></div>${cfg.note ? `<div class="cnote">${cfg.note}</div>` : ""}`;
  const cout = $(".cout", box);
  function recompute() {
    const env = {}; let bad = false;
    $$("input[data-id]", box).forEach(inp => { const v = parseNum(inp.value); inp.setAttribute("aria-invalid", isNaN(v) ? "true" : "false"); inp.style.borderColor = isNaN(v) ? "var(--bad)" : ""; if (isNaN(v)) bad = true; env[inp.dataset.id] = v; });
    cout.innerHTML = outs.map(o => {
      let txt = "—";
      if (o.err) txt = "formula error";
      else if (!bad) {
        try { const v = o.fn(env); if (o.id) env[o.id] = v; txt = (FMT[o.fmt || "num"] || FMT.num)(v) + (o.unit ? " " + o.unit : ""); }
        catch (e) { txt = "formula error"; box.classList.add("calc-error"); }
      }
      return `<div class="orow"><span>${o.label}${o.show ? `<small>${o.show}</small>` : ""}</span><b>${esc(txt)}</b></div>`;
    }).join("");
  }
  box.addEventListener("input", recompute);
  $("[data-reset]", box).addEventListener("click", () => { $$("input[data-id]", box).forEach((inp, k) => { inp.value = fmtIn(cfg.inputs[k].value); }); recompute(); });
  recompute();
}

// ---------- shared bits ----------
function h32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
const frame = (box, title, body) => { box.innerHTML = `<div class="wh2">${title}</div><div class="wbody">${body}</div>`; };
const clampInt = (v, lo, hi, dflt) => { v = parseInt(v, 10); return isNaN(v) ? dflt : Math.max(lo, Math.min(hi, v)); };
function logLine(box, html, cls) {
  const log = $(".wlog", box), d = document.createElement("div"); d.className = cls || ""; d.innerHTML = html; log.prepend(d);
  while (log.children.length > 40) log.lastChild.remove();
}
const W = {};

// ---------- token bucket / leaky bucket ----------
function bucketWidget(leaky) {
  return (box, onCleanup) => {
    const s = {cap: 4, rate: 1, level: leaky ? 0 : 4, ok: 0, drop: 0, acc: 0};
    frame(box, leaky ? "🚰 Try it: leaky bucket (a queue drained at a fixed rate)" : "🪙 Try it: token bucket",
      `<div class="wctl"><label>${leaky ? "Queue size" : "Bucket size"} <input type="number" min="1" max="12" value="4" data-k="cap"></label>
       <label>${leaky ? "Outflow (requests/sec)" : "Refill (tokens/sec)"} <input type="number" min="0" max="10" step="0.5" value="1" data-k="rate"></label>
       <button type="button" class="btn small primary" data-send="1">Send 1 request</button><button type="button" class="btn small" data-send="5">Burst of 5</button></div>
       <div class="tokrow" aria-hidden="true"></div><div class="wout" role="status"></div><div class="wlog" aria-label="Request log" tabindex="0"></div>`);
    const row = $(".tokrow", box), out = $(".wout", box);
    function draw() {
      const n = Math.floor(s.level + 1e-9);
      row.innerHTML = Array.from({length: s.cap}, (_, i) => `<span class="tok ${i < n ? "" : "empty"}"></span>`).join("") +
        `<span class="muted" style="font-size:12.5px;margin-left:6px">${leaky ? `${n} of ${s.cap} queue slots used` : `${n} of ${s.cap} tokens`}</span>`;
      out.innerHTML = `<b>${s.ok}</b> ${leaky ? "accepted into the queue" : "allowed"} · <b>${s.drop}</b> rejected with 429` +
        (leaky ? ". The outflow never bursts: downstream sees a steady drip." : ". A full bucket lets a burst through; an empty one makes callers wait for the refill.");
    }
    function send(k) {
      for (let i = 0; i < k; i++) {
        if (leaky) {
          if (Math.floor(s.level + 1e-9) < s.cap) { s.level += 1; s.ok++; logLine(box, `✓ queued (position ${Math.floor(s.level)} of ${s.cap})`, "ok"); }
          else { s.drop++; logLine(box, "✗ dropped: queue is full → 429", "bad"); }
        } else if (s.level >= 1) { s.level -= 1; s.ok++; logLine(box, `✓ allowed (took 1 token, ${Math.floor(s.level + 1e-9)} left)`, "ok"); }
        else { s.drop++; logLine(box, "✗ no token available → 429 Too Many Requests", "bad"); }
      }
      draw();
    }
    box.addEventListener("click", (e) => { const b = e.target.closest("[data-send]"); if (b) send(+b.dataset.send); });
    box.addEventListener("input", (e) => {
      const k = e.target.dataset.k; if (!k) return;
      if (k === "cap") { s.cap = clampInt(e.target.value, 1, 12, 4); s.level = Math.min(s.level, s.cap); }
      else { const r = parseFloat(e.target.value); s.rate = isNaN(r) ? 0 : Math.max(0, Math.min(10, r)); }
      draw();
    });
    const t = setInterval(() => {
      const before = Math.floor(s.level + 1e-9);
      if (leaky) {
        if (s.level > 0) { s.acc += s.rate * 0.25; while (s.acc >= 1 && s.level >= 1) { s.acc -= 1; s.level -= 1; logLine(box, "→ one request leaves the queue and is processed"); } } else s.acc = 0;
      } else s.level = Math.min(s.cap, s.level + s.rate * 0.25);
      if (Math.floor(s.level + 1e-9) !== before) draw();
    }, 250);
    onCleanup(() => clearInterval(t));
    draw();
  };
}
W["token-bucket"] = bucketWidget(false);
W["leaky-bucket"] = bucketWidget(true);

// ---------- sliding window counter ----------
W["window-counter"] = (box) => {
  frame(box, "🪟 Try it: sliding window counter vs fixed window",
    `<div class="wctl"><label>Limit per minute <input type="number" min="1" max="1000" value="7" data-k="limit"></label>
     <label>Requests last minute <input type="number" min="0" max="1000" value="5" data-k="prev"></label>
     <label>Requests so far this minute <input type="number" min="0" max="1000" value="3" data-k="cur"></label></div>
     <div class="wctl"><label style="flex:1;min-width:240px">How far into the current minute <input type="range" min="0" max="100" value="30" data-k="pos" style="flex:1"> <b data-pos style="min-width:38px">30%</b></label></div>
     <div class="barsm"><span>Last minute</span><div class="bar"><div data-b="prev"></div></div><span data-t="prev"></span></div>
     <div class="barsm"><span>This minute</span><div class="bar ok"><div data-b="cur"></div></div><span data-t="cur"></span></div>
     <div class="wout" role="status" style="margin-top:10px"></div>`);
  const get = (k) => $(`[data-k="${k}"]`, box);
  function draw() {
    const limit = clampInt(get("limit").value, 1, 1000, 7), prev = clampInt(get("prev").value, 0, 1000, 0), cur = clampInt(get("cur").value, 0, 1000, 0), pos = clampInt(get("pos").value, 0, 100, 0);
    const w = (100 - pos) / 100, est = cur + prev * w, m = Math.max(limit, prev, cur, 1);
    $("[data-pos]", box).textContent = pos + "%";
    $('[data-b="prev"]', box).style.width = 100 * prev / m + "%"; $('[data-b="cur"]', box).style.width = 100 * cur / m + "%";
    $('[data-t="prev"]', box).textContent = prev; $('[data-t="cur"]', box).textContent = cur;
    const allow = Math.floor(est) < limit, fixed = cur < limit, out = $(".wout", box);
    out.className = "wout " + (allow ? "ok" : "bad");
    out.innerHTML = `<div><b>Sliding window counter:</b> ${cur} + ${prev} × ${Math.round(w * 100)}% = <b>${sig(est, 4)}</b> requests in the rolling minute${est % 1 ? ` (round down to ${Math.floor(est)})` : ""}. Limit is ${limit}, so the next request is <b>${allow ? "allowed ✓" : "rejected ✗ (429)"}</b>.</div>
      <div style="margin-top:6px"><b>Fixed window</b> only looks at this minute: ${cur} of ${limit} used → <b>${fixed ? "allowed" : "rejected"}</b>${fixed !== allow ? ". The two algorithms disagree here; this is the boundary burst the fixed window can't see" : ""}.</div>
      <div class="muted" style="margin-top:6px;font-size:12.5px">The estimate assumes last minute's ${prev} requests were spread evenly. The true rolling count is somewhere between ${cur} and ${cur + prev}; only a sliding window <i>log</i> knows exactly.</div>`;
  }
  box.addEventListener("input", draw); draw();
};

// ---------- consistent hashing ring ----------
const KEYH = Array.from({length: 10000}, (_, i) => h32("key-" + i));
function ringPoints(n, v) { const p = []; for (let i = 0; i < n; i++) for (let j = 0; j < v; j++) p.push([h32("server-" + i + "#vnode-" + j), i]); p.sort((a, b) => a[0] - b[0]); return p; }
function ringLookup(p, h) { let lo = 0, hi = p.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (p[mid][0] < h) lo = mid + 1; else hi = mid; } return p[lo === p.length ? 0 : lo][1]; }
W["hash-ring"] = (box) => {
  const s = {n: 4, v: 1, msg: ""};
  frame(box, "🎡 Try it: consistent hashing with 10,000 keys",
    `<div class="wctl"><label>Virtual nodes per server <select data-k="v" class="sel" style="width:auto;padding:5px 8px">${[1, 3, 10, 50, 100, 200].map(x => `<option>${x}</option>`).join("")}</select></label>
     <button type="button" class="btn small primary" data-add="1">+ Add a server</button><button type="button" class="btn small" data-add="-1">− Remove a server</button></div>
     <div data-bars></div><div class="wout" role="status" style="margin-top:10px"></div>`);
  const assign = (n, v) => { const p = ringPoints(n, v); return KEYH.map(h => ringLookup(p, h)); };
  function draw() {
    const a = assign(s.n, s.v), cnt = new Array(s.n).fill(0); a.forEach(x => cnt[x]++);
    const mean = KEYH.length / s.n, sd = Math.sqrt(cnt.reduce((t, c) => t + (c - mean) * (c - mean), 0) / s.n), mx = Math.max.apply(null, cnt);
    $("[data-bars]", box).innerHTML = cnt.map((c, i) => `<div class="barsm"><span>server ${i}</span><div class="bar ${c > mean * 1.25 ? "low" : c < mean * 0.75 ? "" : "ok"}"><div style="width:${100 * c / mx}%"></div></div><span>${(100 * c / KEYH.length).toFixed(1)}%</span></div>`).join("");
    $(".wout", box).innerHTML = `<div><b>${s.n} servers × ${s.v} virtual node${s.v > 1 ? "s" : ""}</b>: a perfectly even split would be ${(100 / s.n).toFixed(1)}% each. Standard deviation of load = <b>${(100 * sd / mean).toFixed(0)}% of the mean</b>; the busiest server holds ${(mx / mean).toFixed(2)}× its fair share.</div>${s.msg ? `<div style="margin-top:6px">${s.msg}</div>` : `<div class="muted" style="margin-top:6px;font-size:12.5px">Add or remove a server to see how many keys have to move, compared with plain <code>hash(key) % N</code>.</div>`}`;
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-add]"); if (!b) return;
    const n2 = s.n + (+b.dataset.add); if (n2 < 2 || n2 > 12) { s.msg = "Keep it between 2 and 12 servers for this demo."; draw(); return; }
    const before = assign(s.n, s.v), after = assign(n2, s.v);
    let moved = 0, modMoved = 0;
    for (let i = 0; i < KEYH.length; i++) { if (before[i] !== after[i]) moved++; if (KEYH[i] % s.n !== KEYH[i] % n2) modMoved++; }
    const ideal = 100 / Math.max(s.n, n2);
    s.msg = `<b>${n2 > s.n ? "Added" : "Removed"} a server (${s.n} → ${n2}).</b> Keys that had to move: consistent hashing <b>${(100 * moved / KEYH.length).toFixed(1)}%</b> (ideal is k/n ≈ ${ideal.toFixed(1)}%) vs. modulo rehashing <b>${(100 * modMoved / KEYH.length).toFixed(1)}%</b>.`;
    s.n = n2; draw();
  });
  box.addEventListener("change", (e) => { if (e.target.dataset.k === "v") { s.v = +e.target.value; s.msg = ""; draw(); } });
  draw();
};

// ---------- quorum explorer ----------
W.quorum = (box) => {
  frame(box, "🗳️ Try it: N / W / R quorum explorer",
    `<div class="wctl"><label>N replicas <input type="number" min="1" max="9" value="3" data-k="n"></label><label>W (write acks) <input type="number" min="1" max="9" value="2" data-k="w"></label><label>R (read replies) <input type="number" min="1" max="9" value="2" data-k="r"></label></div>
     <div class="tokrow" data-reps></div><div class="wout" role="status" style="margin-top:10px"></div>`);
  function draw() {
    const n = clampInt($('[data-k="n"]', box).value, 1, 9, 3), w = clampInt($('[data-k="w"]', box).value, 1, n, 1), r = clampInt($('[data-k="r"]', box).value, 1, n, 1);
    const overlap = w + r - n;
    $("[data-reps]", box).innerHTML = Array.from({length: n}, (_, i) => {
      const inW = i < w, inR = i >= n - r, both = inW && inR;
      return `<span class="chip" style="${both ? "background:var(--okbg);border-color:var(--ok)" : inW ? "background:var(--primarybg)" : inR ? "background:var(--accentbg)" : ""}">s${i} ${inW ? "W" : ""}${both ? "+" : ""}${inR ? "R" : ""}</span>`;
    }).join("") + `<span class="muted" style="font-size:12.5px">worst case: the write reaches the first ${w}, the read asks the last ${r}</span>`;
    let label = overlap > 0 ? "Overlapping quorums" : "No guaranteed overlap";
    if (r === 1 && w === n) label += " · tuned for fast reads"; else if (w === 1 && r === n) label += " · tuned for fast writes";
    const out = $(".wout", box); out.className = "wout " + (overlap > 0 ? "ok" : "warn");
    out.innerHTML = `<div><b>${label}.</b> W + R = ${w + r} ${overlap > 0 ? ">" : "≤"} N = ${n}. ${overlap > 0 ? `Any read set shares at least <b>${overlap}</b> replica${overlap > 1 ? "s" : ""} with any write set, so a read that starts after a write <i>completed</i> sees at least one up-to-date copy.` : "A read can land entirely on replicas the latest write never reached: stale reads are possible (eventual consistency)."}</div>
      <div style="margin-top:6px">Writes keep working with <b>${n - w}</b> replica${n - w === 1 ? "" : "s"} down; reads with <b>${n - r}</b> down. The coordinator waits for the ${w === 1 ? "fastest" : ordinal(w) + "-fastest"} ack on writes and the ${r === 1 ? "fastest" : ordinal(r) + "-fastest"} reply on reads, not for all ${n}.</div>
      <div class="muted" style="margin-top:6px;font-size:12.5px">Careful: overlap is not linearizability. Sloppy quorums with hinted handoff, concurrent writes settled by last-write-wins, partially failed writes and read-repair races can all still show you old or contradictory values. Truly linearizable operations need consensus (Paxos/Raft, e.g. Cassandra's lightweight transactions).</div>`;
  }
  const ordinal = (k) => k + (k === 2 ? "nd" : k === 3 ? "rd" : "th");
  box.addEventListener("input", draw); draw();
};

// ---------- vector clocks ----------
function parseClock(s) { const c = {}; String(s).replace(/([A-Za-z]\w*)\s*[:,=]\s*(\d+)/g, (_, k, v) => { c[k] = +v; return ""; }); return c; }
const showClock = (c) => "[" + Object.keys(c).sort().map(k => `${k}: ${c[k]}`).join(", ") + "]";
W["vector-clock"] = (box) => {
  const P = [["D1 vs D2 (same server wrote twice)", "Sx:1", "Sx:2"], ["D3 vs D4 (two servers wrote on top of D2)", "Sx:2, Sy:1", "Sx:2, Sz:1"], ["D4 vs D5 (after the client reconciled)", "Sx:2, Sz:1", "Sx:3, Sy:1, Sz:1"]];
  frame(box, "🕰️ Try it: compare two vector clocks",
    `<div class="chips" style="margin:0 0 10px">${P.map((p, i) => `<button type="button" class="chip" data-p="${i}">${p[0]}</button>`).join("")}</div>
     <div class="wctl"><label>Version A <input type="text" value="Sx:2, Sy:1" data-k="a" style="width:190px" spellcheck="false"></label><label>Version B <input type="text" value="Sx:2, Sz:1" data-k="b" style="width:190px" spellcheck="false"></label></div>
     <div class="wout" role="status"></div>`);
  function draw() {
    const a = parseClock($('[data-k="a"]', box).value), b = parseClock($('[data-k="b"]', box).value), keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
    const le = (x, y) => keys.every(k => (x[k] || 0) <= (y[k] || 0)), ab = le(a, b), ba = le(b, a), out = $(".wout", box);
    const merged = {}; keys.forEach(k => merged[k] = Math.max(a[k] || 0, b[k] || 0));
    let msg, cls = "ok";
    if (!keys.length) { msg = "Type clocks like <code>Sx:2, Sy:1</code>."; cls = ""; }
    else if (ab && ba) msg = "<b>Identical.</b> Same version, nothing to do.";
    else if (ab) msg = "<b>A is an ancestor of B.</b> Every counter in A is ≤ the one in B, so B already includes A's history. No conflict: keep B, drop A.";
    else if (ba) msg = "<b>B is an ancestor of A.</b> Every counter in B is ≤ the one in A, so A already includes B's history. No conflict: keep A, drop B.";
    else { cls = "warn"; msg = `<b>Concurrent: this is a conflict.</b> A is ahead on ${keys.filter(k => (a[k] || 0) > (b[k] || 0)).join(", ")} and B is ahead on ${keys.filter(k => (b[k] || 0) > (a[k] || 0)).join(", ")}, so neither descends from the other. The store keeps both as siblings; a reader (or a merge rule) reconciles them and writes back a version whose clock dominates both, starting from the element-wise max <code>${showClock(merged)}</code>.`; }
    out.className = "wout " + cls; out.innerHTML = `<div class="mono">A = ${esc(showClock(a))} &nbsp; B = ${esc(showClock(b))}</div><div style="margin-top:6px">${msg}</div>`;
  }
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b) { const p = P[+b.dataset.p]; $('[data-k="a"]', box).value = p[1]; $('[data-k="b"]', box).value = p[2]; draw(); } });
  box.addEventListener("input", draw); draw();
};

// ---------- snowflake IDs ----------
const TW_EPOCH = 1288834974657n;
W.snowflake = (box) => {
  let seq = 0n, lastMs = 0n;
  frame(box, "❄️ Try it: take a Snowflake ID apart",
    `<div class="wctl"><label>64-bit ID <input type="text" value="1541815603606036480" data-k="id" style="width:210px" inputmode="numeric" spellcheck="false"></label>
     </div><div class="wctl"><span class="muted" style="font-size:13px">Or mint a fresh one as</span><label>datacenter <input type="number" min="0" max="31" value="5" data-k="dc" style="width:64px"></label><label>machine <input type="number" min="0" max="31" value="12" data-k="mc" style="width:64px"></label>
     <button type="button" class="btn small primary" data-gen>Generate one now</button></div><div class="bitsrow" aria-hidden="true"></div><div class="wout" role="status" style="margin-top:10px"></div>`);
  function draw() {
    const out = $(".wout", box), raw = $('[data-k="id"]', box).value.trim();
    let id; try { if (!/^\d+$/.test(raw)) throw 0; id = BigInt(raw); if (id >= (1n << 63n)) throw 0; } catch (e) { out.className = "wout warn"; out.textContent = "Enter a positive whole number below 2^63 (the sign bit stays 0)."; $(".bitsrow", box).innerHTML = ""; return; }
    const bits = id.toString(2).padStart(64, "0"), ts = id >> 22n, dc = (id >> 17n) & 31n, mc = (id >> 12n) & 31n, sq = id & 4095n;
    const seg = [[0, 1, "b1"], [1, 42, "b2"], [42, 47, "b3"], [47, 52, "b4"], [52, 64, "b5"]];
    $(".bitsrow", box).innerHTML = seg.map(([a, b, c]) => `<span class="${c}">${bits.slice(a, b)}</span>`).join("");
    const when = new Date(Number(ts + TW_EPOCH));
    out.className = "wout";
    out.innerHTML = `<div class="mono">sign = ${bits[0]} · timestamp = ${ts} ms after the custom epoch · datacenter = ${dc} · machine = ${mc} · sequence = ${sq}</div>
      <div style="margin-top:6px">Timestamp + Twitter's epoch (1288834974657, i.e. Nov 04 2010 01:42:54 UTC) = <b>${isNaN(when) ? "out of range" : when.toISOString().replace("T", " ").replace("Z", " UTC")}</b>. The time lives in the high bits, so sorting IDs sorts by creation time (to the millisecond).</div>`;
  }
  box.addEventListener("click", (e) => {
    if (!e.target.closest("[data-gen]")) return;
    const now = BigInt(Date.now()); if (now === lastMs) seq = (seq + 1n) & 4095n; else { seq = 0n; lastMs = now; }
    const dc = BigInt(clampInt($('[data-k="dc"]', box).value, 0, 31, 0)), mc = BigInt(clampInt($('[data-k="mc"]', box).value, 0, 31, 0));
    $('[data-k="id"]', box).value = String(((now - TW_EPOCH) << 22n) | (dc << 17n) | (mc << 12n) | seq); draw();
  });
  box.addEventListener("input", (e) => { if (e.target.dataset.k === "id") draw(); }); draw();
};

// ---------- base 62 ----------
const B62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
W.base62 = (box) => {
  frame(box, "🔢 Try it: base-62 conversion",
    `<div class="wctl"><label>Numeric ID (base 10) <input type="text" value="11157" data-k="n" style="width:210px" inputmode="numeric" spellcheck="false"></label><label>Short code (base 62) <input type="text" value="2TX" data-k="s" style="width:130px" spellcheck="false"></label></div><div class="wout" role="status"></div>`);
  const out = $(".wout", box);
  function fromNum() {
    const raw = $('[data-k="n"]', box).value.trim().replace(/[,_\s]/g, "");
    if (!/^\d+$/.test(raw)) { out.className = "wout warn"; out.textContent = "Enter a non-negative whole number."; return; }
    let n = BigInt(raw), s = "", steps = [];
    if (n === 0n) s = "0";
    while (n > 0n) { const r = Number(n % 62n); steps.push(`${n} ÷ 62 = ${n / 62n} remainder <b>${r}</b> → '${B62[r]}'`); s = B62[r] + s; n /= 62n; }
    $('[data-k="s"]', box).value = s; out.className = "wout";
    out.innerHTML = `<div><b>${esc(raw)}</b><sub>10</sub> = <b class="mono">${s}</b><sub>62</sub> (${s.length} character${s.length > 1 ? "s" : ""}; read the remainders bottom-up)</div>${steps.length <= 12 ? `<div class="mono" style="margin-top:6px">${steps.join("<br>")}</div>` : ""}
      <div class="muted" style="margin-top:6px;font-size:12.5px">Alphabet: 0–9 → 0–9, a–z → 10–35, A–Z → 36–61. Seven characters cover IDs below 62<sup>7</sup> ≈ 3.5 trillion.</div>`;
  }
  function fromStr() {
    const s = $('[data-k="s"]', box).value.trim();
    if (!s || /[^0-9a-zA-Z]/.test(s)) { out.className = "wout warn"; out.textContent = "Short codes use only 0–9, a–z and A–Z."; return; }
    let n = 0n; for (const ch of s) n = n * 62n + BigInt(B62.indexOf(ch));
    $('[data-k="n"]', box).value = String(n); out.className = "wout";
    out.innerHTML = `<div><b class="mono">${esc(s)}</b><sub>62</sub> = ${s.split("").map((ch, i) => `${B62.indexOf(ch)}×62<sup>${s.length - 1 - i}</sup>`).join(" + ")} = <b>${n}</b><sub>10</sub></div>`;
  }
  box.addEventListener("input", (e) => { if (e.target.dataset.k === "n") fromNum(); else if (e.target.dataset.k === "s") fromStr(); });
  fromNum();
};

// ---------- trie with cached top-k ----------
W.trie = (box) => {
  const words = {tree: 10, "true": 35, "try": 29, toy: 14, wish: 25, win: 50, be: 15, bee: 20, beer: 10, best: 35, bet: 29, buy: 14};
  let k = 3;
  frame(box, "🌳 Try it: trie lookups with a top-k cache on every node",
    `<div class="wctl"><label>Prefix typed <input type="text" value="tr" data-k="p" style="width:120px" spellcheck="false" autocomplete="off"></label><label>k <input type="number" min="1" max="5" value="3" data-k="k" style="width:60px"></label>
     <label>Log a search for <input type="text" value="tree" data-k="w" style="width:110px" spellcheck="false" autocomplete="off"></label><button type="button" class="btn small" data-bump>+10 searches</button></div><div class="wout" role="status"></div>
     <div class="muted" style="font-size:12.5px;margin-top:8px" data-all></div>`);
  function build() {
    const root = {c: {}, f: 0, top: []};
    for (const w in words) { let nd = root; for (const ch of w) nd = nd.c[ch] || (nd.c[ch] = {c: {}, f: 0, top: []}); nd.f = words[w]; nd.w = w; }
    (function fill(nd) { let all = nd.w ? [[nd.w, nd.f]] : []; for (const ch in nd.c) all = all.concat(fill(nd.c[ch])); all.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)); nd.all = all; nd.top = all.slice(0, 5); return all; })(root);
    return root;
  }
  function count(nd) { let n = 1; for (const ch in nd.c) n += count(nd.c[ch]); return n; }
  function draw() {
    const root = build(), p = $('[data-k="p"]', box).value.toLowerCase().replace(/[^a-z]/g, ""), out = $(".wout", box);
    k = clampInt($('[data-k="k"]', box).value, 1, 5, 3);
    let nd = root; const path = ["root"];
    for (let i = 0; i < p.length && nd; i++) { nd = nd.c[p[i]]; if (nd) path.push(p.slice(0, i + 1)); }
    $("[data-all]", box).innerHTML = "Query log behind this trie: " + Object.keys(words).sort().map(w => `${w} (${words[w]})`).join(", ");
    if (!nd) { out.className = "wout warn"; out.innerHTML = `No stored query starts with “<b>${esc(p)}</b>”: the walk falls off the trie after <span class="mono">${path.join(" → ")}</span>, so there is nothing to suggest.`; return; }
    out.className = "wout";
    out.innerHTML = `<div>Walk: <span class="mono">${path.join(" → ")}</span> (${path.length - 1} hop${path.length === 2 ? "" : "s"}, one per character typed).</div>
      <div style="margin-top:6px">Cached top-${k} on node “${esc(p) || "root"}”: <b>${nd.top.slice(0, k).map(([w, f]) => `${w} (${f})`).join(", ") || "none"}</b></div>
      <div class="muted" style="margin-top:6px;font-size:12.5px">With the cache this read touches ${path.length} nodes. Without it you would visit all ${count(nd)} nodes under “${esc(p) || "root"}”, collect ${nd.all.length} complete quer${nd.all.length === 1 ? "y" : "ies"} and sort them, on every keystroke.</div>`;
  }
  box.addEventListener("click", (e) => { if (!e.target.closest("[data-bump]")) return; const w = $('[data-k="w"]', box).value.toLowerCase().replace(/[^a-z]/g, "").slice(0, 12); if (!w) return; words[w] = (words[w] || 0) + 10; draw(); });
  box.addEventListener("input", (e) => { if (e.target.dataset.k === "p" || e.target.dataset.k === "k") draw(); }); draw();
};

// ---------- bloom filter ----------
W.bloom = (box) => {
  const M = 32, K = 3, bits = new Array(M).fill(0), added = new Set();
  const idx = (w) => [0, 1, 2].map(i => h32(i + ":" + w) % M);
  frame(box, "🌸 Try it: Bloom filter (32 bits, 3 hash functions)",
    `<div class="wctl"><label>Key <input type="text" value="user:42" data-k="w" style="width:130px" spellcheck="false" autocomplete="off"></label><button type="button" class="btn small primary" data-do="add">Add key to the SSTable</button><button type="button" class="btn small" data-do="check">Might it contain this key?</button><button type="button" class="btn small" data-do="fill">Add 8 random keys</button></div>
     <div class="bitsrow" aria-hidden="true"></div><div class="wout" role="status" style="margin-top:10px">Add a few keys, then check keys you did and did not add.</div>`);
  function draw(probe) {
    $(".bitsrow", box).innerHTML = bits.map((b, i) => `<span class="${b ? "b5" : "b1"}" style="${probe && probe.includes(i) ? "outline:2px solid var(--primary)" : ""}">${b}</span>`).join("");
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-do]"); if (!b) return;
    const w = $('[data-k="w"]', box).value.trim() || "key", out = $(".wout", box), ones = () => bits.reduce((a, x) => a + x, 0);
    if (b.dataset.do === "fill") { for (let i = 0; i < 8; i++) { const r = "key-" + Math.floor(Math.random() * 1e6); added.add(r); idx(r).forEach(j => bits[j] = 1); } draw(); out.className = "wout"; out.innerHTML = `Added 8 random keys. ${ones()} of ${M} bits are now 1, so a key that was never added passes the check about <b>${(100 * Math.pow(ones() / M, K)).toFixed(0)}%</b> of the time.`; return; }
    const pos = idx(w);
    if (b.dataset.do === "add") { added.add(w); pos.forEach(j => bits[j] = 1); draw(pos); out.className = "wout"; out.innerHTML = `Added “${esc(w)}”: set bits <b>${pos.join(", ")}</b>. ${added.size} key${added.size > 1 ? "s" : ""} stored, ${ones()} of ${M} bits set.`; return; }
    draw(pos);
    const zero = pos.filter(j => !bits[j]);
    if (zero.length) { out.className = "wout ok"; out.innerHTML = `“${esc(w)}” is <b>definitely not</b> in this SSTable: bit${zero.length > 1 ? "s" : ""} ${zero.join(", ")} ${zero.length > 1 ? "are" : "is"} 0. Skip the disk read entirely.`; }
    else if (added.has(w)) { out.className = "wout"; out.innerHTML = `“${esc(w)}” is <b>probably</b> here (bits ${pos.join(", ")} are all 1), and it really is. Go read the SSTable.`; }
    else { out.className = "wout warn"; out.innerHTML = `“${esc(w)}” is <b>probably</b> here (bits ${pos.join(", ")} are all 1)… but you never added it. That's a <b>false positive</b>: one wasted disk read, never a wrong answer.`; }
  });
  draw();
};

// ---------- delta sync: fixed-size blocks vs content-defined chunks ----------
W["delta-sync"] = (box) => {
  const A = "The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs. How vexingly quick daft zebras jump!";
  frame(box, "✂️ Try it: which blocks must be re-uploaded after an edit?",
    `<div class="wctl" style="align-items:flex-start"><label style="flex:1;min-width:240px;flex-direction:column;align-items:stretch">Version on the server<textarea data-k="a" rows="3" spellcheck="false" style="font:inherit;font-size:13px;padding:6px 8px;border-radius:8px;border:1px solid var(--border-strong);background:var(--card);color:var(--fg)">${A}</textarea></label>
     <label style="flex:1;min-width:240px;flex-direction:column;align-items:stretch">Your edited version<textarea data-k="b" rows="3" spellcheck="false" style="font:inherit;font-size:13px;padding:6px 8px;border-radius:8px;border:1px solid var(--border-strong);background:var(--card);color:var(--fg)">${A.replace("quick brown", "very quick brown")}</textarea></label></div>
     <div class="wout" role="status"></div>`);
  const fixed = (s, n) => { const o = []; for (let i = 0; i < s.length; i += n) o.push(s.slice(i, i + n)); return o; };
  function cdc(s) { const o = []; let st = 0; for (let i = 0; i < s.length; i++) { const len = i - st + 1; if ((len >= 6 && h32(s.slice(Math.max(0, i - 2), i + 1)) % 7 === 0) || len >= 28) { o.push(s.slice(st, i + 1)); st = i + 1; } } if (st < s.length) o.push(s.slice(st)); return o; }
  function row(name, before, after) {
    const have = new Set(before.map(h32)); let up = 0, upBytes = 0;
    const chips = after.map(c => { const isNew = !have.has(h32(c)); if (isNew) { up++; upBytes += c.length; } return `<span class="mono" style="display:inline-block;margin:2px 2px 0 0;padding:1px 5px;border-radius:5px;white-space:pre;background:${isNew ? "var(--badbg)" : "var(--okbg)"}">${esc(c)}</span>`; }).join("");
    return `<div style="margin-bottom:10px"><b>${name}</b>: upload <b>${up} of ${after.length}</b> blocks (${upBytes} of ${after.reduce((t, c) => t + c.length, 0)} bytes)<div>${chips}</div></div>`;
  }
  function draw() {
    const a = $('[data-k="a"]', box).value, b = $('[data-k="b"]', box).value;
    $(".wout", box).innerHTML = row("Fixed-size blocks (16 bytes)", fixed(a, 16), fixed(b, 16)) + row("Content-defined chunks (boundaries chosen by a rolling hash)", cdc(a), cdc(b)) +
      `<div class="muted" style="font-size:12.5px">Red = block hash the server has never seen, so it must be uploaded. Green = already stored, skipped. Insert or delete a few characters near the start and watch the fixed-size row turn red from that point on, because every later boundary shifts.</div>`;
  }
  box.addEventListener("input", draw); draw();
};

// ---------- hydrate ----------
function hydrate(root, onCleanup) {
  if (!root) return;
  $$(".calc[data-calc]:not([data-h])", root).forEach(box => { box.dataset.h = "1"; try { mountCalc(box); } catch (e) { box.classList.add("calc-error"); box.textContent = "Calculator failed to load: " + e.message; } });
  $$(".widget[data-widget]:not([data-h])", root).forEach(box => {
    box.dataset.h = "1";
    const f = W[box.dataset.widget];
    try { if (!f) throw new Error("unknown widget " + box.dataset.widget); f(box, onCleanup || (() => {})); }
    catch (e) { box.classList.add("widget-error"); box.textContent = "Interactive widget failed to load: " + e.message; }
  });
}
window.SDI_WIDGETS = {hydrate, compile, parseNum, FMT, names: Object.keys(W)};
})();
