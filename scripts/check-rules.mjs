// Tries the Firestore rules (FIRESTORE_SECURITY_RULES in
// src/game/CloudSync.js) on Google's own emulator: a pretend database on this
// machine, never the real one. Runs in CI ("Database rules"); by hand it
// needs Java 25: node scripts/check-rules.mjs
//
// Started plain, it writes the rules to a temp folder and starts the
// emulator, which starts this same file again with FIRESTORE_EMULATOR_HOST.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROJECT = 'demo-gayz'
const FIREBASE_TOOLS = 'firebase-tools@16.0.1'
const self = fileURLToPath(import.meta.url)

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  const src = readFileSync(path.join(path.dirname(self), '../src/game/CloudSync.js'), 'utf8')
  const start = src.indexOf('FIRESTORE_SECURITY_RULES = `') + 'FIRESTORE_SECURITY_RULES = `'.length
  const rules = src.slice(start, src.indexOf('`', start))
  if (!rules.startsWith('rules_version') || rules.includes('\\') || rules.includes('${')) throw new Error('could not read the rules out of CloudSync.js')
  const dir = mkdtempSync(path.join(tmpdir(), 'gayz-rules-'))
  writeFileSync(path.join(dir, 'firestore.rules'), rules)
  writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ firestore: { rules: 'firestore.rules' }, emulators: { firestore: { port: 8085 }, ui: { enabled: false } } }))
  const r = spawnSync('npx', ['--yes', FIREBASE_TOOLS, 'emulators:exec', '--only', 'firestore', '--project', PROJECT, `node "${self}"`], { cwd: dir, stdio: 'inherit' })
  process.exit(r.status ?? 1)
}

const { initializeApp } = await import('firebase/app')
const fs = await import('firebase/firestore')
fs.setLogLevel('silent')
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':')

let n = 0
function as(uid) {
  const db = fs.getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'x' }, `app${++n}`))
  fs.connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid } } : {})
  return db
}
// Past the rules, the way the game's server writes.
async function seed(where, fields) {
  const res = await fetch(`http://${host}:${port}/v1/projects/${PROJECT}/databases/(default)/documents/${where}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  })
  if (!res.ok) throw new Error(`seed ${where}: ${res.status} ${await res.text()}`)
}

let failed = 0
async function check(what, want, run) {
  let got = 'allowed'
  try {
    await run()
  } catch (err) {
    got = err?.code === 'permission-denied' ? 'refused' : `error ${err?.code || err?.message}`
  }
  if (got !== want) failed++
  console.log(`${got === want ? 'ok  ' : 'FAIL'} ${what}: ${got}${got === want ? '' : `, wanted ${want}`}`)
}
const yes = (what, run) => check(what, 'allowed', run)
const no = (what, run) => check(what, 'refused', run)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const msg = (uid, more = {}) => ({ uid, nickname: 'Tester', text: 'hello', createdAt: Date.now(), ...more })
// Messages with one clock, the way postChat sends them.
function say(db, uid, room, where, { messages = [msg(uid)], clockId = `${uid}_${room}`, clock } = {}) {
  const batch = fs.writeBatch(db)
  let last
  for (const m of messages) batch.set((last = fs.doc(fs.collection(db, ...where))), m)
  batch.set(fs.doc(db, 'chatClock', clockId), clock || { at: fs.serverTimestamp(), msg: last.id })
  return batch.commit()
}

const ann = as('ann')
const bob = as('bob')
const guest = as(null)

await yes('a chat message', () => say(ann, 'ann', 'global', ['globalChat']))
await no('a second one straight away', () => say(ann, 'ann', 'global', ['globalChat']))
await yes('one in the other chat meanwhile', () => say(ann, 'ann', 'server', ['serverChat']))
await yes("somebody else's meanwhile", () => say(bob, 'bob', 'global', ['globalChat']))
await wait(1200)
await yes('another a second later', () => say(ann, 'ann', 'global', ['globalChat']))
await wait(1200)
await no('two in one go', () => say(ann, 'ann', 'global', ['globalChat'], { messages: [msg('ann'), msg('ann')] }))
await no('one without the clock', () => fs.addDoc(fs.collection(ann, 'globalChat'), msg('ann')))
await no("one with another chat's clock", () => say(ann, 'ann', 'global', ['globalChat'], { clockId: 'ann_server' }))
await no("one with somebody else's clock", () => say(ann, 'ann', 'global', ['globalChat'], { clockId: 'bob_global' }))
await no('a clock set back', () => fs.setDoc(fs.doc(ann, 'chatClock/ann_global'), { at: fs.Timestamp.fromMillis(0), msg: 'x' }))
await no('a clock taken away', () => fs.deleteDoc(fs.doc(ann, 'chatClock/ann_global')))
await no('a made-up chat', () => fs.setDoc(fs.doc(ann, 'chatClock/ann_other'), { at: fs.serverTimestamp(), msg: 'x' }))
await no('a message dated next year', () => say(ann, 'ann', 'global', ['globalChat'], { messages: [msg('ann', { createdAt: Date.now() + 365 * 86400000 })] }))
await no('a message as somebody else', () => say(ann, 'ann', 'global', ['globalChat'], { messages: [msg('bob')] }))
await no('a message from a guest', () => say(guest, 'ann', 'global', ['globalChat']))
await yes('and a normal one after all that', () => say(ann, 'ann', 'global', ['globalChat']))
await yes('a guest reading the chat', () => fs.getDocs(fs.collection(guest, 'globalChat')))

await seed('clans/c1/members/ann', { role: { stringValue: 'member' } })
await yes('clan chat from a member', () => say(ann, 'ann', 'clan', ['clans', 'c1', 'messages']))
await no('clan chat from a stranger', () => say(bob, 'bob', 'clan', ['clans', 'c1', 'messages']))
await seed('chatMutes/bob', { until: { integerValue: '0' } })
await wait(1200)
await no('a muted player', () => say(bob, 'bob', 'global', ['globalChat']))

for (const [where, field] of [['worldGoal/2026-W52', 'count'], ['storyVotes/2026-W52', 'a'], ['outbreak/2026-12', 'c4']]) {
  await no(`starting ${where}`, () => fs.setDoc(fs.doc(ann, where), { [field]: 1 }))
  await seed(where, { [field]: { integerValue: '5' } })
  await no(`adding to ${where}`, () => fs.setDoc(fs.doc(guest, where), { [field]: fs.increment(1) }, { merge: true }))
  await yes(`reading ${where}`, () => fs.getDoc(fs.doc(guest, where)))
}

await yes('my own save', () => fs.setDoc(fs.doc(ann, 'saves/ann'), { v: 1 }))
await no("somebody else's save, reading", () => fs.getDoc(fs.doc(bob, 'saves/ann')))
await no("somebody else's save, writing", () => fs.setDoc(fs.doc(bob, 'saves/ann'), { v: 2 }))

// Private info (noPrivate): tried on a Gallery comment, then once in each of
// the other places players write to each other.
await seed('gallery/pic1', { kind: { stringValue: 'photo' }, title: { stringValue: 'My photo' }, creatorUid: { stringValue: 'ann' }, creatorNickname: { stringValue: 'Ann' }, image: { stringValue: 'data:image/png;base64,AAAA' }, createdAt: { integerValue: '1' }, likes: { integerValue: '0' } })
const comment = (text) => fs.addDoc(fs.collection(bob, 'gallery/pic1/comments'), { uid: 'bob', nickname: 'Bob', text, createdAt: Date.now() })
for (const text of ['nice!', 'I got 10000000000 coins', 'wave 25 with 340 kills', 'add me #AB12CD', 'join https://gayz.vercel.app/?join=GANPCQ now', 'gayz.vercel.app.', 'discord.gg/kukR72Euj6', '1 2 3 4 5 6 7 8 9 10', 'hey @bob. nice', 'nice.me too', 'two\nlines']) await yes(`saying "${text}"`, () => comment(text))
for (const text of ['call 5551234567', '(555) 123-4567', 'my number is 555 123 4567 ok', 'me@gmail.com', 'go to https://evil.example/x', 'www.bad.example', 'bad.com', 'discord.gg/abcdef', 'https://gayz.vercel.app.evil.com/', 'gayz.vercel.app and bad.com', 'hi\nbad.com']) await no(`saying "${text}"`, () => comment(text))
await wait(1200)
await no('a phone number in chat', () => say(ann, 'ann', 'server', ['serverChat'], { messages: [msg('ann', { text: 'call 5551234567' })] }))
await no('a link in clan chat', () => say(ann, 'ann', 'clan', ['clans', 'c1', 'messages'], { messages: [msg('ann', { text: 'go to bad.com' })] }))
const today = Math.floor(Date.now() / 86400000)
const bottle = (n, text) => fs.setDoc(fs.doc(ann, `bottles/ann_${today}_${n}`), { fromUid: 'ann', fromNickname: 'Ann', text, day: today, n, rnd: 0.5, sentAt: Date.now(), reported: false })
await yes('a bottle', () => bottle(1, 'hello sailor'))
await no('an email in a bottle', () => bottle(2, 'write to me@gmail.com'))
const line = (text) => fs.setDoc(fs.doc(ann, `guestbook/bob/entries/ann_${today}`), { fromUid: 'ann', fromNickname: 'Ann', text, day: today, sentAt: Date.now(), reported: false })
await no('a phone number in a guestbook', () => line('call 555-123-4567'))
await yes('a guestbook line', () => line('nice profile'))
const post = (title) => fs.addDoc(fs.collection(ann, 'gallery'), { kind: 'photo', title, creatorUid: 'ann', creatorNickname: 'Ann', image: 'data:image/png;base64,AAAA', createdAt: Date.now(), likes: 0 })
await yes('a Gallery post', () => post('Sunset'))
await no('a link as its title', () => post('bad.com'))
const card = (note) => fs.setDoc(fs.doc(ann, 'postcards/bob/inbox/ann_pic1'), { fromUid: 'ann', fromNickname: 'Ann', postId: 'pic1', image: 'data:image/png;base64,AAAA', note, title: 'My photo', sentAt: Date.now() })
await no('a phone number on a postcard', () => card('call 5551234567'))
await yes('a postcard without a note', () => card(''))

// Gallery reports are written by the game's server only.
await no('reporting a post without the server', () => fs.setDoc(fs.doc(bob, 'gallery/pic1/reports/bob'), { reportedAt: 1 }))
await no('adding to its count', () => fs.updateDoc(fs.doc(bob, 'gallery/pic1'), { reports: fs.increment(1) }))
await no('its maker showing it again', () => fs.updateDoc(fs.doc(ann, 'gallery/pic1'), { hidden: false, reports: 0 }))
await no('reading who reported it', () => fs.getDocs(fs.collection(ann, 'gallery/pic1/reports')))

console.log(failed ? `${failed} wrong` : 'All rules do what they should.')
process.exit(failed ? 1 : 0)
