// Encrypts a snapshot for the deploy workflow:  node scripts/site/seal.js site/data/public-key.pem snapshot.json > site/data/snapshot.enc.json
import fs from 'node:fs'
import { seal } from './crypto.js'
const [pem, file] = process.argv.slice(2)
if (!pem || !file) { console.error('usage: node scripts/site/seal.js <public-key.pem> <snapshot.json>'); process.exit(1) }
JSON.parse(fs.readFileSync(file, 'utf8')) // must be JSON before it is sealed
process.stdout.write(JSON.stringify(seal(fs.readFileSync(pem, 'utf8'), fs.readFileSync(file))))
