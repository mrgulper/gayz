// Show Director (2026-12-18, Gaymi picked it from the owner-power ideas): a
// show is a list of steps, each `at` seconds after the start, that the
// server runs by itself in one live game (api/_lib/ownerPowers.js runShow).
// No imports - the server checks shows with the same lists.
//   { name, steps: [{ at, k, ... }] } - the steps are owner commands:
//   ann { text } · sky { time / weather } · horde { n } · boss · clear ·
//   laws { laws, mins } (laws null = back to normal)
export const SHOW_STEPS = ['ann', 'sky', 'horde', 'boss', 'clear', 'laws']
export const SHOW_STEPS_MAX = 40
export const SHOW_SECONDS_MAX = 3600
export const SHOW_NAME_MAX = 30
export const SHOWS_MAX = 30

// Ready-made ones, to play as they are or start your own from.
export const READY_SHOWS = {
  midnight: { name: 'Midnight Horde', steps: [
    { at: 0, k: 'ann', text: 'Something is coming at midnight...' },
    { at: 8, k: 'sky', time: 'night', weather: 'fog' },
    { at: 16, k: 'horde', n: 10 },
    { at: 46, k: 'ann', text: 'They heard you. More are coming!' },
    { at: 52, k: 'horde', n: 20 },
    { at: 112, k: 'ann', text: 'The sun is coming up. You made it!' },
    { at: 116, k: 'sky', time: 'day', weather: 'clear' },
  ] },
  bossNight: { name: 'Boss Night', steps: [
    { at: 0, k: 'ann', text: 'Boss Night starts now!' },
    { at: 6, k: 'sky', time: 'night', weather: 'thunderstorm' },
    { at: 14, k: 'boss' },
    { at: 60, k: 'ann', text: 'Round two!' },
    { at: 66, k: 'boss' },
    { at: 70, k: 'horde', n: 10 },
    { at: 130, k: 'ann', text: 'That was Boss Night. Well played!' },
    { at: 134, k: 'sky', time: 'day', weather: 'clear' },
  ] },
  moonParty: { name: 'Moon Party', steps: [
    { at: 0, k: 'ann', text: 'Moon Party! Try jumping!' },
    { at: 4, k: 'laws', laws: { g: 0.2, j: 1.6, safe: 1 }, mins: 2 },
    { at: 8, k: 'sky', time: 'night', weather: 'clear' },
    { at: 20, k: 'horde', n: 10 },
    { at: 110, k: 'ann', text: 'Back to Earth in 10 seconds!' },
    { at: 120, k: 'laws', laws: null },
    { at: 122, k: 'sky', time: 'day' },
  ] },
}
