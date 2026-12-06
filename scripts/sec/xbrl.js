// A filing's own XBRL (its instance, calculation and label linkbases, from the filing index on www.sec.gov), read for
// the lines the SEC's company facts leave out: company-specific (extension) elements and figures filed per share class.
// Written 2026-12-01 (POST-HOC to the statements loader, after the comparison of Aziz Value on SEC statements showed the
// gaps: revenue missing in 151 stocks, capex in 176, EPS in 219, borrowings in the 10-Qs of 49). Pure parsing and mapping
// here; the fetching is load-statements.js's. Rules, fixed before the first run on the owner's list:
//   which facts   numeric facts with no dimension, in US dollars, shares or dollars per share, of an element that is not
//                 already one the loader reads; and EPS / weighted shares filed with the single dimension
//                 StatementClassOfStockAxis (per share class).
//   mapping       an element is mapped to a standard line by its own labels (the filer's label linkbase: terse, total
//                 or standard; the element's name must not contradict them) AND its place in the filing's calculation
//                 linkbase, in a statement's role (income statement,
//                 cash-flow statement, balance sheet; never a details note or a table):
//                   revenue   a "revenue(s)" / "net sales" / "total revenues" label in the income statement's
//                             calculation, not a cost, a deferral or a per-share figure; several: the largest (the total).
//                             POST-HOC (first sample): no such total, but lines labelled "... revenue" / "... sales" added
//                             (+1) under one parent of the income statement and no revenue the loader reads: their sum
//                             ("Bitcoin mining revenue, net")
//                   capex     a "purchases of / payments for / additions to / capital expenditures ... property, plant,
//                             equipment" label subtracted (weight -1) in the investing total of the cash-flow statement's
//                             calculation; not financed equipment, proceeds, businesses, intangibles, leased equipment, real
//                             estate, purchases from affiliates or one segment's or subsidiary's line ("of FPL"); several:
//                             added (siblings in the investing total; POST-HOC, first run: one of two was taken)
//                   borrowings a "debt / borrowings / notes / term loan / convertible notes" label under a liabilities
//                             total of the balance sheet's calculation, not cash, leases, interest, related parties, warrants or derivatives: under current
//                             liabilities as DebtCurrent, else as LongTermDebtNoncurrent; several of one kind: added (they
//                             are siblings in the statement)
//                   eps       a per-share figure labelled "diluted" (or "basic and diluted"), not continuing or
//                             discontinued operations (EPS has no calculation; its label and unit decide)
//                 Each mapped value keeps the element's name and the filing's accession as its source
//                 (`element: 'prefix:Name'`, the accession in `accn`).
//   share class   the listed ticker's class is the StatementClassOfStockAxis member whose dei:TradingSymbol is the
//                 ticker (Visa class A, Berkshire class A and B, Constellation class A); its diluted EPS (else basic and
//                 diluted; basic only when the filing files no diluted EPS for any class, Berkshire) and diluted weighted
//                 shares are read. A ticker with no class of its own is not mapped (no class is guessed).
//   only gaps     a mapped value is added only for a period the loader has nothing for in that line (inject below).
// POST-HOC (2026-12-01, second round, the coordinator's decisions after the second comparison: 124 of 596 filers still
// moved Aziz Value more than 10%). Two readings of the latest 10-K's calculation linkbase, for every 10-K filer:
//   capex lines   (capexLines, capexSums) every purchase-of-property-and-equipment line of the cash-flow statement's
//                 investing section (subtracted, weight -1, under the investing total): a us-gaap PP&E purchase element
//                 (the loader's list plus PaymentsForConstructionInProcess) or the company's own element labelled as one
//                 (CAPEX / NOT_CAPEX above), summed per period, each component kept with its element. Evidence: a
//                 satellite operator files its main capex (payments for its satellites under construction and its own
//                 elements) beside a small PaymentsToAcquireOtherPropertyPlantAndEquipment; the first standard tag read
//                 gave it $5.5M of capex for 2025 where its cash-flow statement shows over $100M, and a free cash flow
//                 13 times TradingView's. load-statements.js reads the window's filings when the sum differs.
//   gains in OI   (gainPlacement) where a gain-on-disposal element sits in the income statement: the product of the
//                 calculation weights up to us-gaap:OperatingIncomeLoss (+1: it adds to operating income), 0 when the
//                 income statement holds it outside operating income, absent when the calculation does not hold it.
//                 Boeing's 2025 operating income holds a $9.67B gain on the sale of its digital-aviation businesses
//                 (GainLossOnDispositionOfAssets): EBITDA (statements.js) takes such gains out only where this says they
//                 are inside operating income.
// POST-HOC (2026-12-01, third round, the coordinator's decision after the third comparison: one stock's capex still
// wrong): a satellite operator files its main capex under its own elements whose labels name no property (payments
// under its service and procurement agreements, network upgrades), so no label rule can read them. No generic rule: a per-company HAND LIST of the company's own elements that ARE capex,
// each with the quote from the company's own filing that says so, kept outside this public repository (the private
// stocks database, collection azsec, document hand; load-statements.js reads it from an optional argument). capexLines
// counts a listed element as a capex line under the same condition as the others: subtracted (weight -1) under the
// investing total of the cash-flow statement's calculation. Its label says it came from the hand list.
// POST-HOC (2026-12-02, Job B, after the switch to a fresh extract cache misread four companies; tests in
// test/sec-coregistrant.test.js, quotes in their header):
//   co-registrants  a combined filing's subsidiary registrant (its contexts on dei:LegalEntityAxis, or on any axis whose
//                   member carries its own dei:EntityCentralIndexKey) is never added up as the parent's line: a utility's
//                   10-K files "Long-term debt | 20,651" for its co-registrant subsidiary only, beside its own
//                   "Total long-term debt | 44,075"; the subsidiary's figure stood as the parent's.
//   balance dates   a line filed per member is added up only at a date the balance sheet shows (a liabilities total it
//                   sits under has its own figure then): a REIT's September note files 726,000 of secured debt for an
//                   acquisition at 30 June, read as its June borrowings in place of "Secured and other debt, net | 1,591,118".
//   own elements    a us-gaap borrowing line read under its own tag (DEBT_LINES) AND inside a mapped total is counted
//                   once: scripts/site/debt.js balanceAt no longer adds a face line that a used total names (the REIT's
//                   four lines counted twice: 38.99B for 19.49B). (Not mapping them at all, tried first, lost a software
//                   company's July 2026 debt of 0: a 10-Q line its latest 10-K does not show is read through the total only.)
//   once            each element counts once per period in a mapped sum (a geothermal company files its convertible
//                   notes twice, 807,353 and 807,400 thousand).
//   recourse        a balance-sheet line named by its recourse alone ("Full recourse", "Limited and non-recourse") is a
//                   borrowing, and a trailing "less deferred financing costs" clause of a label or element name is no
//                   part of what the line is; a company borrowing line filed per member only is added up as a us-gaap
//                   one is (format 5; the same company's 2023-24 10-Qs file their non-current debt lines per debt type
//                   only, so a quarter read its convertible notes alone, about 421M of 1.77B).
// POST-HOC (2026-12-02, after Job B; test/sec-loader-1202b.test.js):
//   fair value      a label's trailing measurement basis ("Convertible debt measured at fair value", "Ending Balance, Fair
//                   Value") is left out before the borrowing tests, never the element's name: a lithium developer's 10-Q line
//                   "Convertible debt measured at fair value (Note 9) | 98,859" (us-gaap:ConvertibleDebtNoncurrent) was never
//                   read beside its "Convertible debt and conversion feature | 112,608" and "DOE Loan | 1,196,267".
// POST-HOC (2026-12-06, after the site build; test/sec-posthoc-1206.test.js):
//   related parties  who lent is no part of what a line is, as how it is carried is not (fair value, above): "... to related
//                   parties" and "Related Party" are left out of a label and of a company element's name before the
//                   borrowing tests, and an element name's trailing "At Fair Value" too (only with "at": a us-gaap
//                   LongTermDebtFairValue disclosure stays out). A medical-device maker's 10-Q for September 2026 shows
//                   "Convertible and promissory notes payable to related parties | 3,743 | 4,560" and "Convertible loans
//                   payable at fair value | 7,877" (ext:LoansPayableRelatedPartyAtFairValue): neither was read. Amounts "due
//                   to related parties" and accounts payable to them name no borrowing and stay out.
//   share counts    candidates keeps the plain weighted share counts (diluted, basic, basic and diluted; no calculation
//                   holds them): a utility's 10-Qs of June and September 2026, read whole because company facts lacked them
//                   (load-statements.js filingsNotInFacts), gave net income and EPS but no diluted share count. Format 6;
//                   a format-5 extract is read again only where the shares are wanted (load-statements.js filingCandidates).
const NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
const local = (q) => q.slice(q.indexOf(':') + 1);
const attr = (s, name) => { const m = new RegExp(`\\b${name.replace(':', '\\:')}="([^"]*)"`).exec(s); return m ? m[1] : null; };
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#\d+;|&\w+;/g, ' ').replace(/\s+/g, ' ').trim();
const STD = new Set(['us-gaap', 'dei', 'srt', 'ifrs-full']);
/** an element's key: the standard prefixes as they are, a company's own prefix as `ext` (the instance and the schema
 *  may spell a company prefix differently) */
export const elKey = (prefix, name) => `${STD.has(prefix) ? prefix : 'ext'}:${name}`;

/** contexts, units and numeric (or dei) facts of an instance document */
export function parseInstance(xml) {
  const contexts = new Map(), units = new Map(), facts = [];
  for (const m of xml.matchAll(/<(?:[\w-]+:)?context\b[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?context>/g)) {
    const d = {}, body = m[2];
    for (const p of body.matchAll(/<(?:[\w-]+:)?(startDate|endDate|instant)>\s*([\d-]+)\s*</g)) d[p[1]] = p[2];
    const dims = {};
    for (const x of body.matchAll(/<(?:[\w-]+:)?explicitMember\b[^>]*?dimension="([^"]+)"[^>]*>\s*([^<\s]+)\s*</g)) dims[local(x[1])] = local(x[2]);
    contexts.set(m[1], { start: d.startDate ?? null, end: d.endDate ?? d.instant ?? null, instant: !!d.instant, dims, typed: /typedMember/.test(body) });
  }
  for (const m of xml.matchAll(/<(?:[\w-]+:)?unit\b[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?unit>/g)) {
    const ms = [...m[2].matchAll(/<(?:[\w-]+:)?measure>\s*([^<\s]+)\s*</g)].map((x) => local(x[1]).toLowerCase());
    units.set(m[1], /divide/i.test(m[2]) ? (ms[0] === 'usd' && ms[1] === 'shares' ? 'USD/shares' : ms.join('/')) : ms[0] === 'usd' ? 'USD' : ms[0]);
  }
  for (const m of xml.matchAll(/<([\w-]+):(\w+)\b([^>]*?\bcontextRef="[^"]+"[^>]*?)(?:\/>|>([^<]*)<\/\1:\2>)/g)) {
    const [, prefix, name, at, raw] = m, v = (raw ?? '').trim();
    if (attr(at, 'xsi:nil') === 'true') continue;
    const unit = attr(at, 'unitRef');
    if (!unit && prefix !== 'dei') continue;
    if (unit && !NUM.test(v)) continue;
    facts.push({ el: elKey(prefix, name), ctx: attr(at, 'contextRef'), unit: unit ? units.get(unit) ?? unit : null, val: unit ? +v : v, decimals: attr(at, 'decimals') });
  }
  return { contexts, units, facts };
}

const hrefKey = (href) => { const id = href.slice(href.indexOf('#') + 1), i = id.indexOf('_'); return i > 0 ? elKey(id.slice(0, i), id.slice(i + 1)) : null; };
/** arcs of a calculation linkbase: [{ role, from, to, weight }] (elements as elKey) */
export function parseCalc(xml) {
  const out = [];
  for (const m of xml.matchAll(/<(?:[\w-]+:)?calculationLink\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?calculationLink>/g)) {
    const role = attr(m[1], 'xlink:role'), loc = new Map();
    for (const l of m[2].matchAll(/<(?:[\w-]+:)?loc\b([^>]*)>/g)) loc.set(attr(l[1], 'xlink:label'), hrefKey(attr(l[1], 'xlink:href') ?? ''));
    for (const a of m[2].matchAll(/<(?:[\w-]+:)?calculationArc\b([^>]*)>/g)) {
      const from = loc.get(attr(a[1], 'xlink:from')), to = loc.get(attr(a[1], 'xlink:to'));
      if (from && to) out.push({ role, from, to, weight: +(attr(a[1], 'weight') ?? 1) });
    }
  }
  return out;
}

/** the labels of a label linkbase: Map elKey -> [label texts], the terse label first (what the statement shows), then
 *  total, standard and the rest (a company's standard label is often the element name spelled out) */
export function parseLabels(xml) {
  const loc = new Map(), res = new Map(), out = new Map();
  for (const l of xml.matchAll(/<(?:[\w-]+:)?loc\b([^>]*)>/g)) loc.set(attr(l[1], 'xlink:label'), hrefKey(attr(l[1], 'xlink:href') ?? ''));
  for (const l of xml.matchAll(/<(?:[\w-]+:)?label\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?label>/g)) {
    const role = attr(l[1], 'xlink:role') ?? '', k = attr(l[1], 'xlink:label');
    (res.get(k) ?? res.set(k, []).get(k)).push({ role, text: text(l[2]) });
  }
  const rank = (r) => (/terseLabel$/.test(r) ? 0 : /totalLabel$/.test(r) ? 1 : /\/role\/label$/.test(r) ? 2 : /documentation/i.test(r) ? 9 : 3);
  for (const a of xml.matchAll(/<(?:[\w-]+:)?labelArc\b([^>]*)>/g)) {
    const el = loc.get(attr(a[1], 'xlink:from')), ls = res.get(attr(a[1], 'xlink:to'));
    if (!el || !ls) continue;
    for (const l of ls) if (rank(l.role) < 9) (out.get(el) ?? out.set(el, []).get(el)).push(l);
  }
  return new Map([...out].map(([k, v]) => [k, [...new Set(v.sort((a, b) => rank(a.role) - rank(b.role)).map((l) => l.text))]]));
}

/** the kind of statement a calculation role is: income, cashflow, balance, or null (notes, details, tables) */
export function roleKind(role) {
  const r = String(role ?? '').split('/').pop().replace(/[^A-Za-z]/g, '');
  if (/details?|tables?|polic|narrative|parenthetical|schedule|segment|disclosure/i.test(r)) return null;
  if (/cashflow/i.test(r)) return 'cashflow';
  if (/balancesheet|financialposition|financialcondition|statementsofcondition|statementofcondition/i.test(r)) return 'balance';
  if (/income|operations|earnings|loss/i.test(r)) return 'income';
  return null;
}

const REVENUE = /^(total )?(net )?(operating )?(revenues?|sales)(,? net)?( \(note \d+\))?$|^total (net )?(operating )?(revenues?|sales)\b|^revenues?,? net$|^net (sales|revenues?) and (other )?(revenues?|income)$|^total revenues? and other income$|^(revenues?|sales),? total$/i;
const NOT_REVENUE = /cost|deferred|unearned|per share|percent|tax|expense|receivable|proceeds|shares|gain|loss|discontinued|disposal/i;
const REVENUE_PART = /\brevenues?\b|\bsales\b/i; // a revenue line of its own ("Bitcoin mining revenue, net"), when no total is labelled
const CAPEX = /^(purchases?|payments?|acquisitions?|additions?|investments?|expenditures?|capital expenditures?)\b.*\b(property|plant|equipment|premises|fixed assets|capital assets|long-lived assets|pp&e)\b|^capital expenditures?\b|^capital spending\b|^capital investments?\b/i;
const NOT_CAPEX = /segment|affiliate|real estate|financ|\binterests? in\b|proceeds|sales? of|disposal|business|subsidiar|intangible|leased|lease|held for sale|acquired in|accrued|unpaid|non-?cash|in accounts payable/i;
const DEBT = /\b(debt|borrowings?|notes?( payable)?|term loans?|loans? payable|convertible (senior )?notes|senior (secured )?notes|credit facilit(y|ies)|revolving|line of credit|commercial paper|debentures?)\b|^(full |limited and non-?|non-?)recourse\b/i;
// a trailing deduction in a label or an element name ("Full Recourse, Less Deferred Financing Costs") is no part of the line
const LESS = /,?\s+less\s+(unamortized\s+)?(deferred|debt issuance|issuance|financing|discount)\b.*$/i;
const lineText = (x) => String(x).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(LESS, '');
// (POST-HOC 2026-12-02) a label's trailing measurement basis ("Convertible debt measured at fair value", "Ending Balance, Fair
// Value") says how the line is carried, not what it is: left out of a LABEL before the borrowing tests (never of the element's
// name, so a us-gaap LongTermDebtFairValue disclosure stays out)
const FV_BASIS = /,?\s+(?:(?:measured|carried|recorded|stated|reported)\s+)?(?:at\s+|under\s+(?:the\s+)?)?fair value(?:\s+option)?$/i;
const RELATED = /,?\s+(?:payable\s+(?:to|from)\s+)?(?:a\s+)?related[- ]part(?:y|ies)\b/gi, AT_FV = /\s+at\s+fair\s+value$/i;
const debtLabel = (x) => x.replace(RELATED, '').replace(FV_BASIS, ''), debtName = (x) => x.replace(RELATED, '').replace(AT_FV, '');
const NOT_DEBT = /cash|extinguishment|expense|costs?\b|gain|loss|other than|excluding (long-term )?debt|other liabilities|lease|interest|related part|warrant|derivative|preferred|contingent|tax|pension|due (to|from)|deferred|accrued|issuance cost|discount|receivable|payable to|asset|investment|fair value|securit|available.for.sale|held.to.maturity|loans? (and leases )?receivable|deposit/i;
const CURRENT = /\bcurrent\b|short-term|commercial paper|within one year/i, NOT_CURRENT = /(net of|less|excluding)\s+(the\s+)?current|non-?current/i;
const EPS_DILUTED = /diluted/i;
const NOT_EPS = /increase|decrease|benefit|effect|impact|change|continuing|discontinued|dividend|pro forma|weighted|shares outstanding|adjust|non-?gaap/i;

/** the filing's statement roles each element sits in: Map elKey -> [{ kind, parent, weight, children }] */
function placesOf(arcs) {
  const out = new Map(), add = (el, p) => (out.get(el) ?? out.set(el, []).get(el)).push(p);
  const kids = new Map();
  for (const a of arcs) { const k = `${a.role}|${a.from}`; (kids.get(k) ?? kids.set(k, []).get(k)).push(a.to); }
  for (const a of arcs) {
    const kind = a.kind ?? roleKind(a.role);
    if (!kind) continue;
    add(a.to, { kind, parent: a.from, weight: a.weight, children: (kids.get(`${a.role}|${a.to}`) ?? []).length });
    add(a.from, { kind, parent: null, weight: null, children: (kids.get(`${a.role}|${a.from}`) ?? []).length });
  }
  return out;
}

/** Maps a filing's elements to the standard lines (see the header): [{ line, target, element, label, how }] */
export function mapElements({ arcs, labels, facts }, readTags = new Set()) {
  const places = placesOf(arcs), out = [], seen = new Set();
  const units = new Map();
  for (const f of facts) if (f.unit) (units.get(f.el) ?? units.set(f.el, new Set()).get(f.el)).add(f.unit);
  for (const [el, us] of units) {
    if (seen.has(el) || readTags.has(el)) continue;
    // the element's own name, in words, must not say otherwise either (a "Diluted" label on a discontinued-operations EPS)
    const words = lineText(local(el).replace(/([a-z])([A-Z])/g, '$1 $2'));
    // labels without their note references ("Other current liabilities (Note 7)": "Note" is not a note payable)
    const texts = [].concat(labels.get(el) ?? []).map(lineText), ps = places.get(el) ?? [];
    const hit = (re, not) => (not.test(words) ? undefined : texts.find((t) => re.test(t) && !not.test(t)));
    const has = (kind, w) => ps.some((p) => p.kind === kind && (w == null || p.weight === w));
    const lab = (x) => [].concat(labels.get(x) ?? []).join(' | ');
    let t;
    if (us.has('USD/shares') && !el.startsWith('us-gaap:') &&  !NOT_EPS.test(words) && (t = texts.find((x) => EPS_DILUTED.test(x) && !NOT_EPS.test(x) && /\b(earnings|income|loss|eps|per share)\b|^diluted\b/i.test(x))))
      out.push({ line: 'eps', target: /basic and diluted|basic & diluted/i.test(t) ? 'EarningsPerShareBasicAndDiluted' : 'EarningsPerShareDiluted', element: el, label: t, how: 'per-share figure labelled diluted' });
    else if (us.has('USD') && (t = hit(REVENUE, NOT_REVENUE)) && has('income'))
      out.push({ line: 'revenue', target: 'Revenues', element: el, label: t, how: 'revenue label in the income statement calculation' });
    else if (us.has('USD') && (t = hit(REVENUE_PART, NOT_REVENUE)) && ps.some((p) => p.kind === 'income' && p.parent && p.weight === 1))
      out.push({ line: 'revenue_part', target: 'Revenues', element: el, label: t, parent: ps.find((p) => p.kind === 'income' && p.parent && p.weight === 1).parent, how: 'a revenue line added (+1) in the income statement calculation' });
    else if (us.has('USD') && (t = hit(CAPEX, NOT_CAPEX)) && !texts.some((x) => /\bof [A-Z]{2,}\b/.test(x)) && ps.some((p) => p.kind === 'cashflow' && p.weight === -1 && /investing/i.test(`${p.parent} ${lab(p.parent)}`)))
      out.push({ line: 'capex', target: 'PaymentsToAcquirePropertyPlantAndEquipment', element: el, label: t, how: 'subtracted in the cash-flow statement calculation, a purchase of property, plant or equipment' });
    else if (us.has('USD') && !NOT_DEBT.test(debtName(words)) && (t = (texts.map(debtLabel).find((x) => DEBT.test(x) && !NOT_DEBT.test(x)))) && !texts.some((x) => NOT_DEBT.test(debtLabel(x))) && ps.some((p) => p.kind === 'balance' && p.parent && /liabilit/i.test(`${p.parent} ${lab(p.parent)}`))) {
      const parents = ps.filter((p) => p.kind === 'balance' && p.parent).map((p) => p.parent), plab = parents.map(lab).join(' ');
      const current = parents.includes('us-gaap:LiabilitiesNoncurrent') ? false : parents.includes('us-gaap:LiabilitiesCurrent') || /^(total )?current liabilities/i.test(plab) || (CURRENT.test(t) && !NOT_CURRENT.test(t));
      // a line under a debt total is part of it: skipped (the total stands for it)
      if (ps.some((p) => p.kind === 'balance' && p.parent && DEBT.test(lab(p.parent)) && !/liabilities/i.test(lab(p.parent)))) continue;
      out.push({ line: 'borrowings', target: current ? 'DebtCurrent' : 'LongTermDebtNoncurrent', element: el, label: t, how: `${current ? 'current' : 'non-current'} borrowing line in the balance sheet calculation` });
    }
    seen.add(el);
  }
  return out;
}

/** the listed class of `ticker`: the StatementClassOfStockAxis member whose dei:TradingSymbol is it, else null */
export function classOf(inst, ticker) {
  const norm = (t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const f of inst.facts) {
    if (f.el !== 'dei:TradingSymbol' || norm(f.val) !== norm(ticker)) continue;
    const c = inst.contexts.get(f.ctx), m = c?.dims?.StatementClassOfStockAxis;
    if (m && Object.keys(c.dims).length === 1) return m;
  }
  return null;
}

const CLASS_EPS = ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted'];
// POST-HOC (2026-12-01, fifth round, after the SEC accuracy study): the us-gaap elements a balance sheet shows its
// borrowings under (as seen on the balance sheets of the 2,288 filings read so far), leases apart
export const DEBT_LINES = new Set(['ShortTermBorrowings', 'CommercialPaper', 'OtherShortTermBorrowings', 'DebtCurrent', 'LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent',
  'NotesPayableCurrent', 'LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'LongTermNotesPayable', 'LongTermDebt', 'DebtLongtermAndShorttermCombinedAmount',
  'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities', 'ConvertibleNotesPayable', 'ConvertibleNotesPayableCurrent', 'ConvertibleLongTermNotesPayable', 'ConvertibleDebt',
  'ConvertibleDebtCurrent', 'ConvertibleDebtNoncurrent', 'SecuredDebt', 'SecuredDebtCurrent', 'SecuredLongTermDebt', 'UnsecuredLongTermDebt', 'SeniorNotes', 'SeniorNotesCurrent',
  'SeniorLongTermNotes', 'LinesOfCreditCurrent', 'LineOfCredit', 'LongTermLineOfCredit', 'LoansPayable', 'LoansPayableCurrent', 'LongTermLoansPayable', 'LoansPayableToBankCurrent',
  'NotesPayable', 'OtherLongTermDebt', 'OtherLongTermDebtCurrent', 'OtherLongTermDebtNoncurrent', 'ShortTermBankLoansAndNotesPayable', 'LongTermNotesAndLoans', 'DebtAndCapitalLeaseObligations',
  'UnsecuredDebt', 'UnsecuredDebtCurrent', 'LongTermLoansFromBank', 'CommercialPaperNoncurrent', 'SubordinatedDebt', 'SubordinatedDebtCurrent', 'SubordinatedLongTermDebt',
  'NotesPayableToBankCurrent', 'NotesPayableToBankNoncurrent', 'ConvertibleSubordinatedDebt', 'ConvertibleSubordinatedDebtCurrent', 'ConvertibleSubordinatedDebtNoncurrent']);
const isLiabTotal = (el, labels) => /liabilit/i.test(`${el} ${[].concat(labels?.get?.(el) ?? labels?.[el] ?? []).join(' ')}`);
const faceDebt = (a) => a.kind === 'balance' && a.to.startsWith('us-gaap:') && DEBT_LINES.has(local(a.to));
/** a company element of the balance sheet under a liabilities total whose labels (else its name) say borrowing (format 5) */
const extDebt = (a, labels) => a.kind === 'balance' && a.to.startsWith('ext:') && isLiabTotal(a.from, labels)
  && [...[].concat(labels?.get?.(a.to) ?? labels?.[a.to] ?? []), local(a.to).replace(/([a-z])([A-Z])/g, '$1 $2')].map(lineText).some((t) => DEBT.test(t) && !NOT_DEBT.test(t));
/** The borrowing lines of a filing's balance sheet (its candidates, as cached; POST-HOC, fifth round, scripts/site/debt.js
 *  balanceAt `face`): { accn, lines: [us-gaap local names of the DEBT_LINES elements directly under a liabilities total],
 *  ext: whether a company element labelled as a borrowing sits there too }, or null when it shows none. */
export function debtFace(c) {
  const labels = c.labels ?? {}, arcs = (c.arcs ?? []).filter((a) => (a.kind ?? roleKind(a.role)) === 'balance' && isLiabTotal(a.from, labels));
  const lines = [...new Set(arcs.filter((a) => faceDebt({ ...a, kind: 'balance' })).map((a) => local(a.to)))];
  const ext = arcs.some((a) => a.to.startsWith('ext:') && [].concat(labels[a.to] ?? []).some((t) => DEBT.test(t) && !NOT_DEBT.test(t)));
  return lines.length || ext ? { accn: c.accn ?? null, lines, ext } : null;
}
/** a cached extract of format 3 whose balance sheet shows a borrowing line with no non-dimensional fact (a line filed
 *  only per segment): read again for its members (format 4) */
// (format 4: a company borrowing line with no plain fact, which format 5 adds up)
export const needsMembers = (c) => (c.v === 3 || c.v === 4) && (c.arcs ?? []).some((a) => (c.v === 3 ? faceDebt(a) : extDebt(a, c.labels)) && !(c.facts ?? []).some((f) => f.el === a.to && !f.start));

/** What is kept of one filing in the cache (the instance itself is megabytes), enough to map it again without reading
 *  it: the non-dimensional facts of the elements in its statements' calculations and of its per-share elements, their
 *  labels, the statements' calculation arcs, and the listed class's EPS and diluted weighted shares.
 *  POST-HOC (2026-12-01, fifth round, format 4): a borrowing line of the balance sheet (DEBT_LINES) with no
 *  non-dimensional fact at a date, filed per member of ONE axis, is kept as the sum of its members (`members` names
 *  them): a machinery maker files its current maturities only as 35 (machinery) + 7,085 (financial products), no total.
 *  Where the liabilities total the line sits under is split on the same axis into parts that add up to its own figure,
 *  only those members (the balance sheet's columns) count; else every member, one of exactly another's value counted once. */
export function candidates(inst, arcs, labels, meta) {
  const st = arcs.filter((a) => roleKind(a.role)).map((a) => ({ role: String(a.role).split('/').pop(), kind: roleKind(a.role), from: a.from, to: a.to, weight: a.weight }));
  const inCalc = new Set(st.flatMap((a) => [a.from, a.to])), facts = [], els = new Set();
  for (const f of inst.facts) {
    const c = inst.contexts.get(f.ctx);
    if (!c || Object.keys(c.dims).length || c.typed || !f.unit || !(inCalc.has(f.el) || f.unit === 'USD/shares' || (f.unit === 'shares' && SHARE_COUNTS.has(f.el)))) continue;
    facts.push({ el: f.el, start: c.instant ? null : c.start, end: c.end, val: f.val, unit: f.unit });
    els.add(f.el);
  }
  // single-axis instants, by element and date: member -> value per axis (a fact repeated in an inline document counts once)
  const face = new Set(st.filter((a) => faceDebt(a) || extDebt(a, labels)).map((a) => a.to)), plain = new Map(facts.filter((f) => !f.start).map((f) => [`${f.el}|${f.end}`, f.val])), dim = new Map();
  // co-registrants (POST-HOC, Job B): dei:LegalEntityAxis, and any axis member that carries its own CIK
  const coreg = new Set(inst.facts.filter((f) => f.el === 'dei:EntityCentralIndexKey').map((f) => inst.contexts.get(f.ctx)).filter((c) => c && Object.keys(c.dims).length === 1).map((c) => { const [a] = Object.keys(c.dims); return `${a}|${c.dims[a]}`; }));
  for (const f of inst.facts) {
    const c = inst.contexts.get(f.ctx), ax = c ? Object.keys(c.dims) : [];
    if (f.unit !== 'USD' || !c?.instant || c.typed || ax.length !== 1 || ax[0] === 'LegalEntityAxis' || coreg.has(`${ax[0]}|${c.dims[ax[0]]}`)) continue;
    const k = `${f.el}|${c.end}`, byAxis = dim.get(k) ?? dim.set(k, new Map()).get(k);
    (byAxis.get(ax[0]) ?? byAxis.set(ax[0], new Map()).get(ax[0])).set(c.dims[ax[0]], f.val);
  }
  // the columns of the balance sheet: members of an axis on which a liabilities total the line sits under is split, whose
  // values add up to that total's own figure (within 0.5%): only those members of the line are added (a note's segment
  // member, filed for the line beside them, is not a column)
  const parents = (el) => st.filter((a) => a.kind === 'balance' && a.to === el).map((a) => a.from);
  for (const [k, byAxis] of dim) {
    const [el, end] = k.split('|');
    // (only at a date the balance sheet shows: a liabilities total the line sits under has its own figure then)
    if (!face.has(el) || plain.has(k) || byAxis.size !== 1 || !parents(el).some((p) => plain.has(`${p}|${end}`))) continue;
    const [axis, ms] = [...byAxis][0];
    const cols = parents(el).map((p) => { const t = plain.get(`${p}|${end}`), pm = dim.get(`${p}|${end}`)?.get(axis); return t != null && pm?.size > 1 && Math.abs([...pm.values()].reduce((x, v) => x + v, 0) - t) <= 0.005 * Math.abs(t) ? pm : null; }).find(Boolean);
    // no total split into columns: the line's own members are its rows (a machinery maker prints its debt per business
    // line); a member of exactly another's value is that amount seen a second time (its segment beside its products line)
    // (not when a member names a total, the consolidated figure or eliminations: those rows are not parts to add)
    const use = cols ? [...ms].filter(([m]) => cols.has(m)) : [...ms].some(([m]) => /consolidat|total|eliminat/i.test(m)) ? [] : [...ms].filter(([, v], i, all) => !all.slice(0, i).some(([, w]) => w === v));
    if (!use.length) continue;
    facts.push({ el, start: null, end, val: use.reduce((x, [, v]) => x + v, 0), unit: 'USD', members: `${axis}: ${use.map(([m]) => m).join(' + ')}` });
    els.add(el);
  }
  for (const a of st) { if (els.has(a.to)) els.add(a.from); }
  const fy = inst.facts.find((f) => f.el === 'dei:DocumentFiscalYearFocus')?.val, fp = inst.facts.find((f) => f.el === 'dei:DocumentFiscalPeriodFocus')?.val;
  const out = { v: 6, ...meta, fy: fy ? +fy : null, fp: fp ?? null, facts, labels: Object.fromEntries([...els].filter((e) => labels.has(e)).map((e) => [e, labels.get(e)])), arcs: st.filter((a) => els.has(a.to) || els.has(a.from) || face.has(a.to)) };
  // per share class: the dei trading symbols of each class, and EPS and weighted shares filed per class (resolved for the
  // listed ticker at mapping time, classFacts, so one cached filing serves Berkshire's two tickers)
  const one = (f) => { const c = inst.contexts.get(f.ctx); return c && Object.keys(c.dims).length === 1 ? c.dims.StatementClassOfStockAxis : null; };
  out.symbols = inst.facts.filter((f) => f.el === 'dei:TradingSymbol' && one(f)).map((f) => ({ symbol: f.val, member: one(f) }));
  out.classRows = inst.facts.filter((f) => CLASS_ROWS.has(f.el) && one(f) && !inst.contexts.get(f.ctx).instant)
    .map((f) => { const c = inst.contexts.get(f.ctx); return { el: f.el, member: one(f), start: c.start, end: c.end, val: f.val, unit: f.unit }; });
  out.anyDiluted = inst.facts.some((f) => /^us-gaap:(EarningsPerShare(Diluted|BasicAndDiluted)|WeightedAverageNumberOfDilutedSharesOutstanding)$/.test(f.el));
  return out;
}
const SHARE_COUNTS = new Set(['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfSharesOutstandingBasic', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted'].map((t) => `us-gaap:${t}`));
const CLASS_ROWS = new Set(['us-gaap:EarningsPerShareDiluted', 'us-gaap:EarningsPerShareBasicAndDiluted', 'us-gaap:EarningsPerShareBasic', 'us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding',
  'us-gaap:WeightedAverageNumberOfSharesOutstandingBasic']);

/** The listed class's EPS and diluted weighted shares of a filing's candidates: { cls, facts }. The class's figures are
 *  filed under the ticker's member, or under one that names the same class (Berkshire's EquivalentClassBMember beside
 *  its CommonClassBMember): matched on the class name alone, only when one member matches. */
export function classFacts(c, ticker) {
  const norm = (t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cls = ticker ? (c.symbols ?? []).find((x) => norm(x.symbol) === norm(ticker))?.member ?? null : null;
  if (!cls) return { cls: null, facts: [] };
  const name = (m) => m.replace(/Member$/, '').replace(/Common|Equivalent|Stock|Shares?|Ordinary/gi, '').toLowerCase();
  const ofClass = (el) => {
    const rows = (c.classRows ?? []).filter((f) => f.el === el), own = rows.filter((f) => f.member === cls);
    if (own.length) return own;
    const same = rows.filter((f) => name(f.member) === name(cls));
    return new Set(same.map((f) => f.member)).size === 1 ? same : [];
  };
  const row = (f, tag, how) => ({ tag, element: `${f.el} [${f.member}]`, how, start: f.start, end: f.end, val: f.val, unit: f.unit });
  let eps = CLASS_EPS.map((t) => ofClass(`us-gaap:${t}`)).find((x) => x.length) ?? [], how = 'diluted EPS of the listed class';
  let shares = ofClass('us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding'), showHow = 'diluted weighted shares of the listed class';
  if (!eps.length && !c.anyDiluted) { eps = ofClass('us-gaap:EarningsPerShareBasic'); how = 'basic EPS of the listed class (the filing files no diluted EPS)'; }
  if (!shares.length && !c.anyDiluted) { shares = ofClass('us-gaap:WeightedAverageNumberOfSharesOutstandingBasic'); showHow = 'basic weighted shares of the listed class (the filing files no diluted figures)'; }
  return { cls, facts: [...eps.map((f) => row(f, 'EarningsPerShareDiluted', how)), ...shares.map((f) => row(f, 'WeightedAverageNumberOfDilutedSharesOutstanding', showHow))] };
}

/** The standard-line values of a filing's candidates (mapElements): { accn, form, filed, fy, fp, class, maps, facts:
 *  [{ tag, element, how, start, end, val, unit }] }. Borrowing lines of one balance sheet are siblings: added into one
 *  figure per kind and date. */
export function mapCandidates(c, readTags = new Set(), ticker = null, own = new Set()) {
  // (POST-HOC, Job B) a sum cached before the co-registrant and balance-date rules (format 4) that breaks them is not read
  const shown = new Set((c.facts ?? []).filter((f) => !f.start && !f.members).map((f) => `${f.el}|${f.end}`));
  const parentShown = (f) => (c.arcs ?? []).some((a) => (a.kind ?? roleKind(a.role)) === 'balance' && a.to === f.el && shown.has(`${a.from}|${f.end}`));
  c = { ...c, facts: (c.facts ?? []).filter((f) => !f.members || (!/^LegalEntityAxis:/.test(f.members) && parentShown(f))) };
  const labels = new Map(Object.entries(c.labels ?? {})), all = mapElements({ arcs: c.arcs ?? [], labels, facts: c.facts ?? [] }, readTags);
  // revenue lines with no labelled total: their sum when they are the children of one parent (none the total of another),
  // and the filing's statement holds no revenue the loader reads already
  // ponytail: a part not filed for some period gives that period a smaller sum; check per period if it shows
  const parts = all.filter((m) => m.line === 'revenue_part'), hasRevenue = all.some((m) => m.line === 'revenue') || (c.facts ?? []).some((f) => /^us-gaap:(Revenues|RevenueFromContractWithCustomer\w*|SalesRevenueNet)$/.test(f.el));
  const maps = all.filter((m) => m.line !== 'revenue_part' || (!hasRevenue && new Set(parts.map((p) => p.parent)).size === 1));
  const byEl = new Map(maps.map((m) => [m.element, m])), facts = [], debt = new Map(), once = new Set();
  // the loader's own us-gaap elements, as the filing's instance holds them (company facts can lack a period of them)
  for (const f of c.facts ?? []) if (own.has(f.el)) facts.push({ tag: local(f.el), element: f.el, how: f.members ? `the loader's own element, filed per member only, added up (${f.members})` : "the loader's own element, from the filing's instance", start: f.start, end: f.end, val: f.val, unit: f.unit, ...(f.members ? { members: f.members } : {}) });
  for (const f of c.facts ?? []) {
    const m = byEl.get(f.el);
    if (!m || (m.line === 'borrowings') !== !f.start) continue;
    // each element once per period (a line filed twice at two roundings: the first)
    if (once.has(`${f.el}|${f.start}|${f.end}`)) continue;
    once.add(`${f.el}|${f.start}|${f.end}`);
    const r = { tag: m.target, element: f.el, how: `${m.how}: "${m.label}"`, start: f.start, end: f.end, val: f.val, unit: f.unit };
    // capex lines of one cash-flow statement are siblings in its investing total: added too
    if (m.line === 'revenue_part' || m.line === 'capex') { const k = `${m.line}|${r.start}|${r.end}`, o = debt.get(k); debt.set(k, o ? { ...o, val: o.val + r.val, element: `${o.element} + ${r.element}`, how: `${o.how}; ${r.how}` } : r); continue; }
    if (f.start) { facts.push(r); continue; }
    const k = `${r.tag}|${r.end}`, o = debt.get(k);
    debt.set(k, o ? { ...o, val: o.val + r.val, element: `${o.element} + ${r.element}`, how: `${o.how}; ${r.how}` } : r);
  }
  const { facts: _f, labels: _l, arcs: _a, symbols: _s, classRows: _c, anyDiluted: _d, ...meta } = c, cl = classFacts(c, ticker);
  return { ...meta, class: cl.cls, maps: maps.map(({ line, target, element, label }) => ({ line, target, element, label })), facts: [...facts, ...debt.values(), ...cl.facts] };
}

/** candidates and their mapping in one step */
export const extract = (inst, arcs, labels, ticker, meta, readTags = new Set()) => mapCandidates(candidates(inst, arcs, labels, meta), readTags, ticker);

/** company facts with the extracts' values added under their standard tags, only for periods the field has nothing
 *  for: `has(tag, unit, start, end)` says whether the loader already holds a value. Returns { cf, added: [...] }. */
export function inject(cf, extracts, has) {
  const g = { ...(cf.facts?.['us-gaap'] ?? {}) }, added = [];
  for (const x of extracts) for (const f of x.facts ?? []) {
    if (has(f.tag, f.unit, f.start, f.end, f.element)) continue;
    const t = (g[f.tag] = { ...(g[f.tag] ?? {}), units: { ...(g[f.tag]?.units ?? {}) } });
    const rows = (t.units[f.unit] = [...(t.units[f.unit] ?? [])]);
    if (rows.some((r) => r.accn === x.accn && r.end === f.end && (r.start ?? null) === f.start)) continue;
    rows.push({ ...(f.start ? { start: f.start } : {}), end: f.end, val: f.val, accn: x.accn, fy: x.fy, fp: x.fp, form: x.form, filed: x.filed, element: f.element, ...(f.members ? { members: f.members } : {}) });
    added.push({ tag: f.tag, element: f.element, accn: x.accn, start: f.start, end: f.end, val: f.val });
  }
  return { cf: { ...cf, facts: { ...cf.facts, 'us-gaap': g } }, added };
}

// ---- the latest 10-K's capex lines and gains on disposals (POST-HOC, second round: see the header)
const PPE_ELEMENTS = new Set(['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PaymentsToAcquireOilAndGasPropertyAndEquipment',
  'PaymentsToExploreAndDevelopOilAndGasProperties', 'PaymentsForCapitalImprovements', 'PaymentsToAcquireOtherPropertyPlantAndEquipment', 'PaymentsForConstructionInProcess'].map((t) => `us-gaap:${t}`));
const isCashflow = (a) => (a.kind ?? roleKind(a.role)) === 'cashflow';
/** The purchase-of-property-and-equipment lines of a filing's investing section (its candidates, as cached):
 *  [{ element, label }] (see the header) */
export function capexLines(c, hand = new Set()) {
  const labels = new Map(Object.entries(c.labels ?? {})), lab = (x) => [].concat(labels.get(x) ?? []).join(' | '), out = new Map();
  for (const a of c.arcs ?? []) {
    if (!isCashflow(a) || a.weight !== -1 || !/investing/i.test(`${a.from} ${lab(a.from)}`) || out.has(a.to)) continue;
    const el = a.to, texts = [].concat(labels.get(el) ?? []).map((x) => x.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim());
    const words = local(el).replace(/([a-z])([A-Z])/g, '$1 $2');
    const own = !el.startsWith('us-gaap:') && !NOT_CAPEX.test(words) && !texts.some((x) => /\bof [A-Z]{2,}\b/.test(x)) && texts.find((t) => CAPEX.test(t) && !NOT_CAPEX.test(t));
    const listed = !el.startsWith('us-gaap:') && hand.has(local(el));
    if (PPE_ELEMENTS.has(el) || own || listed) out.set(el, { element: el, label: listed && !own ? `hand list: ${texts[0] || local(el)}` : own || texts[0] || local(el) });
  }
  return [...out.values()];
}
/** The capex lines' sum per period of a filing: [{ start, end, val, parts: [{ element, val }] }]; `hand`: the company's
 *  hand-listed elements (local names) */
export function capexSums(c, hand = new Set()) {
  const els = new Set(capexLines(c, hand).map((l) => l.element)), by = new Map();
  for (const f of c.facts ?? []) {
    if (!els.has(f.el) || !f.start || f.unit !== 'USD') continue;
    const k = `${f.start}|${f.end}`, p = by.get(k) ?? by.set(k, { start: f.start, end: f.end, parts: new Map() }).get(k);
    p.parts.set(f.el, f.val); // a fact repeated in an inline document counts once
  }
  return [...by.values()].map((p) => ({ start: p.start, end: p.end, val: [...p.parts.values()].reduce((a, v) => a + v, 0), parts: [...p.parts].map(([element, val]) => ({ element, val })) }));
}

export const GAIN_TAGS = ['GainLossOnDispositionOfAssets', 'GainLossOnDispositionOfAssets1', 'GainLossOnSaleOfBusiness', 'DisposalGroupNotDiscontinuedOperationGainLossOnDisposal',
  'GainLossOnSaleOfPropertyPlantEquipment', 'GainLossOnDispositionOfIntangibleAssets', 'GainsLossesOnSalesOfAssets'];
const OI = 'us-gaap:OperatingIncomeLoss';
/** Where each gain-on-disposal element sits in a filing's income statement: { accn, w: { Tag: weight } } (see the
 *  header). A gain counted inside another gain element on its way up is given 0 (its parent stands for it). */
export function gainPlacement(c) {
  const arcs = (c.arcs ?? []).filter((a) => (a.kind ?? roleKind(a.role)) === 'income'), gains = new Set(GAIN_TAGS.map((t) => `us-gaap:${t}`)), w = {};
  const up = (role, x, seen) => {
    if (x === OI) return 1;
    for (const a of arcs) if (a.role === role && a.to === x && !seen.has(a.from)) { const r = up(role, a.from, new Set([...seen, a.from])); if (r) return gains.has(a.from) ? 0 : a.weight * r; }
    return 0;
  };
  for (const t of GAIN_TAGS) {
    const el = `us-gaap:${t}`, roles = [...new Set(arcs.filter((a) => a.to === el).map((a) => a.role))];
    if (!roles.length) continue;
    w[t] = roles.map((r) => up(r, el, new Set([el]))).find((x) => x !== 0) ?? 0;
  }
  return { accn: c.accn ?? null, w };
}

/** The first tag of `chain` (us-gaap revenue tags, in the loader's order) that the filing's income statement
 *  calculation holds, or null (POST-HOC, second round: an asset manager's 10-K totals its revenue, $2.87B, under
 *  RevenueFromContractWithCustomerExcludingAssessedTax; the Revenues tag the loader read first, $0.57B, is a note's) */
export function statementRevenueTag(c, chain) {
  const inc = new Set((c.arcs ?? []).filter((a) => (a.kind ?? roleKind(a.role)) === 'income').flatMap((a) => [a.from, a.to]));
  return chain.find((t) => inc.has(`us-gaap:${t}`)) ?? null;
}
