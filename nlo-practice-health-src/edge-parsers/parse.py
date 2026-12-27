import re, json, sys
MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]
FIN=["collections","production","adjust","adjProduction","pd30","pd60","pd90","pd120","balance"]
PAT=["npExams","records","consults","phase1","phase2","fullTx","limited","startsTotal","startsPerExamPct","fullDebonds","placedOnObs","obsSeen","ptObs","ptPhase1","ptPhase2","ptFull","ptRet"]
def num(s): return float(s.replace("$","").replace(",","").replace("%",""))
def parse(path, year):
    fin={}; pat={}; tot={}
    for line in open(path):
        t=line.split()
        if not t: continue
        if t[0] in MONTHS and len(t)>1 and t[1] not in MONTHS:
            if t[1].startswith("$"):
                vals=[num(x) for x in t[1:10]]
                fin[t[0]]=dict(zip(FIN,vals))
            else:
                vals=[num(x) for x in t[1:18]]
                pat[t[0]]=dict(zip(PAT,vals))
        elif t[0]=="Total":
            if t[1].startswith("$"): tot["fin"]=[num(x) for x in t[1:5]]
            else: tot["pat"]=[num(x) for x in t[1:]]
    rows=[]
    for m in MONTHS:
        r={"year":year,"month":m,"label":f"{m} {str(year)[2:]}"}; r.update(fin[m]); r.update(pat[m]); rows.append(r)
    # checks
    for i,k in enumerate(FIN[:4]):
        s=sum(r[k] for r in rows); assert abs(s-tot["fin"][i])<=6, (year,k,s,tot["fin"][i])
    pk=["npExams","records","consults","phase1","phase2","fullTx","limited","startsTotal","fullDebonds","placedOnObs","obsSeen"]
    for i,k in enumerate(pk):
        s=sum(r[k] for r in rows); assert s==tot["pat"][i], (year,k,s,tot["pat"][i])
    for r in rows:
        assert abs(r["production"]-r["adjust"]-r["adjProduction"])<=1.5,(r["label"])
        assert r["phase1"]+r["phase2"]+r["fullTx"]+r["limited"]==r["startsTotal"], r["label"]
    return rows
rows=parse("pm2024.txt",2024)+parse("pm2025.txt",2025)+parse("pm2026.txt",2026)
json.dump(rows,open("pm.json","w"),indent=0)
print(len(rows),"rows OK; all totals reconcile")
for y in (2024,2025,2026):
    rr=[r for r in rows if r["year"]==y]
    print(y,"coll",sum(r["collections"] for r in rr),"prod",sum(r["production"] for r in rr),"adjprod",sum(r["adjProduction"] for r in rr),"exams",sum(r["npExams"] for r in rr),"starts",sum(r["startsTotal"] for r in rr),"debonds",sum(r["fullDebonds"] for r in rr))
