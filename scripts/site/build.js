// Builds the hosted AzizValue site (site/public/) from the same template as the claude.ai preview:
//   node scripts/site/build.js [out dir]
// The hosted page carries no data. It signs the owner in with Google (Firebase Auth), then reads the one snapshot
// document from Firestore, which the security rules give to the owner's account only.
import fs from 'node:fs'
import path from 'node:path'

const FIREBASE = '8.10.1' // Hosting's reserved URLs (/__/firebase/...) serve the SDK up to version 8, configured for the project

const GATE = `
<style>
.gate{min-height:70vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:24px 16px}
.gate .brand{font-size:46px}
.gate p{margin:0;font:600 16px/1.6 var(--f);color:var(--mut);max-width:34ch}
</style>
<div class="gate" id="gate" lang="en">
  <div class="brand">Aziz<i>Value</i></div>
  <p id="gmsg">A private notebook. Sign in to open it.</p>
  <button class="btn" id="in" type="button">Sign in with Google</button>
  <button class="btn sm" id="out2" type="button" hidden>Sign out</button>
</div>`

const LOADER = `
<script src="/__/firebase/${FIREBASE}/firebase-app.js"></script>
<script src="/__/firebase/${FIREBASE}/firebase-auth.js"></script>
<script src="/__/firebase/${FIREBASE}/firebase-firestore.js"></script>
<script src="/__/firebase/init.js"></script>
<script>
;(() => {
  const $ = (id) => document.getElementById(id)
  const say = (t) => { $('gmsg').textContent = t }
  const auth = firebase.auth()
  let started = false
  $('in').addEventListener('click', () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch((e) => say(e.code === 'auth/popup-closed-by-user' ? 'Sign-in was closed. Try again.' : 'Could not sign in: ' + e.message)))
  const out = () => auth.signOut().then(() => location.reload())
  $('out').addEventListener('click', out); $('out2').addEventListener('click', out)
  auth.onAuthStateChanged(async (user) => {
    if (started) return
    $('in').hidden = !!user; $('out2').hidden = !user
    if (!user) return say('A private notebook. Sign in to open it.')
    say('Opening the notebook…')
    try {
      const db = firebase.firestore()
      const [snap, ed] = await Promise.all([db.doc('site/snapshot').get(), db.doc('site/edits').get().catch(() => null)])
      if (!snap.exists) return say('You are signed in, but no data has been uploaded yet.')
      // the owner's own edits to his list (delete, favourite), the one document his browser may write (firestore.rules)
      const store = { ops: ed && ed.exists ? ed.data().ops || [] : [], save: (ops) => db.doc('site/edits').set({ ops, at: Date.now() }) }
      const data = JSON.parse(snap.data().json)
      // a stock's details live in one of 64 small documents, read the first time one of its stocks is opened
      const bucketOf = (sym) => 'b' + String([...sym].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 64).padStart(2, '0')
      const buckets = {}
      // '@signals', '@market': the indicators' and the Pring and index-zone panels' own documents, read the first time the Market page opens
      const getDetail = async (sym) => sym[0] === '@' ? (buckets[sym] ??= db.doc('site/' + sym.slice(1)).get().then((d) => (d.exists ? JSON.parse(d.data().json) : null))) : (await (buckets[bucketOf(sym)] ??= db.doc('site/d-' + bucketOf(sym)).get().then((d) => (d.exists ? JSON.parse(d.data().json) : {}))))[sym] ?? null
      started = true
      $('gate').hidden = true; $('app').hidden = false
      window.azStart(data, getDetail, store)
    } catch (e) {
      say(e.code === 'permission-denied' ? 'This notebook is private, and this account has no access to it.' : 'Could not load the data: ' + e.message)
    }
  })
})()
</script>`

export function hostedPage(template) {
  let t = template
  const swap = (a, b) => { if (t.split(a).length !== 2) throw new Error(`build mark not found exactly once: ${a.slice(0, 50)}`); t = t.replace(a, () => b) }
  const cut = (from, to, b) => { const i = t.indexOf(from), j = t.indexOf(to, i); if (i < 0 || j < 0) throw new Error(`build mark missing: ${from}`); t = t.slice(0, i) + b + t.slice(j + to.length) }
  cut('<!--PILL-->', '<!--/PILL-->', '<button class="btn sm" id="out" type="button">Sign out</button>')
  swap("${/*PREVIEW*/'This is a first preview of how the site will look. '}", '')
  swap('<div class="wrap" lang="en">', `${GATE}\n<div class="wrap" lang="en" id="app" hidden>`)
  swap(';(() => {\n  const SNAP = /*DATA*/null, DETAILS = /*DETAILS*/null, STORE = null // the preview has nowhere to save edits\n  const getDetail = async (sym) => DETAILS?.[bucketOf(sym)]?.[sym] ?? null\n', 'window.azStart = (SNAP, getDetail, STORE = null) => {\n')
  swap('})()\n</script>', `}\n</script>${LOADER}`)
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="robots" content="noindex,nofollow">\n<style>[hidden]{display:none!important}img{max-width:100%}</style>\n</head>\n<body>\n${t}\n</body>\n</html>\n`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] ?? 'site/public'
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'index.html'), hostedPage(fs.readFileSync('site/azizvalue.template.html', 'utf8')))
  console.log(`${out}/index.html built`)
}
