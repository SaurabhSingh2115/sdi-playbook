#!/usr/bin/env python3
"""Coverage / quality audit across chapters (lead-author tool).

    python3 tools/audit.py            # one summary block per chapter
    python3 tools/audit.py --errata   # full errata ledger as text
    python3 tools/audit.py --whatif   # all what-if titles
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXPECT = {  # chapter: (last figure number, last table number)
    1: (23, 0), 2: (1, 3), 3: (4, 0), 4: (16, 0), 5: (15, 2), 6: (21, 0), 7: (7, 0), 8: (8, 4), 9: (10, 0), 10: (14, 0),
    11: (8, 0), 12: (19, 0), 13: (15, 4), 14: (28, 0), 15: (15, 0), 16: (0, 0)}
MUST = {  # chapter: [(label, regex that must appear in the chapter source)]
    1: [("cache-aside fix", r"cache-aside")],
    4: [("70% fix", r"70%"), ("Retry-After", r"Retry-After"), ("5 vs 7", r"Figure 4-11")],
    6: [("W+R>N not linearizable", r"lineariz"), ("Bloom filter in memory", r"[Bb]loom[^.]{0,200}memory|memory[^.]{0,200}[Bb]loom")],
    8: [("36.5 TB", r"36\.5 TB")],
    10: [("/sms/send email path", r"sms/send")],
    12: [("bigint", r"bitint")],
    13: [("tr vs be", r"“tr”|\"tr\"|<code>tr</code>|&quot;tr&quot;|'tr'"), ("MapReduce is batch", r"MapReduce[^.]{0,200}batch|batch[^.]{0,200}MapReduce")],
    14: [("lower latency", r"lower latency|lower-latency")],
    15: [("TLS", r"TLS")],
}


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    for path in sorted(glob.glob(os.path.join(ROOT, "chapters", "ch[0-9][0-9].txt"))):
        n = int(os.path.basename(path)[2:4])
        s = open(path, encoding="utf-8").read()
        if mode == "--errata":
            for m in re.finditer(r"^@errata (\S+) \| (.*)\n((?:(?!^@).*\n?)*)", s, re.M):
                print("\n[%s] %s\n%s" % (m.group(1), m.group(2), m.group(3).strip()))
            continue
        if mode == "--whatif":
            print("\nch%02d" % n)
            for m in re.finditer(r'<whatif title="([^"]*)" taken="([^"]*)" other="([^"]*)"', s):
                print("  - %s\n      taken: %s | other: %s" % m.groups())
            continue
        book = open(os.path.join(ROOT, "book", "ch%02d.txt" % n), encoding="utf-8").read() if n else ""
        figs = {int(x) for x in re.findall(r"Figure %d-(\d+)" % n, s)}
        tabs = {int(x) for x in re.findall(r"Table %d-(\d+)" % n, s)}
        ef, et = EXPECT.get(n, (0, 0))
        miss_f = [i for i in range(1, ef + 1) if i not in figs]
        miss_t = [i for i in range(1, et + 1) if i not in tabs]
        topics = re.findall(r"^@topic (\S+) \| (\w+) \| ([^|\n]+)(.*)$", s, re.M)
        qs = re.findall(r"^@q (\S+) \| (\w+)(.*)$", s, re.M)
        opts_pos, longest = [], 0
        for m in re.finditer(r"^@q .*\n((?:(?!^@).*\n?)*)", s, re.M):
            opts = re.findall(r"^([-*]) (.*?) :: ", m.group(1), re.M)
            if not opts:
                continue
            idx = [i for i, (k, _) in enumerate(opts) if k == "*"]
            if idx:
                opts_pos.append(idx[0])
                if len(opts[idx[0]][1]) == max(len(t) for _, t in opts):
                    longest += 1
        words = len(re.sub(r"<[^>]+>", " ", s).split())
        cand = len(re.findall(r"^Candidate:", book, re.M))
        dlg_c = len(re.findall(r"^C: ", s, re.M))
        print("\n=== ch%02d  %d bytes, ~%d words ===" % (n, len(s), words))
        print("  topics %d (%s) | diagrams %d | tables %d | calcs %d | widgets %s" % (
            len(topics), ", ".join("%s:%d" % (k, sum(1 for t in topics if k in t[3])) for k in ("scope", "whatif", "wrap")),
            s.count("<diagram"), s.count("<table"), s.count("<calc"), re.findall(r'<widget name="([^"]+)"', s)))
        print("  figures referenced %d/%d%s | tables %d/%d%s" % (len([f for f in figs if f <= ef]), ef, (" MISSING " + str(miss_f)) if miss_f else "",
                                                               len([t for t in tabs if t <= et]), et, (" MISSING " + str(miss_t)) if miss_t else ""))
        print("  dialogue: book has %d candidate turns, chapter has %d 'C:' lines, %d fork lines, %d <whatif>" % (cand, dlg_c, len(re.findall(r"^fork: ", s, re.M)), s.count("<whatif ")))
        types = {}
        for _, t, _ in qs:
            types[t] = types.get(t, 0) + 1
        print("  quiz %d %s inline %d | correct-option positions %s | correct is longest in %d/%d" % (
            len(qs), types, sum(1 for q in qs if "at=" in q[2]), [opts_pos.count(i) for i in range(5)], longest, len(opts_pos)))
        print("  drills %d | cards %d | errata %d | glossary %d | sources %d" % (
            len(re.findall(r"^@drill ", s, re.M)), len(re.findall(r"^@card ", s, re.M)), len(re.findall(r"^@errata ", s, re.M)),
            len(re.findall(r" :: ", s.split("@glossary")[1].split("\n@")[0])) if "@glossary" in s else 0,
            len([l for l in (s.split("@sources")[1].split("\n@")[0].split("\n") if "@sources" in s else []) if l.strip()])))
        for label, rx in MUST.get(n, []):
            print("  must-fix %-28s %s" % (label, "ok" if re.search(rx, s) else "*** NOT FOUND ***"))
        for e in re.findall(r"^@errata (\S+) \| (.*)$", s, re.M):
            print("    errata %s: %s" % e)


if __name__ == "__main__":
    main()
