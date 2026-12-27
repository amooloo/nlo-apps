import re,json,collections
def act(s): return s.startswith('A-') or s.startswith('A ')
def skind(s):
    if re.search(r'Ph ?I\b(?!I)',s) or 'Intercep' in s: return 'phase1'
    if 'Ph II' in s: return 'phase2'
    if 'Lim' in s: return 'limited'
    return 'full'
CK={'Phase I':'phase1','Phase II':'phase2','Oliv Phase II':'phase2','Invisalign Phase II':'phase2','Limited':'limited','Pre-Treat':'other','Re-Treatment':'other'}
for y in (2024,2025,2026):
    R=[]
    for line in open(f'priv/sc{y}.txt'):
        m=re.search(r'\s(\d{1,2})/(\d{1,2})/(\d{4})(\s|$)',line)
        if not m or re.search(r'[AP]M',line[m.end():m.end()+14]): continue
        p=[x for x in re.split(r'\s{2,}',line[:m.start()].strip()) if x]
        R.append((p,int(m.group(1))))
    vocab=set()
    for p,_ in R:
        if len(p)==3: vocab.add(p[1]); vocab.add(p[2])
    st=collections.defaultdict(list)
    for p,mo in R:
        if len(p)==3: name,old,new=p
        elif len(p)==2:
            name,old,new=p[0],'',p[1]
            for s in vocab:
                if name.endswith(' '+s): name,old=name[:-len(s)-1],s;break
        else: continue
        if act(new) and not act(old):
            w=name.split(); k=re.sub(r'[^a-z]','',w[-1].lower())+'|'+re.sub(r'[^a-z]','',w[0].lower())
            st[k].append((mo,skind(new)))
    items=json.load(open(f'priv/ts_items_{y}.json'))
    tab=collections.Counter(); matched=0; n=0
    for i in items:
        if i['sec']!='NEW TREATMENT FEES': continue
        n+=1; ck=CK.get(i['cat'],'full'); k=i.pop('key',None); sk=None
        if k in st:
            matched+=1; mo=i['m'] or 6
            sk=min(st[k],key=lambda t:abs(t[0]-mo))[1]
        if 'phase1' in (sk,ck): kind='phase1'
        elif 'phase2' in (sk,ck): kind='phase2'
        elif ck=='other': kind='other'
        elif 'limited' in (sk,ck): kind='limited'
        else: kind='full'
        i['kind']=kind; tab[(ck,sk or 'no match',kind)]+=1
    json.dump(items,open(f'priv/ts_items_{y}.json','w'))
    byk=collections.Counter(i['kind'] for i in items if i['sec']=='NEW TREATMENT FEES')
    byc=collections.Counter(CK.get(i['cat'],'full') for i in items if i['sec']=='NEW TREATMENT FEES')
    print(y,'contracts',n,'matched to a status move',matched)
    print('   by contract type:',dict(byc)); print('   after status check:',dict(byk))
    print('   phase1 made up of:',{f'{c}/{s}':v for (c,s,k),v in tab.items() if k=='phase1'})
