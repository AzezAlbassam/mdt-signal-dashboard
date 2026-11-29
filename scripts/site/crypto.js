// The snapshot travels through this public repository encrypted: a random AES-256-GCM key seals the data and
// RSA-OAEP (SHA-256) wraps that key for the Firebase service account's public key. Only the deploy workflow, which
// holds the service account's private key as a GitHub secret, can open it.
import crypto from 'node:crypto'

const OAEP = { padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }

export function seal(publicPem, data) {
  const key = crypto.randomBytes(32), iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const d = Buffer.concat([c.update(data), c.final()])
  return { v: 1, k: crypto.publicEncrypt({ key: publicPem, ...OAEP }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), d: d.toString('base64') }
}

export function open(privatePem, box) {
  if (box?.v !== 1) throw new Error('unknown snapshot format')
  const key = crypto.privateDecrypt({ key: privatePem, ...OAEP }, Buffer.from(box.k, 'base64'))
  const c = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'))
  c.setAuthTag(Buffer.from(box.tag, 'base64'))
  return Buffer.concat([c.update(Buffer.from(box.d, 'base64')), c.final()])
}

export const publicFromPrivate = (privatePem) => crypto.createPublicKey(privatePem).export({ type: 'spki', format: 'pem' })
