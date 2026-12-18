// Every currency staff can give or take away (2026-12-18). One list, shared
// by the game, the server (api/_lib) and the team's tools, with no browser
// code and no imports.
//
// ADDING A CURRENCY: add one row here and its two texts (`label`, `amount`)
// in all four src/game/i18n files. The gift boxes, checks, messages and
// history then pick it up by themselves. The balance is game[id] (saved by
// saveShopProgress) unless `meta` names a metaProgress field instead.
// tests/servers.spec.js checks that every row here is really saved.
export const CURRENCY_MAX = 1000000
export const CURRENCIES = [
  { id: 'coins', name: 'Coins', label: 'ownerCoins', amount: 'liveGiftCoins' },
  { id: 'gems', name: 'Gems', label: 'ownerGems', amount: 'liveGiftGems' },
  // The blue star (Upgrades). Not game.points, which is one run's score.
  { id: 'points', name: 'Points', label: 'ownerPoints', amount: 'liveGiftPoints', meta: 'legacyPoints' },
  { id: 'cash', name: 'Cash', label: 'ownerCash', amount: 'liveGiftCash' },
]
// Always present in an answer (pages from before the list expect them).
const ALWAYS = ['coins', 'gems']

// Checked amounts from anything: { coins, gems, ...others above 0 }.
export function cleanAmounts(g) {
  const out = {}
  for (const { id } of CURRENCIES) {
    const n = Math.max(0, Math.min(CURRENCY_MAX, Math.floor(Number(g?.[id]) || 0)))
    if (n || ALWAYS.includes(id)) out[id] = n
  }
  return out
}

export const hasAmounts = (g) => CURRENCIES.some(({ id }) => Number(g?.[id]) > 0)

// True when every amount asked for is a fair one (nothing below 0 or over).
export const amountsInRange = (g) => CURRENCIES.every(({ id }) => {
  const n = Math.floor(Number(g?.[id]) || 0)
  return n >= 0 && n <= CURRENCY_MAX
})

// ['500 coins', '3 gems'] for the team's history and alerts (English).
export function amountWords(g) {
  const c = cleanAmounts(g)
  return CURRENCIES.filter(({ id }) => c[id]).map(({ id, name }) => `${c[id]} ${name.toLowerCase()}`)
}
