// Postcards are gone (2027-01-01, Gaymi: delete the old ones too). The 10-minute
// poke does it, a few mailboxes at a time. Only things that are really
// postcards go; anything else in there is left alone and counted.
//   oldPostcards { gone, kept, done: time }   done = never asked again
const PAGE = 300
const isCard = (d) => !!d.data.fromUid && !!d.data.postId && d.id === `${d.data.fromUid}_${d.data.postId}`

export async function clearOldPostcards(db, fs, now = Date.now(), budget = 4000) {
  if (!fs?.idsOf) return null
  if (await db.get('oldPostcards/done')) return null
  const end = Date.now() + budget
  let gone = 0
  let kept = 0
  let token = ''
  const note = async (more = {}) => { if (gone) await db.increment({ 'oldPostcards/gone': gone }); if (more.done) await db.update({ 'oldPostcards/kept': kept, 'oldPostcards/done': now }) }
  do {
    const { ids, next } = await fs.idsOf('postcards', token)
    for (const uid of ids) {
      if (Date.now() > end) { await note(); return { gone } }
      const docs = await fs.find({ parent: `postcards/${uid}`, coll: 'inbox', fields: ['fromUid', 'postId'], limit: PAGE })
      const cards = docs.filter(isCard)
      if (cards.length) await fs.removeDocs(cards.map((d) => d.path))
      gone += cards.length
      kept += docs.length - cards.length
      // A full page: there may be more, so the next poke looks again.
      if (docs.length === PAGE && cards.length) { await note(); return { gone } }
    }
    token = next
  } while (token)
  // Done only after a whole round that found nothing: a page can shift while
  // mailboxes disappear.
  await note({ done: !gone })
  return gone ? { gone } : { gone, kept, done: true }
}
