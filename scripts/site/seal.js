// Seals a snapshot for the deploy workflow (gzip, then scripts/site/crypto.js):
//   node scripts/site/seal.js site/data/public-key.pem snapshot.json > site/data/snapshot.enc.json
import fs from 'node:fs'
import zlib from 'node:zlib'
import { seal } from './crypto.js'
const [pem, file] = process.argv.slice(2)
if (!pem || !file) { console.error('usage: node scripts/site/seal.js <public-key.pem> <snapshot.json>'); process.exit(1) }
const snap = JSON.parse(fs.readFileSync(file, 'utf8')) // must be JSON before it is sealed
if (snap.v !== 2 || !Array.isArray(snap.stocks) || !snap.details) { console.error('not a version-2 snapshot (scripts/site/snapshot.js)'); process.exit(1) }
process.stdout.write(JSON.stringify(seal(fs.readFileSync(pem, 'utf8'), zlib.gzipSync(fs.readFileSync(file), { level: 9 }))))
