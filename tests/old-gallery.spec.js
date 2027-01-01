import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { clearOldGallery } from '../api/_lib/oldGallery.js'

test('the old Gallery posts go for good, and nothing else does', async () => {
  const db = fakeServerDb()
  const docs = new Set(['gallery/p1', 'gallery/p1/comments/a', 'gallery/p1/likes/b', 'gallery/p1/dislikes/c', 'gallery/p1/reports/d', 'gallery/p2', 'tvClips/t', 'postcards/u/inbox/c', 'sharedMaps/M'])
  let asked = 0
  const fs = {
    find: async ({ parent = '', coll, limit }) => {
      asked++
      const at = `${parent ? `${parent}/` : ''}${coll}/`
      return [...docs].filter((p) => p.startsWith(at) && !p.slice(at.length).includes('/')).slice(0, limit).map((path) => ({ path }))
    },
    removeDocs: async (paths) => { for (const p of paths) docs.delete(p) },
  }
  expect(await clearOldGallery(db, null)).toBe(null)
  expect(await clearOldGallery(db, fs)).toEqual({ gone: 2 })
  expect([...docs]).toEqual(['tvClips/t', 'postcards/u/inbox/c', 'sharedMaps/M'])
  // Once nothing is left, it's never asked again.
  expect(await clearOldGallery(db, fs)).toEqual({ gone: 0 })
  const before = asked
  expect(await clearOldGallery(db, fs)).toBe(null)
  expect(asked).toBe(before)
})
