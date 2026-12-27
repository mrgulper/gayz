// The story's safety nets (2026-12-25), so nobody gets stuck on a mission:
//   - Each time you lose the same mission, zombies hit a bit softer (you,
//     Player 2 and whatever you're guarding), and the clock of a race runs
//     slower. Win it, or play another one, and it's back to normal.
//   - Nearly out of bullets with zombies about: a bullet box lands by you
//     (a boss alone in its arena drops none).
// Every game counts for its own player. Numbers are guesses.
import { t } from './i18n.js'

const SOFT = [1, 0.88, 0.76, 0.65, 0.55] // by how often you've lost it
// The two hardest missions (47 Everybody Down, 48 The Way Home; counted from 0)
// hit softer from the first try: on 2026-12-27 a robot that plays well died
// about half again as often in them as in the version before. Measured, see
// docs/notes/map-and-world/game-modes-and-servers.md.
const EASIER = { 46: 0.75, 47: 0.75 }
const DRY_S = 5 // nearly out for this long
const REST_S = 14
const FIGHTS = ['kill', 'boss', 'siege', 'ride', 'guard', 'batteries', 'parts', 'escort', 'tank']

const lost = { mission: -1, n: 0 }

export class StoryMercy {
  constructor(fog) {
    this.F = fog
    this._dry = 0
    this._rest = 0
  }

  // A try begins.
  start() {
    const { F } = this
    if (lost.mission !== F.mission) Object.assign(lost, { mission: F.mission, n: 0 })
    this._noted = false
    this._dry = this._rest = 0
    this._told = lost.n < 2
  }

  won() {
    lost.n = 0
  }

  lost() {
    if (this._noted || this.F.won) return
    this._noted = true
    if (lost.mission === this.F.mission) lost.n++
  }

  // How hard things hit (and how fast a race's clock runs): 1, or less.
  get hurt() {
    return SOFT[Math.min(SOFT.length - 1, lost.n)] * (EASIER[this.F.mission] ?? 1)
  }

  update(dt) {
    const { F } = this
    const { s } = F
    if (s.dead) this.lost()
    if (s.dead || F.over || F.talking || !F.cur) return
    if (!this._told && F.cur.do !== 'scene') {
      this._told = true
      s._message?.(t('gfMercy'), 5)
    }
    this._rest -= dt
    const dry = FIGHTS.includes(F.cur.do) && !F.online?.down && !!s.zloot?._lowAmmo() && s.zombies.some((zb) => zb.health > 0)
    this._dry = dry ? this._dry + dt : 0
    if (this._dry < DRY_S || this._rest > 0) return
    this._dry = 0
    this._rest = REST_S
    const p = s.bodyPos()
    F._ammoBox([p.x + 1, p.y + 2, p.z])
  }
}
