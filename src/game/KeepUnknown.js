// Saves from a newer version of the game (2026-12-24, Gaymi: "protect
// saves"). An update can be taken back, so an older version may open a save
// holding something it has never heard of: a new currency, item or card. It
// used to leave those out the next time it saved, and Cloud Save then took
// that as "deleted" on every device. Now every save carries them along
// untouched, and they're there again when the update comes back.
//
// Read from what is stored right now (not from when the page opened), so
// something Cloud Save just brought in is kept too, and a wiped save has
// nothing to carry. No browser code here.

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export function storedObject(raw) {
  try {
    const v = JSON.parse(raw)
    return isObject(v) ? v : {}
  } catch {
    return {}
  }
}

// `next` plus whatever `old` has that this version doesn't know.
// knows(key): known here, so if it's missing from `next` it's really gone.
// Leave it out when `next` always holds every field the version knows.
export function keepUnknown(old, next, knows = () => false) {
  if (!isObject(old)) return next
  const out = { ...next }
  for (const k of Object.keys(old)) {
    if (k === '__proto__' || Object.hasOwn(next, k) || knows(k)) continue
    out[k] = old[k]
  }
  return out
}
