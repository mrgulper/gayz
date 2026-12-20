// Talking Characters (2026-12-20, Gaymi picked it from the bigger
// owner-power ideas): people the owner puts into one live game. They say the
// lines written for them when somebody comes close, or whatever the owner
// types right then, and can hand out a gift - once per player. No browser
// imports: the server (api/_lib/liveExtras.js) checks with the same lists;
// the bodies and bubbles are TalkerPeople.js.
//
// One: { name, look, lines: [text], gift: { coins, gems, ... } | null }.
// In a game: servers/{id}/talkers/{tid}, the same plus x, y, z and
// say { n, text } (typed live). Saved ones: characters/{id}.
export const TALKER_NAME_MAX = 24
export const TALKER_LINES_MAX = 8
export const TALKER_LINE_MAX = 100
export const TALKERS_MAX = 10 // in one game
export const CHARACTERS_MAX = 30 // saved
// How close (blocks) somebody has to be to be talked to, and given the gift.
export const TALK_NEAR = 7
export const GIFT_NEAR = 3
// Something typed live stays up this long.
export const SAY_MS = 12000

// The camp's four people; any Market skin's id works too.
export const TALKER_LOOKS = { trader: 'Trader', upgrader: 'Upgrader', ammo: 'Ammo seller', quest: 'Quest giver' }

// Ready-made ones, to use as they are or start your own from.
export const READY_TALKERS = {
  guide: { name: 'Old Joe', look: 'quest', lines: ['Psst! Over here, survivor.', 'Stay near the camp at night. Trust me.', 'I have been here since wave 1.'], gift: null },
  lucky: { name: 'Lucky Lou', look: 'trader', lines: ['You look like you could use some coins!', 'Here, take these. Tell nobody.'], gift: { coins: 100 } },
  warner: { name: 'Nervous Ned', look: 'ammo', lines: ['Did you hear that?!', 'Something big is coming...', 'RUN! No wait, false alarm.'], gift: null },
}
