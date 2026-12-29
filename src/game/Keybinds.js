// Settings > Controls: the keys Map 1 (walking the block city - Play and
// Try Map) reads, every one rebindable. Cleaned 2026-10-10 (Gaymi: "delete
// all of these") - the list still held ~35 actions from the deleted old
// Map 1 (flashlight, dodge, parry, fast travel, night vision...) that did
// nothing, and movement/sprint/crouch were shown but Try Map read W/A/S/D,
// Shift and C straight off the keyboard. Now BuildTryMode reads them from
// here (heldAction). Crouch keeps Ctrl/Caps Lock and movement the arrow
// keys as fallbacks (fallbackFor) unless another action took that key, so
// remapping never locks anyone out of basic control.
import { setKeyNameLookup } from './i18n.js'

const STORAGE_KEY = 'gayz-keybinds'

export const ACTIONS = [
  { id: 'moveForward', defaultKey: 'KeyW', labelKey: 'actionMoveForward' },
  { id: 'moveBack', defaultKey: 'KeyS', labelKey: 'actionMoveBack' },
  { id: 'moveLeft', defaultKey: 'KeyA', labelKey: 'actionMoveLeft' },
  { id: 'moveRight', defaultKey: 'KeyD', labelKey: 'actionMoveRight' },
  { id: 'jump', defaultKey: 'Space', labelKey: 'actionJump' },
  { id: 'sprint', defaultKey: 'ShiftLeft', labelKey: 'actionSprint' },
  { id: 'crouch', defaultKey: 'KeyC', labelKey: 'actionCrouch' },
  { id: 'reload', defaultKey: 'KeyR', labelKey: 'actionReload' },
  // Doors, chests, levers and the camp's people.
  { id: 'use', defaultKey: 'KeyE', labelKey: 'actionUse' },
  // Turns the gun to show it off at an angle, like Kirka (2026-10-10).
  { id: 'inspectWeapon', defaultKey: 'KeyX', labelKey: 'actionInspectWeapon' },
  // Minimap size: normal -> big -> big in the middle of the screen -> normal.
  { id: 'cycleMap', defaultKey: 'KeyM', labelKey: 'actionCycleMap' },
  // Camera: first person -> third person behind -> in front (2026-10-13).
  { id: 'cameraView', defaultKey: 'KeyP', labelKey: 'actionCameraView' },
  // Throws one of the held item on the ground (PlayInventory.drop,
  // 2026-10-30). Q is also the Map Editor's rotate key - that one only
  // works while building, this one only in a game.
  { id: 'dropItem', defaultKey: 'KeyQ', labelKey: 'actionDropItem' },
  // Opens the emote wheel (Emotes.js, 2026-10-31; Z and a wheel since
  // 2026-11-01, when B became the Shop).
  { id: 'emote', defaultKey: 'KeyZ', labelKey: 'actionEmote' },
  // Opens the Shop: items, traps, upgrades, ammo, quests (PlayShop.js).
  { id: 'shop', defaultKey: 'KeyB', labelKey: 'actionShop' },
  // Sprays your own picture on the block you look at (Sprays.js, 2026-11-01).
  { id: 'spray', defaultKey: 'KeyY', labelKey: 'actionSpray' },
  // Shows this run's Zombie Bingo card (ZombieBingo.js, 2026-11-09).
  { id: 'bingo', defaultKey: 'KeyJ', labelKey: 'actionBingo' },
  // Opens the spin ring's editor and item bag (RingEditor.js, 2026-11-15).
  { id: 'ringBag', defaultKey: 'KeyI', labelKey: 'actionRingBag' },
  // Keeps walking forward hands-free until Back, Forward or this key
  // again (Settings ideas list, Controls #15, 2026-11-11).
  { id: 'autoRun', defaultKey: 'KeyO', labelKey: 'actionAutoRun' },
  // Hides the whole HUD in a game, for clean screenshots (Settings ideas
  // list, HUD #26, 2026-11-11). Same as Settings > Controls > Hide HUD.
  { id: 'hideHud', defaultKey: 'F1', labelKey: 'actionHideHud' },
  // Saves the last ~30 seconds of the game as a video (ClipMaker.js,
  // 2026-11-19). Also on the pause screen.
  { id: 'saveClip', defaultKey: 'KeyK', labelKey: 'actionSaveClip' },
  // Deathmatch's grappling hook (DeathmatchHook.js, 2026-11-28).
  { id: 'grapple', defaultKey: 'KeyG', labelKey: 'actionGrapple' },
  // Team Deathmatch's ping marker (DeathmatchPing.js, 2026-11-29; Z was
  // already Emote).
  { id: 'ping', defaultKey: 'KeyH', labelKey: 'actionPing' },
  // Zombie Translator on/off (ZombieTranslator.js, 2026-11-29) - same as
  // Settings > Gameplay > Zombie Translator.
  { id: 'translator', defaultKey: 'KeyU', labelKey: 'actionTranslator' },
  // Scout Drone up / back (ScoutDrone.js, 2026-11-29; L is only the Map
  // Editor's line tool).
  { id: 'drone', defaultKey: 'KeyL', labelKey: 'actionDrone' },
  // The flashlight in a Blackout Night (Blackout.js, 2026-12-03). F is
  // also the Map Editor's fill and Spectate Photo's selfie - neither is
  // in play at the same time.
  { id: 'flashlight', defaultKey: 'KeyF', labelKey: 'actionFlashlight' },
  // Use a Bandage to stop a Blood Trail (BloodTrail.js, 2026-12-03). T
  // is only the Map Editor's Try Map key otherwise.
  { id: 'bandage', defaultKey: 'KeyT', labelKey: 'actionBandage' },
  // Night Vision Goggles on / off (NightVision.js, 2026-12-05). N is
  // only the Map Editor's mirror key otherwise.
  { id: 'nightVision', defaultKey: 'KeyN', labelKey: 'actionNightVision' },
  // A co-op class's power (CoopClasses.js) and the Zombie Boss's roar
  // (ZombieBoss.js), 2026-12-14. Every letter was taken, so the key left
  // of 1.
  { id: 'classPower', defaultKey: 'Backquote', labelKey: 'actionClassPower' },
  // Friends Voice Chat's open mic on / off (FriendVoice.js, 2026-12-14).
  { id: 'voiceMic', defaultKey: 'Period', labelKey: 'actionVoiceMic' },
  // Dodge aside (DodgeShove.js, 2026-12-25): every letter is taken, so
  // tapping a move key twice does it too.
  { id: 'dodge', defaultKey: 'Comma', labelKey: 'actionDodge' },
]

// Extra keys that also work for an action, as long as no action is bound
// to them.
const FALLBACK_KEYS = {
  moveForward: ['ArrowUp'],
  moveBack: ['ArrowDown'],
  moveLeft: ['ArrowLeft'],
  moveRight: ['ArrowRight'],
  sprint: ['ShiftRight'],
  crouch: ['ControlLeft', 'ControlRight', 'CapsLock'],
}

// Keys that can't be rebound but still show up in text - the code that
// handles them reads them from here too, so text and behavior can't differ.
export const FIXED_KEYS = {
  inventory: 'Tab',
  buildTry: 'KeyT',
  buildMirror: 'KeyN',
  buildZoom: 'KeyV',
  buildFill: 'KeyF',
  buildReplace: 'KeyR',
  buildShape: 'KeyG',
  buildRotate: 'KeyQ',
}

function defaultBindings() {
  const defaults = {}
  for (const a of ACTIONS) defaults[a.id] = a.defaultKey
  return defaults
}

function loadBindings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    // Only actions that still exist - removed ones (Taunt, Slow-Motion,
    // Screenshot... 2026-10-01) would otherwise linger in old saves and
    // still count as "taken" when another action is rebound to their key.
    const out = defaultBindings()
    for (const id of Object.keys(out)) if (typeof parsed[id] === 'string') out[id] = parsed[id]
    // Sprint's old default was E, which is Use now - a save still holding
    // it gets Shift back instead of two actions on one key.
    if (parsed.sprint === 'KeyE' && out.use === 'KeyE') out.sprint = 'ShiftLeft'
    // Emote's old default was B, which is the Shop now (2026-11-01).
    if (parsed.emote === 'KeyB' && typeof parsed.shop !== 'string') out.emote = 'KeyZ'
    // A newer action (Ping's H, 2026-11-29) whose default key a save already
    // gave to something else starts unset ("-") instead of sharing it.
    const saved = new Set(Object.keys(out).filter((id) => typeof parsed[id] === 'string').map((id) => out[id]))
    for (const id of Object.keys(out)) if (typeof parsed[id] !== 'string' && saved.has(out[id])) out[id] = ''
    return out
  } catch {
    return defaultBindings()
  }
}

function saveBindings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings))
  } catch {
    // Storage unavailable - rebinds just won't persist across sessions.
  }
}

let bindings = loadBindings()

// Re-reads storage - main.js calls this after Cloud Save's pre-boot pull
// (CloudPreBoot.js), which can change the saved keybinds after this module
// already loaded them at import time.
export function reloadBindings() {
  bindings = loadBindings()
}

export function getKeyFor(action) {
  return bindings[action]
}

export function setBinding(action, code) {
  bindings[action] = code
  saveBindings()
}

export function resetBindings() {
  bindings = defaultBindings()
  saveBindings()
}

// Export/Import Keybinds Code (Controls tab) - a plain {action: code}
// snapshot, same shape saveBindings already persists, just exposed for
// Game.js to base64-encode/decode rather than looping setBinding per
// action (which would call saveBindings() once per key instead of once
// total).
export function getAllBindings() {
  return { ...bindings }
}

export function setAllBindings(map) {
  const validIds = new Set(ACTIONS.map((a) => a.id))
  const next = { ...bindings }
  for (const [id, code] of Object.entries(map)) {
    if (validIds.has(id) && typeof code === 'string') next[id] = code
  }
  bindings = next
  saveBindings()
}

// Every key that does this action right now: its binding plus any free
// fallback key.
export function keysFor(action) {
  const bound = new Set(Object.values(bindings))
  return [bindings[action], ...(FALLBACK_KEYS[action] || []).filter((k) => !bound.has(k))].filter((k) => k && !blockedKeys.has(k))
}

// Couch Co-op's keyboard Player 2 (CouchKeys.js) owns the arrows, the
// number pad and Right Shift while playing: Player 1 doesn't also move.
let blockedKeys = new Set()
export function setBlockedKeys(list) {
  blockedKeys = new Set(list)
}

// Is the action held, given the set of key codes currently down?
export function heldAction(keys, action) {
  return keysFor(action).some((k) => keys.has(k))
}

// ---------- Controller button icons (2026-12-13) ----------
// Which controller button presses which action (standard gamepad button
// numbers; ControlSettings.js reads this too). 10 = left stick click
// (run), 11 = right stick click.
export const PAD_BUTTONS = { 0: 'jump', 1: 'crouch', 2: 'reload', 3: 'use', 11: 'cameraView', 12: 'cycleMap', 13: 'dropItem', 14: 'emote', 15: 'shop' }
const PAD_NAMES = {
  xbox: { 0: 'Ⓐ', 1: 'Ⓑ', 2: 'Ⓧ', 3: 'Ⓨ', 10: 'LS', 11: 'RS', 12: 'D-pad ↑', 13: 'D-pad ↓', 14: 'D-pad ←', 15: 'D-pad →', move: 'L-stick' },
  ps: { 0: '✕', 1: '○', 2: '□', 3: '△', 10: 'L3', 11: 'R3', 12: 'D-pad ↑', 13: 'D-pad ↓', 14: 'D-pad ←', 15: 'D-pad →', move: 'L-stick' },
}
const PAD_FOR_ACTION = { sprint: 10 }
for (const [i, a] of Object.entries(PAD_BUTTONS)) PAD_FOR_ACTION[a] = Number(i)
const MOVE_ACTIONS = ['moveForward', 'moveLeft', 'moveBack', 'moveRight']

// null = keyboard hints; 'xbox' / 'ps' while the last thing used was a
// controller (ControlSettings.js flips it), so "Press E" reads "Press Ⓨ".
let padStyle = null
export function setPadHints(style) {
  padStyle = style === 'xbox' || style === 'ps' ? style : null
}
export function padHints() {
  return padStyle
}

// The controller button for an action, or null if it has none.
export function padLabel(action, style = padStyle) {
  const names = PAD_NAMES[style]
  if (!names) return null
  if (action === 'move' || MOVE_ACTIONS.includes(action)) return names.move
  const i = PAD_FOR_ACTION[action]
  return i === undefined ? null : names[i]
}

// What hints show for a key: the controller button that does the same
// thing while a controller is in use, else the key's own name.
export function keyLabel(code) {
  if (padStyle && code) {
    const action = Object.keys(bindings).find((a) => bindings[a] === code && padLabel(a))
    if (action) return padLabel(action)
  }
  return keyName(code)
}

// Human-readable label for a KeyboardEvent.code (the rebind UI always
// shows this one, never a controller button).
export function keyName(code) {
  if (!code) return '-'
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  const special = {
    Space: 'Space',
    Period: '.',
    Comma: ',',
    Quote: "'",
    Semicolon: ';',
    ControlLeft: 'Ctrl',
    ControlRight: 'Ctrl',
    ShiftLeft: 'Shift',
    ShiftRight: 'Shift',
    AltLeft: 'Alt',
    AltRight: 'Alt',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Escape: 'Esc',
    Tab: 'Tab',
    Backquote: '`',
    Slash: '/',
    BracketLeft: '[',
    BracketRight: ']',
    Minus: '-',
    Equal: '=',
    CapsLock: 'Caps',
    Backslash: '\\',
  }
  return special[code] || code
}

// Fills {key:<id>} in any translated text (see i18n.js): a rebindable
// action's current key, a fixed key, or "move"
// (all four movement keys, e.g. WASD).
setKeyNameLookup((id) => {
  if (id === 'move') return padLabel('move') || MOVE_ACTIONS.map((a) => keyName(bindings[a])).join('')
  if (bindings[id]) return keyLabel(bindings[id])
  if (FIXED_KEYS[id]) return keyLabel(FIXED_KEYS[id])
  return undefined
}, () => !!padStyle)
