#!/usr/bin/env bash
# Visual QA: screenshot the built playbook in a given UI state.
#   tools/mkdemo.sh <demo> <out.png> [width] [height] [extra-query]
#   demo = quiz | wrong | drill | card | mock | mockresult | nav | qcheck | weak
#   extra-query e.g. "theme=dark" or "only=ch04-token&ch=ch04"
set -u
cd "$(dirname "$0")/.."
python3 - <<'EOF'
html = open("dist/sdi_playbook.html", encoding="utf-8").read()
js = open("tools/demo.js", encoding="utf-8").read()
i = html.rindex("</body>")
open("out/demo.html", "w", encoding="utf-8").write(html[:i] + "<script>" + js + "</script>" + html[i:])
EOF
demo="$1"; out="${2:-out/demo.png}"; w="${3:-1280}"; h="${4:-1500}"; extra="${5:-}"
q="?demo=$demo"; [ -n "$extra" ] && q="$q&$extra"
route="#/home"; case "$demo" in qcheck) route="#/ch/${CH:-ch04}";; esac
PROFILE="$(mktemp -d /tmp/sdi-chrome-XXXXXX)"
google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --user-data-dir="$PROFILE" --window-size="$w","$h" \
  --virtual-time-budget=5000 --screenshot="$out" "file://$PWD/out/demo.html$q$route" >/dev/null 2>&1
rm -rf "$PROFILE"
echo "wrote $out"
