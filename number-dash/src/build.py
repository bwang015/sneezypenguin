#!/usr/bin/env python3
"""Bundle src/*.js into a single self-contained index.html. No npm required."""
import re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")

EXPORT_RE = re.compile(
    r"^export\s+(?:async\s+)?(?:function\s+|const\s+|let\s+|var\s+|class\s+|default\s+)?(\w+)",
    re.M,
)

def export_names(src):
    names = []
    for m in EXPORT_RE.finditer(src):
        names.append(m.group(1))
    # unique, stable order
    seen = set()
    out = []
    for n in names:
        if n not in seen and n != "default":
            seen.add(n)
            out.append(n)
    return out

def strip_module(src):
    # drop import lines; turn exports into ordinary bindings
    lines = []
    for line in src.splitlines(True):
        if re.match(r"^\s*import\s+", line):
            continue
        line = re.sub(r"^export\s+default\s+", "", line)
        line = re.sub(r"^export\s+", "", line)
        lines.append(line)
    return "".join(lines)

order = (("adaptive.js", "Adapt"), ("save.js", "Save"), ("game.js", None))
parts = []
for name, ns in order:
    raw = open(os.path.join(SRC, name), encoding="utf-8").read()
    names = export_names(raw)
    body = strip_module(raw)
    chunk = "/* ---- " + name + " ---- */\n" + body
    if ns and names:
        chunk += "\nconst " + ns + " = { " + ", ".join(names) + " };\n"
    parts.append(chunk)
bundle = "(function(){\n'use strict';\n" + "\n".join(parts) + "\n})();\n"

shell = open(os.path.join(SRC, "index.src.html"), encoding="utf-8").read()
if "/*BUNDLE*/" not in shell:
    raise SystemExit("index.src.html missing /*BUNDLE*/ marker")
html = shell.replace("/*BUNDLE*/", bundle)
out = os.path.join(ROOT, "index.html")
open(out, "w", encoding="utf-8").write(html)
print("wrote", out, "bytes", len(html))
print("Adapt:", ", ".join(export_names(open(os.path.join(SRC, "adaptive.js"), encoding="utf-8").read())))
print("Save:", ", ".join(export_names(open(os.path.join(SRC, "save.js"), encoding="utf-8").read())))
