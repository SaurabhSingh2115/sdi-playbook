/* Visual-QA helper (not shipped): drives the UI into a state so a headless screenshot can capture it.
   Injected into out/demo.html by tools/mkdemo.sh; use ?demo=quiz|wrong|drill|card|mock|mockresult|nav|qcheck|weak */
(function () {
  const p = new URLSearchParams(location.search), d = p.get("demo"), ch = p.get("ch") || "ch04";
  if (!d) return;
  const A = window.SDI_APP, main = () => document.getElementById("main");
  window.confirm = () => true;
  const pickRight = (right) => { const q = A.run.qs[A.run.i]; const oi = q.options.findIndex((o) => !!o.ok === right); A.pickPractice(oi); };
  setTimeout(() => {
    if (d === "quiz") { A.practiceFrom(ch, "all"); pickRight(true); }
    if (d === "wrong") { A.practiceFrom(ch, "all"); pickRight(false); }
    if (d === "drill") { A.go({name: "drills"}); setTimeout(() => main().querySelectorAll('[data-act="revealall"]')[0].click(), 60); }
    if (d === "card") { A.go({name: "cards", id: ch}); setTimeout(() => { const c = main().querySelector(".mockcard"); c.open = true; c.querySelector('[data-act="rate"]').click(); }, 60); }
    if (d === "mock" || d === "mockresult") {
      A.startMock();
      for (let j = 0; j < 9; j++) { const o = main().querySelectorAll('.opt[data-act="mpick"]'); o[j % o.length].click(); const nx = main().querySelector('[data-act="mgo"][data-j="' + (j + 1) + '"]'); if (nx) nx.click(); }
      if (d === "mockresult") A.submitMock();
    }
    if (d === "nav") document.getElementById("menubtn").click();
    if (d === "qcheck") main().querySelectorAll(".qcheck").forEach((b, i) => b.querySelectorAll(".opt")[i % 2].click());
    if (d === "weak") {
      A.practiceFrom(ch, "all"); for (let i = 0; i < 6; i++) { pickRight(i % 3 === 0); document.getElementById("nq").click(); }
      A.go({name: "cards", id: ch}); setTimeout(() => { main().querySelectorAll('[data-act="rate"][data-v="shaky"]')[0].click(); A.go({name: "home"}); }, 60);
    }
  }, 120);
})();
