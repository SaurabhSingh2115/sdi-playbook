#!/usr/bin/env bash
# Build, then run the in-browser self-test in headless Chrome and print its report.
# Uses a throwaway Chrome profile so it never touches your real browser data.
set -u
cd "$(dirname "$0")/.."
python3 tools/build.py --selftest --quiet | tail -n 4
PROFILE="$(mktemp -d /tmp/sdi-chrome-XXXXXX)"
google-chrome --headless=new --no-sandbox --disable-gpu --user-data-dir="$PROFILE" --virtual-time-budget=120000 \
  --dump-dom "file://$PWD/out/selftest.html" 2>/dev/null > out/selftest_dom.html
rm -rf "$PROFILE"
python3 - <<'EOF'
import html, re
d = open("out/selftest_dom.html", encoding="utf-8", errors="replace").read()
m = re.search(r'<pre id="selftest">([\s\S]*?)</pre>', d)
print(html.unescape(m.group(1)) if m else "SELFTEST DID NOT FINISH (no report found in DOM; %d bytes dumped)" % len(d))
EOF
