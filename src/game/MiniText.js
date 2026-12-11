// A word floating in a minigame's 3D scene (2026-12-11, batch 6 of the
// Minigames move): a sprite with its own small canvas. `sp.setText(s)`
// redraws it only when the words change. The stage frees its texture on
// close (MiniStage.close traverses the scene).
import * as THREE from 'three'

export function textSprite(text = '', { w = 512, h = 96, size = 56, color = '#ffffff', back = 'rgba(0, 0, 0, 0.55)', scale = 3 } = {}) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d')
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }))
  sp.scale.set(scale, (scale * h) / w, 1)
  let now = null
  sp.setText = (s, c = color) => {
    const key = `${s}|${c}`
    if (key === now) return
    now = key
    ctx.clearRect(0, 0, w, h)
    if (s) {
      ctx.font = `bold ${size}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (back) {
        const tw = Math.min(w - 8, ctx.measureText(s).width + size * 0.8)
        ctx.fillStyle = back
        ctx.fillRect((w - tw) / 2, 4, tw, h - 8)
      } else {
        ctx.lineWidth = size / 7
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
        ctx.strokeText(s, w / 2, h / 2 + 2, w - 12)
      }
      ctx.fillStyle = c
      ctx.fillText(s, w / 2, h / 2 + 2, w - 12)
    }
    tex.needsUpdate = true
  }
  sp.setText(text)
  return sp
}
