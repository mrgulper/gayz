// Play: saving a run and carrying on with it later.
// Split out of BuildSurvival.js (2026-12-18, pure move); `surv` is the BuildSurvival.
import { SAVED_RUN_KEY, num } from './BuildSurvival.js'
import { worldSeed } from './OpenWorld.js'
import { DEFAULT_PLAY_WEAPON, PLAY_WEAPONS, canPlayWeapon } from './PlayWeapons.js'
import { t } from './i18n.js'

// --- Saved runs: the pause menu's Save Progress keeps where you are -
// wave, kills, coins, health, upgrades, your gun and ammo, where you
// stand and the land around the city - and the next Play from the
// homepage carries on from there (the wave you were on starts again).
// Never on a server. Counted (stats, quests) once, when the run ends. ---
export function saveRun(surv) {
  // (Not Tower Defense: its towers go when the game stops. Nor You Are the
  // Horde: one game of it is ten minutes or so.)
  if (!surv.active || !surv.fromMenu || surv.net || surv.dead || surv.td || surv.training || surv.goldFog || surv.horde) return false
  const tm = surv.bm.tryMode
  const run = {
    v: 1,
    at: Date.now(),
    mode: String(surv.cfg.mode || ''),
    difficulty: String(surv.cfg.difficulty || 'normal'),
    wave: Math.max(1, surv.wave),
    kills: surv.kills,
    coins: surv.coins,
    coinsEarned: surv._coinsEarned,
    health: surv.health,
    armor: surv.armor,
    upgrades: { ...surv.upgrades },
    stats: { ...surv.stats },
    bestStreak: surv.bestStreak,
    bosses: surv.bosses,
    weaponId: surv.weaponId,
    dual: !!surv.dual?.owned,
    fr: surv.fireRounds?.left || 0,
    keys: surv.keys?.held || 0,
    guard: surv.guard?.dry || 0,
    mag: surv.mag,
    reserve: surv.reserve,
    ammoByWeapon: surv._ammoByWeapon,
    inv: surv.inv?.serialize(),
    globes: surv.snowGlobe?.serialize() || [],
    souvenirs: surv.souvenirDecor?.serialize() || [],
    origami: surv.origami?.serialize() || [],
    seconds: (performance.now() - surv._startedAt) / 1000,
    claimed: (surv.shop?.quests || []).filter((q) => q.claimed).map((q) => q.id),
    perks: surv.perks?.serialize() || {},
    coop: surv.coop?.serialize() || null,
    // (Mid pet race or Fossil Hall visit: where you'll be back at, not the sky.)
    pos: surv.camp?.race?.home() || surv.camp?.fossils?.home() || surv.camp?.boats?.homeSpot() || { x: tm.pos.x, y: tm.pos.y, z: tm.pos.z },
    yaw: surv.camp?.race?.home()?.yaw ?? surv.camp?.fossils?.home()?.yaw ?? surv.camp?.boats?.homeSpot()?.yaw ?? surv.bm._yaw,
    seed: surv.bm.world?.active ? worldSeed() : null,
  }
  try {
    localStorage.setItem(SAVED_RUN_KEY, JSON.stringify(run))
    return true
  } catch {
    return false
  }
}

// The saved run, checked over (it's from storage, so anything could be
// in it), or null.
export function savedRun(_surv) {
  let d
  try {
    d = JSON.parse(localStorage.getItem(SAVED_RUN_KEY) || 'null')
  } catch {
    return null
  }
  if (!d || typeof d !== 'object' || d.v !== 1) return null
  const ints = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => /^\w{1,32}$/.test(k)).map(([k, v]) => [k, Math.round(num(v, 0, 1e6))]))
  const pos = d.pos && typeof d.pos === 'object' && [d.pos.x, d.pos.y, d.pos.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1e5) ? { x: d.pos.x, y: d.pos.y, z: d.pos.z } : null
  return {
    mode: String(d.mode || '').slice(0, 40),
    difficulty: String(d.difficulty || 'normal').slice(0, 20),
    wave: Math.round(num(d.wave, 1, 9999, 1)),
    kills: Math.round(num(d.kills, 0, 1e7)),
    coins: Math.round(num(d.coins, 0, 1e9)),
    coinsEarned: Math.round(num(d.coinsEarned, 0, 1e9)),
    health: num(d.health, 1, 1e6, 100),
    armor: num(d.armor, 0, 100),
    upgrades: ints(d.upgrades),
    stats: ints(d.stats),
    bestStreak: Math.round(num(d.bestStreak, 0, 1e7)),
    bosses: Math.round(num(d.bosses, 0, 1e6)),
    weaponId: canPlayWeapon(d.weaponId) ? d.weaponId : DEFAULT_PLAY_WEAPON,
    inv: d.inv && typeof d.inv === 'object' ? d.inv : null,
    dual: d.dual === true,
    fr: Math.round(num(d.fr, 0, 1000)),
    keys: Math.round(num(d.keys, 0, 99)),
    guard: num(d.guard, 0, 99),
    // Things set down in the world; each one's restore() cleans its list.
    globes: Array.isArray(d.globes) ? d.globes : [],
    souvenirs: Array.isArray(d.souvenirs) ? d.souvenirs : [],
    origami: Array.isArray(d.origami) ? d.origami : [],
    mag: Math.round(num(d.mag, 0, 1e5)),
    reserve: Math.round(num(d.reserve, 0, 1e7)),
    ammoByWeapon: Object.fromEntries(Object.keys(PLAY_WEAPONS).filter((id) => d.ammoByWeapon?.[id]).map((id) => [id, {
      mag: Math.round(num(d.ammoByWeapon[id].mag, 0, 1e5)),
      reserve: Math.round(num(d.ammoByWeapon[id].reserve, 0, 1e7)),
    }])),
    seconds: num(d.seconds, 0, 1e7),
    claimed: Array.isArray(d.claimed) ? d.claimed.filter((id) => typeof id === 'string').slice(0, 50) : [],
    perks: ints(d.perks),
    coop: d.coop && typeof d.coop === 'object' ? d.coop : null,
    pos,
    yaw: num(d.yaw, -1e3, 1e3, 0),
    seed: Number.isFinite(d.seed) ? d.seed : null,
  }
}

export function clearSavedRun(_surv) {
  try {
    localStorage.removeItem(SAVED_RUN_KEY)
  } catch {
    // Nothing saved to clear.
  }
}

export function _resumeRun(surv, r) {
  // (Its inventory comes back as it was - no Packed Lunch again.)
  surv._skillStart = false
  surv.weaponId = r.weaponId
  // The Second Scrapper (DualPistols.js) comes back too.
  if (surv.dual) surv.dual.owned = !!r.dual && surv.dual.allowed
  if (surv.fireRounds) surv.fireRounds.left = surv.fireRounds.allowed ? r.fr || 0 : 0
  surv.keys?.restore(r.keys)
  surv.guard?.restore(r.guard)
  surv._ammoByWeapon = r.ammoByWeapon || {}
  if (r.inv && surv.inv.restore(r.inv)) {
    surv._invRestored = true
    surv.inv.apply()
    surv.inv.renderHotbar()
  } else surv.inv.reset(surv.ring ? null : r.weaponId)
  if (surv.ring) {
    surv.inv.stripGuns()
    surv.inv.apply()
  }
  surv.bm.tryMode._showGun()
  surv.wave = r.wave - 1
  surv.kills = r.kills
  surv.coins = r.coins
  surv._coinsEarned = r.coinsEarned
  surv.upgrades = r.upgrades
  surv.coop?.restore(r.coop)
  surv.perks?.restore(r.perks)
  // Snow Globes set down (SnowGlobe.js; untrusted, cleaned there).
  surv.snowGlobe?.restore(r.globes)
  surv.souvenirDecor?.restore(r.souvenirs)
  // Origami models set down (Origami.js; untrusted, cleaned there).
  surv.origami?.restore(r.origami)
  surv.stats = { ...surv.stats, ...r.stats }
  surv.bestStreak = r.bestStreak
  surv.bosses = r.bosses
  surv.health = Math.min(surv.maxHealth, r.health)
  surv.armor = r.armor
  surv.mag = Math.min(r.mag, surv.magSize())
  surv.reserve = r.reserve
  surv._startedAt = performance.now() - r.seconds * 1000
  for (const q of surv.shop?.quests || []) q.claimed = r.claimed.includes(q.id)
  if (r.pos) {
    surv.bm.tryMode.pos.set(r.pos.x, r.pos.y, r.pos.z)
    surv.bm._yaw = r.yaw
  }
  // (No waves in Take Back the City: it says its own welcome back.)
  if (!surv.takeBack) surv._message(t('playResumed', { n: r.wave }))
  surv._renderHud()
}
