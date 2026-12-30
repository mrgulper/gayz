// Player roles (2026-12-20): a small badge beside a player's name, and for
// staff roles a Staff page with reports and powers. One list, shared by
// the game, the server (api/_lib/roles.js) and the team's tools, with no
// browser code and no imports.
//
//   rank    higher = more trusted. Staff can only act on players whose
//           highest role ranks below their own.
//   staff   true = sees the Staff page (send reports, read reports).
//   canHide true = the player may hide this badge. Staff badges must
//           always show (Gaymi: "admin and helper these roles must show"),
//           except the owner's, who chooses.
//   powers  what the Staff page lets them do:
//             warn, close (mark a report handled), owner (send it to the
//             owner), kick, mute: [allowed minutes], ban: [allowed minutes]
//           Minutes match api/_lib/admin.js MUTE_MINUTES / BAN_MINUTES
//           (0 = forever).
//
// ADDING A ROLE: add one row here and its name (`roleName_<id>`) and
// description (`roleDesc_<id>`) in all four src/game/i18n files.
export const MUTE_ALL = [60, 1440, 10080, 0]
export const BAN_ALL = [60, 1440, 10080, 0]
const MOD_POWERS = { warn: true, close: true, owner: true, kick: true, mute: [60, 1440, 10080], ban: [60, 1440, 10080] }
const TOP_POWERS = { warn: true, close: true, owner: true, kick: true, mute: MUTE_ALL, ban: BAN_ALL }

export const ROLE_LIST = [
  // The team (Staff page)
  { id: 'owner', glyph: 'crown', color: '#f2b822', dark: true, name: 'Owner', rank: 100, staff: true, canHide: true, powers: TOP_POWERS },
  { id: 'coOwner', glyph: 'gem', color: '#2fb8d4', name: 'Co-Owner', rank: 90, staff: true, canHide: false, powers: TOP_POWERS },
  { id: 'admin', glyph: 'hammer', color: '#d8453a', name: 'Game Admin', rank: 80, staff: true, canHide: false, powers: TOP_POWERS },
  { id: 'mod', glyph: 'shield', color: '#3a7be0', name: 'Moderator', rank: 70, staff: true, canHide: false, powers: MOD_POWERS },
  { id: 'trialMod', glyph: 'shieldHalf', color: '#5f9fe0', name: 'Trial Mod', rank: 60, staff: true, canHide: false, powers: { warn: true, close: true, owner: true, kick: true, mute: [60, 1440], ban: [] } },
  { id: 'discordAdmin', glyph: 'chat', color: '#5865f2', name: 'Discord Admin', rank: 55, staff: true, canHide: false, powers: { warn: true, close: true, owner: true, mute: [60], ban: [] } },
  { id: 'helper', glyph: 'sprout', color: '#3fae5a', name: 'Helper', rank: 50, staff: true, canHide: false, powers: { owner: true, ban: [], mute: [] } },
  { id: 'discordMod', glyph: 'chats', color: '#7b86f5', name: 'Discord Mod', rank: 45, staff: true, canHide: false, powers: { owner: true, ban: [], mute: [] } },
  // Badges only
  { id: 'bugHunter', glyph: 'bug', color: '#7cb342', name: 'Bug Hunter', rank: 30, canHide: true },
  { id: 'tester', glyph: 'flask', color: '#26a69a', name: 'Tester', rank: 29, canHide: true },
  { id: 'eventHost', glyph: 'balloon', color: '#ff8a3d', name: 'Event Host', rank: 28, canHide: true },
  { id: 'builder', glyph: 'bricks', color: '#a1663a', name: 'Builder', rank: 27, canHide: true },
  { id: 'artist', glyph: 'palette', color: '#d9539e', name: 'Artist', rank: 26, canHide: true },
  { id: 'creator', glyph: 'camera', color: '#e53935', name: 'Content Creator', rank: 25, canHide: true },
  { id: 'translator', glyph: 'globe', color: '#1e9bd7', name: 'Translator', rank: 24, canHide: true },
  { id: 'champion', glyph: 'trophy', color: '#d4a017', dark: true, name: 'Champion', rank: 23, canHide: true },
  { id: 'og', glyph: 'medal', color: '#9c7a3c', name: 'OG Player', rank: 22, canHide: true },
  { id: 'supporter', glyph: 'heart', color: '#e8407a', name: 'Supporter', rank: 21, canHide: true },
  // VIP: given by hand, or by itself once a signed-in player's gems reach
  // the amount the team set (api/_lib/roles.js claimVip).
  { id: 'vip', glyph: 'star', color: '#f5c518', dark: true, name: 'VIP', rank: 20, canHide: true },
  { id: 'friend', glyph: 'person', color: '#7e57c2', name: 'Friend of Tazbot.io', rank: 19, canHide: true },
  // The team picks the name, icon and colour (Gaymi: always a Custom option).
  { id: 'custom', glyph: 'pencil', color: '#ff2e88', name: 'Custom', rank: 18, canHide: true },
]
// The little pictures (24 x 24, filled, even-odd for holes). A badge is a
// rounded square in the role's colour with its picture in white (dark on
// the light gold/yellow ones). The project draws no emoji in its UI.
export const ROLE_GLYPHS = {
  crown: 'M3 17h18v3H3zM3 6l5 4.5L12 4l4 6.5L21 6l-1.6 9.5H4.6z',
  gem: 'M6.5 3h11l4.5 6-10 12L2 9z',
  hammer: 'M13.5 2.5l8 8-3 3-2.2-2.2-8.6 8.6a2 2 0 0 1-2.8 0l-.8-.8a2 2 0 0 1 0-2.8l8.6-8.6-2.2-2.2z',
  shield: 'M12 2l8 3v6c0 5.2-3.4 9.6-8 11-4.6-1.4-8-5.8-8-11V5z',
  shieldHalf: 'M12 2l8 3v6c0 5.2-3.4 9.6-8 11-4.6-1.4-8-5.8-8-11V5zm0 2.6V19.8c3.2-1.4 5.5-4.8 5.5-8.8V6.7z',
  chat: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  chats: 'M2 3h13v9H7l-5 4zM17 7h5v12l-4-3H9v-2h8z',
  sprout: 'M11 22v-7.2C5.4 14.6 3 11 3 4.5c5.7 0 8 3 8 7.6.9-4 3.5-6.1 10-6.1 0 6-2.6 8.6-8 8.8V22z',
  bug: 'M9 3l1.6 2.4a5 5 0 0 1 2.8 0L15 3l1.6 1-1.5 2.3A5 5 0 0 1 17 9h3v2h-3v2h3v2h-3a5 5 0 0 1-10 0H4v-2h3v-2H4V9h3a5 5 0 0 1 1.9-2.7L7.4 4z',
  flask: 'M8.5 2h7v2H14v5.2l6 10A2 2 0 0 1 18.3 22H5.7A2 2 0 0 1 4 19.2l6-10V4H8.5z',
  balloon: 'M12 2c3.6 0 6.5 3 6.5 7S15.6 16.5 12 16.5 5.5 13 5.5 9 8.4 2 12 2zm-1.6 14.8h3.2l-.9 1.8h-1.4zM11.3 18.6h1.4V22h-1.4z',
  bricks: 'M2 4h9v4.5H2zM13 4h9v4.5h-9zM2 10h4.5v4.5H2zM8.5 10h7v4.5h-7zM17.5 10H22v4.5h-4.5zM2 16h9v4.5H2zM13 16h9v4.5h-9z',
  palette: 'M12 2.5a9.5 9.5 0 0 0 0 19c1.6 0 2.3-1 2.3-2.1 0-1.2-1.1-1.6-1.1-2.7 0-1 .9-1.7 2-1.7h2.3A4.5 4.5 0 0 0 22 10.5c0-4.4-4.5-8-10-8zM7 13.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4zm2.8-4.6a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4zm4.6 0a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4z',
  camera: 'M2 6h14v12H2zM17 10.5l5-3.5v10l-5-3.5z',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2.2c1.3 1.6 2.2 3.8 2.6 6.3H9.4c.4-2.5 1.3-4.7 2.6-6.3zM4.4 13.5h3.9c.1 2.3.7 4.4 1.6 6.1a8 8 0 0 1-5.5-6.1zm5.1 0h5c-.2 2.3-1 4.4-2.5 6-1.5-1.6-2.3-3.7-2.5-6zm6.2 0h3.9a8 8 0 0 1-5.5 6.1c.9-1.7 1.5-3.8 1.6-6.1zM4.4 10.5a8 8 0 0 1 5.5-6.1c-.9 1.7-1.5 3.8-1.6 6.1zm11.3 0c-.1-2.3-.7-4.4-1.6-6.1a8 8 0 0 1 5.5 6.1z',
  trophy: 'M6 2h12v2.5h3.5V7a4.5 4.5 0 0 1-4.3 4.5A6 6 0 0 1 13 15v3h4v3H7v-3h4v-3a6 6 0 0 1-4.2-3.5A4.5 4.5 0 0 1 2.5 7V4.5H6zM4.5 6.5V7a2.5 2.5 0 0 0 1.6 2.3A10 10 0 0 1 6 6.5zm15 0H18c0 .9 0 1.9-.1 2.8A2.5 2.5 0 0 0 19.5 7z',
  medal: 'M6 2h4.5l2 4.6-2.4 1.2zM13.5 2H18l-4.1 5.8-1.8-.9zM12 8.5a6.75 6.75 0 1 1 0 13.5 6.75 6.75 0 0 1 0-13.5z',
  heart: 'M12 21.3l-1.5-1.3C5.3 15.4 2 12.4 2 8.6 2 5.5 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.5 22 8.6c0 3.8-3.3 6.8-8.5 11.4z',
  star: 'M12 2l3 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.5l-6.4 3.7 1.6-7.1L1.8 9.3 9 8.6z',
  person: 'M12 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM3.5 21.5c0-4.6 3.8-8 8.5-8s8.5 3.4 8.5 8z',
  pencil: 'M3 17.3V21h3.7L17.8 9.9l-3.7-3.7zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7z',
  bolt: 'M13.5 2L4 14h7l-1.5 8L19 10h-7z',
  flame: 'M12 2c1.2 4.2 6.5 6.2 6.5 12.2a6.5 6.5 0 0 1-13 0c0-3 1.7-5.2 3-7 .2 2.6 1.2 3.8 2.3 4.2C10.5 8.4 9.8 5.4 12 2z',
  skull: 'M12 2a9 9 0 0 0-9 9c0 3.1 1.5 5.3 3.2 6.5V21h11.6v-3.5C19.5 16.3 21 14.1 21 11a9 9 0 0 0-9-9zM8.5 9.5a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zm7 0a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z',
  music: 'M9 3.5l12-2v4l-10 1.6V17a3.5 3.5 0 1 1-2-3.2z',
  moon: 'M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11z',
  zombie: 'M5 3h14v12h-3v3h-2v-3h-4v3H8v-3H5zM8 7v3h3V7zm5 0v3h3V7z',
}
// What a Custom role may pick.
export const GLYPH_IDS = Object.keys(ROLE_GLYPHS)
export const ROLE_IDS = ROLE_LIST.map((r) => r.id)
export const ROLE_BY_ID = Object.fromEntries(ROLE_LIST.map((r) => [r.id, r]))
// At most this many roles per player, and icons shown beside a name.
export const ROLES_PER_PLAYER = 6
export const ICONS_SHOWN = 3
export const CUSTOM_NAME_MAX = 20
// VIP by gems: the amount the team starts with (they can change it).
export const VIP_GEMS_DEFAULT = 2000
export const VIP_GEMS_MAX = 1000000

// A Custom role's picture: one of ROLE_GLYPHS.
export function cleanIcon(v) {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ROLE_GLYPHS, v) ? v : ''
}

export function cleanColor(v) {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : ''
}

// The ids that may stay (known, no repeats, at most ROLES_PER_PLAYER),
// highest rank first.
export function cleanRoleIds(list) {
  const ids = [...new Set((Array.isArray(list) ? list : []).filter((id) => ROLE_BY_ID[id]))]
  return ids.sort((a, b) => ROLE_BY_ID[b].rank - ROLE_BY_ID[a].rank).slice(0, ROLES_PER_PLAYER)
}

// Highest rank among ids (0 = no role).
export function topRank(ids) {
  return Math.max(0, ...(Array.isArray(ids) ? ids : []).map((id) => ROLE_BY_ID[id]?.rank || 0))
}

// The best staff role among ids, or null.
export function staffRoleOf(ids) {
  return cleanRoleIds(ids).map((id) => ROLE_BY_ID[id]).find((r) => r.staff) || null
}

// Every power the player's roles give together.
export function powersOf(ids) {
  const out = { warn: false, close: false, owner: false, kick: false, mute: [], ban: [] }
  for (const id of cleanRoleIds(ids)) {
    const p = ROLE_BY_ID[id].powers
    if (!p) continue
    for (const k of ['warn', 'close', 'owner', 'kick']) if (p[k]) out[k] = true
    for (const k of ['mute', 'ban']) for (const m of p[k] || []) if (!out[k].includes(m)) out[k].push(m)
  }
  return out
}

// The icons that show beside the name: hidden ones left out (only roles
// that can hide), highest rank first, at most ICONS_SHOWN.
export function shownRoleIds(ids, hidden) {
  const off = new Set(Array.isArray(hidden) ? hidden : [])
  return cleanRoleIds(ids).filter((id) => !(off.has(id) && ROLE_BY_ID[id].canHide)).slice(0, ICONS_SHOWN)
}
