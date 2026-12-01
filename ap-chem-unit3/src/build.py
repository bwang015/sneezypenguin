#!/usr/bin/env python3
"""Inline src/ into a single index.html. Run from /workspace/apchem: python3 src/build.py"""
import glob, os, re
here = os.path.dirname(os.path.abspath(__file__))
rd = lambda p: open(os.path.join(here, p), encoding='utf-8').read()
def key(p):
    n = os.path.basename(p)[:-3]
    return [int(x) for x in n.split('.')]
topics = sorted(glob.glob(os.path.join(here, 'topics', '*.js')), key=key)
data = "\n".join(open(p, encoding='utf-8').read() for p in topics) + "\n" + rd('extra.js')
js = rd('diagrams.js') + "\n" + data + "\n" + rd('app.js')
assert '</script' not in js.lower()
html = rd('index.src.html').replace('/*CSS*/', rd('style.css')).replace('/*JS*/', js)
out = os.path.join(here, '..', 'index.html')
open(out, 'w', encoding='utf-8').write(html)
print('built', os.path.abspath(out), len(html), 'bytes')
