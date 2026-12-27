import re,json,collections
def raw(y):
    rows=[]
    for line in open(f'priv/sc{y}.txt'):
        m=re.search(r'\s(\d{1,2})/(\d{1,2})/(\d{4})(\s|$)',line)
        if not m or 'PM' in line[m.end():m.end()+14] or 'AM' in line[m.end():m.end()+14]: continue
        parts=[p for p in re.split(r'\s{2,}',line[:m.start()].strip()) if p]
        rows.append((parts,int(m.group(3)),int(m.group(1)),int(m.group(2))))
    return rows
def act(s): return s.startswith('A-') or s.startswith('A ')
out={};chk={}
for y in (2024,2025,2026):
    R=raw(y)
    vocab=collections.Counter()
    for p,_,_,_ in R:
        if len(p)==3: vocab[p[1]]+=1; vocab[p[2]]+=1
    rows=[];bad=0
    for p,yy,mm,dd in R:
        if len(p)==3: name,old,new=p
        elif len(p)==2:
            name,old,new=p[0],'',p[1]
            for s in vocab:
                if name.endswith(' '+s): name,old=name[:-len(s)-1],s;break
        else: bad+=1; continue
        rows.append((name,old,new,yy,mm,dd))
    r=[x for x in rows if x[3]==y]
    into=[x for x in r if act(x[2])]
    non=[x for x in into if not act(x[1])]
    fromSS=[x for x in into if x[1]=='Start Sche']
    sw=[x for x in into if act(x[1])]
    olds=collections.Counter(x[1] for x in non)
    bym=collections.Counter(x[4] for x in fromSS)
    bya=collections.Counter(x[4] for x in into)
    def kind(s):
        if 'Ph I ' in s or s.rstrip().endswith('Ph I') or re.search(r'Ph I\b(?!I)',s): return 'phase1'
        if 'Ph II' in s: return 'phase2'
        if 'Lim' in s: return 'limited'
        return 'full'
    print(y,'rows',len(rows),'bad',bad,'other-year',len(rows)-len(r),'into active',len(into),'fromSS',len(fromSS),'patients',len(set(x[0] for x in fromSS)),'switches',len(sw),'non-active->active',len(non))
    print('  old:',dict(olds.most_common()))
    print('  active statuses:',sorted(set(x[2] for x in into)))
    print('  fromSS by month:',[bym[m] for m in range(1,13)])
    print('  into active by month:',[bya[m] for m in range(1,13)])
    kinds=collections.Counter(kind(x[2]) for x in fromSS); print('  fromSS kinds:',dict(kinds))
    out[y]=[{'month':f'{y}-{m:02d}','newStarts':bym[m],
             'newFull':sum(1 for x in fromSS if x[4]==m and kind(x[2])=='full'),
             'newPhase1':sum(1 for x in fromSS if x[4]==m and kind(x[2])=='phase1'),
             'newPhase2':sum(1 for x in fromSS if x[4]==m and kind(x[2])=='phase2'),
             'newLimited':sum(1 for x in fromSS if x[4]==m and kind(x[2])=='limited'),
             'movesIntoActive':bya[m]} for m in range(1,13)]
    chk[y]={'movesIntoActive':len(into),'fromStartScheduled':len(fromSS),'patientsFromStartScheduled':len(set(x[0] for x in fromSS)),'fromRetention':olds.get('Retention',0),'switches':len(sw),'fromOther':len(non)-len(fromSS)-olds.get('Retention',0)}
json.dump({'months':out,'check':chk},open('priv/sc_counts.json','w'))
print(chk)
