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

const src = readFileSync(path.join(path.dirname(self), '../src/game/CloudSync.js'), 'utf8')
const start = src.indexOf('FIRESTORE_SECURITY_RULES = `') + 'FIRESTORE_SECURITY_RULES = `'.length
const rules = src.slice(start, src.indexOf('`', start))
if (!rules.startsWith('rules_version') || rules.includes('\\') || rules.includes('${')) throw new Error('could not read the rules out of CloudSync.js')

if (!process.env.FIRESTORE_EMULATOR_HOST) {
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
  let why = ''
  try {
    await run()
  } catch (err) {
    why = String(err?.message || '').slice(0, 300)
    got = err?.code === 'permission-denied' ? 'refused' : `error ${err?.code || err?.message}`
  }
  if (got !== want) failed++
  console.log(`${got === want ? 'ok  ' : 'FAIL'} ${what}: ${got}${got === want ? '' : `, wanted ${want} ${why}`}`)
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

// A new post with today's count beside it, the way postCounted sends them.
// `n`: the number it says; `last`: the post it names; `more`: other writes.
const counts = {}
function posted(db, uid, kind, where, data, { n, last, more = [], count = {} } = {}) {
  const key = `${uid}_${kind}`
  const batch = fs.writeBatch(db)
  const ref = fs.doc(db, where)
  batch.set(ref, data)
  for (const [w, d] of more) batch.set(fs.doc(db, w), d)
  const next = n ?? (counts[key] || 0) + 1
  batch.set(fs.doc(db, `postDays/${key}`), { kind, n: next, at: fs.serverTimestamp(), last: last ?? where, ...count })
  return batch.commit().then(() => { counts[key] = next })
}
let made = 0
const newId = () => `new${++made}`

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
const comment = (text) => posted(bob, 'bob', 'comment', `gallery/pic1/comments/${newId()}`, { uid: 'bob', nickname: 'Bob', text, createdAt: Date.now() })
for (const text of ['nice!', 'I got 10000000000 coins', 'wave 25 with 340 kills', 'add me #AB12CD', 'join https://gayz.vercel.app/?join=GANPCQ now', 'gayz.vercel.app.', 'discord.gg/kukR72Euj6', '1 2 3 4 5 6 7 8 9 10', 'hey @bob. nice', 'nice.me too', 'two\nlines']) await yes(`saying "${text}"`, () => comment(text))
for (const text of ['call 5551234567', '(555) 123-4567', 'my number is 555 123 4567 ok', 'me@gmail.com', 'go to https://evil.example/x', 'www.bad.example', 'bad.com', 'discord.gg/abcdef', 'https://gayz.vercel.app.evil.com/', 'gayz.vercel.app and bad.com', 'hi\nbad.com']) await no(`saying "${text}"`, () => comment(text))
await wait(1200)
await no('a phone number in chat', () => say(ann, 'ann', 'server', ['serverChat'], { messages: [msg('ann', { text: 'call 5551234567' })] }))
await no('a link in clan chat', () => say(ann, 'ann', 'clan', ['clans', 'c1', 'messages'], { messages: [msg('ann', { text: 'go to bad.com' })] }))
const today = Math.floor(Date.now() / 86400000)
const bottle = (n, text) => fs.setDoc(fs.doc(ann, `bottles/ann_${today}_${n}`), { fromUid: 'ann', fromNickname: 'Ann', text, day: today, n, rnd: 0.5, sentAt: Date.now(), reported: false })
await yes('a bottle', () => bottle(1, 'hello sailor'))
await no('an email in a bottle', () => bottle(2, 'write to me@gmail.com'))
const line = (text) => posted(ann, 'ann', 'sign', `guestbook/bob/entries/ann_${today}`, { fromUid: 'ann', fromNickname: 'Ann', text, day: today, sentAt: Date.now(), reported: false })
await no('a phone number in a guestbook', () => line('call 555-123-4567'))
await yes('a guestbook line', () => line('nice profile'))
const picture = (uid, title = 'Sunset') => ({ kind: 'photo', title, creatorUid: uid, creatorNickname: 'Ann', image: 'data:image/png;base64,AAAA', createdAt: Date.now(), likes: 0 })
const post = (title) => posted(ann, 'ann', 'gallery', `gallery/${newId()}`, picture('ann', title))
await yes('a Gallery post', () => post('Sunset'))
await no('a link as its title', () => post('bad.com'))
const card = (note) => posted(ann, 'ann', 'card', 'postcards/bob/inbox/ann_pic1', { fromUid: 'ann', fromNickname: 'Ann', postId: 'pic1', image: 'data:image/png;base64,AAAA', note, title: 'My photo', sentAt: Date.now() })
await no('a phone number on a postcard', () => card('call 5551234567'))
await yes('a postcard without a note', () => card(''))

// Gallery reports are written by the game's server only.
await no('reporting a post without the server', () => fs.setDoc(fs.doc(bob, 'gallery/pic1/reports/bob'), { reportedAt: 1 }))
await no('adding to its count', () => fs.updateDoc(fs.doc(bob, 'gallery/pic1'), { reports: fs.increment(1) }))
await no('its maker showing it again', () => fs.updateDoc(fs.doc(ann, 'gallery/pic1'), { hidden: false, reports: 0 }))
await no('reading who reported it', () => fs.getDocs(fs.collection(ann, 'gallery/pic1/reports')))

// Reports on guestbook lines and bottles: the server's too.
await no('hiding a guestbook line alone', () => fs.updateDoc(fs.doc(bob, `guestbook/bob/entries/ann_${today}`), { reported: true }))
await no('hiding a bottle alone', () => fs.updateDoc(fs.doc(bob, `bottles/ann_${today}_1`), { reported: true }))
await no('adding to its reports', () => fs.updateDoc(fs.doc(bob, `bottles/ann_${today}_1`), { reports: 10 }))
await yes('the owner of a guestbook deleting a line', () => fs.deleteDoc(fs.doc(bob, `guestbook/bob/entries/ann_${today}`)))

// Daily posting limits (postDays, PostCounted.js), as somebody new.
const cat = as('cat')
const pic = (opts, id = newId()) => posted(cat, 'cat', 'gallery', `gallery/${id}`, picture('cat'), opts)
await yes('reading my own count before there is one', () => fs.getDoc(fs.doc(cat, 'postDays/cat_gallery')))
await no("reading somebody else's count", () => fs.getDoc(fs.doc(cat, 'postDays/ann_gallery')))
await no('a post without a count', () => fs.setDoc(fs.doc(cat, 'gallery/none'), picture('cat')))
await yes('a post with its count', () => pic())
await no('the same number again', () => pic({ n: 1 }))
await no('a number too far', () => pic({ n: 3 }))
await no('a count that names another post', () => pic({ last: 'gallery/other' }))
await no('two posts on one count', () => pic({ more: [['gallery/second', picture('cat')]] }))
await no('a count with junk in it', () => pic({ count: { junk: 'x'.repeat(1000) } }))
await no('a count set back', () => pic({ count: { at: fs.Timestamp.fromMillis(0) } }))
await no('a made-up kind of count', () => fs.setDoc(fs.doc(cat, 'postDays/cat_other'), { kind: 'other', n: 1, at: fs.serverTimestamp(), last: 'x' }))
await no("somebody else's count", () => fs.setDoc(fs.doc(cat, 'postDays/bob_gallery'), { kind: 'gallery', n: 1, at: fs.serverTimestamp(), last: 'x' }))
await no('taking the count away', () => fs.deleteDoc(fs.doc(cat, 'postDays/cat_gallery')))
for (let i = 2; i <= 10; i++) await yes(`post ${i} of the day`, () => pic())
await no('post 11 of the day', () => pic())
await seed('postDays/cat_gallery', { kind: { stringValue: 'gallery' }, n: { integerValue: '10' }, at: { timestampValue: new Date(Date.now() - 86400000).toISOString() }, last: { stringValue: 'x' } })
counts.cat_gallery = 0
await no('going on from yesterday', () => pic({ n: 11 }))
await yes('the first one of a new day', () => pic())

// Every other counted thing: fine with its count, refused without.
const now = Date.now()
await seed('clans/c2', { leaderId: { stringValue: 'cat' }, name: { stringValue: 'Cats' }, nameLower: { stringValue: 'cats' } })
await seed('clans/c2/members/cat', { role: { stringValue: 'owner' }, nickname: { stringValue: 'Cat' }, joinedAt: { integerValue: '1' } })
await seed('gallery/catpic', { kind: { stringValue: 'photo' }, creatorUid: { stringValue: 'cat' }, image: { stringValue: 'data:image/png;base64,AAAA' } })
const clan = { name: 'New Clan', nameLower: 'new clan', leaderId: 'cat', leaderNickname: 'Cat', createdAt: now }
const listing = { sellerUid: 'cat', sellerName: 'Cat', skinId: 'fox', price: 5, createdAt: now, status: 'active', claimed: false }
const auction = { sellerUid: 'cat', sellerName: 'Cat', skinId: 'fox', startPrice: 5, bid: 0, bidderUid: '', bidderName: '', bids: 0, createdAt: now, endsAt: now + 7200000, status: 'open', sellerPaid: false }
const clip = { kind: 'youtube', title: 'Clip', creatorUid: 'cat', creatorNickname: 'Cat', createdAt: now, reports: 0, youtubeId: 'abcdefghijk' }
const gifClip = { kind: 'gif', title: 'Gif', creatorUid: 'cat', creatorNickname: 'Cat', createdAt: now, reports: 0, thumb: 'data:image/jpeg;base64,AAAA' }
const things = [
  ['map', 'sharedMaps/ABC234', { name: 'Map', creatorUid: 'cat', creatorNickname: 'Cat', base: 'blank', data: 'x', blockCount: 1, createdAt: now, likes: 0, plays: 0 }],
  ['sell', 'marketListings/m1', listing],
  ['sell', 'auctions/a1', auction],
  ['trade', 'skinTrades/12345', { code: '12345', fromUid: 'cat', fromName: 'Cat', give: 'fox', want: 'wolf', status: 'open', createdAt: now, acceptorUid: '', acceptorName: '', acceptedAt: 0, doneAt: 0, acceptorPaid: false }],
  ['friend', 'friendRequests/bob/incoming/cat', { fromNickname: 'Cat', sentAt: now }],
  ['clan', 'clans/newclan', clan],
  ['invite', 'clanInvites/bob/incoming/c2', { clanName: 'Cats', invitedAt: now }],
  ['join', 'clans/c1/joinRequests/cat', { nickname: 'Cat', requestedAt: now }],
  ['card', 'postcards/bob/inbox/cat_catpic', { fromUid: 'cat', fromNickname: 'Cat', postId: 'catpic', image: 'data:image/png;base64,AAAA', note: '', title: 'Pic', sentAt: now }],
  ['mail', 'friendMail/bob/inbox/gift_cat_2026-12-25', { kind: 'gift', fromUid: 'cat', fromNickname: 'Cat', day: '2026-12-25', coins: 5, item: '', itemCount: 0, stat: '', target: 0, note: '', sentAt: now }],
  ['tv', 'tvClips/t1', clip],
  ['room', 'buildRooms/ROOM01', { hostUid: 'cat', hostName: 'Cat', name: 'Our Town', base: 'blank', data: 'x', createdAt: now }],
]
for (const [kind, where, data] of things) {
  await no(`${where} without its count`, () => fs.setDoc(fs.doc(cat, where), data))
  if (!where.startsWith('tvClips') && !where.startsWith('auctions')) await no(`${where} with junk in it`, () => posted(cat, 'cat', kind, where, { ...data, junk: 'x' }))
  await yes(`${where} with its count`, () => posted(cat, 'cat', kind, where, data))
}
await yes('a GIF clip', () => posted(cat, 'cat', 'tv', 'tvClips/t2', gifClip, { more: [['tvGifs/t2', { creatorUid: 'cat', gif: 'data:image/gif;base64,AAAA' }]] }))
await no('two clips on one count', () => posted(cat, 'cat', 'tv', 'tvClips/t3', clip, { more: [['tvClips/t4', clip]] }))
await yes('the third clip', () => posted(cat, 'cat', 'tv', 'tvClips/t5', clip))
await no('the fourth clip', () => posted(cat, 'cat', 'tv', 'tvClips/t6', clip))
await no('a listing and an auction on one count', () => posted(cat, 'cat', 'sell', 'marketListings/m2', listing, { more: [['auctions/a2', auction]] }))
await no('invites to two players on one count', () => posted(cat, 'cat', 'invite', 'clanInvites/ann/incoming/c2', { clanName: 'Cats', invitedAt: now }, { more: [['clanInvites/dan/incoming/c2', { clanName: 'Cats', invitedAt: now }]] }))
await yes('becoming the owner of my new clan', () => fs.setDoc(fs.doc(cat, 'clans/newclan/members/cat'), { nickname: 'Cat', joinedAt: now, role: 'owner' }))
await no('an old community build', () => fs.setDoc(fs.doc(cat, 'communityBuilds/b1'), { creatorUid: 'cat', name: 'x', creatorNickname: 'Cat', blocks: [], hotbar: [], blockCount: 0, createdAt: now }))
await no('junk in a chat message', async () => { await wait(1200); return say(cat, 'cat', 'global', ['globalChat'], { messages: [msg('cat', { junk: 'x'.repeat(5000) })] }) })
await yes('a chat message with a name style and a frame', async () => { await wait(1200); return say(cat, 'cat', 'global', ['globalChat'], { messages: [msg('cat', { ns: 'rainbow', fr: 'gold' })] }) })

// Build Together rooms: the code is the key, the host can put somebody out,
// and after 30 days the room is closed.
const DAY = 86400000
const roomRef = (db, ...more) => fs.doc(db, 'buildRooms', 'ROOM01', ...more)
const change = (uid) => ({ uid, name: 'Tester', ops: '[]', at: now })
const spot = { name: 'Tester', x: 1, y: 1, z: 1, yaw: 0, at: now }
const dan = as('dan')
await no('a list of the rooms', () => fs.getDocs(fs.collection(dan, 'buildRooms')))
await no('a list of the rooms of one host', () => fs.getDocs(fs.query(fs.collection(dan, 'buildRooms'), fs.where('hostUid', '==', 'cat'))))
await yes('a room by its code', () => fs.getDoc(roomRef(dan)))
await yes('a code without a room', () => fs.getDoc(fs.doc(dan, 'buildRooms/NOROOM')))
await no('a room without an account', () => fs.getDoc(roomRef(guest)))
await yes('changing something in it', () => fs.setDoc(roomRef(dan, 'edits', 'e1'), change('dan')))
await yes('being in it', () => fs.setDoc(roomRef(dan, 'players', 'dan'), spot))
await yes('seeing the changes', () => fs.getDocs(fs.collection(dan, 'buildRooms/ROOM01/edits')))
await yes('seeing who is there', () => fs.getDocs(fs.collection(dan, 'buildRooms/ROOM01/players')))
await no("a change in somebody else's name", () => fs.setDoc(roomRef(dan, 'edits', 'e2'), change('cat')))
await no('a change in a room that is not there', () => fs.setDoc(fs.doc(dan, 'buildRooms/NOROOM/edits/e1'), change('dan')))
await no('a friend putting somebody out', () => fs.updateDoc(roomRef(dan), { out: ['bob'] }))
await no("a friend taking somebody else's figure away", () => fs.deleteDoc(roomRef(ann, 'players', 'dan')))
await no('the host changing the map of the room', () => fs.updateDoc(roomRef(cat), { data: 'y' }))
await no('the host changing how old the room is', () => fs.updateDoc(roomRef(cat), { createdAt: now + DAY }))
await yes('the host putting somebody out', () => fs.updateDoc(roomRef(cat), { out: fs.arrayUnion('dan') }))
await yes('and their figure', () => fs.deleteDoc(roomRef(cat, 'players', 'dan')))
await no('the room again after that', () => fs.getDoc(roomRef(dan)))
await no('a change after that', () => fs.setDoc(roomRef(dan, 'edits', 'e3'), change('dan')))
await no('being in it after that', () => fs.setDoc(roomRef(dan, 'players', 'dan'), spot))
await no('seeing the changes after that', () => fs.getDocs(fs.collection(dan, 'buildRooms/ROOM01/edits')))
await no('letting myself back in', () => fs.updateDoc(roomRef(dan), { out: [] }))
await no('making the same room again over it', () => posted(dan, 'dan', 'room', 'buildRooms/ROOM01', { hostUid: 'dan', hostName: 'Dan', name: 'x', base: 'blank', data: 'x', createdAt: now }))
await yes('everybody else goes on', () => fs.setDoc(roomRef(bob, 'edits', 'e4'), change('bob')))
await yes('and the host', () => fs.getDoc(roomRef(cat)))
const oldRoom = (days) => seed('buildRooms/OLD001', { hostUid: { stringValue: 'cat' }, hostName: { stringValue: 'Cat' }, name: { stringValue: 'x' }, base: { stringValue: 'blank' }, data: { stringValue: 'x' }, createdAt: { integerValue: String(now - days * DAY) } })
await oldRoom(29)
await yes('a room of 29 days', () => fs.getDoc(fs.doc(bob, 'buildRooms/OLD001')))
await oldRoom(31)
await no('a room of 31 days', () => fs.getDoc(fs.doc(bob, 'buildRooms/OLD001')))
await no('a change in a room of 31 days', () => fs.setDoc(fs.doc(bob, 'buildRooms/OLD001/edits/e1'), change('bob')))
await no('a room from next year', () => posted(cat, 'cat', 'room', 'buildRooms/ROOM02', { hostUid: 'cat', hostName: 'Cat', name: 'x', base: 'blank', data: 'x', createdAt: now + 365 * DAY }))

// Trade numbers come back 30 days later, unless a skin is still waiting.
const offer = (uid, more = {}) => ({ code: '55555', fromUid: uid, fromName: 'Tester', give: 'fox', want: 'wolf', status: 'open', createdAt: now, acceptorUid: '', acceptorName: '', acceptedAt: 0, doneAt: 0, acceptorPaid: false, ...more })
const oldOffer = (days, more = {}) => {
  const d = offer('ann', { createdAt: now - days * DAY, ...more })
  return seed('skinTrades/55555', Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : { integerValue: String(v) }])))
}
const again = (more) => posted(dan, 'dan', 'trade', 'skinTrades/55555', offer('dan', more))
const accept = () => fs.updateDoc(fs.doc(bob, 'skinTrades/55555'), { status: 'accepted', acceptorUid: 'bob', acceptorName: 'Bob', acceptedAt: now })
await oldOffer(29)
await no('a number that is still in use', () => again())
await yes('accepting an offer of 29 days', () => accept())
await oldOffer(31)
await no('accepting an offer of 31 days', () => accept())
await no('taking its number without a count', () => fs.setDoc(fs.doc(dan, 'skinTrades/55555'), offer('dan')))
await no('taking its number for an offer from long ago', () => again({ createdAt: now - 40 * DAY }))
await no('taking its number for an offer from next year', () => again({ createdAt: now + 365 * DAY }))
await no("taking its number in somebody else's name", () => again({ fromUid: 'cat' }))
await yes('taking its number', () => again())
await yes('and somebody accepts the new offer', () => accept())
for (const [what, more, free] of [
  ['accepted', { status: 'accepted', acceptorUid: 'bob' }, false],
  ['done, a skin still waiting', { status: 'done', acceptorUid: 'bob' }, false],
  ['cancelled, a skin still waiting', { status: 'cancelled', acceptorUid: 'bob' }, false],
  ['done and collected', { status: 'done', acceptorUid: 'bob', acceptorPaid: true }, true],
  ['cancelled before anybody accepted', { status: 'cancelled' }, true],
  ['done with an account that is gone', { status: 'done', acceptorUid: 'deleted' }, true],
]) {
  await oldOffer(31, more)
  await (free ? yes : no)(`an old number: ${what}`, () => again())
}
await oldOffer(29, { status: 'done', acceptorUid: 'bob', acceptorPaid: true })
await no('a finished one that is not old yet', () => again())
await oldOffer(31, { status: 'cancelled', acceptorUid: 'bob' })
await yes('a skin that waited is still there to collect', () => fs.updateDoc(fs.doc(bob, 'skinTrades/55555'), { acceptorPaid: true }))

// Which Player ID belongs to whom: only the server says so.
await yes('looking whose Player ID it is', () => fs.getDoc(fs.doc(dan, 'playerIds/BOB123')))
await no('taking a Player ID myself', () => fs.setDoc(fs.doc(dan, 'playerIds/DAN123'), { uid: 'dan', at: now }))
await seed('playerIds/DAN123', { uid: { stringValue: 'dan' }, at: { integerValue: '1' } })
await no('dropping one myself', () => fs.deleteDoc(fs.doc(dan, 'playerIds/DAN123')))

// The leaderboard, the weekly one and the poll take their own fields only.
// `full` is everything _pushOnlineStats can send: rules stop working past a
// certain amount of checking, so the biggest entry has to be tried.
const full = {
  name: 'Cat', ns: 'rainbow', playerId: 'CAT123', region: 'eu', bio: 'x'.repeat(5000), updatedAt: now, hideClan: true,
  bestNight: 5, bestKills: 5, bestKillStreak: 5, achievementCount: 5, totalKills: 5, totalDeaths: 5, totalRuns: 5, xp: 5, lifetimePlaytimeSeconds: 5, longestSurvivalMs: 5,
  clanId: 'c2', clanXp: 5, clanXpClan: 'c2', clanXpMonth: '2026-12', cwClan: 'c2', cwW: '2026-12-21', cwPW: '2026-12-14', cwM: '2026-12', cwPM: '2026-11', cwWP: 5, cwPWP: 5, cwMP: 5, cwPMP: 5,
  speedrunMs: 90000, parkourMs: 90000, duelRating: 1000, duelWins: 5, favoriteDifficulty: 'hard', lastRunSurvived: true, lastRunNight: 5, lastRunKills: 5, lastRunCoins: 5,
  bestRunNight: 5, bestRunKills: 5, bestRunCoins: 5, bestRunDifficulty: 'hard', bestRunLoadout: 'tank', firstPlayedDate: '2026-12-01', accountCreatedAt: now, todayKills: 5, todayMinutes: 5,
}
const row = (more = {}, uid = 'cat') => fs.setDoc(fs.doc(cat, `leaderboard/${uid}`), { ...full, ...more })
await yes('my whole leaderboard entry', () => row())
await yes('and again', () => row({ bestNight: 6 }))
await yes('saying I am online', () => fs.setDoc(fs.doc(cat, 'leaderboard/cat'), { lastActiveAt: now, doNotDisturb: false, manualIdle: false }, { merge: true }))
await yes('my entry after that', () => row())
await no("somebody else's entry", () => row({}, 'bob'))
await no('junk on the leaderboard', () => row({ junk: 'x'.repeat(1000) }))
await seed('playerIds/BOB123', { uid: { stringValue: 'bob' }, at: { integerValue: '1' } })
for (const [k, v] of [['ns', 'x'.repeat(100)], ['totalKills', 'lots'], ['totalKills', '5'], ['totalDeaths', -1], ['xp', '9'], ['updatedAt', 'now'], ['hideClan', 'x'.repeat(100)], ['clanId', 'x'.repeat(1000)], ['clanId', 5], ['bio', 'x'.repeat(5001)], ['bio', 5], ['todayMinutes', 'x'],
  ['name', 'x'.repeat(25)], ['name', ['x']], ['region', 'moon'], ['playerId', 'x'], ['playerId', 'BOB123'], ['bestNight', 1000], ['bestNight', '5'], ['achievementCount', 1001], ['speedrunMs', 999], ['speedrunMs', 'fast'], ['parkourMs', 36000000], ['clanXpClan', ['c2']], ['cwW', 'x'.repeat(10)], ['cwPM', 5], ['cwWP', -5],
  ['favoriteDifficulty', 'x'], ['bestRunLoadout', 'wizard'], ['lastRunSurvived', 'yes'], ['firstPlayedDate', 'x'.repeat(100)], ['clanTag', 'LONGTAG']]) await no(`a wrong ${k} (${String(v).slice(0, 12)})`, () => row({ [k]: v }))
await no('an entry without its best wave', () => fs.setDoc(fs.doc(cat, 'leaderboard/cat'), { name: 'Cat', bestKills: 5, bestKillStreak: 5, achievementCount: 5 }))
await yes('a small entry from a new player', () => fs.setDoc(fs.doc(cat, 'leaderboard/cat'), { name: 'Cat', bestNight: 0, bestKills: 0, bestKillStreak: 0, achievementCount: 0, bio: '', updatedAt: now }))
await yes('the biggest numbers and a bio with lines', () => row({ bestNight: 999, achievementCount: 1000, speedrunMs: 1000, parkourMs: 35999999, name: 'x'.repeat(24), bio: 'one\ntwo', region: 'oceania', favoriteDifficulty: 'nightmare' }))
await no('junk while saying I am online', () => fs.setDoc(fs.doc(cat, 'leaderboard/cat'), { lastActiveAt: now, junk: 'x' }, { merge: true }))
const week = (where, more = {}) => fs.setDoc(fs.doc(cat, `weeklyLeaderboard/${where}/entries/cat`), { name: 'Cat', progress: 5, updatedAt: now, ...more })
const year = new Date().getUTCFullYear()
await yes('the weekly board', () => week(`${year}-W52`))
await yes('its first week', () => week(`${year}-W1`))
await no('junk on the weekly board', () => week(`${year}-W52`, { junk: 'x' }))
for (const w of ['x', '2050-W1', `${year}-W522`, `${year}-w5`]) await no(`a made-up week ${w}`, () => week(w))
const vote = (poll, data) => fs.setDoc(fs.doc(cat, `polls/${poll}/votes/cat`), { option: 'more_bosses', votedAt: now, ...data })
await no('junk in a poll vote', () => vote('next-feature-2026', { junk: 'x' }))
await no('a poll vote that is not a choice', () => vote('next-feature-2026', { option: 'x'.repeat(1000) }))
await no('a made-up poll', () => vote('my-poll', {}))
await yes('a poll vote', () => vote('next-feature-2026', {}))
await no('voting twice', () => vote('next-feature-2026', {}))

// How much checking is left for the fullest entry before Firestore gives up
// (1,000 steps): the rules again, with more and more `d.bestNight < 1000` (5
// steps each with their &&; a plain `true` costs nothing) at the end of
// boardEntry, in pairs of pairs because long chains are refused. Goes last, it
// changes the emulator's rules.
const STEPS = 5
let tries = 0
const LAST = "d.get('cwPMP', 0) < 100000000"
const pairs = (count) => (count === 1 ? 'd.bestNight < 1000' : `(${pairs(Math.ceil(count / 2))} && ${pairs(Math.floor(count / 2))})`)
async function room(more) {
  const res = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: more ? rules.replace(LAST, `${LAST} && ${pairs(more)}`) : rules }] } }),
  })
  if (!res.ok) {
    console.log(`(${more * STEPS} steps more is too long to load: ${res.status} ${(await res.text()).slice(0, 200)})`)
    return false
  }
  // Another wave each time: an entry that changes nothing is let through by the
  // "I am online" rule, without boardEntry.
  return row({ bestNight: 100 + tries++, hideCoins: false, clanTag: 'CATS', favoriteClass: 'tank', lastActiveAt: now, doNotDisturb: false, manualIdle: false }).then(() => true, () => false)
}
if (rules.split(LAST).length !== 2) throw new Error('boardEntry does not end the way room() thinks')
await seed('playerIds/CAT123', { uid: { stringValue: 'cat' }, at: { integerValue: '1' } })
let fits = (await room(0)) ? 0 : -1
if (fits === 0) for (let step = 256; step >= 1; step /= 2) if (await room(fits + step)) fits += step
console.log(`room left for the fullest leaderboard entry: ${fits < 0 ? 'none, it is refused' : `about ${fits * STEPS} of 1,000 steps`}`)
if (fits * STEPS < 150) {
  failed++
  console.log('FAIL that is less than 150 steps: shorten boardEntry before adding a field')
} else if (fits * STEPS >= 1000) {
  failed++
  console.log('FAIL that cannot be: the measuring itself is broken')
}

console.log(failed ? `${failed} wrong` : 'All rules do what they should.')
process.exit(failed ? 1 : 0)
