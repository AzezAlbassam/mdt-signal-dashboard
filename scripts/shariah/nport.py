# Latest N-PORT holdings of each fund, from SEC.
#   SEC_USER_AGENT="Name email" python3 -I scripts/shariah/nport.py <company_tickers_mf.json> <FUND ...>  > nport-latest.jsonl
# company_tickers_mf.json = https://www.sec.gov/files/company_tickers_mf.json. One JSON line per fund:
# {fund, series, cik, accession, filed, as_of, net_assets, holdings:[{name, title, lei, cusip, isin, ticker, pct, usd,
#   balance, units, cur, asset, issuer, country, collateral, on_loan}]} or {fund, err}.
import json, re, sys, time, urllib.error, urllib.request, os, xml.etree.ElementTree as ET

UA = os.environ['SEC_USER_AGENT']
LAST = int(os.environ.get('NPORT_LAST', '1'))   # plan N4: the last N reports per fund (the history box); 1 = latest only
BASE = float(os.environ.get('SEC_BACKOFF_MS', '30000')) / 1000

class Refused(Exception): pass

# SEC's rate limit (403 or 429) lasts about ten minutes: waited out as in sec-lib.js, doubling from 30 s with a sixth try
# after about 15 minutes; still refused, the run stops (exit 1), so a refused fund never reads as having no report (final
# check 2026-11-22). Any other failure: three quick tries, then the fund's line says the fetch failed. SEC_BACKOFF_MS
# shortens the wait in tests.
def get(u):
    quick = 0
    for i in range(6):
        try:
            time.sleep(0.2)
            return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 429):
                if i == 5: raise Refused(f'SEC refused {u} (HTTP {e.code}) for about 15 minutes')
                time.sleep(BASE * 2 ** i); continue
            err = e
        except Exception as e:
            err = e
        quick += 1
        if quick == 3: raise err
        time.sleep(2 + 3 * (quick - 1))
    raise Refused(f'SEC refused {u}')

# Funds SEC's ticker file leaves out (new series not yet in company_tickers_mf.json), as [CIK, series], each found in the
# trust's own N-PORT and its summary prospectus naming the ticker (2026-12-07): DRAM Roundhill Memory ETF (497K 2026-03-31,
# "Cboe – DRAM"), NCLD Roundhill Neocloud ETF (497K 2026-08-05, "Nasdaq – NCLD"), LYTE Roundhill Photonics & Optics ETF
# (ProShares 497K 2026-11-27, "Cboe BZX: LYTE"), URNM Sprott Uranium Miners ETF (Sprott Funds Trust, urnm-497k). The
# ticker file wins once it lists them.
EXTRA = {'DRAM': [1976517, 'S000102337'], 'NCLD': [1976517, 'S000107434'], 'LYTE': [1976517, 'S000107086'],
         'URNM': [1728683, 'S000075060']}

def main():
  d = json.load(open(sys.argv[1])); f = d['fields']; bysym = {r[f.index('symbol')]: r for r in d['data']}
  for sym in sys.argv[2:]:
      r = bysym.get(sym) or EXTRA.get(sym)
      if not r: print(json.dumps({'fund': sym, 'err': 'not in SEC fund list'})); continue
      cik, sid = r[0], r[1]
      try:
          atom = get(f'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={sid}&type=NPORT-P&dateb=&owner=include&count={next(n for n in (10, 20, 40, 80, 100) if n >= min(100, LAST * 2))}&output=atom').decode()
          ents = [(re.search(r'<filing-type>([^<]+)', e).group(1), re.search(r'<accession-number>([^<]+)', e).group(1), re.search(r'<filing-date>([^<]+)', e).group(1))
                  for e in re.findall(r'<entry>(.*?)</entry>', atom, re.S)]
          if not ents: print(json.dumps({'fund': sym, 'series': sid, 'err': 'no NPORT-P'})); continue
      except Refused: raise
      except Exception as e:
          print(json.dumps({'fund': sym, 'series': sid, 'err': f'fetch failed: {str(e)[:80]}'})); continue
      # Plan N4 (POST-HOC 2026-12-06): the original reports, one per period, newest first, are the NPORT_LAST periods; an
      # amendment (NPORT-P/A) replaces its period's report only when it is one of those periods. Before this, an amendment
      # of an old period filed after the latest report was read as the latest (SOXX: 2025-09-30 amended on 2026-07-13).
      orig = [x for x in ents if x[0] == 'NPORT-P'][:LAST]
      if not orig: print(json.dumps({'fund': sym, 'series': sid, 'err': 'no NPORT-P'})); continue
      def fetch(acc):
          return ET.fromstring(get(f'https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace("-", "")}/primary_doc.xml'))
      period = lambda x: (x.findtext('.//n:repPdDate', namespaces={'n': x.tag.split('}')[0][1:]}) or '').strip()
      try:
          got = [(acc, filed, fetch(acc)) for _, acc, filed in orig]
          want = {period(x): i for i, (_, _, x) in enumerate(got)}
          seen = {}   # the newest amendment taken for each period
          for form, acc, filed in ents:   # amendments filed after the oldest report kept, newest first
              if form != 'NPORT-P/A' or filed < orig[-1][2]: continue
              x = fetch(acc); i = want.get(period(x))
              # the amended holdings, but the date the period was first reported: a past report is screened on the
              # facts filed by then (fund-history.js), not on those of the amendment's date
              # review 2026-12-07 (POST-HOC): the feed is newest first, so the first amendment met for a period is the
              # newest; one filed on the report's own day counts (dates have no time of day: it had been ignored)
              if i is not None and i not in seen and filed >= orig[i][2]: got[i], seen[i] = (acc, orig[i][2], x), filed
      except Refused: raise
      except Exception as e:
          # never an older report in place of one that failed: the fund's line says the fetch failed
          print(json.dumps({'fund': sym, 'series': sid, 'err': f'fetch failed: {str(e)[:80]}'})); continue
      for acc, filed, x in got: line(sym, sid, cik, acc, filed, x)

def line(sym, sid, cik, acc, filed, x):
      ns = {'n': x.tag.split('}')[0][1:]}
      t = lambda e, p: (e.findtext(p, namespaces=ns) or '').strip()
      num = lambda s: float(s) if re.fullmatch(r'-?\d+(\.\d+)?([eE]-?\d+)?', s or '') else None
      hold = []
      for e in x.iterfind('.//n:invstOrSec', ns):
          ids = {}
          idf = e.find('n:identifiers', ns)
          if idf is not None:
              for c in idf: ids[c.tag.split('}')[1]] = c.get('value')
          sl = e.find('n:securityLending', ns)
          flags = {c.tag.split('}')[1]: (c.text or '').strip() for c in sl} if sl is not None else {}
          hold.append({'name': t(e, 'n:name'), 'title': t(e, 'n:title'), 'lei': t(e, 'n:lei'), 'cusip': t(e, 'n:cusip'),
                       'isin': ids.get('isin'), 'ticker': ids.get('ticker'), 'pct': num(t(e, 'n:pctVal')), 'usd': num(t(e, 'n:valUSD')),
                       'balance': num(t(e, 'n:balance')), 'units': t(e, 'n:units'), 'cur': t(e, 'n:curCd'), 'asset': t(e, 'n:assetCat'),
                       'issuer': t(e, 'n:issuerCat'), 'country': t(e, 'n:invCountry'),
                       # cash collateral from securities lending is reported either as a Y flag or as a condition block
                       'collateral': flags.get('isCashCollateral') == 'Y' or 'cashCollateralCondition' in flags,
                       'on_loan': flags.get('isLoanByFund') == 'Y'})
      print(json.dumps({'fund': sym, 'series': sid, 'cik': cik, 'accession': acc, 'filed': filed,
                        'as_of': t(x, './/n:repPdDate'), 'net_assets': num(t(x, './/n:netAssets')), 'holdings': hold}), flush=True)

if __name__ == '__main__':
    try: main()
    except Refused as e: sys.exit(str(e))
