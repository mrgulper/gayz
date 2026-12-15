// Ring Item Sets (2026-12-15, twenty-first idea list #6 - docs/notes/
// map-and-world/idea-list-batches.md). Three or more of the same item in
// your ring (any rarities) = a set: every copy of that item gets the set's
// bonus. Shown in the Ring Bag (RingEditor.js) and as a gold ring round
// those slots on the ring bar (SpinRing.js). Nothing saved - it comes from
// the ring you picked. Every number is a guess.

export const SET_N = 3

// Per item: its set's name key, about key, and what it changes
// (field: times). Fields are itemStats' numbers; reload/bite < 1 = faster.
export const SETS = {
  brick: { nameKey: 'ringSetBrick', aboutKey: 'ringSetBrickAbout', mult: { damage: 1.25 } },
  sawblade: { nameKey: 'ringSetSaw', aboutKey: 'ringSetSawAbout', mult: { bite: 0.75 } },
  bandage: { nameKey: 'ringSetBandage', aboutKey: 'ringSetBandageAbout', mult: { heal: 1.3 } },
  icecube: { nameKey: 'ringSetIce', aboutKey: 'ringSetIceAbout', mult: { slow: 1.5 } },
  battery: { nameKey: 'ringSetBattery', aboutKey: 'ringSetBatteryAbout', add: { zap: 1 } },
  shield: { nameKey: 'ringSetShield', aboutKey: 'ringSetShieldAbout', mult: { guard: 1.3 } },
  firecracker: { nameKey: 'ringSetFirecracker', aboutKey: 'ringSetFirecrackerAbout', mult: { blast: 1.3 } },
  magnet: { nameKey: 'ringSetMagnet', aboutKey: 'ringSetMagnetAbout', mult: { pull: 1.5 } },
  cactus: { nameKey: 'ringSetCactus', aboutKey: 'ringSetCactusAbout', mult: { thorns: 2 } },
}

// The item ids with a set in this ring ("id:rarity" keys, '' = empty).
export function activeSets(keys = []) {
  const n = {}
  for (const k of keys) {
    const id = String(k || '').split(':')[0]
    if (SETS[id]) n[id] = (n[id] || 0) + 1
  }
  return Object.keys(SETS).filter((id) => n[id] >= SET_N)
}

// An item's numbers with its set bonus (a new object; `st` from itemStats).
export function withSet(st) {
  const set = SETS[st.id]
  if (!set) return st
  const out = { ...st, set: true }
  for (const [f, m] of Object.entries(set.mult || {})) {
    if (!out[f]) continue
    out[f] = f === 'bite' || f === 'blast' || f === 'slow' || f === 'pull' ? +(out[f] * m).toFixed(2) : Math.round(out[f] * m)
  }
  for (const [f, a] of Object.entries(set.add || {})) if (out[f]) out[f] += a
  return out
}
