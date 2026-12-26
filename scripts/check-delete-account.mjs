// Deletes a pretend account with the game's real server code
// (api/_lib/deleteAccount.js + firestoreRest.js) on Google's own Firestore
// emulator: a pretend database on this machine, never the real one. Runs in
// CI ("Delete My Account"); by hand it needs Java 25:
// node scripts/check-delete-account.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const self = fileURLToPath(import.meta.url)
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gayz-delete-'))
  writeFileSync(path.join(dir, 'firestore.rules'), "rules_version = '2';\nservice cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if false; } } }\n")
  writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ firestore: { rules: 'firestore.rules' }, emulators: { firestore: { port: 8086 }, ui: { enabled: false }, singleProjectMode: false } }))
  const r = spawnSync('npx', ['--yes', 'firebase-tools@16.0.1', 'emulators:exec', '--only', 'firestore', '--project', 'demo-gayz', `node "${self}"`], { cwd: dir, stdio: 'inherit' })
  process.exit(r.status ?? 1)
}

const real = await import('../api/_lib/firestoreRest.js')
const { runDeletes, SETTLE_MS } = await import('../api/_lib/deleteAccount.js')
const { fakeServerDb } = await import('../tests/fakeServerDb.js')
const { ME, MY_PID, MY_NAME, worldBefore, worldAfter, serverBefore } = await import('../tests/deleteAccountWorld.js')

const ROOT = 'projects/gayz-aa69c/databases/(default)/documents'
const post = async (what, body) => {
  const res = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/${ROOT}:${what}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${what} ${res.status} ${await res.text()}`)
  return res.json()
}
const value = (v) => (typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v })
const plain = (f) => (f.integerValue !== undefined ? Number(f.integerValue) : f.stringValue)
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)))

const writes = Object.entries(worldBefore()).map(([p, d]) => ({ update: { name: `${ROOT}/${p}`, fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, value(v)])) } }))
for (let i = 0; i < writes.length; i += 400) await post('commit', { writes: writes.slice(i, i + 400) })

// The sign-in part (Firebase Authentication) isn't in this emulator.
const signIns = []
const fs = { ...real, deleteSignIn: async (uid) => { signIns.push(uid) } }
const db = fakeServerDb()
const now = Date.now()
Object.assign(db.root, serverBefore(now))
await runDeletes(db, fs, now)
let goes = 0
while (db.root.accountDeletes?.[ME]) {
  await runDeletes(db, fs, now + SETTLE_MS + goes, 50)
  const rec = db.root.accountDeletes?.[ME]
  if (rec?.err) throw new Error(`step ${rec.step}: ${rec.err}`)
  if (++goes > 500) throw new Error(`never finished, at step ${rec?.step}`)
}

const rows = await post('runQuery', { structuredQuery: { from: [{ allDescendants: true }], limit: 5000 } })
const left = Object.fromEntries(rows.filter((r) => r.document).map((r) => [r.document.name.split('/documents/')[1], sorted(Object.fromEntries(Object.entries(r.document.fields || {}).map(([k, f]) => [k, plain(f)])))]))
const want = Object.fromEntries(Object.entries(worldAfter()).map(([p, d]) => [p, sorted(d)]))
assert.deepEqual(sorted(left), sorted(want))
for (const mine of [ME, MY_PID, MY_NAME]) assert.ok(!JSON.stringify(db.root).includes(mine), `${mine} is still on the server`)
assert.deepEqual(signIns, [ME, ME])
console.log(`ok   the account is gone, everything else is as it was (${goes} goes, ${Object.keys(left).length} docs left)`)
