;(() => {
  const SERVER = 'Trading view MCP'
  const T = { batch: 'mcp-tv-get-symbol-data-batch', px: 'mcp-tv-get-ohlcv', search: 'mcp-tv-search-symbols', news: 'mcp-tv-get-news', docs: 'mcp-tv-get-documents', docView: 'mcp-tv-get-document-view',
    alert: 'mcp-tv-create-alert', lists: 'mcp-watchlist-list-watchlists', addList: 'mcp-watchlist-add-to-watchlist' } // v34: the last three only on a tap
  // TradingView caps tool calls per day (shared with Claude sessions; resets 00:00 UTC), so the
  // background work is event-driven: fundamentals only when a stock's quote shows a newer fiscal
  // period (50 stocks per call); monthly prices for favourites once a month, other stocks every
  // three months (at most PX_OTHERS per visit) or when opened. Each saved doc records when it was
  // last answered (fundsAt, pxAt), so other tabs and devices skip it too.
  const PX_OTHERS = 10
  const RETRY_MS = 20 * 3600e3 // a stock TradingView answered is not asked again for 20 hours
  const FAIL_MS = 10 * 60e3 // after a failed call, not before 10 minutes
  const BG_MS = 20 * 60e3 // background updates at most every 20 minutes per list (quotes always)
  const COLS = ['description', 'close', 'currency', 'type', 'sector', 'market_cap_basic', 'price_earnings_ttm', 'non_gaap_price_to_earnings_per_share_forecast_next_fy',
    'earnings_per_share_forecast_next_fy', 'earnings_per_share_diluted_ttm', 'enterprise_value_ebitda_ttm', 'price_free_cash_flow_ttm', 'price_sales_current',
    'price_book_fq', 'return_on_invested_capital_fy', 'return_on_equity', 'piotroski_f_score_ttm', 'altman_z_score_ttm', 'price_target_1y', 'gross_margin',
    'debt_to_equity', 'net_debt_fq', 'revenue_forecast_next_fy', 'total_revenue_ttm', 'earnings_release_next_date', 'eps_surprise_percent_fq', 'revenue_surprise_percent_fq', 'industry',
    'total_revenue_fq', 'fiscal_period_end_fq', 'fiscal_period_end_fy', 'earnings_per_share_fy', 'total_revenue_fy', 'fiscal_period_fy', 'free_cash_flow_ttm',
    'piotroski_f_score_fy', 'change', 'price_52_week_high', 'price_52_week_low', 'dividends_yield', 'beta', 'total_shares_outstanding', 'net_income_ttm', 'cash_n_short_term_invest_fq', 'oper_income_ttm', 'beta_5_year', 'total_debt_fq',
    // Snowflake and the Earnings Hub card (progress/REDESIGN-PLAN.md): balance sheet, coverage, dividends, analysts, earnings.
    'total_current_assets_fq', 'total_current_liabilities_fq', 'total_liabilities_fq', 'total_equity_fq', 'current_ratio_fq',
    'cash_f_operating_activities_ttm', 'interst_cover_ttm', 'effective_interest_rate_on_debt_ttm', 'total_assets_to_equity_fq', 'return_on_assets',
    'dividend_payout_ratio_ttm', 'dividend_payout_ratio_fy', 'price_target_high', 'price_target_low', 'recommendation_total', 'Volatility.W',
    'earnings_per_share_diluted_yoy_growth_ttm', 'total_revenue_yoy_growth_ttm', 'earnings_per_share_fq', 'earnings_per_share_forecast_fq',
    'earnings_per_share_forecast_next_fq', 'revenue_forecast_fq', 'revenue_forecast_next_fq', 'earnings_release_next_time', 'earnings_release_date', 'earnings_release_time']
  // v34 (addition 9): the next dividend (ex-date, amount, payment date; Unix seconds) and the years it has grown
  COLS.push('dividend_ex_date_upcoming', 'dividend_amount_upcoming', 'dividend_payment_date_upcoming', 'continuous_dividend_growth')
  // Revenue, net income and EPS histories for the SVR chart (newest first; 32 quarters, 20 years).
  const H_COLS = ['total_revenue_fq_h', 'net_income_fq_h', 'earnings_per_share_diluted_fq_h', 'total_revenue_fy_h', 'net_income_fy_h',
    'earnings_per_share_diluted_fy_h', 'fiscal_period_end_fq',
    // the snowflake's histories that the saved fiscal years lack
    'dps_common_stock_prim_issue_fy_h', 'total_assets_fy_h', 'total_debt_fy_h', 'free_cash_flow_fy_h', 'ebitda_fy_h']
  // POST-HOC (2026-11-10, audit 1.8): the snowflake's dividend and asset histories come with the fundamentals (cache
  // doc `extra`), so its total no longer depends on whether the stock was ever opened (the h/ doc).
  const SNOW_FY = ['dps_common_stock_prim_issue_fy_h', 'total_assets_fy_h']
  const METHOD_NAMES = { pe: 'P/E مقارنة بتاريخه', peg: 'مكرر = النمو (قاعدة Lynch، نمو ربح السهم 3 سنين، أو الإيرادات لو فيه خسارة، بحد 25%)', dcf: 'DCF (التدفق النقدي)', graham: 'سقف Graham للمستثمر المتحفظ (فحص، مو قيمة عادلة)', ev: 'EV/EBITDA مقارنة بتاريخه', ps: 'P/S مقارنة بتاريخه',
    pb: 'P/B مقارنة بتاريخه', pbj: 'P/B من العائد على حقوق المساهمين', cash: 'أرضية الكاش (الكاش الصافي للسهم)', pen: 'P/E على متوسط ربح 5 سنوات' }
  const PROFILE_AR = { 'Mature / profitable': 'ناضجة ورابحة', 'Growth / tech': 'نمو وتقنية', 'Heavy / cyclical': 'ثقيلة ودورية', Financial: 'مالية',
    'Unprofitable growth': 'تنمو وتخسر', 'Pre-revenue': 'بدون إيرادات' }

  // The largest US companies (TradingView screener, 18 Oct 2026, one share class each, no
  // preferreds or foreign OTC listings). The tab shows the 25 biggest by today's market value.
  const BIG = ['NASDAQ:NVDA', 'NASDAQ:AAPL', 'NASDAQ:GOOGL', 'NASDAQ:MSFT', 'NASDAQ:AMZN', 'NASDAQ:SPCX', 'NASDAQ:META', 'NASDAQ:AVGO', 'NASDAQ:TSLA',
    'NYSE:LLY', 'NYSE:BRK.B', 'NASDAQ:MU', 'NASDAQ:WMT', 'NYSE:JPM', 'NASDAQ:AMD', 'NYSE:V', 'NYSE:XOM', 'NYSE:JNJ', 'NYSE:MA', 'NYSE:ABBV', 'NASDAQ:INTC',
    'NASDAQ:PLTR', 'NYSE:CVX', 'NASDAQ:COST', 'NASDAQ:CSCO', 'NYSE:KO', 'NYSE:ORCL', 'NYSE:PG', 'NYSE:UNH']
  const MAG7 = new Set(['NASDAQ:AAPL', 'NASDAQ:MSFT', 'NASDAQ:GOOGL', 'NASDAQ:AMZN', 'NASDAQ:NVDA', 'NASDAQ:META', 'NASDAQ:TSLA'])
  // Sector and industry P/E history, built by scripts/sector-pe.js (inlined at build time).
  const SECTOR_PE = /*SECTORS*/null
  // Target operating margins for the revenue DCF (scripts/build-peer-margins.js).
  const PEERS = /*PEERS*/null
  const FUNDS = /*FUNDS*/null // data/shariah/funds.json: each fund's holdings screened (scripts/shariah/fund-load.js)
  const SHARIAH = /*SHARIAH*/null // data/shariah: SEC inputs per US stock + the R1 industry table (scripts/shariah/sec-load.js)
  const BENCH = /*BENCH*/null // pages/bench.json: S&P 500 and TASI benchmarks (scripts/build-bench.js)
  const SECTOR_AR = {
    'Technology Services': 'خدمات التقنية (برمجيات وإنترنت)', 'Electronic Technology': 'التقنية الإلكترونية (رقائق وأجهزة)', Finance: 'المالية (بنوك وتأمين ومدفوعات)',
    'Health Technology': 'التقنية الصحية (أدوية وأجهزة طبية)', 'Retail Trade': 'التجزئة', 'Consumer Non-Durables': 'السلع الاستهلاكية الأساسية',
    'Consumer Services': 'الخدمات الاستهلاكية (سفر ومطاعم وترفيه)', 'Consumer Durables': 'السلع المعمرة (سيارات وأجهزة)', 'Producer Manufacturing': 'التصنيع والمعدات',
    'Energy Minerals': 'الطاقة (نفط وغاز)', 'Non-Energy Minerals': 'التعدين والمعادن', 'Process Industries': 'الكيماويات والمواد', 'Industrial Services': 'الخدمات الصناعية',
    Transportation: 'النقل', Utilities: 'المرافق (كهرباء ومياه)', Communications: 'الاتصالات', 'Commercial Services': 'الخدمات التجارية',
    'Health Services': 'الخدمات الصحية (تأمين صحي ومستشفيات)', 'Distribution Services': 'التوزيع', Miscellaneous: 'متنوع',
    'Other Metals/Minerals': 'معادن أخرى', 'Precious Metals': 'المعادن الثمينة (ذهب وفضة)', 'Industrial Machinery': 'المعدات الصناعية', 'Integrated Oil': 'شركات النفط الكبرى',
    'Electrical Products': 'المنتجات الكهربائية', Semiconductors: 'الرقائق (أشباه الموصلات)', 'Telecommunications Equipment': 'معدات الاتصالات والأجهزة', Biotechnology: 'التقنية الحيوية',
    'Packaged Software': 'البرمجيات', 'Finance/Rental/Leasing': 'التمويل والمدفوعات (فيزا وماستركارد)', 'Data Processing Services': 'خدمات معالجة البيانات',
    'Pharmaceuticals: Major': 'شركات الأدوية الكبرى', 'Aerospace & Defense': 'الطيران والفضاء والدفاع', 'Medical Specialties': 'الأجهزة الطبية',
    'Miscellaneous Commercial Services': 'خدمات تجارية متنوعة', 'Investment Banks/Brokers': 'بنوك الاستثمار والوساطة', 'Food: Specialty/Candy': 'الأغذية والحلويات',
    'Specialty Stores': 'المتاجر الكبرى والمتخصصة', Restaurants: 'المطاعم', 'Engineering & Construction': 'الهندسة والإنشاءات', 'Electronic Equipment/Instruments': 'الأجهزة الإلكترونية',
    'Information Technology Services': 'خدمات تقنية المعلومات', 'Internet Software/Services': 'الإنترنت (قوقل وميتا)', 'Real Estate Investment Trusts': 'صناديق العقار (ريت)',
    'Major Banks': 'البنوك الكبرى', 'Electric Utilities': 'الكهرباء', 'Investment Managers': 'إدارة الاستثمار', 'Property/Casualty Insurance': 'تأمين الممتلكات',
    'Multi-Line Insurance': 'التأمين المتعدد',
  }
  // The rest of the industries in pages/peer-margins.json (the revenue DCF names its industry).
  const INDUSTRY_AR = {
    'Advertising/Marketing Services': 'الإعلان والتسويق', 'Agricultural Commodities/Milling': 'السلع الزراعية والمطاحن', 'Air Freight/Couriers': 'الشحن الجوي والبريد السريع', 'Airlines': 'الطيران',
    'Apparel/Footwear Retail': 'متاجر الملابس والأحذية', 'Apparel/Footwear': 'الملابس والأحذية', 'Auto Parts: OEM': 'قطع غيار السيارات', 'Beverages: Alcoholic': 'المشروبات الكحولية',
    'Beverages: Non-Alcoholic': 'المشروبات', 'Broadcasting': 'البث الإذاعي والتلفزيوني', 'Building Products': 'مواد ومنتجات البناء', 'Cable/Satellite TV': 'تلفزيون الكيبل والأقمار',
    'Casinos/Gaming': 'الكازينوهات والألعاب', 'Chemicals: Agricultural': 'الكيماويات الزراعية', 'Chemicals: Major Diversified': 'شركات الكيماويات الكبرى', 'Chemicals: Specialty': 'الكيماويات المتخصصة',
    'Commercial Printing/Forms': 'الطباعة التجارية', 'Computer Peripherals': 'ملحقات الكمبيوتر', 'Computer Processing Hardware': 'أجهزة الكمبيوتر والخوادم', 'Construction Materials': 'مواد البناء',
    'Containers/Packaging': 'التغليف والعبوات', 'Contract Drilling': 'الحفر بالعقود', 'Department Stores': 'المتاجر الكبرى', 'Electronic Components': 'المكونات الإلكترونية',
    'Electronic Production Equipment': 'معدات تصنيع الإلكترونيات', 'Electronics Distributors': 'موزعو الإلكترونيات', 'Environmental Services': 'الخدمات البيئية', 'Financial Publishing/Services': 'البيانات والخدمات المالية',
    'Food Distributors': 'موزعو الأغذية', 'Food Retail': 'متاجر الأغذية', 'Food: Major Diversified': 'شركات الأغذية الكبرى', 'Food: Meat/Fish/Dairy': 'اللحوم والأسماك والألبان',
    'Gas Distributors': 'توزيع الغاز', 'Home Furnishings': 'الأثاث المنزلي', 'Homebuilding': 'بناء المنازل', 'Hospital/Nursing Management': 'إدارة المستشفيات ودور الرعاية',
    'Hotels/Resorts/Cruise lines': 'الفنادق والمنتجعات والرحلات البحرية', 'Household/Personal Care': 'المنتجات المنزلية والعناية الشخصية', 'Industrial Specialties': 'المواد الصناعية المتخصصة', 'Insurance Brokers/Services': 'وسطاء وخدمات التأمين',
    'Internet Retail': 'التجارة الإلكترونية', 'Life/Health Insurance': 'تأمين الحياة والصحة', 'Major Telecommunications': 'شركات الاتصالات الكبرى', 'Managed Health Care': 'التأمين الصحي',
    'Marine Shipping': 'الشحن البحري', 'Medical/Nursing Services': 'الخدمات الطبية والتمريضية', 'Metal Fabrication': 'تصنيع المعادن', 'Miscellaneous Manufacturing': 'تصنيع متنوع',
    'Motor Vehicles': 'السيارات', 'Movies/Entertainment': 'الأفلام والترفيه', 'Oil & Gas Pipelines': 'أنابيب النفط والغاز', 'Oil & Gas Production': 'إنتاج النفط والغاز',
    'Oil Refining/Marketing': 'تكرير وتسويق النفط', 'Oilfield Services/Equipment': 'خدمات ومعدات حقول النفط', 'Other Consumer Services': 'خدمات استهلاكية أخرى', 'Other Transportation': 'نقل آخر',
    'Personnel Services': 'خدمات التوظيف', 'Railroads': 'السكك الحديدية', 'Real Estate Development': 'التطوير العقاري', 'Recreational Products': 'المنتجات الترفيهية',
    'Regional Banks': 'البنوك الإقليمية', 'Specialty Insurance': 'التأمين المتخصص', 'Steel': 'الحديد والصلب', 'Trucking': 'النقل بالشاحنات',
    'Trucks/Construction/Farm Machinery': 'الشاحنات ومعدات البناء والزراعة', 'Wholesale Distributors': 'تجارة الجملة', 'Wireless Telecommunications': 'الاتصالات اللاسلكية',
  }
  const nameAr = (key) => SECTOR_AR[key] ?? INDUSTRY_AR[key] ?? key

  const $ = (id) => document.getElementById(id)
  const state = { sh: {}, fundOpen: null, fundAll: {}, snap: {}, market: 'us', lists: { us: [], sa: [], big: BIG, fav: [] }, groups: { us: [], sa: [], big: [], fav: [] }, svrMean: {}, underCap: false, secKind: 'sector', quotes: {}, cache: {}, quarters: {}, hist: {}, scores: {}, fair: {}, exp: {}, proj: {}, rdcf: {}, snow: {}, ehs: {}, elog: {}, guide: {}, eView: {}, projOpen: false, ctxOpen: new Set(), news: {}, ideas: {}, errors: {},
    open: null, sort: { key: 'sym', dir: 1 }, filter: '', group: '', limit: 60, focusSym: null, preset: '', notes: {}, alerts: {}, compare: [], wl: null }
  let db = null
  let mcp = null

  const marketOf = (sym) => (sym.startsWith('TADAWUL:') ? 'sa' : 'us')
  // Rounded first, so a tiny negative prints 0, not -0 (ZETA's ROE −0.27 showed "-0%", RTX's change "-0.0%").
  const fmt = (x, d = 1) => (Number.isFinite(x) ? (+x.toFixed(d) || 0).toFixed(d) : '—')
  // Decimals for the stock's price-level numbers: 4 under $1, as brokers quote (DVLT 0.1338 showed 0.13).
  const dp = (q) => (q?.close > 0 && q.close < 1 ? 4 : 2)
  // A price with its currency: $ before dollars, a small ر.س after riyals (outside the number font).
  const money = (q, x) => (!Number.isFinite(x) ? '—' : q?.currency === 'USD' ? `$${x.toFixed(dp(q))}` : `${x.toFixed(dp(q))}${q?.currency ? `<span class="cur">${q.currency === 'SAR' ? 'ر.س' : esc(q.currency)}</span>` : ''}`)
  // TradingView's quarter label in Arabic: "Q2 2026" → "الربع الثاني 2026".
  const qAr = (l) => String(l ?? '').replace(/^Q([1-4]) (\d{4})$/, (_, n, y) => `الربع ${['الأول', 'الثاني', 'الثالث', 'الرابع'][n - 1]} ${y}`)
  // A sign only when the rounded value is not zero, so it never contradicts the colour taken from the raw value.
  const pct = (x, d = 0) => { if (!Number.isFinite(x)) return '—'; const v = +(100 * x).toFixed(d) || 0; return `${v > 0 ? '+' : ''}${v.toFixed(d)}%` }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // A signed number inside plain Arabic text (the tiles' tips), isolated LTR so '-66%' does not show as '66%-'.
  const ltr = (s) => `\u2066${s}\u2069`
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u ?? '')) ? u : '#') // audit 1.10: no javascript: links from news or ideas
  const NO_FIN = 'ما فيه بيانات مالية سنوية لهذا السهم'

  function notice(text, bad = false) {
    const n = $('notice')
    clearTimeout(toastT)
    n.hidden = !text
    n.className = bad ? 'notice bad' : 'notice'
    n.textContent = text || ''
  }

  function explainError(e) {
    if (/quota/i.test(`${e?.code} ${e?.message}`)) return 'وصلنا حد TradingView اليومي لعدد الطلبات. يرجع بعد منتصف الليل بتوقيت غرينتش (3 الفجر بتوقيت السعودية).'
    switch (e?.code) {
      case 'server_not_connected': return 'ربط TradingView غير موجود في حسابك. أضفه من claude.ai ← Settings ← Connectors، وبعدها افتح الصفحة من جديد.'
      case 'needs_reauth': return 'انتهى تسجيل الدخول في ربط TradingView. أعد ربطه من claude.ai ← Settings ← Connectors.'
      case 'selection_required': return 'عندك أكثر من ربط باسم TradingView. اختر واحد من الرسالة اللي تطلع لك فوق الصفحة.'
      case 'not_in_manifest': return 'الصفحة ما عندها إذن تستخدم TradingView. اسمح لها من قائمة الصلاحيات في الصفحة.'
      case 'approval_required': return 'الطلب يحتاج موافقتك. اضغط "تحديث الأسعار" ووافق.'
      case 'not_granted': case 'capability_disabled': case 'capability_removed': return 'الصفحة ما تقدر توصل لـ TradingView هنا. افتحها من claude.ai.'
      case 'tool_error': return `TradingView رد بخطأ: ${e.message || ''}`
      case 'server_unavailable': return 'TradingView ما رد الحين. جرّب بعد شوي.'
      default: return `صار خطأ (${e?.code || 'غير معروف'}).`
    }
  }

  async function call(tool, input, cache) {
    const opts = cache ? { cache } : undefined
    try {
      return (await mcp.callTool(SERVER, tool, input, opts)).payload
    } catch (e) {
      if (!e?.retryable) throw e
      await new Promise((ok) => setTimeout(ok, Math.min(60000, e.retryAfterMs ?? 800 + Math.random() * 1200)))
      return (await mcp.callTool(SERVER, tool, input, opts)).payload
    }
  }

  // A fetch saves only the fields it fetched (update merges; a missing doc is created), so it can
  // never drop the rest of a saved doc, nor rebuild one from a page that has not read it yet.
  // One write at a time per doc (db.d.ts), so a first update that creates the doc is seen by the next.
  const saving = {}
  // POST-HOC (2026-11-10, audit 1.10): a failed update falls back to a full set() only once a read shows
  // the doc missing; set() over a doc that exists would drop every field this write does not carry.
  const upsert = (path, fields) => db.doc(path).update(fields)
    .catch((e) => db.doc(path).get().then((snap) => (snap.exists ? Promise.reject(e) : db.doc(path).set(fields))))
  function save(path, fields) {
    if (!db) return Promise.resolve()
    return (saving[path] = (saving[path] ?? Promise.resolve()).then(() => upsert(path, fields).catch(() => {})))
  }
  const recent = (at, ms) => Date.now() - (at ?? 0) < ms
  const failedAt = {} // symbol (fundamentals) or 'px:'+symbol → time of the last failed call

  async function pool(items, worker, limit) {
    let i = 0
    const next = async () => {
      while (i < items.length) await worker(items[i++])
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next))
  }

  // ---------------------------------------------------------------- data

  // Returns the stocks whose batch failed; throws when every batch of this call did. A stock another
  // tab quoted in the last 5 minutes (the host cache's staleTime) is not asked again: the Big and
  // favourites tabs' batches never match the US list's, so the cache could not answer them.
  const quotedAt = {}
  const QUOTE_MS = 15 * 60e3 // a quote is reused for 15 minutes across tabs (audit 1.9: was 5; a US↔SA switch cost 21 calls)
  // POST-HOC (2026-11-10, audit 1.5): one stock's bad doc no longer fails its whole batch of 50 (a cache doc
  // with labels and no series left 13 of 60 rows scored and blamed TradingView).
  const computeSafe = (sym) => { try { compute(sym); logFair(sym); noteSeen(sym) } catch (e) { state.errors[sym] = `ما قدرت أحسب هذا السهم (${e?.message ?? e})`; dirty.add(sym) } }
  // v28 (2026-11-10, audit plan step 1): a monthly fair-value log, the start of a forward track record
  // ("قلنا X قبل سنة، السعر صار Y"). The first fair value a stock gets each month on a live quote is kept with
  // that day's price: fvlog/<bucket> → { m2026_11: { <sym>: { sym, fair, close, day, weak } } }. Nothing is
  // shown from it yet. Read with the saved docs; written only once that read succeeded, 4 s after the last
  // new entry, one write per bucket (the month's whole map: entries another tab wrote in between come back
  // the next time those stocks are computed).
  const fvlog = {}
  let fvReady = false
  let fvTimer = null
  const fvDirty = new Set()
  function logFair(sym) {
    const q = state.quotes[sym]
    const fair = state.fair[sym]?.fair
    if (!db || !fvReady || !(fair > 0) || !(q?.close > 0) || q.__at) return
    const mk = 'm' + monthKey(Math.floor(Date.now() / 1000)).replace('-', '_')
    const b = bucketOf(sym)
    const m = ((fvlog[b] ??= {})[mk] ??= {})
    if (m[snapKey(sym)]) return
    m[snapKey(sym)] = { sym, fair: +fair.toPrecision(6), close: q.close, day: new Date().toISOString().slice(0, 10), weak: !!weakFair(sym) }
    fvDirty.add(b)
    clearTimeout(fvTimer)
    fvTimer = setTimeout(() => {
      for (const d of fvDirty) save(`fvlog/${d}`, { [mk]: fvlog[d][mk] })
      fvDirty.clear()
    }, 4000)
  }
  async function loadFvlog() {
    if (!db) return
    const snap = await db.collection('fvlog').limit(64).get().catch(() => null)
    if (!snap) return
    for (const d of snap.docs) fvlog[d.id] = { ...d.data(), ...(fvlog[d.id] ?? {}) }
    fvReady = true
    renderTrackLine()
  }
  // POST-HOC (2026-11-10, audit 1.5): the last quotes are saved (qsnap/<bucket>, at most every 3 hours a
  // stock) and shown, dated, when TradingView refuses: on a day the quota was spent a cold start showed 700
  // grey skeletons though fundamentals and prices were saved. 32 docs, a stock's bucket from its symbol.
  const SNAP_MS = 3 * 3600e3
  const bucketOf = (sym) => `b${String([...sym].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 32).padStart(2, '0')}`
  const snapKey = (sym) => sym.replace(/[^A-Za-z0-9_-]/g, '_')
  function saveSnap(rows) {
    const now = Date.now()
    const by = {}
    for (const [sym, row] of Object.entries(rows)) {
      if (recent(state.snap[sym]?.at, SNAP_MS)) continue
      state.snap[sym] = { sym, at: now, row }
      ;((by[bucketOf(sym)] ??= {})[snapKey(sym)] = { sym, at: now, row })
    }
    for (const [b, rs] of Object.entries(by)) save(`qsnap/${b}`, { rows: rs })
  }
  // Every quote enters the page here, its price-dependent fields put at its close (engine freshQuote, POST-HOC 2026-12-01:
  // TradingView's ratios can be at an older price than its close). What is saved (qsnap) stays TradingView's answer.
  const putQuote = (sym, row, at) => (state.quotes[sym] = freshQuote(at ? { ...row, __at: at } : row))
  // Saved quotes for stocks TradingView did not answer now; returns the oldest date used, or null.
  function fromSnap(syms) {
    let oldest = null
    for (const sym of syms) {
      const sn = state.snap[sym]
      if (state.quotes[sym] && !state.quotes[sym].__at) continue
      if (!sn?.row) { if (!state.quotes[sym]) { state.errors[sym] ??= 'ما وصلت أسعاره من TradingView، وما عندنا أسعار محفوظة له.'; dirty.add(sym) } continue }
      putQuote(sym, sn.row, sn.at)
      oldest = Math.min(oldest ?? Infinity, sn.at)
      computeSafe(sym)
    }
    return oldest
  }
  async function loadQuotes(symbols, fresh = false) {
    if (!fresh) symbols = symbols.filter((s) => !recent(quotedAt[s], QUOTE_MS))
    const chunks = []
    for (let i = 0; i < symbols.length; i += 50) chunks.push(symbols.slice(i, i + 50))
    let firstError = null
    const lost = []
    await pool(chunks, async (chunk) => {
      try {
        const p = await call(T.batch, { symbols: chunk, columns: COLS }, fresh ? { staleTime: 0, refresh: true } : { staleTime: QUOTE_MS, gcTime: 3600000 })
        // 429/5xx come back this way (see loadHist); its text is kept so the quota message can match it
        if (p?.success === false) throw { code: 'server_unavailable', message: [p?.error, p?.message, ...(p?.warnings ?? [])].filter(Boolean).join(' ') }
        for (const [sym, row] of Object.entries(p?.data ?? {})) { putQuote(sym, row); quotedAt[sym] = Date.now() }
        for (const m of p?.missing ?? []) state.errors[m.symbol] = 'TradingView ما لقى السهم'
        // POST-HOC (2026-11-10, audit 1.5): a market that did not answer (partial) leaves its stocks in neither
        // list; they count as lost, so they are reported and filled from the saved quotes.
        const known = new Set([...Object.keys(p?.data ?? {}), ...(p?.missing ?? []).map((m) => m.symbol)])
        lost.push(...chunk.filter((sym) => !known.has(sym)))
        if (p?.data) saveSnap(p.data)
        if (cacheRead) chunk.forEach(computeSafe) // quotes asked during the boot's reads are computed once those are in (v30, audit 3.6)
        scheduleRender()
      } catch (e) {
        firstError ??= e
        lost.push(...chunk)
      }
    }, 3)
    if (firstError && lost.length === symbols.length) throw firstError // was: no quote in any tab yet
    return lost
  }

  // All saved histories (`cache`: fiscal years and monthly prices; `q`: the last 16 quarters; `h`:
  // the SVR chart's revenue histories) in
  // pages of 150, so a long list is not 700 separate reads.
  async function loadCollection(name, into) {
    if (!db) return
    let last = ''
    for (let guard = 0; guard < 40; guard += 1) {
      let q = db.collection(name).orderBy('sym').limit(150)
      if (last) q = q.where('sym', '>', last)
      const snap = await q.get()
      for (const d of snap.docs) {
        const v = d.data()
        const sym = v.sym ?? d.id
        into[sym] = v
        if (v.sym) last = v.sym
      }
      if (snap.size < 150) break
    }
  }
  // v33 (audit 3.6): h/ (quarterly histories for the panel's charts) is read when a stock is opened, not at boot.
  // (2026-11-30: and the SEC inputs of the list's US stocks outside data/fq, secx/; unreadable, those stocks show no block, as before)
  const loadCacheFromDb = () => Promise.all([loadCollection('cache', state.cache), loadCollection('q', state.quarters), loadSnaps(), loadFvlog(), loadSecx().catch(() => {})])
  async function loadSnaps() {
    if (!db) return
    const snap = await db.collection('qsnap').limit(64).get()
    for (const d of snap.docs) for (const v of Object.values(d.data()?.rows ?? {})) if (v?.sym && v.row && !(state.snap[v.sym]?.at > v.at)) state.snap[v.sym] = v
  }

  // Fundamentals (fiscal years → cache/<sym>, quarters → q/<sym>) are fetched again only when the
  // quote shows a fiscal year or quarter newer than the saved one: docs saved from now on keep the
  // period ends they hold (fyEnd, fqEnd), older docs are compared by their last label. Also while the
  // newest saved period lacks a figure the one before it has and ended recently: TradingView adds
  // the cash flow and balance sheet days to weeks after the results (JNJ's Q3 2026 sat without them
  // until January). fundsDue still waits 20 hours between asks.
  const qNum = (x) => {
    if (typeof x === 'number') { const d = new Date(x * 1000); return d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3) + 1 }
    const m = /^Q([1-4]) (\d{4})$/.exec(x ?? '')
    return m ? Number(m[2]) * 4 + Number(m[1]) : -1
  }
  const partial = (h, end, days) => {
    const n = h?.labels?.length ?? 0
    return n > 1 && Date.now() - end * 1000 < days * 864e5 && Object.values(h.series).some((a) => a?.[n - 1]?.value == null && a?.[n - 2]?.value != null)
  }
  function fyDue(s) {
    const q = state.quotes[s]
    const d = state.cache[s]
    // POST-HOC (2026-11-10, audit 1.5): an empty first answer (`missing`) is asked again after 3 days, not only
    // once the quote shows a newer fiscal year (the stock read "no annual data" for up to a year).
    return !!q && ((d?.missing && !d?.fin && !recent(d.fundsAt, 3 * 864e5)) || partial(d?.fin, q.fiscal_period_end_fy, 200) || (d?.fyEnd != null ? q.fiscal_period_end_fy > d.fyEnd : !d || Number(q.fiscal_period_fy) > Number(d.fin?.labels?.at(-1) ?? 0)))
  }
  function fqDue(s) {
    const q = state.quotes[s]
    const d = state.quarters[s]
    return !!q && (partial(d?.fq, q.fiscal_period_end_fq, 120) || (d?.fqEnd != null ? q.fiscal_period_end_fq > d.fqEnd : Number.isFinite(q.fiscal_period_end_fq) && qNum(q.fiscal_period_end_fq) > qNum(d?.fq?.labels?.at(-1))))
  }
  // POST-HOC (2026-11-10, audit 1.1): `rebase` (set by loadPx when TradingView restated the saved prices,
  // i.e. a split or bonus issue) makes the fundamentals due at once: until then history multiples mixed
  // adjusted prices with unadjusted EPS (10-for-1: fair $1.05 at a $10 price).
  // A doc saved before the snowflake's histories came with the fundamentals (no `extra`) is due once (audit 1.8).
  const fundsDue = (s) => !recent(failedAt[s], FAIL_MS) && (!!state.cache[s]?.rebase || (!recent(state.cache[s]?.fundsAt, RETRY_MS) && (fyDue(s) || fqDue(s) || (!!state.cache[s]?.fin && !('extra' in state.cache[s])))))

  // Both periods for up to 50 stocks in one call: TradingView's *_fy_h / *_fq_h screener columns in
  // the financial-history shape the engine reads (histFromBatch, 16 points as before). An empty or
  // failed answer never replaces saved figures (PG's and V's quarters were saved as null on 19 Oct).
  // A failed call throws with the stocks it covered (e.syms).
  async function loadFunds(syms) {
    const lost = []
    for (let i = 0; i < syms.length; i += 50) {
      const chunk = syms.slice(i, i + 50)
      let p
      try {
        p = await call(T.batch, { symbols: chunk, columns: [...HIST_COLS, ...SNOW_FY] })
        if (p?.success === false) throw { code: 'server_unavailable' }
      } catch (e) {
        chunk.forEach((x) => { failedAt[x] = Date.now() })
        throw { code: e?.code, message: e?.message, syms: chunk }
      }
      const now = Date.now()
      const unknown = new Set((p?.missing ?? []).map((m) => m.symbol))
      for (const sym of chunk) {
        const row = p?.data?.[sym]
        if (!row && !unknown.has(sym)) { failedAt[sym] = now; lost.push(sym); continue } // a market that did not answer (partial)
        const fin = row && histFromBatch(row, 'fy')
        // POST-HOC (2026-11-10, audit 1.5): quarterly arrays that are there but all null (no revenue, EPS or net
        // income) are no answer either; they overwrote good saved quarters (PG and V again, guarded only when absent).
        const fq0 = row && histFromBatch(row, 'fq')
        const fq = fq0 && ['revenue', 'eps', 'net_income'].some((k) => fq0.series[k]?.some((v) => v.value != null)) ? fq0 : null
        const old = state.cache[sym] ?? {}
        const extra = Object.fromEntries(SNOW_FY.filter((k) => Array.isArray(row?.[k])).map((k) => [k, row[k]]))
        const c = fin && parseFundamentals(fin).length ? { sym, fin, fyEnd: row.fiscal_period_end_fy, missing: false, fundsAt: now, fetchedAt: now, rebase: false, extra }
          // Nothing saved and nothing returned: remember the quote's period, so it is asked again
          // only once the quote shows a newer one (a recent IPO with no full fiscal year yet).
          : { sym, fundsAt: now, rebase: false, ...(cacheOk && !old.fin ? { missing: true, fyEnd: state.quotes[sym]?.fiscal_period_end_fy ?? null } : {}) }
        state.cache[sym] = { ...old, ...c }
        await save(`cache/${sym}`, c)
        if (fq) {
          state.quarters[sym] = { sym, fq, fqEnd: row.fiscal_period_end_fq, fetchedAt: now }
          await save(`q/${sym}`, state.quarters[sym])
        } else if (cacheOk && !state.quarters[sym]?.fq && Number.isFinite(state.quotes[sym]?.fiscal_period_end_fq)) {
          state.quarters[sym] = { sym, fqEnd: state.quotes[sym].fiscal_period_end_fq, fetchedAt: now }
          await save(`q/${sym}`, state.quarters[sym])
        }
        computeSafe(sym)
      }
    }
    if (lost.length) throw { code: 'server_unavailable', syms: lost }
  }

  // Monthly prices (cache/<sym>.px): favourites once a calendar month, other stocks every three
  // months or when opened, ones with no bars every three months (older code saved a failed call so:
  // CRCL), and at most weekly while a saved close of the last 52 weeks is outside today's 52-week
  // range (TradingView has adjusted a split since: DKI, Oct 2026). A saved 240+ month series takes
  // the last 6 bars, kept when the first (a finished month) matches the saved close within 1%;
  // otherwise (bars are split-adjusted only, so a split, or a gap over 5 months) all 252 again. A
  // shorter series is a young listing and gets all 252 (same one call).
  function pxDue(s, opened = false) {
    const d = state.cache[s]
    if (!state.quotes[s] || recent(d?.pxAt, opened ? FAIL_MS : RETRY_MS) || recent(failedAt[`px:${s}`], FAIL_MS)) return false
    const px = d?.px
    if (!px?.t?.length) return opened || !recent(d?.pxAt, 864e5) // audit 1.6: was 90 days
    const q = state.quotes[s]
    const yr = px.c.filter((c, i) => c > 0 && px.t[i] > Date.now() / 1000 - 335 * 86400)
    if ((Math.min(...yr) < q.price_52_week_low * 0.97 || Math.max(...yr) > q.price_52_week_high * 1.03) && !recent(d.pxAt, 7 * 864e5)) return true
    const cur = monthKey(Date.now() / 1000)
    // when TradingView was last asked counts too: a suspended stock gets no new bars
    const seen = Math.max(px.t.at(-1), (d.pxAt ?? 0) / 1000)
    return monthKey(seen) < (opened || state.lists.fav.includes(s) ? cur : addMonths(cur, -2))
  }
  async function loadPx(s) {
    const old = state.cache[s]?.px?.t?.length >= 240 ? state.cache[s].px : null
    const get = async (count) => (await call(T.px, { symbol: s, interval: 'M', count, format: 'columns' }))?.bars
    let b
    try {
      b = await get(old ? 6 : 252)
      if (old && b?.t?.length) {
        const k = old.t.findIndex((t) => monthKey(t) === monthKey(b.t[0]))
        if (k >= 0 && Math.abs(b.c[0] / old.c[k] - 1) < 0.01) b = { t: [...old.t.slice(0, k), ...b.t].slice(-252), c: [...old.c.slice(0, k), ...b.c].slice(-252) }
        else b = await get(252)
      }
    } catch (e) {
      failedAt[`px:${s}`] = Date.now()
      throw { code: e?.code, message: e?.message, syms: [s] }
    }
    // POST-HOC (2026-11-10, audit 1.1): a finished month whose close moved more than 1% means TradingView
    // restated the series (split, reverse split or bonus issue); the per-share fundamentals saved before
    // are then on the old basis, so they are asked again now (one call) and, if that fails, at the next run.
    const prev = state.cache[s]?.px
    const rebase = !!(prev?.t?.length && b?.t?.length) && prev.t.slice(0, -1).some((t, i) => {
      const j = b.t.findIndex((u) => monthKey(u) === monthKey(t))
      return j >= 0 && j < b.t.length - 1 && prev.c[i] > 0 && Math.abs(b.c[j] / prev.c[i] - 1) > 0.01
    })
    // POST-HOC (2026-12-01b): the month still trading is never saved as a bar. TradingView's last 1M bar is the forming
    // month, and once saved it was read as that month's close (77 stocks' November bars saved 3-14 Nov, one 206.69
    // against the 30 Nov close 152.55). Until the month ends the quote stands for it (closesOf); its bar comes with the
    // next call or from the month's last daily session (scripts/site/quotes.js fillMonths).
    const cur = monthKey(Date.now() / 1000), n = b?.t?.findIndex((t) => monthKey(t) >= cur) ?? -1
    if (n >= 0) b = { t: b.t.slice(0, n), c: b.c.slice(0, n) }
    const f = { sym: s, pxTried: true, pxAt: Date.now(), ...(b?.t?.length ? { px: { t: b.t, c: b.c } } : {}), ...(rebase && state.cache[s]?.fin && !recent(state.cache[s]?.fundsAt, FAIL_MS) ? { rebase: true } : {}) } // fundamentals asked minutes ago are already on the new basis
    state.cache[s] = { ...(state.cache[s] ?? {}), ...f }
    await save(`cache/${s}`, f)
    compute(s)
    if (f.rebase) await loadFunds([s]).catch(() => {})
  }

  // Fetched when a stock is opened, and again once its quote shows a newer quarter; after a failed
  // or empty answer, not before 10 minutes (the batch tool reports 429/5xx as success: false rather
  // than throwing). Monthly prices come from loadPx when the stock is opened (older docs' px is still read).
  async function loadHist(sym) {
    if (!(sym in state.hist) && db) {
      state.hist[sym] = { sym, loading: true }
      const snap = await db.doc(`h/${sym}`).get().catch(() => null)
      if (snap?.exists) state.hist[sym] = snap.data()
      else delete state.hist[sym]
      if (state.hist[sym]?.h && state.open === sym) redraw(sym) // the panel's charts; the values do not read h
    }
    const doc = state.hist[sym]
    const stale = !doc || doc.error || state.quotes[sym]?.fiscal_period_end_fq > (doc.h?.fiscal_period_end_fq ?? -Infinity) || !('total_assets_fy_h' in (doc.h ?? {}))
    if (!mcp || doc?.loading || !stale || Date.now() - (doc?.at ?? 0) < 6e5) return
    state.hist[sym] = { ...doc, loading: true }
    try {
      const p = await call(T.batch, { symbols: [sym], columns: H_COLS })
      const h = p?.data?.[sym]
      if (!h?.total_revenue_fq_h) throw { code: p?.success === false ? 'server_unavailable' : 'no_history' }
      state.hist[sym] = { sym, h, px: doc?.px ?? null, fetchedAt: Date.now() }
      if (db) await db.doc(`h/${sym}`).set(state.hist[sym]).catch(() => {})
      compute(sym)
    } catch (e) {
      state.hist[sym] = doc?.h ? { ...doc, at: Date.now() }
        : { sym, at: Date.now(), error: e?.code === 'no_history' ? 'TradingView ما عنده تاريخ إيرادات ربعية لهذا السهم.' : explainError(e) }
    }
    if (state.open === sym) redraw(sym)
  }

  // Market value at the price shown, on every share class (allShares: an Up-C's units; quoteShares: an
  // ADR's quote can carry its home listing's).
  const mv = (q) => (allShares(q) ? q.close * allShares(q) : null)

  // The live page's own valuation choices (POST-HOC, 2026-10-21, from an audit of the page; study 7's
  // tested blend is unchanged in the engine): Graham's number is the most a defensive investor
  // should pay (The Intelligent Investor, ch. 14), so it is shown as a check with no weight; Lynch's
  // "P/E = growth" rule is for growth companies, so it counts only when the growth the rule uses is
  // at least 10% (AAPL at 6.9% gave $60): 3-year EPS growth, or revenue growth when EPS growth has
  // no value, as the engine's own rule (fixed 2026-10-21: MU, a loss in FY2023, had lost the method
  // while growing revenue 105% a year); the DCF starts from analysts' growth for the forecast year
  // and discounts at a CAPM rate (see liveDcf).
  // POST-HOC (2026-11-10, audit 2.2, live only, untested: no history of forecasts or book values to test on):
  // REITs are valued on EV/EBITDA 50%, P/S 25% and the 5-year-average P/E 25% (Study 18's option C until it
  // reports), never on P/B from ROE: ROE after depreciation is not a REIT's return (O: ROE 3.45% gave 0.15×
  // book, 6.08 at a 59.50 price). Other financials keep that leg only at 0 < P/B ≤ 4; above it the leg's own
  // cap of 4× book binds and it measures nothing (V 59% and MA 52% of price): they are valued on their own
  // P/E history, the configuration the studies tested.
  const REIT = 'Real Estate Investment Trusts'
  const REIT_W = METHODS.map((m) => ({ ev: 0.5, ps: 0.25, pen: 0.25 })[m] ?? 0)
  // POST-HOC (2026-11-10, Study 18 E1, adopted: PROTOCOL-study18.md, reports/study18.txt): the same weights for
  // the whole group of capital-light financials (REITs, lenders, brokers, insurance brokers, investment
  // managers): closer to the price a year later in 13 of 14 years (median error 0.229 against 0.271 on P/E
  // alone, Holm p 0.0005, and not only by sitting nearer the price). Banks and insurers keep P/E and P/B.
  const LIGHT_FIN = new Set([REIT, 'Finance/Rental/Leasing', 'Investment Banks/Brokers', 'Insurance Brokers/Services', 'Investment Managers'])
  function liveFairValues(fv, q, funds, g = null, revG3 = null) {
    const v = { ...fv.values }
    if (!(g >= 0.1)) v.peg = null
    const reit = fv.profile === 'Financial' && q.industry === REIT
    const light = fv.profile === 'Financial' && LIGHT_FIN.has(q.industry)
    const d = liveDcf(q, fv.values.dcf, revG3)
    if (d) v.dcf = d.value
    const close = q.close
    const bvps = q.price_book_fq > 0 ? close / q.price_book_fq : null
    const eps = q.earnings_per_share_diluted_ttm
    const roe = Number.isFinite(q.return_on_equity) ? q.return_on_equity / 100 : null
    const shares = allShares(q)
    if (eps > 0 && bvps > 0) v.graham = Math.sqrt(22.5 * eps * bvps)
    if (bvps > 0 && roe != null && !reit && q.price_book_fq <= 4) {
      const x = bvps * Math.min(4, (roe - PARAMS.termGrowth) / (PARAMS.discount - PARAMS.termGrowth))
      v.pbj = x > 0 ? x : null
    }
    // a bank's or insurer's cash is its clients' and policyholders' (IBKR showed 176.27 at $82.74)
    if (fv.profile !== 'Financial' && Number.isFinite(q.net_debt_fq) && shares) {
      const x = -q.net_debt_fq / shares
      v.cash = x > 0 ? x : null
    }
    // POST-HOC (2026-10-22, display only; the blend is the same): PEG outside Lynch's rule gets no weight,
    // like Graham, and coverage is over the weights left (KO showed 85% with every method there).
    const weights = (light ? REIT_W : WEIGHTS[fv.profile]).map((w, i) => (METHODS[i] === 'graham' || (METHODS[i] === 'peg' && !(g >= 0.1)) ? 0 : w))
    // POST-HOC (2026-10-23, study 16 D2 C): a method above 3× or below ⅓ of the methods' weighted median is left out.
    const b = blendTrimmed(v, weights)
    const used = METHODS.filter((m, i) => weights[i] > 0 && v[m] > 0).map((m) => v[m])
    return { values: v, weights, profile: fv.profile, reit, light, lynchPE: g >= 0.1 ? 100 * Math.min(PARAMS.maxGrowth, g) : null, fair: b?.fair ?? null, dropped: b?.dropped ?? [], med: b?.med ?? null, coverage: b ? b.coverage / weights.reduce((a, w) => a + w, 0) : 0, dcf: d,
      low: used.length ? Math.min(...used) : null, high: used.length ? Math.max(...used) : null }
  }

  // DCF on free cash flow per share (TTM ÷ today's shares): year 1 grows at analysts' revenue growth
  // for the forecast year (−20%…60%; else the engine's 3-year rate), then fades in a straight line
  // from min(year 1, 25%) to 2.5% by year 10; discount = CAPM, 4.5% + beta × 4.2% (Damodaran's
  // equity risk premium, July 2026), held within 7%–13%, 9% without a beta; terminal growth 2.5%.
  // The 5-year beta, as Yahoo and Damodaran use (TradingView's plain 'beta' is the 1-year one: KO
  // −0.11, MU 3.01 against 2.23 over 5 years; fixed 2026-10-21).
  const beta5 = (q) => (Number.isFinite(q?.beta_5_year) ? q.beta_5_year : Number.isFinite(q?.beta) ? q.beta : null)
  // POST-HOC (2026-11-10, audit 2.2, untested): years 2–10 fade from min(year 1, 3-year revenue growth held
  // within −5%…25%, 25%), not from one forecast year: XOM's +34.2% rebound year was carried for a decade
  // (DCF 715.84 at a 164.73 price).
  function liveDcf(q, fallback, revG3 = null) {
    const shares = allShares(q) // free cash flow is the whole company's (TKO: on Class A only, DCF 1207 vs 466)
    const fcf0 = shares && Number.isFinite(q.free_cash_flow_ttm) ? q.free_cash_flow_ttm / shares : null
    if (!(fcf0 > 0)) return null
    const a = revAhead(q)
    const g1 = a != null ? Math.min(0.6, Math.max(-0.2, a)) : null
    if (g1 == null) return fallback > 0 ? { value: fallback, g1: null, r: PARAMS.discount, beta: null } : null
    const r = beta5(q) != null ? Math.min(0.13, Math.max(0.07, 0.045 + beta5(q) * 0.042)) : PARAMS.discount
    const gT = PARAMS.termGrowth
    const G = Math.min(g1, 0.25, Number.isFinite(revG3) ? Math.max(-0.05, Math.min(0.25, revG3)) : Infinity)
    let cf = fcf0 * (1 + g1)
    let pv = cf / (1 + r)
    for (let t = 2; t <= 10; t += 1) {
      cf *= 1 + G + ((gT - G) * (t - 2)) / 8
      pv += cf / (1 + r) ** t
    }
    pv += (cf * (1 + gT)) / (r - gT) / (1 + r) ** 10
    return { value: pv, g1, G, r, beta: beta5(q) }
  }

  // POST-HOC (2026-11-10, audit 1.2): the growth still ahead of the last twelve months, a year's worth.
  // analysts(q).rev (forecast year ÷ last reported year) was applied to twelve-month figures that already
  // hold the part of it reported since that year closed: KO +4.2% with +6.3% already in, TSM 41.1% with
  // 10.3% left. Now: forecast year ÷ the twelve months, annualised over the time from the last quarter's end
  // to the forecast year's end (at least a quarter), as the plan says. Under steady growth this is the same
  // rate all year (40% a year: 40% after every quarter), where the unannualised rest fell through the year
  // and jumped at its close (AAPL after Q3 FY2026: 2.3% left of the year, DCF 146.58; annualised 9.6%).
  // Right after a fiscal year closes, before TradingView moves the forecast year on (under 1½ months
  // left), it keeps forecast year ÷ last year.
  function revAhead(q) {
    const a = analysts(q).rev
    if (a == null || !(q.total_revenue_ttm > 0) || !Number.isFinite(q.fiscal_period_end_fy) || !Number.isFinite(q.fiscal_period_end_fq)) return a
    const yr = 365.25 * 86400
    const span = (q.fiscal_period_end_fy + yr - q.fiscal_period_end_fq) / yr
    if (span < 0.125) return a
    // POST-HOC (2026-11-10, audit 2.2 follow-up of 1.2, untested): with less than a year left the annualised
    // rest is weighted by the share of the year left and the forecast year's own growth fills the rest. Over a
    // quarter the annualising multiplied a small gap between the forecast and the twelve months by 4: KO (saved
    // 2026-11-10, Q2, half a year left) −2.9% against +3.0% for the year, DCF 58.26; now 0.0%, 67.13 (after its
    // Q3, live: −7.6%). Under steady growth both rates are the same, so the step-free year stays.
    const t = Math.min(1, Math.max(0.25, span))
    const ann = (q.revenue_forecast_next_fy / q.total_revenue_ttm) ** (1 / Math.max(0.25, span)) - 1
    return t * ann + (1 - t) * a
  }

  // Monthly closes from the saved history, this month at the quote's price.
  // v30 (audit 3.1): months of saved closes, counted once per saved price history. weakFair asks for it per
  // row and per sort comparison, and closesOf built a Map of 240 months each time (sorting by upside: 3.5 s).
  const pxMonths = new WeakMap()
  function closesN(sym) {
    const px = state.cache[sym]?.px
    let ms = px ? pxMonths.get(px) : null
    if (px && !ms) { ms = new Set(); px.t.forEach((t, i) => { if (Number.isFinite(px.c[i])) ms.add(monthKey(t)) }); pxMonths.set(px, ms) }
    const now = Number.isFinite(state.quotes[sym]?.close) && !ms?.has(monthKey(Math.floor(Date.now() / 1000)))
    return (ms?.size ?? 0) + (now ? 1 : 0)
  }
  function closesOf(sym) {
    const d = state.cache[sym]
    const closes = new Map()
    ;(d?.px?.t ?? []).forEach((t, i) => { if (Number.isFinite(d.px.c[i])) closes.set(monthKey(t), d.px.c[i]) })
    if (Number.isFinite(state.quotes[sym]?.close)) closes.set(monthKey(Math.floor(Date.now() / 1000)), state.quotes[sym].close)
    return closes
  }

  function compute(sym) {
    dirty.add(sym)
    const d = state.cache[sym]
    const q = state.quotes[sym]
    if (!d || !q) return
    if (d.missing) { state.errors[sym] = NO_FIN; return }
    if (!d.fin) return // not fetched yet, or the fetch failed (its message stays)
    const funds = parseFundamentals(d.fin)
    // Net income ÷ EPS misses the share count when preferred dividends or a near-zero EPS
    // distort it (MCHP showed twice its shares); then the quote's count is used for the last year.
    const qShares = quoteShares(q)
    const last = funds[funds.length - 1]
    if (qShares && last && !(last.shares > qShares / 1.5 && last.shares < qShares * 1.5)) last.shares = qShares
    const closes = closesOf(sym)
    const month = monthKey(Math.floor(Date.now() / 1000))
    // live: every fiscal year TradingView returns is already reported (MSFT, MU, COST… end
    // theirs mid-year), not only those the backtests' "May of the next year" rule allows.
    // Today and the recent history from the last twelve months when quarterly results are saved.
    const live = liveContext(funds, ttmFromQuarters(state.quarters[sym]?.fq), month, qShares, d.fyEnd ?? q.fiscal_period_end_fy)
    const s = scoreAt(funds, closes, q.sector, month, live, { debt: q.industry === REIT })
    state.scores[sym] = { ...s, f0: live.f0 ?? last, period: live.period, known: funds }
    // rule F (2026-12-01): a financial by its SEC SIC code where its SEC record is here, else by TradingView's sector;
    // POST-HOC: a property trust, and a company of SIC 6199 (finance services: card issuers and lenders with banks, but
    // also bitcoin miners and crypto firms), keep the sector test, so they are handled exactly as before
    const sic = +shIn(sym)?.sic
    const fv = fairValuesAt(funds, closes, q.sector, month, live, sic > 0 && sic !== 6199 && q.industry !== REIT ? financialSic(sic) : q.sector === 'Finance')
    // POST-HOC (2026-10-22): a method whose multiple today is above MULT_MAX (earnings or EBITDA near
    // zero) gets no value, the engine's rule for history months (LYFT: $1.06 on EV/EBITDA 247).
    const now = multiplesAt(live.state(month), q.close)
    const capped = fv ? ['pe', 'pen', 'ev'].filter((k) => fv.values[k] > 0 && !(now[k] <= MULT_MAX)) : []
    for (const k of capped) fv.values[k] = null
    state.fair[sym] = fv ? { ...liveFairValues(fv, q, funds, s.detail?.epsG ?? s.detail?.revG, s.detail?.revG), capped } : null
    // A bank's free cash flow moves with deposits and loans, so no implied growth for financials.
    state.exp[sym] = q.sector === 'Finance' ? null : expectationsAt(funds, closes, month, live)
    state.proj[sym] = q.sector === 'Finance' ? null : projectAt(funds, closes, month, { revGrowthNext: revAhead(q), revNow: q.total_revenue_ttm, live })
    state.rdcf[sym] = (fv?.profile === 'Unprofitable growth' || preProfit(sym)) && !sym.startsWith('TADAWUL:') ? rdcfFor(sym, funds) : null
    // Snowflake and EHS (descriptive, not tested): histories from the saved fiscal years, the h/ doc when loaded.
    const b = BENCH?.[sym.startsWith('TADAWUL:') ? 'sa' : 'us']
    const nf = [...funds].reverse()
    const hist = { earnings_per_share_diluted_fy_h: nf.map((f) => f.eps), ebitda_fy_h: nf.map((f) => f.ebitda), total_debt_fy_h: nf.map((f) => f.debt), free_cash_flow_fy_h: nf.map((f) => f.fcf), net_income_fy_h: nf.map((f) => f.ni), ...(d.extra ?? {}) }
    // POST-HOC (2026-11-10, audit 1.8): the saved fiscal years (fresher) over the h/ doc's; the row's P/E (peNow) for
    // V3/V4 and the earnings grade (Aramco: 14.2 in the row, 11.6 from TradingView's pre-bonus EPS); no fair value
    // for a pre-revenue stock, whose number is a cash floor.
    const qS = { ...q, price_earnings_ttm: peNow(sym) }
    state.snow[sym] = b ? snowflake({ ...qS, ...(state.hist[sym]?.h ?? {}), ...hist }, b, state.fair[sym]?.profile === 'Pre-revenue' ? null : state.fair[sym]?.fair ?? null) : null
    const e = b ? ehsScore(qS, b.ehs) : null
    // (no grade when none of its five measures arrived: a stock TradingView did not answer for showed "D 0/15"; 2026-11-23)
    state.ehs[sym] = ehsHasData(e) ? { ...e, letter: ehsLetter(e.total, b.ehs) } : null
  }
  const ehsHasData = (e) => !!e && EHS_METRICS.some((m) => e.parts[m.key].value != null)

  // Each quarter's estimates and actuals, kept from the first time a stock is opened after its report:
  // TradingView has no history of them, so "beat N of M quarters" grows from here (e/<sym>).
  async function loadElog(sym) {
    if (!db || state.elog[sym]) return
    const snap = await db.doc(`e/${sym}`).get().catch(() => null)
    state.elog[sym] = snap?.exists ? snap.data() : { sym, q: {} }
    const qt = state.quotes[sym]
    const k = qt?.fiscal_period_end_fq
    if (Number.isFinite(k) && Number.isFinite(qt.earnings_per_share_fq) && !state.elog[sym].q?.[k]) {
      const row = { epsAct: qt.earnings_per_share_fq, epsEst: qt.earnings_per_share_forecast_fq ?? null, revAct: qt.total_revenue_fq ?? null,
        revEst: qt.revenue_forecast_fq ?? null, epsSurp: qt.eps_surprise_percent_fq ?? null, revSurp: qt.revenue_surprise_percent_fq ?? null, at: qt.earnings_release_date ?? null }
      state.elog[sym] = { ...state.elog[sym], q: { ...(state.elog[sym].q ?? {}), [k]: row } }
      await save(`e/${sym}`, { sym, q: { [k]: row } })
    }
    if (state.open === sym) redraw(sym)
  }

  let busy = false
  let again = false
  // list → time of its last background update; kept in this browser (audit 1.9: a reload spent the background calls again)
  const bgAt = (() => { try { return JSON.parse(localStorage.getItem('stocks.bgAt') ?? '{}') } catch { return {} } })()
  const keepBg = () => { try { localStorage.setItem('stocks.bgAt', JSON.stringify(bgAt)) } catch {} }
  const PX_FAV = 25 // favourites' monthly prices per visit (audit 1.9: the first visit of a month asked all 75)
  // POST-HOC (2026-11-10, audit 1.9): a page left open refreshes when it is shown again after BG_MS, and the
  // status says the day when the last update was not today.
  let lastRefresh = 0
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !lastRefresh) return
    if (Date.now() - lastRefresh > BG_MS) refresh()
    else if (new Date(lastRefresh).toDateString() !== new Date().toDateString()) $('status').textContent = `آخر تحديث للأسعار: ${new Date(lastRefresh).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`
  })
  async function refresh(opts = {}) {
    if (!mcp || !cacheRead || state.market === 'sectors' || state.market === 'about' || state.market === 'funds') return
    if (busy) { again = true; return }
    busy = true
    try { await doRefresh(opts) } finally { busy = false }
    if (again) { again = false; refresh() }
  }

  async function doRefresh({ fresh: freshQuotes = false } = {}) {
    const syms = state.lists[state.market]
    if (!syms.length) { render(); return }
    $('refresh').disabled = true
    $('status').textContent = `جاري تحميل الأسعار (${syms.length} سهم)…`
    const m = state.market
    if (freshQuotes) for (const k in failedAt) delete failedAt[k] // the button retries failures now
    // POST-HOC (2026-11-10, audit 1.9): no background fetches when the saved histories could not be read: every
    // stock would look unsaved and be asked again (100 calls on every load).
    const bg = cacheOk && (freshQuotes || !recent(bgAt[m], BG_MS))
    if (bg && !$('notice').querySelector('[data-undo]')) notice('') // a warning stays until a run retries; an undo offer until used
    let lost = []
    try {
      lost = await loadQuotes(syms, freshQuotes)
    } catch (e) {
      const at = fromSnap(syms)
      notice(`${explainError(e)}${at ? ` الأسعار المعروضة محفوظة من ${new Date(at).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : ''}`, true)
      $('status').textContent = ''
      $('refresh').disabled = false
      render()
      return
    }
    const snapAt = lost.length ? fromSnap(lost) : null
    // Background updates for this list, favourites first: fundamentals of stocks with a newer
    // fiscal period (50 per call), then monthly prices (favourites, plus at most PX_OTHERS others,
    // oldest first). At most every BG_MS per list unless the refresh button was pressed.
    const fav = new Set(state.lists.fav)
    const order = [...syms].sort((a, b) => fav.has(b) - fav.has(a))
    // the refresh button also asks again for stocks with no saved fundamentals (audit 1.5)
    const funds = bg ? order.filter((s) => fundsDue(s) || (freshQuotes && state.quotes[s] && !state.cache[s]?.fin && !recent(failedAt[s], FAIL_MS))) : []
    const lastBar = (s) => state.cache[s]?.px?.t?.at(-1) ?? 0
    const others = bg ? order.filter((s) => !fav.has(s) && pxDue(s)).sort((a, b) => lastBar(a) - lastBar(b)) : []
    const px = [...(bg ? order.filter((s) => fav.has(s) && pxDue(s)).slice(0, PX_FAV) : []), ...others.slice(0, PX_OTHERS)]
    if (bg) { bgAt[m] = Date.now(); keepBg() }
    const jobs = []
    for (let i = 0; i < funds.length; i += 50) jobs.push(() => loadFunds(funds.slice(i, i + 50)))
    for (const s of px) jobs.push(() => loadPx(s))
    let done = 0
    let authError = null
    let quota = false
    const failed = new Set(lost) // a failed quote batch too: reported below, asked again by the next refresh
    await pool(jobs, async (job) => {
      if (authError || quota) return
      try { await job() } catch (e) {
        if (['server_not_connected', 'needs_reauth', 'not_in_manifest', 'not_granted'].includes(e?.code)) authError = e
        else if (/quota/i.test(`${e?.code} ${e?.message}`)) quota = true
        else (e?.syms ?? []).forEach((s) => failed.add(s))
      }
      done += 1
      $('status').textContent = `جاري تحديث البيانات: ${done} من ${jobs.length}`
      scheduleRender()
    }, 3)
    for (const s of failed) if (!state.cache[s]?.fin || !state.quotes[s]) { state.errors[s] = 'TradingView ما رد على طلب بياناتها. بنحاول مرة ثانية في التحديث الجاي بعد 10 دقايق، أو اضغط تحديث الأسعار.'; dirty.add(s) }
    if (authError) notice(explainError(authError), true)
    else if (quota) notice('وصلنا حد TradingView اليومي لعدد الطلبات. الأسعار والبيانات المحفوظة تبقى ظاهرة، والتحديث يرجع بعد منتصف الليل بتوقيت غرينتش (3 الفجر بتوقيت السعودية).', true)
    else if (failed.size) {
      bgAt[m] = Date.now() - BG_MS + FAIL_MS; keepBg() // the next refresh after 10 minutes retries them
      notice(`ما قدرت أحدّث بيانات ${failed.size} سهم الحين (TradingView ما رد)${snapAt ? `، وأسعارها المعروضة محفوظة من ${new Date(snapAt).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}. بنحاول مرة ثانية في التحديث الجاي بعد 10 دقايق، أو اضغط تحديث الأسعار.`, true)
    }
    $('refresh').disabled = false
    const later = others.length - Math.min(PX_OTHERS, others.length)
    lastRefresh = Date.now()
    $('status').textContent = `آخر تحديث للأسعار: ${new Date().toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}${later ? ` · أسعار ${later} سهم ثاني الشهرية تتحدث في الزيارات الجاية (${PX_OTHERS} كل مرة)` : ''}`
    scheduleRender() // every stock was computed when its data came in
  }

  // ---------------------------------------------------------------- lists

  // Saved lists change only through editSaved: it reads the saved copy, changes that one symbol and
  // writes it back, one edit at a time, so a page that has not loaded the list yet (or holds an old
  // copy from another tab) can never save a shorter list over it. That is how lists/us went from
  // 703 stocks to 2 (TEM, LLY): stocks added while the saved lists were still loading. Edits also
  // wait for the list's first server-definitive snapshot (saved).
  // saved: each list as its last server-definitive snapshot had it (null until one arrives).
  const saved = { us: null, sa: null, fav: null }
  let edits = Promise.resolve()
  function editSaved(m, sym, add) {
    const run = async () => {
      if (!db) return
      const path = m === 'fav' ? 'meta/favorites' : `lists/${m}`
      const snap = await db.doc(path).get()
      const cur = snap.exists ? snap.data().symbols ?? [] : []
      // Never build on a read that is not the server's or is shorter than the last snapshot: an
      // empty read, then + TEM, + LLY, is exactly the 703 → 2 wipe. So a save drops at most one.
      if (snap.metadata?.fromCache || cur.length < saved[m].length) throw { code: 'short_read' }
      const next = add ? (cur.includes(sym) ? cur : [...cur, sym]) : cur.filter((s) => s !== sym)
      if (next.length !== cur.length) await db.doc(path).set({ symbols: next })
      state.lists[m] = next
      saved[m] = next
    }
    edits = edits.then(run, run)
    return edits.catch((e) => {
      state.lists[m] = [...saved[m]]
      render()
      notice(e?.code === 'short_read' ? 'ما وصلتني قائمتك المحفوظة كاملة، فما غيّرت فيها شي. جرّب بعد ثواني.'
        : m === 'fav' ? 'ما قدرت أحفظ المفضلة.' : 'ما قدرت أحفظ القائمة. الحفظ متاح لصاحب الصفحة بس.', true)
    })
  }
  const notLoaded = (m) => {
    if (!db || saved[m]) return false
    notice('لحظة، قاعد أقرأ قائمتك المحفوظة. جرّب بعد ثواني.')
    return true
  }
  // After a delete or an un-star: one tap brings it back.
  // v30 (audit 3.5): undo and "added" messages sit at the bottom of the screen, where the tap was, not at the
  // top of a page scrolled 20 screens down; they go after 6 seconds unless they hold an undo.
  let toastT = null
  function toastNotice(html, keep = false) {
    const n = $('notice')
    n.hidden = false
    n.className = 'notice float'
    n.innerHTML = html
    clearTimeout(toastT)
    if (!keep) toastT = setTimeout(() => { if (n.classList.contains('float') && !n.querySelector('[data-undo]')) n.hidden = true }, 6000)
  }
  function undoNotice(kind, sym) {
    toastNotice(`${kind === 'fav' ? 'شلت' : 'حذفت'} <b class="n">${esc(sym.split(':')[1])}</b> ${kind === 'fav' ? 'من المفضلة' : 'من القائمة'}. <button class="btn" type="button" data-undo="${kind}|${esc(sym)}">تراجع</button> <button class="x" type="button" data-hide aria-label="سكّر">×</button>`, true)
  }

  async function addSymbol(sym) {
    const m = marketOf(sym)
    if (notLoaded(m)) return
    $('results').hidden = true
    $('q').value = ''
    if (state.lists[m].includes(sym)) {
      notice(`${sym} موجود في القائمة.`)
      if (m !== state.market) setMarket(m)
      state.filter = sym.split(':')[1]
      $('filter').value = state.filter
      render()
      return
    }
    state.lists[m] = [...state.lists[m], sym]
    if (m !== state.market) setMarket(m)
    state.focusSym = sym // drawn and scrolled to (audit 3.5)
    render()
    toastNotice(`أضفت <b class="n">${esc(sym.split(':')[1])}</b>.`)
    await editSaved(m, sym, true)
    try {
      await loadQuotes([sym])
      if (fundsDue(sym)) await loadFunds([sym])
      if (pxDue(sym, true)) await loadPx(sym)
      compute(sym)
    } catch (e) { state.errors[sym] = explainError(e) }
    render()
  }

  async function removeSymbol(sym) {
    const m = marketOf(sym)
    if (notLoaded(m)) return
    state.lists[m] = state.lists[m].filter((s) => s !== sym)
    if (state.open === sym) state.open = null
    render()
    undoNotice('list', sym)
    $('notice').querySelector('[data-undo]')?.focus({ preventScroll: true }) // a keyboard user lands on the undo
    await editSaved(m, sym, false)
  }

  let searchN = 0
  async function search(q) {
    const n = ++searchN // a reply to an older search is dropped (AAPL's late answer showed under MSFT)
    if (!mcp || !q.trim()) return
    const ul = $('results')
    ul.hidden = false
    ul.innerHTML = '<li class="dim" style="padding:8px 10px">جاري البحث…</li>'
    try {
      const p = await call(T.search, { query: q.trim(), type_filter: 'stock' }, { staleTime: 300000 })
      if (n !== searchN) return
      const list = (p?.data?.symbols ?? []).filter((s) => /^(NASDAQ|NYSE|AMEX|TADAWUL|CBOE):/.test(s.symbol) && (s.type === 'stock' || s.type === 'dr'))
      ul.innerHTML = list.length
        ? list.slice(0, 12).map((s) => `<li><button type="button" data-add="${esc(s.symbol)}"><span dir="auto">${esc(s.description)}</span><span class="sym">${esc(s.symbol)}</span></button></li>`).join('')
        : '<li class="dim" style="padding:8px 10px">ما لقيت أسهم أمريكية أو سعودية بهذا الاسم.</li>'
    } catch (e) {
      if (n === searchN) ul.innerHTML = `<li class="dim" style="padding:8px 10px">${esc(explainError(e))}</li>`
    }
  }

  // ---------------------------------------------------------------- render

  // The score's five parts: key, name, colour, what it measures (one line each).
  const PARTS = [
    ['A', 'السعر', '--seg-a', 'هل السهم أرخص من عادته في آخر 5 سنوات، وهل النمو اللي يفترضه سعره معقول مقارنة بنموه الفعلي.'],
    ['B', 'الجودة', '--seg-b', 'هامش الربح، وكم من الأرباح يتحول لكاش فعلي.'],
    ['C', 'النمو', '--seg-c', 'نمو الإيرادات وربح السهم سنوياً في آخر 3 سنوات.'],
    ['D', 'الأمان', '--seg-d', 'الدين مقارنة بالأرباح، وكم سنة خسارة في آخر 5 سنوات.'],
    ['E', 'الاتجاه', '--seg-e', 'هل أرقام الشركة (ربح، كاش، إيراد، هوامش، دين) تحسنت عن السنة اللي قبلها.'],
  ]
  const tone = (x) => (x >= 7 ? 'hi' : x >= 4 ? 'md' : 'lo')
  // No upside for a pre-revenue company: its "fair value" is the net cash per share, a floor.
  const upside = (sym) => {
    const f = state.fair[sym]
    const q = state.quotes[sym]
    return f?.fair && q?.close && f.profile !== 'Pre-revenue' ? f.fair / q.close - 1 : null
  }
  // cagr() (engine/fairvalue.js) spans min(3, years with revenue − 1): a young listing's is 1 or 2 years.
  const gYears = (sym) => { const n = Math.min(3, (state.scores[sym]?.known ?? []).filter((f) => f.rev != null).length - 1); return n === 1 ? 'آخر سنة' : n === 2 ? 'آخر سنتين' : 'آخر 3 سنوات' }
  // A weak estimate: more than ±60% from the price, methods more than 3× apart, or a P/E above 100
  // (earnings near zero): shown dim, with the reason.
  function weakFair(sym) {
    const f = state.fair[sym]
    const up = upside(sym)
    if (!f?.fair) return null
    if (peNow(sym) > 100 && f.values.pe > 0) return 'مكرر الربح فوق 100 (ربح شبه صفر)، فالطرق على الربح ما لها معنى'
    if (up != null && Math.abs(up) > 0.6) return 'بعيدة أكثر من 60% عن السعر'
    if (f.low > 0 && f.high / f.low > 3) return f.dropped?.length ? 'الطرق مختلفة كثير (أعلاها أكثر من 3 أضعاف أقلها)، وانشالت البعيدة منها' : 'الطرق مختلفة كثير (أعلاها أكثر من 3 أضعاف أقلها)'
    // POST-HOC (2026-11-10, audit 1.6): built from a fraction of its methods (a stock without saved monthly
    // prices showed $81.38 on 35% of its weights against $94.00 with them, not dimmed).
    if (closesN(sym) < 12) return 'أسعار السهم الشهرية المحفوظة أقل من سنة، فالطرق اللي تقارن بتاريخه ناقصة'
    if (f.coverage < 0.6) return `مبنية على ${Math.round(100 * f.coverage)}% بس من أوزان طرقها`
    return null
  }

  function sortValue(sym, key) {
    const q = state.quotes[sym] || {}
    const s = state.scores[sym] || {}
    switch (key) {
      case 'sym': return sym.split(':')[1]
      case 'price': return q.close
      case 'mcap': return q.market_cap_basic
      case 'fair': return state.fair[sym]?.fair
      case 'upside': return weakFair(sym) ? null : upside(sym) // weak estimates last (audit 1.6: +11,656% sat on top)
      case 'score': return s.total
      case 'gstar': return s.detail?.gStar
      case 'greal': return s.detail?.revG
      case 'pe': return peNow(sym)
      case 'fpe': return q.non_gaap_price_to_earnings_per_share_forecast_next_fy
      case 'peg': return peg(sym)?.v
      case 'svr': return svrShown(sym)
      case 'z': return q.altman_z_score_ttm
      case 'gap': return state.exp[sym]?.gap
      case 'yield': return q.dividends_yield > 0 ? q.dividends_yield : null
      case 'off52': return q.close > 0 && q.price_52_week_high > 0 ? q.close / q.price_52_week_high - 1 : null // v31: furthest from its 52-week high first
    }
  }

  // Biggest first; null market values (quotes not loaded yet) last.
  const byCap = (a, b) => (state.quotes[b]?.market_cap_basic ?? -1) - (state.quotes[a]?.market_cap_basic ?? -1)

  function visible() {
    let syms = [...state.lists[state.market]]
    if (state.market === 'big') syms = syms.sort(byCap).slice(0, 25)
    const [gKind, gKey] = state.group.split(/:(.*)/)
    if (gKind === 'sector' || gKind === 'industry') {
      syms = syms.filter((s) => state.quotes[s]?.[gKind] === gKey)
    } else if (state.group) {
      const g = (state.groups[state.market] ?? []).find((x) => x.name === state.group)
      const set = new Set(g?.symbols ?? [])
      syms = syms.filter((s) => set.has(s))
    }
    if (state.underCap) {
      const cap = { us: listSvr('us'), sa: listSvr('sa') }
      syms = syms.filter((s) => {
        const v = svrShown(s)
        return v != null && v < 3 * cap[marketOf(s)]?.mean
      })
    }
    // v34 (addition 6): one-tap shortlists
    if (state.preset === 'value') syms = syms.filter((s) => state.scores[s]?.total >= 7 && !weakFair(s) && upside(s) >= 0.1 && upside(s) <= 0.6)
    else if (state.preset === 'soon') { const t = dayNo(Date.now()); syms = syms.filter((s) => { const d = Math.floor((state.quotes[s]?.earnings_release_next_date ?? NaN) / 86400) - t; return d >= 0 && d <= 14 }) }
    else if (state.preset === 'notes') syms = syms.filter((s) => state.notes[s]?.status)
    else if (state.preset === 'divs') { const t = Date.now() / 1000; syms = syms.filter((s) => { const x = state.quotes[s]?.dividend_ex_date_upcoming; return x > t && x - t <= 30 * 86400 }) }
    const f = state.filter.trim().toLowerCase()
    if (f) syms = syms.filter((s) => (f.includes(':') ? s : s.split(':')[1]).toLowerCase().includes(f) || String(state.quotes[s]?.description ?? '').toLowerCase().includes(f))
    const { key, dir } = state.sort
    // The big-companies tab is grouped by sector (largest sector first); the sort applies inside.
    const sectorCap = {}
    if (state.market === 'big') for (const s of syms) { const q = state.quotes[s]; if (q?.sector) sectorCap[q.sector] = (sectorCap[q.sector] ?? 0) + (q.market_cap_basic ?? 0) }
    const val = new Map(syms.map((s) => [s, sortValue(s, key)])) // once per stock, not per comparison (audit 3.1)
    return syms.sort((a, b) => {
      if (state.market === 'big') {
        const sa = state.quotes[a]?.sector ?? ''
        const sb = state.quotes[b]?.sector ?? ''
        if (sa !== sb) return (sectorCap[sb] ?? 0) - (sectorCap[sa] ?? 0) || (sa < sb ? -1 : 1)
      }
      const x = val.get(a)
      const y = val.get(b)
      if (x == null && y == null) return 0
      if (x == null) return 1
      if (y == null) return -1
      return (x < y ? -1 : x > y ? 1 : 0) * dir
    })
  }

  function scoreCell(sym) {
    const s = state.scores[sym]
    if (!s) return state.errors[sym] ? `<span class="dim">${esc(state.errors[sym])}</span>` : '<span class="skel"></span>'
    if (s.total == null) {
      const why = { 'pre-revenue': 'إيراداته أقل من 1% من قيمته السوقية', 'stale fundamentals': 'بيانات مالية قديمة' }[s.reason] || 'بيانات ناقصة'
      return `<span class="dim">${why}</span>`
    }
    const segs = PARTS.map(([k, , c]) => `<i><b style="height:${(s.parts[k] / 2) * 100}%;background:var(${c})"></b></i>`).join('')
    return `<div class="score"><span class="big n ${tone(s.total)}">${fmt(s.total, 1)}</span><span class="segs">${segs}</span></div>`
  }

  // Hover box over a score: every part with its colour, value and what it measures.
  function scoreTip(sym) {
    const s = state.scores[sym]
    if (!s?.parts) return ''
    return `<b>الدرجة <span class="n ${tone(s.total)}">${fmt(s.total, 1)}</span> من 10 = مجموع 5 أجزاء، كل جزء من 0 إلى 2</b>
      ${PARTS.map(([k, name, c, what]) => `<div class="tip-row"><i style="background:var(${c})"></i><span><b>${name}</b> ${what}</span><b class="n">${fmt(s.parts[k], 2)} / 2</b></div>`).join('')}
      <span class="dim">اضغط على السهم تشوف أرقام كل جزء.</span>`
  }

  // Renders asked for within one frame are drawn once; all = the whole table (the saved lists,
  // favourites, ideas and watchlists arriving at boot drew it 5 times).
  let pending = false
  let whole = false
  const dirty = new Set() // stocks computed since the last render (compute adds them)
  function scheduleRender(all = false) {
    whole ||= all
    if (pending) return
    pending = true
    requestAnimationFrame(() => { pending = false; const w = whole; whole = false; render(w ? undefined : dirty) })
  }

  function renderGroups() {
    const sel = $('group')
    const groups = state.groups[state.market] ?? []
    const secs = state.market === 'us' && SECTOR_PE ? SECTOR_PE.groups : []
    const opts = ['<option value="">كل الأسهم</option>', ...groups.map((g) => `<option value="${esc(g.name)}">${esc(g.name)} (${g.symbols.length})</option>`),
      ...['sector', 'industry'].map((k) => secs.some((g) => g.kind === k) ? `<optgroup label="${k === 'sector' ? 'القطاعات' : 'الصناعات'}">${secs.filter((g) => g.kind === k).map((g) => `<option value="${k}:${esc(g.key)}">${esc(nameAr(g.key))}</option>`).join('')}</optgroup>` : '')]
    sel.innerHTML = opts.join('')
    sel.value = groups.some((g) => g.name === state.group) || secs.some((g) => `${g.kind}:${g.key}` === state.group) ? state.group : ''
    sel.hidden = !groups.length && !secs.length
  }

  // render(dirty) redraws only those stocks' rows (and the open panel) while the drawn order still
  // holds: a whole table of 703 rows costs ~300 ms (2 s on a phone), and a refresh drew it once per
  // quote batch. Anything else draws the whole table.
  // v30 (audit 3.1): the list draws 60 stocks and 60 more as the end comes into view (or all on request): 703
  // rows were 38,000 elements, and sorting or starring rebuilt all of them (3.7 s and 7.4 s on a slow phone).
  // localStorage stocks.rows = "all" draws every row (the measuring harness uses it).
  const PAGE = 60
  const ALL_ROWS = (() => { try { return localStorage.getItem('stocks.rows') === 'all' } catch { return false } })()
  let viewKey = ''
  let moreIO = null
  const moreRow = (n, total) => (n < total ? `<tr class="more"><td colspan="14"><button class="btn" type="button" data-more>اعرض ${Math.min(PAGE, total - n)} كمان</button> <button class="btn" type="button" data-all>اعرض الكل (${total})</button></td></tr>` : '')
  function watchMore() {
    moreIO?.disconnect()
    const m = $('rows').querySelector('tr.more')
    if (!m || typeof IntersectionObserver !== 'function') return
    // scrolling adds 10 at a time, well before the end shows, again each frame while the end is near: 60 at once
    // was a 200 ms frame on a slow phone. (content-visibility on the cards was tried: sorting faster, scrolling slower.)
    moreIO = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { moreIO.disconnect(); state.limit += 10; render() } }, { rootMargin: '1500px 0px' })
    moreIO.observe(m)
  }
  function render(only) {
    for (const m of ['us', 'sa', 'fav']) $(`cnt-${m}`).textContent = state.lists[m].length ? ` ${state.lists[m].length}` : ''
    for (const m of ['us', 'sa', 'big', 'sectors', 'funds', 'fav', 'about']) $(`tab-${m}`).setAttribute('aria-selected', String(m === state.market))
    document.querySelector('.wrap').dataset.view = state.market
    const caps = state.market === 'sa' ? [listSvr('sa')] : state.market === 'fav' ? [listSvr('us'), listSvr('sa')] : [listSvr('us')]
    $('underCap').disabled = !caps.some(Boolean)
    if ($('underCap').disabled) { $('underCap').checked = false; state.underCap = false }
    $('underCap').parentElement.title = $('underCap').disabled ? 'يحتاج متوسط SVR لقائمتك (20 سهم أو أكثر بإيرادات فوق 10 مليون)، ويتحسب بعد ما تتحمل أسعار القائمة' : 'يخلي بس الأسهم الخسرانة اللي الـ SVR حقها تحت سقف Nanalyze (3 أضعاف متوسط قائمتك)'
    $('sectorsView').hidden = state.market !== 'sectors'
    $('fundsView').hidden = state.market !== 'funds'
    if (state.market === 'sectors') { renderSectors(); return }
    if (state.market === 'funds') { renderFunds(); return }
    if (state.market === 'about') return
    const sortVal = `${state.sort.key}:${state.sort.dir}`
    for (const b of document.querySelectorAll('thead button[data-sort]')) b.closest('th')?.setAttribute('aria-sort', b.dataset.sort === state.sort.key ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none')
    if ([...$('sortSel').options].some((o) => o.value === sortVal)) $('sortSel').value = sortVal
    const body = $('rows')
    const syms = visible()
    renderSoon(syms)
    renderTrackLine()
    renderCompare()
    $('shown').textContent = state.lists[state.market].length ? `يظهر ${syms.length} من ${state.market === 'big' ? Math.min(25, BIG.length) : state.lists[state.market].length}` : ''
    if (!state.lists[state.market].length && saved[state.market] === null) {
      body.innerHTML = '<tr><td colspan="14" class="dim">جاري قراءة قائمتك المحفوظة…</td></tr>'
      return
    }
    if (!state.lists[state.market].length && state.market === 'fav') {
      body.innerHTML = '<tr><td colspan="14" class="dim">ما عندك أسهم في المفضلة. اضغط ☆ جنب أي سهم في باقي التبويبات يجي هنا.</td></tr>'
      return
    }
    if (!state.lists[state.market].length) {
      body.innerHTML = '<tr><td colspan="14" class="dim">القائمة فاضية. اكتب رمز سهم أو اسمه فوق واضغط بحث.</td></tr>'
      return
    }
    if (!syms.length) {
      body.innerHTML = '<tr><td colspan="14" class="dim">ما فيه أسهم تطابق الفلترة.</td></tr>'
      return
    }
    const vk = `${state.market}|${state.filter}|${state.sort.key}${state.sort.dir}|${state.group}|${state.underCap}|${state.preset}`
    for (const b of document.querySelectorAll('#presets button[data-preset]')) b.setAttribute('aria-pressed', String(b.dataset.preset === state.preset))
    if (vk !== viewKey) { viewKey = vk; state.limit = PAGE }
    for (const x of [state.open, state.focusSym]) { const i = x ? syms.indexOf(x) : -1; if (i >= state.limit) state.limit = i + 1 } // the open or just-added stock is always drawn
    const drawn = ALL_ROWS || state.market === 'big' ? syms : syms.slice(0, state.limit)
    // Keyboard focus stays on the row or button it was on (the star's render rebuilt it, and focus fell to the page).
    const a = document.activeElement
    const fk = body.contains(a) && ['sym', 'star', 'del'].find((k) => a.dataset[k])
    const backP = panelFocus()
    const refocus = () => { if (fk) body.querySelector(`[data-${fk}="${CSS.escape(a.dataset[fk])}"]`)?.focus({ preventScroll: true }); else backP() }
    const rows = body.querySelectorAll('tr.row')
    const same = (n) => [...rows].slice(0, n).every((r, i) => r.dataset.sym === drawn[i])
    if (only && only.size > 40) only = undefined // one full draw beats 40+ row patches
    if (only && state.market !== 'big' && rows.length === drawn.length && same(drawn.length)) {
      if (state.open) only.add(state.open)
      for (const sym of only) { const i = drawn.indexOf(sym); if (i >= 0) { rows[i].outerHTML = rowHtml(sym); if (sym === state.open) redraw(sym) } }
      only.clear()
      refocus()
      return
    }
    // more rows of the same order: add them, keep the ones drawn
    if (state.market !== 'big' && rows.length && rows.length < drawn.length && same(rows.length) && !only?.size) {
      body.querySelector('tr.more')?.remove()
      body.insertAdjacentHTML('beforeend', drawn.slice(rows.length).map((sym) => rowHtml(sym) + (state.open === sym ? `<tr class="detail"><td colspan="14">${detail(sym)}</td></tr>` : '')).join('') + moreRow(drawn.length, syms.length))
      watchMore()
      refocus()
      return
    }
    dirty.clear()
    let lastSector = null
    body.innerHTML = drawn.map((sym) => {
      const q = state.quotes[sym]
      let head = ''
      if (state.market === 'big' && (q?.sector ?? '') !== lastSector) {
        lastSector = q?.sector ?? ''
        const n = syms.filter((x) => (state.quotes[x]?.sector ?? '') === lastSector).length
        head = `<tr class="grp"><td colspan="14">${esc(lastSector ? nameAr(lastSector) : 'جاري التحميل…')} <span class="dim n">${n}</span></td></tr>`
      }
      return head + rowHtml(sym) + (state.open === sym ? `<tr class="detail"><td colspan="14">${detail(sym)}</td></tr>` : '')
    }).join('') + moreRow(drawn.length, syms.length)
    watchMore()
    refocus()
    if (state.focusSym) { const r = body.querySelector(`tr.row[data-sym="${CSS.escape(state.focusSym)}"]`); state.focusSym = null; r?.scrollIntoView({ block: 'center' }); r?.classList.add('flash') }

    // Once a stock has an error (TradingView does not know it, or its fetch failed), the cells it
    // can never fill show '—', not a loading skeleton. Ratio cells: hidden on phone cards (they are in the
    // panel), and on tablet cards when empty (audit 3.1: "SVR —" on every profitable stock).
    function rc(label, html, attrs = '') { return `<td class="n c-ratio${html === '—' ? ' nil' : ''}" data-label="${label}"${attrs}>${html}</td>` }
    function rowHtml(sym) {
      const q = state.quotes[sym]
      const s = state.scores[sym]
      const f = state.fair[sym]
      const up = upside(sym)
      const ch = sinceLast(sym)
      return `<tr class="row" data-sym="${esc(sym)}" tabindex="0" aria-expanded="${state.open === sym}">
        <td class="stock c-stock"><b>${starBtn(sym)}${state.snow[sym] ? `<span class="mini">${snowSvg(state.snow[sym], 26, false)}</span>` : ''}${esc(sym.split(':')[1])}${shChip(sym)}${state.ehs[sym]?.letter ? ` <span class="grade sm g-${state.ehs[sym].letter}" title="تصنيف الأرباح" data-tip="تصنيف الأرباح ${state.ehs[sym].letter} (طريقة Earnings Hub): A الأفضل و D الأضعف، مقارنة بـ ${sym.startsWith('TADAWUL:') ? 'أسهم تاسي' : 'S&P 500'}. التفاصيل داخل السهم.">${state.ehs[sym].letter}</span>` : ''}${MAG7.has(sym) ? ' <em class="mag">من السبعة الكبار</em>' : ''}${state.notes[sym]?.status ? ` <em class="nst s-${esc(state.notes[sym].status)}">${esc(NOTE_ST[state.notes[sym].status] ?? '')}</em>` : ''}</b><span dir="auto" title="${esc(q?.description ?? '')}">${esc(q?.description ?? '')}</span></td>
        <td class="n" data-label="السعر">${q ? `${money(q, q.close)}${q.__at ? ` <small class="dim" title="سعر محفوظ: TradingView ما رد الحين">محفوظ ${new Date(q.__at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' })}</small>` : ''}${Number.isFinite(q.change) ? ` <small class="${q.change >= 0 ? 'hi' : 'lo'}" title="تغير اليوم">${pct(q.change / 100, 1)}</small>` : ''}` : state.errors[sym] ? '—' : '<span class="skel"></span>'}</td>
        <td class="n ${weakFair(sym) ? 'dim' : ''}" data-label="${f?.profile === 'Pre-revenue' ? 'أرضية الكاش' : 'القيمة العادلة'}" title="${esc(weakFair(sym) ? `تقدير ضعيف: ${weakFair(sym)}` : f?.profile === 'Pre-revenue' ? 'بدون إيرادات: الكاش الصافي للسهم، أرضية مو قيمة عادلة' : '')}">${f?.fair ? money(q, f.fair) : (q && state.cache[sym]) || state.errors[sym] ? '—' : '<span class="skel"></span>'}${f?.fair && weakFair(sym) ? ` <button class="ib" type="button" data-tip="${esc(`تقدير ضعيف: ${weakFair(sym)}.`)}" aria-label="ليش ضعيف؟">ⓘ</button>` : ''}${ch.fair}</td>
        <td class="n ${up == null || weakFair(sym) ? 'dim' : up >= 0 ? 'hi' : 'lo'}" data-label="الفرق عن القيمة العادلة">${f?.profile === 'Pre-revenue' && f.fair ? '<span style="font-family:var(--body)">أرضية كاش</span>' : pct(up)}</td>
        <td class="c-wide" data-label="الدرجة من 10">${scoreCell(sym)}${ch.score}</td>
        <td class="c-wide c-exp">${expCell(sym)}</td>
        <td class="n c-more">${s?.detail ? pct(s.detail.gStar) : '—'}</td>
        <td class="n c-more" title="نمو الإيراد السنوي، ${gYears(sym)}">${s?.detail ? pct(s.detail.revG) : '—'}${s?.detail?.revG != null && gYears(sym) !== 'آخر 3 سنوات' ? ` <small class="dim">(${gYears(sym)})</small>` : ''}</td>
        ${rc('مكرر الربح P/E', fmt(peNow(sym)))}
        ${rc('المكرر المتوقع Fwd P/E', fmt(q?.non_gaap_price_to_earnings_per_share_forecast_next_fy), fyNext(q) ? ` title="على توقع ربح سنة ${fyNext(q)} المالية"` : '')}
        ${rc('PEG', pegCell(sym))}
        ${rc('SVR', svrShown(sym) == null ? '—' : `${fmtSvr(svrShown(sym))}×`)}
        <td class="n c-more">${fmt(q?.altman_z_score_ttm)}</td>
        <td class="c-del"><button class="x" type="button" data-del="${esc(sym)}" aria-label="احذف ${esc(sym)}">×</button></td>
      </tr>`
    }
  }

  // Keyboard focus inside the open panel survives its rebuild: the same tile, link or button by position.
  const PF = 'summary, a, button'
  function panelFocus() {
    const k = [...($('rows').querySelector('tr.detail')?.querySelectorAll(PF) ?? [])].indexOf(document.activeElement)
    return () => k >= 0 && $('rows').querySelector('tr.detail')?.querySelectorAll(PF)[k]?.focus({ preventScroll: true })
  }

  // v30 (audit 3.2): a panel refreshed by its loaders (news, history, earnings log, guidance: 4 rebuilds in the
  // 2.5 s after opening) replaces only the blocks whose markup changed, so scroll, open sections and focus stay.
  function patch(tr, html) {
    const t = document.createElement('template')
    t.innerHTML = `<table><tbody><tr class="detail">${html}</tr></tbody></table>`
    const fresh = t.content.querySelector('tr.detail')
    const same = (a, b) => a.cloneNode(false).outerHTML === b.cloneNode(false).outerHTML
    const walk = (o, n, depth) => {
      if (o.outerHTML === n.outerHTML) return
      if (depth > 0 && same(o, n) && o.children.length === n.children.length && o.children.length && o.childNodes.length === o.children.length && n.childNodes.length === n.children.length) {
        const oc = [...o.children]; const nc = [...n.children]
        oc.forEach((c, i) => walk(c, nc[i], depth - 1))
      } else o.replaceWith(n.cloneNode(true))
    }
    walk(tr.firstElementChild, fresh.firstElementChild, 3)
  }

  // One stock's panel opened, closed or refreshed in place.
  function redraw(sym) {
    const tr = $('rows').querySelector(`tr.row[data-sym="${CSS.escape(sym)}"]`)
    if (!tr) return // not drawn (filtered out)
    const d = tr.nextElementSibling?.matches('tr.detail') ? tr.nextElementSibling : null
    tr.setAttribute('aria-expanded', String(state.open === sym))
    if (state.open !== sym) return d?.remove()
    const html = `<td colspan="14">${detail(sym)}</td>`
    const back = panelFocus()
    if (d) patch(d, html)
    else tr.insertAdjacentHTML('afterend', `<tr class="detail">${html}</tr>`)
    back()
  }

  // Analysts' forecast for the first fiscal year not reported yet, against the last reported fiscal
  // year on the same basis (information only: no history to test). TradingView's forecast EPS is
  // adjusted, as earnings_per_share_fy is; the last 12 months are GAAP and already hold part of the
  // forecast year (LLY: six months of it), so they are not the base. Banks: TradingView's revenue is
  // gross interest income while analysts forecast net revenue, so the two are not compared. A
  // revenue dip under 2% does not count as falling (UNH −0.35%). POST-HOC (2026-10-22): nor when a
  // gross loss comes with a net profit, TradingView's revenue then being net of funding costs (STNE:
  // net income 111% of it; analysts' gross revenue made +387% and a +60% DCF year 1, fair +642%).
  function analysts(q) {
    const rev = q.sector !== 'Finance' && !(q.gross_margin < 0 && q.net_income_ttm > 0) && q.revenue_forecast_next_fy > 0 && q.total_revenue_fy > 0 ? q.revenue_forecast_next_fy / q.total_revenue_fy - 1 : null
    const eps = Number.isFinite(q.earnings_per_share_forecast_next_fy) && q.earnings_per_share_fy > 0 ? q.earnings_per_share_forecast_next_fy / q.earnings_per_share_fy - 1 : null
    return { rev, eps, falling: (rev != null && rev < -0.02) || (eps != null && eps < -0.1) }
  }
  // The forecast fiscal year (TradingView's next_fy is the year after the last reported one).
  const fyNext = (q) => (q?.fiscal_period_fy != null && Number.isFinite(Number(q.fiscal_period_fy)) ? Number(q.fiscal_period_fy) + 1 : null) // audit 1.10: Number(null) is 0 ("سنة 1")

  // P/E over the last 12 months (POST-HOC 2026-10-22): TradingView's, price ÷ diluted EPS; none when
  // diluted EPS is not positive (a loss for common holders: ALB, BYND). Market value ÷ the quote's
  // twelve months' net income (the saved quarters' when it has none) only when TradingView has no
  // P/E, or on Tadawul when that is over 10% higher (Aramco's bonus shares: 13.0 vs 15.2). It took the
  // saved net income, of another year without saved quarters (3007: 166.8 vs 12.4) and before preferred
  // dividends (CELH: 59.2 vs 124.6). On quoteShares, not every class: net income is Class A's.
  function peNow(sym) {
    const q = state.quotes[sym]
    if (!q || (Number.isFinite(q.earnings_per_share_diluted_ttm) && q.earnings_per_share_diluted_ttm <= 0)) return null
    const tv = q.price_earnings_ttm > 0 ? q.price_earnings_ttm : null
    const s = state.scores[sym]
    const ni = Number.isFinite(q.net_income_ttm) ? q.net_income_ttm : s?.period ? s.f0?.ni : null
    const own = quoteShares(q) > 0 && ni > 0 ? (q.close * quoteShares(q)) / ni : null
    return own && (!tv || (sym.startsWith('TADAWUL:') && own > 1.1 * tv)) ? own : tv
  }

  // Forward PEG on one year's growth: forward P/E ÷ analysts' EPS growth for the forecast fiscal year
  // over the last reported one, in %, both on adjusted EPS (LLY 37.45 ÷ 41.6 = 0.90; Zacks, finviz and
  // Yahoo divide by 3–5-year growth instead). Only without a forecast: P/E ÷ the last 3 fiscal years' EPS
  // growth, marked historical. A forecast of falling EPS gives no PEG rather than past growth.
  // Growth over 50% in one year is flagged: it rarely lasts, and it is often a one-off (GOOGL 2026:
  // +90% from gains on its stakes, PEG 0.18).
  function peg(sym) {
    const q = state.quotes[sym]
    if (!q) return null
    const g = analysts(q).eps
    const fpe = q.non_gaap_price_to_earnings_per_share_forecast_next_fy
    if (g != null) return g > 0 && fpe > 0 ? { v: fpe / (100 * g), past: false, jump: g > 0.5 ? g : null } : null
    const h = state.scores[sym]?.detail?.epsG
    const pe = peNow(sym)
    return pe > 0 && h > 0 ? { v: pe / (100 * h), past: true } : null
  }

  // SVR today (Nanalyze): market value ÷ (latest quarter's revenue × 4); none under 10 million a
  // year, which they leave out too.
  const fmtSvr = (v) => fmt(v, v < 1 ? 2 : 1)
  const svrNow = (q) => (mv(q) > 0 && 4 * q.total_revenue_fq >= 1e7 ? mv(q) / (4 * q.total_revenue_fq) : null)
  // Shown only for a company that has not turned profitable yet, as Nanalyze uses it: a loss over
  // the last 12 months and in each of the last three fiscal years (Ford or American Airlines in a
  // bad year are not that kind of company; for them the P/E history says more). The list mean
  // (the ceiling) still counts every stock, as their catalog average does.
  function preProfit(sym) {
    const eps = state.quotes[sym]?.earnings_per_share_diluted_ttm
    const fy = (state.scores[sym]?.known ?? []).slice(-3)
    return Number.isFinite(eps) && eps <= 0 && fy.length > 0 && fy.every((f) => !(f.ni > 0))
  }
  const svrShown = (sym) => (preProfit(sym) ? svrNow(state.quotes[sym]) : null)
  // Their "catalog average" here: the mean SVR of a market's list. They do not buy above three times
  // it. Computed once nine in ten of the list's quotes are in, and saved (meta/svr), so another tab
  // (favourites) has it before that market's quotes are loaded.
  function listSvr(market) {
    const list = state.lists[market]
    const vs = list.map((s) => svrNow(state.quotes[s])).filter((v) => v != null)
    if (list.filter((s) => state.quotes[s]).length < 0.9 * list.length || vs.length < 20) return state.svrMean[market] ?? null
    const m = { mean: vs.reduce((a, b) => a + b, 0) / vs.length, n: vs.length }
    const old = state.svrMean[market]
    if (!(old && Math.abs(old.mean / m.mean - 1) < 0.02)) {
      state.svrMean = { ...state.svrMean, [market]: m }
      // update, not set: a full write here could drop the other market's mean (its read may not be back yet).
      if (db) upsert('meta/svr', { [market]: m }).catch(() => {})
    }
    return m
  }

  // Favourites (meta/favorites): a star on every row, their own tab.
  const starBtn = (sym) => {
    const on = state.lists.fav.includes(sym)
    return `<button class="star" type="button" data-star="${esc(sym)}" aria-pressed="${on}" aria-label="${on ? 'شيل من المفضلة' : 'أضف للمفضلة'} ${esc(sym)}" title="${on ? 'شيل من المفضلة' : 'أضف للمفضلة'}">${on ? '★' : '☆'}</button>`
  }
  function toggleFav(sym) {
    if (notLoaded('fav')) return
    const on = !state.lists.fav.includes(sym)
    state.lists.fav = on ? [...state.lists.fav, sym] : state.lists.fav.filter((s) => s !== sym)
    if (!on) undoNotice('fav', sym)
    else toastNotice(`أضفت <b class="n">${esc(sym.split(':')[1])}</b> للمفضلة.`)
    // v30 (audit 3.1): outside the favourites tab only this stock's row changes (it rebuilt the table 2–3 times)
    const one = () => (state.market === 'fav' ? undefined : new Set([sym]))
    editSaved('fav', sym, on).then(() => render(one()))
    render(one())
  }

  const pegCell = (sym) => {
    const p = peg(sym)
    if (!p) return '—'
    const note = p.past ? ' <small class="dim" dir="rtl" title="ما فيه توقعات محللين: مكرر آخر 12 شهر ÷ نمو ربح السهم السنوي في آخر 3 سنين مالية" data-tip="ما فيه توقعات محللين: مكرر آخر 12 شهر ÷ نمو ربح السهم السنوي في آخر 3 سنين مالية">(تاريخي)</small>'
      : p.jump ? ` <small class="dim" dir="rtl" data-tip="المحللين متوقعين نمو ${pct(p.jump, 0)} بسنة وحدة. نمو بهالحجم نادراً يستمر، فالـPEG هنا يبيّن السهم أرخص من حقيقته." title="المحللين متوقعين نمو ${pct(p.jump, 0)} بسنة وحدة. نمو بهالحجم نادراً يستمر وغالباً من أرباح مرة وحدة، فالـPEG هنا يبيّن السهم أرخص من حقيقته.">(نمو استثنائي)</small>` : ''
    return `${fmt(p.v, 2)}${note}`
  }

  function expCell(sym) {
    const e = state.exp[sym]
    const q = state.quotes[sym]
    const chips = []
    if (e?.flag === 'red') chips.push('<span class="chip red" data-tip="سعره يفترض نمو أسرع بكثير من اللي تسويه الشركة فعلاً، ونموها قاعد يبطّي. انتبه وراجع قبل تشتري، مو إشارة بيع." title="سعره يفترض نمو أسرع بكثير من اللي تسويه الشركة فعلاً، ونموها قاعد يبطّي. انتبه وراجع قبل تشتري، مو إشارة بيع.">سعره أعلى من أدائه</span>')
    if (e?.flag === 'green') chips.push('<span class="chip green" data-tip="السوق مسعّره كأنه بينمو أبطأ بكثير من اللي يسويه فعلاً، ونموه مستمر. يستاهل تدرسه، مو إشارة شراء." title="السوق مسعّره كأنه بينمو أبطأ بكثير من اللي يسويه فعلاً، ونموه مستمر. يستاهل تدرسه، مو إشارة شراء.">سعره أقل من أدائه</span>')
    // Calendar days in the viewer's time zone, the date dateOf prints (whole 24 hours said 'tomorrow' on the day itself).
    const days = Number.isFinite(q?.earnings_release_next_date) ? Math.floor(q.earnings_release_next_date / 86400) - dayNo(Date.now()) : null
    if (days != null && days >= 0 && days <= 14) chips.push(`<span class="chip" data-tip="موعد إعلان النتايج الجاي: ${dateOf(q.earnings_release_next_date)}. السعر يتحرك أكثر من العادة حول التقرير." title="موعد إعلان النتايج الجاي: ${dateOf(q.earnings_release_next_date)}. السعر يتحرك أكثر من العادة حول التقرير.">${days === 0 ? 'تقريره اليوم' : days === 1 ? 'تقريره بكرة' : days === 2 ? 'تقريره بعد يومين' : `تقريره بعد ${days} ${days <= 10 ? 'أيام' : 'يوم'}`}</span>`)
    const ex = q?.dividend_ex_date_upcoming
    const exD = Number.isFinite(ex) ? Math.floor(ex / 86400) - dayNo(Date.now()) : null
    if (exD != null && exD >= 0 && exD <= 14) chips.push(`<span class="chip" data-tip="آخر يوم تشتري فيه وتاخذ التوزيع الجاي: قبل ${dateOf(ex)}. المبلغ ${fmt(q.dividend_amount_upcoming, 2)} للسهم." title="تاريخ الاستحقاق ${dateOf(ex)}">توزيع ${exD === 0 ? 'اليوم' : exD === 1 ? 'بكرة' : exD === 2 ? 'بعد يومين' : `بعد ${exD} ${exD <= 10 ? 'أيام' : 'يوم'}`}</span>`)
    if (cycleOf(sym)) chips.push('<span class="chip amber" data-tip="أرباحه أعلى بكثير من عادتها في السنين اللي فاتت: القيمة العادلة المبنية على أرباح اليوم ممكن تكون متفائلة لو رجعت الأرباح لمستواها. التفاصيل داخل السهم." title="أرباحه أعلى بكثير من عادتها في السنين اللي فاتت؛ التفاصيل داخل السهم.">أرباحه فوق عادتها</span>')
    if (q && analysts(q).falling) chips.push('<span class="chip amber" data-tip="المحللين متوقعين إن إيراداته تنزل أكثر من 2%، أو ربح السهم ينزل أكثر من 10%، في سنة التوقع المالية مقارنة بآخر سنة معلنة." title="المحللين متوقعين إن إيراداته تنزل أكثر من 2%، أو ربح السهم ينزل أكثر من 10%، في سنة التوقع المالية مقارنة بآخر سنة معلنة.">المحللين متوقعين نزول</span>')
    return chips.join(' ') || '<span class="dim">—</span>'
  }

  // The viewer's calendar day (local time zone): a day number, and as YYYY-MM-DD.
  const dayNo = (ms) => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 }
  // A report's day is its UTC date, the exchange's own (every TradingView report time falls 06:00–23:59
  // UTC), so a US after-close report stays on its US date for a viewer in Riyadh; today is the viewer's.
  // v33 (audit 3.7): one date format on the page, "13 نوفمبر 2026" (it printed 2026-11-13 here, Arabic elsewhere)
  const dateOf = (sec) => (Number.isFinite(sec) && Math.abs(sec) < 8.64e12 ? new Date(sec * 1000).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) : '—')

  // Study 14's confirmed rank, T3 (PROTOCOL-study14.md §3, §7): −ln(diluted shares of the last fiscal
  // year ÷ the year before), shares = net income ÷ EPS, both years with |EPS| ≥ 0.25 of the same
  // sign; ranked within its sector among the loaded stocks of the same market (at least 5).
  function issuance(sym) {
    const [f1, f0] = (state.scores[sym]?.known ?? []).slice(-2)
    const ok = (f) => Math.abs(f?.eps) >= 0.25 && f.ni / f.eps > 0
    if (!ok(f0) || !ok(f1) || f0.year !== f1.year + 1 || Math.sign(f0.eps) !== Math.sign(f1.eps)) return null
    return { x: -Math.log((f0.ni / f0.eps) / (f1.ni / f1.eps)), y0: f0.year, y1: f1.year }
  }
  function issuanceRank(sym) {
    const sector = state.quotes[sym]?.sector
    const rows = Object.keys(state.scores).filter((s) => marketOf(s) === marketOf(sym) && state.quotes[s]?.sector === sector)
      .map((s) => ({ key: s, sector, x: issuance(s)?.x }))
    const p = sectorPercentiles(rows).get(sym)
    return p == null ? null : { p, n: rows.filter((r) => Number.isFinite(r.x)).length }
  }
  function issuanceBlock(sym) {
    const t = issuance(sym)
    const head = '<h3><span>شراء الشركة لأسهمها</span><span class="hi">مؤشر نجح في الاختبار</span></h3>'
    const test = '<p class="dim">في اختبارنا (دراسة 14، 815 سهم أمريكي، كل مايو من 2012 لين 2025، داخل كل قطاع): الخُمس اللي نزّل عدد أسهمه أكثر تفوق على الخُمس اللي زوّده أكثر بمتوسط <b class="n">+6.0%</b> بالسنة، في 12 من 14 سنة، والنتيجة ما تجي بالصدفة. بين أكبر 300 شركة الفرق أصغر بكثير (<span class="n">+1.9%</span>). هذا متوسط مجموعات، مو ضمان لسهم واحد، وعلى السعر بدون التوزيعات.</p>'
    if (!t) return `<div class="part iss" style="grid-column:1/-1">${head}<p class="dim">ما ينحسب لهذا السهم: يحتاج ربح أو خسارة للسهم 0.25 أو أكثر بآخر سنتين ماليتين، وبنفس الاتجاه.</p>${test}</div>`
    const ch = Math.exp(-t.x) - 1
    const what = Math.abs(ch) < 0.005 ? 'ما تغيّر تقريباً' : ch < 0 ? `نزل <b class="n hi">${pct(-ch, 1).replace('+', '')}</b> (الشركة اشترت أسهمها أكثر من اللي أصدرت)` : `زاد <b class="n lo">${pct(ch, 1).replace('+', '')}</b> (أصدرت أسهم جديدة: تعويضات موظفين أو استحواذ أو زيادة رأس مال)`
    const r = issuanceRank(sym)
    const side = r && r.p >= 0.8 ? ' — <b class="hi">من أعلى خُمس بقطاعها</b>' : r && r.p <= 0.2 ? ' — <b class="lo">من أدنى خُمس بقطاعها</b>' : ''
    const rank = r ? `<p>بين <span class="n">${r.n}</span> ${r.n <= 10 ? 'أسهم' : 'سهم'} من قطاعها في القائمة: نزّلت عدد أسهمها أكثر من <b class="n">${Math.round(100 * r.p)}%</b> منها${side}.</p>` : '<p class="dim">ما فيه 5 أسهم من قطاعها بالقائمة عشان نرتبها.</p>'
    return `<div class="part iss" style="grid-column:1/-1">${head}<p>عدد أسهمها المخففة ${what} بين سنتها المالية <span class="n">${t.y1}</span> و<span class="n">${t.y0}</span>.</p>${rank}${test}</div>`
  }

  function expBlock(sym) {
    const e = state.exp[sym]
    const q = state.quotes[sym] || {}
    const a = analysts(q)
    const fin = q.sector === 'Finance'
    const f0 = state.scores[sym]?.f0 // the record the engine read: the saved 12 months, or the last fiscal year
    const flagTxt = !e ? (fin ? 'ما ينحسب للبنوك والشركات المالية: تدفقها النقدي يتحرك مع الودائع والقروض، فما يدل على شي.'
      : f0?.fcf < 0 ? `ما ينحسب (التدفق النقدي الحر سالب ${f0.period ? 'لآخر 12 شهر' : `بسنة ${f0.year} المالية`}).` : 'ما ينحسب (بيانات التدفق النقدي الحر ناقصة).')
      : e.flag === 'red' ? '<b class="lo">سعره أعلى من أدائه:</b> السعر الحالي يفترض إن الشركة بتنمو أسرع بكثير من اللي تسويه فعلاً، ونموها قاعد يبطّي. لو طلعت نتايجها أقل من المتوقع ممكن ينزل بقوة. انتبه وراجع قبل تشتري، بس مو إشارة بيع.'
      : e.flag === 'green' ? '<b class="hi">سعره أقل من أدائه:</b> السوق مسعّره كأن الشركة بتنمو أبطأ بكثير من اللي تسويه فعلاً، ونموها مستمر. ممكن تكون فرصة تستاهل تدرسها، بس مو إشارة شراء.'
      : 'ما فيه تنبيه: السعر ماشي مع أداء الشركة تقريباً.'
    const news = state.news[sym]
    const newsHtml = news === undefined ? '<p class="dim">جاري جلب الأخبار…</p>'
      : news?.error ? `<p class="dim">${esc(news.error)}</p>`
      : news.length ? `<ul class="news">${news.map((n) => `<li><a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">${esc(n.title)}</a> <span class="dim n">${dateOf(n.published)} · ${esc(n.provider?.name ?? '')}</span></li>`).join('')}</ul>`
      : '<p class="dim">ما فيه أخبار حديثة.</p>'
    return `<div class="part" style="grid-column:1/-1">
      <h3><span>وش ينتظره السوق</span><span class="dim">التقرير الجاي <span class="n">${dateOf(q.earnings_release_next_date)}</span></span></h3>
      <p>${flagTxt}</p>
      ${fin || !e ? '' : `<p>السعر يفترض نمو <b class="n">${pct(e?.gStar)}</b> سنوياً (بخصم ثابت 9%، مو خصم الـ DCF اللي فوق) · الشركة حققت <b class="n">${pct(e?.revG)}</b> (${gYears(sym)}) و<b class="n">${pct(e?.yoy)}</b> آخر سنة · الفرق <b class="n">${pct(e?.gap)}</b></p>`}
      <p>توقع المحللين لسنة ${fyNext(q) ?? 'التوقع'} المالية: ${fin ? '' : `الإيرادات <b class="n ${a.rev < 0 ? 'lo' : ''}">${pct(a.rev)}</b> · `}ربح السهم المعدّل <b class="n ${a.eps < 0 ? 'lo' : ''}">${pct(a.eps)}</b> مقارنة بسنة ${fyNext(q) ? fyNext(q) - 1 : 'آخر سنة'} المعلنة. آخر تقرير: الربح جا ${Number.isFinite(q.eps_surprise_percent_fq) ? `${q.eps_surprise_percent_fq >= 0 ? 'أعلى' : 'أقل'} من توقع المحللين بـ <b class="n">${pct(Math.abs(q.eps_surprise_percent_fq) / 100).replace('+', '')}</b>` : '<b class="n">—</b>'}، والإيرادات ${Number.isFinite(q.revenue_surprise_percent_fq) ? `${q.revenue_surprise_percent_fq >= 0 ? 'أعلى' : 'أقل'} بـ <b class="n">${pct(Math.abs(q.revenue_surprise_percent_fq) / 100).replace('+', '')}</b>` : '<b class="n">—</b>'}.</p>
      <p class="dim">جربنا الأحمر والأخضر على 819 سهم من 2012 لين 2025: الأحمر ما نزل أكثر من غيره، والأخضر ما طلع أكثر من غيره، في المتوسط. فخذها كتنبيه تسأل عنه، مو قرار شراء أو بيع.</p>
      <h3 style="margin-top:6px"><span>آخر الأخبار</span></h3>${newsHtml}
    </div>`
  }

  function ideasBlock(sym) {
    const list = (state.ideas[sym] ?? []).slice().sort((x, y) => String(y.date ?? '').localeCompare(String(x.date ?? '')))
    const q = state.quotes[sym] || {}
    if (!list.length) return '<div class="part" style="grid-column:1/-1"><h3><span>أفكار منشورة</span></h3><p class="dim">ما فيه أفكار مسجلة لهذا السهم للحين. ندوّر عليها في Value Investors Club يوم 1 و15 من كل شهر.</p></div>'
    return `<div class="part" style="grid-column:1/-1"><h3><span>أفكار منشورة</span><span class="n dim">${list.length}</span></h3>
      <ul class="ideas">${list.map((i) => {
        // Split-adjusted close of the idea's month from TradingView when we have it; the
        // price the source quotes can predate a split.
        const px = state.cache[sym]?.px
        let adj = null
        if (i.date && px?.t?.length) {
          const k = px.t.findIndex((t) => monthKey(t) === i.date.slice(0, 7))
          if (k >= 0 && px.c[k] > 0) adj = px.c[k]
        }
        const base = adj ?? i.priceThen
        const since = base > 0 && q.close > 0 ? q.close / base - 1 : null
        return `<li><div><a dir="auto" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener">${esc(i.title || i.source)}</a> <span class="dim">${esc(i.source)} · <span class="n">${esc(i.date || 'تاريخ غير معروف')}</span>${i.side ? ' · ' + (i.side === 'short' ? 'بيع' : 'شراء') : ''}</span></div>
          ${i.summary ? `<p>${esc(i.summary)}</p>` : ''}
          ${base ? `<p class="dim">السعر وقتها <span class="n">${fmt(base, dp(q))}</span>${adj ? ' (معدّل للتقسيمات، إغلاق ذاك الشهر)' : ' (كما ذكره المصدر)'} · من وقتها <b class="n ${since >= 0 ? 'hi' : 'lo'}">${pct(since)}</b></p>` : ''}</li>`
      }).join('')}</ul></div>`
  }

  // A failed answer is asked again when the stock is opened again ("جرّب بعد شوي"), unless the daily quota ran out.
  async function loadNews(sym) {
    const n = state.news[sym]
    if (!mcp || (n !== undefined && !(n?.error && !n.quota))) return
    if (n) { delete state.news[sym]; if (state.open === sym) redraw(sym) }
    try {
      const p = await call(T.news, { symbol: sym, limit: 6 }, { staleTime: 300000, gcTime: 3600000 })
      state.news[sym] = (p?.data?.headlines ?? []).slice(0, 6)
    } catch (e) {
      state.news[sym] = { error: explainError(e), quota: /quota/i.test(`${e?.code} ${e?.message}`) }
    }
    if (state.open === sym) redraw(sym)
  }

  // ---- v34: additions 6–12 of the audit plan
  // 7. Changed since the last visit (this browser): score, fair value and earnings grade as they were at the start
  // of this visit's predecessor (a visit = more than 6 hours after the last one). Per-viewer, so localStorage.
  const SEEN_KEY = 'stocks.seen'
  const seen = (() => { try { const x = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null'); if (!x) return { base: null, cur: { at: Date.now(), v: {} } }; if (Date.now() - (x.cur?.at ?? 0) > 6 * 3600e3) return { base: x.cur, cur: { at: Date.now(), v: {} } }; return x } catch { return { base: null, cur: { at: Date.now(), v: {} } } } })()
  let seenT = null
  function noteSeen(sym) {
    const s = state.scores[sym]?.total
    const f = state.fair[sym]?.fair
    if (!Number.isFinite(s) && !Number.isFinite(f)) return
    seen.cur.v[sym] = [Number.isFinite(s) ? +s.toFixed(1) : null, Number.isFinite(f) ? +f.toPrecision(5) : null, state.ehs[sym]?.letter ?? null]
    clearTimeout(seenT)
    seenT = setTimeout(() => { try { seen.cur.at = Date.now(); localStorage.setItem(SEEN_KEY, JSON.stringify(seen)) } catch {} }, 5000)
  }
  function sinceLast(sym) {
    const b = seen.base?.v?.[sym]
    if (!b) return { score: '', fair: '' }
    const when = new Date(seen.base.at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' })
    const s = state.scores[sym]?.total
    const f = state.fair[sym]?.fair
    const mark = (up, txt) => ` <small class="${up ? 'hi' : 'lo'} since" title="${esc(txt)}" data-tip="${esc(txt)}">${up ? '▲' : '▼'}</small>`
    return {
      score: Number.isFinite(s) && b[0] != null && Math.abs(s - b[0]) >= 0.3 ? mark(s > b[0], `من زيارتك ${when}: كانت ${fmt(b[0], 1)}`) : '',
      fair: Number.isFinite(f) && b[1] > 0 && Math.abs(f / b[1] - 1) >= 0.05 ? mark(f > b[1], `من زيارتك ${when}: كانت ${fmt(b[1], 2)}`) : '',
    }
  }

  // 7b. Shariah screen and purification, Al Rajhi Capital's method (engine/shariah.js, progress/SHARIAH-PLAN.md).
  // SEC filings give debt, revenue, interest income and shares; the quarter's average price comes from TradingView
  // daily bars when the panel opens. The result is saved in sh/<sym> so the row chip and the change log keep it.
  const SH_CLS = { 'حلال (نقي)': 'hi', 'مختلط جائز': 'hi', 'متوافق (قائمة الراجحي)': 'hi', 'غير جائز': 'lo', 'ما ينحكم': 'dim' }
  // Saudi stocks (plan N2): Al Rajhi Capital's own list. It gives no purification ratio and no reason for a non-compliant one.
  const saQuarter = (p) => { const m = /^Q([1-4]) (\d{4})$/.exec(p ?? ''); return m ? `الربع ${['الأول', 'الثاني', 'الثالث', 'الرابع'][m[1] - 1]} ${m[2]}` : (p ?? '') }
  const saOf = (sym) => (sym.startsWith('TADAWUL:') && SHARIAH?.saudi ? SHARIAH.saudi.ok[sym.split(':')[1]] ?? null : null)
  const shIn = (sym) => (sym.startsWith('TADAWUL:') ? null : SHARIAH?.stocks?.[sym.split(':')[1]] ?? null)
  // 2026-11-30: the US stocks of the list that data/fq does not hold have their SEC inputs (and saved-bar average) in the
  // documents secx/bN (scripts/shariah/sec-extra.js, weekly): the list is private, so they are not built into this page.
  // They join SHARIAH and are used exactly as the built-in ones; a built-in entry wins.
  function addSecx(sh, docs) {
    for (const d of docs) for (const x of Object.values(d?.rows ?? {})) if (x?.t && x.in && !Object.hasOwn(sh.stocks, x.t)) { sh.stocks[x.t] = x.in; if (x.avg) (sh.avg ??= {})[x.t] = x.avg }
    // plan N1 (POST-HOC 2026-12-07): the activity rulings of companies only on the private list (document secx/rules)
    for (const d of docs) for (const [cik, v] of Object.entries(d?.companies ?? {})) if (sh.sic) (sh.sic.companies ??= {})[cik] ??= v
  }
  async function loadSecx() {
    if (!db || !SHARIAH) return
    const snap = await db.collection('secx').limit(64).get()
    addSecx(SHARIAH, snap.docs.map((d) => d.data()))
  }
  // the filing's share count against today's market value: a split after the filing puts today's split-adjusted
  // bars and the old count on different bases (audit round 2: a 1:10 reverse split passed at 5% instead of failing).
  // Its callers pass the market value TradingView saved (q.tv), not the one freshQuote put at the close (2026-12-01),
  // moved to the close by tvCap (2026-12-08).
  // POST-HOC 2026-12-08 (A4c): TradingView's market value at the quote's close, for the two tests below. The saved value
  // (q.tv) is at the price it was computed at (tv.px, engine ratioPrice), while the daily quotes move `close` alone: after
  // an 8% day close x the filing's count against the old value crossed 1/1.5 with no split, and two «غير جائز» became
  // «ما ينحكم». So: the saved value x close / tv.px, i.e. TradingView's own share count at the close. Not when the close
  // is 1.5x away from that price or more: that can be a split between the save and the close, which must stay flagged.
  // Unchanged without tv.px. (With no P/E, tv.px is the saved quote's own close, which the daily quotes keep: freshQuote.)
  const tvCap = (q) => { const cap = (q?.tv ?? q)?.market_cap_basic, k = q?.tv?.px > 0 && q.close > 0 ? q.close / q.tv.px : 1; return cap > 0 && k < 1.5 && k > 1 / 1.5 ? cap * k : cap }
  const shareMismatch = (close, shares, cap) => (close > 0 && shares > 0 && cap > 0 ? close * shares / cap > 1.5 || close * shares / cap < 1 / 1.5 : false)
  // plan N3 (POST-HOC 2026-12-07): the count well below the market's (other share classes or units, or a split after the
  // filing, whose bars are adjusted and count is not): the market value on it can only be too low, so the debt ratio on it
  // is an upper bound that proves a pass, never a fail
  const fewShares = (close, shares, cap) => (close > 0 && shares > 0 && cap > 0 ? close * shares / cap < 1 / 1.5 : false)
  // a quarter average needs bars from the quarter's start to its end, give or take a long weekend
  const fullQuarter = (t, start, end) => t.length > 0 && t[0] - Date.parse(start) / 1000 <= 5 * 86400 && Date.parse(end) / 1000 - t[t.length - 1] <= 5 * 86400
  function shCompute(sym, avgClose) {
    const r = shIn(sym)
    if (!r?.period) return null
    const mvShares = r.sharesMV ?? r.shares // the smaller share count: a later split or issue can only lower it (G6.4)
    const q = state.quotes[sym], split = shareMismatch(q?.close, mvShares, tvCap(q))
    if (split && fewShares(q?.close, mvShares, tvCap(q)) && Number.isFinite(avgClose) && avgClose > 0) {
      const v = screenStockRange(r, avgClose * mvShares, null, SHARIAH.sic)
      return { ...v, numbers: { ...v.numbers, purificationPerShare: null }, fewShares: true, period: r.period, avgClose }
    }
    const marketValue = Number.isFinite(avgClose) && mvShares > 0 && !split ? avgClose * mvShares : null
    const v = screenStock(r, marketValue, SHARIAH.sic)
    // (no amount per share either, even for a fail that needs no price: the count is on another basis)
    if (split) return { ...v, ...(v.state !== 'غير جائز' ? { state: 'ما ينحكم', missing: [...new Set([...v.missing, 'split'])] } : {}), numbers: { ...v.numbers, purificationPerShare: null }, period: r.period, avgClose }
    return { ...v, period: r.period, avgClose }
  }
  // The quarter's average when TradingView has not answered (2026-11-23: the block showed no verdict at all then): the
  // one an earlier visit saved in the db, or the one from the daily bars saved with the page; for its own quarter only.
  function savedAvg(sym, r) {
    const s = state.sh[sym], e = SHARIAH?.avg?.[sym.split(':')[1]]
    if (s?.period?.end === r.period.end && s.avgClose > 0) return { avg: s.avgClose, n: s.days ?? null, src: 'db' }
    if (e && e.s === r.period.start && e.e === r.period.end && e.a > 0) return { avg: e.a, n: e.n, src: 'bars' }
    return null
  }
  // Bounds of the quarter's average market value from a quote: its 52-week low and high times the share count, when the
  // quote was taken after the quarter's end and within 52 weeks of its start (the average lies between them); else null.
  function mvBounds(q, at, r) {
    const sh = r.sharesMV ?? r.shares, lo = q?.price_52_week_low, hi = q?.price_52_week_high
    if (!(sh > 0 && lo > 0 && hi >= lo && at > 0)) return null
    if (Date.parse(r.period.end) > at || at - Date.parse(r.period.start) > 360 * 864e5) return null
    return [lo * sh, hi * sh]
  }
  // The verdict to show: the live one; else on a saved average; else what the price bounds prove (engine screenStockRange)
  function shJudge(sym) {
    const r = shIn(sym)
    if (!r?.period) return null
    if (state.sh[sym]?.live) return state.sh[sym]
    const sv = savedAvg(sym, r)
    if (sv) return { ...shCompute(sym, sv.avg), days: sv.n, avgSrc: sv.src }
    const q = state.quotes[sym]
    const few = fewShares(q?.close, r.sharesMV ?? r.shares, tvCap(q))
    if (shareMismatch(q?.close, r.sharesMV ?? r.shares, tvCap(q)) && !few) return shCompute(sym, null)
    const b = mvBounds(q, q?.__at ?? quotedAt[sym], r)
    const v = b ? screenStockRange(r, b[0], few ? null : b[1], SHARIAH.sic) : screenStockRange(r, 0, null, SHARIAH.sic)
    return { ...v, ...(few ? { numbers: { ...v.numbers, purificationPerShare: null }, fewShares: true } : {}), period: r.period, avgClose: null, band: b ? [q.price_52_week_low, q.price_52_week_high] : null }
  }
  const shTry = {} // sym -> 'loading' | 'failed': the live quarter average
  async function loadSh(sym) {
    const r = shIn(sym)
    if (!mcp || !r?.period || state.sh[sym]?.live || shTry[sym] === 'loading') return
    const days = Math.ceil((Date.now() - Date.parse(r.period.start)) / 864e5)
    shTry[sym] = 'loading'
    try {
      const b = (await call(T.px, { symbol: sym, interval: '1D', count: Math.min(400, Math.ceil(days * 5 / 7) + 15), format: 'columns' }))?.bars
      const t0 = Date.parse(r.period.start) / 1000, t1 = Date.parse(r.period.end) / 1000 + 86400
      const inQ = (b?.t ?? []).map((t, i) => [t, b.c[i]]).filter(([t, x]) => t >= t0 && t < t1 && Number.isFinite(x)), c = inQ.map(([, x]) => x)
      // ponytail: a quarter with under 40 trading days of bars, or not from its start to its end, is too thin to average;
      // the screen stays unjudged (audit round 2: 47 days to 09-04 was judged)
      const res = shCompute(sym, c.length >= 40 && fullQuarter(inQ.map(([t]) => t), r.period.start, r.period.end) ? c.reduce((a, x) => a + x, 0) / c.length : null)
      if (!res) return
      const prev = state.sh[sym]
      // (bars too thin to average: the saved average or the price bounds still judge, so this is no live verdict)
      if (!(res.avgClose > 0)) { shTry[sym] = 'failed'; redraw(sym); return }
      delete shTry[sym]
      state.sh[sym] = { ...res, live: true, days: c.length }
      redraw(sym); scheduleRender()
      // the quarter's average is saved too, so the list chip is recomputed under the current rules (fix review 2026-11-22)
      if (db && (!prev || prev.state !== res.state || prev.period?.end !== res.period.end || !(prev.avgClose > 0))) {
        const log = [...(prev?.log ?? []), { at: Date.now(), state: res.state, end: res.period.end }].slice(-20)
        state.sh[sym].log = log
        db.doc(`sh/${sym}`).set({ sym, state: res.state, failed: res.failed, period: res.period, numbers: res.numbers, avgClose: res.avgClose ?? null, seenAt: Date.now(), log }).catch(() => {})
      }
    } catch { shTry[sym] = 'failed'; redraw(sym) /* prices failed: the block says so and judges on what is saved */ }
  }
  function shChip(sym) {
    if (sym.startsWith('TADAWUL:')) { const ok = saOf(sym); return ok === 1 ? ` <span class="shc hi" title="الشرعية: متوافق (قائمة الراجحي)">✓</span>` : ok === 0 ? ` <span class="shc lo" title="الشرعية: غير جائز (قائمة الراجحي)">✕</span>` : '' }
    const r = shIn(sym)
    // (withdrawn statements, 8-K item 4.02, prove nothing but the activity test: review of the final check)
    if (r && (!r.period || r.nonReliance) && activityFromSic(r.sic, SHARIAH.sic, r.cik) === 'fail') return ` <span class="shc lo" title="الشرعية (طريقة الراجحي): غير جائز">✕</span>`
    if (!r?.period) return ''
    const mark = (st) => ` <span class="shc ${SH_CLS[st] ?? 'dim'}" title="الشرعية (طريقة الراجحي): ${esc(st)}">${st === 'غير جائز' ? '✕' : st === 'حلال (نقي)' || st === 'مختلط جائز' ? '✓' : '؟'}</span>`
    // A certain fail from the current filing (R1, R3) comes first: an old saved pass never hides it (G6.3).
    const pre = r.nonReliance ? null : shariahVerdict({ activity: activityFromSic(r.sic, SHARIAH.sic, r.cik), debt: null, marketValue: null, bookEquity: null, illicit: r.illicit, illicitEstimated: r.illicitEstimated, revenue: r.revenue, shares: r.shares })
    if (pre?.state === 'غير جائز') return mark(pre.state)
    // a saved verdict is never shown as it was saved: rules change (fix review 2026-11-22: SMCI kept ✓ after its
    // convertible notes made it غير جائز); it is recomputed from the saved quarter average, else not shown
    // (2026-11-23: also on the average saved with the page, and on what the 52-week price range proves; an unjudged
    // result for want of a price alone shows no mark)
    const v = shJudge(sym)
    if (!v) return ''
    const priceOnly = v.state === 'ما ينحكم' && v.avgClose == null && v.missing.every((x) => x === 'priceBand' || x === 'marketValue') && v.activity !== 'review'
    return priceOnly ? '' : mark(v.state)
  }
  // an interest figure that is not the company's own exact one: our A8 estimate, or its combined tag (an upper bound)
  const illNote = (r) => (r.illicitCeil ? 'حد أعلى' : !r.illicitEstimated ? '' : r.illicitTag ? 'رقم مدموج (حد أعلى)' : 'تقدير')
  // loans read from a year of cash flows are no balance (fix review 2026-11-22: Rocket's 136.9B of loans made against 15.5B held)
  const loanWords = (e) => (!e?.loansFlow ? 'قروضها اللي تقرضها للعملاء' : `قروض بحسب حركتها النقدية${e.loansFlowDays ? ` خلال ${e.loansFlowDays >= 350 ? 'سنة' : `${Math.round(e.loansFlowDays / 30.44)} شهور`}` : ''}${e.loansBalance ? '' : ' (ما لقينا رصيدها في بيانات SEC اللي نقرأها)'}`)
  // the market value is missing for want of the share count when there is none (final check 2026-11-22: TEM, FUBO)
  const mvMissing = (r) => (!((r.sharesMV ?? r.shares) > 0) ? 'عدد الأسهم (للقيمة السوقية)' : 'متوسط سعر الربع')
  // the interest row's amount: the figure its ratio uses too, when that is the high reading (fix review 2026-11-22: Cisco)
  const illRange = (shown, used, big) => (used != null && Math.abs(used - shown) > 0.01 * Math.max(Math.abs(used), Math.abs(shown)) ? `${big(shown)} إلى ${big(used)}` : big(shown))
  // the interest figure the purification is computed on, when it is not the one shown (a pass on the high reading, a fail on the published total)
  const purOn = (pur, shown, big) => (pur != null && shown != null && Math.abs(pur - shown) > 0.01 * Math.max(Math.abs(pur), Math.abs(shown)) ? ` <small class="dim">محسوب على ${big(pur)} من الفوائد</small>` : '')
  // two decimals when a fund's weights sit near the 5% line, so the shown parts never seem to reach it (SPUS 0.755 + 4.217)
  const wd = (f) => (Math.abs(f.badWeight + f.unknownWeight - 0.05) < 0.002 ? 2 : 1)
  // an unknown purification names what is missing (fix review 2026-11-22: Tempus, Berkshire lack only the share count)
  // an open interest reading purifies its exact figure, a floor (final check 2026-11-22: Ford's 10-Q puts it at 7x)
  // the debt row's figures: the liabilities bound is no reading of debt lines (final check 2026-11-22: it had been called a
  // double count); a range is lines we cannot confirm: possible double counts, convertible notes, an unnamed credit line,
  // a lease line that may hold other debt
  // the leases clause of the debt row: a lease total another filing contradicts may hold other debt and is in the high
  // reading (review of the final check 2026-11-22: Waste Management's "Financing leases and other" line)
  const leaseWords = (r, big) => (!r.debtParts?.leases ? '' : r.debtParts.leaseDoubt ? ` · إيجارات ${big(r.debtParts.leases)} (منها بند ${big(r.debtParts.leaseDoubt)} ممكن فيه ديون ثانية، فمحسوب في القراءة الأعلى)` : ` · إيجارات ${big(r.debtParts.leases)} ما تنحسب`)
  function debtWords(r, s, big) {
    // review 2026-12-07 (POST-HOC): a maximum of the debt read by hand (instruments counted whole, their loan part not printed apart)
    if (r.debtUpperBoundRead) return `${r.debt > 0 ? `${big(r.debt)} على الأقل، و` : ''}ما تتعدى ${big(r.debtUpperBound)} (أعلى حد، قرأناه من تقرير الشركة نفسه: <bdi dir="ltr">${esc(r.debtUpperBoundRead)}</bdi>)`
    if (s.debtUpper) return `${big(r.debtUpperBound)} (أعلى حد: كل الالتزامات ناقص الإيجارات)`
    if (r.debtRead) return `${big(r.debt)} (قرأناها من تقرير الشركة نفسه: <bdi dir="ltr">${esc(r.debtRead)}</bdi>)` // plan N3
    if (r.debtPartial && r.debtHigh) return `${big(r.debt)}، وأعلى حد ${big(r.debtHigh)} (كل الالتزامات ناقص الإيجارات)`
    return r.debtHigh ? `${big(r.debt)} إلى ${big(r.debtHigh)} (بعض البنود ما نقدر نتأكد إنها دين بفائدة أو إنها ما تتكرر، فحسبناها بالطريقتين)` : big(r.debt)
  }
  // review 2026-12-07 (POST-HOC): "at least" too when the amount is worked out on a confirmed minimum of the interest
  // (`flo`), and no amount at all when the report says interest was earned without publishing how much
  const purFloor = (s, flo) => (flo || s.missing?.includes('illicitRange') ? ' <small class="dim">على الأقل</small>' : '')
  const purMissing = (r) => (r.illicitPositive ? 'مبلغ إيراد الفوائد ما انشر في تقرير الشركة، فما ينحسب مبلغ التطهير' : !(r.shares > 0) ? 'ما نعرف مبلغه للسهم: عدد الأسهم ناقص' : !(r.revenue > 0) ? 'ما نعرف مبلغه: الإيرادات ناقصة' : 'ما نعرف مبلغه لين ينحسم رقم الفوائد')
  // no quarter to judge: why (audit 2026-11-22: a fetch SEC refused read as a foreign annual filer)
  // a foreign filer's figures (scripts/sec/foreign-shariah.js): read from its 6-K, converted to dollars, shares per US security
  const fxNote = (r, d) => (!r.fx ? '' : ` الشركة أجنبية و${r.period?.annual ? 'ما لقينا لها قوائم مرحلية أحدث من تقريرها السنوي، فالحكم على آخر قوائم منشورة: التقرير السنوي (الإيرادات والفوائد عن السنة كاملة، والديون من ميزانية آخر السنة)' : 'قوائمها الربعية من تقرير 6-K'}${r.fx.ccy !== 'USD' && r.fx.bs ? `، بعملة ${esc(r.fx.ccy)} محوّلة للدولار: الميزانية بسعر ${d(r.fx.bs.date)} والإيرادات والفوائد بمتوسط سعر الفترة (<bdi>${esc(r.fx.src ?? 'FRED H.10')}</bdi>)` : ''}${r.fx.bsDate ? `، والميزانية بتاريخ ${d(r.fx.bsDate)}` : ''}${r.fx.ads > 0 && r.fx.ads !== 1 ? `، وعدد الأسهم بعدد الإيصالات المتداولة في أمريكا (الإيصال = <bdi>${r.fx.ads}</bdi> سهم)` : ''}.`)
  const shNoPeriod = (r) => r.foreignError ? 'شركة أجنبية تنشر أرقامها الربعية في تقارير 6-K، وما قدرنا نقرأ منها ربع كامل بإيراداته (أو تنشر نصف سنوي بس بدون ميزانية)، فما نحكم عليها.' : ( (r.error === 'no CIK' ? 'ما لقينا الشركة في SEC.' : r.error ? 'ما لقينا أرقامها في SEC (ما لها بيانات XBRL، أو SEC ما ردّت وقت التحديث)، فما نحكم عليها.' : r.stale ? `آخر إيرادات ربعية لقيناها بأسماء SEC المعتادة من ${esc(r.stale)}${r.newerFiling ? (r.newerFiling.inData ? `، وتقريرها الأحدث (${esc(r.newerFiling.f)} عن ${esc(r.newerFiling.p)}) في بيانات SEC، بس إيراداته بأسماء ما نقرأها` : `، والشركة قدّمت ${esc(r.newerFiling.f)} أحدث عن ${esc(r.newerFiling.p)} ما نشرت SEC أرقامه في بياناتها للحين`) : ''}، فما نحكم من أرقام قديمة.` : 'ما لقينا إيرادات ربعية بالأسماء المعتادة في بياناتها في SEC (غالباً شركة أجنبية تقدم تقرير سنوي، أو تعلن إيراداتها بأسماء خاصة)، فما عندنا أرقام ربعية نحكم منها.'))
  function shBlock(sym) {
    const head = `<h3><span>الشرعية والتطهير <span class="dim">(طريقة الراجحي)</span></span>`
    if (sym.startsWith('TADAWUL:')) {
      const L = SHARIAH?.saudi, ok = saOf(sym), src = L ? ` <small class="dim">المصدر: قائمة الشركات المتوافقة وغير المتوافقة في صفحة الضوابط الشرعية للراجحي المالية (${esc(saQuarter(L.period))})، قرأناها ${esc(L.read)}.</small>` : ''
      if (!L) return `<div class="part sh">${head}<span class="shs dim">ما ينحكم</span></h3><p class="dim">للحين ما عندنا مصدر لقوائم الشركات السعودية يعطي إيراد الفوائد والديون. أول ما نلقى مصدر موثوق تنضاف.</p></div>`
      if (ok === 1) return `<div class="part sh">${head}<span class="shs hi">متوافق (قائمة الراجحي)</span></h3><p>متوافقة في قائمة الراجحي المالية للشركات السعودية عن ${esc(saQuarter(L.period))}. الراجحي ما تنشر نسبة التطهير لكل سهم، فمبلغ التطهير ما ينحسب هنا.${src}</p></div>`
      if (ok === 0) return `<div class="part sh">${head}<span class="shs lo">غير جائز</span></h3><p>غير متوافقة في قائمة الراجحي المالية للشركات السعودية عن ${esc(saQuarter(L.period))} (القائمة ما تذكر السبب).${src}</p></div>`
      return `<div class="part sh">${head}<span class="shs dim">ما ينحكم</span></h3><p class="dim">ما هي في قائمة الراجحي المالية للشركات السعودية عن ${esc(saQuarter(L.period))}.${src}</p></div>`
    }
    const r = shIn(sym)
    if (!r) return ''
    const rul = activityRuling(r, SHARIAH.sic) // plan N1: a company ruled by name shows its own reason
    if (!r.period && activityFromSic(r.sic, SHARIAH.sic, r.cik) === 'fail') return `<div class="part sh">${head}<span class="shs lo">غير جائز</span></h3><p>نشاط الشركة محرم (${rul ? `<bdi dir="ltr">${esc(rul)}</bdi>` : esc(r.sicDescription ?? '')})، فما يجوز بغض النظر عن أرقامها.</p></div>`
    if (!r.period) return `<div class="part sh">${head}<span class="shs dim">ما ينحكم</span></h3><p class="dim">${shNoPeriod(r)}</p></div>`
    const s = shJudge(sym)
    const q = state.quotes[sym]
    const n = s.numbers
    const ok = (x, lim, upper = false) => (x == null ? '<span class="dim">—</span>' : x <= lim + 1e-12 ? '<span class="hi">✓</span>' : upper ? '<span class="dim">؟</span>' : '<span class="lo">✕</span>')
    const d = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })
    const usd = (x, dp = 2) => (x == null ? '—' : `<bdi>$${fmt(x, dp)}</bdi>`)
    const big = (x) => (x == null ? '—' : Math.abs(x) >= 1e9 ? `<bdi>$${fmt(x / 1e9, 2)}</bdi> مليار` : `<bdi>$${fmt(x / 1e6, 1)}</bdi> مليون`)
    const act = { ok: `<span class="hi">✓</span> مباح`, review: `<span class="dim">؟</span> يحتاج مراجعة`, fail: `<span class="lo">✕</span> محرم` }[s.activity] ?? '<span class="dim">—</span>'
    // plan N3 (POST-HOC 2026-12-07): a confirmed minimum of the interest income above 5% decides R3 on its own (engine onFloor)
    const flo = r.illicitFloor > 0 && r.revenue >= 0 && (r.revenue === 0 || r.illicitFloor / r.revenue > 0.05) && !(!r.illicitEstimated && r.illicit >= r.illicitFloor)
    const pps = flo && r.illicitPositive ? null : n.purificationPerShare // the 1-dollar placeholder is no amount to pay
    const per = r.period.annual ? 'السنة' : r.period.months === 6 ? 'النصف السنوي' : 'الربع' // what the statements cover
    // One row per test: its name and limit, the result large on the other side, the figures behind it on a line of their
    // own (2026-11-23: as a table the values were squeezed into a few letters a line on a phone)
    const item = (k, lim, v, det) => `<div class="shi"><div class="shk">${k}${lim ? ` <small class="dim">${lim}</small>` : ''}</div><div class="shx">${v}</div>${det ? `<div class="shd">${det}</div>` : ''}</div>`
    // the debt ratio: both ratios while two readings or the price range disagree; a bound when the price range proved it
    const drText = n.debtRatio == null ? (s.debtRange ? s.debtRange.map((x) => pct(x, 1).replace('+', '')).join(' إلى ') : '—')
      : pct(n.debtRatio, 1).replace('+', '')
    const boundNote = s.bound === 'max' ? `النسبة على ${s.fewShares ? `عدد أسهم أقل من عددها الفعلي (فئات أسهم ثانية أو وحدات، أو تجزئة بعد التقرير)${s.band ? ' وأدنى سعر في 52 أسبوع' : ''}` : s.band ? 'أدنى سعر في 52 أسبوع' : 'حقوق المساهمين (بدون سعر)'}، والفعلية أقل منها أو مثلها · `
      : s.bound === 'min' ? 'النسبة على أعلى سعر في 52 أسبوع، والفعلية أعلى منها أو مثلها · ' : ''
    const rows = [
      item('النشاط', '', act, rul ? `حكمنا على الشركة نفسها: <bdi dir="ltr">${esc(rul)}</bdi> · تصنيفها في SEC: ${esc(r.sicDescription ?? '—')}` : `حسب تصنيف نشاطها في SEC: ${esc(r.sicDescription ?? '—')}`),
      item('الديون الربوية ÷ القيمة السوقية', 'الحد 30٪', `${n.debtRatio == null && s.debtRange ? '<span class="dim">؟</span>' : ok(n.debtRatio, 0.3)} <b class="n">${drText}</b>`,
        `${boundNote}ديون بفائدة ${debtWords(r, s, big)}${leaseWords(r, big)}`),
      item('إيراد الفوائد ÷ الإيرادات', 'الحد 5٪', `${ok(n.illicitShare, 0.05, r.illicitEstimated && !flo)} <b class="n">${n.illicitShare == null ? '—' : pct(n.illicitShare, 2).replace('+', '')}</b>`,
        `${flo ? (r.illicitPositive ? 'فيه إيراد فوائد (بلا مبلغ منشور)' : `${big(r.illicitFloor)} على الأقل`) : illRange(r.illicit, n.illicitShare != null && r.revenue > 0 ? n.illicitShare * r.revenue : null, big)} من ${big(r.revenue)}${!flo && illNote(r) ? ` · <b>${illNote(r)}</b>` : ''}${r.revenueReversal ? ' · إيرادات الربع بالسالب في قوائم الشركة نفسها (رجّعت إيرادات سجلتها قبل)، فما عندها إيرادات في الربع، وأي إيراد فوائد يتجاوز الحد' : r.revenue === 0 && n.illicitShare === Infinity ? ` · ما عندها إيرادات في ${per} (ما في قوائمها سطر إيرادات)، فأي إيراد فوائد يتجاوز الحد` : n.illicitShare > 1 ? (r.revenueTag === 'RevenuesNetOfInterestExpense' ? ' · إيراداتها المنشورة صافية بعد مصروف الفوائد، والفوائد هنا قبله' : ' · إيراداتها صغيرة والفوائد أكبر منها') : ''}`),
      item(`التطهير عن ${per} لكل سهم`, '', `<b class="n">${usd(pps, 4)}</b>${pps != null ? purFloor(s, flo) : ''}`,
        `${pps != null && q?.close > 0 ? `<span class="n">${pct(pps / q.close, 3).replace('+', '')}</span> من سعر السهم` : ''}${pps != null && r.shares > 0 ? purOn(pps * r.shares, r.illicit, big) : ''}${pps == null && r.illicit != null ? purMissing(r) : ''}`),
    ]
    // what the price side of the verdict rests on, and whether TradingView answered
    const tv = state.sh[sym]?.live ? '' : shTry[sym] === 'loading' ? ' نحدّث متوسط السعر من TradingView الحين…' : shTry[sym] === 'failed' ? ' TradingView ما رد الحين، وبنحاول مرة ثانية لما تفتح السهم.' : ''
    const priceNote = s.avgClose ? `متوسط السعر في ${r.period.annual ? 'آخر ثلاثة أشهر من السنة المالية' : per} <span class="n">${usd(s.avgClose)}</span>${s.days ? ` (${s.days} يوم تداول)` : ''}${s.avgSrc === 'bars' ? '، من أسعارنا اليومية المحفوظة' : s.avgSrc === 'db' ? '، محفوظ من زيارة سابقة' : ''}.`
      : s.band ? `ما وصلنا متوسط سعر ${r.period.annual ? 'الربع' : per}، فالحكم على أدنى وأعلى سعر للسهم في 52 أسبوع (<span class="n">${usd(s.band[0])}</span> إلى <span class="n">${usd(s.band[1])}</span>): متوسط ${r.period.annual ? 'الربع' : per} أكيد بينهم.` // (review 2026-12-07: a half-year was called the quarter here too)
      : s.bound === 'max' ? 'ما وصلنا سعر السهم، والحكم ثابت بدونه: ديونها ما تتعدى 30٪ حتى من حقوق المساهمين.' : 'ما وصلنا سعر السهم.'
    const why = s.state === 'غير جائز' ? `ما يجوز: ${s.failed.map((x) => ({ R1: 'النشاط محرم', R2: 'الديون فوق 30٪', R3: 'إيراد الفوائد فوق 5٪' })[x]).join('، ')}.`
      : s.state === 'ما ينحكم' ? `ما نقدر نحكم: ${s.missing.length ? 'ناقصنا ' + s.missing.map((x) => ({ activity: 'تصنيف النشاط', debt: 'رقم الديون', illicitRange: 'إيراد الفوائد الكامل (المؤكد تحت 5٪، وممكن فوائد ثانية داخل الإيرادات أو على قروض توصله فوقها)', illicitBook: 'إيراد الفوائد الفعلي (تقديرنا تحت 5٪، لكن SEC تصنفها شركة مالية، والشركات المالية تعلن فوائدها غالباً بأسماء خاصة ما نقرأها، فما نعتمد التقدير)', debtBound: 'رقم الديون الكامل (المؤكد منها تحت 30٪، وكل الالتزامات ناقص الإيجارات فوقها)', restated: `قوائم معتمدة (الشركة سحبت قوائم هذا الربع بإعلان 8-K بند 4.02 في ${esc(r.nonReliance ?? '')}، وما نشرت المعدّلة للحين)`, debtRange: 'رقم الديون الأكيد (بطريقة تطلع النسبة تحت 30٪ وبطريقة فوقها)', split: 'عدد أسهم يطابق السعر (عدد الأسهم في آخر تقرير ما يطابق قيمتها السوقية اليوم: ممكن تقسيم أسهم بعد التقرير)', marketValue: mvMissing(r), priceBand: 'متوسط سعر الربع (على أدنى سعر في 52 أسبوع الديون فوق 30٪، وعلى أعلى سعر تحتها)', bookEquity: 'حقوق المساهمين', illicit: illNote(r) === 'تقدير' ? 'إيراد الفوائد الفعلي (ما نقدر نقرأه من بيانات SEC، وتقديرنا المتحفظ فوق 5٪)' : illNote(r) ? 'إيراد الفوائد الفعلي (الشركة تعلنه مدموج مع دخل ثاني، والمدموج فوق 5٪)' : 'إيراد الفوائد', revenue: 'الإيرادات' })[x] ?? x).join('، ') + (s.activity === 'review' ? '، ونشاط الشركة يحتاج مراجعة' : '') : 'نشاط الشركة يحتاج مراجعة (فيه احتمال إيراد من نشاط محرم)'}.`
      : s.state === 'حلال (نقي)' ? 'ما عليها ديون ربوية ولا إيراد محرم في القوائم.' : 'جائز، ويلزمك التطهير.'
    return `<div class="part sh">${head}</h3>
      <div class="shv ${SH_CLS[s.state]}"><b class="shs">${esc(s.state)}</b><span>${why}</span></div>
      ${s.state === 'غير جائز' ? '<p class="dim">الراجحي: إذا تغيّر حال سهم عندك، يُباع في أقرب وقت وبحد أقصى 90 يوم من العلم.</p>' : ''}
      <div class="shl">${rows.join('')}</div>
      ${pps != null ? `<label class="shq">كم سهم عندك؟ <input type="number" min="0" step="any" inputmode="decimal" data-shq="${esc(sym)}" data-pps="${pps}" data-floor="${purFloor(s, flo) ? 1 : 0}" data-per="${r.period.annual ? 'هالسنة' : r.period.months === 6 ? 'هالنصف' : 'هالربع'}"> <b class="n" data-sho="${esc(sym)}"></b></label>` : ''}
      <p class="dim">${priceNote}${tv} القوائم: ${r.period.annual ? 'السنة المالية المنتهية' : r.period.months === 6 ? 'النصف السنوي المنتهي' : 'الربع المنتهي'} ${d(r.period.end)} (<bdi>${esc(r.period.form)}</bdi>${r.period.derived ? (r.fx ? '، الربع = الفترة التراكمية ناقص اللي قبلها' : '، الربع الرابع = السنة ناقص 3 أرباع') : ''}، نُشرت ${d(r.period.filed)}).${r.newerFiling ? ` <b>فيه تقرير أحدث (${esc(r.newerFiling.f)} ${d(r.newerFiling.d)}) ما انسحب للحين.</b>` : ''}${fxNote(r, d)}</p>
      <details class="shmore"><summary>الطريقة والتنبيهات</summary>
      <p>الطريقة من ضوابط الراجحي المالية كما في شروط صندوق الراجحي للأسهم العالمية (قرار الهيئة الشرعية 336، تحديث 2025/08/12) وملف «آلية احتساب العنصر المحرم»: الديون الربوية لا تتجاوز 30٪ من متوسط القيمة السوقية للربع (أو القيمة الدفترية إذا كانت أعلى)، والإيراد المحرم لا يتجاوز 5٪ من الإيرادات. التطهير = الإيراد المحرم ÷ عدد أسهم الشركة × أسهمك. صفحة الراجحي لقائمة الأسهم السعودية تذكر 33٪ مع «القيمة المؤسسية»، وننتظر توضيحهم.</p>
      <p>يلزم التطهير من يملك السهم وقت صدور القوائم (ربعية أو سنوية)، وزّعت الشركة أرباح أو لا. اللي باع قبل صدورها ما عليه. المبلغ يُصرف في وجوه الخير، وما ينحسب من الزكاة ولا الضريبة.</p>
      <p>التزامات الإيجار ما تنحسب من الديون، مثل تطبيق الراجحي في قائمته (طيران ناس متوافقة وإيجاراتها 54٪ من قيمتها السوقية). ${flo ? `${r.illicitPositive ? 'تقرير الشركة يقول إنها كسبت فوائد في الربع ولو ما ذكر مبلغها' : `إيراد الفوائد ما يقل عن ${big(r.illicitFloor)}`} (${r.illicitFloorCash ? `الشركة ما تنشر إيراد فوائدها، فحسبنا أقل ما يمكن: أقل رصيد كاش عندها في الربع ${big(r.illicitFloorCash.balance)} × عُشر عائد سندات الشركات <span class="n">${fmt(r.illicitFloorCash.yieldPct, 2)}٪</span> بالسنة؛ هذا قراءتنا مو رقم الشركة` : r.illicitFloorRead ? `قرأناه من تقرير الشركة نفسه: <bdi dir="ltr">${esc(r.illicitFloorRead)}</bdi>` : `رقم الشركة <bdi dir="ltr">${esc(r.illicitFloorTag ?? '')}</bdi>`})، ${r.revenue === 0 ? `والشركة ما عندها إيرادات في ${per}، فأي إيراد فوائد يتجاوز الحد` : 'وهذا وحده فوق 5٪ من الإيرادات'}، فالمنع ثابت ولو ما عرفنا الرقم الكامل.` : r.illicitRead && r.illicitCeil ? `تقرير الشركة ما يفصل إيراد الفوائد عن دخل ثاني، فقرأنا منه حداً أعلى لها (<bdi dir="ltr">${esc(r.illicitRead)}</bdi>): السطر فيه كل فوائدها ومعها دخل ما ينقص (مثل توزيعات أرباح)، وحتى هذا الحد تحت 5٪ من الإيرادات، فالجواز ثابت والتطهير محسوب عليه.` : r.illicitRead ? `إيراد الفوائد قرأناه من تقرير الشركة نفسه (<bdi dir="ltr">${esc(r.illicitRead)}</bdi>)، لأن بياناتها في SEC ما تفصله عن إيرادات ثانية.` : r.illicitEstimated && r.illicitTag ? `رقم الشركة (${esc(r.illicitTag)}) يجمع الفوائد مع إيرادات ثانية، فهو حد أعلى: الجواز يثبت إذا كانت أعلى قراءة للفوائد تحت 5٪، والمنع ما يثبت به إذا كان فوقها.` : r.illicitEstimated ? `ما لقينا رقم الفوائد في بيانات SEC اللي نقرأها، فقدّرناه بالأحوط: أعلى رصيد للكاش والاستثمارات في الربع (ومعها الأصول المتداولة اللي ما نعرف نوعها) × متوسط عائد سندات الشركات الأمريكية <span class="n">${fmt(r.yieldPct, 2)}٪</span>${r.estimate?.loans ? `، و${loanWords(r.estimate)} ${big(r.estimate.loans)} × ${fmt(r.estimate.lendPct, 0)}٪ بالسنة${r.estimate.loansBalance ? ` (أكبر رصيد قروض نقرأه لها في نهاية الربع ${big(r.estimate.loansBalance)}، أصغر من حركتها)` : ''}` : ''}${r.estimate?.published ? `، وما ينزل عن دخل الاستثمار اللي تعلنه ${big(r.estimate.publishedVal)}` : ''}.` : `إيراد الفوائد من قوائم الشركة (${esc(r.illicitTag ?? '')}).`}${r.revenueRead ? ` الإيرادات قرأناها من تقرير الشركة نفسه (<bdi dir="ltr">${esc(r.revenueRead)}</bdi>)، لأنها تسميها باسم خاص فيها.` : ''} الإيراد من أنشطة جانبية محرمة (مثل بيع الخمور) ما ينحسب هنا للحين.</p>
      <p>الراجحي يقول: إذا فيه شركات نقية تكفي الحاجة، يُكتفى بها.</p>
      <p>هذا الفحص يطبّق طريقة منشورة تطبيق آلي، وليس فتوى.</p></details></div>`
  }

  // 7c. Funds (plan part E): each fund's holdings from its SEC N-PORT report, every company screened by Al Rajhi's
  // method from its SEC filings; the fund verdict is the OWNER's rule (non-compliant weight below 5%), labelled as his.
  const FUND_WHY = { R1: 'نشاط محرم', R2: 'الديون فوق 30٪', R3: 'إيراد الفوائد فوق 5٪', activity: 'النشاط يحتاج مراجعة', debt: 'رقم الديون ناقص',
    marketValue: 'القيمة السوقية ناقصة', bookEquity: 'حقوق المساهمين ناقصة', illicit: 'إيراد الفوائد ناقص', revenue: 'الإيرادات ناقصة',
    shares: 'عدد الأسهم ناقص', statements: 'ما لقينا إيرادات ربعية بالأسماء المعتادة في بياناتها في SEC', priceBand: 'قريبة من حد الديون',
    unmatched: 'ما ربطناها بشركة في قائمة SEC الحالية', unreadable: 'ما لقينا أرقامها في SEC', stale: 'آخر إيرادات ربعية لقيناها لها في SEC قديمة',
    illicitHigh: 'تقدير الفوائد فوق 5٪، ورقمها الفعلي ما نقدر نقرأه من بيانات SEC', split: 'تقسيم أسهم قريب يخلي قيمتها السوقية غير أكيدة',
    illicitBound: 'رقم الفوائد المنشور مدموج مع دخل ثاني وفوق 5٪', debtRange: 'بنود الديون تحتمل قراءتين، وحدة تحت 30٪ ووحدة فوقها',
    illicitRange: 'الفوائد المؤكدة تحت 5٪ وممكن تكون فوقها (فوائد داخل الإيرادات أو على قروض)',
    illicitBook: 'SEC تصنفها شركة مالية: ما نعتمد تقدير فوائدها',
    debtBound: 'الديون المؤكدة تحت 30٪، وكل الالتزامات ناقص الإيجارات فوقها',
    restated: 'الشركة سحبت قوائم الربع (8-K بند 4.02) وما نشرت المعدّلة',
    alrajhi: 'غير متوافقة في قائمة الراجحي المالية للشركات السعودية (القائمة ما تذكر السبب)' }
  const KIND_AR = { 'cash-fund': 'صندوق نقدي بفائدة', debt: 'سندات أو قروض بفائدة', derivative: 'مشتقات', other: 'أداة غير السهم العادي', collateral: 'ضمانات إقراض الأسهم' }
  const pc = (x, d = 1) => (Number.isFinite(x) ? `<bdi>${fmt(100 * x, d)}٪</bdi>` : '—')
  const fundWhy = (x) => (x.k !== 'equity' ? KIND_AR[x.k] ?? '' : x.s === 'غير جائز' || x.s === 'ما ينحكم'
    ? [...new Set((x.why ?? []).map((c) => FUND_WHY[c] ?? c))].join('، ') || (x.foreign ? 'شركة أجنبية' : '') : '')
  const fundState = (x) => (x.k === 'equity' ? x.s ?? 'ما ينحكم' : x.k === 'cash-fund' || x.k === 'debt' ? 'غير جائز' : x.k === 'collateral' ? '' : 'ما ينحكم')
  function fundRow(x) {
    const st = fundState(x)
    const why = [fundWhy(x), x.by === 'alrajhi' && x.s !== 'غير جائز' ? `متوافقة في قائمة الراجحي المالية عن ${saQuarter(x.list)}، وما تنشر نسبة تطهير` : '', x.newer ? `فيه تقرير أحدث (لفترة تنتهي ${x.newer}) ما قدرنا نقرأ ربعه` : '', x.est && x.k === 'equity' ? 'فوائد مقدّرة' : '', x.ub && x.k === 'equity' ? 'الفوائد مدموجة مع غيرها' : '',
      x.exact ? 'بمتوسط سعر الربع' : x.k === 'equity' && x.dr != null && (x.s === 'مختلط جائز' || x.why?.includes('R2')) ? 'الديون بسعر التقرير' : ''].filter(Boolean).join(' · ')
    return `<tr><th>${x.cls ?? x.t ? `<b class="n">${esc(x.cls ?? x.t)}</b> ` : ''}<small class="dim">${esc(x.n)}</small>${why ? `<small class="fwhy">${esc(why)}</small>` : ''}</th>
      <td class="n">${pc(x.w, 2)}</td><td>${st ? `<span class="${SH_CLS[st] ?? 'dim'}">${esc(st)}</span>` : ''}</td></tr>`
  }
  // A7 on the viewer's own date in Riyadh (the data may be days old): holdings past the limit are not judged
  const fundOld = (f) => f.old || (Date.parse(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)) - Date.parse(f.as_of)) / 864e5 > FUNDS.maxAgeDays
  // Purification is known only for the part of the fund whose companies' numbers we have (audit 2026-11-22: UMMA showed
  // 0.000% on 0.4% of the fund): the figure is a floor below full coverage, and no figure under half of it.
  const PUR_MIN = 0.5
  const fundPur = (f) => f.purificationCoveredWeight >= 0.995 ? `التطهير عن الربع ${pc(f.purificationPct, 3)} من مبلغك`
    : f.purificationCoveredWeight >= PUR_MIN ? `التطهير عن الربع على الأقل ${pc(f.purificationPct, 3)} من مبلغك (محسوب على ${pc(f.purificationCoveredWeight)} منه)`
    : `التطهير عن الربع ما نقدر نحسبه: عندنا أرقام ${pc(f.purificationCoveredWeight)} من الصندوق بس`
  function fundCard(f) {
    const open = state.fundOpen === f.sym, old = fundOld(f), fst = old ? 'ما ينحكم' : f.state
    const d = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })
    const flags = [old ? `مكوناته أقدم من ${FUNDS.maxAgeDays} يوم` : '', f.collateralWeight > 0.005 ? `يقرض أسهمه (ضمانات ${pc(f.collateralWeight)})` : ''].filter(Boolean)
    const head = `<button type="button" class="fhead" data-fund="${esc(f.sym)}" aria-expanded="${open}"><b class="n">${esc(f.sym)}</b>
      <span class="shs ${SH_CLS[fst] ?? 'dim'}">${esc(fst)}</span>
      <span>غير جائز ${pc(f.badWeight, wd(f))} · ما ينحكم ${pc(f.unknownWeight, wd(f))}</span>
      <span>${fundPur(f)}</span>
      <small class="dim">المكونات بتاريخ ${d(f.as_of)}${flags.length ? ' · ' + flags.join(' · ') : ''}</small></button>`
    if (!open) return `<div class="fcard">${head}</div>`
    const rows = f.rows.filter((x) => x.k !== 'collateral')
    const bad = rows.filter((x) => fundState(x) === 'غير جائز'), unk = rows.filter((x) => fundState(x) === 'ما ينحكم')
    const all = state.fundAll[f.sym] ? rows : rows.slice(0, 30)
    const tbl = (xs) => `<table class="ftbl"><thead><tr><th>الشركة والسبب</th><th>الوزن</th><th>الحكم</th></tr></thead><tbody>${xs.map(fundRow).join('')}</tbody></table>`
    return `<div class="fcard open">${head}
      <p>${fst === 'غير جائز' ? `الأسهم والأدوات غير الجائزة ${pc(f.badWeight)} من الصندوق، وقاعدتك تسمح بأقل من 5٪.`
        : fst === 'ما ينحكم' ? (old ? 'مكوناته المنشورة أقدم من الحد اللي اعتمدته.' : `ما نقدر نحكم: غير الجائز ${pc(f.badWeight, wd(f))} والمجهول ${pc(f.unknownWeight, wd(f))}، ومجموعهم يوصل 5٪ أو أكثر.`)
        : `جائز بقاعدتك: غير الجائز ${pc(f.badWeight, wd(f))} والمجهول ${pc(f.unknownWeight, wd(f))}، أقل من 5٪. يلزمك التطهير.`}</p>
      ${f.purificationCoveredWeight >= PUR_MIN ? `<label class="shq">كم مبلغك في الصندوق؟ <input type="number" min="0" step="any" inputmode="decimal" data-fq="${esc(f.sym)}" data-p="${f.purificationPct}" data-floor="${f.purificationCoveredWeight < 0.995 ? 1 : 0}"> <b class="n" data-fo="${esc(f.sym)}"></b></label>` : ''}
      ${f.purificationCoveredWeight < 0.995 ? `<p class="dim">التطهير محسوب على ${pc(f.purificationCoveredWeight)} من الصندوق، والباقي ما عندنا أرقامه${f.purificationCoveredWeight >= PUR_MIN ? '، فالمبلغ أقل شي عليك' : ''}.</p>` : ''}
      ${f.illicitCoveredWeight > 0 ? `<p class="dim">للاطلاع: إيراد الفوائد في شركاته ${pc(f.illicitLookThrough / f.illicitCoveredWeight, 2)} من إيراداتها (متوسط بأوزانها، تقريبي، على ${pc(f.illicitCoveredWeight)} من الصندوق عرفنا أرقامها). الحكم فوق بقاعدتك.</p>` : ''}
      ${bad.length ? `<h4>غير جائز (${bad.length})</h4>${tbl(bad)}` : ''}
      ${unk.length ? `<details><summary>ما ينحكم (${unk.length})</summary>${tbl(unk)}</details>` : ''}
      <h4>أكبر المكونات</h4>${tbl(all)}
      ${rows.length > all.length ? `<button class="btn" type="button" data-fall="${esc(f.sym)}">اعرض الكل (${rows.length})</button>` : ''}
      <p class="dim">المصدر: تقرير N-PORT المقدم لـSEC بتاريخ ${d(f.filed)}، والمكونات كما في ${d(f.as_of)}.</p></div>`
  }
  function renderFunds() {
    const box = $('fundsView')
    if (!FUNDS) { box.innerHTML = '<p class="dim">بيانات الصناديق ما انبنت للحين.</p>'; return }
    const has = FUNDS.funds.filter((f) => f.rows), rest = FUNDS.funds.filter((f) => !f.rows)
    box.innerHTML = `<h2>الصناديق: الشرعية والتطهير</h2>
      <p class="dim">كل شركة داخل الصندوق نحكم عليها بطريقة الراجحي من قوائمها في SEC. <b>حكم الصندوق بقاعدتك أنت</b>: إذا وزن الأسهم والأدوات غير الجائزة أقل من 5٪، والمجهول معها أقل من 5٪، يصير جائز مع التطهير. الراجحي نفسه يشترط في صناديق المؤشرات إن كل سهم فيها جائز.</p>
      <div class="flist">${has.map(fundCard).join('')}</div>
      ${rest.length ? `<h3>صناديق ما تنطبق عليها الطريقة</h3><ul class="fnone">${rest.map((f) => `<li><b class="n">${esc(f.sym)}</b> · ${esc(f.why ?? (f.err === 'not in SEC fund list' ? 'ما لقينا الصندوق في سجلات SEC' : /^fetch failed/.test(f.err ?? '') ? 'SEC ما ردّت وقت التحديث' : 'ما لقينا تقرير مكوناته في SEC'))}</li>`).join('')}</ul>` : ''}
      <details class="shmore"><summary>الطريقة والتنبيهات</summary>
      <p>المكونات من تقرير الصندوق الربعي لـSEC (N-PORT)، وينشر بعد نهاية الربع بشهرين تقريباً، فالمكونات ممكن تكون أقدم من اليوم بأشهر.</p>
      <p>كل شركة: الديون الربوية (بدون الإيجارات) لا تتجاوز 30٪ من قيمتها السوقية (أو القيمة الدفترية إذا كانت أعلى)، وإيراد الفوائد لا يتجاوز 5٪ (الإيراد من أنشطة جانبية محرمة ما انحسب للحين)، من آخر قوائمها اللي وصلت أرقامها من SEC (وإذا فيه تقرير أحدث ما قدرنا نقرأ ربعه، مكتوب عند الشركة). القيمة السوقية من متوسط سعر ربع الشركة الفعلي من أسعار الإغلاق اليومية مثل ما يشترط الراجحي، إذا عندنا أسعاره. وإذا ما عندنا، من أسعارها في تقارير الصناديق (المؤرخة داخل ربعها إن وجدت)، ولازم الحكم يثبت من 20٪ تحت أقل سعر إلى 25٪ فوق أعلى سعر، وهذا تقريب: الشركة اللي حكمها بهالطريقة مكتوب عندها «الديون بسعر التقرير»، واللي ما يثبت حكمها تطلع «قريبة من حد الديون». وإذا الشركة قسمت أسهمها، نحسب كل سعر على أساس عدد الأسهم الحالي، وإذا ما عرفنا السعر قبل التقسيم أو بعده نحسب على الاثنين.</p>
      <p>إذا بنود الديون في قوائم الشركة ممكن تكون نفس الدين مكتوب مرتين، أو بند ممكن يكون حد برنامج اقتراض مو دين فعلي، نحسب قراءتين: نمنع بالقراءة الأقل ونجيز بالأعلى، وإذا اختلفتا ما نحكم. ونفس الشي في الفوائد: إذا فيه فوائد ممكن تكون داخل الإيرادات (مثل فوائد أموال العملاء أو التمويل)، ما نجيز إلا إذا كانت تحت 5٪ حتى بحسابها.</p>
      <p>الصناديق النقدية والسندات داخل الصندوق تنحسب غير جائزة لأنها بفائدة، والمشتقات وأي أداة غير السهم العادي تنحسب ما ينحكم عليها.</p>
      <p>إذا الصندوق يقرض أسهمه، الضمانات اللي يستلمها ما تنحسب من مكوناته، ونذكر نسبتها لما تتعدى 0.5٪. فوائد السندات والصناديق النقدية اللي يملكها الصندوق نفسه تنحسب في التطهير بعائد أذونات الخزينة لثلاث أشهر، وعائد إقراض الأسهم ما انحسب للحين.</p>
      <p>التطهير عن الربع = مجموع (وزن كل شركة × إيرادها المحرم ÷ قيمتها السوقية). القيمة السوقية هنا على أصغر عدد أسهم في قوائم الشركة، فالمبلغ أحوط (أعلى) من حساب صفحة السهم اللي يقسم على عدد الأسهم وقت صدور القوائم. يلزم من يملك الصندوق وقت صدور قوائم الشركات، ويصرف في وجوه الخير.</p>
      <p>الشركات اللي نشاطها يحتاج مراجعة (مثل التجزئة اللي تبيع منتجات محرمة، والترفيه، والعقار) تطلع «ما ينحكم» لين نراجع تقاريرها السنوية في المرحلة الثانية، إلا إذا فشلت في الديون أو إيراد الفوائد فتطلع «غير جائز».</p>
      <p>الشركات الأجنبية اللي ما لها قوائم مرحلية نحكم عليها من آخر قوائم منشورة (تقريرها السنوي)، والأسهم السعودية من قائمة الراجحي المالية للشركات المتوافقة. اللي ما نلقى لها قوائم نقرأها تبقى «ما ينحكم».</p></details>`
  }
  document.addEventListener('click', (e) => {
    const h = e.target.closest?.('button[data-fund]')
    if (h) { state.fundOpen = state.fundOpen === h.dataset.fund ? null : h.dataset.fund; renderFunds(); return }
    const a = e.target.closest?.('button[data-fall]')
    if (a) { state.fundAll[a.dataset.fall] = true; renderFunds() }
  })
  document.addEventListener('input', (e) => {
    const i = e.target.closest?.('input[data-fq]')
    if (!i) return
    const o = document.querySelector(`[data-fo="${CSS.escape(i.dataset.fq)}"]`)
    const n = Number(i.value), p = Number(i.dataset.p)
    if (o) o.innerHTML = n > 0 && Number.isFinite(p) ? `عليك ${i.dataset.floor === '1' ? 'على الأقل ' : ''}<bdi>${fmt(n * p, 2)}</bdi> عن هالربع` : ''
  })

  // 8. Research status and a note per stock (notes/<sym>, the owner's).
  const NOTE_ST = { idea: 'فكرة', study: 'أدرسه', own: 'عندي', pass: 'تركته' }
  function noteBlock(sym) {
    if (!db) return ''
    const n = state.notes[sym] ?? {}
    return `<div class="part mynote"><h3><span>ملاحظتي</span>${n.at ? `<span class="dim">${new Date(n.at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}</span>` : ''}</h3>
      <div class="seg" role="group" aria-label="وين وصلت فيه">${Object.entries(NOTE_ST).map(([k, v]) => `<button type="button" data-nst="${esc(sym)}|${k}" aria-pressed="${n.status === k}">${v}</button>`).join('')}</div>
      <textarea rows="3" dir="auto" data-note="${esc(sym)}" placeholder="ليش يعجبك أو لا؟ وش تنتظر منه؟">${esc(n.note ?? '')}</textarea>
      <div><button class="btn" type="button" data-nsave="${esc(sym)}">حفظ</button></div></div>`
  }
  async function saveNote(sym, patch) {
    const n = { sym, status: null, note: '', ...(state.notes[sym] ?? {}), ...patch, at: Date.now() }
    state.notes[sym] = n
    redraw(sym); render(new Set([sym]))
    try { await db.doc(`notes/${sym}`).set(n) } catch { notice('ما قدرت أحفظ الملاحظة. جرّب مرة ثانية.', true) }
  }

  // 9. Dividends: yield, payout, the next one, and how many years it has grown.
  function divBlock(sym) {
    const q = state.quotes[sym] || {}
    if (!(q.dividends_yield > 0)) return ''
    const ex = q.dividend_ex_date_upcoming
    const fut = Number.isFinite(ex) && ex > Date.now() / 1000
    const pay = q.dividend_payout_ratio_ttm
    return `<div class="part divs"><h3><span>التوزيعات</span><span class="n">${fmt(q.dividends_yield, 2)}%</span></h3>
      <p>${fut ? `التوزيع الجاي <b class="n">${money(q, q.dividend_amount_upcoming)}</b> للسهم: لازم يكون عندك السهم قبل <b>${dateOf(ex)}</b>، وينصرف ${dateOf(q.dividend_payment_date_upcoming)}.` : 'ما فيه موعد توزيع معلن للحين.'}
      ${Number.isFinite(pay) ? ` يوزّع <b class="n">${fmt(pay, 0)}%</b> من أرباحه${pay > (q.industry === 'Real Estate Investment Trusts' ? 100 : 90) ? ' <b class="lo">(أكثر من أرباحه، ما يدوم إلا بديون أو كاش)</b>' : ''}.` : ''}
      ${q.continuous_dividend_growth > 0 ? ` زاد توزيعه <b class="n">${q.continuous_dividend_growth}</b> سنة ورا بعض.` : ''}</p></div>`
  }

  // 10. An alert at the fair value and adding to a TradingView watchlist: only on a tap, on the viewer's account.
  async function makeAlert(sym) {
    const f = state.fair[sym]?.fair
    if (!(f > 0) || !mcp) return
    const price = +f.toFixed(dp(state.quotes[sym]))
    state.alerts[sym] = { busy: true }
    redraw(sym)
    try {
      const p = await call(T.alert, { symbol: sym, price, condition: 'cross', name: `القيمة العادلة ${sym.split(':')[1]}`.slice(0, 300),
        message: `${sym.split(':')[1]} وصل القيمة العادلة في صفحة تقييم أسهمي (${price}). راجع السهم قبل أي قرار.`, auto_deactivate: true,
        expiration: new Date(Date.now() + 180 * 864e5).toISOString() })
      state.alerts[sym] = { price, id: p?.alert_id ?? p?.id ?? null, at: Date.now() }
      if (db) db.doc(`alerts/${sym}`).set({ sym, ...state.alerts[sym] }).catch(() => {})
    } catch (e) { state.alerts[sym] = { error: explainError(e) } }
    redraw(sym)
  }
  async function loadWatchlists(sym) {
    if (!mcp) return
    state.wl = { loading: true, for: sym }
    redraw(sym)
    try {
      const p = await call(T.lists, {})
      state.wl = { for: sym, lists: (p?.watchlists ?? []).filter((w) => w.type === 'custom' && w.name).map((w) => ({ id: String(w.id), name: w.name })) }
    } catch (e) { state.wl = { for: sym, error: explainError(e) } }
    redraw(sym)
  }
  async function addToWatchlist(sym, id) {
    const w = state.wl?.lists?.find((x) => x.id === id)
    if (!w) return
    state.wl = { ...state.wl, busy: true }
    redraw(sym)
    try { await call(T.addList, { watchlist_id: id, symbols: [sym] }); state.wl = { ...state.wl, busy: false, done: w.name } } catch (e) { state.wl = { ...state.wl, busy: false, error: explainError(e) } }
    redraw(sym)
  }
  function tvBlock(sym) {
    if (!mcp) return ''
    const f = state.fair[sym]?.fair
    const q = state.quotes[sym] || {}
    const a = state.alerts[sym]
    const wl = state.wl?.for === sym ? state.wl : null
    return `<div class="part tv"><h3><span>في TradingView</span></h3>
      <p>${a?.busy ? 'جاري إنشاء التنبيه…' : a?.error ? `<span class="lo">${esc(a.error)}</span>` : a?.price ? `عندك تنبيه لما يوصل السعر <b class="n">${money(q, a.price)}</b> (ينتهي بعد 6 شهور، ومرة وحدة).` : f > 0 && !weakFair(sym) ? `<button class="btn" type="button" data-alert="${esc(sym)}">نبّهني لما يوصل القيمة العادلة (${money(q, f)})</button>` : '<span class="dim">التنبيه للقيمة العادلة يحتاج تقدير مو ضعيف.</span>'}</p>
      <p>${!wl ? `<button class="btn" type="button" data-wl="${esc(sym)}">أضف لقائمة في TradingView</button>` : wl.loading ? 'جاري جلب قوائمك…' : wl.error ? `<span class="lo">${esc(wl.error)}</span>` : wl.done ? `انضاف لقائمة <b>${esc(wl.done)}</b>.` : `<select data-wlpick="${esc(sym)}" aria-label="القائمة"><option value="">اختر القائمة…</option>${wl.lists.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</select>${wl.busy ? ' جاري الإضافة…' : ''}`}</p></div>`
  }

  // 11. Compare 2–4 stocks: picked from their panels, shown above the list.
  function renderCompare() {
    const el = $('cmp')
    if (!el) return
    const c = state.compare.filter((s) => state.quotes[s])
    el.hidden = c.length < 2 || state.market === 'about' || state.market === 'sectors' || state.market === 'funds'
    if (el.hidden) return
    const q = (s) => state.quotes[s] || {}
    const rowsC = [
      ['السعر', (s) => money(q(s), q(s).close)], ['القيمة العادلة', (s) => money(q(s), state.fair[s]?.fair)], ['الفرق', (s) => pct(upside(s))],
      ['الدرجة من 10', (s) => fmt(state.scores[s]?.total, 1)], ...PARTS.map(([k, name]) => [`· ${name}`, (s) => fmt(state.scores[s]?.parts?.[k], 2)]),
      ['الفحوصات من 30', (s) => state.snow[s]?.total ?? '—'], ['تصنيف الأرباح', (s) => state.ehs[s]?.letter ?? '—'],
      ['P/E', (s) => fmt(peNow(s))], ['Fwd P/E', (s) => fmt(q(s).non_gaap_price_to_earnings_per_share_forecast_next_fy)], ['EV/EBITDA', (s) => fmt(q(s).enterprise_value_ebitda_ttm)],
      ['P/S', (s) => (mv(q(s)) > 0 && q(s).total_revenue_ttm > 0 ? fmt(mv(q(s)) / q(s).total_revenue_ttm) : '—')], ['التوزيعات', (s) => (q(s).dividends_yield > 0 ? `${fmt(q(s).dividends_yield, 2)}%` : '—')],
    ]
    el.innerHTML = `<div class="cmphead"><b>مقارنة</b><button class="btn" type="button" data-cmpclear>امسح المقارنة</button></div>
      <div class="cmpsnow">${c.map((s) => `<figure>${state.snow[s] ? snowSvg(state.snow[s], 84, false) : ''}<figcaption class="n">${esc(s.split(':')[1])}</figcaption></figure>`).join('')}</div>
      <div class="cmpwrap"><table class="ptable"><thead><tr><th></th>${c.map((s) => `<th class="n">${esc(s.split(':')[1])} <button class="x" type="button" data-cmpdel="${esc(s)}" aria-label="شيل ${esc(s)} من المقارنة">×</button></th>`).join('')}</tr></thead>
      <tbody>${rowsC.map(([l, f]) => `<tr><th>${l}</th>${c.map((s) => `<td class="n">${f(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  }

  // 12. History: EPS by fiscal year with analysts' forecast, total debt, dividends per share.
  function histBlock(sym) {
    const s = state.scores[sym]
    const q = state.quotes[sym] || {}
    const yrs = (s?.known ?? []).slice(-10)
    if (yrs.length < 3) return ''
    const dpsH = state.cache[sym]?.extra?.dps_common_stock_prim_issue_fy_h ?? []
    const all = s.known
    const rows = yrs.map((f) => ({ label: String(f.year), eps: f.eps, debt: f.debt, dps: dpsH[all.length - 1 - all.indexOf(f)] ?? null }))
    const k = state.eView[sym]?.h ?? 'eps'
    const est = k === 'eps' && Number.isFinite(q.earnings_per_share_forecast_next_fy) ? q.earnings_per_share_forecast_next_fy : null
    const has = (key) => rows.filter((r) => Number.isFinite(r[key])).length >= 3
    const btn = (key, label) => (has(key) ? `<button type="button" data-ev="${esc(sym)}|h|${key}" aria-pressed="${k === key}">${label}</button>` : '')
    return `<div class="part hist"><h3><span>التاريخ</span><span class="dim">آخر ${rows.length} سنين مالية</span></h3>
      <div class="seg">${btn('eps', 'ربح السهم')}${btn('debt', 'الدين')}${btn('dps', 'التوزيع للسهم')}</div>
      ${has(k) ? (() => { const rk = k === 'debt' ? 'rev' : 'eps'; return qChart(rows.map((r) => ({ label: r.label, [rk]: r[k] })), rk, est, null).replace(/aria-label="[^"]*"/, `aria-label="${k === 'eps' ? 'ربح السهم' : k === 'debt' ? 'الدين' : 'التوزيع للسهم'} سنوياً"`) })() : '<p class="dim">ما فيه أرقام كافية.</p>'}
      ${est != null ? `<p class="dim">آخر عمود في الرسم (المخطط): توقع المحللين لربح السهم المعدّل للسنة الجاية (<span class="n">${fmt(est, 2)}</span>)، والأعمدة قبله ربح السهم المخفف المعلن.</p>` : ''}</div>`
  }

  // ---- v31: additions 1–5 of the audit plan (descriptive, from data already fetched; none tested on history)
  const medianOf = (a) => { const x = [...a].sort((p, q) => p - q); const n = x.length; return n ? (n % 2 ? x[(n - 1) / 2] : (x[n / 2 - 1] + x[n / 2]) / 2) : null }
  // 1. Cycle warning, for cyclical sectors (the engine's heavy/cyclical ones and electronic technology: memory,
  // chips): the last twelve months' net margin above twice its median over up to 10 fiscal years (and 5 points
  // above it) and diluted EPS above twice its 5-year average (the audit's MU: EPS 74 against 0.7–11.5). Either
  // alone, in any sector, flagged 97 of 700 (AMZN, CRM, DDOG: margins that grew and stayed).
  const CYCLICAL = new Set([...HEAVY_SECTORS, 'Electronic Technology'])
  function cycleOf(sym) {
    const s = state.scores[sym]
    const q = state.quotes[sym]
    if (!s?.known || !q || !CYCLICAL.has(q.sector)) return null
    const fy = s.known.slice(-10).filter((f) => f.rev > 0 && Number.isFinite(f.ni))
    if (fy.length < 5) return null
    const now = s.f0?.rev > 0 && Number.isFinite(s.f0.ni) ? s.f0.ni / s.f0.rev : null
    const med = medianOf(fy.map((f) => f.ni / f.rev))
    const e5 = s.known.slice(-5).map((f) => f.eps).filter(Number.isFinite)
    const avg5 = e5.length === 5 ? e5.reduce((a, b) => a + b, 0) / 5 : null
    const eps = q.earnings_per_share_diluted_ttm
    const byMargin = now != null && med > 0 && now > 2 * med && now - med > 0.05
    const byEps = avg5 > 0 && eps > 2 * avg5
    if (!byMargin || !byEps) return null
    const pe = state.fair[sym]?.values?.pe
    return { now, med, years: fy.length, avg5, eps, byMargin, byEps, epsAtMed: byMargin && eps > 0 ? (eps * med) / now : null, peAtMed: byMargin && pe > 0 ? (pe * med) / now : null }
  }
  const cycleNote = (sym) => {
    const c = cycleOf(sym)
    const q = state.quotes[sym] || {}
    if (!c) return ''
    const p1 = (x) => pct(x, 1).replace('+', '')
    return `<b>تنبيه الدورة:</b> ${c.byMargin ? `هامش صافي الربح آخر 12 شهر <b class="n">${p1(c.now)}</b> ووسطه في آخر <span class="n">${c.years}</span> سنين مالية <b class="n">${p1(c.med)}</b>` : ''}${c.byMargin && c.byEps ? '، و' : ''}${c.byEps ? `ربح السهم <b class="n">${fmt(c.eps, 2)}</b> أكثر من ضعف متوسط آخر 5 سنين (<span class="n">${fmt(c.avg5, 2)}</span>)` : ''}. القيمة العادلة فوق مبنية على أرباح اليوم${c.epsAtMed ? `؛ على هامشه المعتاد يصير ربح السهم <b class="n">${fmt(c.epsAtMed, 2)}</b>${c.peAtMed ? ` وقيمة P/E مقارنة بتاريخه <b class="n">${fmt(c.peAtMed, dp(q))}</b>` : ''}` : ''}. وصف للأرقام، ما اختبرناه كإشارة.`
  }

  // 2. Track record from the monthly log (fvlog): what the page said each month and the price then.
  const monthNo = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
  const curMonth = () => monthKey(Math.floor(Date.now() / 1000))
  function trackOf(sym) {
    const b = fvlog[bucketOf(sym)] ?? {}
    const k = snapKey(sym)
    return Object.keys(b).filter((m) => /^m\d{4}_\d{2}$/.test(m) && b[m]?.[k]?.fair > 0).sort().map((m) => ({ month: m.slice(1).replace('_', '-'), ...b[m][k] }))
  }
  // A call counts as right when the price moved from where it was toward the fair value we gave (5% band = no call).
  const verdict = (e, now) => (Math.abs(e.fair / e.close - 1) < 0.05 ? null : Math.sign(e.fair - e.close) === Math.sign(now - e.close))
  function trackBlock(sym) {
    const t = trackOf(sym)
    const q = state.quotes[sym] || {}
    if (!t.length) return ''
    const yr = [...t].reverse().find((e) => monthNo(curMonth()) - monthNo(e.month) >= 12)
    const v = yr && q.close > 0 ? verdict(yr, q.close) : null
    const first = t[0].month
    const due = `${MONTHS_AR[(monthNo(first) + 12) % 12]} ${Math.floor((monthNo(first) + 12) / 12)}`
    return `<div class="part track"><h3><span>سجل القيمة العادلة</span><span class="dim">من ${monthAr(first)}</span></h3>
      <p>${yr ? `قبل سنة (${monthAr(yr.month)}) قلنا <b class="n">${fmt(yr.fair, dp(q))}</b> والسعر <b class="n">${fmt(yr.close, dp(q))}</b>؛ اليوم <b class="n">${fmt(q.close, dp(q))}</b>: ${v == null ? 'كان قريب من قيمته، فما فيه حكم' : v ? '<b class="hi">مشى صوب القيمة</b>' : '<b class="lo">مشى عكسها</b>'}.` : `كل شهر تنحفظ أول قيمة عادلة للسهم مع سعره ذاك اليوم. أول مقارنة بعد سنة (${due}).`}</p>
      <ul class="tlog">${t.slice(-6).reverse().map((e) => `<li><span>${monthAr(e.month)}</span><span>قلنا <b class="n">${fmt(e.fair, dp(q))}</b></span><span>السعر <span class="n">${fmt(e.close, dp(q))}</span></span>${e.weak ? '<span class="dim">تقدير ضعيف</span>' : ''}</li>`).join('')}</ul></div>`
  }
  // The list's hit rate once entries a year old exist (under the fair-value section).
  function renderTrackLine() {
    const el = $('trackLine')
    if (!el || !fvReady) return
    let first = null
    let n = 0
    let hit = 0
    for (const b of Object.values(fvlog)) for (const [m, rows] of Object.entries(b)) {
      if (!/^m\d{4}_\d{2}$/.test(m)) continue
      const mk = m.slice(1).replace('_', '-')
      if (!first || mk < first) first = mk
      if (monthNo(curMonth()) - monthNo(mk) !== 12) continue // exactly a year ago: one call per stock
      for (const e of Object.values(rows)) { const q = state.quotes[e.sym]; const v = q?.close > 0 && !e.weak ? verdict(e, q.close) : null; if (v != null) { n += 1; hit += v ? 1 : 0 } }
    }
    el.hidden = !first
    if (!first) return
    el.innerHTML = n >= 20 ? `سجل القيمة العادلة: من القيم اللي قلناها قبل سنة (<span class="n">${n}</span> سهم، بدون الضعيفة)، السعر مشى صوبها في <b class="n">${hit}</b> (<span class="n">${Math.round((100 * hit) / n)}%</span>). نص الأسهم تقريباً بالصدفة.`
      : `سجل القيمة العادلة بدأ ${monthAr(first)}: كل شهر تنحفظ القيمة والسعر، وأول مقارنة بعد سنة.`
  }

  // 3. Reports in the next 14 days among the stocks shown: date, what analysts expect, last surprise.
  function renderSoon(syms) {
    const el = $('soon')
    if (!el) return
    const today = dayNo(Date.now())
    const rows = syms.map((sym) => ({ sym, q: state.quotes[sym] })).filter(({ q }) => Number.isFinite(q?.earnings_release_next_date))
      .map((r) => ({ ...r, d: Math.floor(r.q.earnings_release_next_date / 86400) - today })).filter((r) => r.d >= 0 && r.d <= 14)
      .sort((a, b) => a.d - b.d || (b.q.market_cap_basic ?? 0) - (a.q.market_cap_basic ?? 0))
    el.hidden = !rows.length
    if (!rows.length) return
    $('soonSum').innerHTML = `تقارير الأرباح خلال 14 يوم <span class="n dim">${rows.length}</span>`
    const surp = (x) => (Number.isFinite(x) ? `<span class="${x >= 0 ? 'hi' : 'lo'} n">${pct(x / 100, 0)}</span>` : '—')
    $('soonList').innerHTML = rows.slice(0, 40).map(({ sym, q, d }) => `<li><button class="btn" type="button" data-goto="${esc(sym)}">${esc(sym.split(':')[1])}</button>
      <span>${d === 0 ? 'اليوم' : d === 1 ? 'بكرة' : d === 2 ? 'بعد يومين' : `بعد <span class="n">${d}</span> ${d <= 10 ? 'أيام' : 'يوم'}`} <span class="dim n">${dateOf(q.earnings_release_next_date)}</span></span>
      <span>ربح السهم المتوقع <b class="n">${fmt(q.earnings_per_share_forecast_next_fq, 2)}</b></span>
      <span>الإيراد المتوقع <b class="n">${big(q.revenue_forecast_next_fq).replace(/<[^>]+>/g, '')}</b></span>
      <span>آخر مرة: الربح ${surp(q.eps_surprise_percent_fq)} · الإيراد ${surp(q.revenue_surprise_percent_fq)}</span></li>`).join('') + (rows.length > 40 ? `<li class="dim">و <span class="n">${rows.length - 40}</span> غيرها</li>` : '')
  }

  // 4–5. Where the price sits: its 52-week range, and analysts' targets (low, average, high).
  function rangeBar(lo, hi, marks) {
    const a = Math.min(lo, ...marks.map((m) => m.v))
    const b = Math.max(hi, ...marks.map((m) => m.v))
    const x = (v) => (((v - a) / (b - a || 1)) * 100).toFixed(1)
    return `<div class="rbar" dir="ltr" aria-hidden="true"><span class="span" style="left:${x(lo)}%;width:${(x(hi) - x(lo)).toFixed(1)}%"></span>${marks.map((m) => `<i class="${m.cls}" style="left:${x(m.v)}%"></i>`).join('')}</div>`
  }
  function rangeBlock(sym) {
    const q = state.quotes[sym] || {}
    if (!(q.close > 0)) return ''
    const out = []
    const [lo, hi] = [q.price_52_week_low, q.price_52_week_high]
    if (lo > 0 && hi > 0) out.push(`<h4>مدى 52 أسبوع</h4>${rangeBar(lo, hi, [{ v: q.close, cls: 'px' }])}<p class="ends n" dir="ltr"><span>${money(q, lo)}</span><span>${money(q, hi)}</span></p>
      <p>السعر <b class="n">${pct(q.close / hi - 1)}</b> عن أعلى سعر بسنة، و <b class="n">${pct(q.close / lo - 1)}</b> عن أدناه.</p>`)
    const [tl, tm, th] = [q.price_target_low, q.price_target_1y, q.price_target_high]
    if (tl > 0 && th > 0 && tm > 0) out.push(`<h4>هدف المحللين${q.recommendation_total > 0 ? ` <span class="dim">(<span class="n">${q.recommendation_total}</span> ${q.recommendation_total >= 3 && q.recommendation_total <= 10 ? 'محللين' : 'محلل'})</span>` : ''}</h4>${rangeBar(tl, th, [{ v: tm, cls: 'mean' }, { v: q.close, cls: 'px' }])}<p class="ends n" dir="ltr"><span>${money(q, tl)}</span><span>${money(q, th)}</span></p>
      <p>أقل هدف <b class="n">${money(q, tl)}</b>، متوسطهم <b class="n">${money(q, tm)}</b> (<span class="n">${pct(tm / q.close - 1)}</span> عن السعر)، وأعلى هدف <b class="n">${money(q, th)}</b>. مرجع، مو قيمة عادلة.</p>`)
    return out.length ? `<div class="part range"><h3><span>السعر بين حدوده</span><span class="dim"><i class="key px"></i> السعر${tm > 0 ? ' <i class="key mean"></i> متوسط الهدف' : ''}</span></h3>${out.join('')}</div>` : ''
  }

  function fairBlock(sym) {
    const f = state.fair[sym]
    const q = state.quotes[sym] || {}
    if (!f) return '<div class="part"><h3><span>القيمة العادلة</span><span class="n dim">—</span></h3><p>ما تكفي البيانات لحسابها.</p></div>'
    const rows = METHODS.map((m, i) => {
      const w = f.weights[i]
      const v = f.values[m]
      if (!(w > 0) && !(v > 0)) return ''
      if (m === 'dcf' && q.sector === 'Finance' && !(w > 0)) return '' // a bank's FCF moves with deposits (GS: $13,117 against $891)
      if (m === 'dcf' && f.profile === 'Heavy / cyclical' && !(w > 0)) return '' // audit 2.2: no weight, and one cycle year carried for ten
      if (m === 'pbj' && f.reit) return ''
      if (m === 'pb' && !(v > 0)) return `<div class="off"><span>${METHOD_NAMES[m]}</span><b>ما فيه تاريخ للقيمة الدفترية</b></div>`
      const gone = f.dropped?.includes(m)
      const used = w > 0 && v > 0 && !gone
      const pe = m === 'peg' && f.lynchPE ? ` <small class="dim">= مكرر <span class="n">${fmt(f.lynchPE, 1)}</span></small>` : '' // audit 2: why the rule is low
      return `<div class="${used ? '' : 'off'}"><span>${METHOD_NAMES[m]}${pe}${w > 0 ? ` · ${Math.round(w * 100)}%` : ''}${gone ? ' · انشالت' : ''}</span><b class="n">${v > 0 ? fmt(v, dp(q)) : '—'}</b></div>`
    }).join('')
    const pre = f.profile === 'Pre-revenue'
    const d = f.dcf
    const capped = (f.capped ?? []).filter((m) => f.weights[METHODS.indexOf(m)] > 0) // only methods this profile weights
    const noQ = !state.scores[sym]?.period && state.scores[sym]?.f0?.year
    const notes = [
      cycleNote(sym),
      f.profile === 'Unprofitable growth' ? `${f.values.dcf > 0 ? 'الشركة تخسر (ربح السهم سالب)، فـ DCF العادي يبان للمقارنة بدون وزن، والقيمة العادلة' : 'DCF العادي (على التدفق النقدي) ما ينحسب لأن تدفقها سالب، فالقيمة العادلة'} فوق من طريقة وحدة: P/S مقارنة بتاريخ السهم، وتقيس وش دفع السوق قبل.${state.rdcf[sym] && !state.rdcf[sym].why ? ' تحت: DCF على إيراداتها للمقارنة.' : ''}` : '',
      f.light ? `${f.reit ? 'صندوق عقاري' : 'شركة مالية خفيفة الأصول (تمويل، وساطة، إدارة أصول)'}: بـ EV/EBITDA (نص الوزن) و P/S ومتوسط ربح 5 سنين، بدل مكرر الربح وحده. دراسة 18: كذا كانت القيمة أقرب للسعر بعد سنة في 13 من 14 سنة (الخطأ الوسيط 0.229 بدل 0.271).${f.reit ? ' وبدون P/B من العائد على حقوق المساهمين: العائد بعد الاستهلاك ما يمثل دخل الصندوق.' : ''}` : '',
      d?.g1 != null ? `DCF: نمو أول سنة <b class="n">${pct(d.g1)}</b> (توقع المحللين لإيرادات السنة المالية مقارنة بآخر 12 شهر، بالسنة)، ${d.G < Math.min(d.g1, 0.25) - 1e-9 ? `وبعدها من <b class="n">${pct(d.G)}</b> (نمو إيراداتها آخر 3 سنين) ` : ''}يهدأ لين 2.5% بالسنة العاشرة، ومعدل خصم <b class="n">${pct(d.r, 1).replace('+', '')}</b>${d.beta != null ? ` (حسب بيتا <span class="n">${fmt(d.beta, 2)}</span>)` : ''}.` : '',
      f.values.ev > 0 ? 'EV هنا = القيمة السوقية + الدين (بدون خصم الكاش).' : '',
      capped.length ? `${capped.map((m) => METHOD_NAMES[m]).join('، ')}: السعر اليوم فوق 100 ضعف الربح أو EBITDA، فما انحسبت.` : '',
      f.dropped?.length ? `${f.dropped.map((m) => `${METHOD_NAMES[m]} (${f.values[m] > f.med ? 'أكثر من 3 أضعافه' : 'أقل من ثلثه'})`).join(' و')}: بعيدة عن الوسيط الموزون لطرق السهم (<b class="n">${fmt(f.med, dp(q))}</b>)، فانشالت من المتوسط. دراسة 16: كذا صارت القيمة أقرب للسعر بعد سنة في 12 من 14 سنة.` : '',
      noQ ? `الأرقام من سنة <span class="n">${noQ}</span> المالية: ما عندنا أرباع محفوظة لهالسهم للحين، وتنجاب بالتحديث الجاي.` : '',
      weakFair(sym) ? `<b>تقدير ضعيف:</b> ${weakFair(sym)}.` : '',
      Number.isFinite(q.price_target_1y) ? `للمقارنة: متوسط هدف المحللين <b class="n">${fmt(q.price_target_1y, dp(q))}</b>.` : '',
    ].filter(Boolean)
    return `<div class="part fv" style="grid-column:1/-1">
      <h3><span>${pre ? 'أرضية الكاش' : 'القيمة العادلة'} · ${f.reit ? 'صندوق عقاري (ريت)' : f.light ? 'مالية خفيفة الأصول' : esc(PROFILE_AR[f.profile] || f.profile)}</span><span class="n ${weakFair(sym) ? 'dim' : ''}">${f.fair ? money(q, f.fair) : '—'} <span class="${upside(sym) == null ? 'dim' : upside(sym) >= 0 ? 'hi' : 'lo'}">${pct(upside(sym))}</span></span></h3>
      <p>${pre ? 'الشركة بدون إيرادات، فما فيه قيمة عادلة. الرقم هو الكاش الصافي للسهم: أرضية، مو هدف.' : `أقل وأعلى تقييم: <b class="n">${fmt(f.low, dp(q))} – ${fmt(f.high, dp(q))}</b>، والسعر <b class="n">${fmt(q.close, dp(q))}</b> (تغطية البيانات <b class="n">${Math.round(f.coverage * 100)}%</b>).`}</p>
      ${pre ? '' : `<details data-k="fvhow"${state.ctxOpen.has('fvhow') ? ' open' : ''}><summary>كيف ينحسب؟</summary><p class="dim">متوسط موزون للطرق المناسبة لنوع الشركة. الطرق اللي بدون بيانات تنشال وتتوزع أوزانها على الباقي، ولما يكون فيه 3 طرق أو أكثر، اللي تقييمها أكثر من 3 أضعاف وسيطها الموزون أو أقل من ثلثه تنشال بعد.</p></details>`}
      ${notes.length ? `<p class="dim">${notes.join(' ')}</p>` : ''}
      <div class="fair-list">${rows}</div>
      ${rdcfBlock(sym)}
    </div>`
  }

  // The digits isolated as LTR, the unit word left in the RTL sentence.
  const big = (x) => (!Number.isFinite(x) ? '—' : Math.abs(x) >= 1e12 ? `<span class="n">${fmt(x / 1e12, 2)}</span> ترليون` : Math.abs(x) >= 1e9 ? `<span class="n">${fmt(x / 1e9, 1)}</span> مليار` : Math.abs(x) >= 5e5 ? `<span class="n">${fmt(x / 1e6, 0)}</span> مليون` : `<span class="n">${fmt(x / 1e6, 2)}</span> مليون`)

  // Revenue DCF for a loss-maker (engine/rdcf.js), US listings only (US rates): the default value,
  // the margin and growth the price implies, and a margin × growth grid. Histories come from the
  // saved fiscal years (newest first, as TradingView's *_fy_h).
  function rdcfFor(sym, funds) {
    const q = state.quotes[sym]
    const qq = { ...q, total_revenue_fy_h: funds.map((f) => f.rev).reverse(), net_income_fy_h: funds.map((f) => f.ni).reverse() }
    const o = { shares: allShares(q), peers: PEERS }
    const d = rdcf(qq, o)
    if (d.why) return d
    const m = impliedInput(qq, 'm', -0.1, 0.6, o)
    const tooHigh = m == null && rdcf(qq, { ...o, m: 0.6 }).raw < q.close
    const ms = [d.m, 0.1, 0.15, 0.2].filter((x, i, a) => a.findIndex((y) => Math.abs(y - x) < 0.01) === i).sort((a, b) => a - b)
    const gs = [d.G, 0.15, 0.3, 0.45].filter((x, i, a) => a.findIndex((y) => Math.abs(y - x) < 0.01) === i).sort((a, b) => a - b)
    return { ...d, implied: m, tooHigh, impliedG: tooHigh ? impliedInput(qq, 'G', 0.025, 1.5, o) : null, ms, gs,
      grid: ms.map((mm) => gs.map((G) => rdcf(qq, { ...o, m: mm, G }).raw)),
      gm5: Math.max(...funds.slice(-5).map((f) => (f.gp != null && f.rev > 0 ? f.gp / f.rev : -Infinity))) } // best gross margin, 5 years
  }
  function rdcfBlock(sym) {
    const d = state.rdcf[sym]
    if (!d) return ''
    const q = state.quotes[sym] || {}
    if (d.why) return `<div class="rdcf"><h4>DCF على الإيرادات</h4><p class="dim">ما ينحسب: ${esc(d.why)}</p></div>`
    const peer = d.mFrom.from === 'industry' ? `وسط الشركات الرابحة اللي إيرادها فوق مليار في صناعتها (${esc(nameAr(d.mFrom.key))}، <span class="n">${d.mFrom.n}</span> ${d.mFrom.n <= 10 ? 'شركات' : 'شركة'})`
      : d.mFrom.from === 'sector' ? `وسط الشركات الرابحة الكبيرة في قطاعها (${esc(nameAr(d.mFrom.key))})` : 'افتراضي'
    const mWord = d.mFrom.from === 'industry' ? 'صناعتها' : d.mFrom.from === 'sector' ? 'قطاعها' : 'الافتراضي'
    const mAt = d.mFrom.from === 'industry' ? 'وبهامش صناعتها' : d.mFrom.from === 'sector' ? 'وبهامش قطاعها' : 'وبالهامش الافتراضي'
    const fromAn = d.growthFrom === 'analysts'
    const head = d.raw < 0 ? `<b class="lo">أقل من صفر</b>: بهذا الهامش أرباحها ما تغطي الحرق والديون` : `<span class="n"><b>${money(q, d.value)}</b> <span class="${d.value >= q.close ? 'hi' : 'lo'}">${pct(d.value / q.close - 1)}</span></span>`
    const implied = d.implied != null ? `السعر اليوم <b class="n">${money(q, q.close)}</b> يفترض إنها توصل لهامش تشغيلي <b class="n">${pct(d.implied, 1).replace('+', '')}</b> (${mWord}: <span class="n">${pct(d.m, 1).replace('+', '')}</span>).`
      : d.tooHigh ? `حتى هامش 60% ما يبرر السعر اليوم${d.impliedG != null ? `. ${mAt} (<span class="n">${pct(d.m, 1).replace('+', '')}</span>) السعر يفترض نمو إيرادات <b class="n">${pct(d.impliedG, 0).replace('+', '')}</b> بالسنة لين السنة الخامسة` : ''}.` : 'السعر أقل من القيمة حتى بهامش سالب.'
    const cell = (v) => `<td class="n ${v > q.close ? 'hi' : ''}">${v > 0 ? fmt(v, dp(q)) : '<span class="dim">0</span>'}</td>`
    const grid = `<div class="gridwrap"><table class="ptable"><thead><tr><th>الهامش ↓ · النمو ←</th>${d.gs.map((g) => `<th class="n">${pct(g, Math.abs(g * 100 - Math.round(g * 100)) > 1e-6 ? 1 : 0).replace('+', '')}${Math.abs(g - d.G) < 1e-9 ? '*' : ''}</th>`).join('')}</tr></thead><tbody>
      ${d.ms.map((m, i) => `<tr><th class="n">${pct(m, 1).replace('+', '')}${Math.abs(m - d.m) < 1e-9 ? '*' : ''}</th>${d.grid[i].map(cell).join('')}</tr>`).join('')}</tbody></table></div>`
    const share = d.dilution == null ? '' : d.dilution < 0.01 ? ' (أقل من 1% من قيمتها السوقية)' : ` (<b class="n">${pct(d.dilution, 0).replace('+', '')}</b> من قيمتها السوقية)`
    const flags = [
      // A real burner must raise the money; a company with positive free cash flow only dips in the model.
      d.gap > 0 && d.runway != null && Number.isFinite(d.runway) ? `قبل ما يصير تدفقها النقدي موجب تحتاج تجمع حوالي <b>${big(d.gap)}</b>${share} من أسهم جديدة أو ديون${d.dilution > 0.5 ? '، فالقيمة هنا حد أعلى' : ''}.`
        : d.gap > 0 && d.runway != null ? `بهذي الافتراضات (الربح التشغيلي المحاسبي واستثمار النمو) الكاش يخلص وينقصها حوالي <b>${big(d.gap)}</b> قبل ما يرجع يرتفع.` : '',
      `احتمال تفلس قبل ما تربح: <b class="n">${pct(d.pFail, 0).replace('+', '')}</b> (${d.runway == null ? 'رصيد الكاش غير معروف' : Number.isFinite(d.runway) ? `الكاش يكفيها <span class="n">${fmt(d.runway, 1)}</span> سنة` : 'ما تحرق كاش'}).`,
    ].filter(Boolean)
    return `<div class="rdcf"><h4>DCF على الإيرادات <span class="dim">(للمقارنة، ما يدخل في القيمة العادلة)</span></h4>
      <p>بهامش تشغيلي <b class="n">${pct(d.m, 1).replace('+', '')}</b>، ${peer}${Number.isFinite(d.gm5) && d.m > d.gm5 ? `، وهذا أعلى من أعلى هامش ربح إجمالي حققته آخر 5 سنين (<span class="n">${pct(d.gm5, 0).replace('+', '')}</span>)، فالقيمة متفائلة` : ''}: ${head}.</p>
      <p>${implied}</p>
      ${grid}
      <p class="dim">قيمة السهم حسب هامش التشغيل اللي توصل له (الصفوف) ونمو الإيرادات من السنة الثانية للخامسة (الأعمدة). * = الافتراض الأساسي (النمو من ${fromAn ? 'توقع المحللين' : `نمو إيراداتها آخر 3 سنين، ${q.revenue_forecast_next_fy > 0 ? 'توقع المحللين فوق 10 أضعاف إيراداتها فما اعتمدناه' : 'ما فيه توقع للمحللين'}`}، بين 2.5% و30%). الأخضر فوق سعر اليوم.</p>
      <p class="dim">${flags.join(' ')}</p>
      <details data-k="rdcf"${state.ctxOpen.has('rdcf') ? ' open' : ''}><summary>كيف ينحسب؟</summary><p class="dim">نتوقع إيرادات الشركة 10 سنين: ${fromAn ? 'السنة الحالية من توقعات المحللين، بعدها نموهم' : 'السنة الحالية بنمو إيراداتها آخر 3 سنين، بعدها نفس النمو'} (بين 2.5% و30%) لين السنة الخامسة، ثم يهدأ لين 2.5%. كل إيرادات جديدة تربح بهامش الشركات الرابحة الكبيرة في صناعتها، وخسارة اليوم تنكمش لين تختفي خلال 7 سنين. نخصم الاستثمار اللي يحتاجه النمو (كل 1.5 دولار إيرادات إضافية تحتاج دولار) والضريبة بعد ما تخلص الخسائر المرحّلة، ونرجّع كل هذا لليوم بعائد مطلوب بين 9% و13% حسب تذبذب السهم (بيتا)، ينزل لين 8.7% بالسنة العاشرة. بعدين نطرح الديون ونضيف الكاش، ونحسب احتمال إن الشركة تفلس قبل ما تربح. طريقة Damodaran للشركات الصغيرة اللي تخسر. ما اختبرناها على أسعار سابقة، فخذها كمرجع: أهم رقم فيها الهامش اللي يفترضه السعر.</p></details>
    </div>`
  }

  function projBlock(sym) {
    const p = state.proj[sym]
    if (!p) return ''
    const q = state.quotes[sym] || {}
    const cur = q.currency === 'SAR' ? 'ريال' : q.currency === 'USD' ? 'دولار' : esc(q.currency ?? '')
    const y0 = new Date().getFullYear()
    let body
    if (p.kind === 'pre') {
      const cash = state.fair[sym]?.values?.cash
      body = `<p>الشركة بدون إيرادات كافية نرسم لها مسار سعر (إيراداتها <b>${big(p.rev)}</b> ${cur}). بدل التخمين: عشان سعرها اليوم يكون منطقي، تحتاج إيرادات سنوية حوالي <b>${big(p.revNeeded)}</b> ${cur} بعد 5 سنوات${p.rev > 0 ? ` (<b class="n">${fmt(p.revNeeded / p.rev, 0)}×</b> إيرادات اليوم)` : ''}.</p>
        <p class="dim">الحسبة: القيمة السوقية اليوم تكبر 9% سنوياً (العائد اللي تطلبه) لـ 5 سنوات، وتقسم على 3 (شركة ناضجة: مكرر ربح 20 × هامش ربح 15%).${cash ? ` الكاش الصافي للسهم اليوم: <b class="n">${fmt(cash, dp(q))}</b>.` : ''}</p>`
    } else {
      const cell = (x, cls = '') => `<td class="n ${cls}">${x}</td>`
      const row = (label, xs, f = (x) => fmt(x, dp(q)), cls = () => '') => `<tr><th>${label}</th>${xs.map((x) => cell(f(x), cls(x))).join('')}</tr>`
      const fy = (x) => fmt(x, x >= 10 ? 0 : dp(q)) // audit 3.7: no cents on a five-year scenario
      const years = p.rows.map((r) => `<tr><th class="n">${y0 + r.t}</th>${cell(fy(r.bear))}${cell(fy(r.base))}${cell(fy(r.bull))}</tr>`).join('')
      const multName = (b) => (b === 'pe' ? 'P/E' : 'P/S')
      body = `<table class="ptable"><thead><tr><th></th><th>متشائم</th><th>أساسي</th><th>متفائل</th></tr></thead><tbody>
          <tr class="now"><th>اليوم</th>${cell(fmt(p.price, dp(q))).repeat(3)}</tr>${years}
          <tr class="sum"><th>العائد سنوياً</th>${p.yearly.map((x) => cell(pct(x, 1), x >= 0 ? 'hi' : 'lo')).join('')}</tr>
          ${row('كم يسوى سعر ' + (y0 + 5) + ' بفلوس اليوم', p.today)}
          <tr class="grp"><th colspan="4">الافتراضات</th></tr>
          ${row('نمو الإيرادات أول سنة', p.growth, ([a]) => pct(a))}
          ${row('نمو الإيرادات السنة الخامسة', p.growth, ([, b]) => pct(b))}
          ${p.margin ? row('هامش صافي الربح', p.margin, (x) => pct(x, 1)) : ''}
          ${row('المكرر بالسنة الخامسة', p.exitMult.map((x, i) => [x, p.basis[i]]), ([x, b]) => `${multName(b)} ${fmt(x, 1)}`)}
        </tbody></table>
        <p>النمو الأساسي من ${p.growthFrom === 'analysts' ? 'توقع المحللين لإيرادات السنة الجاية' : `نمو الإيرادات ${gYears(sym)}`}، ويهدأ تدريجياً. ${p.margin ? 'الهامش: أقل ومتوسط وأعلى هامش في آخر 3 سنوات.' : 'الشركة ما تربح، فالسعر = الإيرادات للسهم × مكرر الإيرادات.'} المكرر يتحرك من مكرر اليوم إلى ${p.own == null ? `مكرر عام (<b class="n">${fmt(p.normal, 1)}</b>) لأن تاريخ السهم ما يكفي` : p.own > p.normal ? `متوسط السهم آخر 5 سنوات (<b class="n">${fmt(p.own, 1)}</b>، حدّيناه بـ <b class="n">${fmt(p.normal, 1)}</b> لأن النمو يهدأ مع الوقت)` : p.own < p.normal ? `<b class="n">${fmt(p.normal, 1)}</b> (متوسط السهم <b class="n">${fmt(p.own, 1)}</b> أقل من الحد الأدنى)` : `متوسط السهم نفسه آخر 5 سنوات (<b class="n">${fmt(p.normal, 1)}</b>)`} × 0.75 / 1 / 1.25.${p.basis.includes('ps') && p.margin ? ' السيناريو اللي هامشه صفر أو سالب مسعّر على الإيرادات.' : ''}</p>
        <p class="dim">"قيمتها اليوم" = سعر ${y0 + 5} مخصوم 9% سنوياً: لو أعلى من سعر اليوم، السيناريو يعطي أكثر من 9% بالسنة. عدد الأسهم ثابت (ما حسبنا إعادة الشراء ولا الإصدار)، والتوزيعات مو داخلة.${p.kind === 'sales' && q.free_cash_flow_ttm < 0 ? ' <b>انتبه:</b> الشركة تحرق كاش، والسيناريو ما يحسب الأسهم الجديدة اللي غالباً بتصدرها لتمويل الحرق، فممكن يطلع أعلى من الواقع.' : ''}</p>`
    }
    return `<details class="part proj" style="grid-column:1/-1"${state.projOpen ? ' open' : ''}><summary><span>توقع السعر لـ 5 سنوات</span><span class="dim">اضغط للعرض</span></summary>
      ${body}
      <p class="dim">سيناريوهات من الافتراضات المكتوبة، مو توقع مجرّب: ما اختبرناها على الماضي. الشركات الدورية (رقائق، سلع، بتروكيماويات) يطلع المدى عندها واسع لأن هامشها يتقلب.</p>
    </details>`
  }

  // The stock's P/E against its US industry's (or sector's) aggregate P/E today, from SECTOR_PE.
  function industryTile(sym) {
    const q = state.quotes[sym]
    if (!SECTOR_PE || sym.startsWith('TADAWUL:') || !q) return []
    const g = SECTOR_PE.groups.find((x) => x.kind === 'industry' && x.key === q.industry) ?? SECTOR_PE.groups.find((x) => x.kind === 'sector' && x.key === q.sector)
    const at = g ? g.pe.findLastIndex((v) => v != null) : -1
    const now = g?.pe[at]
    const pe = peNow(sym)
    if (!(now > 0)) return []
    const d = pe > 0 ? pe / now - 1 : null
    return [[`P/E مقارنة ب${g.kind === 'industry' ? 'صناعته' : 'قطاعه'}`, `${fmt(pe)} · ${fmt(now)}`,
      `مكرر السهم ${fmt(pe)} ومكرر ${g.kind === 'industry' ? 'صناعته' : 'قطاعه'} (${nameAr(g.key)}) في ${monthAr(SECTOR_PE.months[at])} ${fmt(now)}: قيمة شركاتها الأمريكية السوقية كلها ÷ أرباحها. ${d == null ? 'السهم ما يربح.' : `السهم ${d >= 0 ? 'أغلى' : 'أرخص'} من ${g.kind === 'industry' ? 'صناعته' : 'قطاعه'} بـ ${pct(Math.abs(d)).replace('+', '')}.`} وسط تاريخ ${g.kind === 'industry' ? 'الصناعة' : 'القطاع'} من ${SECTOR_PE.first.slice(0, 4)}: ${fmt(g.p50)}. ضعفه: الشركات داخل الصناعة تختلف بنموها.`]]
  }
  // Months of cash left for a company burning it: cash and short-term investments ÷ the last 12
  // months' negative free cash flow per month.
  function runwayTile(q) {
    if (!(q.free_cash_flow_ttm < 0) || !(q.cash_n_short_term_invest_fq > 0) || q.sector === 'Finance') return []
    const m = q.cash_n_short_term_invest_fq / (-q.free_cash_flow_ttm / 12)
    const n = Math.round(m)
    return [['الكاش يكفي', m >= 120 ? 'أكثر من 10 سنين' : n < 1 ? 'أقل من شهر' : n === 1 ? 'شهر' : n === 2 ? 'شهرين' : `${n} ${n <= 10 ? 'أشهر' : 'شهر'}`, `الكاش والاستثمارات القصيرة (${big(q.cash_n_short_term_invest_fq).replace(/<[^>]+>/g, '')}) ÷ الكاش اللي تحرقه بالشهر على آخر 12 شهر. لو قليل، الشركة غالباً بتصدر أسهم أو تقترض قريب. ضعفه: الحرق يتغير، وما يحسب خطوط الائتمان.`]]
  }

  // ---------------------------------------------------------------- snowflake and earnings card (redesign, progress/REDESIGN-PLAN.md)
  const AXIS_AR = { value: 'القيمة', future: 'النمو المتوقع', past: 'الأداء السابق', health: 'الصحة المالية', dividend: 'التوزيعات' }
  const AXIS_SHORT = { value: 'القيمة', future: 'المستقبل', past: 'الماضي', health: 'الصحة', dividend: 'التوزيعات' }
  // SWS draws value at the top, then future, past, health and dividend clockwise.
  const AXIS_ANGLE = { value: -90, future: -18, past: 54, health: 126, dividend: 198 }

  /** The snowflake as SVG: five axes scored 0–6, a smooth closed shape, coloured red (0/30) to green (30/30). */
  function snowSvg(sn, size = 200, labels = true) {
    const c = size / 2
    const R = size * (labels ? 0.34 : 0.46)
    const pts = SNOW_AXES.map((a) => {
      const r = R * (0.14 + 0.86 * sn.axes[a].score / 6)
      const t = (AXIS_ANGLE[a] * Math.PI) / 180
      return [c + r * Math.cos(t), c + r * Math.sin(t)]
    })
    // Closed Catmull-Rom curve through the five points, as cubic Béziers.
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
    for (let i = 0; i < 5; i += 1) {
      const [p0, p1, p2, p3] = [pts[(i + 4) % 5], pts[i], pts[(i + 1) % 5], pts[(i + 2) % 5]]
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
      d += ` C${c1.map((x) => x.toFixed(1)).join(',')} ${c2.map((x) => x.toFixed(1)).join(',')} ${p2.map((x) => x.toFixed(1)).join(',')}`
    }
    const rings = [1, 2 / 3, 1 / 3].map((k) => `<circle cx="${c}" cy="${c}" r="${(R * k).toFixed(1)}" fill="none" stroke="var(--ring)" stroke-width="${labels ? 4 : 2}"/>`).join('')
    const spokes = SNOW_AXES.map((a) => { const t = (AXIS_ANGLE[a] * Math.PI) / 180; return `<line x1="${c}" y1="${c}" x2="${(c + R * Math.cos(t)).toFixed(1)}" y2="${(c + R * Math.sin(t)).toFixed(1)}" stroke="var(--ring)" stroke-width="1"/>` }).join('')
    const text = labels ? SNOW_AXES.map((a) => { const t = (AXIS_ANGLE[a] * Math.PI) / 180; const rr = R + size * 0.1; return `<text x="${(c + rr * Math.cos(t)).toFixed(1)}" y="${(c + rr * Math.sin(t) + 4).toFixed(1)}" text-anchor="middle" class="snow-l">${AXIS_SHORT[a]} <tspan class="n">${sn.axes[a].score}</tspan></text>` }).join('') : ''
    return `<svg class="snow" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="الخماسية: ${SNOW_AXES.map((a) => `${AXIS_AR[a]} ${sn.axes[a].score} من 6`).join('، ')}">${rings}${spokes}<path d="${d}" fill="${snowColor(sn.total)}" fill-opacity="0.88" stroke="${snowColor(sn.total)}" stroke-width="1.5"/>${text}</svg>`
  }

  // One line per check: a coloured lead-in, then what was measured. SWS's wording, our numbers.
  function checkLine(id, c, q, b) {
    const ind = b?.industries?.[q.industry] ?? b?.sectors?.[q.sector] ?? {}
    const v = c.value
    const P = (x, d = 1) => (Number.isFinite(x) ? `<b class="n">${fmt(x * 100, d)}%</b>` : '—')
    const X = (x, d = 1) => (Number.isFinite(x) ? `<b class="n">${fmt(x, d)}</b>` : '—')
    const T = {
      V1: ['أقل من القيمة العادلة بـ 20%', `السعر ${Number.isFinite(v) ? `${v < 0 ? 'أقل' : 'أعلى'} من قيمتنا العادلة بـ ${P(Math.abs(v))}` : 'بدون قيمة عادلة'}.`],
      V2: ['أقل من القيمة العادلة بـ 40%', `الشرط: السعر أقل من القيمة العادلة بـ 40% أو أكثر.`],
      V3: ['مكرر الربح مقابل السوق', `مكرره ${X(v)} ومتوسط السوق ${X(b?.pe)}.`],
      V4: ['مكرر الربح مقابل القطاع', `مكرره ${X(v)} ومتوسط قطاعه ${X(ind.pe)}.`],
      V5: ['PEG بين 0 و1', `PEG على طريقة Simply Wall St (مكرر آخر 12 شهر ÷ نمو السنة الجاية المتوقع): ${X(v, 2)}. يختلف عن عمود PEG في القائمة (المكرر المتوقع ÷ نمو ربح السهم).`],
      V6: ['P/B مقابل القطاع', `السعر ÷ القيمة الدفترية ${X(v, 2)} ومتوسط قطاعه ${X(ind.pb, 2)}.`],
      F1: ['النمو أعلى من العائد الآمن', `نمو الربح المتوقع ${P(v)} والعائد الآمن ${P(b?.savings)}.`],
      F2: ['نمو الربح مقابل السوق', `نمو الربح المتوقع ${P(v)} والسوق ${P(b?.eg)}.`],
      F3: ['نمو الإيراد مقابل السوق', `نمو الإيراد المتوقع ${P(v)} والسوق ${P(b?.rg)}.`],
      F4: ['نمو ربح عالي (فوق 20%)', `نمو الربح المتوقع ${P(v)} للسنة الجاية.`],
      F5: ['نمو إيراد عالي (فوق 20%)', `نمو الإيراد المتوقع ${P(v)} للسنة الجاية.`],
      F6: ['عائد مستقبلي على حقوق المساهمين فوق 20%', `ربح السهم المتوقع ÷ القيمة الدفترية: ${P(v)}.`],
      P1: ['نمو الربح مقابل القطاع', `نمو ربح السهم آخر 12 شهر ${P(v)} ووسيط قطاعه ${P(ind.eg1)}.`],
      P2: ['الربح أعلى من قبل 5 سنين', `ربح السهم تغيّر ${P(v)} عن 5 سنين قبل.`],
      P3: ['نمو متسارع', `نمو آخر سنة أعلى من متوسط 5 سنين (${P(v)} سنوياً).`],
      P4: ['عائد على حقوق المساهمين فوق 20%', `العائد ${X(v)}%.`],
      P5: ['العائد على رأس المال يتحسن', `EBITDA ÷ الأصول اليوم ${P(v)}، مقارنة بقبل 3 سنين.`],
      P6: ['العائد على الأصول مقابل القطاع', `العائد ${X(v)}% ووسيط قطاعه ${X(ind.roa)}%.`],
      H1: ['الأصول القصيرة تغطي الالتزامات القصيرة', `النسبة ${X(v, 2)}×.`],
      H2: ['الأصول القصيرة تغطي الالتزامات الطويلة', `النسبة ${X(v, 2)}×.`],
      H3: ['الدين ما زاد عن 5 سنين', `الدين ÷ الأصول اليوم ${P(v)} مقارنة بقبل 5 سنين.`],
      H4: ['مستوى الدين (صافي الدين ÷ حقوق المساهمين تحت 40%)', `النسبة ${P(v)}.`],
      H5: q.free_cash_flow_ttm < 0 ? ['الكاش يكفي سنة على الحرق الحالي', `يكفي ${X(v)} سنة.`] : ['التدفق التشغيلي يغطي الدين', `التدفق التشغيلي ÷ الدين ${P(v)} (المطلوب فوق 20%).`],
      H6: q.free_cash_flow_ttm < 0 ? ['الكاش يكفي سنة لو زاد الحرق بنفس اتجاهه', `يكفي ${X(v)} سنة.`] : ['الأرباح تغطي الفوائد 5 مرات', `التغطية ${X(v)}×.`],
      B1: ['الرافعة (الأصول ÷ حقوق المساهمين تحت 20)', `${X(v)}×.`],
      B2: ['تغطية القروض المتعثرة', 'TradingView ما يعطي بيانات القروض.'], B3: ['نسبة القروض المتعثرة', 'TradingView ما يعطي بيانات القروض.'],
      B4: ['التمويل من الودائع', 'TradingView ما يعطي بيانات الودائع.'], B5: ['القروض ÷ الأصول', 'TradingView ما يعطي بيانات القروض.'], B6: ['القروض ÷ الودائع', 'TradingView ما يعطي بيانات القروض والودائع.'],
      D1: ['توزيعات ملحوظة', `العائد ${X(v, 2)}% وأقل ربع في السوق ${X(b?.yP25, 2)}%.`],
      D2: ['توزيعات عالية', `العائد ${X(v, 2)}% وأعلى ربع في السوق ${X(b?.yP75, 2)}%.`],
      D3: ['توزيعات مستقرة', 'تدفع من 10 سنين بدون نزول أكثر من 10% بأي سنة.'],
      D4: ['توزيعات تنمو', `التوزيع اليوم مقارنة بقبل 10 سنين${Number.isFinite(v) ? `: ${P(v)}` : ''}.`],
      D5: ['الأرباح تغطي التوزيعات', `نسبة التوزيع ${X(v, 0)}% (الحد ${q.industry === 'Real Estate Investment Trusts' ? 100 : 90}%).`],
      D6: ['التوزيعات الجاية مغطاة', `نسبة التوزيع على ربح السنة الجاية ${X(v, 0)}%.`],
    }[id] ?? [id, '']
    const icon = c.status === 'pass' ? '<i class="ck ok" aria-label="ناجح">✓</i>' : c.status === 'fail' ? '<i class="ck no" aria-label="ساقط">✕</i>' : '<i class="ck na" aria-label="ما فيه بيانات">!</i>'
    const body = c.status === 'na' && !/^B[2-6]$/.test(id) ? 'ما فيه بيانات كافية.' : T[1]
    return `<li class="${c.status}">${icon}<span><b class="lead">${T[0]}:</b> ${body}${c.approx ? ' <small class="dim">(تقريبي)</small>' : ''}</span></li>`
  }

  function snowBlock(sym) {
    const sn = state.snow[sym]
    const q = state.quotes[sym] || {}
    if (!sn) return ''
    const b = BENCH?.[sym.startsWith('TADAWUL:') ? 'sa' : 'us']
    const e = state.ehs[sym]
    const all = SNOW_AXES.flatMap((a) => sn.axes[a].checks)
    const good = all.filter((c) => c.status === 'pass' && ['F4', 'F2', 'P2', 'V1', 'D3', 'H4'].includes(c.id)).slice(0, 3)
    const bad = all.filter((c) => c.status === 'fail' && ['H4', 'H6', 'D5', 'H5', 'F1', 'P3'].includes(c.id) && !(c.id.startsWith('D') && !(q.dividends_yield > 0))).slice(0, 3)
    const g = (x) => (Number.isFinite(x) ? pct(x / 100, 0) : '—')
    const stat = (k, v, sub = '') => `<div class="st"><span>${k}</span><b class="n">${v}</b>${sub ? `<small class="n">${sub}</small>` : ''}</div>`
    const letter = e?.letter ?? '—'
    return `<div class="part snowcard" style="grid-column:1/-1">
      <div class="snowfig">${snowSvg(sn)}<p class="dim">نجح في <b class="n">${sn.total}</b> من 30 فحص${SNOW_AXES.some((a) => sn.axes[a].judged < 6) ? ` (<b class="n">${30 - SNOW_AXES.reduce((s, a) => s + sn.axes[a].judged, 0)}</b> بدون بيانات)` : ''}</p></div>
      <div class="snowside">
        ${Number.isFinite(q.close) ? '' : `<p class="notice bad">ما وصلت بيانات هذا السهم من TradingView (${esc(state.errors[sym] ?? 'ما رد على الطلب')})، فالأرقام والفحوصات تحت ناقصة وما تعتبر تقييم.</p>`}
        <div class="ehs"><span class="grade g-${letter}" title="تصنيف الأرباح (طريقة Earnings Hub): 5 مقاييس، كل واحد 0–3 حسب ربعه بين ${sym.startsWith('TADAWUL:') ? 'أسهم تاسي' : 'أسهم S&P 500'}">${letter}</span>
          <div><b>تصنيف الأرباح</b> <span class="n dim">${e ? `${e.total}/15` : ''}</span>
          <div class="chips">${e ? EHS_METRICS.map((m) => `<span class="chip ${e.parts[m.key].value == null ? 'pna' : `p${e.parts[m.key].points}`}" title="${e.parts[m.key].value == null ? 'ما فيه بيانات، وتنحسب 0 في المجموع زي ما تحسبها Earnings Hub · ' : ''}${m.key === 'revG' ? 'نمو الإيراد' : m.key === 'epsG' ? 'نمو ربح السهم' : m.key === 'pe' ? 'مكرر الربح' : m.key === 'fpe' ? 'المكرر المتوقع' : 'السعر ÷ الإيرادات'}: ${e.parts[m.key].points} من 3">${m.key === 'revG' ? 'الإيراد' : m.key === 'epsG' ? 'الربح' : m.key === 'pe' ? 'P/E' : m.key === 'fpe' ? 'Fwd P/E' : 'P/S'} ${'●'.repeat(e.parts[m.key].points)}${'○'.repeat(3 - e.parts[m.key].points)}</span>`).join('') : ''}</div></div></div>
        <div class="stats">
          ${stat('القيمة السوقية', big(mv(q)).replace(/<[^>]+>/g, ''))}
          ${stat('P/E', fmt(peNow(sym)))}
          ${stat('Fwd P/E', fmt(q.non_gaap_price_to_earnings_per_share_forecast_next_fy))}
          ${stat('P/S', mv(q) > 0 && q.total_revenue_ttm > 0 ? fmt(mv(q) / q.total_revenue_ttm) : '—')}
          ${stat('الإيرادات (12 شهر)', big(q.total_revenue_ttm).replace(/<[^>]+>/g, ''), g(q.total_revenue_yoy_growth_ttm))}
          ${stat('ربح السهم (12 شهر)', fmt(q.earnings_per_share_diluted_ttm, 2), g(q.earnings_per_share_diluted_yoy_growth_ttm))}
        </div>
        <div class="rr"><div><h4>المكافآت</h4>${good.length ? `<ul class="checks">${good.map((c) => checkLine(c.id, c, q, b)).join('')}</ul>` : '<p class="dim">ما فيه مكافآت بارزة من الفحوصات.</p>'}</div>
          <div><h4>المخاطر</h4>${bad.length ? `<ul class="checks">${bad.map((c) => checkLine(c.id, c, q, b)).join('')}</ul>` : '<p class="dim">ما طلعت مخاطر من فحوصاتنا.</p>'}</div></div>
      </div>
      <details class="axes" data-k="axes"><summary>الفحوصات الـ 30 بالتفصيل</summary>
        <div class="axgrid">${SNOW_AXES.map((a) => `<section><h4>${AXIS_AR[a]} <span class="n dim">${sn.axes[a].score}/${sn.axes[a].judged}</span></h4><ul class="checks">${sn.axes[a].checks.map((c) => checkLine(c.id, c, q, b)).join('')}</ul></section>`).join('')}</div>
        ${b && BENCH.asOf ? `<p class="dim">متوسطات السوق والصناعة اللي نقارن فيها محسوبة في ${monthAr(BENCH.asOf.slice(0, 7))}، ما تتحدث كل يوم.</p>` : ''}
        <p class="dim">الفحوصات من نموذج Simply Wall St المنشور (رخصة CC BY-NC-SA 4.0) على بيانات TradingView، والدرجة من شرح Earnings Hub. "تقريبي" يعني بياناتنا أقل من بياناتهم (مثلاً توقع سنة وحدة بدل 3). ما اختبرناها على تاريخ أسهمنا: وصف، مو إشارة شراء.</p>
      </details>
    </div>`
  }

  // Quarterly revenue, net income and EPS, oldest first: the h/ doc's 32 quarters when loaded (labelled by
  // the calendar quarter each period ends in), else the saved q/ doc's 16 with TradingView's own labels.
  function quarters(sym) {
    const h = state.hist[sym]?.h
    if (h?.total_revenue_fq_h?.length && Number.isFinite(h.fiscal_period_end_fq)) {
      const end = new Date(h.fiscal_period_end_fq * 1000)
      return h.total_revenue_fq_h.map((rev, i) => {
        const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 3 * i, 15))
        return { label: `Q${Math.floor(d.getUTCMonth() / 3) + 1} ’${String(d.getUTCFullYear()).slice(2)}`, rev, ni: h.net_income_fq_h?.[i] ?? null, eps: h.earnings_per_share_diluted_fq_h?.[i] ?? null }
      }).reverse()
    }
    const fq = state.quarters[sym]?.fq
    if (!fq?.labels?.length) return []
    const v = (k, i) => (Number.isFinite(fq.series?.[k]?.[i]?.value) ? fq.series[k][i].value : null)
    return fq.labels.map((l, i) => ({ label: l.replace(/^Q(\d) 20(\d\d)$/, 'Q$1 ’$2'), rev: v('revenue', i), ni: v('net_income', i), eps: v('eps', i) }))
  }

  /** Bars for one series (actuals, the next quarter's estimate hatched), drawn to one scale. */
  // v30 (audit 3.3): the earnings charts are drawn at the panel's width (a fixed 720 viewBox shrank its axis text
  // to 4.8 px on a phone), and the quarter labels keep at least 56 px apart.
  // read once and after a resize: reading it while a panel is being built forced a layout of the whole list
  let cw = null
  addEventListener('resize', () => { cw = null }, { passive: true })
  const chartW = () => (cw ??= Math.round(Math.min(720, Math.max(300, (document.querySelector('.wrap')?.clientWidth ?? 720) - 64))))
  function qChart(rows, key, est, cur) {
    const W = chartW()
    const H = 210
    const pad = { l: 8, r: 58, t: 14, b: 26 }
    const vals = rows.map((r) => r[key])
    const all = [...vals, est].filter(Number.isFinite)
    if (all.length < 2) return '<p class="dim">ما فيه أرقام ربعية كافية.</p>'
    const hi = Math.max(0, ...all)
    const lo = Math.min(0, ...all)
    const n = rows.length + (Number.isFinite(est) ? 1 : 0)
    const bw = (W - pad.l - pad.r) / n
    const y = (v) => pad.t + ((hi - v) / (hi - lo || 1)) * (H - pad.t - pad.b)
    const fmtV = (v) => { if (key === 'eps') return fmt(v, 2); const a = Math.abs(v); return a >= 1e12 ? `${fmt(v / 1e12, 2)}T` : a >= 1e9 ? `${fmt(v / 1e9, 1)}B` : a >= 1e6 ? `${fmt(v / 1e6, 0)}M` : fmt(v, 0) }
    const bar = (v, i, cls) => (Number.isFinite(v) ? `<rect x="${(pad.l + i * bw + bw * 0.15).toFixed(1)}" y="${Math.min(y(v), y(0)).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(1, Math.abs(y(v) - y(0))).toFixed(1)}" class="${cls}${v < 0 ? ' neg' : ''}"><title>${esc(rows[i]?.label ?? 'الربع الجاي (توقع)')}: ${fmtV(v)}</title></rect>` : '')
    const ticks = [hi, (hi + lo) / 2, lo].map((t) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="grid"/><text x="${W - pad.r + 6}" y="${(y(t) + 4).toFixed(1)}" class="axis">${fmtV(t)}</text>`).join('')
    // v35: a phone has no hover, so each column is a tap target that writes its value under the chart, and the
    // same numbers sit in a table below (the owner could not read a single bar's value)
    const cells = [...rows.map((r) => [r.label, r[key]]), ...(Number.isFinite(est) ? [['التوقع', est]] : [])]
    const hits = cells.map(([l, v], i) => (Number.isFinite(v) ? `<rect class="hit${i === rows.length - 1 ? ' sel' : ''}" x="${(pad.l + i * bw).toFixed(1)}" y="${pad.t}" width="${bw.toFixed(1)}" height="${H - pad.t - pad.b}" data-v="${esc(l)}: ${fmtV(v)}"/>` : '')).join('')
    const lastV = rows.at(-1)?.[key]
    const under = `<p class="qread"><b class="n">${Number.isFinite(lastV) ? `${esc(rows.at(-1).label)}: ${fmtV(lastV)}` : ''}</b><span class="dim">اضغط أي عمود يطلع رقمه</span></p>
      <details class="qnums" data-k="qnums"><summary>الأرقام كلها</summary><table class="ptable"><tbody>${[...cells].reverse().map(([l, v]) => (Number.isFinite(v) ? `<tr><th class="n">${esc(l)}</th><td class="n">${fmtV(v)}</td></tr>` : '')).join('')}</tbody></table></details>`
    const stride = 4 * Math.max(1, Math.ceil(56 / (4 * bw)))
    const labels = rows.map((r, i) => ((rows.length - 1 - i) % stride === 0 ? `<text x="${(pad.l + i * bw + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="axis">${esc(r.label)}</text>` : '')).join('')
    return `<svg class="qchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${key === 'rev' ? 'الإيرادات' : key === 'eps' ? 'ربح السهم' : 'صافي الربح'} ربعياً" dir="ltr">
      <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--soft)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--accent)" stroke-width="2"/></pattern></defs>
      ${ticks}${rows.map((r, i) => bar(r[key], i, 'act')).join('')}${Number.isFinite(est) ? bar(est, rows.length, 'est') : ''}
      ${Number.isFinite(cur) ? `<line x1="${(pad.l + (rows.length - 1) * bw + bw * 0.1).toFixed(1)}" x2="${(pad.l + rows.length * bw - bw * 0.1).toFixed(1)}" y1="${y(cur).toFixed(1)}" y2="${y(cur).toFixed(1)}" class="estmark"><title>المتوقع للربع الأخير: ${fmtV(cur)}</title></line>` : ''}
      ${labels}<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="zero"/>${hits}</svg>${under}`
  }

  // Net margin per quarter and over the last twelve months: rising or falling?
  function marginView(rows) {
    const m = rows.map((r) => (r.rev > 0 && Number.isFinite(r.ni) ? r.ni / r.rev : null))
    const ttm = (end) => { const w = rows.slice(end - 3, end + 1); return w.length === 4 && w.every((r) => r.rev > 0 && Number.isFinite(r.ni)) ? w.reduce((a, r) => a + r.ni, 0) / w.reduce((a, r) => a + r.rev, 0) : null }
    const last = rows.length - 1
    const now = ttm(last)
    const yr = ttm(last - 4)
    const y3 = ttm(last - 12)
    if (now == null) return ''
    const W = chartW()
    const H = 90
    const pts = m.map((v, i) => (Number.isFinite(v) ? [8 + (i / Math.max(1, rows.length - 1)) * (W - 86), v] : null))
    const vs = pts.filter(Boolean).map((p) => p[1])
    const hi = Math.max(...vs)
    const lo = Math.min(0, ...vs)
    const y = (v) => 8 + ((hi - v) / (hi - lo || 1)) * (H - 16)
    const path = pts.filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${y(p[1]).toFixed(1)}`).join('')
    const dir = yr == null ? '' : now > yr + 0.005 ? '<b class="hi">يرتفع</b>' : now < yr - 0.005 ? '<b class="lo">ينزل</b>' : '<b>ثابت تقريباً</b>'
    return `<div class="margin"><h4>هامش صافي الربح</h4>
      <p>آخر 12 شهر <b class="n">${pct(now, 1).replace('+', '')}</b>${yr != null ? `، وقبل سنة <b class="n">${pct(yr, 1).replace('+', '')}</b>: ${dir}` : ''}${y3 != null ? `. قبل 3 سنين <b class="n">${pct(y3, 1).replace('+', '')}</b>` : ''}.</p>
      <svg class="qchart" viewBox="0 0 ${W} ${H}" dir="ltr" role="img" aria-label="هامش صافي الربح ربعياً"><line x1="8" x2="${W - 58}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="zero"/><path d="${path}" class="mline"/>${pts.map((p, i) => (p ? `<circle cx="${p[0].toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${i === last ? 4 : 2.2}" class="mdot"><title>${esc(rows[i].label)}: ${pct(p[1], 1).replace('+', '')}</title></circle>` : '')).join('')}<text x="${W - 70}" y="${(y(m[last] ?? now) + 4).toFixed(1)}" class="axis">${pct(m[last] ?? now, 1).replace('+', '')}</text>${pts.map((p, i) => (p ? `<rect class="hit${i === last ? ' sel' : ''}" x="${(p[0] - (W - 86) / Math.max(1, rows.length - 1) / 2).toFixed(1)}" y="0" width="${((W - 86) / Math.max(1, rows.length - 1)).toFixed(1)}" height="${H}" data-v="${esc(rows[i].label)}: ${pct(p[1], 1).replace('+', '')}"/>` : '')).join('')}</svg>
      <p class="qread"><b class="n">${pts[last] ? `${esc(rows[last].label)}: ${pct(pts[last][1], 1).replace('+', '')}` : ''}</b><span class="dim">اضغط أي نقطة يطلع رقمها</span></p></div>`
  }

  // The company's own outlook, from the summary of its last earnings call (Quartr, through TradingView),
  // saved in g/<sym> and asked again only after a newer report.
  const GUIDE_V = 2 // bump when the summary parser changes
  async function loadGuide(sym) {
    if (!mcp || state.guide[sym]?.loading) return
    if (!(sym in state.guide) && db) {
      const snap = await db.doc(`g/${sym}`).get().catch(() => null)
      // POST-HOC (2026-11-10, audit 1.10): saved summaries carry the parser's version (v); one parsed by an
      // older parser is read again once instead of being shown for ever.
      if (snap?.exists && snap.data().v === GUIDE_V) state.guide[sym] = snap.data()
    }
    const g = state.guide[sym]
    const rep = state.quotes[sym]?.earnings_release_date
    // POST-HOC (2026-11-10, audit 1.9): asked again at most every 20 hours (checkedAt, saved, also for "no summary"):
    // it was 2 calls on every open while the newest summary was older than the last report.
    if (recent(g?.checkedAt, RETRY_MS)) return
    if (g && !g.error && !(Number.isFinite(rep) && rep > (g.reported ?? 0) + 86400)) return
    if (g?.error && Date.now() - (g.at ?? 0) < 6e5) return
    state.guide[sym] = { ...(g ?? {}), loading: true }
    try {
      const list = await call(T.docs, { symbol: sym, category: 'transcripts', event: 'earning', limit: 1 })
      const item = list?.items?.[0]
      const view = item?.views?.find((v) => v.type === 'summary')
      if (!view) throw { code: 'no_doc' }
      const doc = await call(T.docView, { view_id: view.id })
      const kids = doc?.astDescription?.children ?? []
      const text = (n) => (typeof n === 'string' ? n : (n?.children ?? []).map(text).join(''))
      const at = kids.findIndex((k) => /outlook|guidance/i.test(text(k)) && text(k).length < 60)
      const list2 = at >= 0 ? kids.slice(at + 1).find((k) => (k.children ?? []).some((c) => c.type === 'list')) : null
      const bullets = list2 ? list2.children.filter((c) => c.type === 'list').flatMap((l) => l.children.map(text)).filter(Boolean).slice(0, 6) : []
      state.guide[sym] = { sym, title: item.title ?? '', reported: item.reported ?? null, bullets, fetchedAt: Date.now(), checkedAt: Date.now(), v: GUIDE_V }
      await save(`g/${sym}`, state.guide[sym])
    } catch (e) {
      state.guide[sym] = { ...(g ?? {}), sym, error: e?.code === 'no_doc' ? 'ما لقينا ملخص مكالمة أرباح لهالسهم.' : explainError(e), at: Date.now() }
      if (e?.code === 'no_doc') { state.guide[sym].checkedAt = Date.now(); save(`g/${sym}`, { sym, checkedAt: Date.now(), v: GUIDE_V, ...(g?.bullets ? {} : { error: state.guide[sym].error }) }) }
    }
    if (state.open === sym) redraw(sym)
  }

  // POST-HOC (2026-11-10, audit 1.7): an actual on another basis than the estimate (banks and Saudi names report
  // gross interest income, analysts forecast net revenue: JPM "51.2B expected, 76.8B actual, −2.1%"; EPS bars are
  // GAAP, the estimates adjusted: RIVN −0.63 vs −0.48) is told by TradingView's own surprise %. When
  // actual ÷ estimate − 1 is more than 2 points from it, the card shows the actual on the estimate's basis
  // (estimate × (1 + surprise)) and the chart drops that metric's estimate bar and mark.
  const sameBasis = (est, act, surp) => !(Number.isFinite(est) && Number.isFinite(act) && Number.isFinite(surp) && est !== 0) || Math.abs((act / est - 1) * 100 * Math.sign(est) - surp) <= 2
  function earnBlock(sym) {
    const q = state.quotes[sym] || {}
    const revOk = sameBasis(q.revenue_forecast_fq, q.total_revenue_fq, q.revenue_surprise_percent_fq)
    const lastEps = quarters(sym).at(-1)?.eps
    const epsOk = sameBasis(q.earnings_per_share_forecast_fq, q.earnings_per_share_fq, q.eps_surprise_percent_fq) && !(Number.isFinite(lastEps) && Number.isFinite(q.earnings_per_share_fq) && Math.abs(lastEps - q.earnings_per_share_fq) > 0.02 * Math.max(0.05, Math.abs(q.earnings_per_share_fq)))
    const revAct = revOk ? q.total_revenue_fq : q.revenue_forecast_fq * (1 + q.revenue_surprise_percent_fq / 100)
    if (!Number.isFinite(q.earnings_per_share_fq) && !Number.isFinite(q.earnings_release_next_date) && quarters(sym).length < 4) return ''
    const when = (t) => (t === 1 ? 'بعد الإغلاق' : t === -1 ? 'قبل الافتتاح' : '')
    const day = (ts) => (Number.isFinite(ts) ? new Date(ts * 1000).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '—')
    const days = Number.isFinite(q.earnings_release_next_date) ? Math.floor(q.earnings_release_next_date / 86400) - dayNo(Date.now()) : null // audit 1.10: the chip's day, not UTC's
    const beat = (x) => (Number.isFinite(x) ? `<b class="n ${x >= 0 ? 'hi' : 'lo'}">${pct(x / 100, 1)}</b>` : '—')
    const log = Object.values(state.elog[sym]?.q ?? {})
    const beats = log.filter((r) => Number.isFinite(r.revSurp))
    return `<div class="part earn" style="grid-column:1/-1"><h3><span>الأرباح</span></h3>
      <div class="ecards">
        ${days != null && days >= 0 ? `<div class="ecard next"><h4>التقرير الجاي ${days === 0 ? 'اليوم' : days === 1 ? 'بكرة' : days === 2 ? 'بعد يومين' : `بعد <span class="n">${days}</span> ${days <= 10 ? 'أيام' : 'يوم'}`}</h4><p>${day(q.earnings_release_next_date)} ${when(q.earnings_release_next_time)}</p>
          <div class="pair"><div><span>الإيراد المتوقع</span><b class="n">${big(q.revenue_forecast_next_fq).replace(/<[^>]+>/g, '')}</b></div><div><span>ربح السهم المتوقع</span><b class="n">${fmt(q.earnings_per_share_forecast_next_fq, 2)}</b></div></div></div>` : ''}
        ${Number.isFinite(q.earnings_per_share_fq) ? `<div class="ecard last ${!Number.isFinite(q.eps_surprise_percent_fq) && !Number.isFinite(q.revenue_surprise_percent_fq) ? '' : (q.eps_surprise_percent_fq ?? 0) >= 0 && (q.revenue_surprise_percent_fq ?? 0) >= 0 ? 'pos' : 'neg'}"><h4>آخر ربع</h4><p>${day(q.earnings_release_date)} ${when(q.earnings_release_time)}</p>
          <table class="ptable"><thead><tr><th></th><th>المتوقع</th><th>الفعلي</th><th>الفرق</th></tr></thead><tbody>
            <tr><th>الإيراد</th><td class="n">${big(q.revenue_forecast_fq).replace(/<[^>]+>/g, '')}</td><td class="n"${revOk ? '' : ' title="الإيراد المعلن على أساس ثاني (إجمالي دخل الفوائد مثلاً)، فهذا الفعلي على أساس توقع المحللين"'}>${big(revAct).replace(/<[^>]+>/g, '')}${revOk ? '' : '*'}</td><td>${beat(q.revenue_surprise_percent_fq)}</td></tr>
            <tr><th>ربح السهم</th><td class="n">${fmt(q.earnings_per_share_forecast_fq, 2)}</td><td class="n">${fmt(q.earnings_per_share_fq, 2)}</td><td>${beat(q.eps_surprise_percent_fq)}</td></tr>
          </tbody></table></div>` : ''}
      </div>
      ${(() => {
        const rows = quarters(sym)
        if (rows.length < 4) return ''
        const v = state.eView[sym] ?? { m: 'rev', n: 16 }
        const shown = rows.slice(-v.n)
        const est = v.m === 'rev' ? (revOk ? q.revenue_forecast_next_fq : null) : v.m === 'eps' ? (epsOk ? q.earnings_per_share_forecast_next_fq : null) : null
        const cur = v.m === 'rev' ? (revOk ? q.revenue_forecast_fq : null) : v.m === 'eps' ? (epsOk ? q.earnings_per_share_forecast_fq : null) : null
        const btn = (k, val, label) => `<button type="button" data-ev="${esc(sym)}|${k}|${val}" aria-pressed="${String(v[k]) === String(val)}">${label}</button>`
        return `<div class="qhead"><div class="seg">${btn('m', 'rev', 'الإيرادات')}${btn('m', 'ni', 'صافي الربح')}${btn('m', 'eps', 'ربح السهم')}</div><div class="seg">${btn('n', 16, '4 سنين')}${rows.length > 16 ? btn('n', 32, '8 سنين') : ''}</div></div>
          ${qChart(shown, v.m, est, cur)}
          <p class="dim legend-q"><i class="lg act"></i> الفعلي ${est != null ? '<i class="lg est"></i> توقع الربع الجاي' : ''} ${cur != null ? '<i class="lg mk"></i> المتوقع للربع الأخير' : ''}</p>
          ${(v.m === 'rev' && !revOk) || (v.m === 'eps' && !epsOk) ? '<p class="dim">توقعات المحللين على أساس غير اللي تعلنه الشركة، فما انرسمت على هالرسم.</p>' : ''}
          ${marginView(rows)}`
      })()}
      ${(() => {
        const g = state.guide[sym]
        if (!g || g.loading) return `<div class="guide"><h4>توجيهات الشركة</h4><p class="dim">${g?.loading ? 'جاري جلب ملخص آخر مكالمة أرباح…' : '—'}</p></div>`
        if (g.error) return `<div class="guide"><h4>توجيهات الشركة</h4><p class="dim">${esc(g.error)}</p></div>`
        return `<div class="guide"><h4>توجيهات الشركة <span class="dim">(من ملخص مكالمة ${esc(g.title)}، بالإنجليزي كما نشرها المصدر)</span></h4>${g.bullets.length ? `<ul dir="ltr" lang="en">${g.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : '<p class="dim">الملخص ما فيه قسم توجيهات.</p>'}</div>`
      })()}
      <p class="dim">${beats.length > 1 ? `الإيراد تفوّق على التوقعات <b class="n">${beats.filter((r) => r.revSurp >= 0).length}</b> مرات في <b class="n">${beats.length}</b> أرباع محفوظة.` : 'TradingView ما يعطي تاريخ التوقعات، فنحفظ كل ربع من أول ما تفتح السهم بعد تقريره، وعدد مرات التفوق يكبر مع الوقت.'}</p>
    </div>`
  }

  // v30 (audit 3.2): a bar that stays at the top while the panel (4,000–6,000 px on a phone) scrolls by, to close it.
  const pbar = (sym) => `<div class="pbar"><b class="n">${esc(sym.split(':')[1])}</b><span dir="auto" title="${esc(state.quotes[sym]?.description ?? '')}">${esc(state.quotes[sym]?.description ?? '')}</span><button class="btn" type="button" data-cmp="${esc(sym)}" aria-pressed="${state.compare.includes(sym)}">${state.compare.includes(sym) ? '✓ بالمقارنة' : 'قارن'}</button><button class="btn" type="button" data-close="${esc(sym)}">إغلاق ✕</button></div>`
  function detail(sym) {
    const q = state.quotes[sym] || {}
    const s = state.scores[sym]
    if (!s || !s.detail) return `${pbar(sym)}<div class="dgrid">${shBlock(sym)}${snowBlock(sym)}${earnBlock(sym)}${fairBlock(sym)}${rangeBlock(sym)}${trackBlock(sym)}${divBlock(sym)}${noteBlock(sym)}${tvBlock(sym)}${svrBlock(sym)}${projBlock(sym)}${expBlock(sym)}${ideasBlock(sym)}</div><p class="dim" style="margin-top:10px">${esc(state.errors[sym] || (s?.reason === 'pre-revenue' ? 'الدرجة ما تنحسب لما تكون الإيرادات أقل من 1% من القيمة السوقية (يعني السهم يتداول بأكثر من 100 ضعف إيراداته، أو الشركة بدون إيرادات). هذي قاعدة الاختبار نفسه.' : 'بيانات الدرجة ناقصة لهذا السهم.'))}</p>`
    const d = s.detail
    const f0 = s.f0 || {}
    const last3 = (s.known || []).slice(-3).filter((f) => Number.isFinite(f.ni) && Number.isFinite(f.fcf))
    const sNi = last3.reduce((a, f) => a + f.ni, 0)
    const sFcf = last3.reduce((a, f) => a + f.fcf, 0)
    const margin = Number.isFinite(f0.ebitda) ? f0.ebitda / f0.rev : Number.isFinite(f0.ni) ? f0.ni / f0.rev : null
    const marginName = Number.isFinite(f0.ebitda) ? 'هامش EBITDA' : 'هامش صافي الربح'
    const debtX = Number.isFinite(f0.ebitda) && f0.ebitda > 0 ? (f0.debt ?? 0) / f0.ebitda : null
    const pcts = ['pe', 'ps', 'ev', 'pfcf'].map((k) => d[`pct_${k}`]).filter(Number.isFinite)
    const cheaper = pcts.length ? 1 - pcts.reduce((a, b) => a + b, 0) / pcts.length : null
    const p = s.parts || {}
    const part = (title, val, html) => `<div class="part"><h3><span><i class="sw" style="background:var(${PARTS.find((x) => x[1] === title)[2]})"></i>${title}</span><span class="n ${val == null ? 'dim' : ''}">${val == null ? '—' : fmt(val, 2) + ' / 2'}</span></h3>${html}</div>`
    const ctx = [
      [`Fwd P/E${fyNext(q) ? ` (${fyNext(q)})` : ''}`, fmt(q.non_gaap_price_to_earnings_per_share_forecast_next_fy), `السعر ÷ توقع المحللين لربح السهم المعدّل (non-GAAP) لسنة ${fyNext(q) ?? 'التوقع'} المالية، أول سنة ما انعلنت نتايجها. الـ P/E العادي على الربح المحاسبي (GAAP)، فالفرق بينهم مو كله نمو. ضعفه: توقعات، والمحللين غالباً متفائلين.`],
      ['PEG', pegCell(sym), `المكرر المتوقع ÷ نمو ربح السهم المتوقع لسنة ${fyNext(q) ?? 'التوقع'} المالية مقارنة بآخر سنة معلنة (توقع سنة وحدة، مو 5 سنين مثل Yahoo وfinviz). الشائع: تحت 1 رخيص مقارنة بنموه، فوق 2 غالي. ضعفه: كله على رقم النمو.`],
      ['EV/EBITDA', fmt(q.enterprise_value_ebitda_ttm), 'يحسب الدين. ضعفه: قبل الإنفاق الرأسمالي، فيجامل الشركات اللي تصرف كثير.'],
      ['FCF yield', q.sector !== 'Finance' && mv(q) > 0 && Number.isFinite(q.free_cash_flow_ttm) ? pct(q.free_cash_flow_ttm / mv(q), 1) : '—', 'التدفق النقدي الحر لآخر 12 شهر ÷ القيمة السوقية (سالب = الشركة تحرق كاش). ضعفه: ينزل مؤقتاً وقت الإنفاق الكبير. ما يطلع للبنوك والمالية لأن تدفقها يتحرك مع الودائع والقروض.'],
      ['P/S', q.sector !== 'Finance' && mv(q) > 0 && q.total_revenue_ttm > 0 ? fmt(mv(q) / q.total_revenue_ttm) : '—', 'القيمة السوقية ÷ إيرادات آخر 12 شهر. للشركات اللي ما تربح. ضعفه: يتجاهل الهامش. ما يطلع للبنوك لأن "إيراداتها" إجمالي دخل العمولات.'],
      ['P/B · ROE', `${fmt(q.price_book_fq)} · ${Number.isFinite(q.return_on_equity) ? `${fmt(q.return_on_equity, 0)}%` : '—'}`, 'للبنوك والتأمين. ضعفه: ما له معنى لشركات أصولها غير ملموسة.'],
      ['ROIC (آخر سنة مالية)', q.sector !== 'Finance' && Number.isFinite(q.return_on_invested_capital_fy) ? `${fmt(q.return_on_invested_capital_fy, 1)}%` : '—', 'العائد على رأس المال المستثمر لآخر سنة مالية: هل النمو مربح فعلاً؟ ما يطلع للبنوك.'],
      ['Altman Z', q.sector !== 'Finance' ? fmt(q.altman_z_score_ttm) : '—', 'خطر الإفلاس: فوق 3 آمن، تحت 1.8 خطر. ما يصلح للبنوك.'],
      ['Piotroski (آخر سنة مالية)', Number.isFinite(q.piotroski_f_score_fy) ? `${q.piotroski_f_score_fy}/9` : '—', `9 فحوصات لتحسن الأساسيات بين آخر سنتين ماليتين، مثل ما عرّفه Piotroski.${Number.isFinite(q.piotroski_f_score_ttm) ? ` على آخر 12 شهر: ${q.piotroski_f_score_ttm}/9.` : ''} الاستثمار الضخم ينزّله.`],
      ['هدف المحللين', Number.isFinite(q.price_target_1y) ? `${fmt(q.price_target_1y, dp(q))} (${pct(q.price_target_1y / q.close - 1)})` : '—', 'متوسط السعر المستهدف خلال سنة. مرجع فقط.'],
      ['توزيعات', q.dividends_yield > 0 ? `${fmt(q.dividends_yield, 2)}%` : 'ما يوزع', 'التوزيعات السنوية ÷ السعر.'],
      ['مدى 52 أسبوع', q.price_52_week_low > 0 && q.price_52_week_high > 0 ? `${fmt(q.price_52_week_low, dp(q))} – ${fmt(q.price_52_week_high, dp(q))}` : '—', q.price_52_week_high > 0 ? `السعر اليوم ${ltr(pct(q.close / q.price_52_week_high - 1))} عن أعلى سعر في سنة.` : ''],
      [Number.isFinite(q.beta_5_year) ? 'بيتا (5 سنين)' : 'بيتا (سنة)', fmt(beta5(q), 2), `كم يتحرك السهم مع السوق: 1 مثل السوق، 2 ضعفه. يدخل في معدل الخصم حق DCF.${Number.isFinite(q.beta_5_year) && Number.isFinite(q.beta) ? ` على آخر سنة بس: ${ltr(fmt(q.beta, 2))}.` : ''}`],
      ...industryTile(sym),
      ...runwayTile(q),
    ]
    // v35: why the score is what it is, at the top (the five parts were only at the very bottom of the panel, so a
    // 6.5 looked unexplained). The same figures as the five cards below.
    const whyTxt = {
      A: cheaper == null ? 'ما فيه تاريخ كافي للمكررات' : cheaper < 0.005 ? 'أغلى من كل شهوره في آخر 5 سنوات' : cheaper > 0.995 ? 'أرخص من كل شهوره في آخر 5 سنوات' : `أرخص من <b class="n">${pct(Math.max(0, Math.min(1, cheaper))).replace('+', '')}</b> من شهوره في آخر 5 سنوات`,
      B: `${marginName} <b class="n">${pct(margin, 1)}</b>`,
      C: `الإيراد <b class="n">${pct(d.revG, 1)}</b> سنوياً، وربح السهم <b class="n">${d.epsG == null ? '—' : pct(d.epsG, 1)}</b>`,
      D: `الدين ÷ EBITDA <b class="n">${d.d1 == null ? '—' : debtX == null ? '—' : fmt(debtX, 1) + '×'}</b>، وسنوات الخسارة في آخر 5: <b class="n">${d.losses ?? '—'}</b>`,
      E: `نجح في <b class="n">${d.passed ?? '—'}</b> من <b class="n">${d.checks ?? '—'}</b> فحوصات تحسن عن السنة اللي قبلها`,
    }
    const judged = PARTS.filter(([k]) => Number.isFinite(p[k]))
    const weak = [...judged].sort((x, y) => p[x[0]] - p[y[0]])[0]
    const peers = Object.entries(state.scores).filter(([x, v]) => x.split(':')[0] === 'TADAWUL' === sym.startsWith('TADAWUL:') && Number.isFinite(v?.total)).map(([, v]) => v.total)
    const below = peers.length >= 20 ? peers.filter((x) => x < s.total).length / peers.length : null
    const why = !Number.isFinite(s.total) ? '' : `<div class="part why" style="grid-column:1/-1"><h3><span>ليش الدرجة <span class="n">${fmt(s.total, 1)}</span>؟</span><span class="dim">${s.total >= 7 ? 'قوية' : s.total >= 4 ? 'متوسطة' : 'ضعيفة'}${below != null ? ` · أعلى من <span class="n">${pct(below).replace('+', '')}</span> من أسهم القائمة` : ''}</span></h3>
      <p class="dim">الدرجة مجموع خمسة أجزاء، كل جزء من 2:</p>
      <ul class="whyrows">${PARTS.map(([k, name, color]) => `<li${weak && weak[0] === k ? ' class="weak"' : ''}><b>${name}</b><span class="wbar"><i style="width:${Number.isFinite(p[k]) ? Math.round((p[k] / 2) * 100) : 0}%;background:var(${color})"></i></span><span class="n">${Number.isFinite(p[k]) ? fmt(p[k], 1) : '—'} / 2</span><small>${whyTxt[k]}</small></li>`).join('')}</ul>
      ${weak && p[weak[0]] < 1.2 ? `<p>أكثر شي نزّل الدرجة: <b>${weak[1]}</b> (<span class="n">${fmt(p[weak[0]], 1)}</span> من 2).</p>` : ''}</div>`
    return `${pbar(sym)}<div class="dgrid">
      ${why}
      ${shBlock(sym)}
      ${snowBlock(sym)}
      ${fairBlock(sym)}
      ${rangeBlock(sym)}${trackBlock(sym)}${histBlock(sym)}${divBlock(sym)}${noteBlock(sym)}${tvBlock(sym)}
      ${earnBlock(sym)}
      ${svrBlock(sym)}
      ${projBlock(sym)}
      ${expBlock(sym)}
      ${issuanceBlock(sym)}
      ${ideasBlock(sym)}
      ${part('السعر', p.A, `<p>أرخص من ${cheaper == null ? '<b class="n">—</b> من شهوره' : cheaper <= 0 ? '<b>أغلى من كل شهوره</b>' : cheaper >= 1 ? '<b>أرخص من كل شهوره</b>' : `<b class="n">${pct(cheaper).replace('+', '')}</b> من شهوره`} في آخر 5 سنوات (P/E، P/S، EV/EBITDA، P/FCF).</p>
        <p>${q.sector === 'Finance' ? 'للبنوك والمالية: السعر مقارنة بتاريخه بس، بدون النمو المفترض من التدفق النقدي.' : Number.isFinite(d.gStar) ? `السعر يفترض نمو تدفق نقدي <b class="n">${pct(d.gStar)}</b> سنوياً (بخصم ثابت 9%، مو خصم الـ DCF)، والشركة نمت إيراداتها <b class="n">${pct(d.revG)}</b> سنوياً ${gYears(sym)}.`
          : `${Number.isFinite(d.revG) ? `الشركة نمت إيراداتها <b class="n">${pct(d.revG)}</b> سنوياً ${gYears(sym)}. ` : ''}النمو اللي يفترضه السعر ما ينحسب: ${f0.fcf < 0 ? 'التدفق النقدي الحر سالب' : 'بيانات التدفق النقدي ناقصة'}.`}</p>`)}
      ${part('الجودة', p.B, `<p>${marginName}: <b class="n">${pct(margin, 1)}</b></p><p>الكاش من الأرباح (آخر 3 سنوات): <b class="n">${q.sector === 'Finance' ? 'ما ينحسب للمالية' : !last3.length ? '—' : sNi > 0 ? fmt(sFcf / sNi, 2) + '×' : sFcf > 0 ? 'كاش موجب مع خسائر' : 'سالب'}</b></p>`)}
      ${part('النمو', p.C, `<p>نمو الإيراد السنوي: <b class="n">${pct(d.revG, 1)}</b></p><p>نمو ربح السهم السنوي: <b class="n">${d.epsG == null ? 'غير محسوب (خسارة)' : pct(d.epsG, 1)}</b></p>`)}
      ${part('الأمان', p.D, `<p>الدين ÷ EBITDA: <b class="n">${d.d1 == null ? 'ما ينحسب للمالية' : debtX == null ? '—' : fmt(debtX, 1) + '×'}</b></p><p>سنوات خسارة في آخر 5: <b class="n">${d.losses ?? '—'}</b></p>`)}
      ${part('الاتجاه', p.E, `<p>نجح في <b><span class="n">${d.passed ?? '—'}</span> من <span class="n">${d.checks ?? '—'}</span></b> فحوصات تحسن (${q.sector === 'Finance' ? 'ربح، إيراد، ربح السهم، هوامش' : 'ربح، كاش، إيراد، هوامش، دين'}) مقارنة بالسنة اللي قبلها.</p>`)}
    </div>
    <p class="ctx-t">مقاييس إضافية ما تدخل في الدرجة. اضغط على أي مقياس يطلع لك شرحه وضعفه. ${s.period ? `الأرقام من آخر 12 شهر (حتى ${esc(qAr(s.period))})، ونمو 3 سنوات من السنوات المالية حتى <span class="n">${esc(s.fiscalYear ?? '—')}</span>.` : `السنة المالية المعتمدة: <span class="n">${esc(s.fiscalYear ?? '—')}</span>.`}</p>
    <div class="ctx">${ctx.map(([k, v, tip]) => `<details data-k="${esc(k)}"${state.ctxOpen.has(k) ? ' open' : ''}><summary><span>${k}</span><b>${v}</b></summary><p>${esc(tip)}</p></details>`).join('')}</div>`
  }

  function renderLatestIdeas(all) {
    const box = $('latestIdeas')
    if (!box) return
    const list = all.filter((i) => i.date).sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 25)
    box.innerHTML = list.length
      ? `<ul class="ideas">${list.map((i) => `<li><div><b class="n">${esc((i.sym || '').split(':')[1] || i.sym)}</b> · <a dir="auto" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener">${esc(i.title || i.source)}</a> <span class="dim">${esc(i.source)} · <span class="n">${esc(i.date)}</span></span></div>${i.summary ? `<p>${esc(i.summary)}</p>` : ''}</li>`).join('')}</ul>`
      : '<p class="dim">ما فيه أفكار مسجلة للحين.</p>'
  }

  function setMarket(m) {
    state.market = m
    state.open = null
    state.group = ''
    if (m === 'big') state.sort = { key: 'mcap', dir: -1 }
    else if (state.sort.key === 'mcap') state.sort = { key: 'sym', dir: 1 }
    renderGroups()
    render()
    refresh()
  }

  // ---------------------------------------------------------------- sectors tab

  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
  const monthAr = (m) => `${MONTHS_AR[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`
  const CH = { h: 190, l: 8, r: 64, t: 10, b: 22 }

  // A line chart over months: `lines` of points { i (index into months), v }, dashed or plain
  // reference lines, optional cheap/expensive zones. Drawn at the box's real width so text stays
  // readable; values above `hi` leave the frame (the readout still shows them). The pointer
  // readout reads CHARTS[key]: the nearest point, labelled by `tip`.
  const CHARTS = new Map()
  let clipN = 0
  function lineChart(key, { months, lines, refs = [], zones = null, w, aria, tip, lo = null, hi = null, grid = false, above = null }) {
    const pts = lines.flat()
    const vs = [...pts.map((p) => p.v), ...refs.map((r) => r.v)]
    lo ??= Math.max(0, Math.min(...vs) * 0.9)
    hi ??= Math.max(...vs) * 1.06
    const X = (i) => CH.l + (i / Math.max(1, months.length - 1)) * (w - CH.l - CH.r)
    const Y = (v) => CH.t + (1 - (v - lo) / (hi - lo)) * (CH.h - CH.t - CH.b)
    const path = (l) => l.map((p, j) => `${j ? 'L' : 'M'}${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join('')
    const step = months.length > 144 ? 3 : months.length > 72 ? 2 : 1
    const ticks = months.map((m, i) => [m, i]).filter(([m]) => m.endsWith('-01') && Number(m.slice(0, 4)) % step === 0)
    const ref = (r) => `<line x1="${CH.l}" x2="${w - CH.r}" y1="${Y(r.v)}" y2="${Y(r.v)}" class="ref ${r.cls ?? ''}"/><text x="${w - CH.r + 6}" y="${Y(r.v) + 4}" class="axis ${r.cls ?? ''}">${r.label} ${fmt(r.v, 1)}</text>`
    // Value gridlines at a round step (1, 2, 2.5 or 5 × a power of ten), about four of them.
    const raw = (hi - lo) / 4
    const mag = 10 ** Math.floor(Math.log10(raw))
    const gs = [1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) * mag
    const gv = []
    for (let v = Math.ceil(lo / gs) * gs; grid && v <= hi; v += gs) gv.push(v)
    const last = lines.at(-1).at(-1)
    const clip = `clip${(clipN += 1)}`
    CHARTS.set(key, { months, pts, tip })
    return `<svg class="sc" width="${w}" height="${CH.h}" viewBox="0 0 ${w} ${CH.h}" data-w="${w}" data-k="${esc(key)}" role="img" aria-label="${esc(aria)}">
      <clipPath id="${clip}"><rect x="0" y="${CH.t}" width="${w}" height="${CH.h - CH.t - CH.b}"/></clipPath>
      ${zones ? `<rect x="${CH.l}" y="${CH.t}" width="${w - CH.l - CH.r}" height="${Y(zones.hi) - CH.t}" class="zone-hi"/>
      <rect x="${CH.l}" y="${Y(zones.lo)}" width="${w - CH.l - CH.r}" height="${CH.h - CH.b - Y(zones.lo)}" class="zone-lo"/>` : ''}
      ${gv.map((v) => `<line x1="${CH.l}" x2="${w - CH.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>`).join('')}
      ${refs.map(ref).join('')}
      ${above ? `<text x="${w - CH.r + 6}" y="${CH.t + 10}" class="axis ${above.cls}">${above.label}</text>` : ''}
      ${ticks.map(([m, i]) => `<text x="${Math.max(CH.l + 14, X(i))}" y="${CH.h - 6}" class="axis" text-anchor="middle">${m.slice(0, 4)}</text>`).join('')}
      <g clip-path="url(#${clip})">${lines.map((l, j) => `<path d="${path(l)}" class="pe-line ${l.cls ?? ''}"/>`).join('')}
      <circle cx="${X(last.i)}" cy="${Y(Math.min(last.v, hi))}" r="4" class="pe-dot"/></g>${gv.map((v) => `<text x="${CH.l + 2}" y="${Y(v) - 3}" class="axis gl">${+v.toFixed(2)}</text>`).join('')}
      <line class="cross" x1="0" x2="0" y1="${CH.t}" y2="${CH.h - CH.b}" visibility="hidden"/>
      <rect x="${CH.l}" y="0" width="${w - CH.l - CH.r}" height="${CH.h}" fill="transparent" class="hit"/>
    </svg>`
  }

  // One sector's P/E history: the line, the historically cheap (bottom 10%) and expensive
  // (top 10%) zones, and the median.
  function sectorChart(g, w) {
    const runs = []
    g.pe.forEach((v, i) => { if (v == null) runs.push([]); else (runs.at(-1) ?? runs[runs.push([]) - 1]).push({ i, v, m: SECTOR_PE.months[i] }) })
    return lineChart(`sec:${g.kind}:${g.key}`, {
      months: SECTOR_PE.months, lines: runs.filter((r) => r.length), zones: { hi: g.p90, lo: g.p10 },
      refs: [{ v: g.p90, label: 'قمة' }, { v: g.p50, label: 'وسط' }, { v: g.p10, label: 'قاع' }],
      w, aria: `مكرر الربح لـ ${nameAr(g.key)} من ${SECTOR_PE.first.slice(0, 4)} لين اليوم`, tip: (p) => `${monthAr(p.m)} · P/E ${p.v}`,
    })
  }

  // SVR history (engine/svr.js) with Nanalyze's two lines: the stock's last-four-quarter average
  // (red) and their ceiling, three times the list's mean (green).
  function svrBlock(sym) {
    const q = state.quotes[sym] || {}
    if (!preProfit(sym)) return ''
    const now = svrNow(q)
    const hd = state.hist[sym]
    const box = (body) => `<div class="part svr" style="grid-column:1/-1"><h3><span>SVR: القيمة السوقية ÷ (إيرادات آخر ربع × 4)</span><span class="n">${fmtSvr(now)}</span></h3>${body}</div>`
    if (!hd || hd.loading) return box('<p class="dim">جاري تحميل تاريخ الإيرادات…</p>')
    if (hd.error) return box(`<p class="dim">${esc(hd.error)}</p>`)
    // The saved closes (the score's), and older months from the prices fetched with the history.
    const closes = closesOf(sym)
    ;(hd.px?.t ?? []).forEach((t, i) => { if (!closes.has(monthKey(t)) && Number.isFinite(hd.px.c[i])) closes.set(monthKey(t), hd.px.c[i]) })
    const r = svrHistory(hd.h, closes)
    if (!r) return box('<p class="dim">TradingView ما عنده تاريخ إيرادات ربعية لهذا السهم.</p>')
    if (!r.points.length) return box('<p class="dim">ما فيه أسعار شهرية محفوظة لهذا السهم للحين، أو إيراداته أقل من 10 مليون بالسنة (Nanalyze ما يحسبونه تحتها).</p>')
    const month = monthKey(Math.floor(Date.now() / 1000))
    const months = []
    for (let m = r.points[0].m; m <= month; m = addMonths(m, 1)) months.push(m)
    const at = (p) => ({ ...p, i: months.indexOf(p.m) })
    const fy = r.points.filter((p) => p.fy).map(at)
    const qs = r.points.filter((p) => !p.fy).map(at)
    if (now != null && months.at(-1) !== qs.at(-1)?.m) qs.push({ m: month, v: now, i: months.length - 1, now: true })
    const L = listSvr(marketOf(sym))
    const cap = L && 3 * L.mean
    // A ceiling far above the line would flatten it (Ford at 0.25 under a ceiling of 29): then it is
    // written at the top instead of drawn.
    const top = Math.max(...r.points.map((p) => p.v), now ?? 0, r.avg4 ?? 0)
    const capIn = cap && cap <= 1.6 * top
    const refs = [r.avg4 != null && { v: r.avg4, label: 'متوسط', cls: 'red' }, capIn && { v: cap, label: 'سقف', cls: 'green' }].filter(Boolean)
    const lines = []
    if (fy.length) lines.push(Object.assign(qs.length ? [...fy, qs[0]] : fy, { cls: 'fy' }))
    if (qs.length) lines.push(qs)
    // Frame: up to 1.4× the higher of the lines, today and the top tenth, so one wild quarter does not flatten the rest.
    const vs = r.points.map((p) => p.v).sort((x, y) => x - y)
    const hi = Math.min(Math.max(...vs, ...refs.map((x) => x.v), now ?? 0) * 1.06, 1.4 * Math.max(vs[Math.floor(0.9 * (vs.length - 1))], ...refs.map((x) => x.v), now ?? 0))
    const w = Math.min(1100, Math.max(260, ($('rows')?.clientWidth ?? 600) - 60))
    const chart = lineChart(`svr:${sym}`, {
      months, lines, refs, w, lo: 0, hi, grid: true, above: cap && !capIn ? { label: `سقف ${fmt(cap, 1)} ↑`, cls: 'green' } : null, aria: `SVR لـ ${sym.split(':')[1]} من ${months[0].slice(0, 4)} لين اليوم`,
      tip: (p) => `${p.now ? 'اليوم' : monthAr(p.m)} · SVR ${fmtSvr(p.v)}${p.fy ? ' (سنوي)' : ''}`,
    })
    const vsAvg = now != null && r.avg4 ? now / r.avg4 - 1 : null
    const fyTo = fy.length ? qs[0]?.m.slice(0, 4) : null
    return box(`<div class="chart" dir="ltr">${chart}<div class="ctip" dir="rtl" hidden></div></div>
      <p>كل نقطة = نهاية ربع: القيمة السوقية وقتها ÷ (إيرادات ذاك الربع × 4)، مثل رسمات Nanalyze.${fyTo ? ` قبل <span class="n">${fyTo}</span> (الخط المتقطع الخفيف): نهاية كل سنة مالية ÷ إيرادات السنة كاملة، لأن تاريخ الأرباع في TradingView يبدأ من <span class="n">${fyTo}</span>. هذا الجزء تقريبي، ويطلع أعلى شوي للشركات اللي تنمو.` : ''}</p>
      <p>${r.avg4 != null ? `<b class="lo">الخط الأحمر المتقطع</b> = متوسط آخر 4 أرباع (<b class="n">${fmt(r.avg4, 1)}</b>)${vsAvg != null ? `، واليوم ${vsAvg >= 0 ? 'أعلى منه' : 'أقل منه'} بـ <b class="n">${pct(Math.abs(vsAvg))}</b>`.replace('+', '') : ''}. ` : ''}${cap ? `${capIn ? '<b class="hi">الأخضر المتقطع</b> = سقف Nanalyze' : '<b class="hi">سقف Nanalyze</b> (مكتوب فوق الرسمة، لأنه بعيد كثير فوق خط السهم)'}: ما يشترون سهم الـ SVR حقه فوق 3 أضعاف متوسط قائمتهم. متوسط قائمتك هنا <b class="n">${fmt(L.mean, 1)}</b> (${L.n} سهم)، فالسقف <b class="n">${fmt(cap, 1)}</b>${now != null ? `، والسهم اليوم <b>${now > cap ? 'فوقه' : 'تحته'}</b>` : ''}.` : ''}</p>
      <p class="dim">يطلع بس للشركات اللي ما صارت تربح للحين (خسرانة في آخر 12 شهر وفي آخر 3 سنين مالية)، مثل ما يستخدمه Nanalyze: للرابحة مكرر الربح أنسب.${q.sector === 'Finance' ? ' للبنوك: "الإيرادات" في TradingView هي دخل العمولات الإجمالي، فالرقم ما يعني الكثير.' : ''} الشركات الموسمية (مثل أبل في ربع ديسمبر) يتذبذب رقمها من ربع لربع. إيرادات الربع تطلع بعد نهايته بأسابيع، فالنقطة وصف للتاريخ مو اللي كان المستثمر يشوفه ذاك اليوم. ما اختبرناه كإشارة شراء أو بيع.</p>`)
  }

  function renderSectors() {
    const box = $('sectorsView')
    if (!SECTOR_PE) { box.innerHTML = '<p class="dim">بيانات القطاعات مو موجودة في هذي النسخة.</p>'; return }
    const groups = SECTOR_PE.groups.filter((g) => g.kind === state.secKind).sort((a, b) => a.rank - b.rank)
    const count = (k) => SECTOR_PE.groups.filter((g) => g.kind === k).length
    const width = Math.min(560, Math.max(260, (box.querySelector('.secgrid')?.firstElementChild?.clientWidth ?? box.clientWidth) - 30))
    const verdict = (g) => (g.rank <= 0.1 ? '<span class="chip green">قريب من القاع: رخيص مقارنة بتاريخه</span>'
      : g.rank >= 0.9 ? '<span class="chip red">قريب من القمة: غالي مقارنة بتاريخه</span>'
      : '<span class="chip">في النطاق الطبيعي لتاريخه</span>')
    const where = (g) => (g.rank < 0.5 ? `أرخص من <b class="n">${Math.round(100 * (1 - g.rank))}%</b> من شهوره` : `أغلى من <b class="n">${Math.round(100 * g.rank)}%</b> من شهوره`)
    box.innerHTML = `<div class="secintro">
        <h2>القطاعات: وين كل قطاع من تاريخه؟</h2>
        <p>مكرر الربح (P/E) لكل قطاع في السوق الأمريكي، شهر بشهر من ${SECTOR_PE.first.slice(0, 4)} لين اليوم. مكرر القطاع = القيمة السوقية لشركاته الرابحة ÷ أرباحها. <b class="hi">المنطقة الخضراء تحت</b> = أرخص 10% من تاريخه (القاع)، و<b class="lo">الحمراء فوق</b> = أغلى 10% (القمة). مرتبة من الأرخص للأغلى مقارنة بتاريخها.</p>
        <p class="dim">هذا وصف لتاريخ كل قطاع، ما اختبرناه كإشارة شراء وبيع: القطاع ممكن يقعد في القمة أو القاع سنين. محسوب من ${SECTOR_PE.stocks} شركة أمريكية موجودة اليوم، فالشركات اللي طلعت من السوق مو داخلة. آخر تحديث: ${monthAr(SECTOR_PE.asOf)}.</p>
        <div class="seg" role="group" aria-label="نوع التقسيم">
          <button type="button" data-kind="sector" aria-pressed="${state.secKind === 'sector'}">القطاعات (${count('sector')})</button>
          <button type="button" data-kind="industry" aria-pressed="${state.secKind === 'industry'}">الصناعات (${count('industry')}، أدق)</button>
        </div>
      </div>
      <div class="secgrid">${groups.map((g) => `<article class="sec" data-key="${esc(g.kind)}:${esc(g.key)}">
        <header><h3>${esc(nameAr(g.key))}</h3><span class="pe-now"><span class="dim">P/E</span> <b class="n">${fmt(g.pe.at(-1), 1)}</b></span></header>
        <p>${verdict(g)} ${where(g)} منذ ${SECTOR_PE.first.slice(0, 4)}</p>
        <div class="chart" dir="ltr">${sectorChart(g, width)}<div class="ctip" dir="rtl" hidden></div></div>
        <p class="dim">القاع (أرخص 10%): <b class="n">${g.p10}</b> · الوسط: <b class="n">${g.p50}</b> · القمة (أغلى 10%): <b class="n">${g.p90}</b></p>
        <p class="dim">${g.n} شركة · أكبرها: ${g.top.map((x) => `<span class="n">${esc(x.split(':')[1])}</span>`).join('، ')}</p>
        <button class="btn" type="button" data-show="${esc(g.kind)}:${esc(g.key)}">شوف أسهمه في قائمتك</button>
      </article>`).join('')}</div>`
  }

  $('sectorsView').addEventListener('click', (e) => {
    const k = e.target.closest('button[data-kind]')
    if (k) { state.secKind = k.dataset.kind; renderSectors(); return }
    const b = e.target.closest('button[data-show]')
    if (b) { setMarket('us'); state.group = b.dataset.show; renderGroups(); render(); window.scrollTo({ top: 0 }) }
  })
  // Crosshair and readout on any chart: the pointer picks the nearest point.
  let shown = null
  const hideTip = () => {
    if (!shown) return
    shown.querySelector('.cross')?.setAttribute('visibility', 'hidden')
    const t = shown.closest('.chart')?.querySelector('.ctip')
    if (t) t.hidden = true
    shown = null
  }
  document.addEventListener('pointermove', (e) => {
    const svg = e.target.closest?.('svg.sc')
    const c = svg && CHARTS.get(svg.dataset.k)
    if (!c) return hideTip()
    if (shown !== svg) hideTip()
    shown = svg
    const w = Number(svg.dataset.w)
    const n = Math.max(1, c.months.length - 1)
    const fi = ((e.clientX - svg.getBoundingClientRect().left - CH.l) / (w - CH.l - CH.r)) * n
    const p = c.pts.reduce((b, x) => (Math.abs(x.i - fi) < Math.abs(b.i - fi) ? x : b))
    const cx = CH.l + (p.i / n) * (w - CH.l - CH.r)
    const line = svg.querySelector('.cross')
    line.setAttribute('x1', cx)
    line.setAttribute('x2', cx)
    line.setAttribute('visibility', 'visible')
    const tip = svg.closest('.chart').querySelector('.ctip')
    tip.hidden = false
    tip.textContent = c.tip(p)
    tip.style.left = `${Math.min(Math.max(0, cx - tip.offsetWidth / 2), w - tip.offsetWidth)}px`
  })
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) hideTip() }) // left the page
  let resizeT = 0
  let lastW = innerWidth // the charts follow the width only (a phone's toolbar changes the height)
  addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeT); resizeT = setTimeout(() => { if (state.market === 'sectors') renderSectors(); else if (state.open) redraw(state.open) }, 150) })

  // ---------------------------------------------------------------- events

  document.querySelector('header .linkbtn')?.addEventListener('click', () => { if (state.market !== 'about') setMarket('about'); $('tab-about').scrollIntoView({ block: 'start' }) })
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]')
    if (b && b.dataset.m !== state.market) setMarket(b.dataset.m)
  })
  $('addForm').addEventListener('submit', (e) => { e.preventDefault(); search($('q').value) })
  $('results').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-add]')
    if (b) addSymbol(b.dataset.add)
  })
  $('soonList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-goto]')
    if (!b) return
    const sym = b.dataset.goto
    state.focusSym = sym
    render()
    if (state.open !== sym) toggle(sym)
  })
  $('notice').addEventListener('click', (e) => {
    if (e.target.closest('button[data-hide]')) { notice(''); return }
    const b = e.target.closest('button[data-undo]')
    if (!b) return
    const [kind, sym] = b.dataset.undo.split('|')
    notice('')
    if (kind === 'fav') { if (!state.lists.fav.includes(sym)) toggleFav(sym) } // undo = bring back, never a toggle
    else addSymbol(sym)
  })
  document.addEventListener('click', (e) => { if (!e.target.closest('.add')) $('results').hidden = true })
  $('refresh').addEventListener('click', () => refresh({ fresh: true }))
  let filterT = null // v30 (audit 3.1): one redraw per pause in typing, not per character
  $('filter').addEventListener('input', (e) => { clearTimeout(filterT); filterT = setTimeout(() => { state.filter = e.target.value; render() }, 140) })
  $('underCap').addEventListener('change', (e) => { state.underCap = e.target.checked; render() })
  $('group').addEventListener('change', (e) => { state.group = e.target.value; render() })
  // Phones hide the table header, so sorting there goes through this menu.
  $('sortSel').addEventListener('change', (e) => { const [key, dir] = e.target.value.split(':'); state.sort = { key, dir: Number(dir) }; render() })
  const tip = $('tip')
  const canHover = matchMedia('(hover: hover)').matches
  // v30 (audit 3.4): explanations that lived only in title= (weak estimates, chips, grades) open on a tap on phones
  function showTip(el, html) {
    tip.innerHTML = html
    tip.hidden = !html
    if (!html) return
    const r = el.getBoundingClientRect()
    const top = r.bottom + 8 + tip.offsetHeight > innerHeight ? r.top - 8 - tip.offsetHeight : r.bottom + 8
    tip.style.top = `${Math.max(8, top)}px`
    tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8)}px`
  }
  document.addEventListener('click', (e) => { if (!e.target.closest('[data-tip], #tip')) tip.hidden = true })
  $('rows').addEventListener('mouseover', (e) => {
    const el = canHover && e.target.closest('.score')
    if (!el) { tip.hidden = true; return }
    tip.innerHTML = scoreTip(el.closest('tr.row')?.dataset.sym)
    tip.hidden = !tip.innerHTML
    const r = el.getBoundingClientRect()
    const top = r.bottom + 8 + tip.offsetHeight > innerHeight ? r.top - 8 - tip.offsetHeight : r.bottom + 8
    tip.style.top = `${Math.max(8, top)}px`
    tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8)}px`
  })
  $('rows').addEventListener('mouseleave', () => { tip.hidden = true })
  addEventListener('scroll', () => { tip.hidden = true }, { passive: true })
  // Re-renders rebuild the panel, so the forecast and the tiles keep whatever open/closed state was chosen.
  $('rows').addEventListener('toggle', (e) => {
    const d = e.target
    if (d.matches('details.proj')) state.projOpen = d.open
    else if (d.dataset.k) state.ctxOpen[d.open ? 'add' : 'delete'](d.dataset.k)
  }, true)
  // purification for the owner's own shares (7b)
  document.addEventListener('input', (e) => {
    const i = e.target.closest?.('input[data-shq]')
    if (!i) return
    const o = document.querySelector(`[data-sho="${CSS.escape(i.dataset.shq)}"]`)
    const n = Number(i.value), pps = Number(i.dataset.pps)
    // (an open interest reading's floor is a minimum, as the row above says: review of the final check)
    if (o) o.innerHTML = n > 0 && Number.isFinite(pps) ? `عليك ${i.dataset.floor === '1' ? 'على الأقل ' : ''}<bdi>$${fmt(n * pps, 2)}</bdi> عن ${i.dataset.per || 'هالربع'}` : ''
  })
  const toggle = (sym) => {
    const was = state.open
    state.open = state.open === sym ? null : sym
    if (was && was !== sym) redraw(was)
    redraw(sym)
    if (!state.open) return
    // v30 (audit 3.2): closing a panel above moves the tapped row off screen (4,502 px on a phone): bring it back
    const tr = $('rows').querySelector(`tr.row[data-sym="${CSS.escape(sym)}"]`)
    const top = tr?.getBoundingClientRect().top
    if (tr && (top < 0 || top > innerHeight - 120)) tr.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    loadSh(sym)
    loadNews(sym)
    loadHist(sym)
    loadElog(sym)
    loadGuide(sym)
    if (mcp && cacheRead && fundsDue(sym)) loadFunds([sym]).then(scheduleRender, () => {})
    if (mcp && cacheRead && pxDue(sym, true)) loadPx(sym).then(scheduleRender, () => {})
  }
  $('rows').addEventListener('click', (e) => {
    const hit = e.target.closest('.qchart .hit')
    if (hit) { e.stopPropagation(); const svg = hit.closest('svg'); svg.querySelector('.hit.sel')?.classList.remove('sel'); hit.classList.add('sel'); const out = svg.nextElementSibling?.querySelector('b'); if (out) out.textContent = hit.dataset.v; return }
    if (e.target.closest('button[data-more]')) { state.limit += PAGE; render(); return }
    if (e.target.closest('button[data-all]')) { state.limit = Infinity; render(); return }
    const nb = e.target.closest('button[data-nst], button[data-nsave], button[data-alert], button[data-wl], button[data-cmp]')
    if (nb) {
      e.stopPropagation()
      const d = nb.dataset
      if (d.nst) { const [sym, st] = d.nst.split('|'); const ta = $('rows').querySelector(`textarea[data-note="${CSS.escape(sym)}"]`); saveNote(sym, { status: state.notes[sym]?.status === st ? null : st, ...(ta ? { note: ta.value.trim().slice(0, 4000) } : {}) }) }
      else if (d.nsave) { const ta = $('rows').querySelector(`textarea[data-note="${CSS.escape(d.nsave)}"]`); saveNote(d.nsave, { note: (ta?.value ?? '').trim().slice(0, 4000) }) }
      else if (d.alert) makeAlert(d.alert)
      else if (d.wl) loadWatchlists(d.wl)
      else if (d.cmp) { const sym = d.cmp; state.compare = state.compare.includes(sym) ? state.compare.filter((x) => x !== sym) : [...state.compare, sym].slice(-4); redraw(sym); renderCompare() }
      return
    }
    const cl = e.target.closest('button[data-close]')
    if (cl) { e.stopPropagation(); const sym = cl.dataset.close; toggle(sym); const r = $('rows').querySelector(`tr.row[data-sym="${CSS.escape(sym)}"]`); if (r && r.getBoundingClientRect().top < 0) r.scrollIntoView({ block: 'start' }); r?.focus({ preventScroll: true }); return }
    const tp = e.target.closest('[data-tip]')
    if (tp && !canHover) { e.stopPropagation(); showTip(tp, esc(tp.dataset.tip)); return }
    const ev = e.target.closest('button[data-ev]')
    if (ev) { e.stopPropagation(); const [sym, k, val] = ev.dataset.ev.split('|'); state.eView[sym] = { ...(state.eView[sym] ?? { m: 'rev', n: 16 }), [k]: k === 'n' ? Number(val) : val }; redraw(sym); return }
    const star = e.target.closest('button[data-star]')
    if (star) { e.stopPropagation(); toggleFav(star.dataset.star); return }
    const del = e.target.closest('button[data-del]')
    if (del) { e.stopPropagation(); if (state.market !== 'big' && state.market !== 'fav') removeSymbol(del.dataset.del); return }
    if (e.target.closest('textarea, select')) return
    const row = e.target.closest('tr.row')
    if (row) toggle(row.dataset.sym)
  })
  $('rows').addEventListener('change', (e) => { const sel = e.target.closest('select[data-wlpick]'); if (sel?.value) addToWatchlist(sel.dataset.wlpick, sel.value) })
  $('cmp').addEventListener('click', (e) => {
    const del = e.target.closest('button[data-cmpdel]')
    if (del) { state.compare = state.compare.filter((x) => x !== del.dataset.cmpdel); if (state.open) redraw(state.open) }
    if (e.target.closest('button[data-cmpclear]')) { state.compare = []; if (state.open) redraw(state.open) }
    renderCompare()
  })
  $('presets').addEventListener('click', (e) => { const b = e.target.closest('button[data-preset]'); if (!b) return; state.preset = state.preset === b.dataset.preset ? '' : b.dataset.preset; render() })
  $('rows').addEventListener('keydown', (e) => {
    if (e.target.matches('tr.row') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(e.target.dataset.sym) }
  })
  // Escape closes the open panel from anywhere (focus may sit on the page after a rebuild), not while typing.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !state.open || e.target.closest?.('input, select, textarea')) return
    const sym = state.open
    toggle(sym)
    $('rows').querySelector(`tr.row[data-sym="${CSS.escape(sym)}"]`)?.focus({ preventScroll: true })
  })
  document.querySelector('thead').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sort]')
    if (!b) return
    const k = b.dataset.sort
    state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: k === 'sym' ? 1 : -1 }
    $('sortSel').value = `${state.sort.key}:${state.sort.dir}` // '' when the menu has no such order
    render()
  })

  // ---------------------------------------------------------------- boot

  let cacheRead = false
  let cacheOk = false
  async function boot() {
    render()
    ;[db, mcp] = await Promise.all([window.claude?.use?.('db') ?? null, window.claude?.use?.('mcp') ?? null])
    if (!mcp) $('status').textContent = ''
    // one notice, not two that overwrite each other (audit 3.6)
    if (!mcp && !db) notice('افتح الصفحة من claude.ai وأنت مسجّل دخول: بدونها ما فيه أرقام من TradingView ولا حفظ لقائمتك.', true)
    else if (!mcp) notice('الصفحة تحتاج ربط TradingView من claude.ai عشان تجيب الأرقام. افتحها من claude.ai وهي مسجّلة دخول.', true)
    if (!db) {
      saved.us = saved.sa = saved.fav = []
      cacheRead = true // nothing saved to wait for, and nothing a fetch could overwrite
      render()
      if (mcp) notice('الحفظ غير متاح في هذا العرض، فالقائمة ما بتنحفظ.', true)
      return
    }
    // v33 (audit 3.6): the open tab's prices are asked as soon as its saved list arrives, while the saved
    // histories are still being read (the first price came at 4.4 s, 3.1 s of it waiting on those reads).
    let early = false
    const earlyQuotes = (m, syms) => { if (!early && !cacheRead && mcp && m === state.market && syms.length) { early = true; loadQuotes(syms).then(() => scheduleRender(true), () => {}) } }
    $('status').textContent = 'جاري قراءة البيانات المحفوظة…'
    // The lists first: edits wait for them (see editSaved), and the cache load below can take a while.
    db.doc('meta/favorites').onSnapshot((snap) => {
      const syms = snap.exists ? snap.data().symbols ?? [] : []
      const changed = JSON.stringify(syms) !== JSON.stringify(state.lists.fav)
      state.lists.fav = [...syms]
      if (!snap.metadata?.fromCache) saved.fav = [...syms]
      earlyQuotes('fav', syms)
      if (changed && state.market === 'fav' && cacheRead) refresh()
      else if (changed || state.market === 'fav') scheduleRender(true) // v30: the echo of our own star write changes nothing on screen
    }, () => notice('ما قدرت أقرأ المفضلة المحفوظة، فالنجمة موقفة لين تفتح الصفحة من جديد.', true))
    for (const m of ['us', 'sa']) {
      db.doc(`lists/${m}`).onSnapshot((snap) => {
        const syms = snap.exists ? snap.data().symbols ?? [] : []
        const changed = JSON.stringify(syms) !== JSON.stringify(state.lists[m])
        state.lists[m] = [...syms]
        if (!snap.metadata?.fromCache) saved[m] = [...syms]
        earlyQuotes(m, syms)
        if (changed && m === state.market && cacheRead) refresh()
        else scheduleRender(true)
      }, () => notice('ما قدرت أقرأ القائمة المحفوظة، فالإضافة والحذف موقفة لين تفتح الصفحة من جديد.', true))
    }
    // One retry: a failed page of the saved histories would make every stock look unsaved.
    cacheOk = await loadCacheFromDb().then(() => true, () => loadCacheFromDb().then(() => true, () => false))
    cacheRead = true
    // prices that came in during the reads: computed in slices of 40 (the open tab first), then drawn once
    const todo = [...new Set([...(state.lists[state.market] ?? []), ...Object.keys(state.quotes)])].filter((s) => state.quotes[s])
    for (let i = 0; i < todo.length; i += 40) { todo.slice(i, i + 40).forEach(computeSafe); await new Promise((ok) => setTimeout(ok, 0)) }
    dirty.clear()
    scheduleRender(true)
    // Lists that arrived during the cache load were only drawn; fetch for the open tab now.
    if (state.lists[state.market]?.length) refresh()
    try {
      db.collection('ideas').limit(1000).onSnapshot((snap) => {
        const by = {}
        for (const d of snap.docs) { const v = d.data(); (by[v.sym] ??= []).push(v) }
        state.ideas = by
        renderLatestIdeas(snap.docs.map((d) => d.data()))
        scheduleRender(true)
      }, () => renderLatestIdeas([]))
    } catch { renderLatestIdeas([]) }
    // v34: research notes and fair-value alerts (small collections, the owner's)
    db.collection('sh').limit(1000).get().then((snap) => { for (const d of snap.docs) { const v = d.data(); if (v?.sym && !state.sh[v.sym]?.live) state.sh[v.sym] = v } scheduleRender(true) }).catch(() => {})
    db.collection('notes').limit(1000).get().then((snap) => { for (const d of snap.docs) { const v = d.data(); if (v?.sym) state.notes[v.sym] = v } scheduleRender(true) }).catch(() => {})
    db.collection('alerts').limit(1000).get().then((snap) => { for (const d of snap.docs) { const v = d.data(); if (v?.sym) state.alerts[v.sym] = v } }).catch(() => {})
    db.doc('meta/svr').get().then((snap) => { if (snap.exists) { state.svrMean = { ...snap.data(), ...state.svrMean }; scheduleRender(true) } }).catch(() => {})
    db.doc('meta/watchlists').onSnapshot((snap) => {
      const d = snap.exists ? snap.data() : {}
      state.groups = { us: d.us ?? [], sa: d.sa ?? [] }
      renderGroups()
      scheduleRender(true)
    }, () => {})
  }
  boot()
})()
