// How many things one account can post a day (2026-12-25, Gaymi: "Normal").
// Counted in Firestore: postDays/{uid}_{kind} moves up by one in the same
// write as the post (PostCounted.js), and the rules refuse a post without
// it. A day is a UTC day by the server's clock.
//
// The same numbers stand in postCap() in FIRESTORE_SECURITY_RULES
// (CloudSync.js; tests/post-limits.spec.js compares them): changing one
// needs a rules paste. No imports here, the game's server reads it too.
export const POST_LIMITS = {
  gallery: 10, // Gallery posts: skins, maps, photos
  comment: 50, // Gallery comments
  map: 10, // shared maps
  sell: 20, // Market listings and auctions together
  friend: 20, // friend requests
  trade: 20, // /trade offers
  clan: 3, // new clans
  invite: 20, // clan invites sent
  join: 10, // asking to join a clan
  card: 20, // Photo Postcards
  mail: 60, // Friend Mail: gifts, challenges, camp raid notes
  sign: 20, // guestbook lines, all guestbooks together
  tv: 3, // Tazbot.io TV clips (GayzTV.js TV_DAILY_CAP)
  room: 10, // Build Together rooms opened
}

export function limitError(kind) {
  return Object.assign(new Error('post-limit'), { code: 'post-limit', limit: POST_LIMITS[kind] })
}

// What to tell the player when `err` is a reached limit, '' for any other
// trouble: say(limitWords(err, t) || t('shareFailed')).
export const limitWords = (err, t) => (err?.code === 'post-limit' ? t('postLimitReached', { n: err.limit }) : '')
