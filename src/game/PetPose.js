// A pet's trick pose (Pet Tricks, PetTricks.js). Its own little file with
// no imports, so PlayAnimals.js and PetZombie.js can use it without an
// import loop.

const ease = (k) => k * k * (3 - 2 * k)

// The trick's pose on a pet's group: { id, t (seconds in), d (seconds
// long) }. Called each frame after the mover placed it. Grows in over the
// first 20%, out over the last 20% (Roll Over: one whole turn). Returns
// how far to drop or lift it (blocks).
export function poseTrick(group, tr) {
  const k = Math.max(0, Math.min(1, tr.t / tr.d))
  const inOut = ease(Math.min(1, k / 0.2, (1 - k) / 0.2))
  if (tr.id === 'sit') {
    // Back end down.
    group.rotation.x = -0.45 * inOut
    return -0.12 * inOut
  }
  if (tr.id === 'beg') {
    // Up on its hind legs, bobbing.
    group.rotation.x = -0.95 * inOut
    return 0.05 * inOut + Math.abs(Math.sin(tr.t * 7)) * 0.06 * inOut
  }
  if (tr.id === 'dead') {
    // Flops on its side.
    group.rotation.z = (Math.PI / 2) * inOut
    return 0
  }
  // Roll Over: once round, with a little hop.
  group.rotation.z = Math.PI * 2 * ease(k)
  return Math.sin(k * Math.PI) * 0.35
}
