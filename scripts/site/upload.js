// Runs in the deploy workflow only (it needs the service account): opens site/data/snapshot.enc.json and writes it to
// Firestore as site/snapshot, the one document the site reads. Also prints the service account's PUBLIC key, which the
// snapshot builder needs to seal the next snapshot.
import fs from 'node:fs'
import { open, publicFromPrivate } from './crypto.js'

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
console.log('Public key for sealing snapshots (safe to publish; save it as site/data/public-key.pem):')
console.log(publicFromPrivate(sa.private_key))
const file = 'site/data/snapshot.enc.json'
if (!fs.existsSync(file)) { console.log('No sealed snapshot in the repository yet: nothing to upload.'); process.exit(0) }
const json = open(sa.private_key, JSON.parse(fs.readFileSync(file, 'utf8'))).toString('utf8')
const snap = JSON.parse(json)
if (!Array.isArray(snap.stocks) || !snap.stocks.length) throw new Error('the snapshot has no stocks')
if (Buffer.byteLength(json) > 900e3) throw new Error('the snapshot is over 900 KB: a Firestore document holds 1 MB')
const { default: admin } = await import('firebase-admin')
admin.initializeApp({ credential: admin.credential.cert(sa) })
await admin.firestore().doc('site/snapshot').set({ json, builtAt: snap.builtAt, stocks: snap.stocks.length })
console.log(`Uploaded ${snap.stocks.length} stocks (built ${snap.builtAt}).`)
