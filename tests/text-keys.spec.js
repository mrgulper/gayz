// The game's text (src/game/i18n), checked without opening the game.
// Every feature's text file is merged into one list per language
// (lang-<lang>.js), so two features using the same key name silently
// overwrote each other: 10 features showed another feature's words, and the
// Souvenir Shop showed a bare key name (found in the big test, 2026-12-25).
import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const I18N = join(ROOT, 'src/game/i18n')
const LANGS = ['en', 'zh', 'hi', 'es']

// The files merged into one language, in order. (blocks-<lang>.js, the block
// names, isn't one: polish-dec28-seventh.spec.js checks those.)
const partsOf = (lang) => [...readFileSync(join(I18N, `lang-${lang}.js`), 'utf8').matchAll(/from '\.\/(.+?)'/g)].map((m) => m[1]).filter((f) => !f.startsWith('blocks-'))

function textOf(lang) {
  const all = new Map()
  const clashes = []
  for (const file of partsOf(lang)) {
    // Read as text: lang-<lang>.js changes the main file's own object.
    const raw = readFileSync(join(I18N, file), 'utf8')
    for (const [, key, value] of raw.matchAll(/^ {2}([A-Za-z0-9_]+):\s*(.*?),?$/gm)) {
      const had = all.get(key)
      if (had && had.value !== value) clashes.push(`${key}: ${had.file} and ${file}`)
      all.set(key, { file, value })
    }
  }
  return { all, clashes }
}

function codeFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return path === I18N ? [] : codeFiles(path)
    return path.endsWith('.js') ? [path] : []
  })
}

for (const lang of LANGS) {
  test(`no two features share a text name (${lang})`, () => {
    const { all, clashes } = textOf(lang)
    expect(all.size).toBeGreaterThan(10000)
    expect(clashes).toEqual([])
  })
}

test('every text the code asks for exists, in all four languages', () => {
  const names = Object.fromEntries(LANGS.map((lang) => [lang, textOf(lang).all]))
  for (const lang of LANGS) expect([...names[lang].keys()].sort(), lang).toEqual([...names.en.keys()].sort())
  const missing = new Set()
  for (const path of codeFiles(join(ROOT, 'src'))) {
    // Whole names only: t('abc' + n) builds the rest of its name.
    for (const [, key] of readFileSync(path, 'utf8').matchAll(/\bt(?:Html)?\(\s*'([A-Za-z0-9_]+)'\s*[,)]/g)) {
      if (!names.en.has(key)) missing.add(`${key} in ${path.slice(ROOT.length + 1)}`)
    }
  }
  for (const [, key] of readFileSync(join(ROOT, 'index.html'), 'utf8').matchAll(/data-i18n(?:-[a-z]+)?="([A-Za-z0-9_]+)"/g)) {
    if (!names.en.has(key)) missing.add(`${key} in index.html`)
  }
  expect([...missing]).toEqual([])
})
