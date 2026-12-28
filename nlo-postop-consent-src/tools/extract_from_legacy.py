#!/usr/bin/env python3
"""One-time move of the wording out of the old single-file app (run on 27 Dec 2026).

Reads the old nlo-postop-consent.html (English in the page body, Spanish in its I18N object) and writes
src/content.js. Nothing is retyped: every sentence is copied by this script. Kept for the record; the old
page is in git history (the commit before the redesign)."""
import json, re, sys
from bs4 import BeautifulSoup

old = open(sys.argv[1], encoding='utf-8').read()
a = old.index('const I18N = ') + len('const I18N = ')
I = json.loads(old[a:old.index('\n};', a) + 2])
soup = BeautifulSoup(old, 'html.parser')

def inner(el):
    return re.sub(r'\s+', ' ', el.decode_contents()).strip()
def text(el):
    return re.sub(r'\s+', ' ', el.get_text()).strip()

side = {}
for b in soup.select('#sidebar .sb-item'):
    m = re.search(r"show\('([^']+)'\)", b['onclick'])
    t = b.find(class_='tag')
    if t: t.extract()
    side[m.group(1)] = text(b)
blurb = {}
for c in soup.select('.home-card'):
    m = re.search(r"show\('([^']+)'\)", c['onclick'])
    blurb[m.group(1)] = text(c.find('p'))

docs = []
for p in soup.select('div.panel'):
    pid = p['id']
    if pid == 'panel-home': continue
    did = pid[len('panel-'):]
    es = I['panels'].get(pid, {})
    d = {'id': did, 'kind': 'consent' if did.startswith('consent-') else 'postop'}
    d['name'] = {'en': side[did], 'es': I['sidebar'].get(did, side[did])}
    d['blurb'] = blurb[did]
    d['title'] = {'en': text(p.select_one('.section-title')), 'es': es.get('title')}
    d['sub'] = {'en': text(p.select_one('.section-sub')), 'es': es.get('sub')}
    if p.get('data-has-chart'): d['chart'] = p['data-has-chart']
    fields = []
    cue = None
    for card in p.find_all('div', class_='card', recursive=False):
        if 'sig-block' in card.get('class', []): continue
        h = text(card.select_one('.card-hdr h3'))
        badge = card.select_one('.card-hdr .badge')
        fs = card.select('.field')
        if not fs:
            if badge: cue = text(badge)
            d['section'] = h
        for f in fs:
            lab = text(f.find('label'))
            fd = {'label': {'en': lab}, 'group': h}
            if lab in I['field_labels']: fd['label']['es'] = I['field_labels'][lab]
            rg = f.select_one('.radio-group')
            inp = f.find(['input', 'select', 'textarea'])
            if rg:
                fd['type'] = 'choice'
                fd['options'] = [text(l) for l in rg.find_all('label')]
            elif inp.name == 'select':
                fd['type'] = 'select'
                fd['options'] = [text(o) for o in inp.find_all('option')]
            elif inp.name == 'textarea':
                fd['type'] = 'textarea'
            else:
                fd['type'] = inp.get('type', 'text')
            if inp is not None and inp.get('placeholder'): fd['placeholder'] = inp['placeholder']
            if inp is not None:
                if inp.has_attr('data-chart-days'): fd['role'] = 'days'
                if inp.has_attr('data-chart-turns'):
                    fd['role'] = 'turns'
                    fd['values'] = [int(o['value']) for o in inp.find_all('option')]
                if inp.has_attr('data-chart-total'): fd['role'] = 'total'
            if fd['type'] == 'textarea' or 'span2' in f.get('class', []) or 'span3' in f.get('class', []):
                fd['wide'] = True
            fields.append(fd)
    d['fields'] = fields
    if cue: d['cue'] = cue
    note = p.select_one('.card-body > .note, .card-body .note')
    if note:
        d['note'] = {'en': inner(note)}
        if es.get('note'): d['note']['es'] = es['note']
    guide = p.select_one('.guide')
    if guide:
        d['items'] = {'en': [inner(li) for li in guide.select('ol li')]}
        if es.get('instructions'): d['items']['es'] = es['instructions']
    src = p.select_one('p[style*="italic"]')
    if src: d['source'] = text(src)
    cg = p.select_one('.check-group')
    if cg:
        out = []
        for lab in cg.find_all('label'):
            for i in lab.find_all('input'): i.extract()
            out.append(inner(lab))
        d['authorizations'] = {'en': out}
    docs.append(d)

ui = I['ui']
strings = {
  'sectionPostop': {'en': 'Post-Op Instructions', 'es': ui['card_postop_instructions']},
  'sectionConsent': {'en': 'Risks & Acknowledgments', 'es': ui['card_risks_acks']},
  'sectionAuth': {'en': 'Authorizations', 'es': ui['card_authorizations']},
  'ackPostop': {'en': 'Please call our office at (352) 332-7466 if you have any questions or concerns about your post-operative care.', 'es': ui['pd_ack_postop']},
  'ackConsent': {'en': 'By signing below, the patient and/or responsible party confirms they have read, understood, and had the opportunity to ask questions about all risks, benefits, and alternatives, and voluntarily consents to treatment.', 'es': ui['pd_ack_consent']},
  'ackPhoto': {'en': 'Optional authorizations (marketing, research) are not required for treatment and may be revoked in writing at any time.', 'es': ui['pd_ack_photo']},
  'sigOrthodontist': {'en': 'Orthodontist Signature & Date', 'es': ui['sig_orthodontist_long']},
  'sigStaff': {'en': 'Staff Signature & Date', 'es': ui['sig_staff_long']},
  'sigPatient': {'en': 'Patient / Responsible Party Signature & Date', 'es': ui['sig_patient_rp_long']},
  'chartTitle': {
    'rpe': {'en': 'RPE Activation Tracker', 'es': 'Seguimiento de Activación del RPE'},
    'mse': {'en': 'MSE Activation Tracker', 'es': 'Seguimiento de Activación del MSE'},
    'marpe': {'en': 'MARPE Activation Tracker (Tiger Screw / H-Screw)', 'es': 'Seguimiento de Activación del MARPE (Tornillo Tiger / H)'}},
  'chartHelp': {'en': 'Mark off each turn as you complete it. Bring this sheet to your follow-up appointment.', 'es': 'Marque cada giro al completarlo. Traiga esta hoja a su cita de seguimiento.'},
  'day': {'en': 'Day', 'es': 'Día'},
  'dayNames': {'en': ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], 'es': ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb']},
}
js = ('/* Every word that prints, in English and Spanish. This is the one place to edit wording.\n'
      '   A Spanish list is matched to the English one line by line; where Spanish is missing the English prints. */\n'
      'var PC_TEXT = ' + json.dumps(strings, ensure_ascii=False, indent=1) + ';\n'
      'var PC_DOCS = ' + json.dumps(docs, ensure_ascii=False, indent=1) + ';\n')
open(sys.argv[2], 'w', encoding='utf-8').write(js)
print(len(docs), 'documents,', len(js), 'bytes')
