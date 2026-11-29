# Which definition of "forward earnings" measures the next 12 months best? Tested with ACTUAL results standing in for
# perfect forecasts, so only the definition is tested (not the analysts). TradingView GAAP data saved for the stock page.
import json,glob,os,statistics,datetime,collections
import sys
S=sys.argv[1].rstrip("/")+"/"   # the scratchpad: az/computed.json, sdb2/q/*.json, wb/fmp-estimates.json
stocks={s['sym']:s for s in json.load(open(S+"az/computed.json"))['stocks']}
def addm(ts,k):
    d=datetime.datetime.fromtimestamp(ts,datetime.UTC); m=d.year*12+d.month-1+k; return (m//12, m%12+1)
res=collections.defaultdict(list); used=set(); jumps=[]
for f in glob.glob(S+"sdb2/q/*.json"):
    d=json.load(open(f)); d=d.get('data',d); sym=d.get('sym'); s=stocks.get(sym)
    if not s or s['market']!='us' or not s.get('fyEnd') or not s.get('hist') or not d.get('fq') or not d.get('fqEnd'): continue
    eps=[x.get('value') for x in d['fq']['series']['eps']]; n=len(eps)
    qend=[addm(d['fqEnd'],-3*(n-1-i)) for i in range(n)]            # (year, month) each quarter ends
    last=s['hist'][-1]['y']; fy={addm(s['fyEnd'],-12*(last-r['y'])):r['eps'] for r in s['hist'] if r.get('eps') is not None}
    for j in range(n-4):
        nxt=eps[j+1:j+5]
        if any(v is None for v in nxt): continue
        T=sum(nxt)
        if T<=0: continue
        y,m=qend[j]; ends=sorted(e for e in fy if (e[0]*12+e[1])>(y*12+m))
        if len(ends)<2: continue
        r=(ends[0][0]*12+ends[0][1])-(y*12+m)                      # months left in the fiscal year in progress
        if r not in (3,6,9,12) or (ends[1][0]*12+ends[1][1])-(ends[0][0]*12+ends[0][1])!=12: continue
        A,B=fy[ends[0]],fy[ends[1]]
        if A<=0 or B<=0: continue
        C=r/12*A+(1-r/12)*B
        for k,v in (('A',A),('B',B),('C',C)): res[(k,r)].append(abs(v/T-1)); res[(k,'all')].append(abs(v/T-1)); res[(k+'s','all')].append(v/T-1)
        used.add(sym)
    ys=sorted(fy); jumps+=[abs(fy[b]/fy[a]-1) for a,b in zip(ys,ys[1:]) if fy[a]>0 and fy[b]>0 and a[0]>=2021]
med=lambda v: statistics.median(v)
print(len(used),'stocks,',len(res[('A','all')]),'quarter-end dates')
for k,name in (('A','fiscal year in progress (TradingView "next FY", Seeking Alpha FY1)'),('B','the fiscal year after it'),('C','next 12 months, time-weighted (FactSet, Yardeni, TIKR)')):
    v=res[(k,'all')]; sg=res[(k+'s','all')]
    print(f"{name}\n   median miss {100*med(v):.1f}%  | within 10% of the truth: {100*sum(x<=0.1 for x in v)/len(v):.0f}% | median signed {100*med(sg):+.1f}%  | by months left 3/6/9/12: "+" / ".join(f"{100*med(res[(k,r)]):.1f}%" for r in (3,6,9,12)))
print('fiscal-year roll: median change in the earnings under the P/E', f"{100*med(jumps):.0f}%", 'over',len(jumps),'rolls; a quarter of them over', f"{100*statistics.quantiles(jumps,n=4)[2]:.0f}%")
# adjusted (consensus) against GAAP, the 9 FMP stocks
F=json.load(open(S+"wb/fmp-estimates.json"))['rows']   # {ticker: [[fiscal year end, epsAvg, analysts, revenueAvg], ...]} from FMP financial-estimates
ex={t:sym.split(':')[0] for sym,v in stocks.items() for t in F if sym.endswith(':'+t) and v.get('q') and v['q'].get('currency')=='USD' and v.get('hist') and v.get('fyEnd') and max(e for _,e,_,_ in F[t])<500}  # a consensus in another currency is left out
gap=[]
for t,e in ex.items():
    s=stocks[e+':'+t]; last=s['hist'][-1]['y']; fy={addm(s['fyEnd'],-12*(last-r['y'])):r['eps'] for r in s['hist'] if r.get('eps')}
    row=[]
    for date,epsAvg,n,rev in F[t]:
        y,m=int(date[:4]),int(date[5:7])
        g=fy.get((y,m)) or fy.get((y,m-1)) or fy.get((y,m+1)) or (fy.get((y-1,12)) if m==1 else None)
        if g and g>0 and epsAvg>0: gap.append(epsAvg/g-1); row.append(f"{y}:{100*(epsAvg/g-1):+.0f}%")
    # today: TradingView's forward number against a 12-month blend of FMP's two years
    q=s['q']; now=datetime.date(2026,11,27); fut=sorted((d,e) for d,e,_,_ in F[t] if d>now.isoformat())[:2]
    d1=datetime.date.fromisoformat(fut[0][0]); r=max(0,(d1-now).days/365.25); ntm=r*fut[0][1]+(1-r)*fut[1][1]
    print(f"{t}: consensus (adjusted) vs GAAP by year {' '.join(row)} | price {q['close']}, TradingView next-FY EPS {q.get('earnings_per_share_forecast_next_fy')}, FMP {fut[0][0]} {fut[0][1]} / {fut[1][0]} {fut[1][1]}; months left {12*r:.1f}; P/E on year in progress {q['close']/fut[0][1]:.1f}, on next year {q['close']/fut[1][1]:.1f}, on next 12 months {q['close']/ntm:.1f}")
print('adjusted consensus over GAAP actual: median', f"{100*med(gap):+.0f}%", 'over',len(gap),'stock-years')
