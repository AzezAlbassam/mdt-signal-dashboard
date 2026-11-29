import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { seal, open, publicFromPrivate } from '../scripts/site/crypto.js'
import { buildSnapshot } from '../scripts/site/snapshot.js'
import { hostedPage } from '../scripts/site/build.js'

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })

test('a sealed snapshot opens only with the private key, and not after tampering', () => {
  const data = Buffer.from(JSON.stringify({ stocks: [{ s: 'NVDA', c: 149.3 }], note: 'x'.repeat(5000) }))
  const box = seal(publicFromPrivate(privateKey), data)
  assert.ok(!JSON.stringify(box).includes('NVDA'))
  assert.deepEqual(open(privateKey, box), data)
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey
  assert.throws(() => open(other, box))
  const bad = Buffer.from(box.d, 'base64'); bad[3] ^= 1
  assert.throws(() => open(privateKey, { ...box, d: bad.toString('base64') }))
  assert.throws(() => open(privateKey, { ...box, v: 2 }), /unknown snapshot format/)
})

test('the snapshot takes the newest fair value and quote, and marks weak estimates by the page rule', () => {
  const at = Date.UTC(2026, 10, 27, 9)
  const snap = buildSnapshot({
    now: at + 1000,
    favourites: ['NASDAQ:AAA', 'NYSE:BBB', 'NASDAQ:CCC', 'NASDAQ:DDD', 'NASDAQ:EEE'],
    fvlog: [{ m2026_10: { NASDAQ_AAA: { sym: 'NASDAQ:AAA', fair: 90, day: '2026-10-05', weak: false } }, m2026_11: { NASDAQ_AAA: { sym: 'NASDAQ:AAA', fair: 120, day: '2026-11-10', weak: false }, NYSE_BBB: { sym: 'NYSE:BBB', fair: 50, day: '2026-11-10', weak: true } } },
      { m2026_11: { NASDAQ_CCC: { sym: 'NASDAQ:CCC', fair: 300, day: '2026-11-10', weak: false }, NASDAQ_EEE: { sym: 'NASDAQ:EEE', fair: 10, day: '2026-11-10', weak: false } } }],
    qsnap: [{ rows: { a: { sym: 'NASDAQ:AAA', at: at - 864e5, row: { close: 90, description: 'Old' } }, a2: { sym: 'NASDAQ:AAA', at, row: { close: 100, change: -1.234, description: 'Aaa Inc', sector: 'Tech', net_income_ttm: 5 } },
      b: { sym: 'NYSE:BBB', at, row: { close: 40, net_income_ttm: -3 } }, c: { sym: 'NASDAQ:CCC', at, row: { close: 100, net_income_ttm: 1 } }, d: { sym: 'NASDAQ:DDD', at, row: { close: 7 } } } }],
    fresh: { 'NASDAQ:EEE': { close: 9.5, net_income_ttm: null } },
  })
  const by = Object.fromEntries(snap.stocks.map((o) => [o.s, o]))
  assert.deepEqual(by.AAA, { s: 'AAA', x: 'NASDAQ', n: 'Aaa Inc', sec: 'Tech', c: 100, ch: -1.23, f: 120, fd: '2026-11-10', w: false, p: true, at: '2026-11-27' })
  assert.equal(by.BBB.w, true) // logged weak
  assert.equal(by.BBB.p, false)
  assert.equal(by.CCC.w, true) // +200% from the price: over the 60% rule though logged as sound
  assert.equal(by.EEE.c, 9.5) // today's quote replaces a missing saved one
  assert.deepEqual(snap.skipped, ['NASDAQ:DDD']) // no fair value logged
})

test('the hosted page carries no data, asks for sign-in, and keeps every build mark', () => {
  const template = fs.readFileSync('site/azizvalue.template.html', 'utf8')
  const page = hostedPage(template)
  assert.ok(page.includes('window.azStart = (DATA) => {'))
  assert.ok(!page.includes('/*DATA*/') && !page.includes('Design preview') && !page.includes('first preview') && !page.includes('jsdelivr'))
  assert.ok(page.includes('[hidden]{display:none!important}')) // .wrap and .gate set display, which would un-hide them
  assert.ok(page.includes('id="app" hidden') && page.includes("doc('site/snapshot')") && page.includes('/__/firebase/init.js'))
  assert.throws(() => hostedPage(template.replace('<!--PILL-->', '')), /build mark/)
  assert.doesNotThrow(() => new Function(page.match(/<script>\n([\s\S]*?)<\/script>/)[1])) // the app script still parses
})

test('the rules template gives the site document to the owner only', () => {
  const rules = fs.readFileSync('site/firestore.rules.template', 'utf8')
  assert.match(rules, /match \/site\/\{doc\}[\s\S]*email_verified == true[\s\S]*== "__OWNER_EMAIL__"[\s\S]*allow write: if false/)
  assert.match(rules, /match \/\{document=\*\*\}[\s\S]*allow read, write: if false/)
})
