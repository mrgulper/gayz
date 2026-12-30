// The daily copies of clans, posts, maps and builds (api/_lib/dayCopies.js)
// with the real calls (firestoreRest.js) on Google's own Firestore emulator:
// a pretend database on this machine, never the real one. Runs in CI ("Daily
// copies"); by hand it needs Java 25: node scripts/check-day-copies.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const self = fileURLToPath(import.meta.url)
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gayz-copies-'))
  writeFileSync(path.join(dir, 'firestore.rules'), "rules_version = '2';\nservice cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if false; } } }\n")
  writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ firestore: { rules: 'firestore.rules' }, emulators: { firestore: { port: 8087 }, ui: { enabled: false }, singleProjectMode: false } }))
  const r = spawnSync('npx', ['--yes', 'firebase-tools@16.0.1', 'emulators:exec', '--only', 'firestore', '--project', 'demo-gayz', `node "${self}"`], { cwd: dir, stdio: 'inherit' })
  process.exit(r.status ?? 1)
}

const fs = await import('../api/_lib/firestoreRest.js')
const { fakeServerDb } = await import('../tests/fakeServerDb.js')
const { tryItAll } = await import('../tests/dayCopiesWorld.js')

const field = (v) => (typeof v === 'number' ? { integerValue: String(v) } : v && typeof v === 'object' ? { mapValue: { fields: fields(v) } } : { stringValue: v })
const fields = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, field(v)]))
const plain = (f) => (f.mapValue ? Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, v]) => [k, plain(v)])) : f.integerValue !== undefined ? Number(f.integerValue) : f.stringValue)

await tryItAll({
  fs,
  db: fakeServerDb(),
  put: (p, d) => fs.writeRaw(p, fields(d)),
  del: (p) => fs.removeDocs([p]),
  read: async (p) => { const [d] = await fs.rawDocs([p]); return d ? plain({ mapValue: { fields: d.fields } }) : null },
}, Date.now())
// Rewriting a save (the Time Machine too): only the version that was read.
await fs.writeRaw('saves/someone', fields({ data: { k: 'old' }, updatedAt: 1 }))
const was = await fs.readSave('someone')
assert.equal(await fs.writeSave('someone', { k: 'new' }, was.version, 2), true)
assert.equal(await fs.writeSave('someone', { k: 'too late' }, was.version, 3), false)
assert.deepEqual((await fs.readSave('someone')).data, { k: 'new' })
console.log('ok   copied, put back, dropped after 14 days, gone with the account')
