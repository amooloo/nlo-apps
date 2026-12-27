import json,collections,datetime
KIND={'Comprehensive':'full','InSmile Comprehensive 18 mo':'full','InSmile Comprehensive 24 mo':'full','Invisalign Comprehensive':'full','NLA comprehensive':'full','NLA comprehensive (retired)':'full','Oliv Comprehensive':'full',
'Phase I':'phase1','Phase II':'phase2','Oliv Phase II':'phase2','Invisalign Phase II':'phase2','Limited':'limited','Pre-Treat':'other','Re-Treatment':'other'}
def group(cat):
    c=cat.lower()
    if 'bad debt' in c: return 'badDebt'
    if c.startswith('write'): return 'writeOff'
    if 'courtesy' in c: return 'courtesy'
    if 'discontinue' in c or 'transfer out' in c: return 'ended'
    if 'discount' in c or 'paid-in-full' in c or 'returning patient' in c: return 'discounts'
    if 'changed tx' in c or 'credit previous' in c: return 'changed'
    return 'other'
GL={'badDebt':'Bad debt write-offs','writeOff':'Other write-offs','courtesy':'Professional courtesy','ended':'Treatment ended early or transferred','discounts':'Discounts','changed':'Changed treatment plans and credits','other':'Other adjustments'}
months=[];cats=[];years=[];unk=set()
for y,files in ((2024,2),(2025,1),(2026,1)):
    it=json.load(open(f'priv/ts_items_{y}.json'))
    adj=[i for i in it if i['sec']!='NEW TREATMENT FEES']; con=[i for i in it if i['sec']=='NEW TREATMENT FEES']
    rd=collections.defaultdict(collections.Counter)
    for i in adj:
        if i['y']==y: rd[i['rep']][(i['m'],i['d'])]+=1
    known={r:c.most_common(1)[0][0] for r,c in rd.items()}
    ks=sorted(known)
    def repdate(r):
        if r in known: return known[r]
        lo=[k for k in ks if k<r]; hi=[k for k in ks if k>r]
        if lo and hi:
            a=datetime.date(y,*known[lo[-1]]); b=datetime.date(y,*known[hi[0]])
            f=(r-lo[-1])/(hi[0]-lo[-1]); d=a+(b-a)*f; return (d.month,d.day)
        return known[lo[-1]] if lo else known[hi[0]]
    M=[dict(month=f'{y}-{m:02d}',year=y,contracts=0,contractAmount=0.0,full=0,phase1=0,phase2=0,limited=0,other=0,adjustments=0.0,badDebt=0.0,writeOff=0.0,courtesy=0.0,ended=0.0,discounts=0.0,changed=0.0,otherAdj=0.0) for m in range(1,13)]
    for i in con:
        rm,rdd=repdate(i['rep']); m=rm
        if i['y']==y and abs((datetime.date(y,i['m'],i['d'])-datetime.date(y,rm,rdd)).days)<=31: m=i['m']
        k=i.get('kind') or KIND.get(i['cat']); 
        if k is None: unk.add(i['cat']); k='other'
        M[m-1]['contracts']+=1; M[m-1]['contractAmount']+=i['amount']; M[m-1][k]+=1
    C=collections.defaultdict(lambda:[0,0.0])
    for i in adj:
        m=i['m'] if i['y']==y else repdate(i['rep'])[0]
        g=group(i['cat'] or '?'); M[m-1]['adjustments']+=i['amount']; M[m-1]['otherAdj' if g=='other' else g]+=i['amount']
        C[(g,i['cat'])][0]+=1; C[(g,i['cat'])][1]+=i['amount']
    for r in M:
        for k,v in r.items():
            if isinstance(v,float): r[k]=round(v,2)
    months+=M
    for (g,c),(n,a) in C.items(): cats.append(dict(year=y,group=g,groupLabel=GL[g],category=c,count=n,amount=round(a,2)))
    ys=dict(year=y,contracts=len(con),contractAmount=round(sum(i['amount'] for i in con),2),adjustments=round(sum(i['amount'] for i in adj),2))
    for g in GL: ys[g if g!='other' else 'otherAdj']=round(sum(a for (gg,c),(n,a) in C.items() if gg==g),2)
    for k in ('full','phase1','phase2','limited','other'): ys[k]=sum(r[k] for r in M)
    years.append(ys)
    print(y,'contracts by month',[r['contracts'] for r in M],sum(r['contracts'] for r in M))
    print('   adj by month',[round(r['adjustments']) for r in M],round(sum(r['adjustments'] for r in M),2))
print('unknown kinds',unk)
for ys in years: print(ys)
json.dump(dict(months=months,cats=cats,years=years),open('priv/ts_built.json','w'))
