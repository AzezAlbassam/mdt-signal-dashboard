// Runs in the deploy workflow only (it needs the service account): opens site/data/snapshot.enc.json and writes it to
// Firestore: site/snapshot (one short row per stock, read when the site opens) and site/d-b00 … d-b63 (the stocks'
// details, each read the first time one of its stocks is opened), site/market (the Pring and index-zone panels, read
// when the Market page opens) and site/signals. Also prints the service account's PUBLIC key, which
// the snapshot builder needs to seal the next snapshot.
import fs from 'node:fs'
import zlib from 'node:zlib'
import { open, publicFromPrivate } from './crypto.js'

// A Firestore document holds 1 MiB (1,048,576 bytes: name, field names and values). POST-HOC 2026-12-08: 900e3 -> 1e6;
// site/snapshot reached 902,481 bytes with the S&P 500 panel at full coverage (deploy of ba8415f refused).
// POST-HOC 2026-12-08 (plan A4d): pring and izones left the list for their own document, site/market, as site/signals is.
export const LIMIT = 1e6
/** The Firestore documents of a snapshot: [[path, fields], ...]. */
export function documentsOf(snap) {
  if (snap.v !== 2 || !Array.isArray(snap.stocks) || !snap.stocks.length || !snap.details) throw new Error('not a version-2 snapshot with stocks')
  const docs = [['site/snapshot', { json: JSON.stringify({ v: snap.v, builtAt: snap.builtAt, stocks: snap.stocks, ...(snap.gone?.length ? { gone: snap.gone } : {}), ...(snap.funds ? { funds: snap.funds, shAt: snap.shAt ?? null } : {}), ...(snap.cpi ? { cpi: snap.cpi } : {}), ...(snap.cpiSa ? { cpiSa: snap.cpiSa, cpiSaSrc: snap.cpiSaSrc } : {}), ...(snap.idx ? { idx: snap.idx, cpiSrc: snap.cpiSrc, marketAt: snap.marketAt, race: snap.race, ...(snap.breadth ? { breadth: snap.breadth } : {}) } : {}), ...(snap.est ? { est: snap.est } : {}), ...(snap.contrib ? { contrib: snap.contrib } : {}), ...(snap.sectors ? { sectors: snap.sectors } : {}) }), builtAt: snap.builtAt, stocks: snap.stocks.length }]]
  for (const [bucket, stocks] of Object.entries(snap.details)) {
    if (!/^b\d\d$/.test(bucket)) throw new Error(`unexpected details bucket ${bucket}`)
    docs.push([`site/d-${bucket}`, { json: JSON.stringify(stocks), builtAt: snap.builtAt }])
  }
  if (snap.pring || snap.izones) docs.push(['site/market', { json: JSON.stringify({ pring: snap.pring, izones: snap.izones }), builtAt: snap.builtAt }]) // read when the Market page opens
  if (snap.signals) docs.push(['site/signals', { json: JSON.stringify(snap.signals), builtAt: snap.builtAt }]) // the Indicators tab, read when it opens
  for (const [path, d] of docs) if (Buffer.byteLength(d.json) > LIMIT) throw new Error(`${path} is over ${LIMIT / 1e3} KB`)
  return docs
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  console.log('Public key for sealing snapshots (safe to publish; saved as site/data/public-key.pem):')
  console.log(publicFromPrivate(sa.private_key))
  const file = 'site/data/snapshot.enc.json'
  if (!fs.existsSync(file)) { console.log('No sealed snapshot in the repository yet: nothing to upload.'); process.exit(0) }
  const docs = documentsOf(JSON.parse(zlib.gunzipSync(open(sa.private_key, JSON.parse(fs.readFileSync(file, 'utf8')))).toString('utf8')))
  const { default: admin } = await import('firebase-admin')
  admin.initializeApp({ credential: admin.credential.cert(sa) })
  const db = admin.firestore()
  // the details first, the list last: a visitor never opens a new list whose details are not there yet
  for (const [path, d] of [...docs.slice(1), docs[0]]) await db.doc(path).set(d)
  console.log(`Uploaded ${docs[0][1].stocks} stocks in ${docs.length} documents (built ${docs[0][1].builtAt}).`)
}
