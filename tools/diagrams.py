#!/usr/bin/env python3
"""Tiny diagram DSL -> inline SVG. No dependencies.

Diagram types: flow (default), seq, ring, tree, bits, buckets.
See AUTHORING.md for the DSL reference. All colours come from CSS classes so
diagrams follow the page theme (light/dark).
"""
import html
import math
import re
import sys

F = 12.5      # base font size (px)
LH = 16.0     # line height (px)


class DiagramError(Exception):
    pass


def esc(s):
    return html.escape(str(s), quote=True)


def n(x):
    """Compact number formatting for SVG attributes."""
    s = "%.1f" % x
    if s.endswith(".0"):
        s = s[:-2]
    return "0" if s == "-0" else s


def tw(s, size=F):
    """Approximate rendered width of a string in a system sans-serif font."""
    w = 0.0
    for ch in s:
        if ch in "ilI.,:;|!'`()[]{}jtfr ":
            w += 0.34
        elif ch in "mwMW@%":
            w += 0.88
        elif ch.isupper() or ch.isdigit():
            w += 0.64
        elif ord(ch) > 0x2000:
            w += 1.0
        else:
            w += 0.55
    return w * size


def lex(raw, ln):
    """Split a DSL line into tokens: list of (text, quoted)."""
    toks = []
    i, L = 0, len(raw)
    while i < L:
        c = raw[i]
        if c.isspace():
            i += 1
            continue
        if c == "#" and (not toks or True) and (i == 0 or raw[i - 1].isspace()):
            break  # trailing comment
        buf = []
        quoted = False
        if c == '"':
            quoted = True
            i += 1
            while i < L and raw[i] != '"':
                if raw[i] == "\\" and i + 1 < L and raw[i + 1] == '"':
                    buf.append('"')
                    i += 2
                else:
                    buf.append(raw[i])
                    i += 1
            if i >= L:
                raise DiagramError("line %d: unterminated string: %s" % (ln, raw))
            i += 1
        else:
            while i < L and not raw[i].isspace():
                if raw[i] == '"':  # key="value with spaces"
                    i += 1
                    while i < L and raw[i] != '"':
                        if raw[i] == "\\" and i + 1 < L and raw[i + 1] == '"':
                            buf.append('"')
                            i += 2
                        else:
                            buf.append(raw[i])
                            i += 1
                    if i >= L:
                        raise DiagramError("line %d: unterminated string: %s" % (ln, raw))
                    i += 1
                else:
                    buf.append(raw[i])
                    i += 1
        toks.append(("".join(buf), quoted))
    return toks


def label_lines(s):
    return [x for x in s.replace("\\n", "\n").split("\n")]


def text_block(x, y, lines, cls="", anchor="middle", size=F):
    """SVG <text> with the block vertically centred on y. Lines starting with ~ are small/muted."""
    hs = [(13.0 if l.startswith("~") else LH * size / F) for l in lines]
    total = sum(hs)
    cy = y - total / 2
    out = ['<text class="dt %s" text-anchor="%s">' % (cls, anchor)]
    for l, h in zip(lines, hs):
        sub = l.startswith("~")
        txt = l[1:] if sub else l
        fs = 10.8 if sub else size
        base = cy + h / 2 + fs * 0.35
        out.append('<tspan x="%s" y="%s"%s>%s</tspan>' % (
            n(x), n(base), ' class="sub"' if sub else (' font-size="%s"' % n(size) if size != F else ""), esc(txt)))
        cy += h
    out.append("</text>")
    return "".join(out)


def block_size(lines, size=F):
    w = max([tw(l[1:], 10.8) if l.startswith("~") else tw(l, size) for l in lines] + [0])
    h = sum((13.0 if l.startswith("~") else LH * size / F) for l in lines)
    return w, h


def arrow_head(x, y, ang, cls=""):
    """Filled triangle with its tip at (x,y), pointing along angle ang (radians)."""
    L, W = 9.0, 4.2
    bx, by = x - L * math.cos(ang), y - L * math.sin(ang)
    px, py = -math.sin(ang) * W, math.cos(ang) * W
    return '<path class="dh %s" d="M%s,%s L%s,%s L%s,%s Z"/>' % (
        cls, n(x), n(y), n(bx + px), n(by + py), n(bx - px), n(by - py))


def wrap(w, h, body, label, extra_cls=""):
    w, h = math.ceil(w), math.ceil(h)
    return ('<svg class="dg %s" viewBox="0 0 %d %d" width="%d" height="%d" role="img" aria-label="%s">%s</svg>'
            % (extra_cls, w, h, w, h, esc(label), body))


# --------------------------------------------------------------------------- flow

KINDS = {
    "box": ("rect", "n-box"), "service": ("rect", "n-svc"), "svc": ("rect", "n-svc"),
    "server": ("rect", "n-svc"), "servers": ("stack", "n-svc"),
    "worker": ("rect", "n-svc"), "workers": ("stack", "n-svc"),
    "client": ("round", "n-client"), "user": ("round", "n-client"),
    "db": ("cyl", "n-db"), "store": ("cyl", "n-db"),
    "cache": ("stack", "n-cache"),
    "queue": ("queue", "n-queue"),
    "lb": ("hex", "n-lb"), "gateway": ("hex", "n-lb"),
    "cdn": ("cloud", "n-cdn"), "cloud": ("cloud", "n-cdn"),
    "dns": ("ellipse", "n-dns"), "circle": ("ellipse", "n-box"),
    "ext": ("rect", "n-ext"),
    "decision": ("diamond", "n-dec"),
    "file": ("doc", "n-file"),
    "note": ("none", "n-note"), "label": ("none", "n-label"),
}
ARROWS = {"->": (False, True, False), "<-": (True, False, False), "<->": (True, True, False),
          "--": (False, False, False), "-->": (False, True, True), "<--": (True, False, True),
          "<-->": (True, True, True), "..": (False, False, True)}
EDGE_ATTRS = {"bend", "lpos", "loff", "from", "to", "shift", "curve", "mid", "lseg", "class"}
EDGE_FLAGS = {"dashed", "ok", "bad", "muted", "accent", "thick", "warn"}
NODE_FLAGS = {"hl", "ok", "bad", "warn", "dim", "dashed", "bold", "accent", "muted"}


class Node:
    pass


def _side_point(nd, spec):
    m = re.match(r"^([nsew])([+-]\d+(?:\.\d+)?)?$", spec)
    if not m:
        raise DiagramError("bad side spec '%s' (use n|s|e|w with optional +/-offset)" % spec)
    side, off = m.group(1), float(m.group(2) or 0)
    if side == "n":
        return nd.x + off, nd.y - nd.h / 2
    if side == "s":
        return nd.x + off, nd.y + nd.h / 2
    if side == "e":
        return nd.x + nd.w / 2, nd.y + off
    return nd.x - nd.w / 2, nd.y + off


def _border(nd, tx, ty):
    dx, dy = tx - nd.x, ty - nd.y
    if abs(dx) < 1e-6 and abs(dy) < 1e-6:
        return nd.x, nd.y
    hw, hh = nd.w / 2, nd.h / 2
    if nd.shape in ("ellipse", "cloud"):
        t = 1.0 / math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
    elif nd.shape == "diamond":
        t = 1.0 / (abs(dx) / hw + abs(dy) / hh)
    else:
        sx = hw / abs(dx) if abs(dx) > 1e-6 else 1e9
        sy = hh / abs(dy) if abs(dy) > 1e-6 else 1e9
        t = min(sx, sy)
    return nd.x + dx * t, nd.y + dy * t


def _has_icon(nd):
    return nd.kind in (
        "client", "user", "server", "service", "svc", "worker",
        "servers", "workers", "cache", "lb", "gateway", "dns",
        "cdn", "cloud", "ext",
    )


def _icon(nd):
    """Crisp 16x16 book-style vector icon positioned on the left inside the node."""
    if not getattr(nd, "show_icon", False):
        return ""
    x0 = nd.x - nd.w / 2
    # Place icon neatly inside the left edge (extra offset for hex/ellipse/cloud)
    inset = {"hex": 13, "ellipse": 13, "cloud": 18}.get(nd.shape, 9)
    ix = x0 + inset
    iy = nd.y - 8
    k = nd.kind
    cls = "dico %s" % nd.cls
    if k in ("client", "user"):
        # Laptop + mini phone silhouette
        body = (
            '<rect x="1" y="2" width="10" height="7" rx="1.2"/>'
            '<path d="M0,11 H12"/>'
            '<rect x="12.5" y="4.5" width="3.5" height="6.5" rx="0.8"/>'
        )
    elif k in ("server", "service", "svc", "worker"):
        # Book-style server rack tower with two slots & LED dots
        body = (
            '<rect x="2" y="1" width="12" height="6" rx="1.3"/>'
            '<rect x="2" y="9" width="12" height="6" rx="1.3"/>'
            '<circle class="dico-dot" cx="5" cy="4" r="1"/>'
            '<circle class="dico-dot" cx="5" cy="12" r="1"/>'
            '<path d="M8,4 H11.5 M8,12 H11.5"/>'
        )
    elif k in ("servers", "workers"):
        # Dual stacked server cluster
        body = (
            '<rect x="1.5" y="1.5" width="11" height="5" rx="1.2"/>'
            '<rect x="3.5" y="9" width="11" height="5" rx="1.2"/>'
            '<circle class="dico-dot" cx="4.2" cy="4" r="0.9"/>'
            '<circle class="dico-dot" cx="6.2" cy="11.5" r="0.9"/>'
            '<path d="M7,4 H10.2 M9,11.5 H12.2"/>'
        )
    elif k == "cache":
        # Crisp lightning bolt for in-memory cache
        body = '<path class="dico-fill" d="M9.5,1 L3,9 H8 L6.5,15 L13,7 H8 Z"/>'
    elif k in ("lb", "gateway"):
        # Branching load-balancer arrows
        body = (
            '<path d="M1,8 H6 M6,8 L12,3.5 M6,8 L12,12.5 M10,2.5 L12.5,3.5 L11.5,6 M10,13.5 L12.5,12.5 L11.5,10"/>'
            '<circle class="dico-dot" cx="2.5" cy="8" r="1.4"/>'
        )
    elif k == "dns":
        # DNS globe with meridians
        body = (
            '<circle cx="8" cy="8" r="6.5"/>'
            '<ellipse cx="8" cy="8" rx="3" ry="6.5"/>'
            '<path d="M1.8,6 H14.2 M1.8,10 H14.2"/>'
        )
    elif k in ("cdn", "cloud"):
        # Edge / network nodes
        body = (
            '<circle cx="8" cy="4" r="2"/>'
            '<circle cx="3.5" cy="12" r="2"/>'
            '<circle cx="12.5" cy="12" r="2"/>'
            '<path d="M6.8,5.7 L4.6,10.2 M9.2,5.7 L11.4,10.2 M5.5,12 H10.5"/>'
        )
    elif k == "ext":
        # External API / plug box
        body = (
            '<rect x="1.5" y="4.5" width="9" height="9" rx="1.5"/>'
            '<path d="M7.5,2 H14 V8.5 M14,2 L7.5,8.5"/>'
        )
    else:
        return ""
    return '<g class="%s" transform="translate(%s,%s)">%s</g>' % (cls, n(ix), n(iy), body)


def _shape(nd):
    x0, y0, w, h = nd.x - nd.w / 2, nd.y - nd.h / 2, nd.w, nd.h
    x1, y1 = x0 + w, y0 + h
    c = "dn %s %s" % (nd.cls, " ".join(nd.flags))
    s = nd.shape
    if s == "none":
        return ""
    if s == "rect":
        return '<rect class="%s" x="%s" y="%s" width="%s" height="%s" rx="9"/>' % (c, n(x0), n(y0), n(w), n(h))
    if s == "round":
        return '<rect class="%s" x="%s" y="%s" width="%s" height="%s" rx="%s"/>' % (c, n(x0), n(y0), n(w), n(h), n(min(18, h / 2)))
    if s == "stack":
        return ('<rect class="%s back" x="%s" y="%s" width="%s" height="%s" rx="9"/>'
                '<rect class="%s" x="%s" y="%s" width="%s" height="%s" rx="9"/>'
                % (c, n(x0 + 5), n(y0 - 5), n(w), n(h), c, n(x0), n(y0), n(w), n(h)))
    if s == "cyl":
        ry = 6.5
        return ('<path class="%s" d="M%s,%s A%s,%s 0 0 1 %s,%s V%s A%s,%s 0 0 1 %s,%s Z"/>'
                '<ellipse class="%s cap" cx="%s" cy="%s" rx="%s" ry="%s"/>'
                '<path class="%s rim" d="M%s,%s A%s,%s 0 0 0 %s,%s"/>'
                % (c, n(x0), n(y0 + ry), n(w / 2), n(ry), n(x1), n(y0 + ry), n(y1 - ry), n(w / 2), n(ry), n(x0), n(y1 - ry),
                   c, n(nd.x), n(y0 + ry), n(w / 2), n(ry),
                   c, n(x0), n(y0 + ry), n(w / 2), n(ry), n(x1), n(y0 + ry)))
    if s == "queue":
        return ('<rect class="%s" x="%s" y="%s" width="%s" height="%s" rx="%s"/>'
                '<rect class="dq-slot %s" x="%s" y="%s" width="4" height="%s" rx="1.5"/>'
                '<rect class="dq-slot %s" x="%s" y="%s" width="4" height="%s" rx="1.5"/>'
                '<rect class="dq-slot %s" x="%s" y="%s" width="4" height="%s" rx="1.5"/>'
                % (c, n(x0), n(y0), n(w), n(h), n(h / 2),
                   nd.cls, n(x1 - 14), n(y0 + 9), n(max(10, h - 18)),
                   nd.cls, n(x1 - 20), n(y0 + 7), n(max(14, h - 14)),
                   nd.cls, n(x1 - 26), n(y0 + 7), n(max(14, h - 14))))
    if s == "hex":
        k = 12
        pts = [(x0 + k, y0), (x1 - k, y0), (x1, nd.y), (x1 - k, y1), (x0 + k, y1), (x0, nd.y)]
        return '<polygon class="%s" points="%s"/>' % (c, " ".join("%s,%s" % (n(a), n(b)) for a, b in pts))
    if s == "diamond":
        pts = [(nd.x, y0), (x1, nd.y), (nd.x, y1), (x0, nd.y)]
        return '<polygon class="%s" points="%s"/>' % (c, " ".join("%s,%s" % (n(a), n(b)) for a, b in pts))
    if s == "ellipse":
        return '<ellipse class="%s" cx="%s" cy="%s" rx="%s" ry="%s"/>' % (c, n(nd.x), n(nd.y), n(w / 2), n(h / 2))
    if s == "cloud":
        # three bumps on top, flat-ish bottom
        d = ("M%s,%s C%s,%s %s,%s %s,%s C%s,%s %s,%s %s,%s C%s,%s %s,%s %s,%s C%s,%s %s,%s %s,%s C%s,%s %s,%s %s,%s Z" % (
            n(x0 + w * 0.22), n(y1),
            n(x0 - w * 0.04), n(y1), n(x0 - w * 0.02), n(y0 + h * 0.42), n(x0 + w * 0.2), n(y0 + h * 0.4),
            n(x0 + w * 0.2), n(y0 + h * 0.02), n(x0 + w * 0.52), n(y0 - h * 0.08), n(x0 + w * 0.6), n(y0 + h * 0.24),
            n(x0 + w * 0.76), n(y0 + h * 0.08), n(x0 + w * 0.92), n(y0 + h * 0.3), n(x0 + w * 0.84), n(y0 + h * 0.5),
            n(x0 + w * 1.04), n(y0 + h * 0.55), n(x0 + w * 1.02), n(y1), n(x0 + w * 0.8), n(y1),
            n(x0 + w * 0.6), n(y1), n(x0 + w * 0.4), n(y1), n(x0 + w * 0.22), n(y1)))
        return '<path class="%s" d="%s"/>' % (c, d)
    if s == "doc":
        k = 10
        return ('<path class="%s" d="M%s,%s H%s L%s,%s V%s H%s Z"/><path class="%s rim" d="M%s,%s V%s H%s"/>'
                % (c, n(x0), n(y0), n(x1 - k), n(x1), n(y0 + k), n(y1), n(x0), c, n(x1 - k), n(y0), n(y0 + k), n(x1)))
    raise DiagramError("unknown shape " + s)


def render_flow(lines, opts, label):
    cellw = float(opts.get("cellw", 168))
    cellh = float(opts.get("cellh", 86))
    nodes, order, edges, groups = {}, [], [], []
    for ln, raw in lines:
        toks = lex(raw, ln)
        if not toks:
            continue
        head = toks[0][0]
        if head == "cell" and len(toks) >= 3:
            cellw, cellh = float(toks[1][0]), float(toks[2][0])
            continue
        if head == "group":
            g = {"id": None, "label": "", "members": [], "pad": 12.0, "flags": [], "ln": ln}
            rest = toks[1:]
            for t, q in rest:
                if q:
                    g["label"] = t
                elif "=" in t:
                    k, v = t.split("=", 1)
                    if k == "pad":
                        g["pad"] = float(v)
                    elif k == "id":
                        g["id"] = v
                    else:
                        raise DiagramError("line %d: unknown group attribute %s" % (ln, k))
                elif t in ("solid", "shade", "dashed", "ok", "bad", "warn", "dim", "accent"):
                    g["flags"].append(t)
                else:
                    g["members"].append(t)
            if not g["members"]:
                raise DiagramError("line %d: group needs member ids" % ln)
            groups.append(g)
            continue
        if len(toks) >= 3 and not toks[1][1] and toks[1][0] in ARROWS:
            e = {"a": toks[0][0], "b": toks[2][0], "op": toks[1][0], "label": "", "attrs": {}, "flags": [], "ln": ln}
            for t, q in toks[3:]:
                if q:
                    e["label"] = t
                elif "=" in t and t.split("=", 1)[0] in EDGE_ATTRS:
                    k, v = t.split("=", 1)
                    e["attrs"][k] = v
                elif t in EDGE_FLAGS:
                    e["flags"].append(t)
                else:
                    raise DiagramError("line %d: unknown edge option '%s' (quote labels)" % (ln, t))
            edges.append(e)
            continue
        if head in KINDS:
            if len(toks) < 2:
                raise DiagramError("line %d: node needs an id" % ln)
            nd = Node()
            nd.kind = head
            nd.shape, nd.cls = KINDS[head]
            nd.id = toks[1][0]
            nd.label = nd.id
            nd.flags, nd.col, nd.row, nd.wfix, nd.hfix = [], None, None, None, None
            for t, q in toks[2:]:
                if q:
                    nd.label = t
                elif t.startswith("@"):
                    try:
                        c, r = t[1:].split(",")
                        nd.col, nd.row = float(c), float(r)
                    except ValueError:
                        raise DiagramError("line %d: bad position '%s' (use @col,row)" % (ln, t))
                elif "=" in t:
                    k, v = t.split("=", 1)
                    if k == "w":
                        nd.wfix = float(v)
                    elif k == "h":
                        nd.hfix = float(v)
                    elif k == "class":
                        nd.flags.append(v)
                    else:
                        raise DiagramError("line %d: unknown node attribute %s" % (ln, k))
                elif t in NODE_FLAGS:
                    nd.flags.append(t)
                else:
                    raise DiagramError("line %d: unknown node option '%s' (quote labels)" % (ln, t))
            if nd.col is None:
                raise DiagramError("line %d: node '%s' needs a position @col,row" % (ln, nd.id))
            if nd.id in nodes:
                raise DiagramError("line %d: duplicate node id '%s'" % (ln, nd.id))
            nd.lines = label_lines(nd.label)
            bw, bh = block_size(nd.lines)
            nd.show_icon = False
            if nd.shape == "none":
                nd.w, nd.h = bw + 6, bh + 4
            else:
                pad = {"diamond": 46, "ellipse": 34, "cloud": 40, "hex": 34, "queue": 48, "cyl": 28}.get(nd.shape, 24)
                want_icon = _has_icon(nd)
                icon_extra = 28 if want_icon else 0
                nd.w = max(bw + pad + icon_extra, 96 if want_icon else 84)
                nd.h = max(bh + (30 if nd.shape in ("diamond", "cloud") else 24 if nd.shape == "cyl" else 20), 42)
                if nd.wfix:
                    nd.w = nd.wfix
                if nd.hfix:
                    nd.h = nd.hfix
                # Only show icon if it fits comfortably without crowding the label
                nd.show_icon = want_icon and (nd.w >= bw + pad + 22)
            nd.x = (nd.col + 0.5) * cellw
            nd.y = (nd.row + 0.5) * cellh
            nodes[nd.id] = nd
            order.append(nd)
            continue
        raise DiagramError("line %d: cannot parse '%s'" % (ln, raw.strip()))

    if not nodes:
        raise DiagramError("flow diagram has no nodes")

    # extents
    ext = [1e9, 1e9, -1e9, -1e9]

    def grow(x0, y0, x1, y1):
        ext[0], ext[1], ext[2], ext[3] = min(ext[0], x0), min(ext[1], y0), max(ext[2], x1), max(ext[3], y1)

    for nd in order:
        top = 5 if nd.shape == "stack" else 0
        grow(nd.x - nd.w / 2, nd.y - nd.h / 2 - top, nd.x + nd.w / 2 + top, nd.y + nd.h / 2)

    # groups (may nest: later groups can reference earlier group ids)
    gbox = {}
    gsvg = []
    for g in groups:
        bx = [1e9, 1e9, -1e9, -1e9]
        for m in g["members"]:
            if m in nodes:
                nd = nodes[m]
                top = 5 if nd.shape == "stack" else 0
                b = (nd.x - nd.w / 2, nd.y - nd.h / 2 - top, nd.x + nd.w / 2 + top, nd.y + nd.h / 2)
            elif m in gbox:
                b = gbox[m]
            else:
                raise DiagramError("line %d: group member '%s' is not a known node/group id" % (g["ln"], m))
            bx = [min(bx[0], b[0]), min(bx[1], b[1]), max(bx[2], b[2]), max(bx[3], b[3])]
        p = g["pad"]
        lab = label_lines(g["label"]) if g["label"] else []
        topx = (15 * len(lab) + 4) if lab else 0
        x0, y0, x1, y1 = bx[0] - p, bx[1] - p - topx, bx[2] + p, bx[3] + p
        if lab:
            need = max(tw(l, 11.5) for l in lab) + 20
            if x1 - x0 < need:
                x1 = x0 + need
        if g["id"]:
            gbox[g["id"]] = (x0, y0, x1, y1)
        grow(x0, y0, x1, y1)
        s = '<rect class="dgrp %s" x="%s" y="%s" width="%s" height="%s" rx="12"/>' % (
            " ".join(g["flags"]), n(x0), n(y0), n(x1 - x0), n(y1 - y0))
        for i, l in enumerate(lab):
            s += '<text class="dgl" x="%s" y="%s">%s</text>' % (n(x0 + 10), n(y0 + 15 + i * 15), esc(l))
        gsvg.append(s)

    esvg, lsvg = [], []
    for e in edges:
        for k in ("a", "b"):
            if e[k] not in nodes:
                raise DiagramError("line %d: edge references unknown node '%s'" % (e["ln"], e[k]))
        A, B = nodes[e["a"]], nodes[e["b"]]
        start_arrow, end_arrow, dashed = ARROWS[e["op"]]
        at = e["attrs"]
        cls = " ".join(e["flags"] + (["dashed"] if dashed else []) + ([at["class"]] if "class" in at else []))
        bend = at.get("bend")
        pts = None
        ctrl = None
        if A is B:
            # self loop on the right side
            x, y = A.x + A.w / 2, A.y
            pts = [(x, y - 8), (x + 26, y - 8), (x + 26, y + 10), (x, y + 10)]
        elif bend in ("hv", "vh", "hvh", "vhv"):
            if bend == "hv":
                p0 = _side_point(A, at.get("from", "e" if B.x >= A.x else "w"))
                p1 = _side_point(B, at.get("to", "n" if A.y <= B.y else "s"))
                pts = [p0, (p1[0], p0[1]), p1]
            elif bend == "vh":
                p0 = _side_point(A, at.get("from", "s" if B.y >= A.y else "n"))
                p1 = _side_point(B, at.get("to", "w" if A.x <= B.x else "e"))
                pts = [p0, (p0[0], p1[1]), p1]
            elif bend == "hvh":
                p0 = _side_point(A, at.get("from", "e" if B.x >= A.x else "w"))
                p1 = _side_point(B, at.get("to", "w" if B.x >= A.x else "e"))
                mx = p0[0] + (p1[0] - p0[0]) * float(at.get("mid", 0.5))
                pts = [p0, (mx, p0[1]), (mx, p1[1]), p1]
            else:
                p0 = _side_point(A, at.get("from", "s" if B.y >= A.y else "n"))
                p1 = _side_point(B, at.get("to", "n" if B.y >= A.y else "s"))
                my = p0[1] + (p1[1] - p0[1]) * float(at.get("mid", 0.5))
                pts = [p0, (p0[0], my), (p1[0], my), p1]
        else:
            if "from" in at:
                p0 = _side_point(A, at["from"])
            else:
                tgt = _side_point(B, at["to"]) if "to" in at else (B.x, B.y)
                p0 = _border(A, tgt[0], tgt[1])
            if "to" in at:
                p1 = _side_point(B, at["to"])
            else:
                src = _side_point(A, at["from"]) if "from" in at else (A.x, A.y)
                p1 = _border(B, src[0], src[1])
            dx, dy = p1[0] - p0[0], p1[1] - p0[1]
            d = math.hypot(dx, dy) or 1.0
            px, py = -dy / d, dx / d
            if "shift" in at:
                k = float(at["shift"])
                # recompute anchors along the shifted centre line
                ca = (A.x + px * k, A.y + py * k)
                cb = (B.x + px * k, B.y + py * k)
                if "from" not in at:
                    q = _border(A, cb[0] - px * k, cb[1] - py * k)
                    p0 = (q[0] + px * k, q[1] + py * k)
                if "to" not in at:
                    q = _border(B, ca[0] - px * k, ca[1] - py * k)
                    p1 = (q[0] + px * k, q[1] + py * k)
            if "curve" in at:
                k = float(at["curve"])
                ctrl = ((p0[0] + p1[0]) / 2 + px * k, (p0[1] + p1[1]) / 2 + py * k)
            pts = [p0, p1]

        if ctrl:
            dpath = "M%s,%s Q%s,%s %s,%s" % (n(pts[0][0]), n(pts[0][1]), n(ctrl[0]), n(ctrl[1]), n(pts[1][0]), n(pts[1][1]))
            a_end = math.atan2(pts[1][1] - ctrl[1], pts[1][0] - ctrl[0])
            a_start = math.atan2(pts[0][1] - ctrl[1], pts[0][0] - ctrl[0])
            grow(min(ctrl[0], pts[0][0], pts[1][0]), min(ctrl[1], pts[0][1], pts[1][1]),
                 max(ctrl[0], pts[0][0], pts[1][0]), max(ctrl[1], pts[0][1], pts[1][1]))
        else:
            dpath = "M" + " L".join("%s,%s" % (n(x), n(y)) for x, y in pts)
            a_end = math.atan2(pts[-1][1] - pts[-2][1], pts[-1][0] - pts[-2][0])
            a_start = math.atan2(pts[0][1] - pts[1][1], pts[0][0] - pts[1][0])
            for x, y in pts:
                grow(x - 2, y - 2, x + 2, y + 2)
        esvg.append('<path class="de %s" d="%s"/>' % (cls, dpath))
        hc = " ".join(f for f in e["flags"] if f in ("ok", "bad", "muted", "accent", "warn"))
        if end_arrow:
            esvg.append(arrow_head(pts[-1][0], pts[-1][1], a_end, hc))
        if start_arrow:
            esvg.append(arrow_head(pts[0][0], pts[0][1], a_start, hc))

        if e["label"]:
            ll = label_lines(e["label"])
            bw, bh = block_size(ll, 11.5)
            t = float(at.get("lpos", 0.5))
            if ctrl:
                lx = (1 - t) ** 2 * pts[0][0] + 2 * (1 - t) * t * ctrl[0] + t * t * pts[1][0]
                ly = (1 - t) ** 2 * pts[0][1] + 2 * (1 - t) * t * ctrl[1] + t * t * pts[1][1]
            elif len(pts) == 2:
                lx = pts[0][0] + (pts[1][0] - pts[0][0]) * t
                ly = pts[0][1] + (pts[1][1] - pts[0][1]) * t
            else:
                segs = [(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), i) for i in range(len(pts) - 1)]
                if "lseg" in at:
                    i = max(0, min(len(segs) - 1, int(at["lseg"]) - 1))
                else:
                    i = max(segs)[1]
                lx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t
                ly = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t
            if "loff" in at:
                ox, oy = at["loff"].split(",")
                lx += float(ox)
                ly += float(oy)
            lsvg.append('<rect class="dlb" x="%s" y="%s" width="%s" height="%s" rx="6"/>' % (
                n(lx - bw / 2 - 5), n(ly - bh / 2 - 2), n(bw + 10), n(bh + 4)))
            lsvg.append(text_block(lx, ly, ll, "dl " + hc, size=11.5))
            grow(lx - bw / 2 - 6, ly - bh / 2 - 3, lx + bw / 2 + 6, ly + bh / 2 + 3)

    nsvg = []
    for nd in order:
        nsvg.append(_shape(nd))
        if getattr(nd, "show_icon", False):
            nsvg.append(_icon(nd))
        ty = nd.y + (4 if nd.shape == "cyl" else 2 if nd.shape == "cloud" else 0)
        tx = nd.x + (12 if getattr(nd, "show_icon", False) else (-8 if nd.shape == "queue" else 0))
        nsvg.append(text_block(tx, ty, nd.lines, "dnt %s %s" % (nd.cls, " ".join(nd.flags))))

    pad = 8
    W, H = ext[2] - ext[0] + 2 * pad, ext[3] - ext[1] + 2 * pad
    body = '<g transform="translate(%s,%s)">%s%s%s%s</g>' % (
        n(pad - ext[0]), n(pad - ext[1]), "".join(gsvg), "".join(esvg), "".join(nsvg), "".join(lsvg))
    return wrap(W, H, body, label)


# --------------------------------------------------------------------------- sequence

def render_seq(lines, opts, label):
    actors, items = [], []
    for ln, raw in lines:
        s = raw.strip()
        if not s:
            continue
        m = re.match(r"^actors?\s*:\s*(.+)$", s)
        if m:
            actors = [a.strip() for a in m.group(1).split("|") if a.strip()]
            continue
        m = re.match(r"^note\s+(.+?)\s*:\s*(.+)$", s)
        if m:
            items.append(("note", [a.strip() for a in m.group(1).split(",")], m.group(2), ln))
            continue
        m = re.match(r"^divider\s*:\s*(.*)$", s)
        if m:
            items.append(("divider", None, m.group(1), ln))
            continue
        m = re.match(r"^gap(?:\s+(\d+))?$", s)
        if m:
            items.append(("gap", None, float(m.group(1) or 18), ln))
            continue
        m = re.match(r"^(.+?)\s*(-->|->|-x)\s*(.+?)\s*:\s*(.*)$", s)
        if m:
            items.append(("msg", (m.group(1).strip(), m.group(3).strip(), m.group(2)), m.group(4), ln))
            continue
        raise DiagramError("line %d: cannot parse seq line '%s'" % (ln, s))
    if not actors:
        raise DiagramError("seq diagram needs an 'actors: A | B | C' line")
    idx = {a: i for i, a in enumerate(actors)}
    alines = [label_lines(a) for a in actors]
    aw = [max(block_size(l)[0] + 26, 96) for l in alines]
    ah = max(block_size(l)[1] for l in alines) + 16
    # column spacing: wide enough for the longest message label between neighbours
    gap = float(opts.get("gap", 0)) or 190.0
    for kind, who, text, ln in items:
        if kind == "msg":
            a, b, _ = who
            if a not in idx or b not in idx:
                raise DiagramError("line %d: unknown actor in '%s -> %s'" % (ln, a, b))
            span = abs(idx[a] - idx[b]) or 1
            need = (max(tw(l, 11.5) for l in label_lines(text)) + 36) / span
            gap = max(gap, min(need, 330))
    xs = [aw[0] / 2 + 10 + i * gap for i in range(len(actors))]
    y = ah + 26
    out = []
    for kind, who, text, ln in items:
        if kind == "gap":
            y += text
        elif kind == "divider":
            x0, x1 = xs[0] - 40, xs[-1] + 40
            out.append('<path class="de dashed muted" d="M%s,%s H%s"/>' % (n(x0), n(y), n(x1)))
            if text:
                bw = tw(text, 11.5)
                cx = (x0 + x1) / 2
                out.append('<rect class="dlb" x="%s" y="%s" width="%s" height="16" rx="4"/>' % (n(cx - bw / 2 - 5), n(y - 8), n(bw + 10)))
                out.append(text_block(cx, y, [text], "dl muted", size=11.5))
            y += 24
        elif kind == "note":
            for a in who:
                if a not in idx:
                    raise DiagramError("line %d: unknown actor '%s' in note" % (ln, a))
            ll = label_lines(text)
            bw, bh = block_size(ll, 11.5)
            cx = sum(xs[idx[a]] for a in who) / len(who)
            wdt = max(bw + 16, (abs(xs[idx[who[-1]]] - xs[idx[who[0]]]) + 60) if len(who) > 1 else 0)
            out.append('<rect class="dnote" x="%s" y="%s" width="%s" height="%s" rx="5"/>' % (n(cx - wdt / 2), n(y - 4), n(wdt), n(bh + 10)))
            out.append(text_block(cx, y + 1 + bh / 2, ll, "dl", size=11.5))
            y += bh + 22
        else:
            a, b, op = who
            xa, xb = xs[idx[a]], xs[idx[b]]
            ll = label_lines(text)
            bw, bh = block_size(ll, 11.5)
            cls = "dashed" if op == "-->" else ""
            if a == b:
                y += bh - 6
                out.append(text_block(xa + 14 + bw / 2, y - bh / 2 + 2, ll, "dl", size=11.5))
                out.append('<path class="de %s" d="M%s,%s H%s V%s H%s"/>' % (cls, n(xa), n(y + 6), n(xa + 34), n(y + 24), n(xa + 2)))
                out.append(arrow_head(xa + 1, y + 24, math.pi))
                y += 40
                continue
            y += bh - 2
            out.append(text_block((xa + xb) / 2, y - bh / 2 - 3, ll, "dl", size=11.5))
            if op == "-x":
                xe = xa + (xb - xa) * 0.62
                out.append('<path class="de bad" d="M%s,%s H%s"/>' % (n(xa), n(y + 3), n(xe)))
                out.append('<path class="de bad thick" d="M%s,%s l10,10 m0,-10 l-10,10"/>' % (n(xe - 5), n(y - 2)))
            else:
                out.append('<path class="de %s" d="M%s,%s H%s"/>' % (cls, n(xa), n(y + 3), n(xb - (1 if xb > xa else -1))))
                out.append(arrow_head(xb, y + 3, 0 if xb > xa else math.pi))
            y += 22
    H = y + 14
    head = []
    for i, a in enumerate(actors):
        head.append('<path class="dlife" d="M%s,%s V%s"/>' % (n(xs[i]), n(ah + 6), n(H - 6)))
        head.append('<rect class="dn n-box" x="%s" y="6" width="%s" height="%s" rx="7"/>' % (n(xs[i] - aw[i] / 2), n(aw[i]), n(ah)))
        head.append(text_block(xs[i], 6 + ah / 2, alines[i], "dnt"))
    W = xs[-1] + max(aw[-1] / 2, 60) + 12
    return wrap(W, H, "".join(head) + "".join(out), label)


# --------------------------------------------------------------------------- ring

def render_ring(lines, opts, label):
    R = float(opts.get("r", 118))
    servers, keys, arcs, notes, legend = [], [], [], [], []
    for ln, raw in lines:
        toks = lex(raw, ln)
        if not toks:
            continue
        head = toks[0][0]
        if head in ("server", "vnode", "key"):
            it = {"kind": head, "id": toks[1][0], "label": toks[1][0], "ang": None, "flags": [], "to": None, "color": None, "ln": ln}
            rest = toks[2:]
            i = 0
            while i < len(rest):
                t, q = rest[i]
                if q:
                    it["label"] = t
                elif t.startswith("@"):
                    it["ang"] = float(t[1:])
                elif t == "->" and i + 1 < len(rest):
                    it["to"] = rest[i + 1][0]
                    i += 1
                elif t.startswith("color="):
                    it["color"] = t.split("=", 1)[1]
                elif t in ("removed", "new", "dim", "hl", "moved", "stale"):
                    it["flags"].append(t)
                else:
                    raise DiagramError("line %d: unknown ring option '%s'" % (ln, t))
                i += 1
            if it["ang"] is None:
                raise DiagramError("line %d: '%s' needs an angle like @120" % (ln, it["id"]))
            (keys if head == "key" else servers).append(it)
        elif head == "arc":
            a0, a1 = float(toks[1][0]), float(toks[2][0])
            it = {"a0": a0, "a1": a1, "label": "", "color": None, "flags": []}
            for t, q in toks[3:]:
                if q:
                    it["label"] = t
                elif t.startswith("color="):
                    it["color"] = t.split("=", 1)[1]
                else:
                    it["flags"].append(t)
            arcs.append(it)
        elif head == "note":
            it = {"text": "", "ang": 0.0, "dist": 46.0}
            for t, q in toks[1:]:
                if q:
                    it["text"] = t
                elif t.startswith("@"):
                    it["ang"] = float(t[1:])
                elif t.startswith("dist="):
                    it["dist"] = float(t.split("=", 1)[1])
            notes.append(it)
        elif head == "legend":
            legend += [t for t, q in toks[1:] if q]
        elif head == "center":
            notes.append({"text": " ".join(t for t, q in toks[1:] if q), "center": True})
        else:
            raise DiagramError("line %d: cannot parse ring line '%s'" % (ln, raw.strip()))

    def pt(ang, r):
        a = math.radians(ang - 90)
        return r * math.cos(a), r * math.sin(a)

    out = []
    ext = [-(R + 30), -(R + 30), R + 30, R + 30]

    def grow(x0, y0, x1, y1):
        ext[0], ext[1], ext[2], ext[3] = min(ext[0], x0), min(ext[1], y0), max(ext[2], x1), max(ext[3], y1)

    out.append('<circle class="dring" cx="0" cy="0" r="%s"/>' % n(R))
    for a in arcs:
        span = (a["a1"] - a["a0"]) % 360 or 360
        x0, y0 = pt(a["a0"], R)
        x1, y1 = pt(a["a0"] + span, R)
        big = 1 if span > 180 else 0
        cls = "darc c%s %s" % (a["color"] or "1", " ".join(a["flags"]))
        out.append('<path class="%s" d="M%s,%s A%s,%s 0 %d 1 %s,%s"/>' % (cls, n(x0), n(y0), n(R), n(R), big, n(x1), n(y1)))
        if a["label"]:
            mx, my = pt(a["a0"] + span / 2, R - 22)
            ll = label_lines(a["label"])
            out.append(text_block(mx, my, ll, "dl c%s" % (a["color"] or "1"), size=11))
    sid = {s["id"]: s for s in servers}
    for k in keys:
        if k["to"]:
            if k["to"] not in sid:
                raise DiagramError("line %d: key '%s' points to unknown server '%s'" % (k["ln"], k["id"], k["to"]))
            a0 = k["ang"]
            span = (sid[k["to"]]["ang"] - a0) % 360
            ro = R + 21
            x0, y0 = pt(a0 + min(7, span / 3), ro)
            x1, y1 = pt(a0 + span - min(7, span / 3), ro)
            big = 1 if span > 180 else 0
            cls = "de %s" % ("bad dashed" if "stale" in k["flags"] else "accent" if "moved" in k["flags"] else "")
            out.append('<path class="%s" d="M%s,%s A%s,%s 0 %d 1 %s,%s"/>' % (cls, n(x0), n(y0), n(ro), n(ro), big, n(x1), n(y1)))
            ta = math.radians(a0 + span - min(7, span / 3))  # tangent direction (clockwise)
            out.append(arrow_head(x1, y1, ta, "bad" if "stale" in k["flags"] else "accent" if "moved" in k["flags"] else ""))
    for s in servers:
        x, y = pt(s["ang"], R)
        rr = 9.5 if s["kind"] == "vnode" else 14
        cls = "dsrv c%s %s" % (s["color"] or "1", " ".join(s["flags"]))
        out.append('<circle class="%s" cx="%s" cy="%s" r="%s"/>' % (cls, n(x), n(y), n(rr)))
        lab = s["label"]
        if tw(lab, 10.5) <= rr * 2 - 3:
            out.append(text_block(x, y, [lab], "dsl %s" % " ".join(s["flags"]), size=10.5))
        else:
            lx, ly = pt(s["ang"], R + rr + 4 + tw(lab, 10.5) / 2 * abs(math.sin(math.radians(s["ang"]))) + 8)
            out.append(text_block(lx, ly, [lab], "dl c%s" % (s["color"] or "1"), size=10.5))
            grow(lx - tw(lab, 10.5) / 2 - 4, ly - 9, lx + tw(lab, 10.5) / 2 + 4, ly + 9)
        if "removed" in s["flags"]:
            out.append('<path class="de bad thick" d="M%s,%s l14,14 m0,-14 l-14,14"/>' % (n(x - 7), n(y - 7)))
    for k in keys:
        x, y = pt(k["ang"], R)
        out.append('<circle class="dkey %s" cx="%s" cy="%s" r="8.5"/>' % (" ".join(k["flags"]), n(x), n(y)))
        lab = k["label"]
        if tw(lab, 9.5) <= 15:
            out.append(text_block(x, y, [lab], "dkl", size=9.5))
        else:
            lx, ly = pt(k["ang"], R - 14 - tw(lab, 10.5) / 2 * abs(math.sin(math.radians(k["ang"]))) - 6)
            out.append(text_block(lx, ly, [lab], "dl", size=10.5))
    for nt in notes:
        ll = label_lines(nt["text"])
        bw, bh = block_size(ll, 11.5)
        if nt.get("center"):
            out.append(text_block(0, 0, ll, "dl muted", size=11.5))
        else:
            x, y = pt(nt["ang"], R + nt["dist"] + bw / 2 * abs(math.sin(math.radians(nt["ang"]))))
            out.append(text_block(x, y, ll, "dl", size=11.5))
            grow(x - bw / 2 - 4, y - bh / 2 - 2, x + bw / 2 + 4, y + bh / 2 + 2)
    if legend:
        lx = ext[2] + 14
        ly = -len(legend) * 9
        mw = max(tw(l, 11.5) for l in legend)
        for i, l in enumerate(legend):
            out.append('<text class="dt dl" x="%s" y="%s" font-size="11.5">%s</text>' % (n(lx), n(ly + i * 18 + 4), esc(l)))
        grow(lx, ly - 12, lx + mw + 6, ly + len(legend) * 18)
    pad = 8
    W, H = ext[2] - ext[0] + 2 * pad, ext[3] - ext[1] + 2 * pad
    body = '<g transform="translate(%s,%s)">%s</g>' % (n(pad - ext[0]), n(pad - ext[1]), "".join(out))
    return wrap(W, H, body, label)


# --------------------------------------------------------------------------- tree

def render_tree(lines, opts, label):
    gapx = float(opts.get("gapx", 14))
    gapy = float(opts.get("gapy", 52))
    root = None
    stack = []
    for ln, raw in lines:
        if not raw.strip():
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        toks = lex(raw, ln)
        if not toks or not toks[0][1]:
            raise DiagramError('line %d: tree lines must start with a quoted label, e.g. "tr"' % ln)
        nd = {"label": toks[0][0], "cls": [], "note": None, "edge": None, "kids": [], "indent": indent}
        for t, q in toks[1:]:
            if q:
                raise DiagramError("line %d: unexpected second string; use note=\"...\"" % ln)
            if t.startswith("note="):
                nd["note"] = t.split("=", 1)[1]
            elif t.startswith("edge="):
                nd["edge"] = t.split("=", 1)[1]
            elif t.startswith("class="):
                nd["cls"].append(t.split("=", 1)[1])
            else:
                nd["cls"].append(t)
        while stack and stack[-1]["indent"] >= indent:
            stack.pop()
        if stack:
            stack[-1]["kids"].append(nd)
        elif root is None:
            root = nd
        else:
            raise DiagramError("line %d: tree has more than one root" % ln)
        stack.append(nd)
    if root is None:
        raise DiagramError("empty tree")

    def measure(nd):
        nd["lines"] = label_lines(nd["label"]) if nd["label"] else [""]
        bw, bh = block_size(nd["lines"])
        nd["w"] = max(bw + 18, 40)
        nd["h"] = max(bh + 12, 28)
        nd["nw"] = 0
        if nd["note"]:
            nl = label_lines(nd["note"])
            nw, nh = block_size(nl, 10.8)
            nd["nlines"], nd["nw"], nd["nh"] = nl, nw + 12, nh + 6
        own = max(nd["w"], nd["nw"])
        kids = sum(measure(k) for k in nd["kids"]) + gapx * max(0, len(nd["kids"]) - 1)
        nd["sw"] = max(own, kids)
        return nd["sw"]

    def depth_heights(nd, d, acc, nacc):
        acc[d] = max(acc.get(d, 0), nd["h"])
        nacc[d] = max(nacc.get(d, 0), (nd["nh"] + 4) if nd["note"] else 0)
        for k in nd["kids"]:
            depth_heights(k, d + 1, acc, nacc)

    measure(root)
    hs, nhs = {}, {}
    depth_heights(root, 0, hs, nhs)
    ys = {}
    y = 6.0
    for d in sorted(hs):
        ys[d] = y + nhs[d]          # top of the node band at this depth (notes sit just above)
        y += nhs[d] + hs[d] + gapy - 24
    out_e, out_n = [], []

    def place(nd, x0, d):
        kids_w = sum(k["sw"] for k in nd["kids"]) + gapx * max(0, len(nd["kids"]) - 1)
        nd["cx"] = x0 + nd["sw"] / 2
        nd["top"] = ys[d]
        nd["cy"] = nd["top"] + nd["h"] / 2
        kx = x0 + (nd["sw"] - kids_w) / 2
        for k in nd["kids"]:
            place(k, kx, d + 1)
            kx += k["sw"] + gapx
            ecls = "de " + (" ".join(c for c in k["cls"] if c in ("hl", "dim", "bad", "ok", "accent")))
            x1, y1 = nd["cx"], nd["top"] + nd["h"]
            x2, y2 = k["cx"], k["top"] - ((k["nh"] + 4) if k["note"] else 0)
            out_e.append('<path class="%s" d="M%s,%s L%s,%s"/>' % (ecls, n(x1), n(y1), n(x2), n(y2)))
            out_e.append(arrow_head(x2, y2, math.atan2(y2 - y1, x2 - x1), " ".join(c for c in k["cls"] if c in ("bad", "ok", "accent"))))
            if k["edge"]:
                out_n.append(text_block((x1 + x2) / 2 + 10, (y1 + y2) / 2, [k["edge"]], "dl muted", size=10.8))
        cls = "dn n-box tnode " + " ".join(nd["cls"])
        out_n.append('<rect class="%s" x="%s" y="%s" width="%s" height="%s" rx="7"/>' % (
            cls, n(nd["cx"] - nd["w"] / 2), n(nd["top"]), n(nd["w"]), n(nd["h"])))
        out_n.append(text_block(nd["cx"], nd["cy"], nd["lines"], "dnt " + " ".join(nd["cls"])))
        if nd["note"]:
            ny = nd["top"] - nd["nh"] - 4
            out_n.append('<rect class="dtnote" x="%s" y="%s" width="%s" height="%s" rx="5"/>' % (
                n(nd["cx"] - nd["nw"] / 2), n(ny), n(nd["nw"]), n(nd["nh"])))
            out_n.append(text_block(nd["cx"], ny + nd["nh"] / 2, nd["nlines"], "dl", size=10.8))

    place(root, 8, 0)
    W = root["sw"] + 16
    H = y - (gapy - 24) + 8
    return wrap(W, H, "".join(out_e) + "".join(out_n), label)


# --------------------------------------------------------------------------- bits

def render_bits(lines, opts, label):
    fields = []
    for ln, raw in lines:
        toks = lex(raw, ln)
        if not toks:
            continue
        try:
            bits = int(toks[0][0])
        except ValueError:
            raise DiagramError('line %d: bits lines look like: 41 "timestamp" "ms since epoch" [c2]' % ln)
        strs = [t for t, q in toks[1:] if q]
        flags = [t for t, q in toks[1:] if not q]
        fields.append({"bits": bits, "name": strs[0] if strs else "", "sub": strs[1] if len(strs) > 1 else "", "flags": flags})
    total = sum(f["bits"] for f in fields)
    width = float(opts.get("width", 700))
    minw = [max(tw(f["name"]) + 16, tw(f["sub"], 10.8) + 10, 34) for f in fields]
    ws = [max(m, width * f["bits"] / total) for f, m in zip(fields, minw)]
    scale = width / sum(ws)
    if scale < 1:  # shrink only the stretchable ones
        extra = sum(ws) - width
        flex = [max(0, w - m) for w, m in zip(ws, minw)]
        tot = sum(flex) or 1
        ws = [w - extra * fl / tot for w, fl in zip(ws, flex)]
    out = []
    x = 8.0
    for i, (f, w) in enumerate(zip(fields, ws)):
        cls = "dbit c%s %s" % ((i % 6) + 1, " ".join(f["flags"]))
        out.append('<rect class="%s" x="%s" y="26" width="%s" height="40"/>' % (cls, n(x), n(w)))
        out.append(text_block(x + w / 2, 14, ["%d bit%s" % (f["bits"], "" if f["bits"] == 1 else "s")], "dl muted", size=11))
        out.append(text_block(x + w / 2, 46, [f["name"]], "dnt"))
        if f["sub"]:
            out.append(text_block(x + w / 2, 78, [f["sub"]], "dl muted", size=10.8))
        x += w
    return wrap(x + 8, 90 if any(f["sub"] for f in fields) else 74, "".join(out), label)


# --------------------------------------------------------------------------- buckets

def render_buckets(lines, opts, label):
    cols, marks = [], []
    limit = opts.get("limit")
    for ln, raw in lines:
        toks = lex(raw, ln)
        if not toks:
            continue
        if toks[0][0] == "mark" and not toks[0][1]:
            marks.append({"a": float(toks[1][0]), "b": float(toks[2][0]), "label": next((t for t, q in toks[3:] if q), ""),
                          "flags": [t for t, q in toks[3:] if not q]})
            continue
        if not toks[0][1]:
            raise DiagramError('line %d: bucket lines look like: "1:00:01" ok=3 drop=2' % ln)
        c = {"label": toks[0][0], "ok": 0, "drop": 0, "queued": 0, "x": None}
        for t, q in toks[1:]:
            if "=" in t:
                k, v = t.split("=", 1)
                if k not in c:
                    raise DiagramError("line %d: unknown bucket key %s" % (ln, k))
                c[k] = float(v) if k == "x" else int(v)
        cols.append(c)
    sq, gap, colw = 20, 4, float(opts.get("colw", 96))
    maxn = max([c["ok"] + c["drop"] + c["queued"] for c in cols] + [1])
    top = 30 + (26 if marks else 0)
    base = top + maxn * (sq + gap) + 6
    out = []
    x0 = 46.0
    W = x0 + len(cols) * colw + 16
    out.append('<path class="daxis" d="M%s,%s H%s"/>' % (n(x0 - 10), n(base), n(W - 8)))
    out.append(arrow_head(W - 6, base, 0, "muted"))
    for i, c in enumerate(cols):
        cx = x0 + i * colw + colw / 2
        sx = cx if c["x"] is None else x0 + c["x"] * colw   # x=<pos> moves the stack (in column units from the left edge)
        yy = base - 6 - sq
        for kind in ("ok", "queued", "drop"):
            for _ in range(c[kind]):
                out.append('<rect class="dsq %s" x="%s" y="%s" width="%s" height="%s" rx="3"/>' % (kind, n(sx - sq / 2), n(yy), sq, sq))
                yy -= sq + gap
        out.append(text_block(cx, base + 14, label_lines(c["label"]), "dl", size=11))
        out.append('<path class="daxis" d="M%s,%s v5"/>' % (n(x0 + i * colw), n(base)))
    if limit:
        ly = base - 6 - int(limit) * (sq + gap) + gap / 2
        out.append('<path class="de dashed bad" d="M%s,%s H%s"/>' % (n(x0 - 10), n(ly), n(W - 12)))
        out.append('<text class="dt dl bad" x="%s" y="%s" font-size="11" text-anchor="end">limit %s</text>' % (n(W - 12), n(ly - 4), esc(limit)))
    for m in marks:
        xa, xb = x0 + m["a"] * colw, x0 + m["b"] * colw
        y = 22
        out.append('<path class="de accent" d="M%s,%s v-8 H%s v8"/>' % (n(xa), n(y + 8), n(xb)))
        out.append('<rect class="dmark" x="%s" y="%s" width="%s" height="%s"/>' % (n(xa), n(y), n(xb - xa), n(base - y)))
        out.append(text_block((xa + xb) / 2, 9, [m["label"]], "dl accent", size=11))
    lgx = x0
    lgy = base + 34
    out.append('<rect class="dsq ok" x="%s" y="%s" width="12" height="12" rx="2"/><text class="dt dl" x="%s" y="%s" font-size="11">accepted</text>' % (n(lgx), n(lgy), n(lgx + 17), n(lgy + 10)))
    out.append('<rect class="dsq drop" x="%s" y="%s" width="12" height="12" rx="2"/><text class="dt dl" x="%s" y="%s" font-size="11">rejected</text>' % (n(lgx + 86), n(lgy), n(lgx + 103), n(lgy + 10)))
    return wrap(W, lgy + 20, "".join(out), label)


# --------------------------------------------------------------------------- entry

RENDERERS = {"flow": render_flow, "seq": render_seq, "ring": render_ring, "tree": render_tree,
             "bits": render_bits, "buckets": render_buckets}


def render(dsl, dtype="flow", opts=None, label="diagram"):
    opts = dict(opts or {})
    lines = []
    for i, raw in enumerate(dsl.split("\n"), 1):
        s = raw.rstrip()
        if not s.strip() or s.strip().startswith("#"):
            continue
        lines.append((i, s if dtype == "tree" else s.strip()))
    if dtype not in RENDERERS:
        raise DiagramError("unknown diagram type '%s' (use %s)" % (dtype, ", ".join(sorted(RENDERERS))))
    if dtype == "tree":
        # normalise indentation relative to the first line
        base = min(len(s) - len(s.lstrip(" ")) for _, s in lines) if lines else 0
        lines = [(i, s[base:]) for i, s in lines]
    return RENDERERS[dtype](lines, opts, label)


DIAGRAM_RE = re.compile(r"<diagram\b([^>]*)>(.*?)</diagram>", re.S)
ATTR_RE = re.compile(r'([a-zA-Z_][\w-]*)\s*=\s*"([^"]*)"')


def replace_diagrams(html_text, where=""):
    """Replace every <diagram ...>DSL</diagram> block with a <figure> containing inline SVG.
    Returns (new_html, errors, count)."""
    errors = []
    count = [0]

    def sub(m):
        attrs = dict(ATTR_RE.findall(m.group(1)))
        dtype = attrs.pop("type", "flow")
        caption = attrs.pop("caption", "")
        alt = attrs.pop("alt", "") or caption or "diagram"
        dsl = html.unescape(m.group(2))
        count[0] += 1
        try:
            svg = render(dsl, dtype, attrs, alt)
        except DiagramError as e:
            errors.append("%s diagram #%d (%s): %s" % (where, count[0], caption[:50], e))
            return '<pre class="dg-error">Diagram error: %s</pre>' % esc(e)
        except Exception as e:  # noqa
            errors.append("%s diagram #%d (%s): internal error %r" % (where, count[0], caption[:50], e))
            return '<pre class="dg-error">Diagram error: %s</pre>' % esc(repr(e))
        cap = "<figcaption>%s</figcaption>" % caption if caption else ""
        return '<figure class="fig"><div class="figscroll" tabindex="0" role="group" aria-label="%s">%s</div>%s</figure>' % (esc(alt), svg, cap)

    return DIAGRAM_RE.sub(sub, html_text), errors, count[0]


if __name__ == "__main__":
    src = open(sys.argv[1], encoding="utf-8").read() if len(sys.argv) > 1 else sys.stdin.read()
    out, errs, cnt = replace_diagrams(src, "cli")
    sys.stdout.write(out)
    for e in errs:
        sys.stderr.write("ERROR: " + e + "\n")
    sys.stderr.write("%d diagram(s), %d error(s)\n" % (cnt, len(errs)))
