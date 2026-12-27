import re,json,sys,collections
SEC=['ADJUSTED TREATMENT FEE TOTALS','NEW TREATMENT FEES','CHANGED TREATMENT FEES','TREATMENT FEE ADJUSTMENTS','MISCELLANEOUS CHARGES','MISCELLANEOUS ADJUSTMENTS','RECEIPTS','RECEIPT ADJUSTMENTS','ACCOUNT BALANCE PROOF']
money=r'\(?-?\$[\d,]+\.\d\d\)?'
def amt(s):
    neg=s.startswith('(') or '-' in s
    v=float(re.sub(r'[^\d.]','',s)); return -v if neg else v
def namekey(text):
    nm=re.split(r'\s{2,}',text.strip())[0]
    if ',' not in nm: return '?|'+nm.lower()
    last,first=nm.split(',',1); f=first.strip().split()
    return re.sub(r'[^a-z]','',last.lower())+'|'+(re.sub(r'[^a-z]','',f[0].lower()) if f else '')
def parse(files):
    sec=None;cat=None;items=[];summ=collections.OrderedDict();proof={}
    for f in files:
        for line in open(f):
            s=line.strip()
            if s in SEC: sec=s;cat=None;continue
            if not s or s.startswith('Page ') or s.startswith('Transaction Summary') or s.startswith('Description') or re.match(r'Patient\s+(Res|Bus) Party',s) or s.startswith('Reports :') or s.startswith('Next Level'): continue
            if sec=='ACCOUNT BALANCE PROOF':
                m=re.match(r'\(?([a-p])\)\s*(.*?)\s+('+money+')$',s)
                if m: proof[m.group(1)]=amt(m.group(3))
                m=re.match(r'Ending Account Balance.*?('+money+')$',s)
                if m: proof['end']=amt(m.group(1))
                continue
            if sec is None: continue
            # detail line: ... $amount  Desc  m/d/yyyy  report#
            m=re.search(r'('+money+r')\s+(.*?)\s+(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{3,4})\s*$',s)
            if m:
                it={'sec':sec,'cat':cat,'amount':amt(m.group(1)),'y':int(m.group(5)),'m':int(m.group(3)),'d':int(m.group(4)),'rep':int(m.group(6))}
                if sec=='NEW TREATMENT FEES': it['key']=namekey(s[:m.start(1)])
                items.append(it);continue
            m=re.search(r'('+money+r')\s+([A-Za-z][^$]*?)\s+(\d{4})\s*$',s)
            if m and sec=='NEW TREATMENT FEES':
                items.append({'sec':sec,'cat':cat,'amount':amt(m.group(1)),'y':None,'m':None,'d':None,'rep':int(m.group(3)),'key':namekey(s[:m.start(1)])});continue
            # category summary line: name count avg amount (amount may wrap)
            m=re.match(r'^(.*?)\s+(\d+)\s+('+money+r')\s+(\(?\$[\d,]+\.?\d*\)?)\s*$',s)
            if m and m.group(1) and not m.group(1).startswith('Total'):
                cat=m.group(1).strip(); summ[(f,sec,cat)]={'count':int(m.group(2)),'avg':amt(m.group(3))}
                continue
    return items,summ,proof
if __name__=='__main__':
    y=sys.argv[1]; files=sys.argv[2:]
    items,summ,proof=parse(files)
    print('items',len(items),'proof',proof)
    by=collections.Counter((i['sec'],i['cat']) for i in items)
    tot=collections.defaultdict(float)
    for i in items: tot[(i['sec'],i['cat'])]+=i['amount']
    bad=0
    agg=collections.defaultdict(lambda:[0,0.0])
    for (f,sec,cat),v in summ.items():
        if sec in ('NEW TREATMENT FEES','TREATMENT FEE ADJUSTMENTS','MISCELLANEOUS ADJUSTMENTS'):
            agg[(sec,cat)][0]+=v['count']; agg[(sec,cat)][1]+=v['count']*v['avg']
    for k,(c,a) in agg.items():
        ok = by.get(k,0)==c and abs(tot.get(k,0)-a)<1.0
        if not ok: bad+=1
        print(('ok ' if ok else 'XX '),k[0][:12],'|',k[1],'| summary',c,round(a,2),'| detail',by.get(k,0),round(tot.get(k,0),2))
    for k in by:
        if k not in agg: print('detail-only',k,by[k])
    print('mismatches',bad)
    yrs=collections.Counter(str(i['y']) for i in items); print('years',dict(yrs))
    json.dump(items,open(f'priv/ts_items_{y}.json','w'))
