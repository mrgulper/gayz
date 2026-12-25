// Bugs that look the same (2026-12-24): the owner's inbox puts them together
// with how many players sent them, so the biggest bugs come first. It's a
// guess from the words (and any crash sent along), so a bug can be taken out
// of its group by hand (`apart`, inbox.js feedbackApart).

// Words that say nothing about which bug it is.
const DULL = new Set(('the and was were are but for with that this then when while where what who why how you your they them its it\'s '
  + 'have has had can can\'t cant could not don\'t dont didn\'t didnt doesn\'t doesnt won\'t wont just like really very some any all out into '
  + 'from there here because after before again game gayz bug bugs glitch problem please fix help thing things get got gets getting '
  + 'que los las una uno por con para como pero esto este esta del muy juego error').split(' '))
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/

// "zombies" and "zombie", "stuck" and "stucks": the same word.
const stem = (w) => (w.length > 5 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && w.endsWith('ed') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)

export function bugWords(text) {
  const out = new Set()
  for (const w of String(text || '').toLowerCase().match(/[\p{L}\p{M}\p{N}']+/gu) || []) {
    // Chinese has no spaces: every two characters next to each other.
    if (CJK.test(w)) for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2))
    else if (w.length > 2 && !DULL.has(w)) out.add(stem(w))
    if (out.size >= 60) break
  }
  return out
}

function alike(a, b) {
  if (a.crash && a.crash === b.crash) return true
  const small = Math.min(a.words.size, b.words.size)
  if (small < 2) return false
  let same = 0
  for (const w of a.words) if (b.words.has(w)) same++
  if (same < 2) return false
  // A long story shares words with everything: count against both lengths.
  const score = (same / small + (2 * same) / (a.words.size + b.words.size)) / 2
  return score >= (a.type && a.type === b.type ? 0.45 : 0.65)
}

// `bugs` = [{ id, text, type, at, apart, crash }]. Returns { id: groupId }
// for bugs in a group of two or more; the group's id is its oldest bug's.
// Everyone is compared with that first bug only, so a group can't drift.
export function groupBugs(bugs) {
  const heads = []
  for (const b of [...bugs].filter((x) => !x.apart).sort((x, y) => x.at - y.at)) {
    const me = { ...b, words: bugWords(b.text) }
    const head = heads.find((h) => alike(h, me))
    if (head) head.ids.push(b.id)
    else heads.push({ ...me, ids: [b.id] })
  }
  return Object.fromEntries(heads.filter((h) => h.ids.length > 1).flatMap((h) => h.ids.map((id) => [id, h.id])))
}
