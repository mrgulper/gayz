// Try Map: the minimap and the big world map (zoom, globe, travel, place names).
// Split out of BuildTryMode.js (2026-12-18, pure move); `tm` is the BuildTryMode.
import * as THREE from 'three'
import { CYCLE_SECONDS } from './BuildSky.js'
import { FEATURE_AGAIN_MS, GLOBE_FADE_FROM, GLOBE_FROM, GLOBE_MOST, MAP_COARSE_BUDGET_MS, MAP_MOVING_BUDGET_MS, MAP_PLAN_MAX_SPAN, MAP_SIZES, MAP_SPAN_FOR, MAP_TILE_BUDGET_MS, MAP_WHEEL_MAX, MAP_WHEEL_RATE, MAP_WORLD_SPAN, MAP_ZOOM_SAFE, PLACE_TITLE_GAP_MS, PLACE_TITLE_MS } from './BuildTryMode.js'
import { featureAt } from './EarthFeatures.js'
import { EarthGlobe } from './EarthGlobe.js'
import { EARTH_DEG } from './EarthGrid.js'
import { placeNameAt } from './EarthPlaces.js'
import { earthRiverNear } from './EarthTerrain.js'
import { countryAtBlock, explored, pctText } from './ExploredMap.js'
import { flyTo, travelButton } from './FastTravel.js'
import { helloCollector } from './HelloCollector.js'
import { historyAtlas } from './HistoryAtlas.js'
import { landmarkStories } from './LandmarkStories.js'
import { biomeName, inCity, isEarthWorld, sampleLand } from './OpenWorld.js'
import { passport } from './Passport.js'
import { SkyMap } from './SkyMap.js'
import { souvenirShop } from './SouvenirShop.js'
import { townsfolk } from './Townsfolk.js'
import { journal } from './TravelJournal.js'
import { whereAmI } from './WhereAmI.js'
import { t } from './i18n.js'

// --- Minimap (top-right square; M makes it big, then big in the middle) ---
export function _ensureMapEl(tm) {
  if (tm._mapEl) return
  tm._mapEl = document.createElement('div')
  tm._mapEl.id = 'build-try-map'
  tm._mapEl.style.display = 'none'
  tm._mapCanvas = document.createElement('canvas')
  tm._mapEl.appendChild(tm._mapCanvas)
  tm._mapHintEl = document.createElement('div')
  tm._mapHintEl.id = 'build-try-map-hint'
  tm._mapEl.appendChild(tm._mapHintEl)
  // Phones have no M key (2026-10-23): tapping the corner map makes it
  // bigger, and the middle one has a close button.
  tm._mapCloseEl = document.createElement('button')
  tm._mapCloseEl.id = 'build-try-map-close'
  tm._mapCloseEl.type = 'button'
  tm._mapCloseEl.textContent = '✕'
  tm._mapCloseEl.addEventListener('click', (e) => {
    e.stopPropagation()
    if (tm._mapInteractive()) tm.cycleMap()
  })
  tm._mapEl.appendChild(tm._mapCloseEl)
  tm._mapEl.addEventListener('click', () => {
    if (tm.active && !tm._mapInteractive() && document.body.classList.contains('touch-play-on')) tm.cycleMap()
  })
  document.body.appendChild(tm._mapEl)
  window.addEventListener('resize', () => { if (tm._mapEl.style.display !== 'none') tm._applyMapMode() })
  // The big map in the middle can be moved around (2026-10-12, Gaymi:
  // "make it moveable so you can see further"): drag to look around,
  // scroll to zoom out and in, double-click to come back to you.
  // Two fingers pinch to zoom on a phone.
  let drag = null
  const fingers = new Map()
  let pinch = 0
  const spread = () => {
    const [a, b] = [...fingers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  // A tap that didn't drag drops a map pin (MapPins.js) - a moment
  // later, so a double-click still only brings the map back to you.
  let press = null
  let pinTimer = 0
  tm._mapCanvas.addEventListener('pointerdown', (e) => {
    if (!tm._mapInteractive()) return
    tm._closeGlobeTravel()
    press = fingers.size ? null : { x: e.clientX, y: e.clientY, t: performance.now() }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) pinch = spread()
    drag = { x: e.clientX, y: e.clientY }
    tm._mapCanvas.setPointerCapture?.(e.pointerId)
    tm._mapEl.classList.add('dragging')
  })
  tm._mapCanvas.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size >= 2) {
      const d = spread()
      if (pinch > 0 && d > 0) tm.zoomMap(pinch / d)
      pinch = d
      return
    }
    if (!drag) return
    const cellsPerPx = tm._mapSpan() / tm._mapCanvas.clientWidth
    tm._mapPan.x -= (e.clientX - drag.x) * cellsPerPx
    tm._mapPan.z -= (e.clientY - drag.y) * cellsPerPx
    tm._clampMapPan()
    drag = { x: e.clientX, y: e.clientY }
    tm._mapDrawAt = 0
  })
  const endDrag = (e) => {
    if (press && e.type === 'pointerup' && fingers.size === 1 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6 && performance.now() - press.t < 500) {
      const at = { x: e.clientX, y: e.clientY }
      clearTimeout(pinTimer)
      pinTimer = setTimeout(() => tm._tapMapPin(at), 260)
    }
    press = null
    fingers.delete(e.pointerId)
    pinch = 0
    const left = [...fingers.values()][0]
    drag = left ? { x: left.x, y: left.y } : null
    if (!drag) tm._mapEl.classList.remove('dragging')
  }
  tm._mapCanvas.addEventListener('pointerup', endDrag)
  tm._mapCanvas.addEventListener('pointercancel', endDrag)
  tm._mapCanvas.addEventListener('dblclick', () => {
    clearTimeout(pinTimer)
    tm._mapPan = { x: 0, z: 0 }
    tm._mapZoom = tm._mapOpenZoom()
    tm._mapDrawAt = 0
  })
  tm._mapEl.addEventListener('wheel', (e) => {
    if (!tm._mapInteractive()) return
    e.preventDefault()
    const step = Math.min(Math.log(MAP_WHEEL_MAX), Math.abs(e.deltaY) * MAP_WHEEL_RATE)
    tm.zoomMap(Math.exp(e.deltaY > 0 ? step : -step))
  }, { passive: false })
}

// The big map in the middle opens showing as much as the 2nd size
// (2026-10-19, Gaymi: "should be like the second image") - in the World
// Map mode too, zooming out from there to the atlas and the globe.
export function _mapOpenZoom(tm) {
  if (!tm.bm.world?.active) return 1
  return MAP_SPAN_FOR.big / MAP_WORLD_SPAN
}

// A tap on the big map (screen spot `at`): a pin there while playing.
export function _tapMapPin(tm, at) {
  if (tm._mapEl.classList.contains('globe') && tm._mapInteractive()) return tm._tapGlobe(at)
  const pins = tm.bm.survival?.active ? tm.bm.survival.pins : null
  const v = tm._mapView
  if (!pins || !v || !tm._mapInteractive()) return
  const rect = tm._mapCanvas.getBoundingClientRect()
  if (!rect.width) return
  const cx = ((at.x - rect.left) / rect.width) * v.s
  const cz = ((at.y - rect.top) / rect.height) * v.s
  const cssPerPx = rect.width / v.s
  // How far (CSS px) the tap is from a pin's head.
  const near = (p) => Math.hypot((p.x - v.ox) * v.k - cx, (p.z - v.oz) * v.k - Math.max(5, v.s / 40) * 1.9 - cz) * cssPerPx
  pins.tap(v.ox + cx / v.k, v.oz + cz / v.k, near)
  tm._mapDrawAt = 0
}

export function _mapInteractive(tm) {
  return tm.active && MAP_SIZES[tm._mapMode] === 'center'
}

// The big map always has the mouse free (2026-10-13, "when I press M the
// mouse should pop up") - let go of it again if anything caught it.
export function _freeMouseForMap(tm) {
  if (tm._mapInteractive() && document.pointerLockElement) {
    try { document.exitPointerLock() } catch { /* not available */ }
  }
}

// Cells across the map right now (the open world's window, or the
// whole 128x128 map), times the zoom.
export function _mapSpan(tm) {
  if (tm.bm.world?.active) {
    const fixed = tm.active ? MAP_SPAN_FOR[MAP_SIZES[tm._mapMode]] : MAP_SPAN_FOR.normal
    return fixed || MAP_WORLD_SPAN * tm._mapZoom
  }
  return (tm._mapImage?.width || 128) * tm._mapZoom
}

export function zoomMap(tm, factor) {
  // The World Map mode stops once the whole globe is in view.
  const most = tm.bm.world?.active && isEarthWorld() ? GLOBE_MOST / MAP_WORLD_SPAN : MAP_ZOOM_SAFE[1]
  tm._mapZoom = Math.min(most, Math.max(MAP_ZOOM_SAFE[0], tm._mapZoom * factor))
  tm._mapDrawAt = 0
  tm._mapMovedAt = performance.now()
}

// The big map can be dragged as far as you like (2026-10-19, Gaymi: "no
// moving limit").
export function _clampMapPan(tm) {
  // The globe stops at 80 degrees north and south.
  if (tm.bm.world?.active && isEarthWorld()) tm._mapPan.z = Math.max(-80 * EARTH_DEG - tm.pos.z, Math.min(80 * EARTH_DEG - tm.pos.z, tm._mapPan.z))
  tm._mapDrawAt = 0
  tm._mapMovedAt = performance.now()
}

// The World Map mode's whole-Earth picture (OpenWorld.earthPicture) for
// the view starting at block (ox, oz), k canvas pixels a block - again
// past longitude 180, since the Earth goes round.
export function _drawEarthPicture(_tm, ctx, canvas, ox, oz, k, span) {
  const per = canvas.width / (360 * EARTH_DEG) // picture pixels a block
  const world = 360 * EARTH_DEG
  const west = -180 * EARTH_DEG
  const north = -90 * EARTH_DEG
  for (let x0 = west + Math.floor((ox - west) / world) * world; x0 < ox + span; x0 += world) {
    ctx.drawImage(canvas, (x0 - ox) * k, (north - oz) * k, world * k, (canvas.height / per) * k)
  }
}

// Out in Map 1's open world, the biome you're in (and the place, in a
// village/castle/bridge) shows under the map.
// The big real place (EarthFeatures.js) at a cell, worked out again
// only when you step onto another cell. Arriving somewhere new shows its
// name as a title (not again for the same place within FEATURE_AGAIN_MS,
// so walking along an edge doesn't keep flashing it).
export function _featureName(tm, cx, cz) {
  const key = `${cx},${cz}`
  if (tm._featureKey !== key) {
    tm._featureKey = key
    const lat = -cz / EARTH_DEG
    const lon = cx / EARTH_DEG
    const land = sampleLand(cx, cz)
    const id = featureAt(lat, lon, { water: land.h < land.w, river: land.river || land.biome === 'river' || !!earthRiverNear(lat, lon) })
    if (id !== tm._featureId) {
      tm._featureId = id
      const now = performance.now()
      tm._featureSeen ||= new Map()
      if (id && now - (tm._featureSeen.get(id) ?? -Infinity) > FEATURE_AGAIN_MS) tm._showPlaceTitle(t(`feat_${id}`))
      if (id) tm._featureSeen.set(id, now)
    }
  }
  return tm._featureId ? t(`feat_${tm._featureId}`) : ''
}

// A big title that fades in for a few seconds as you arrive somewhere.
// `sub` is a smaller line over it and `big` a bigger title (a new
// passport stamp, Passport.js). One arriving while another shows waits
// its turn, so a country's welcome and a mountain's name don't overwrite
// each other.
export function _showPlaceTitle(tm, text, sub = '', big = false) {
  // Not in a party mode: the arena is what counts there, and on a phone the
  // name lay over the score, the ammo and the how-to (2026-12-28).
  if (tm.bm.survival?.party) return
  tm._titleQueue ||= []
  tm._titleQueue.push([text, sub, big])
  if (tm._titleQueue.length > 3) tm._titleQueue.splice(0, tm._titleQueue.length - 3)
  if (!tm._titleBusy) tm._nextPlaceTitle()
}

export function _nextPlaceTitle(tm) {
  const next = tm._titleQueue?.shift()
  if (!next) {
    tm._titleBusy = false
    return
  }
  tm._titleBusy = true
  const [text, sub, big] = next
  let el = document.getElementById('build-place-title')
  if (!el) {
    el = document.createElement('div')
    el.id = 'build-place-title'
    el.setAttribute('aria-live', 'polite')
    document.body.appendChild(el)
  }
  el.textContent = text
  // The small line goes above the title, clear of the messages below it.
  if (sub) {
    const line = document.createElement('span')
    line.className = 'place-sub'
    line.textContent = sub
    el.prepend(line)
  }
  el.classList.toggle('big', !!big)
  el.classList.remove('show')
  void el.offsetWidth
  el.classList.add('show')
  clearTimeout(tm._placeTitleTimer)
  tm._placeTitleTimer = setTimeout(() => {
    el.classList.remove('show')
    // The next one once this one has faded.
    tm._placeTitleTimer = setTimeout(() => tm._nextPlaceTitle(), tm._titleQueue.length ? PLACE_TITLE_GAP_MS : 0)
  }, big ? PLACE_TITLE_MS * 1.5 : PLACE_TITLE_MS)
}

// World Map mode, each frame (2026-11-09, Gaymi's world-map list 2):
// the fog clears round your body (wider the higher you stand), the
// passport notices new countries, the journal draws your trail. In
// Spectate it's where your body was, not the flying camera.
export function _worldTravel(tm, dt) {
  const s = tm.bm.survival?.active ? tm.bm.survival : null
  const body = s?.bodyPos?.() || tm.pos
  // Where Am I? (WhereAmI.js): no fog clearing, stamps or landmark cards
  // at the mystery spot - they'd give it away.
  if (whereAmI.active) {
    if (helloCollector.greeter) helloCollector.clear()
    if (townsfolk.list.length) townsfolk.clear()
    if (souvenirShop.stall) souvenirShop.clear()
    whereAmI.update(s)
    return
  }
  explored.visit(body.x, body.z, dt, body.y)
  // Not before the spawn is picked (the camp's spot isn't on the Earth).
  if (!s?._spawnPick || s._picking) return
  passport.update(body.x, body.z, tm, s)
  // Landmark stories (LandmarkStories.js, 2026-12-07): reaching one opens its card.
  landmarkStories.update(body.x, body.z, tm.bm.world?._landmarks, s, tm.bm.game)
  // Hello Collector (HelloCollector.js): locals say hello in their language.
  helloCollector.update(s, body, passport.here, dt, tm.bm.game)
  // Townspeople (Townsfolk.js): locals in their own clothes walk the
  // town's streets, and run and hide from zombies.
  townsfolk.update(s, body, passport.here, dt, tm.bm.world)
  // A souvenir shop's stall in town (SouvenirShop.js).
  souvenirShop.update(s, body, passport.here, dt, townsfolk.town)
  const sky = tm.bm.sky
  journal.update(body.x, body.z, sky?.time === 'cycle' ? Math.floor(sky._clock / CYCLE_SECONDS + 0.5) : null, dt)
}

// The "You've seen 4% of France · 0.01% of Earth" counter, in the map's
// corner (and under the big middle map, beside the Passport button).
// Worked out at most twice a second.
export function _showExplored(tm, x, z, now) {
  if (!tm._exploredEl) {
    tm._exploredEl = document.createElement('div')
    tm._exploredEl.id = 'world-explored'
    tm._mapEl.appendChild(tm._exploredEl)
    tm._worldBarEl = document.createElement('div')
    tm._worldBarEl.id = 'world-map-bar'
    tm._worldBarEl.innerHTML = '<span class="world-map-seen"></span><button type="button" class="world-where-btn"></button><button type="button" class="world-history-btn"></button><button type="button" class="world-passport-btn"></button>'
    for (const ev of ['pointerdown', 'pointerup', 'dblclick', 'wheel']) tm._worldBarEl.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'wheel' })
    tm._worldBarEl.querySelector('.world-passport-btn').addEventListener('click', (e) => {
      e.stopPropagation()
      if (passport.isOpen(tm._mapEl)) passport.close(tm._mapEl)
      else passport.open(tm._mapEl, tm.bm.survival?.active ? tm.bm.survival : null, tm.bm.game)
    })
    // The History Atlas (HistoryAtlas.js, 2026-12-07): the timeline.
    tm._worldBarEl.querySelector('.world-history-btn').addEventListener('click', (e) => {
      e.stopPropagation()
      passport.close(tm._mapEl)
      historyAtlas.open(tm.bm.survival?.active ? tm.bm.survival : null, tm.bm.game)
    })
    // Where Am I? (WhereAmI.js, 2026-12-07): the big map closes and off you go.
    tm._worldBarEl.querySelector('.world-where-btn').addEventListener('click', (e) => {
      e.stopPropagation()
      passport.close(tm._mapEl)
      const s = tm.bm.survival?.active ? tm.bm.survival : null
      if (whereAmI.blocked(s)) {
        s?._message?.(whereAmI.blocked(s), 3)
        return
      }
      tm._afterTravel()
      whereAmI.start(s)
    })
    tm._mapEl.appendChild(tm._worldBarEl)
  }
  if (now - (tm._exploredAt || 0) < 500) return
  tm._exploredAt = now
  const country = countryAtBlock(x, z)
  const st = explored.stats(country)
  const text = country ? t('exploredCounter', { pct: pctText(st.country || 0), country, earth: pctText(st.earth) }) : t('exploredCounterSea', { earth: pctText(st.earth) })
  // The small corner maps get the short version.
  const short = country ? t('exploredCounterShort', { pct: pctText(st.country || 0), country, earth: pctText(st.earth) }) : t('exploredCounterShortSea', { earth: pctText(st.earth) })
  if (tm._exploredEl.textContent !== short) tm._exploredEl.textContent = short
  const seen = tm._worldBarEl.firstChild
  if (seen.textContent !== text) seen.textContent = text
  const btn = tm._worldBarEl.lastChild
  const label = `${t('passportBtn')} · ${passport.count}`
  if (btn.textContent !== label) btn.textContent = label
  const hist = btn.previousSibling
  const histLabel = `${t('histBtn')} · ${historyAtlas.readSet.size}/${historyAtlas.total}`
  if (hist.textContent !== histLabel) hist.textContent = histLabel
  const where = hist.previousSibling
  const whereLabel = t('whereBtn', { n: whereAmI.left() })
  if (where.textContent !== whereLabel) where.textContent = whereLabel
}

// A tap on the globe (World Map mode, zoomed far out): "Fly to <place>?"
// if it's a spot you've cleared (FastTravel.js).
export function _tapGlobe(tm, at) {
  const s = tm.bm.survival?.active ? tm.bm.survival : null
  const globe = tm._globe
  if (!s || !globe) return
  const rect = globe.gl.getBoundingClientRect()
  if (!rect.width) return
  const spot = globe.pick((at.x - rect.left) / rect.width, (at.y - rect.top) / rect.height)
  tm._closeGlobeTravel()
  if (!spot) return
  const x = spot.lon * EARTH_DEG
  const z = -spot.lat * EARTH_DEG
  const box = document.createElement('div')
  box.id = 'globe-travel'
  box.className = 'map-pin-menu-like'
  for (const ev of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'wheel' })
  const place = countryAtBlock(x, z) || t('travelSomewhere')
  const btn = travelButton(s, x, z)
  box.innerHTML = `<div class="map-pin-title"></div><div class="map-pin-row">${btn.html}<button type="button" data-close="1"></button></div>`
  box.querySelector('.map-pin-title').textContent = t('travelTitle', { place })
  box.querySelector('[data-close]').textContent = t('travelCancel')
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.travel && flyTo(s, x, z)) tm._afterTravel()
    tm._closeGlobeTravel()
  })
  const mr = tm._mapEl.getBoundingClientRect()
  box.style.left = `${Math.max(4, Math.min(mr.width - 230, at.x - mr.left + 10))}px`
  box.style.top = `${Math.max(4, Math.min(mr.height - 110, at.y - mr.top + 10))}px`
  tm._mapEl.appendChild(box)
  tm._globeTravelEl = box
}

export function _closeGlobeTravel(tm) {
  tm._globeTravelEl?.remove()
  tm._globeTravelEl = null
}

// Just flew: the big map closes so you see where you landed.
export function _afterTravel(tm) {
  tm._mapPan = { x: 0, z: 0 }
  tm._closeGlobeTravel()
  if (tm._mapInteractive()) {
    tm._mapMode = 0
    tm._applyMapMode()
  }
}

export function _showBiome(tm, x, z) {
  if (!tm._biomeEl) {
    tm._biomeEl = document.createElement('div')
    tm._biomeEl.id = 'build-try-biome'
    tm._mapEl.appendChild(tm._biomeEl)
  }
  const cx = Math.floor(x)
  const cz = Math.floor(z)
  // The World Map mode: "Country · Province · City" (EarthPlaces.js).
  const earth = x !== null && tm.bm.world?.active && isEarthWorld() && !inCity(cx, cz) ? placeNameAt(-z / EARTH_DEG, x / EARTH_DEG) : ''
  if (earth) {
    // ...and the big real place you're in, on its own line (2026-10-23).
    const feature = tm._featureName(cx, cz)
    const text = feature ? `${earth}\n${feature}` : earth
    if (tm._biomeEl.textContent !== text) tm._biomeEl.textContent = text
    tm._biomeEl.style.display = ''
    return
  }
  const biome = x === null || inCity(cx, cz) ? '' : biomeName(sampleLand(cx, cz).biome)
  // Inside a village, castle or bridge (WorldStructures.js) it says so too.
  const place = biome ? tm.bm.world?.placeName(cx, cz) : ''
  const name = place ? `${place} · ${biome}` : biome
  if (tm._biomeEl.textContent !== name) tm._biomeEl.textContent = name
  tm._biomeEl.style.display = name ? '' : 'none'
}

export function cycleMap(tm) {
  // Where Am I?: the map is hidden - M opens the guess map instead.
  if (whereAmI.active && tm.active) {
    whereAmI.openGuess()
    return
  }
  tm._mapMode = (tm._mapMode + 1) % MAP_SIZES.length
  tm._applyMapMode()
}

// While building the map is always the small corner one (M is Mirror
// there); Try Map brings back the size picked with M.
export function _applyMapMode(tm) {
  if (!tm._mapEl) return
  tm._mapEl.dataset.size = tm.active ? MAP_SIZES[tm._mapMode] : 'normal'
  // The big map frees the mouse so it can be dragged; closing it puts
  // the view back on you and catches the mouse again.
  const interactive = tm._mapInteractive()
  if (!interactive) {
    passport.close(tm._mapEl)
    historyAtlas.close()
    tm._closeGlobeTravel()
  }
  if (interactive !== tm._mapEl.classList.contains('interactive')) {
    tm._mapEl.classList.toggle('interactive', interactive)
    tm._mapPan = { x: 0, z: 0 }
    // The World Map mode's big map opens as a real-world atlas.
    tm._mapZoom = interactive ? tm._mapOpenZoom() : 1
    const canvas = tm.bm.renderer.domElement
    try {
      if (interactive) document.exitPointerLock()
      else if (tm.active && !tm.bm.menuOpen) canvas.requestPointerLock()?.catch(() => {})
    } catch {
      // No pointer lock here (tests).
    }
  }
  const touch = document.body.classList.contains('touch-play-on')
  const pinHint = tm.bm.survival?.active ? ` · ${t(touch ? 'mapPinHintTouch' : 'mapPinHint')}` : ''
  tm._mapHintEl.textContent = interactive ? t(touch ? 'mapDragHintTouch' : 'mapDragHint') + pinHint : ''
  tm._mapCloseEl.setAttribute('aria-label', t('mapCloseBtn'))
  // Drawn at the size it's shown, so the blocks stay crisp.
  const px = Math.max(1, Math.round(tm._mapEl.clientWidth * Math.min(window.devicePixelRatio || 1, 2)))
  tm._mapCanvas.width = px
  tm._mapCanvas.height = px
  tm._mapDrawAt = 0
  tm._mapVersion = -1
  tm._mapBuiltAt = 0
}

// Building (not trying): the same minimap, following the flying camera.
// The picture is redrawn from the blocks at most every 1.5s after an
// edit (it reads every block, so not every frame).
export function drawBuildMap(tm, now, visible) {
  tm._ensureMapEl()
  if (!visible) {
    tm._mapEl.style.display = 'none'
    return
  }
  if (tm._mapEl.style.display === 'none') {
    tm._mapEl.style.display = 'block'
    tm._applyMapMode()
  }
  if (!tm._mapImage || (tm._mapVersion !== tm.bm._mapVersion && now - tm._mapBuiltAt > 1500)) {
    tm._mapImage = tm.bm._buildTopDownMap()
    tm._mapVersion = tm.bm._mapVersion
    tm._mapBuiltAt = now
    tm._mapDrawAt = 0
  }
  const cam = tm.bm.camera.position
  tm._drawMap(now, cam.x / tm.B, cam.z / tm.B)
}

// The World Map mode's unexplored fog (ExploredMap.js) over the map.
export function _drawExplored(_tm, ctx, ox, oz, span, k) {
  explored.draw(ctx, ox, oz, span, k)
}

export function _drawMap(tm, now, x = tm.pos.x, z = tm.pos.z) {
  // Redrawn every frame while the big map is being dragged or zoomed (it
  // used to keep to ~16 a second, which felt laggy), else ~16 a second.
  const moving = tm._mapInteractive() && (tm._mapEl.classList.contains('dragging') || now - (tm._mapMovedAt || 0) < 300)
  if (!tm._mapImage || (!moving && now - tm._mapDrawAt < 60)) return
  tm._mapDrawAt = now
  const c = tm._mapCanvas
  const ctx = c.getContext('2d')
  const s = c.width
  const cells = tm._mapImage.width
  ctx.imageSmoothingEnabled = false
  // Map cell (cx, cz) -> canvas: the whole city, or - with Map 1's open
  // world - a window of the land around you, you in the middle.
  tm._freeMouseForMap()
  const world = tm.bm.world?.active ? tm.bm.world : null
  // Up in a game mode's arena: that arena from above, not the land far
  // below it (SkyMap.js).
  if (!tm._skyMap) tm._skyMap = new SkyMap(tm.bm)
  const sky = world && tm.active ? tm._skyMap.layer(x, tm.pos.y, z, now) : null
  const moved = tm._mapZoom !== 1 || tm._mapPan.x || tm._mapPan.z
  const windowed = world || moved
  let span = windowed ? tm._mapSpan() : cells
  let ox = windowed ? (world ? x : 0) + tm._mapPan.x - span / 2 : -cells / 2
  let oz = windowed ? (world ? z : 0) + tm._mapPan.z - span / 2 : -cells / 2
  // Up in an arena (a Deathmatch map is 121 wide - more than the corner
  // map's 96): fit the whole arena, its middle in the middle, so every
  // edge shows (2026-11-28). The big middle map can still zoom and drag.
  if (sky) {
    const free = tm._mapInteractive()
    span = (Math.max(sky.w, sky.h) + 4) * (free ? tm._mapZoom : 1)
    ox = sky.x0 + sky.w / 2 + (free ? tm._mapPan.x : 0) - span / 2
    oz = sky.z0 + sky.h / 2 + (free ? tm._mapPan.z : 0) - span / 2
  }
  const k = s / span
  // The World Map mode's big map zoomed far out: the globe.
  const earth = !!world && !sky && isEarthWorld()
  const pic = earth ? world.earthPicture() : null
  const globeView = earth && tm._mapInteractive() && span > GLOBE_FROM
  // Between GLOBE_FADE_FROM and GLOBE_FROM: both, the globe fading in.
  const fade = earth && tm._mapInteractive() ? THREE.MathUtils.clamp((span - GLOBE_FADE_FROM) / (GLOBE_FROM - GLOBE_FADE_FROM), 0, 1) : 0
  const globeShown = fade > 0
  // Solid, not see-through: the world behind showed through as blocks.
  if (earth !== tm._mapEl.classList.contains('earth')) tm._mapEl.classList.toggle('earth', earth)
  if (globeView !== tm._mapEl.classList.contains('globe')) tm._mapEl.classList.toggle('globe', globeView)
  if (globeShown !== !!tm._globeShown) {
    tm._globeShown = globeShown
    if (globeShown && !tm._globe) tm._globe = new EarthGlobe(tm._mapEl)
    tm._globe?.show(globeShown)
  }
  if (tm._globe) tm._globe.setFade(globeView ? 1 : THREE.MathUtils.smoothstep(fade, 0, 0.7))
  // The flat map fades out over the second half.
  const flat = globeView ? '' : fade > 0.4 ? String(1 - THREE.MathUtils.smoothstep(fade, 0.4, 1)) : ''
  if (c.style.opacity !== flat) c.style.opacity = flat
  if (sky) {
    ctx.fillStyle = '#16202c'
    ctx.fillRect(0, 0, s, s)
    ctx.drawImage(sky.canvas, (sky.x0 - ox) * k, (sky.z0 - oz) * k, sky.w * k, sky.h * k)
    // The arena's name where the biome usually shows ("Small Town").
    const name = tm.bm.survival?.party?.ext?.mapName?.() || ''
    if (!tm._biomeEl) tm._showBiome(null)
    if (tm._biomeEl.textContent !== name) tm._biomeEl.textContent = name
    tm._biomeEl.style.display = name ? '' : 'none'
  } else if (!world && windowed) {
    ctx.fillStyle = '#1d2a1a'
    ctx.fillRect(0, 0, s, s)
    ctx.drawImage(tm._mapImage, (-cells / 2 - ox) * k, (-cells / 2 - oz) * k, cells * k, cells * k)
    tm._showBiome(null)
  } else if (globeView) {
    tm._mapView = null
    tm.bm.survival?.pins?.draw(null)
    // The map's middle faces you; you're the arrow on it.
    tm._globe.setPicture(pic)
    tm._globe.setFog(explored.globeCanvas())
    const yawNow = tm.bm._yaw
    tm._globe.draw(s, -(oz + span / 2) / EARTH_DEG, (ox + span / 2) / EARTH_DEG, span / EARTH_DEG, { lat: -z / EARTH_DEG, lon: x / EARTH_DEG, ang: Math.atan2(-Math.cos(yawNow), -Math.sin(yawNow)) })
    tm._showBiome(x, z)
    tm._showExplored(x, z, now)
    // Spinning/zooming: keep drawing every frame.
    if (moving) tm._mapDrawAt = 0
    return
  } else if (world) {
    ctx.fillStyle = '#1d2a1a'
    ctx.fillRect(0, 0, s, s)
    // The World Map mode: the whole-Earth picture underneath, so tiles
    // not drawn yet show the right land (just less sharp) instead of
    // squares filling in.
    if (pic) tm._drawEarthPicture(ctx, pic.canvas, ox, oz, k, span)
    // Tiles grow with the view (32 cells, 64, 128...), so a zoomed-out map
    // still needs only about a hundred of them.
    world.prewarmMap(x, z, earth ? GLOBE_FROM : GLOBE_MOST)
    let T = 32
    while (span / T > 10) T *= 2
    // Detailed tiles (1024 noise reads each) are drawn a few milliseconds'
    // worth per draw, nearest the middle first; until a tile's turn comes
    // a quick coarse one stands in (made within its own small budget -
    // past it, one flat colour), so nothing shows as a dark gap.
    const until = performance.now() + (moving ? MAP_MOVING_BUDGET_MS : tm._mapInteractive() ? MAP_TILE_BUDGET_MS * 2 : MAP_TILE_BUDGET_MS)
    const coarseUntil = until + MAP_COARSE_BUDGET_MS
    // The villages/castles/bridges in view get planned, one per draw -
    // never mid-drag (one castle takes ~10ms) or zoomed far out.
    if (MAP_SIZES[tm._mapMode] !== 'normal' && !moving && span <= MAP_PLAN_MAX_SPAN) world.prefetchPlansAround(ox + span / 2, oz + span / 2, span / 2)
    const tiles = []
    for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + span) / T); tx++) {
      for (let tz = Math.floor(oz / T); tz <= Math.floor((oz + span) / T); tz++) {
        tiles.push([((tx + 0.5) * T - ox - span / 2) ** 2 + ((tz + 0.5) * T - oz - span / 2) ** 2, tx, tz])
      }
    }
    tiles.sort((a, b) => a[0] - b[0])
    let missing = false
    // Land drawn smooth, like a real map (OpenWorld._drawTile).
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    for (const [, tx, tz] of tiles) {
      // A sharp tile is up to 128x128 samples (~15 ms): drawn by the
      // map's tile workers (OpenWorld._requestTile), asked for at any
      // time. Without them none is drawn here mid-drag/zoom - the
      // stand-ins below are already sharp enough.
      const tile = world.mapTile(tx, tz, world.tilesOffThread() || (performance.now() < until && (!moving || T <= 64)), T)
      if (!tile) missing = true
      // Not drawn yet: the smaller tiles inside it (zooming out), else a
      // bigger, already drawn tile's piece (zooming in - the map is drawn
      // ahead at every zoom when the game starts, OpenWorld.prewarmMap),
      // so zooming never shows it loading.
      const kids = tile ? null : world.mapTileChildren(tx, tz, T)
      if (kids) {
        for (const [cv, fx, fz, f] of kids) ctx.drawImage(cv, (tx * T + fx * T - ox) * k, (tz * T + fz * T - oz) * k, f * T * k + 0.5, f * T * k + 0.5)
        continue
      }
      const part = tile ? null : world.mapTilePart(tx, tz, T)
      // The Earth picture underneath is already as sharp as a stand-in.
      if (!tile && !part && pic) continue
      const img = tile ? tile.canvas : part ? null : world.mapTileCoarse(tx, tz, T, performance.now() < coarseUntil)
      if (part) ctx.drawImage(part.canvas, part.sx, part.sy, part.sw, part.sw, (tx * T - ox) * k, (tz * T - oz) * k, T * k + 0.5, T * k + 0.5)
      else if (img) ctx.drawImage(img, (tx * T - ox) * k, (tz * T - oz) * k, T * k + 0.5, T * k + 0.5)
      else {
        const color = world._cellColor(tx * T + T / 2, tz * T + T / 2)
        ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`
        ctx.fillRect((tx * T - ox) * k, (tz * T - oz) * k, T * k + 0.5, T * k + 0.5)
      }
    }
    // Not all drawn yet: come back next frame instead of waiting out
    // the usual redraw gap.
    if (missing) tm._mapDrawAt = 0
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(tm._mapImage, (-cells / 2 - ox) * k, (-cells / 2 - oz) * k, cells * k, cells * k)
    if (earth) {
      // Highways and the real cities' names (Highways.js), under the fog.
      world.drawRealMap(ctx, ox, oz, span, k)
      tm._drawExplored(ctx, ox, oz, span, k)
      // The travel journal (TravelJournal.js) over the fog.
      if (tm.bm.survival?.active) journal.draw(ctx, ox, oz, span, k, s)
      tm._showExplored(x, z, now)
    }
    tm._showBiome(x, z)
    if (globeShown) {
      tm._globe.setPicture(pic)
      tm._globe.setFog(explored.globeCanvas())
      const yawNow = tm.bm._yaw
      tm._globe.draw(s, -(oz + span / 2) / EARTH_DEG, (ox + span / 2) / EARTH_DEG, span / EARTH_DEG, { lat: -z / EARTH_DEG, lon: x / EARTH_DEG, ang: Math.atan2(-Math.cos(yawNow), -Math.sin(yawNow)) })
      if (moving) tm._mapDrawAt = 0
    }
  } else {
    ctx.drawImage(tm._mapImage, 0, 0, s, s)
    tm._showBiome(null)
  }
  tm._mapView = { ox, oz, k, s }
  // Zombie Extraction's helicopter: a pulsing red ring.
  // Helicopter Escape's fuel cans still out there: yellow dots.
  for (const c of tm.bm.survival?.fuel?.cans || []) {
    ctx.beginPath()
    ctx.arc((c.x - ox) * k, (c.z - oz) * k, Math.max(3, s / 55), 0, Math.PI * 2)
    ctx.fillStyle = '#ffd23a'
    ctx.strokeStyle = '#3a1010'
    ctx.lineWidth = Math.max(1, s / 160)
    ctx.fill()
    ctx.stroke()
  }
  // Take Back the City: your streets and the dark ones (TakeBack.js).
  tm.bm.survival?.takeBack?.drawMap(ctx, ox, oz, k, s)
  // You Are the Horde: people, guards and your horde (HordeMode.js).
  tm.bm.survival?.horde?.drawMap(ctx, ox, oz, k, s)
  // Shrinking Zone (ShrinkZone.js): the safe zone in green, the next one in white.
  for (const ring of tm.bm.survival?.zone?.mapRings() || []) {
    ctx.beginPath()
    ctx.arc((ring.x - ox) * k, (ring.z - oz) * k, ring.r * k, 0, Math.PI * 2)
    ctx.strokeStyle = ring.next ? 'rgba(255, 255, 255, 0.85)' : '#7dff4a'
    ctx.lineWidth = Math.max(1.5, s / (ring.next ? 160 : 90))
    ctx.setLineDash(ring.next ? [4, 4] : [])
    ctx.stroke()
    ctx.setLineDash([])
  }
  const ex = tm.bm.survival?._extract
  if (ex) {
    const pulse = 0.5 + 0.5 * Math.sin(now / 180)
    ctx.beginPath()
    ctx.arc((ex.x - ox) * k, (ex.z - oz) * k, Math.max(4, s / 40) * (1 + pulse * 0.5), 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(230, 60, 40, 0.85)'
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = Math.max(1.5, s / 120)
    ctx.fill()
    ctx.stroke()
  }
  // Map pins, yours and the ones shared with you (MapPins.js).
  if (tm.bm.survival?.active) tm.bm.survival.pins?.draw(ctx, ox, oz, k, s, tm._mapEl)
  // A game mode's own dots (Team Deathmatch: your teammates; Hardpoint:
  // the zone, bigger - d.r; Domination: A B C - d.label).
  for (const d of tm.bm.survival?.party?.ext?.mapDots?.() || []) {
    ctx.beginPath()
    ctx.arc((d.x - ox) * k, (d.z - oz) * k, Math.max(3, s / 45) * (d.r || 1), 0, Math.PI * 2)
    ctx.fillStyle = `#${d.color.toString(16).padStart(6, '0')}`
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = Math.max(1, s / 160)
    ctx.fill()
    ctx.stroke()
    // (Domination: the zone's letter on its dot.)
    if (d.label) {
      ctx.font = `bold ${Math.max(8, Math.round(s / 30))}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#111'
      ctx.fillText(d.label, (d.x - ox) * k, (d.z - oz) * k + 0.5)
    }
  }
  // Where you are, and which way you're looking.
  const px = (x - ox) * k
  const pz = (z - oz) * k
  const yaw = tm.bm._yaw
  const ang = Math.atan2(-Math.cos(yaw), -Math.sin(yaw))
  const r = Math.max(5, s / 34)
  ctx.save()
  ctx.translate(px, pz)
  ctx.rotate(ang)
  ctx.beginPath()
  ctx.moveTo(r * 1.4, 0)
  ctx.lineTo(-r, r * 0.85)
  ctx.lineTo(-r * 0.45, 0)
  ctx.lineTo(-r, -r * 0.85)
  ctx.closePath()
  ctx.fillStyle = '#ffde5c'
  ctx.strokeStyle = '#1a1408'
  ctx.lineWidth = Math.max(1.5, r / 4)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}
