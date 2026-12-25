// Firebase Admin SDK for the /api/servers/* functions. Runs only on
// Vercel's servers: FIREBASE_SERVICE_ACCOUNT_KEY (a real admin credential,
// set in Vercel's dashboard, never committed) never reaches the browser,
// and the browser only ever talks to its own site - so ad blockers that
// block Firebase's own domains can't break servers (why the old
// multiplayer moved to this setup too).
import crypto from 'node:crypto'
import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app'
import { getDatabase, ServerValue } from 'firebase-admin/database'
import { ON_TEST_SITE, TEST_ROOT } from './testSite.js'

const DATABASE_URL = 'https://gayz-aa69c-default-rtdb.firebaseio.com'

function adminApp() {
  return getApps().length
    ? getApp()
    : initializeApp({
        credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY)),
        databaseURL: DATABASE_URL,
      })
}

function adminDb() {
  return getDatabase(adminApp())
}

// A Firebase sign-in ("custom") token for the /api/auth/* sign-ins (Discord,
// Steam): a JWT signed with the service account's own key - the same thing
// firebase-admin's createCustomToken makes. Done by hand because importing
// firebase-admin/auth crashed every /api function on Vercel (its jwks-rsa
// require()s the ES-module-only jose, 2026-10-23 - servers went down too).
export function createCustomToken(uid, claims = {}) {
  const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY)
  const now = Math.floor(Date.now() / 1000)
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email,
    sub: key.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid,
    claims,
  })}`
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key.private_key).toString('base64url')}`
}

// The small interface api/_lib/servers.js is written against.
// On the test site (testSite.js) every path sits under testSite/, so
// nothing done there can touch the real game's data. `real: true` = the real
// data anyway, only for who may come in and what they found.
export function dbAdapter({ real = false } = {}) {
  const db = adminDb()
  return ON_TEST_SITE && !real ? underRoot(plainAdapter(db), TEST_ROOT) : plainAdapter(db)
}

export function underRoot(inner, root) {
  const at = (path) => `${root}/${path}`
  const all = (paths) => Object.fromEntries(Object.entries(paths).map(([k, v]) => [at(k), v]))
  return {
    get: (path) => inner.get(at(path)),
    update: (paths) => inner.update(all(paths)),
    increment: (paths) => inner.increment(all(paths)),
    transaction: (path, fn) => inner.transaction(at(path), fn),
  }
}

function plainAdapter(db) {
  return {
    async get(path) {
      return (await db.ref(path).once('value')).val()
    },
    async update(paths) {
      if (Object.keys(paths).length) await db.ref().update(paths)
    },
    // { path: n } -> adds n to each number in one write (missing = 0).
    async increment(paths) {
      const keys = Object.keys(paths)
      if (keys.length) await db.ref().update(Object.fromEntries(keys.map((k) => [k, ServerValue.increment(paths[k])])))
    },
    // fn(current) -> new value, or undefined to leave it. { committed }.
    async transaction(path, fn) {
      const r = await db.ref(path).transaction(fn)
      return { committed: r.committed, value: r.snapshot.val() }
    },
  }
}
