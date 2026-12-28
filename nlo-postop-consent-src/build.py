#!/usr/bin/env python3
"""Assemble Post-Op & Consents into one HTML file.
   dist/nlo-postop-consent.html           the page for the nlo-apps repo (copy it to the repo root)
   dist/artifact/nlo-postop-consent.html  the same page without the NLO Apps button and Ask AISA, for a preview"""
import base64, os, sys
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'src')
def rd(n): return open(os.path.join(src, n), encoding='utf-8').read()

logo = rd('logo.datauri').strip()
assert logo.startswith('data:image/png;base64,')
font = base64.b64encode(open(os.path.join(src, 'inter-latin.woff2'), 'rb').read()).decode()
face = ("@font-face{font-family:'Inter Variable';font-style:normal;font-weight:100 900;font-display:block;"
        "src:url(data:font/woff2;base64," + font + ") format('woff2')}\n")
css = face + rd('app.css')
js = "var NLO_LOGO = '" + logo + "';\n" + '\n'.join(rd(n) for n in ['content.js', 'icons.js', 'app.js'])
assert '</script' not in js.lower()
body = rd('body.html')
room = """<style id="nlo-home-room">
/* The NLO Apps button (nlo-home.js) sits in the top-left corner: keep this app's header clear of it. */
@media screen{
html.nlo-home-on .side-head{padding-top:var(--nlo-home-drop)}
}
@media screen and (max-width:1180px){
html.nlo-home-on .side-head{padding-top:16px}
html.nlo-home-on .bar{padding-left:var(--nlo-home-space)}
html.nlo-home-on .side{z-index:2147483001}
}
</style>"""

def page(extra_head, tail, meta=''):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#F5F5F7">
<title>Post-Op &amp; Consents — Next Level Orthodontics</title>
{meta}<style>
{css}</style>
{extra_head}</head>
<body>
{body}<script>
{js}</script>
{tail}</body>
</html>
"""

full = page(room + '\n', '<script src="nlo-home.js" defer></script>\n<script src="nlo-aisa.js" defer></script>\n')
# The preview (a claude.ai artifact): its frame cannot open the print window, so the Print button is replaced by a note;
# what was typed is put back if the preview is republished while open.
art_head = '''<style>#printBtn{display:none!important}
.bar::after{content:"Preview. Printing works in NLO Apps.";flex:none;font-size:12.5px;color:#6E6E73;white-space:nowrap}
@media (max-width:760px){.bar::after{display:none}}</style>
'''
art_tail = '''<script>
(function(){var h=window.claude&&window.claude.hot;if(!h||!window.NLOPC)return;
try{h.snapshot(function(){return {values:NLOPC.state.values};});}catch(e){}
try{h.ready(function(d){if(d&&d.values){for(var k in d.values)NLOPC.state.values[k]=d.values[k];NLOPC.reopen();}});}catch(e){}})();
</script>
'''
art_meta = ('<meta name="claude:search" content="Post-Op and Consents for an orthodontic office: a library of post-op instruction sheets '
            'and informed consent forms. Pick a document, fill in the patient details in a side panel, and see the US Letter page '
            'update live, in English or Spanish. Clean light Apple-style layout with a sidebar, search and a paper preview.">\n')
art = page(art_head, art_tail, art_meta)
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'dist')
os.makedirs(os.path.join(out, 'artifact'), exist_ok=True)
open(os.path.join(out, 'nlo-postop-consent.html'), 'w', encoding='utf-8').write(full)
open(os.path.join(out, 'artifact', 'nlo-postop-consent.html'), 'w', encoding='utf-8').write(art)
print('built', len(full), 'bytes;', 'preview', len(art), 'bytes')
