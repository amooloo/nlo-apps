#!/usr/bin/env python3
"""Checks the built page in a real browser (Chromium through Playwright):
   1. every document, in English and Spanish, prints the same wording the old app printed (test/legacy-print.json,
      recorded from the old page on 27 Dec 2026) - title, subtitle, field labels, note, every numbered item,
      authorizations, the closing line and the signature labels;
   2. no document needs more sheets than it did before, nothing runs off a sheet, and the PDF Chromium makes
      has exactly the sheets shown on screen;
   3. the page runs without errors.
   Run:  python3 build.py && python3 test/check.py          (needs: pip install playwright pypdf)"""
import io, json, os, re, sys
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

here = os.path.dirname(os.path.abspath(__file__))
page_file = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, '..', 'dist', 'artifact', 'nlo-postop-consent.html')
legacy = json.load(open(os.path.join(here, 'legacy-print.json'), encoding='utf-8'))
fails, checks = [], 0
def ok(cond, msg):
    global checks
    checks += 1
    if not cond: fails.append(msg)

GRAB = """()=>{const q=s=>[...document.querySelectorAll('#pages '+s)];const tx=e=>e.textContent.replace(/\\s+/g,' ').trim();
  const one=s=>{const e=document.querySelector('#pages '+s);return e?tx(e):''};
  return {kind:one('.p-kind'),title:one('.p-title'),sub:one('.p-sub'),info:q('.p-field dt').map(tx),note:q('.p-note').map(tx),
    sect:q('.p-h').map(tx),items:q('.p-item > div').map(tx),nums:q('.p-item .n').map(tx),auth:q('.p-auth > div').map(tx),
    ack:one('.p-ack'),sig:q('.p-sign div').map(tx),sheets:q('.sheet').length,
    over:q('.sheet-body').filter(b=>b.scrollHeight>b.clientHeight).length, foot:q('.sheet-foot').map(tx)}}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + os.path.abspath(page_file))
    pg.wait_for_function("document.fonts.status==='loaded' && document.fonts.check('600 12px \"Inter Variable\"')")
    pg.wait_for_timeout(300)
    rows = []
    for key, old in legacy.items():
        lang, did = key.split(':')
        pg.evaluate("([l,i])=>{NLOPC.setLang(l);NLOPC.go(i)}", [lang, did])
        pg.wait_for_function("i=>NLOPC.state.id===i", arg=did)
        pg.evaluate("NLOPC.paginate()")
        new = pg.evaluate(GRAB)
        full = [new['title'], new['kind'] + ' — ' + new['title'], new['kind'] + ': ' + new['title']]
        raw = pg.evaluate("i=>{const d=PC_DOCS.find(x=>x.id===i);return (NLOPC.state.lang==='es'&&d.title.es)||d.title.en}", did)
        ok(old['title'] in full or raw.endswith(old['title']), f'{key}: title "{new["kind"]} / {new["title"]}" vs "{old["title"]}"')
        ok(raw in full, f'{key}: the full title is no longer on the page: {raw}')
        ok(new['sub'] == old['sub'], f'{key}: subtitle differs')
        labels = [l.rstrip(':') for l in old['info']]
        it = iter(new['info'])
        ok(all(l in it for l in labels), f'{key}: field labels {labels} not all on the page in order: {new["info"]}')
        ok(new['note'] == old['note'], f'{key}: note differs')
        ok(new['items'] == old['items'], f'{key}: numbered items differ')
        ok(new['nums'] == [str(i + 1) for i in range(len(old['items']))], f'{key}: numbering is off')
        ok(new['auth'] == old['auth'], f'{key}: authorizations differ')
        ok(new['ack'] == old['ack'], f'{key}: closing line differs')
        ok(new['sig'] == old['sig'], f'{key}: signature labels differ: {new["sig"]} vs {old["sig"]}')
        if lang == 'en': ok(new['sect'] == old['sect'], f'{key}: section headings differ')
        ok(new['over'] == 0, f'{key}: text runs off a sheet')
        ok(new['sheets'] <= old['pages'], f'{key}: {new["sheets"]} sheets, the old page printed {old["pages"]}')
        pdf = PdfReader(io.BytesIO(pg.pdf(prefer_css_page_size=True, print_background=True)))
        ok(len(pdf.pages) == new['sheets'], f'{key}: PDF has {len(pdf.pages)} pages, screen shows {new["sheets"]}')
        box = pdf.pages[0].mediabox
        ok(abs(float(box.width) - 612) < 1 and abs(float(box.height) - 792) < 1, f'{key}: PDF page is not US Letter')
        text = re.sub(r'\s+', ' ', ' '.join(pp.extract_text() for pp in pdf.pages))
        ok(new['title'][:12] in text and 'Gainesville' in text, f'{key}: PDF text is missing the title or footer')
        rows.append((key, old['pages'], new['sheets']))
    # --- how it behaves ---
    pg.evaluate("NLOPC.setLang('en');NLOPC.go('postop-expander')"); pg.wait_for_function("NLOPC.state.id==='postop-expander'")
    ok(pg.input_value('#f2') == pg.evaluate("(()=>{const d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)})()"), 'the visit date does not start on today')
    ok(pg.locator('#pages .p-day').count() == 0, 'a tracker shows before any days are entered')
    pg.fill('#f2', '2027-01-04'); pg.fill('#f6', '28'); pg.select_option('#f7', '1'); pg.wait_for_timeout(150)
    ok(pg.locator('#pages .p-day').count() == 28, 'tracker does not have 28 days')
    ok(pg.locator('#pages .p-day .p-box').count() == 56, 'tracker does not have 56 boxes')
    ok(pg.locator('#pages .p-day b').first.text_content() == 'Mon 1/4', 'tracker does not start on the visit date')
    ok(pg.locator('#f8').text_content() == '56' and 'Total of 56 turns over 28 days (2/day)' in pg.locator('#pages .p-chart-sum').text_content(), 'total turns is wrong')
    pg.fill('#f6', '100'); pg.select_option('#f7', '2'); pg.wait_for_timeout(150)
    ok(pg.locator('#pages .p-day').count() == 100 and pg.evaluate(GRAB)['over'] == 0, 'a 100-day tracker does not lay out cleanly')
    pg.fill('#f6', '101'); pg.wait_for_timeout(150)
    ok(pg.locator('#pages .p-day').count() == 0, 'more than 100 days should not draw a tracker')
    # MARPE: the two slower paces (one swing every other day; two swings a week)
    pg.evaluate("NLOPC.go('postop-marpe')"); pg.wait_for_function("NLOPC.state.id==='postop-marpe'")
    first = "1–2 swings per day at home, every day, starting today. Do NOT skip days."
    ok(first in pg.locator('#pages .p-item').first.text_content(), 'MARPE: the usual schedule line is not the default')
    pg.fill('#f2', '2027-01-04'); pg.fill('#f6', '21'); pg.select_option('#f7', '3'); pg.wait_for_timeout(150)
    ok(pg.locator('#pages .p-day').count() == 21 and pg.locator('#pages .p-day .p-box').count() == 11 and pg.locator('#pages .p-day.rest').count() == 10, 'MARPE every other day: 21 days should have 11 swing days and 10 rest days')
    ok(pg.locator('#f8').text_content() == '11' and 'Total of 11 swings over 21 days (1 every other day)' in pg.locator('#pages .p-chart-sum').text_content(), 'MARPE every other day: total is wrong')
    ok(pg.locator('#pages .p-item > div').first.text_content() == 'Schedule: 1 swing every other day at home. Each swing = 1/12 mm. 12 swings = 1 mm. 6 swings = 0.5 mm.', 'MARPE every other day: schedule line')
    ok('Do NOT skip days' not in pg.locator('#pages').text_content(), 'MARPE every other day: the page still says not to skip days')
    ok('1 swing every other day' in pg.locator('#pages .p-info').text_content(), 'MARPE every other day: the pace is not in the fields')
    pg.select_option('#f7', '4'); pg.wait_for_timeout(150)
    ok(pg.locator('#pages .p-day .p-box').count() == 6 and pg.locator('#f8').text_content() == '6', 'MARPE 2 a week: 21 days should have 6 swings')
    ok(pg.locator('#pages .p-day:not(.rest) b').all_text_contents() == ['Mon 1/4', 'Thu 1/7', 'Mon 1/11', 'Thu 1/14', 'Mon 1/18', 'Thu 1/21'], 'MARPE 2 a week: swing days are not the 1st and 4th day of each week')
    ok(pg.locator('#pages .p-item > div').first.text_content().startswith('Schedule: 2 swings per week at home. Each swing = 1/12 mm.'), 'MARPE 2 a week: schedule line')
    ok('2 swings / week' in pg.locator('#pages .p-info').text_content() and 'very slow' not in pg.locator('#pages').text_content(), 'MARPE 2 a week: "(very slow)" should stay off the patient page')
    ok('Total of 6 swings over 21 days (2/week)' in pg.locator('#pages .p-chart-sum').text_content(), 'MARPE 2 a week: total line')
    pg.click('#langSeg [data-lang=es]'); pg.wait_for_timeout(100)
    ok(pg.locator('#pages .p-item > div').first.text_content().startswith('Cronograma: 2 giros por semana en casa. Cada giro = 1/12 mm.') and '(2/semana)' in pg.locator('#pages .p-chart-sum').text_content(), 'MARPE 2 a week: Spanish')
    pg.select_option('#f7', '3'); pg.wait_for_timeout(100)
    ok(pg.locator('#pages .p-item > div').first.text_content().startswith('Cronograma: 1 giro cada dos días en casa.') and '(1 cada dos días)' in pg.locator('#pages .p-chart-sum').text_content(), 'MARPE every other day: Spanish')
    pg.click('#langSeg [data-lang=en]'); pg.select_option('#f7', '1'); pg.wait_for_timeout(150)
    ok(first in pg.locator('#pages .p-item').first.text_content() and pg.locator('#pages .p-day .p-box').count() == 42 and pg.locator('#pages .p-day.rest').count() == 0, 'MARPE: going back to 2 a day does not restore the usual page')
    ok(pg.evaluate(GRAB)['over'] == 0, 'MARPE: text runs off a sheet')
    pg.evaluate("NLOPC.go('postop-mse')"); pg.wait_for_function("NLOPC.state.id==='postop-mse'")
    ok(pg.locator('#f7 option').count() == 2, 'the slower paces should be on the MARPE sheet only')
    pg.evaluate("NLOPC.go('consent-tad')"); pg.wait_for_function("NLOPC.state.id==='consent-tad'")
    ok(pg.locator('#pages .p-opt.on').count() == 0, 'a yes/no answer starts ticked')
    ok(pg.locator('#pages .p-opt').count() == 4, 'the two yes/no questions are not on the page')
    pg.click('#inspIn .row:has(#f7l) .seg button:nth-child(1)'); pg.wait_for_timeout(100)
    ok(pg.locator('#pages .p-opt.on').all_text_contents() == ['Yes'], 'a chosen answer is not ticked on the page')
    pg.click('#inspIn .row:has(#f7l) .seg button:nth-child(1)'); pg.wait_for_timeout(100)
    ok(pg.locator('#pages .p-opt.on').count() == 0, 'pressing the answer again does not clear it')
    pg.fill('#f0', 'Pat <b>Test</b> & Co'); pg.wait_for_timeout(100)
    ok(pg.locator('#pages .p-field dd').first.text_content() == 'Pat <b>Test</b> & Co' and pg.locator('#pages dd b').count() == 0, 'typed text is not shown as plain text')
    pg.select_option('#f5', '2'); pg.wait_for_timeout(100)
    ok('3 TADs' in pg.locator('#pages .p-info').text_content(), 'a picked option is not on the page')
    pg.evaluate("NLOPC.go('postop-braces')"); pg.wait_for_function("NLOPC.state.id==='postop-braces'")
    pg.evaluate("NLOPC.go('consent-tad')"); pg.wait_for_function("NLOPC.state.id==='consent-tad'")
    ok(pg.input_value('#f0') == 'Pat <b>Test</b> & Co', 'what was typed is lost when you look at another document')
    pg.click('#clearBtn'); pg.wait_for_timeout(100)
    ok(pg.input_value('#f0') == '' and pg.input_value('#f5') == '0', 'Clear does not empty the fields')
    pg.click('#langSeg [data-lang=es]'); pg.wait_for_timeout(100)
    ok(pg.locator('#pages .p-title').text_content() == 'TAD / Mini-Implante', 'Español does not switch the page')
    ok(pg.locator('#inspIn label').first.text_content() == 'Patient Name', 'the staff panel should stay in English')
    ok(pg.evaluate("localStorage.getItem('nlo-pc-lang')") == 'es', 'the language choice is not remembered')
    # (the shared Ask AISA button, on the repo build only, keeps its own two notes; they are not this app's)
    ok(pg.evaluate("Object.keys(localStorage).concat(Object.keys(sessionStorage)).filter(k=>!/aisa/i.test(k)).join()") == 'nlo-pc-lang', 'something other than the language choice was stored')
    pg.reload(); pg.wait_for_function("window.NLOPC && NLOPC.state.id==='consent-tad'")
    ok(pg.evaluate("NLOPC.state.lang") == 'es' and pg.input_value('#f0') == '', 'after a reload: language kept, typed text gone')
    pg.fill('#q', 'sleep'); pg.wait_for_timeout(100)
    ok(pg.locator('.nav-item:not(.home)').all_text_contents() == ['Sleep Apnea / Appliance'], 'search does not narrow the list')
    pg.fill('#q', 'zzzz'); pg.wait_for_timeout(100)
    ok(pg.locator('.nav-empty').count() == 1, 'no empty message when nothing matches')
    pg.fill('#q', ''); pg.click('.nav-item.home'); pg.wait_for_timeout(100)
    ok(pg.locator('.tile').count() == 22 and pg.locator('#work').is_hidden(), 'the library does not list all 22 documents')
    pg.evaluate("NLOPC.setLang('en')")
    ok(not errs, f'page errors: {errs}')
    b.close()

for r in rows: print('%-28s was %d  now %d' % r)
print(f'{checks - len(fails)} of {checks} checks passed')
for f in fails: print('FAIL', f)
sys.exit(1 if fails else 0)
