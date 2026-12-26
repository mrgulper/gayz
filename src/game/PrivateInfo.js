// Private info (2026-12-25, Gaymi's pick: "stop it and say why"): spots a
// phone number, email, link or home address in something a player wrote for
// other players, so it's never sent. Kids talk to strangers here.
//
// Where it's used:
// - before sending: PrivateStop.js stopPrivate (says why, keeps the text)
// - when showing: SocialSettings.shownChatText covers whatever still got
//   through (an old message, a changed copy of the game)
// - the server: speech bubbles and server names (api/_lib/servers.js)
// - Firestore's rules: noPrivate() in CloudSync.js, the same idea in the
//   rules' own language. It must never refuse something this file lets
//   through, or a message fails without a reason (tests/kids-safety.spec.js
//   compares the two).
//
// It's a guess made from the shape of the text: somebody who tries hard
// ("five five five...") still gets around it, and now and then a harmless
// message gets stopped. No imports, so the server can use it too.

// The game's own address (with an invite or settings code) and its own
// Discord are fine to share.
const OWN_LINK_RE = /(?<![\w.@/-])(?:https?:\/\/)?(?:gayz(?:-test)?\.vercel\.app(?:\/(?:\?join=[A-Za-z0-9]{1,12}|#sc=[\w%.-]+)?)?|discord\.gg\/kukR72Euj6)(?![\w/?#@-]|\.\w)/gi

const LINK_RE = new RegExp([
  'https?\\s?:\\s?//',
  '(?<![\\w.])www\\s?\\.\\s?\\w',
  '(?<![\\w@.])[\\w-]+(?:\\.[\\w-]+)*\\.(?:com|net|org|xyz|ru)(?!\\w)',
  // "gg.me too" is a sentence, "t.me/somebody" is a link.
  '(?<![\\w@.])[\\w-]+(?:\\.[\\w-]+)*\\.[a-z]{2,6}/\\w',
  'discord\\s?\\.\\s?gg',
  '\\w\\s?(?:\\(dot\\)|\\[dot\\]|\\sdot\\s)\\s?(?:com|net|org|gg)(?!\\w)',
].join('|'), 'i')

const EMAIL_RE = new RegExp([
  '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)*\\.[a-z]{2,}',
  '\\w\\s?(?:@|\\(at\\)|\\[at\\]|\\sat\\s)\\s?(?:gmail|hotmail|outlook|yahoo|icloud|protonmail)(?!\\w)',
].join('|'), 'i')

const SEP = '[\\s.\\-/]{1,3}'
const PHONE_RES = [
  '\\d{10,15}', // 5551234567
  `(?:1${SEP})?\\(?\\d{3}\\)?${SEP}\\d{3}${SEP}\\d{4}`, // (555) 123-4567
  '\\d{3}-\\d{4}', // 555-1234
  '\\+\\s?\\d(?:[\\s.\\-()]{0,3}\\d){7,14}', // +44 7700 900123
  `0\\d{2,4}${SEP}\\d{3,4}[\\s.\\-/]{0,3}\\d{3,4}`, // 07700 900123
  `1[3-9]\\d${SEP}\\d{4}${SEP}\\d{4}`, // 138 1234 5678
  `[6-9]\\d{4}${SEP}\\d{5}`, // 98765 43210
  `[679]\\d{2}${SEP}\\d{3}${SEP}\\d{3}`, // 612 345 678
  '\\d(?:[\\s.\\-_*,]{1,3}\\d){9,14}', // 5 5 5 1 2 3 4 5 6 7
].map((p) => new RegExp(`(?<![\\d#-])${p}(?![\\d-])`, 'g'))

// "10 zombies on the street" is not an address, "12 Maple Street" is: no
// little words between the number and the street.
const LITTLE = '(?:a|an|the|on|in|to|of|my|me|this|that|at|and|or|by|for|down|up|near|from|your|our|his|her|is|are|per|more|it|with|into|across|left|right|one|two|three|first|second|third|last|best|same|every|no)'
const NAME = `(?!${LITTLE}(?![\\w]))[a-z][a-z'.]*`
const ADDRESS_RE = new RegExp([
  `(?<![\\w#])\\d{1,5}[a-z]?,?\\s+(?:${NAME}\\s+){1,3}(?:street|st|avenue|ave|road|rd|lane|ln|boulevard|blvd)(?![\\w])`,
  `(?<![\\w#])\\d{3,5}[a-z]?,?\\s+(?:${NAME}\\s+){1,3}(?:drive|dr|court|ct|circle|cir|terrace|parkway|pkwy|highway|hwy)(?![\\w])`,
  // "way" and "place" are everyday words, so only right at the end.
  `(?<![\\w#])\\d{3,5}[a-z]?,?\\s+${NAME}\\s+(?:way|place|pl)\\s*(?:$|[,.!?])`,
  '(?<!\\w)(?:i live at|my address is|my house is at|vivo en la calle|mi direcci[oó]n es)\\s+\\S',
  "(?<!\\w)(?:calle|avenida|avda)\\.?\\s+(?:[\\p{L}'.]+\\s+){1,4}(?:n[uú]mero\\s+|n[º°.]\\s*|#\\s*)?\\d{1,5}(?!\\d)",
  '[\\u4e00-\\u9fff]{1,8}[路街道巷][0-9]{1,5}[号號]',
].join('|'), 'iu')

// Full-width and Hindi digits as plain ones; Player IDs (#AB12CD) out.
function plain(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966))
    .replace(/#(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,10}(?![A-Za-z0-9])/g, ' ')
}

// "I have 10000000000 coins" is a big number, not a phone.
const isPhone = (m) => !/0{5}$/.test(m.replace(/\D/g, ''))

// '' (fine) or what it found: 'email' | 'link' | 'phone' | 'address'.
export function privateInfoIn(text) {
  const s = plain(text)
  if (s.length < 5) return ''
  if (EMAIL_RE.test(s)) return 'email'
  const rest = s.replace(OWN_LINK_RE, ' ')
  if (LINK_RE.test(rest)) return 'link'
  if (PHONE_RES.some((re) => (rest.match(re) || []).some(isPhone))) return 'phone'
  if (ADDRESS_RE.test(rest)) return 'address'
  return ''
}
