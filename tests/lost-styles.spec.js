// Things the game makes that no style mentions (no page needed: it reads the
// files). On 2026-12-05 an update saved an old copy of a style file over
// eight features - Rock Paper Scissors had no card to play on for three
// weeks, and every other test still passed (they read words, not looks).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'

const SRC = join(import.meta.dirname, '..', 'src')
const all = (dir, end) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? all(join(dir, f.name), end) : f.name.endsWith(end) ? [join(dir, f.name)] : []))
const css = all(SRC, '.css').map((f) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n')
const styled = new Set([...css.matchAll(/[#.]([a-zA-Z][\w-]+)/g)].map((m) => m[1]))
// Styled by their class instead of their own name.
const BY_CLASS = ['delete-screen-title', 'hub-search-grid', 'replay-theater', 'pet-trade-box']

test('everything the game puts on the screen by name has a style', () => {
  const bare = []
  for (const file of all(join(SRC, 'game'), '.js')) {
    const code = readFileSync(file, 'utf8')
    for (const m of code.matchAll(/\.id = '([\w-]+)'/g)) {
      const near = code.slice(m.index, m.index + 900)
      if (styled.has(m[1]) || BY_CLASS.includes(m[1]) || code.includes(`#${m[1]}`) || /cssText|\.style\./.test(near)) continue
      bare.push(`${m[1]} (${file.split('/').pop()})`)
    }
  }
  expect(bare).toEqual([])
  // The ones that were lost, and the parts inside them.
  for (const name of ['bow-pull', 'uni-balance', 'pogo-charge', 'fc-row', 'fc-words', 'bandit-card', 'bandit-btns', 'pf-splat', 'pf-blob', 'ws-card', 'ws-tile', 'rps-card', 'rps-hand']) expect(styled.has(name), name).toBe(true)
})

test('the big middle message keeps clear of every party mode card', () => {
  const list = readFileSync(join(SRC, 'game', 'PartyModes.js'), 'utf8').match(/const PARTY_CARDS = \[(.*?)\]/)[1]
  const cards = all(join(SRC, 'game'), '.js').filter((f) => /Party\w*\.js$/.test(f)).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\.id = '([a-z]+-card)'/g)].map((m) => m[1]))
  expect(cards.length).toBeGreaterThan(20)
  expect(cards.filter((c) => !list.includes(`'${c}'`))).toEqual([])
})
