// Saves one new post together with today's count of that kind (see
// PostLimits.js for the numbers, postDays in FIRESTORE_SECURITY_RULES for
// the other half). ensureApp comes back from CloudSync.js - the circular
// import is fine because it's only called at run time.
import { ensureApp } from './CloudSync.js'
import { POST_LIMITS, limitError } from './PostLimits.js'

const refused = (err) => err?.code === 'permission-denied'
const dayOf = (ms) => Math.floor(ms / 86400000)

// `extra`: [ref, data] pairs that belong to the post. Throws code
// 'post-limit' once today's share is used up; any other refusal comes
// through as Firestore gave it. `uncounted` saves it the old way, for as
// long as the pasted rules don't know postDays yet.
export async function postCounted(kind, uid, ref, data, { extra = [], uncounted } = {}) {
  const { db, fsMod } = await ensureApp()
  const countRef = fsMod.doc(db, 'postDays', `${uid}_${kind}`)
  const read = async () => (await fsMod.getDoc(countRef)).data()
  const numberFor = (had) => (had && dayOf(had.at?.toMillis?.() || 0) === dayOf(Date.now()) ? had.n + 1 : 1)
  const send = async (n) => {
    if (n > POST_LIMITS[kind]) throw limitError(kind)
    const batch = fsMod.writeBatch(db)
    batch.set(ref, data)
    for (const [r, d] of extra) batch.set(r, d)
    batch.set(countRef, { kind, n, at: fsMod.serverTimestamp(), last: ref.path })
    await batch.commit()
  }

  let had
  try {
    had = await read()
  } catch (err) {
    if (!refused(err)) throw err
    await (uncounted ? uncounted() : fsMod.setDoc(ref, data))
    return
  }
  const first = numberFor(had)
  try {
    await send(first)
  } catch (err) {
    if (!refused(err)) throw err
    // Another tab or device posted in between, or this device's clock is on
    // another day than the server's. One more try, then it's a real no.
    const now = await read()
    let n = numberFor(now)
    if (n === first) n = first === 1 ? (now?.n || 0) + 1 : 1
    if (n === first || (n > POST_LIMITS[kind] && numberFor(now) !== n)) throw err
    await send(n)
  }
}
