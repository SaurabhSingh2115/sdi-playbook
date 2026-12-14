# Authoring guide: System Design Interview playbook

You are writing (or reviewing) one chapter of an interactive study playbook for
*System Design Interview: An Insider's Guide, 2nd edition* (Alex Xu). The finished product is a
single self-contained HTML file built from `chapters/chNN.txt` by `tools/build.py`.

**Read `chapters/ch04.txt` first. It is the reference chapter: copy its structure, depth and voice.**

## 1. What the reader asked for (non-negotiable)

1. **Complete coverage, zero omissions.** Every concept, figure, table, formula, estimate, data model,
   API contract, trade-off and wrap-up talking point of the book chapter must appear. Every figure that
   carries information is recreated (diagram DSL, HTML table, or widget). Do not hand-wave.
2. **"What if the interviewer said otherwise?"** A dedicated topic (kind `whatif`) that takes every fork in
   the chapter's Candidate/Interviewer scoping Q&A (and other "we assume X" decisions) and explains how
   the architecture, algorithms and trade-offs change with the *other* answer, and when you'd choose or
   avoid it in real systems. Chapters without a Q&A dialogue (1, 2, 3, 5, 6, 16) still need the section:
   use the chapter's implicit either/or decisions (see `research/FACTS.md` for the list per chapter).
3. **Fact-check and fix.** Where the book is wrong, outdated or misleadingly simplified: write the
   *correct* version in the main text and put an errata note (`{{errata:id}}`) right next to it. Every
   item listed for your chapter under "Must-fix" in `research/FACTS.md` must appear. Candidates listed
   there must each be verified, then either included or consciously dropped.
4. **Active recall.** Inline quick checks, a chapter quiz (concept / trade-off / "pick the best
   architecture" scenario / estimation / fact-check), step-by-step drills with a calculator where the
   chapter has numbers, and interviewer follow-up cards with Staff-level answers.
5. **Tone.** A sharp senior engineer mentoring a teammate over coffee: clear, human, concrete, a bit of
   fun. Vivid analogies, real-world examples, crisp "in the interview, say…" takeaways. Rigorous.

## 2. Workflow

1. Read `AUTHORING.md` (this file), `chapters/ch04.txt` (exemplar), your section of `research/FACTS.md`.
2. Read the book text `book/chNN.txt` completely. Look at the page images `book/pages/p-NNN.png`
   (page ranges are in FACTS.md) for **every figure and table**; the text extraction drops them.
3. Write `chapters/chNN.txt` (only that file; never edit other chapters, `src/`, or `tools/`).
4. Validate: `python3 tools/build.py --check chNN`. Fix every ERROR and every WARNING you can.
   Check the printed calculator results against your prose.
5. Look at your diagrams: `tools/shot.sh figs chNN` writes `out/chNN_figs_N.png` (3 diagrams per image).
   Open each PNG and fix overlapping labels, arrows through boxes, cramped layouts.
6. Re-read your own errata and quiz answer keys once more with a sceptical eye. Recompute every number.

Rules of the road:
- **Own words.** Paraphrase the book; never copy long passages. Short quotes (a sentence) only inside
  errata "The book says". Config/code snippets of a few lines are fine.
- **Verify before asserting.** For anything beyond the book (dates, RFC numbers, "company X uses Y",
  limits, version numbers) check an authoritative source (`curl -sL <url> | …`, or web search) or use a
  fact already verified in `research/FACTS.md`. If you cannot verify it, either leave it out or hedge
  explicitly ("as far as public write-ups show…"). Never invent a citation or URL.
- An errata note needs: what the book says (quote or close paraphrase, with the figure/table number),
  what is true, and at least one source (`src: Title :: URL`). For internal contradictions the source can
  be `src: The book's own text (p. NN)` with no URL.
- Don't manufacture errata. Harmless typos get fixed silently. A note is for things that would mislead a
  reader or cost them in an interview.
- No external resources: no images, scripts, iframes, fonts. Only outbound `<a href>` links.
- Use `primary/replica` (not master/slave) and `allowlist` in your own prose.

## 3. File format

Plain text. A line that starts with `@name` at column 0 begins a block; everything up to the next
directive is that block's body. (Write `@@` for a literal `@` at the start of a line.) Fields on a
directive line are separated by ` | ` (space, pipe, space). All ids are lower-case `a-z0-9-` and must
start with the chapter id, e.g. `ch07-snowflake`, `ch07-q3`, `ch07-e-uuid`.

```
@chapter
id: ch07
num: 7
title: Design a Unique ID Generator in Distributed Systems
nav: Unique ID generator                 (short name for the sidebar, <= 22 chars)
pages: 110–118                           (book PDF pages, from FACTS.md)
summary: Two or three friendly sentences on what the reader will learn. Inline HTML allowed.

@topic ch07-why | must | Why auto-increment stops working | nav=Why not auto-increment
…HTML body…

@topic ch07-whatif | must | What if the interviewer said otherwise? | whatif | nav=What if…?
```
`@topic <id> | <level> | <Title> [| kind] [| nav=Short name]`
- level: `must` (core), `good` (depth), `background` (skim).
- kind (optional): `scope` (the Step-1 dialogue), `whatif`, `wrap` (Step-4 wrap-up); default core.
- `nav=` is the label in the chapter's jump bar. Give one whenever the title is longer than ~28 chars.
- Title is plain text (no tags).

```
@compare The four approaches at a glance
Approach | Sortable by time | Size | Needs coordination | Reach for it when
<b>UUID v4</b> | No | 128 bits | No | …
```
One per chapter: first row = header, cells separated by ` | `, inline HTML allowed.

```
@drill ch07-d1 | How many IDs per second can one machine mint?
<p>Prompt: state the question and the given numbers.</p>
@step
<p><b>First move.</b> One step of reasoning with its arithmetic.</p>
@step
<p>…</p>
@answer
<p><b>Final number</b> and the sanity check / lesson.</p>
```
A `<calc>` (see §6) may go in the prompt or the answer.

```
@card ch07-c1 | The interviewer's follow-up question, as they'd say it? | short tag
<p>A strong Staff-level answer: structured, 120–220 words, names trade-offs, failure modes, numbers.</p>
```

```
@q ch07-q1 | concept | at=ch07-snowflake
Question text (inline HTML ok, may span lines).
- A wrong option :: Why it is wrong (one or two sentences, teaches something).
* The right option :: Why it is right.
- Another wrong option :: Why it is wrong.
- Another wrong option :: Why it is wrong.
src: https://optional-source-url
```
- type: `concept`, `tradeoff`, `scenario` ("pick the best architecture"), `calc`, `factcheck`.
- `at=<topic-id>` makes the question also appear as a "Quick check" at the end of that topic. Without
  it the question only appears in the chapter quiz and mock test.
- Exactly one `* ` option; 4 options preferred; **every** option needs ` :: explanation`.
  Wrong options must be plausible (a real misconception), never jokes. Vary the position of the right
  answer (the app shuffles, but don't make it always the longest one either).
- Questions should test understanding: "what breaks if…", "which design for this situation…",
  "compute…", not trivia recall.

```
@errata ch07-e-uuid | UUIDs can be time-ordered now (UUIDv7)
book: What the book says (short quote or paraphrase; mention the page/figure).
truth: What is actually true and what this playbook teaches instead.
src: RFC 9562 §5.7 :: https://www.rfc-editor.org/rfc/rfc9562.html#name-uuid-version-7
```
Then place `{{errata:ch07-e-uuid}}` on its own line (not inside a `<p>`) right after the corrected text
in a topic. The build warns if an errata is never shown inline.

```
@remember
- Six to eight one-line takeaways. Inline HTML ok.

@glossary
Term :: Plain-English definition in one or two sentences.

@sources
Title of a good primary source :: https://…
```

## 4. HTML you can use inside topic bodies, cards, drills

Ordinary HTML: `<p> <ul> <ol> <li> <b> <i> <code> <pre><code> <table> <h4> <h5> <a href> <sub> <sup>`.
Use `<h4>` for sub-headings inside a topic (never `<h3>`). Close every tag. **Never put block elements
(lists, tables, pre, diagrams, callouts) inside a `<p>`.** Escape `&` as `&amp;`, `<` as `&lt;` in text.
Tables: use `<thead>`/`<tbody>`; add `class="num"` to numeric cells and `class="nw"` to cells that must
not wrap. Tables are made scrollable automatically. Internal links: `<a href="#/ch/ch06">Chapter 6</a>`
or `<a href="#/ch/ch06/ch06-quorum">…</a>` (only link to topic ids inside your own chapter; for other
chapters link to the chapter).

Callouts (use them; the first two open almost every topic in ch04):
```html
<div class="callout tip"><span class="ctitle">In one sentence</span>…</div>
<div class="callout analogy"><span class="ctitle">Think of it like this</span>…</div>
<div class="callout say"><span class="ctitle">🎙 In the interview, say</span>“…”</div>
<div class="callout warn"><span class="ctitle">Watch out</span>…</div>
<div class="callout"><span class="ctitle">Real world</span>…</div>
```
Other components:
```html
<ol class="flow"><li>Numbered step with a round badge</li>…</ol>
<div class="kv"><div><b>24 TB</b><span>label under the number</span></div>…</div>      (stat tiles)
<div class="layers"><div><b>Web tier</b><span><span class="cell">Server 1</span> note</span></div>…</div>
<div class="barsm"><span>label</span><div class="bar"><div style="width:40%"></div></div><span>100 ns</span></div>
```
Shorthand tags (expanded by the build; write them at block level):
```html
<dialogue>
C: Candidate's question (paraphrased, keep every Q&A pair of the book's dialogue).
I: Interviewer's answer.
fork: Road not taken → the other answer (one per closed-off branch)
</dialogue>

<proscons>
+ A pro (one per line; continuation lines are joined)
- A con
</proscons>
(optional attributes: <proscons pros="Why you'd pick it" cons="What it costs">)

<whatif title="What if… the IDs did not have to be numeric?" taken="IDs are numerical values only." other="Any string is fine.">
<h5>How the design changes</h5>
<ul><li>…</li></ul>
<h5>Choose it or avoid it?</h5>
<p>…real-world guidance…</p>
</whatif>
```
`<whatif>` blocks go in the `whatif` topic (at least 3, usually 4–6). `title`, `taken`, `other` are
required; attribute values must not contain a double quote (use “curly quotes” or `&quot;`).
Inside use `<h5>` headings such as "What you'd be building instead", "How the design changes",
"What it costs you", "Choose it or avoid it?".

## 5. Diagrams

`<diagram type="…" caption="Figure N-M · what it shows">DSL</diagram>` at block level. Lines starting
with `#` are comments. All labels are double-quoted; `\n` breaks a line; a line starting with `~` is
rendered small and muted (a sub-label). Captions should keep the book's figure number
("Figure 7-5 · …"); add "(corrected)" when you fixed the figure.

### flow (default): boxes and arrows on a grid
```
<diagram caption="Figure 4-13 · Rate limiter detailed design">
client c "Client" @0,1
lb rl "Rate limiter\n~middleware" @1.5,1
servers api "API servers" @3.3,1
cache rulec "Cached rules" @3.3,0
db redis "Redis\n~counters" @3.3,2.1
queue mq "Message queue" @1.5,2.5
c -> rl
rl -> api "allowed" ok
rl <-> redis "counters"
rl -> c "429" bad curve=46 lpos=0.5
rl --> mq "option 2" bad
group "Data center" api redis rulec
</diagram>
```
- Node: `<kind> <id> "Label" @col,row [w=px] [h=px] [flags]`. Coordinates are grid cells
  (default cell 168×86 px; fractions allowed; change with `cellw="150" cellh="80"` attributes).
- Kinds: `box service server servers worker workers client user db store cache queue lb gateway cdn
  cloud dns circle ext decision file note label`. (`servers`/`workers` draw a stack; `note` and
  `label` are text only; `ext` is a dashed third-party box; `decision` is a diamond.)
- Flags (nodes): `hl accent ok bad warn dim dashed bold muted`.
- Edge: `a -> b ["label"] [flags] [options]`. Operators: `->` `<-` `<->` `--` (no arrow) `-->` `<--`
  `<-->` (dashed). Flags: `dashed ok bad warn muted accent thick`. Options: `bend=hv|vh|hvh|vhv`
  (orthogonal routing; default is a straight line), `curve=px` (arc; use it for a return arrow between
  the same two nodes), `shift=px` (parallel offset), `from=n|s|e|w` / `to=n|s|e|w` (force the side),
  `lpos=0..1` (label position along the edge), `loff=dx,dy` (nudge the label).
- `group "Label" id1 id2 … [id=gid] [dashed solid shade ok bad warn]` draws a box around nodes
  (later groups may include earlier group ids).
- Layout tips: keep to ≤ 6 columns (wider diagrams are scaled down and get hard to read); leave a
  full cell between nodes that are joined by a labelled edge; avoid routing an edge through another
  node (move the node or use `bend=`); put labels on at most one edge of a crossing pair.

### seq: sequence diagram
```
<diagram type="seq" caption="Figure 12-4 · Long polling">
actors: Client | Server
Client -> Server: New messages?
note Server: Wait for new messages
Server --> Client: Yes. Return new messages
divider: connection closed
Client -x Server: lost message
Server -> Server: self call
gap 30
</diagram>
```
`->` solid, `-->` dashed (responses), `-x` lost. `note A: text` or `note A,B: text`. Actor names may
contain spaces. Keep message texts short (< 40 chars).

### ring: hash ring (consistent hashing)
```
<diagram type="ring" caption="Figure 5-8 · Adding a server">
server s0 @48 color=1
server s1 @132 color=2
server s4 @22 color=5 new
key k0 @352 -> s4 moved
key k1 @100 -> s1
arc 318 22 "moves to s4" color=5
legend "s0–s3 = servers" "k0–k3 = keys"
center "hash ring"
</diagram>
```
Angles are degrees clockwise from 12 o'clock. `server|vnode <id> ["label"] @deg [color=1..6]
[removed new dim hl]`; `key <id> @deg [-> serverId] [moved stale dim hl]`; `arc a0 a1 "label"`;
`note "text" @deg`.

### tree (indentation = depth), bits (bit layout), buckets (requests per time window)
```
<diagram type="tree" caption="Figure 13-8 · Trie with cached top-k">
"root"
  "b" note="[best:35, bet:29]"
    "be: 15" word
      "bee: 20" word hl
  "w"
</diagram>

<diagram type="bits" caption="Figure 7-5 · Snowflake ID layout">
1 "0" "sign"
41 "timestamp" "ms since epoch"
5 "datacenter ID"
5 "machine ID"
12 "sequence number"
</diagram>

<diagram type="buckets" caption="Figure 4-8 · Fixed window, limit 3/s" limit="3">
"1:00:00" ok=3
"1:00:01" ok=3 drop=3
mark 0.5 1.5 "a rolling window"
</diagram>
```
tree flags: `word hl dim bad ok`, `note="…"` (shown above the node), `edge="…"` (label on the link).

**When the DSL is the wrong tool** (charts, timelines, schema tables, layered stacks, state lists):
use an HTML `<table>`, `<ol class="flow">`, `.layers`, `.kv` or `.barsm` instead. A clear table beats
a forced diagram. Data models and API contracts are best as tables / `<pre><code>`.

## 6. Calculators and widgets

Generic calculator (inputs → formulas); use it wherever the chapter estimates something:
```html
<calc title="URL shortener: storage">{"inputs":[{"id":"writes","label":"New URLs per day","value":100000000},
 {"id":"years","label":"Years kept","value":10},{"id":"size","label":"Bytes per record","value":100}],
 "outputs":[{"id":"n","label":"Records","expr":"writes*365*years","fmt":"si","show":"writes × 365 × years"},
 {"label":"Storage","expr":"n*size","fmt":"bytes"}],"note":"Optional footnote."}</calc>
```
- The body is strict JSON on as many lines as you like. Input `value` must be a number.
- `expr`: numbers, input ids, earlier output ids, `+ - * / % ^`, parentheses, comparisons, and
  `min max ceil floor round log2 log10 ln sqrt pow abs pick(cond,a,b)`.
- `fmt`: `int` (1,234,567), `num`, `si` (365 billion), `bytes` (decimal KB/MB/GB/TB), `pct` (value is
  already in percent), `dur` (value in seconds → "8.76 hours"), `usd`. Optional `unit`, `show` (the
  formula in words), `hint` on inputs.
- `python3 tools/build.py --check chNN` prints each calculator's default results: compare with your text.

Ready-made interactive widgets (`<widget name="…"/>` at block level): `token-bucket`, `leaky-bucket`,
`window-counter` (ch4) · `hash-ring` (ch5: load spread and % keys moved vs mod-N, with virtual nodes) ·
`quorum` (N/W/R explorer), `vector-clock` (compare two clocks; presets D1–D5 from Figure 6-9),
`bloom` (ch6) · `snowflake` (decode/generate 64-bit IDs) (ch7) · `base62` (ch8) ·
`trie` (prefix → cached top-k) (ch13) · `delta-sync` (fixed-size vs content-defined blocks) (ch15).
Use the ones listed for your chapter; you may reuse others where they genuinely help.

## 7. Chapter shape and minimums

Follow the book's order (for design chapters: Step 1 scope → Step 2 high-level → Step 3 deep dive →
Step 4 wrap-up), split into 8–16 topic cards. Typical topic body, as in ch04:
"In one sentence" → analogy → how it works (steps / diagram) → tiny example → pros/cons or table →
real world → "In the interview, say". Not every topic needs every part; vary it.

| Item | Minimum | Notes |
| --- | --- | --- |
| Scope topic (`scope`) | 1 where the book has a dialogue | every Q&A pair, `fork:` lines, requirements, estimates |
| What-if topic (`whatif`) | 1 with ≥ 3 `<whatif>` (aim 4–6) | each fork: what changes, costs, when to choose |
| Wrap-up topic (`wrap`) | 1 | every "additional talking point" the book lists |
| Figures | all informative ones | recreated; numbered like the book |
| Quiz `@q` | ≥ 12 (≥ 4 with `at=`) | ≥ 3 types; include ≥ 2 `scenario`, ≥ 1 `calc` where numbers exist, ≥ 1 `factcheck` if errata exist |
| Drills `@drill` | ≥ 2 (≥ 3 if the chapter has estimates) | reproduce the book's estimates step by step, corrected |
| Cards `@card` | ≥ 5 | follow-ups that go beyond the book: failure modes, scale ×10, cost, migration, debugging |
| `@compare` | 1 | the chapter's main alternatives side by side |
| `@remember` | 6–8 | |
| `@glossary` | ≥ 8 | terms introduced in this chapter |
| `@sources` | ≥ 4 | primary sources (papers, RFCs, vendor docs, engineering blogs), URLs you checked |
| `@errata` | as found | all Must-fix items from FACTS.md |

Length: roughly 5,000–8,000 words of topic text for a design chapter (ch04 is ~5,300).

## 8. Voice: do and don't

- Do: "Two requests read 3, both write 4. One increment just vanished." Don't: "A race condition may
  potentially occur under concurrent access patterns."
- Do: lead with the point, then the reason. Short sentences. Second person ("you").
- Do: one fresh analogy per topic at most; make it carry the mechanism, not just decorate.
- Do: numbers with units, and what they imply ("3 GB: fits on one Redis node").
- Don't: filler ("it is important to note"), hype ("blazingly fast"), em-dash chains, emoji outside the
  callout titles, or "simply/just/obviously".
- Don't: contradict the book silently. If you teach something different, that's an errata note.
- Mark your additions honestly: phrases like "the book stops here; in practice…" keep it clear what
  is the book's content and what is extra depth.
