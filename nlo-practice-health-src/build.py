"""Build NLO Practice Health: one self-contained page (dist/nlo-practice-health.html).
The dashboard's own parts (page.css, body.html, calcs.js, draws.js) came from the Claude dashboard it started as; runtime.js
stands in for that runtime, store.js keeps the numbers on the NLO Cases system (Dr. A's login only), app.js is the sign-in,
the top bar and Update numbers. d3 is built in, so nothing is fetched from anyone but the suite's own two shared files
(nlo-meeting-db.js, nlo-home.js) and the pinned Firebase SDK. No number is in this page or in this repo."""
import base64, hashlib, pathlib, shutil
root = pathlib.Path(__file__).parent
src = root / 'src'
t = (src / 'template.html').read_text()
d3 = (root / 'vendor' / 'd3.min.js').read_text()
assert d3.startswith('// https://d3js.org v7.9.0')
guard = "if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('Practice Health does not open inside another page.'); }\n"
js = guard + d3.rstrip() + '\n' + '\n'.join((src / f).read_text().rstrip() + '\n' for f in ['runtime.js', 'calcs.js', 'store.js', 'draws.js', 'app.js'])
js += "\nif (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();\n"
assert '</script' not in js.lower(), 'script body must not contain </script'
css = (src / 'shell.css').read_text().rstrip() + '\n' + (src / 'page.css').read_text().rstrip()
body = (src / 'body.html').read_text().rstrip()
for mark in ['/*STYLE*/', '/*BODY*/', '/*SCRIPT*/', '__SCRIPT_HASH__', '__AUTH_FRAME__']:
    assert t.count(mark) == 1, mark
assert '<script' not in body.lower() and 'onclick=' not in body.lower(), 'the dashboard body carries no script'
# CSP: exactly this inline script (by SHA-256), so an injected script or handler can't run
h = "'sha256-" + base64.b64encode(hashlib.sha256(js.encode('utf-8')).digest()).decode() + "'"
out = (t.replace('__AUTH_FRAME__', 'https://nlo-cases.firebaseapp.com').replace('__SCRIPT_HASH__', h)
        .replace('/*STYLE*/', css).replace('/*BODY*/', body).replace('/*SCRIPT*/', js))
dist = root / 'dist'; dist.mkdir(exist_ok=True)
(dist / 'nlo-practice-health.html').write_text(out)
(dist / 'app.js').write_text(js)
for f in ['nlo-home.js', 'nlo-meeting-db.js']:
    shutil.copy(root.parent / f, dist / f)
print('built', len(out), 'bytes')
