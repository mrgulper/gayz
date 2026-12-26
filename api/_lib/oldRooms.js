// Build Together rooms go away 30 days after they were opened (2026-12-26,
// Gaymi's pick; the rules in CloudSync.js close them that same day). The
// host's own map is in their Map Editor, everybody else has their copy.
//
// The site check's poke does it, once a day, a few rooms at a time: a room
// itself goes last, so a half-done one is found again.
//   oldRooms { day: 'YYYY-MM-DD' }  the last day nothing was left to do
export const ROOM_DAYS = 30
const DAY = 86400000
const ROOMS_A_GO = 10
const PAGE = 300

export async function closeOldRooms(db, fs, now = Date.now(), budget = 4000) {
  if (!fs?.olderThan) return null
  const day = new Date(now).toISOString().slice(0, 10)
  if ((await db.get('oldRooms/day')) === day) return null
  const end = Date.now() + budget
  // A day later than the rules, so nobody is still in it.
  const ids = await fs.olderThan('buildRooms', 'createdAt', now - (ROOM_DAYS + 1) * DAY, ROOMS_A_GO)
  let closed = 0
  for (const id of ids) {
    for (const coll of ['edits', 'players']) {
      for (;;) {
        if (Date.now() > end) return { closed }
        const docs = await fs.find({ parent: `buildRooms/${id}`, coll, limit: PAGE })
        if (docs.length) await fs.removeDocs(docs.map((d) => d.path))
        if (docs.length < PAGE) break
      }
    }
    await fs.removeDocs([`buildRooms/${id}`])
    closed++
  }
  if (ids.length < ROOMS_A_GO) await db.update({ 'oldRooms/day': day })
  return { closed }
}
