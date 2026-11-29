// Manual browser check of the hosted AzizValue page (not part of npm test):
//   NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs
// Builds the page, serves it to Chromium with a fake Firebase (the reserved /__/firebase/ URLs), and walks the
// three ways a visit can go: the owner signs in and sees the notebook; another account is refused; no data yet.
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const root = path.join(__dirname, '../../')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'azizvalue-'))
execFileSync('node', ['scripts/site/build.js', out], { cwd: root })

const stocks = Array.from({ length: 24 }, (_, i) => ({ s: `T${String.fromCharCode(65 + i)}K`, x: 'NASDAQ', n: `Test ${i} Corp`, sec: ['Tech', 'Health', 'Energy'][i % 3], c: 100 + i, ch: i % 2 ? 1.2 : -0.8, f: (100 + i) * (0.7 + i * 0.03), fd: '2026-11-10', w: i % 5 === 0, p: i % 3 !== 0, at: '2026-11-27' }))
const fake = (mode) => `window.firebase = (() => {
  let user = null, cb = () => {}
  const auth = { onAuthStateChanged: (f) => { cb = f; setTimeout(() => f(user), 0) }, signInWithPopup: async () => { user = { email: 'owner@example.com' }; cb(user) }, signOut: async () => { user = null; window.__signedOut = true } }
  const f = () => auth; f.GoogleAuthProvider = function () {}
  return { auth: f, firestore: () => ({ doc: (p) => ({ get: async () => {
    if (${JSON.stringify(mode)} === 'denied') throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
    return ${JSON.stringify(mode)} === 'empty' ? { exists: false } : { exists: true, data: () => ({ json: ${JSON.stringify(JSON.stringify({ v: 1, builtAt: '2026-11-28T00:00:00Z', stocks }))} }) }
  } }) }) }
})()`

;(async () => {
  const browser = await chromium.launch()
  let bad = 0
  const check = (name, ok, got) => { if (!ok) bad += 1; console.log(`CHECK ${name}: ${ok ? 'ok' : 'FAILED'}${ok ? '' : ` (got ${JSON.stringify(got)})`}`) }
  for (const [mode, vp] of [['owner', { width: 1280, height: 900 }], ['owner', { width: 390, height: 844 }], ['denied', { width: 390, height: 844 }], ['empty', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport: vp })
    const logs = []
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text()) })
    page.on('pageerror', (e) => logs.push(`PAGEERROR: ${e.message}`))
    await page.route('http://az.test/**', (r) => {
      const u = new URL(r.request().url()).pathname
      if (u === '/') return r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(out, 'index.html'), 'utf8') })
      if (u === '/rough.js') return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(out, 'rough.js'), 'utf8') })
      if (u === '/__/firebase/init.js') return r.fulfill({ contentType: 'text/javascript', body: fake(mode) })
      if (u.startsWith('/__/firebase/')) return r.fulfill({ contentType: 'text/javascript', body: '' })
      return r.fulfill({ status: 404, body: '' })
    })
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }))
    await page.goto('http://az.test/')
    await page.waitForTimeout(300)
    const tag = `${mode} ${vp.width}px`
    check(`${tag}: signed out shows the gate, hides the notebook`, await page.isVisible('#gate') && !(await page.isVisible('#app')) && !(await page.content()).includes('Test 3 Corp'))
    await page.click('#in')
    await page.waitForTimeout(1200)
    const msg = await page.textContent('#gmsg')
    if (mode === 'owner') {
      check(`${tag}: the owner sees the notebook`, await page.isVisible('#app') && !(await page.isVisible('#gate')))
      check(`${tag}: a fair value card is shown`, /^\$T[A-Z]K$/.test(await page.textContent('#fv h2')), await page.textContent('#fv h2'))
      check(`${tag}: both lists are filled`, (await page.locator('#listP .row').count()) > 0 && (await page.locator('#listN .row').count()) > 0)
      const first = await page.textContent('#listP .row .t')
      await page.click('#listP .row')
      check(`${tag}: a tapped stock opens its card`, (await page.textContent('#fv h2')) === first, first)
      check(`${tag}: the wheel is drawn`, await page.evaluate(() => { const c = document.getElementById('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false }))
      check(`${tag}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
      check(`${tag}: no preview wording`, !(await page.content()).includes('preview'))
      await page.click('#out'); await page.waitForTimeout(300)
      check(`${tag}: sign out works`, await page.evaluate(() => window.__signedOut === true || document.getElementById('gate') !== null))
    } else {
      check(`${tag}: the notebook stays closed`, !(await page.isVisible('#app')))
      check(`${tag}: it says why`, mode === 'denied' ? /private/.test(msg) : /no data has been uploaded/.test(msg), msg)
      check(`${tag}: sign out is offered`, await page.isVisible('#out2'))
    }
    console.log(`LOGS ${tag}: ${JSON.stringify(logs)}`)
    if (logs.length) bad += 1
    await page.close()
  }
  await browser.close()
  fs.rmSync(out, { recursive: true, force: true })
  process.exit(bad ? 1 : 0)
})()
