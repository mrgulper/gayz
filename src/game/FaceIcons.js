// A skin's face as a little picture (2026-11-28, Gaymi: the kill feed
// "should show player or anythings face"): the head's front square of the
// skin (8x8 skin pixels at 8,8) with its hat layer (40,8) on top, made
// bigger with sharp pixels. One per skin, kept (it's the same every time).
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'

const SIZE = 32
const made = new Map() // skin url -> data URL ('' while being made)

// The face picture right now, or '' (then it's made and `then` is called).
export function faceIconURL(skinUrl, then) {
  const url = skinUrl || DEFAULT_SKIN_DATA_URL
  const have = made.get(url)
  if (have) return have === 'none' ? '' : have
  if (have === undefined) {
    made.set(url, '')
    const img = new Image()
    img.onload = () => {
      const k = Math.max(1, Math.round(img.naturalWidth / 64))
      const c = document.createElement('canvas')
      c.width = c.height = SIZE
      const ctx = c.getContext('2d')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, 8 * k, 8 * k, 8 * k, 8 * k, 0, 0, SIZE, SIZE)
      // The hat layer, only on skins tall enough to have one.
      if (img.naturalHeight / k > 32) ctx.drawImage(img, 40 * k, 8 * k, 8 * k, 8 * k, 0, 0, SIZE, SIZE)
      let out = ''
      try { out = c.toDataURL() } catch { /* a picture we may not read */ }
      made.set(url, out || 'none')
      then?.()
    }
    img.onerror = () => {
      made.set(url, 'none')
      then?.()
    }
    img.src = url
  }
  return ''
}
