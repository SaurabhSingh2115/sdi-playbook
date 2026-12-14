#!/usr/bin/env python3
"""Build the System Design Interview playbook.

    python3 tools/build.py                 # build dist/sdi_playbook.html from every chapters/ch*.txt
    python3 tools/build.py --check ch04    # validate one chapter (stats, calculator results, errors, warnings)
    python3 tools/build.py --figs ch04     # write out/ch04_figs_N.html pages with just that chapter's diagrams
    python3 tools/build.py --selftest      # also write out/selftest.html (runs every view + widget, reports JS errors)

Chapter source format: see AUTHORING.md. Standard library only.
"""
import argparse
import ast
import datetime
import glob
import html
import json
import math
import os
import re
import sys
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import diagrams  # noqa: E402

DIRECTIVES = {"chapter", "topic", "compare", "drill", "step", "answer", "card", "q", "errata", "remember", "glossary", "sources"}
LEVELS = {"must", "good", "background"}
KINDS = {"core", "scope", "whatif", "wrap", "errata"}
QTYPES = {"concept", "tradeoff", "scenario", "calc", "factcheck"}
WIDGETS = {"token-bucket", "leaky-bucket", "window-counter", "hash-ring", "quorum", "vector-clock", "snowflake",
           "base62", "trie", "bloom", "delta-sync"}
VOID = {"br", "hr", "img", "input", "meta", "link", "col", "wbr", "source", "area", "base", "embed", "param", "track"}
FORBIDDEN = {"script", "style", "iframe", "img", "link", "object", "embed", "video", "audio", "form"}
BLOCKS = {"ul", "ol", "div", "table", "pre", "p", "h3", "h4", "h5", "figure", "details", "blockquote", "section",
          "diagram", "calc", "widget", "dialogue", "whatif", "proscons"}
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def part_for(num):
    if not num:
        return "Start here"
    if num <= 3:
        return "Part 1 · Foundations"
    if num <= 7:
        return "Part 2 · Building blocks"
    if num <= 15:
        return "Part 3 · Classic designs"
    return "Part 4 · Keep learning"


def esc(s):
    return html.escape(str(s), quote=True)


def strip_tags(h):
    h = re.sub(r"<svg[\s\S]*?</svg>", " ", h)
    h = re.sub(r"<diagram[\s\S]*?</diagram>", " ", h)
    h = re.sub(r"<calc[\s\S]*?</calc>", " ", h)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h))).strip()


# ---------------------------------------------------------------------------------------------
# calculator expressions (same grammar as src/widgets.js): numbers, names, + - * / % ^, comparisons, f(x, y)
# ---------------------------------------------------------------------------------------------
def _pick(c, a, b):
    return a if c else b


CALC_FUNCS = {
    "min": min, "max": max, "ceil": math.ceil, "floor": math.floor, "round": lambda x: math.floor(x + 0.5),
    "log2": math.log2, "log10": math.log10, "ln": math.log, "sqrt": math.sqrt, "pow": math.pow, "abs": abs, "pick": _pick,
}


def calc_eval(expr, env):
    tree = ast.parse(expr.replace("^", "**").strip(), mode="eval")

    def ev(nd):
        if isinstance(nd, ast.Expression):
            return ev(nd.body)
        if isinstance(nd, ast.Constant) and isinstance(nd.value, (int, float)) and not isinstance(nd.value, bool):
            return float(nd.value)
        if isinstance(nd, ast.Name):
            if nd.id in env:
                return env[nd.id]
            raise ValueError("unknown name '%s'" % nd.id)
        if isinstance(nd, ast.BinOp):
            a, b = ev(nd.left), ev(nd.right)
            if isinstance(nd.op, ast.Add):
                return a + b
            if isinstance(nd.op, ast.Sub):
                return a - b
            if isinstance(nd.op, ast.Mult):
                return a * b
            if isinstance(nd.op, ast.Div):
                return a / b
            if isinstance(nd.op, ast.Mod):
                return math.fmod(a, b)
            if isinstance(nd.op, ast.Pow):
                return a ** b
        if isinstance(nd, ast.UnaryOp):
            if isinstance(nd.op, ast.USub):
                return -ev(nd.operand)
            if isinstance(nd.op, ast.UAdd):
                return ev(nd.operand)
        if isinstance(nd, ast.Compare) and len(nd.ops) == 1:
            a, b, op = ev(nd.left), ev(nd.comparators[0]), nd.ops[0]
            table = {ast.Lt: a < b, ast.Gt: a > b, ast.LtE: a <= b, ast.GtE: a >= b, ast.Eq: a == b, ast.NotEq: a != b}
            for k, v in table.items():
                if isinstance(op, k):
                    return 1.0 if v else 0.0
        if isinstance(nd, ast.Call) and isinstance(nd.func, ast.Name) and nd.func.id in CALC_FUNCS and not nd.keywords:
            return float(CALC_FUNCS[nd.func.id](*[ev(a) for a in nd.args]))
        raise ValueError("unsupported syntax in '%s'" % expr)

    return ev(tree)


def check_calc(cfg, where, R):
    """Validate a calculator config; return a one-line summary of its default results."""
    if not isinstance(cfg, dict) or not isinstance(cfg.get("inputs"), list) or not isinstance(cfg.get("outputs"), list):
        R.err(where, "calc JSON needs \"inputs\": [...] and \"outputs\": [...]")
        return ""
    env, outs = {}, []
    for i in cfg["inputs"]:
        if not isinstance(i, dict) or not re.match(r"^[A-Za-z_]\w*$", str(i.get("id", ""))) or not i.get("label"):
            R.err(where, "calc input needs id (identifier) and label: %r" % (i,))
            continue
        if not isinstance(i.get("value"), (int, float)):
            R.err(where, "calc input '%s' needs a numeric value" % i["id"])
            continue
        env[i["id"]] = float(i["value"])
    for o in cfg["outputs"]:
        if not isinstance(o, dict) or not o.get("label") or not o.get("expr"):
            R.err(where, "calc output needs label and expr: %r" % (o,))
            continue
        if o.get("fmt", "num") not in ("int", "num", "si", "bytes", "pct", "dur", "usd"):
            R.err(where, "calc output '%s': unknown fmt '%s'" % (o["label"], o.get("fmt")))
        try:
            v = calc_eval(str(o["expr"]), env)
        except Exception as e:  # noqa
            R.err(where, "calc output '%s': %s" % (o["label"], e))
            continue
        if o.get("id"):
            env[o["id"]] = v
        outs.append("%s = %.6g%s" % (strip_tags(o["label"]), v, (" " + o["unit"]) if o.get("unit") else ""))
    return "; ".join(outs)


# ---------------------------------------------------------------------------------------------
# reporting
# ---------------------------------------------------------------------------------------------
class Report:
    def __init__(self):
        self.errors, self.warnings, self.calcs = [], [], []

    def err(self, where, msg):
        self.errors.append("%s: %s" % (where, msg))

    def warn(self, where, msg):
        self.warnings.append("%s: %s" % (where, msg))


# ---------------------------------------------------------------------------------------------
# HTML fragment validation
# ---------------------------------------------------------------------------------------------
class Checker(HTMLParser):
    def __init__(self, where, R, line0):
        super().__init__(convert_charrefs=True)
        self.where, self.R, self.line0 = where, R, line0
        self.stack = []

    def _at(self):
        return "%s (line %d)" % (self.where, self.line0 + self.getpos()[0] - 1)

    def handle_starttag(self, tag, attrs):
        if tag in FORBIDDEN:
            self.R.err(self._at(), "<%s> is not allowed (the playbook must stay self-contained)" % tag)
        for k, v in attrs:
            if k.startswith("on"):
                self.R.err(self._at(), "inline event handler %s= is not allowed" % k)
            if k == "href" and v and v.strip().lower().startswith("javascript:"):
                self.R.err(self._at(), "javascript: links are not allowed")
            if k == "style" and v and "url(" in v:
                self.R.err(self._at(), "url() in inline styles is not allowed")
        if tag in BLOCKS and any(t == "p" for t, _ in self.stack):
            self.R.err(self._at(), "block element <%s> inside an open <p> (close the paragraph first)" % tag)
        if tag not in VOID:
            self.stack.append((tag, self.line0 + self.getpos()[0] - 1))

    def handle_startendtag(self, tag, attrs):
        if tag in FORBIDDEN:
            self.R.err(self._at(), "<%s> is not allowed" % tag)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack:
            self.R.err(self._at(), "unexpected closing </%s>" % tag)
            return
        if self.stack[-1][0] == tag:
            self.stack.pop()
            return
        names = [t for t, _ in self.stack]
        if tag in names:
            while self.stack and self.stack[-1][0] != tag:
                t, ln = self.stack.pop()
                self.R.err(self._at(), "<%s> opened on line %d is never closed (found </%s> first)" % (t, ln, tag))
            self.stack.pop()
        else:
            self.R.err(self._at(), "closing </%s> has no matching opening tag" % tag)

    def finish(self):
        self.close()
        for t, ln in self.stack:
            self.R.err("%s (line %d)" % (self.where, ln), "<%s> is never closed" % t)


def check_html(fragment, where, R, line0=1):
    probe = re.sub(r"(<diagram\b[^>]*>)([\s\S]*?)(</diagram>)", lambda m: m.group(1) + "\n" * m.group(2).count("\n") + m.group(3), fragment)
    probe = re.sub(r"(<calc\b[^>]*>)([\s\S]*?)(</calc>)", lambda m: m.group(1) + "\n" * m.group(2).count("\n") + m.group(3), probe)
    c = Checker(where, R, line0)
    try:
        c.feed(probe)
        c.finish()
    except Exception as e:  # noqa
        R.err(where, "HTML could not be parsed: %r" % (e,))


# ---------------------------------------------------------------------------------------------
# shorthand expansion
# ---------------------------------------------------------------------------------------------
ATTR_RE = re.compile(r'([a-zA-Z_][\w-]*)\s*=\s*"([^"]*)"')


def errata_html(e, anchor=False):
    src = " · ".join(('<a href="%s" target="_blank" rel="noopener">%s</a>' % (esc(u), esc(t))) if u else esc(t) for t, u in e["src"])
    return ('<div class="errata"%s><div class="eh"><span aria-hidden="true">🔎</span> Errata / fact-check <span class="et">— %s</span></div>'
            '<div class="eb"><div class="said"><span class="lbl">The book says</span>%s</div>'
            '<div class="truth"><span class="lbl">What\'s actually true</span>%s</div></div>%s</div>') % (
        ' id="e-%s"' % e["id"] if anchor else "", e["title"], e["book"], e["truth"],
        '<div class="es">Checked against: %s</div>' % src if src else "")


def expand_dialogue(m):
    out, cur = [], None
    for line in m.group(1).split("\n"):
        s = line.strip()
        mm = re.match(r"^(C|I|fork|note)\s*:\s*(.*)$", s)
        if mm:
            cur = [mm.group(1), mm.group(2)]
            out.append(cur)
        elif s and cur:
            cur[1] += " " + s
    parts = []
    for who, text in out:
        if who == "C":
            parts.append('<p class="cand"><b>Candidate</b> %s</p>' % text)
        elif who == "I":
            parts.append('<p class="intv"><b>Interviewer</b> %s</p>' % text)
        else:
            parts.append('<p class="fork">%s</p>' % text)
    return '<div class="dialogue">%s</div>' % "".join(parts)


def expand_proscons(m):
    attrs = dict(ATTR_RE.findall(m.group(1)))
    pros, cons, cur = [], [], None
    for line in m.group(2).split("\n"):
        s = line.strip()
        if s.startswith("+ "):
            cur = pros
            cur.append(s[2:])
        elif s.startswith("- "):
            cur = cons
            cur.append(s[2:])
        elif s and cur is not None:
            cur[-1] += " " + s
    def lst(items):
        return "<ul>%s</ul>" % "".join("<li>%s</li>" % i for i in items)
    return '<div class="pc"><div class="pros"><h5>%s</h5>%s</div><div class="cons"><h5>%s</h5>%s</div></div>' % (
        attrs.get("pros", "Pros"), lst(pros), attrs.get("cons", "Cons"), lst(cons))


def process_html(src, where, R, ctx, line0=1):
    """Expand shorthands, diagrams, calculators and widgets in an HTML fragment. ctx: dict(errata=…, topic=…, whatifs=[…], stats=…)."""
    if not src.strip():
        return ""
    check_html(src, where, R, line0)
    h = src

    def errata_ref(m):
        e = ctx["errata"].get(m.group(1))
        if not e:
            R.err(where, "{{errata:%s}} refers to an @errata that does not exist in this chapter" % m.group(1))
            return ""
        ctx["errata_used"].add(m.group(1))
        return errata_html(e)

    h = re.sub(r"\{\{errata:([a-z0-9-]+)\}\}", errata_ref, h)
    h = re.sub(r"<dialogue>([\s\S]*?)</dialogue>", expand_dialogue, h)
    h = re.sub(r"<proscons\b([^>]*)>([\s\S]*?)</proscons>", expand_proscons, h)

    def whatif(m):
        a = dict(ATTR_RE.findall(m.group(1)))
        for k in ("title", "taken", "other"):
            if not a.get(k):
                R.err(where, "<whatif> needs title=, taken= and other= attributes (missing %s)" % k)
        ctx["whatifs"].append({"title": html.unescape(a.get("title", "")), "topic": ctx.get("topic", ""), "taken": html.unescape(re.sub(r"<[^>]+>", "", a.get("taken", "")))})
        return ('<div class="whatif"><div class="wh"><h4>%s</h4><span class="badge whatif">Road not taken</span></div>'
                '<div class="roads"><div class="road taken"><span class="lbl">The book\'s interviewer said</span>%s</div>'
                '<div class="road other"><span class="lbl">What if they had said</span>%s</div></div>'
                '<div class="wb">%s</div></div>') % (a.get("title", ""), a.get("taken", ""), a.get("other", ""), m.group(2))

    h = re.sub(r"<whatif\b([^>]*)>([\s\S]*?)</whatif>", whatif, h)

    def calc(m):
        a = dict(ATTR_RE.findall(m.group(1)))
        try:
            cfg = json.loads(html.unescape(m.group(2)))
        except Exception as e:  # noqa
            R.err(where, "<calc> body is not valid JSON: %s" % e)
            return ""
        title = a.get("title", "Calculator")
        res = check_calc(cfg, where + " calc '%s'" % title, R)
        R.calcs.append("%s · %s → %s" % (where, title, res))
        ctx["stats"]["calcs"] += 1
        return '<div class="calc" data-title="%s" data-calc="%s"></div>' % (esc(html.unescape(title)), esc(json.dumps(cfg, ensure_ascii=False, separators=(",", ":"))))

    h = re.sub(r"<calc\b([^>]*)>([\s\S]*?)</calc>", calc, h)

    def widget(m):
        a = dict(ATTR_RE.findall(m.group(1)))
        name = a.pop("name", "")
        if name not in WIDGETS:
            R.err(where, "<widget name=\"%s\"> is unknown (available: %s)" % (name, ", ".join(sorted(WIDGETS))))
            return ""
        ctx["stats"]["widgets"] += 1
        extra = "".join(' data-%s="%s"' % (k, esc(html.unescape(v))) for k, v in a.items())
        return '<div class="widget" data-widget="%s"%s></div>' % (name, extra)

    h = re.sub(r"<widget\b([^>]*?)/?>(?:\s*</widget>)?", widget, h)

    h, errs, cnt = diagrams.replace_diagrams(h, where)
    for e in errs:
        R.err(where, e)
    ctx["stats"]["diagrams"] += cnt

    if "<table" in h:
        h = re.sub(r"<table\b", '<div class="tw" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table', h)
        h = h.replace("</table>", "</table></div>")
        ctx["stats"]["tables"] += h.count("</table>")

    def ext(m):
        tag = m.group(0)
        return tag if "target=" in tag else tag[:-1] + ' target="_blank" rel="noopener">'

    h = re.sub(r'<a\b[^>]*\bhref="https?://[^"]*"[^>]*>', ext, h)
    for m in re.finditer(r'href="#/ch/(ch\d\d)(?:/([a-z0-9-]+))?"', h):
        ctx["links"].append((where, m.group(1), m.group(2)))
    for bad in ("<diagram", "<calc", "<widget", "<whatif", "<dialogue", "<proscons", "{{"):
        if bad in h:
            R.err(where, "left-over '%s' after processing (malformed shorthand?)" % bad)
    return h.strip()


def as_block(h):
    """Wrap bare text in a paragraph."""
    s = h.strip()
    if not s:
        return ""
    return s if re.match(r"^<(p|ul|ol|div|table|pre|h4|h5|figure|details|blockquote)\b", s) else "<p>%s</p>" % s


# ---------------------------------------------------------------------------------------------
# chapter parser
# ---------------------------------------------------------------------------------------------
def split_blocks(text, where, R):
    blocks, cur = [], None
    for i, line in enumerate(text.replace("\r\n", "\n").split("\n"), 1):
        m = re.match(r"^@([a-z]+)\b[ \t]*(.*)$", line)
        if m and m.group(1) in DIRECTIVES:
            cur = {"name": m.group(1), "arg": m.group(2).strip(), "lines": [], "line": i}
            blocks.append(cur)
            continue
        if m and not line.startswith("@@"):
            R.err("%s line %d" % (where, i), "unknown directive @%s (write @@ for a literal @ at the start of a line)" % m.group(1))
        if line.startswith("@@"):
            line = line[1:]
        if cur is None:
            if line.strip():
                R.err("%s line %d" % (where, i), "text before the first @directive")
        else:
            cur["lines"].append(line)
    return blocks


def fields(arg):
    return [f.strip() for f in arg.split(" | ")]


def parse_chapter(path, R):
    name = os.path.basename(path)
    blocks = split_blocks(open(path, encoding="utf-8").read(), name, R)
    ch = {"id": "", "num": 0, "part": "", "title": "", "nav": "", "pages": "", "minutes": 0, "summary": "", "topics": [],
          "compare": None, "drills": [], "cards": [], "remember": [], "sources": [], "errata": [], "whatifs": []}
    quiz, glossary = [], []
    stats = {"diagrams": 0, "calcs": 0, "widgets": 0, "tables": 0, "words": 0}
    ctx = {"errata": {}, "errata_used": set(), "whatifs": ch["whatifs"], "stats": stats, "links": [], "topic": ""}
    ids = set()

    def body(b):
        return "\n".join(b["lines"]).strip("\n")

    def w(b, extra=""):
        return "%s line %d %s" % (name, b["line"], extra)

    def claim(b, id_):
        if not ID_RE.match(id_ or ""):
            R.err(w(b), "id '%s' must be lower-case letters, digits and dashes" % id_)
        elif ch["id"] and not id_.startswith(ch["id"] + "-"):
            R.err(w(b), "id '%s' must start with '%s-'" % (id_, ch["id"]))
        if id_ in ids:
            R.err(w(b), "duplicate id '%s'" % id_)
        ids.add(id_)

    # pass 1: chapter header + errata (so {{errata:…}} can be resolved anywhere)
    for b in blocks:
        if b["name"] == "chapter":
            key = None
            for line in b["lines"]:
                m = re.match(r"^(id|num|title|nav|pages|minutes|summary|part)\s*:\s*(.*)$", line)
                if m:
                    key = m.group(1)
                    ch[key] = m.group(2).strip()
                elif line.strip() and key:
                    ch[key] = (str(ch[key]) + " " + line.strip()).strip()
            try:
                ch["num"] = int(ch["num"] or 0)
            except ValueError:
                R.err(w(b), "num must be a number")
                ch["num"] = 0
            try:
                ch["minutes"] = int(ch["minutes"] or 0)
            except ValueError:
                ch["minutes"] = 0
            ch["part"] = part_for(ch["num"])
            ch["title"] = html.unescape(ch["title"])
            ch["nav"] = html.unescape(ch["nav"]) or ch["title"]
            if not re.match(r"^ch\d\d$", ch["id"]):
                R.err(w(b), "chapter id must look like ch04")
            for k in ("title", "summary"):
                if not ch[k]:
                    R.err(w(b), "@chapter is missing '%s:'" % k)
    if not ch["id"]:
        R.err(name, "no @chapter block with an id")
        ch["id"] = os.path.splitext(name)[0]
    for b in blocks:
        if b["name"] != "errata":
            continue
        f = fields(b["arg"])
        if len(f) < 2:
            R.err(w(b), "@errata needs: @errata <id> | <title>")
            continue
        claim(b, f[0])
        e = {"id": f[0], "title": " | ".join(f[1:]), "book": "", "truth": "", "src": []}
        key = None
        for line in b["lines"]:
            m = re.match(r"^(book|truth|src)\s*:\s*(.*)$", line)
            if m:
                key = m.group(1)
                if key == "src":
                    t, _, u = m.group(2).partition(" :: ")
                    e["src"].append([html.unescape(t.strip()), u.strip()])
                else:
                    e[key] = m.group(2)
            elif key in ("book", "truth"):
                e[key] += "\n" + line
        for k in ("book", "truth"):
            if not e[k].strip():
                R.err(w(b), "@errata %s is missing '%s:'" % (f[0], k))
            e[k] = as_block(process_html(e[k], w(b, "errata %s %s" % (f[0], k)), R, ctx, b["line"] + 1))
        check_html(e["title"], w(b, "errata title"), R, b["line"])
        if not e["src"]:
            R.warn(w(b), "errata %s has no 'src: Title :: URL' line (cite what you checked it against)" % f[0])
        for t, u in e["src"]:
            if u and not re.match(r"^https?://", u):
                R.err(w(b), "errata source URL must start with http(s): %s" % u)
        ch["errata"].append(e)
        ctx["errata"][f[0]] = e

    # pass 2: everything else, in order
    last_drill = None
    for b in blocks:
        nm = b["name"]
        if nm in ("chapter", "errata"):
            continue
        if nm == "topic":
            f = fields(b["arg"])
            if len(f) < 3:
                R.err(w(b), "@topic needs: @topic <id> | <must|good|background> | <title> [| kind] [| nav=Short title]")
                continue
            claim(b, f[0])
            t = {"id": f[0], "level": f[1], "title": esc(html.unescape(f[2])), "kind": "core"}
            if f[1] not in LEVELS:
                R.err(w(b), "topic level must be one of %s" % ", ".join(sorted(LEVELS)))
            for extra in f[3:]:
                if extra in KINDS:
                    t["kind"] = extra
                elif extra.startswith("nav="):
                    t["nav"] = html.unescape(extra[4:].strip())
                elif extra:
                    R.err(w(b), "unknown @topic field '%s' (kinds: %s; or nav=Short title)" % (extra, ", ".join(sorted(KINDS))))
            if len(t.get("nav", html.unescape(f[2]))) > 34:
                R.warn(w(b), "topic %s: title is long for the chapter's jump bar; add ' | nav=Short name' (max ~28 chars)" % f[0])
            ctx["topic"] = f[0]
            t["html"] = process_html(body(b), w(b, "topic " + f[0]), R, ctx, b["line"] + 1)
            if len(strip_tags(body(b)).split()) < 40:
                R.warn(w(b), "topic %s is very short" % f[0])
            stats["words"] += len(strip_tags(body(b)).split())
            ch["topics"].append(t)
            ctx["topic"] = ""
        elif nm == "compare":
            rows = [[c.strip() for c in line.split(" | ")] for line in b["lines"] if line.strip()]
            if len(rows) < 2:
                R.err(w(b), "@compare needs a header row and at least one data row (cells separated by ' | ')")
                continue
            for r in rows[1:]:
                if len(r) != len(rows[0]):
                    R.err(w(b), "@compare row has %d cells, header has %d: %s" % (len(r), len(rows[0]), r[0]))
            for r in rows:
                for c in r:
                    check_html(c, w(b, "compare cell"), R, b["line"])
            ch["compare"] = {"title": html.unescape(b["arg"]) or "At a glance", "head": rows[0], "rows": rows[1:]}
        elif nm == "drill":
            f = fields(b["arg"])
            if len(f) < 2:
                R.err(w(b), "@drill needs: @drill <id> | <title>")
                continue
            claim(b, f[0])
            last_drill = {"id": f[0], "title": " | ".join(f[1:]), "prompt": as_block(process_html(body(b), w(b, "drill " + f[0]), R, ctx, b["line"] + 1)), "steps": [], "answer": ""}
            ch["drills"].append(last_drill)
        elif nm in ("step", "answer"):
            if last_drill is None:
                R.err(w(b), "@%s outside a @drill" % nm)
                continue
            hh = as_block(process_html(body(b), w(b, "drill " + last_drill["id"] + " " + nm), R, ctx, b["line"] + 1))
            if nm == "step":
                last_drill["steps"].append(hh)
            else:
                last_drill["answer"] = hh
        elif nm == "card":
            f = fields(b["arg"])
            if len(f) < 2:
                R.err(w(b), "@card needs: @card <id> | <question> [| tag]")
                continue
            claim(b, f[0])
            c = {"id": f[0], "q": f[1], "a": as_block(process_html(body(b), w(b, "card " + f[0]), R, ctx, b["line"] + 1))}
            check_html(c["q"], w(b, "card question"), R, b["line"])
            if len(f) > 2 and f[2]:
                c["tag"] = html.unescape(f[2])
            if len(strip_tags(c["a"]).split()) < 40:
                R.warn(w(b), "card %s answer is thin for a 'Staff-level' answer" % f[0])
            ch["cards"].append(c)
        elif nm == "q":
            f = fields(b["arg"])
            if len(f) < 2 or f[1] not in QTYPES:
                R.err(w(b), "@q needs: @q <id> | <%s> [| at=<topic-id>]" % "|".join(sorted(QTYPES)))
                continue
            claim(b, f[0])
            q = {"id": f[0], "ch": ch["id"], "type": f[1], "q": "", "options": []}
            for extra in f[2:]:
                if extra.startswith("at="):
                    q["at"] = extra[3:].strip()
                elif extra:
                    R.err(w(b), "unknown @q field '%s'" % extra)
            qlines, cur = [], None
            for line in b["lines"]:
                if re.match(r"^[-*] ", line):
                    cur = {"ok": line[0] == "*", "raw": line[2:]}
                    q["options"].append(cur)
                elif line.startswith("src:") and q["options"]:
                    q["src"] = line[4:].strip()
                    cur = None
                elif cur is not None:
                    if line.strip():
                        cur["raw"] += " " + line.strip()
                else:
                    qlines.append(line)
            q["q"] = process_html("\n".join(qlines).strip(), w(b, "question " + f[0]), R, ctx, b["line"] + 1)
            if not q["q"]:
                R.err(w(b), "question %s has no text" % f[0])
            for o in q["options"]:
                t, sep, why = o.pop("raw").partition(" :: ")
                o["t"], o["why"] = t.strip(), why.strip()
                if not sep or not o["why"]:
                    R.err(w(b), "question %s: every option needs ' :: explanation' (%s…)" % (f[0], t[:40]))
                check_html(o["t"], w(b, "option"), R, b["line"])
                check_html(o["why"], w(b, "option explanation"), R, b["line"])
            n_ok = sum(1 for o in q["options"] if o["ok"])
            if n_ok != 1:
                R.err(w(b), "question %s must have exactly one correct option marked with '* ' (found %d)" % (f[0], n_ok))
            if len(q["options"]) < 3:
                R.err(w(b), "question %s needs at least 3 options (4 preferred)" % f[0])
            quiz.append(q)
        elif nm == "remember":
            for line in b["lines"]:
                if line.startswith("- "):
                    ch["remember"].append(line[2:].strip())
                elif line.strip() and ch["remember"]:
                    ch["remember"][-1] += " " + line.strip()
            for r in ch["remember"]:
                check_html(r, w(b, "remember item"), R, b["line"])
        elif nm == "glossary":
            for line in b["lines"]:
                if " :: " in line:
                    t, _, d = line.partition(" :: ")
                    check_html(d, w(b, "glossary definition"), R, b["line"])
                    glossary.append([html.unescape(t.strip()), d.strip(), ch["id"]])
                elif line.strip() and glossary and glossary[-1][2] == ch["id"]:
                    glossary[-1][1] += " " + line.strip()
        elif nm == "sources":
            for line in b["lines"]:
                if not line.strip():
                    continue
                t, _, u = line.partition(" :: ")
                u = u.strip()
                if u and not re.match(r"^https?://", u):
                    R.err(w(b), "source URL must start with http(s): %s" % u)
                ch["sources"].append([html.unescape(t.strip()), u])

    # cross-checks inside the chapter
    tids = {t["id"] for t in ch["topics"]}
    for q in quiz:
        if q.get("at") and q["at"] not in tids:
            R.err(name, "question %s: at=%s is not a topic in this chapter" % (q["id"], q["at"]))
    for d in ch["drills"]:
        if not d["steps"] or not d["answer"]:
            R.err(name, "drill %s needs at least one @step and an @answer" % d["id"])
    for e in ch["errata"]:
        if e["id"] not in ctx["errata_used"]:
            R.warn(name, "errata %s is never shown inline; put {{errata:%s}} next to the corrected text" % (e["id"], e["id"]))
    if not ch["minutes"]:
        ch["minutes"] = max(5, int(round((stats["words"] / 190.0 + len(quiz) * 0.6 + len(ch["cards"]) * 1.0 + len(ch["drills"]) * 1.5) / 5.0)) * 5)
    if not ch["topics"]:
        R.err(name, "chapter has no @topic")
    n_whatif_topics = sum(1 for t in ch["topics"] if t["kind"] == "whatif")
    if ch["num"]:
        mins = [(n_whatif_topics >= 1, "a dedicated what-if topic (kind 'whatif')"), (len(ch["whatifs"]) >= 3, "at least 3 <whatif> blocks (has %d)" % len(ch["whatifs"])),
                (len(quiz) >= 10, "at least 10 quiz questions (has %d)" % len(quiz)), (sum(1 for q in quiz if q.get("at")) >= 3, "at least 3 inline quick checks (at=topic)"),
                (len({q["type"] for q in quiz}) >= 3, "at least 3 different question types"), (len(ch["drills"]) >= 2, "at least 2 drills (has %d)" % len(ch["drills"])),
                (len(ch["cards"]) >= 5, "at least 5 follow-up cards (has %d)" % len(ch["cards"])), (len(ch["remember"]) >= 5, "at least 5 remember items"),
                (sum(1 for g in glossary) >= 8, "at least 8 glossary terms"), (len(ch["sources"]) >= 3, "at least 3 sources"), (bool(ch["compare"]), "an @compare table")]
        for ok, what in mins:
            if not ok:
                R.warn(name, "chapter should have " + what)
    stats.update(topics=len(ch["topics"]), quiz=len(quiz), inline=sum(1 for q in quiz if q.get("at")), drills=len(ch["drills"]), cards=len(ch["cards"]),
                 errata=len(ch["errata"]), whatifs=len(ch["whatifs"]), glossary=len(glossary), remember=len(ch["remember"]), sources=len(ch["sources"]))
    return ch, quiz, glossary, stats, ctx["links"]


def stat_line(ch, s):
    return ("%s %-34s %2d topics · %2d diagrams · %2d tables · %2d calcs · %d widgets · %2d quiz (%d inline) · %d drills · %2d cards · %2d errata · %d what-ifs · %2d glossary · %5d words · ~%d min"
            % (ch["id"], ch["title"][:34], s["topics"], s["diagrams"], s["tables"], s["calcs"], s["widgets"], s["quiz"], s["inline"], s["drills"], s["cards"], s["errata"], s["whatifs"], s["glossary"], s["words"], ch["minutes"]))


def js_embed(obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return s.replace("</", "<\\/").replace("<!--", "<\\!--").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def read(rel):
    return open(os.path.join(ROOT, rel), encoding="utf-8").read()


def assemble(data, extra_js=""):
    shell = read("src/shell.html")
    parts = {"CSS": read("src/app.css"), "DATA": js_embed(data), "WIDGETS": read("src/widgets.js"), "APP": read("src/app.js") + ("\n" + extra_js if extra_js else "")}
    for k in ("CSS", "WIDGETS", "APP"):
        if "</script" in parts[k].lower() or "</style" in parts[k].lower():
            raise SystemExit("src %s contains a closing script/style tag" % k)
    return re.sub(r"/\*__(CSS|DATA|WIDGETS|APP)__\*/", lambda m: parts[m.group(1)], shell)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", metavar="CH", help="validate a single chapter (e.g. ch04) and print details")
    ap.add_argument("--figs", metavar="CH", help="write out/CH_figs_N.html with only that chapter's diagrams")
    ap.add_argument("--selftest", action="store_true", help="also write out/selftest.html")
    ap.add_argument("--out", default=os.path.join(ROOT, "dist", "sdi_playbook.html"))
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()

    R = Report()
    only = a.check or a.figs
    paths = sorted(glob.glob(os.path.join(ROOT, "chapters", "ch[0-9][0-9].txt")))
    if only:
        paths = [p for p in paths if os.path.basename(p) == only + ".txt"]
        if not paths:
            raise SystemExit("chapters/%s.txt not found" % only)
    lessons, quiz, glossary, links, lines = [], [], [], [], []
    for p in paths:
        ch, q, g, s, lk = parse_chapter(p, R)
        lessons.append(ch)
        quiz += q
        glossary += g
        links += lk
        lines.append(stat_line(ch, s))
    seen = {}
    for l in lessons:
        for kind, items in (("topic", l["topics"]), ("drill", l["drills"]), ("card", l["cards"]), ("errata", l["errata"])):
            for it in items:
                if it["id"] in seen:
                    R.err(l["id"], "id '%s' is also used in %s" % (it["id"], seen[it["id"]]))
                seen[it["id"]] = l["id"]
    if not only:
        topics = {l["id"]: {t["id"] for t in l["topics"]} for l in lessons}
        for where, chid, tid in links:
            if chid not in topics:
                R.warn(where, "link to #/ch/%s but that chapter does not exist (yet)" % chid)
            elif tid and tid not in topics[chid]:
                R.err(where, "link to #/ch/%s/%s but that topic does not exist" % (chid, tid))
        terms = {}
        for g in glossary:
            k = g[0].lower()
            if k in terms:
                R.warn(g[2], "glossary term '%s' is also defined in %s (keeping both)" % (g[0], terms[k]))
            terms[k] = g[2]

    for ln in lines:
        print(ln)
    if a.check:
        if R.calcs:
            print("\nCalculator results with default inputs (check them against your prose):")
            for c in R.calcs:
                print("  " + c)
    if R.warnings and not a.quiet:
        print("\nWARNINGS (%d):" % len(R.warnings))
        for x in R.warnings:
            print("  " + x)
    if R.errors:
        print("\nERRORS (%d):" % len(R.errors))
        for x in R.errors:
            print("  " + x)
    else:
        print("\nNo errors.")

    if a.figs:
        figs = []
        for l in lessons:
            for t in l["topics"]:
                for m in re.finditer(r'<figure class="fig">[\s\S]*?</figure>', t["html"]):
                    figs.append("<h3>%s</h3>%s" % (t["title"], m.group(0)))
        os.makedirs(os.path.join(ROOT, "out"), exist_ok=True)
        per = 3
        css = read("src/app.css")
        n = 0
        for i in range(0, len(figs), per):
            n += 1
            page = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><style>%s main{max-width:960px;padding:10px 20px}h3{margin:10px 0 0;font-size:14px}</style></head><body><main>%s</main></body></html>'
                    % (css, "".join(figs[i:i + per])))
            open(os.path.join(ROOT, "out", "%s_figs_%d.html" % (a.figs, n)), "w", encoding="utf-8").write(page)
        print("wrote %d figure page(s): out/%s_figs_1..%d.html (%d diagrams)" % (n, a.figs, n, len(figs)))
        return 1 if R.errors else 0
    if a.check:
        return 1 if R.errors else 0

    data = {"LESSONS": lessons, "QUIZ": quiz, "GLOSSARY": glossary,
            "META": {"chapters": 16, "built": datetime.date.today().isoformat()}}
    out = assemble(data)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    open(a.out, "w", encoding="utf-8").write(out)
    tot = lambda k: sum(len(l[k]) for l in lessons)  # noqa: E731
    print("\nwrote %s (%.0f KB): %d chapters · %d topics · %d quiz questions · %d drills · %d cards · %d errata · %d what-ifs · %d glossary terms · %d diagrams"
          % (os.path.relpath(a.out, ROOT), len(out.encode("utf-8")) / 1024.0, len(lessons), tot("topics"), len(quiz), tot("drills"), tot("cards"), tot("errata"), tot("whatifs"), len(glossary),
             out.count('<svg class=\\"dg') + out.count('<svg class="dg')))
    if a.selftest:
        os.makedirs(os.path.join(ROOT, "out"), exist_ok=True)
        open(os.path.join(ROOT, "out", "selftest.html"), "w", encoding="utf-8").write(assemble(data, read("tools/selftest.js")))
        print("wrote out/selftest.html")
    return 1 if R.errors else 0


if __name__ == "__main__":
    sys.exit(main())
