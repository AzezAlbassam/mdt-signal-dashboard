// Plan A1/A7: the Pine source that reads fiscal years 2006-2025 for several symbols in ONE mcp-tv-run-pine-indicator call
// (any chart symbol, 1M, return_bars 21, format columns; save the answer as callN.json for pine-build.mjs).
// His plan allows 40 request.*() calls a script (refused at 48 on 2026-12-06): 10 symbols with 4 fields, 8 with 5.
// The year of a value is the calendar year of its period end (its month is plotted as "m"); TradingView keeps 20 fiscal
// years, so a company that has already reported fiscal 2026 starts at 2007.
// node scripts/deep/pine-gen.mjs <withShares 0|1> EXCHANGE:SYM... > call.pine
const [ws, ...syms] = process.argv.slice(2)
const F = ws === '1' ? ['TOTAL_REVENUE', 'NET_INCOME', 'EARNINGS_PER_SHARE_DILUTED', 'FREE_CASH_FLOW', 'DILUTED_SHARES_OUTSTANDING'] : ['TOTAL_REVENUE', 'NET_INCOME', 'EARNINGS_PER_SHARE_DILUTED', 'FREE_CASH_FLOW']
const S = ['r', 'n', 'e', 'f', 'd']
let o = `//@version=6
indicator("A1 deep years", overlay=false)
Y0 = 2005
NY = 21
grab(simple string sym, simple string id) =>
    v = request.financial(sym, id, "FY", barmerge.gaps_on, ignore_invalid_symbol=true)
    var a = array.new_float(21, na)
    var m = array.new_float(21, na)
    if not na(v)
        k = year(time) - Y0
        if k >= 0 and k < NY
            a.set(k, v)
            m.set(k, month(time))
    [a, m]
k0 = bar_index - (last_bar_index - NY + 1)
pick(array<float> a) => k0 >= 0 ? a.get(math.max(0, math.min(NY - 1, k0))) : na
`
syms.forEach((sym, i) => {
  F.forEach((id, j) => { o += `[${S[j]}${i}, m${S[j]}${i}] = grab("${sym}", "${id}")\n` })
  F.forEach((id, j) => { o += `plot(pick(${S[j]}${i}), "${i}${S[j]}")\n` })
  o += `plot(pick(mr${i}), "${i}m")\n`
})
process.stdout.write(o)
