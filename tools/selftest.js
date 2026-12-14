/* Self-test harness: appended to app.js only in out/selftest.html (python3 tools/build.py --selftest).
   Visits every view and chapter, pokes every widget, answers quizzes, runs a mock test, then writes a report into
   a pre#selftest element. Run with tools/selftest.sh. */
(function () {
  const errs = [], notes = [];
  window.addEventListener("error", (e) => errs.push("JS error: " + e.message + " (line " + e.lineno + ")"));
  window.addEventListener("unhandledrejection", (e) => errs.push("Unhandled rejection: " + e.reason));
  window.confirm = () => true; window.alert = () => {};
  const A = window.SDI_APP, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const main = () => document.getElementById("main");
  async function visit(r) { location.hash = r; await sleep(25); if (!main().children.length) errs.push("empty view " + r); return main(); }
  function scan(r) {
    const m = main();
    m.querySelectorAll(".calc-error,.widget-error,.dg-error").forEach((x) => errs.push(r + ": " + x.className + ": " + x.textContent.slice(0, 140)));
    m.querySelectorAll(".calc[data-calc],.widget[data-widget]").forEach((x) => { if (!x.dataset.h) errs.push(r + ": placeholder not hydrated"); });
    m.querySelectorAll(".calc .orow b, .widget .wout").forEach((b) => { if (/formula error|NaN|undefined|Infinity/.test(b.textContent)) errs.push(r + ": bad output: " + b.textContent.slice(0, 100)); });
    m.querySelectorAll('a[href^="#/"]').forEach((a) => { const h = a.getAttribute("href"); const p = h.split("/"); if (p[1] === "ch" && !A.LESSONS.some((l) => l.id === p[2])) errs.push(r + ": dead internal link " + h); });
  }
  async function run() {
    const counts = {views: 0, widgets: 0, calcs: 0, quick: 0, practice: 0, cards: 0, drills: 0, svgs: 0};
    for (const r of ["#/home", "#/quiz", "#/review", "#/mock", "#/cards", "#/drills", "#/errata", "#/whatif", "#/glossary", "#/cheats", "#/search/quorum%20cache", "#/search/"]) { await visit(r); scan(r); counts.views++; }
    for (const l of A.LESSONS) {
      const r = "#/ch/" + l.id; const m = await visit(r); counts.views++;
      counts.svgs += m.querySelectorAll("svg.dg").length;
      const ws = m.querySelectorAll(".widget[data-widget]"), cs = m.querySelectorAll(".calc[data-calc]");
      counts.widgets += ws.length; counts.calcs += cs.length;
      m.querySelectorAll(".widget button, .calc button").forEach((b) => b.click());
      m.querySelectorAll(".widget input, .widget select, .widget textarea, .calc input").forEach((i) => { i.dispatchEvent(new Event("input", {bubbles: true})); i.dispatchEvent(new Event("change", {bubbles: true})); });
      m.querySelectorAll(".widget button").forEach((b) => b.click());
      scan(r);
      for (const box of Array.from(m.querySelectorAll(".qcheck"))) { const o = box.querySelector(".opt"); if (o) { o.click(); counts.quick++; } }
      for (const b of Array.from(m.querySelectorAll('[data-act="qretry"]'))) b.click();
      const tk = m.querySelector('[data-act="tick"]'); if (tk) { tk.click(); m.querySelector('[data-act="tick"]').click(); }
      for (const d of Array.from(m.querySelectorAll(".drill"))) { let guard = 0; while (d.querySelector('[data-act="reveal"]') && guard++ < 40) d.querySelector('[data-act="reveal"]').click(); counts.drills++; }
      for (const c of Array.from(m.querySelectorAll(".mockcard"))) { c.open = true; const b = c.querySelectorAll('[data-act="rate"]'); if (b.length) { b[0].click(); b[1].click(); counts.cards++; } }
      const jump = m.querySelector('[data-act="jump"]'); if (jump) jump.click();
      if (A.QUIZ.some((q) => q.ch === l.id)) {
        await visit("#/quiz/" + l.id); scan("#/quiz/" + l.id);
        A.practiceFrom(l.id, "all"); let guard = 0;
        while (A.run && A.run.i < A.run.qs.length && guard++ < 200) {
          const opts = main().querySelectorAll('.opt[data-act="pick"]'); if (!opts.length) { errs.push("practice " + l.id + ": no options rendered"); break; }
          opts[guard % opts.length].click();
          main().querySelectorAll(".opt .why").length || errs.push("practice " + l.id + ": no explanations shown after answering");
          const nq = document.getElementById("nq"); if (!nq) { errs.push("practice " + l.id + ": no next button"); break; } nq.click(); counts.practice++;
        }
        if (!/correct \(/.test(main().textContent)) errs.push("practice " + l.id + ": no result screen");
      }
      await visit("#/cards/" + l.id);
    }
    await visit("#/review"); const pr = main().querySelector('[data-act="practice"]'); if (pr) { pr.click(); const o = main().querySelector('.opt[data-act="pick"]'); if (o) o.click(); }
    await visit("#/mock"); A.startMock();
    for (let j = 0; j < 12 && A.mock; j++) { const o = main().querySelectorAll('.opt[data-act="mpick"]'); if (o.length) o[j % o.length].click(); const nx = main().querySelector('[data-act="mgo"][data-j="' + (j + 1) + '"]'); if (nx) nx.click(); }
    if (A.mock) A.submitMock();
    if (!/Mock test results/.test(main().textContent)) errs.push("mock: no results view");
    await visit("#/home"); scan("#/home");
    if (!/Where you're weak/.test(main().textContent)) errs.push("home: weak-areas card missing");
    document.querySelectorAll('[data-act="theme"]').forEach((b) => b.click());
    for (const v of ["dark", "light", ""]) { const b = document.querySelector('[data-act="theme"][data-v="' + v + '"]'); if (b) b.click(); }
    const st = A.state(); notes.push("state: " + Object.keys(st.topics).length + " topics, " + Object.keys(st.q).length + " questions answered, " + st.mocks.length + " mock(s)");
    A.ACT.reset();
    const ext = Array.from(document.querySelectorAll("[src],link[href]")).map((x) => x.getAttribute("src") || x.getAttribute("href")).filter((u) => /^(https?:)?\/\//.test(u));
    if (ext.length) errs.push("external resources referenced: " + ext.join(", "));
    return counts;
  }
  run().then((counts) => finish(counts), (e) => { errs.push("selftest crashed: " + (e && e.stack || e)); finish({}); });
  function finish(counts) {
    const pre = document.createElement("pre"); pre.id = "selftest";
    pre.textContent = "SELFTEST " + (errs.length ? "FAIL" : "PASS") + "\n" + JSON.stringify(counts) + "\n" + notes.join("\n") + "\n" + errs.join("\n") + "\nSELFTEST END";
    document.body.appendChild(pre); document.title = "SELFTEST " + (errs.length ? "FAIL" : "PASS");
  }
})();
