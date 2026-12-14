# System Design Interview: interactive study playbook

A single self-contained HTML study playbook for *System Design Interview: An Insider's Guide* (2nd edition, Alex Xu).

**Open `dist/sdi_playbook.html` in a browser.** No server, no network: everything (styles, scripts, diagrams) is inlined.
Progress is stored in that browser's `localStorage`; use Export/Import on the home page to move it.

## Layout

| Path | What it is |
| --- | --- |
| `dist/sdi_playbook.html` | The deliverable. |
| `chapters/chNN.txt` | Chapter sources (one per book chapter; `ch00` is the orientation chapter). Format: `AUTHORING.md`. |
| `src/` | `shell.html` (page skeleton), `app.css`, `app.js` (navigation, progress, quizzes, mock test), `widgets.js` (calculators and interactive widgets). |
| `tools/build.py` | Builds `dist/` from `chapters/` + `src/`. `--check chNN` validates one chapter. |
| `tools/diagrams.py` | Tiny diagram DSL → inline SVG (flow, seq, ring, tree, bits, buckets). |
| `tools/selftest.sh` | Runs every view, widget, quiz and the mock test in headless Chrome and reports JS errors. |
| `tools/shot.sh`, `tools/mkdemo.sh` | Screenshot helpers for visual checks. |
| `tools/audit.py` | Coverage audit: figures/tables per chapter, must-fix errata, quiz statistics. `--errata` prints the ledger. |
| `research/` | Fact-check evidence (`FACTS.md`, link checks for Chapter 16). |
| `.github/workflows/pages.yml` | Automatically rebuilds and deploys to GitHub Pages on every push to `main`. |

## Rebuild locally

```sh
python3 tools/build.py          # writes dist/sdi_playbook.html
tools/selftest.sh               # build + headless self-test
```
Python 3 standard library only; the self-test and screenshots need `google-chrome`.

## Deploy & Edit on GitHub Pages

1. Enable **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Any push to `main` (including edits to `chapters/chNN.txt` or `src/` directly in GitHub's web editor) triggers `.github/workflows/pages.yml`, which runs `python3 tools/build.py` and publishes the updated playbook to GitHub Pages automatically.
