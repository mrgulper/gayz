// The Gallery is gone (2027-01-01, Gaymi: delete the old posts, likes and
// comments for good). The site check's poke does it, a few posts at a time; a
// post itself goes last, so a half-done one is found again.
//   oldGallery { done: time }  nothing was left: never asked again
// Only the Gallery's own posts: Tazbot.io TV and postcards aren't touched.
const POSTS_A_GO = 10
const PAGE = 300
const UNDER = ['comments', 'likes', 'dislikes', 'reports']

export async function clearOldGallery(db, fs, now = Date.now(), budget = 4000) {
  if (!fs?.find) return null
  if (await db.get('oldGallery/done')) return null
  const end = Date.now() + budget
  const posts = await fs.find({ coll: 'gallery', limit: POSTS_A_GO })
  let gone = 0
  for (const { path } of posts) {
    for (const coll of UNDER) {
      for (;;) {
        if (Date.now() > end) return { gone }
        const docs = await fs.find({ parent: path, coll, limit: PAGE })
        if (docs.length) await fs.removeDocs(docs.map((d) => d.path))
        if (docs.length < PAGE) break
      }
    }
    await fs.removeDocs([path])
    gone++
  }
  if (!posts.length) await db.update({ 'oldGallery/done': now })
  return { gone }
}
