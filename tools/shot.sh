#!/usr/bin/env bash
# Screenshot helpers (headless Chrome, throwaway profile).
#   tools/shot.sh figs ch04            -> out/ch04_figs_1.png … (just the chapter's diagrams, 3 per image)
#   tools/shot.sh page '#/ch/ch04/ch04-token' out/x.png [width] [height] [dark]
#        -> screenshot of the built playbook at that route (run python3 tools/build.py first).
#           Use routes without a topic id: scrolled pages come out blank in headless screenshots.
#   tools/shot.sh topic ch04 ch04-swc out/x.png [width] [height] [dark]
#        -> screenshot of ONE topic card of a chapter (after the chapter header)
set -u
cd "$(dirname "$0")/.."
PROFILE="$(mktemp -d /tmp/sdi-chrome-XXXXXX)"
chrome() { google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --user-data-dir="$PROFILE" "$@" 2>/dev/null; }
case "${1:-}" in
  figs)
    ch="$2"
    rm -f out/"$ch"_figs_*.html out/"$ch"_figs_*.png
    python3 tools/build.py --figs "$ch" | tail -n 12
    for f in out/"$ch"_figs_*.html; do
      [ -e "$f" ] || continue
      chrome --window-size=1000,1500 --screenshot="${f%.html}.png" "file://$PWD/$f" >/dev/null
      echo "wrote ${f%.html}.png"
    done ;;
  page)
    route="$2"; out="${3:-out/page.png}"; w="${4:-1280}"; h="${5:-1600}"
    q=""; [ "${6:-}" = "dark" ] && q="?theme=dark"
    chrome --window-size="$w","$h" --virtual-time-budget=4000 --screenshot="$out" "file://$PWD/dist/sdi_playbook.html$q$route" >/dev/null
    echo "wrote $out" ;;
  topic)
    ch="$2"; topic="$3"; out="${4:-out/topic.png}"; w="${5:-1100}"; h="${6:-1800}"
    q="?only=$topic"; [ "${7:-}" = "dark" ] && q="$q&theme=dark"
    chrome --window-size="$w","$h" --virtual-time-budget=4000 --screenshot="$out" "file://$PWD/dist/sdi_playbook.html$q#/ch/$ch" >/dev/null
    echo "wrote $out" ;;
  *) echo "usage: tools/shot.sh figs chNN | page '#/route' out.png [w] [h] [dark]"; exit 2 ;;
esac
rm -rf "$PROFILE"
