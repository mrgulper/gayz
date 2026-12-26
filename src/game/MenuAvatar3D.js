// A tiny standalone Three.js scene (its own renderer/camera/lights, not
// the game's main one) that renders a plain blocky Minecraft-style
// character into Player Setup's #setup-avatar-canvas. Deliberately just
// one fixed default look for now - no skin/color picker yet (the player
// plans to supply a real custom skin texture later; this is built so
// swapping the block materials for a textured skin later is a small
// change, not a rewrite).
//
// Auto-spins on its own (a slow full 360 turn on the vertical axis, on
// repeat) whenever the player isn't dragging it - see IDLE_SPIN_SPEED and
// the loop() function. Dragging still works too, but only yaws (turns
// left/right) rather than the old free-trackball pitch+yaw - one axis of
// spin either way, auto or manual, not two.
import * as THREE from 'three'
import { LITE_HOME, onHomeFrame } from './LiteHome.js'
import { EMOTE_S, poseEmote, endEmote } from './Emotes.js'
import { armJoint, bodyShape, buildClothes, fitGeometry, legJoint, readLook } from './DollClothes.js'

// How often a preview that doesn't spin on its own redraws while nobody
// drags it.
const STILL_REDRAW_MS = 250

// Radians/second - a slow, ambient turn, not a fast spinning-coin effect.
// A full 360 takes 2*PI / IDLE_SPIN_SPEED =~ 26 seconds.
const IDLE_SPIN_SPEED = 0.24

// --- Real Minecraft skin PNG support -----------------------------------
//
// A skin file isn't a picture of a character - it's a flattened "unfolded
// box" texture atlas. Every official skin (and every skin exported by
// third-party editors like minecraftskins.com) follows the same fixed
// pixel layout, "modern" 64x64 (adds separate left arm/leg + a hat/
// jacket/sleeve/pants overlay layer) or "legacy" 64x32 (right arm/leg
// only - the left side reuses the right side's pixels, horizontally
// mirrored, since a 32px-tall image has no room for a separate region).
// This project's own character proportions (head 8x8x8, torso 8x12x4,
// each limb 4x12x4) already happen to match Minecraft's real skin-pixel
// dimensions exactly, so no scaling/conversion is needed - only mapping
// each box face to its correct rectangle of the source image.
//
// Overlay layer (hat/jacket/sleeves/pants) is intentionally not
// supported yet - base layer only for this first pass.

// Standard box-UV-unwrap: given a body part's pixel origin (u,v) in the
// skin texture and its block dimensions (w,h,d), returns the pixel rect
// for each of its 6 faces. This exact layout isn't a choice we get to
// make - it's what every skin file's pixels are already arranged as.
function _partFaceRects(u, v, w, h, d) {
  return {
    top: [u + d, v, u + d + w, v + d],
    bottom: [u + d + w, v, u + d + w + w, v + d],
    right: [u, v + d, u + d, v + d + h],
    front: [u + d, v + d, u + d + w, v + d + h],
    left: [u + d + w, v + d, u + d + w + d, v + d + h],
    back: [u + d + w + d, v + d, u + d + w + d + w, v + d + h],
  }
}

// Legacy 64x32 skins only store the right arm/leg - the left side reuses
// those same pixels mirrored horizontally (both the left<->right swap
// and each individual face's own horizontal flip), since flipping a box
// left-to-right swaps which face reads as "left" vs "right".
function _mirrorFaceRectsH(rects, u, w, h, d) {
  const totalW = 2 * w + 2 * d
  const flip = ([u0, v0, u1, v1]) => [2 * u + totalW - u1, v0, 2 * u + totalW - u0, v1]
  return {
    top: flip(rects.top),
    bottom: flip(rects.bottom),
    right: flip(rects.left),
    front: flip(rects.front),
    left: flip(rects.right),
    back: flip(rects.back),
  }
}

// Writes 6 face rects (in source-image pixel space) onto a BoxGeometry's
// UV attribute, matching THREE.BoxGeometry's own fixed face construction
// order (+x, -x, +y, -y, +z, -z) and its default 4-vertices-per-face
// order. faceRects keys map to 3D faces as: right->-x, left->+x,
// top->+y, bottom->-y, front->+z, back->-z (matches the character
// facing +z by default, same as every other part of this file).
//
// Vertex 0/1 of every face are BoxGeometry's own fixed "top" edge in 3D
// space (confirmed by inspecting a fresh BoxGeometry's default position/uv
// attributes directly) and 2/3 are the "bottom" edge - that pairing never
// changes regardless of what UVs get written here. v0/v1 (source-image
// pixel rows, image-space where a SMALLER v is higher up the source
// image) must be assigned to match: the smaller row (v0, visually the top
// of the source pixels) goes on the 3D-top vertices, the larger row (v1,
// the bottom of the source pixels) goes on the 3D-bottom vertices - was
// backwards before (v1 on top/v0 on bottom), which combined with this
// texture's flipY=false (see loadSkinTexture) rendered every face upside
// down. Verified by rendering a two-color test texture (red top half/blue
// bottom half) onto an isolated face and reading back actual pixels
// before/after this swap.
// Works on any box with the same number of vertices on every face (a plain
// BoxGeometry's 4, or _clayBoxGeometry's rounded grid): each vertex's own
// 0..1 face position (u right, v up - BoxGeometry's default) is placed
// inside that face's rect, so the old 4-corner result is unchanged.
const UV_INSET = 0.06
function _applyFaceRectsToBox(geometry, faceRects, texW, texH) {
  const uvAttr = geometry.attributes.uv
  const per = uvAttr.count / 6
  const order = [faceRects.left, faceRects.right, faceRects.top, faceRects.bottom, faceRects.front, faceRects.back]
  for (let face = 0; face < 6; face++) {
    const [u0, v0, u1, v1] = order[face]
    // Pulled in by a hair (UV_INSET of a pixel) so nearest-pixel sampling
    // right on a face's edge never picks the neighbouring pixel of the
    // atlas - that drew dotted lines along the edges up close (Inspect,
    // 2026-10-17).
    const iu = Math.sign(u1 - u0) * UV_INSET
    const iv = Math.sign(v1 - v0) * UV_INSET
    const nu0 = (u0 + iu) / texW
    const nu1 = (u1 - iu) / texW
    const nv0 = (v0 + iv) / texH
    const nv1 = (v1 - iv) / texH
    for (let k = face * per; k < (face + 1) * per; k++) {
      const fu = uvAttr.getX(k)
      const fv = uvAttr.getY(k)
      uvAttr.setXY(k, nu0 + fu * (nu1 - nu0), nv0 + (1 - fv) * (nv1 - nv0))
    }
  }
  uvAttr.needsUpdate = true
}

// --- Clay figure body (2026-12-15, Gaymi: "make the character skin and
// body not so blocky ... not so much like roblox") -----------------------
//
// Every body part is still a box with the same skin-picture layout, so
// every skin (shop, uploaded, designed) keeps working - its edges and
// corners are just rounded off like soft clay. How: a box with a grid of
// vertices on each face, the grid lines bunched up near the edges (cosine
// steps), then every vertex pulled onto a rounded box (clamped to the
// inner box, pushed out by the radius). Each face's UVs follow where its
// vertices were on the flat face, so the skin's pixels wrap over the
// rounded edges instead of being squashed.
export const CLAY_HEAD_R = 2.8 // head 8x8x8: a 2.4-wide flat middle on each side
export const CLAY_BODY_R = 1.8 // torso and limbs (4 deep): limbs are nearly round
// The torso narrows towards the waist (bottom this times its chest width),
// so it reads as a body rather than a box - the arms stay flush at the
// shoulders and a small gap opens below them.
export const CLAY_WAIST = 0.86
const CLAY_HEAD_STEPS = 3 // grid lines per rounded edge
const CLAY_BODY_STEPS = 2
// Fewer steps for a body in a big crowd (buildTexturedCharacter's `steps`), 0 = the usual.
let _steps = 0

// Returns a BoxGeometry rounded by radius r, with plain 0..1 UVs on each
// face (ready for _applyFaceRectsToBox) and smooth normals. mid: extra grid
// lines across the flat middle, for a body that gets reshaped (a belly).
export function clayBoxGeometry(w, h, d, r, steps = CLAY_BODY_STEPS, mid = 0) {
  const halves = [w / 2, h / 2, d / 2]
  r = Math.min(r, ...halves.map((x) => x * 0.96))
  if (!(r > 0)) return new THREE.BoxGeometry(w, h, d)
  const n = 2 * steps + 1 + mid
  const geo = new THREE.BoxGeometry(w, h, d, n, n, n)
  // Where each grid line goes on each axis: -half ... -(half-r) around the
  // curve, then the same mirrored.
  const lines = halves.map((hh) => {
    const pts = []
    for (let i = 0; i <= steps; i++) pts.push(-(hh - r) - r * Math.cos((Math.PI / 2) * (i / steps)))
    for (let i = 1; i <= mid; i++) pts.push((hh - r) * ((2 * i) / (mid + 1) - 1))
    for (let i = steps; i >= 0; i--) pts.push(-pts[i])
    return pts
  })
  const frac = (f, axis) => (lines[axis][Math.round(f * n)] + halves[axis]) / (2 * halves[axis])
  // Each face's UVs: u and v run along these axes (BoxGeometry's own
  // order +x, -x, +y, -y, +z, -z).
  const uv = geo.attributes.uv
  const per = uv.count / 6
  const faceAxes = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]]
  for (let face = 0; face < 6; face++) {
    const [au, av] = faceAxes[face]
    for (let k = face * per; k < (face + 1) * per; k++) {
      uv.setXY(k, frac(uv.getX(k), au), frac(uv.getY(k), av))
    }
  }
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const p = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let k = 0; k < pos.count; k++) {
    p.fromBufferAttribute(pos, k)
    for (let a = 0; a < 3; a++) {
      const f = (p.getComponent(a) + halves[a]) / (2 * halves[a])
      p.setComponent(a, lines[a][Math.round(f * n)])
    }
    c.set(
      Math.max(-(halves[0] - r), Math.min(halves[0] - r, p.x)),
      Math.max(-(halves[1] - r), Math.min(halves[1] - r, p.y)),
      Math.max(-(halves[2] - r), Math.min(halves[2] - r, p.z)),
    )
    p.sub(c)
    if (p.lengthSq() < 1e-12) p.set(0, 1, 0)
    p.normalize()
    nor.setXYZ(k, p.x, p.y, p.z)
    pos.setXYZ(k, c.x + p.x * r, c.y + p.y * r, c.z + p.z * r)
  }
  pos.needsUpdate = true
  nor.needsUpdate = true
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

// The front (+z) face alone of a rounded head of this size, its UVs 0..1
// (v up) - the emote face (Emotes.js) is drawn on it so it hugs the head.
export function clayHeadFrontGeometry(size) {
  const box = clayBoxGeometry(size, size, size, CLAY_HEAD_R + (size - 8) / 2, CLAY_HEAD_STEPS)
  const per = box.attributes.position.count / 6
  const start = 4 * per
  const geo = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'uv']) {
    const src = box.attributes[name]
    geo.setAttribute(name, new THREE.BufferAttribute(src.array.slice(start * src.itemSize, (start + per) * src.itemSize), src.itemSize))
  }
  const g = box.groups[4]
  const idx = box.index.array.slice(g.start, g.start + g.count).map((i) => i - start)
  geo.setIndex(Array.from(idx))
  box.dispose()
  return geo
}

function _taperWaist(geo, h) {
  const pos = geo.attributes.position
  for (let k = 0; k < pos.count; k++) {
    const t = (pos.getY(k) + h / 2) / h
    pos.setX(k, pos.getX(k) * (CLAY_WAIST + (1 - CLAY_WAIST) * t))
  }
  pos.needsUpdate = true
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
}

// Plain coloured clothes and gear that sit over a body (Townsfolk.dress)
// round off the same way, so they don't turn it back into boxes.
export function claySoftBoxGeometry(w, h, d) {
  return clayBoxGeometry(w, h, d, Math.min(CLAY_BODY_R, Math.min(w, h, d) * 0.45))
}

// Builds a textured box for one body part, reading its pixels from the
// given origin in the skin image (mirrored for legacy left limbs).
//
// overlay=true builds the second-layer (hat/jacket/sleeves/pants) shell:
// the box grows by `inflate` but its UVs still come from the part's real
// w/h/d - growing the UV rects too would read an extra row/column of
// neighboring atlas pixels (the exact stray-blocks bug fixed in the skin
// designer, 2026-09-28). alphaTest (cutout, not blended transparency) so
// only the overlay's painted pixels show and the base stays visible
// through the rest, with no depth-sorting issues between the two layers.
function _texturedBoxMesh(w, h, d, u, v, texture, texW, texH, mirror, inflate = 0, overlay = false, mid = 0) {
  let rects = _partFaceRects(u, v, w, h, d)
  if (mirror) rects = _mirrorFaceRectsH(rects, u, w, h, d)
  // The head is the only cube (8x8x8); it rounds more than the body parts.
  const head = w === h && h === d
  const r = (head ? CLAY_HEAD_R : CLAY_BODY_R) + inflate / 2
  const geo = clayBoxGeometry(w + inflate, h + inflate, d + inflate, r, _steps || (head ? CLAY_HEAD_STEPS : CLAY_BODY_STEPS), mid)
  if (w === 8 && h === 12) _taperWaist(geo, h + inflate)
  _applyFaceRectsToBox(geo, rects, texW, texH)
  const material = overlay
    ? new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, alphaTest: 0.5 })
    : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })
  return new THREE.Mesh(geo, material)
}

// Loads a skin PNG into a ready-to-use THREE.Texture - source is either
// a File/Blob (a fresh upload from <input type="file">) or a data URL
// string (a previously-uploaded skin restored from localStorage, see
// Game.js's settings.customSkinDataUrl). Nearest-neighbor filtering
// keeps the pixel art crisp instead of going blurry, and flipY=false so
// pixel coordinates in the helpers above (image space, y increasing
// downward, same as every 2D image format) map directly to UV space
// without a mental flip.
// Every base-layer part has a matching overlay-layer part (hat over
// head, jacket over torso, sleeves over arms, pants over legs) at a
// fixed second location in the texture, same total block size as its
// base counterpart. Real skin editors vary in how much they actually
// use the base vs. the overlay - a genuine real-world file was found
// during testing that puts its ENTIRE visible design on the overlay
// layer, leaving the base layer fully transparent - so the overlay
// can't be treated as optional detail. It used to be flattened onto the
// base before UV mapping; since 2026-09-28 it's rendered the way
// Minecraft and minecraftskins.com do instead, as its own slightly bigger
// shell around each part (see buildTexturedCharacter). Legacy 64x32 only
// has room for a head overlay (everything else would fall outside the
// image's 32 rows).
const OVERLAY_ORIGINS = {
  head: [32, 0],
  torso: [16, 32],
  rightArm: [40, 32],
  leftArm: [48, 48],
  rightLeg: [0, 32],
  leftLeg: [0, 48],
}
const PART_DIMS = {
  head: [8, 8, 8],
  torso: [8, 12, 4],
  rightArm: [4, 12, 4],
  leftArm: [4, 12, 4],
  rightLeg: [4, 12, 4],
  leftLeg: [4, 12, 4],
}
const BASE_ORIGINS = {
  head: [0, 0],
  torso: [16, 16],
  rightArm: [40, 16],
  leftArm: [32, 48],
  rightLeg: [0, 16],
  leftLeg: [16, 48],
}

// Slim ("Alex") arms, 3 pixels wide instead of 4 (2026-10-17): the same
// layout with each arm's front/back/top/bottom one column narrower, which
// leaves the last 2 columns of each arm's side strip empty - the standard
// way to tell (Design a Skin's detectSlim does the same). An arm with
// nothing painted at all can't tell, so the other arm is tried, then classic.
function _isSlimSkin(ctx, scale) {
  const painted = (x, y, w, h) => {
    const d = ctx.getImageData(x * scale, y * scale, w * scale, h * scale).data
    let n = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
    return n
  }
  for (const [u, v] of [[40, 16], [32, 48]]) {
    if (!painted(u, v + 4, 14, 12)) continue
    return painted(u + 14, v + 4, 2, 12) === 0
  }
  return false
}

export function loadSkinTexture(source) {
  return new Promise((resolve, reject) => {
    const isBlob = source instanceof Blob
    const url = isBlob ? URL.createObjectURL(source) : source
    const img = new Image()
    img.onload = () => {
      if (isBlob) URL.revokeObjectURL(url)
      const w = img.naturalWidth
      const h = img.naturalHeight
      // HD skins (2026-10-11): 128, 256, 512 or 1024 pixels wide instead of
      // 64, the same layout with every pixel split in 2x2 ... 16x16. Everything below
      // (UVs, overlay checks) works in the 64-wide layout's units; only the
      // canvas keeps the real pixels. width/height returned are those
      // 64-unit sizes, scale says how many real pixels make one of them.
      const scale = Math.max(1, Math.round(w / 64))
      const legacy = h / scale <= 32

      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, 0, 0)
      // The overlay is no longer flattened onto the base here (see the
      // comment above OVERLAY_ORIGINS) - this just records which parts'
      // overlay blocks actually have visible pixels, so an empty one
      // doesn't get a shell at all.
      const overlayParts = new Set()
      for (const part of Object.keys(BASE_ORIGINS)) {
        if (legacy && part !== 'head') continue // no room for other overlays at 32px tall
        const [bw, bh, bd] = PART_DIMS[part]
        const blockW = 2 * bw + 2 * bd
        const blockH = bd + bh
        const [ou, ov] = OVERLAY_ORIGINS[part]
        if ((ou + blockW) * scale > w || (ov + blockH) * scale > h) continue // overlay block falls outside the image entirely
        const data = ctx.getImageData(ou * scale, ov * scale, blockW * scale, blockH * scale).data
        let visible = 0
        let opaque = 0
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] >= 128) visible++
          if (data[i] === 255) opaque++
        }
        if (visible === 0) continue
        // Old 64x32 skins often fill the whole hat area with a solid color
        // never meant as a hat - Minecraft ignores a legacy hat layer with
        // no transparent pixels at all, and so does this.
        if (legacy && opaque === data.length / 4) continue
        overlayParts.add(part)
      }

      const slim = !legacy && _isSlimSkin(ctx, scale)

      const texture = new THREE.CanvasTexture(canvas)
      texture.magFilter = THREE.NearestFilter
      texture.minFilter = THREE.NearestFilter
      texture.flipY = false
      texture.colorSpace = THREE.SRGBColorSpace
      texture.needsUpdate = true
      // The Closet's 3D clothes, hidden in the picture (DollClothes.js); null
      // on any ordinary skin.
      const look = legacy ? null : readLook(ctx, scale)
      resolve({ texture, width: w / scale, height: h / scale, scale, overlayParts, slim, look })
    }
    img.onerror = () => {
      if (isBlob) URL.revokeObjectURL(url)
      reject(new Error('Could not load image'))
    }
    img.src = url
  })
}

// The real default-skin.png (public/images/default-skin.png), embedded so
// applying it never needs a network round trip - see the "flash of the
// old flat-color placeholder on reload" fix in Game.js's
// _applyDefaultBundledSkin(), which is the only place this gets used.
// Keep this in sync if that file's contents ever change.
export const DEFAULT_SKIN_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAADDklEQVR4AeyawW7bMAyG5ey++zoMu+xJ1ufunmSXYWh7771w+QmlociuZEeirTQq/IMSKVHkb1pulJxc5u9p/D2WIOP+cHOWgMMjNA6gE2BMcPPuewU0f4uMA+wVYExw8+5PuXd8aQbW/kvj649AjsFv7sEpdKz2kaq7VrmqAoZhmOU3DHPdbNAVKFYRMI6jT+Xl1z8H6KiOdk2wZ9T0l/OVJeDZ3TuFOtM+UnW15N3wZ9fSyhJAYhKUA1///nSANsB27VhFgJSlz5OkAR3V0b4mxLGeJKEhgr/bovNSJ5AwkD4lGs+Z+mJPXupXpQxmgwkhqo8viSF5PvHxzGXLYgX8vxsdWJ5SrsU3UE+0gfb3lIsE7BnA0WstEvDjaXDAKjh8A/VPG2h/TwkBo5SfhyzMs+jLX3TSdX4feP3+4ADPrSj9WLEzdvY8it3PQYZ4n+vkGZ6BcYHe+xSdl6I/k6JPXlvHQ0DS4aVGEg5xqR/redUJIGmClgqZKok2OrXRjoEtRGy36hcTEAZNm0A1YdoK1TEmBmOwh0DHOKQligkgOA2ctuLL470LoXpkPJ4++hBLutBeq+0JYAcG6pQ2WNvXcbFk41TEtlb6ngDLYLQKLNco8W1OABVQEqD1XM4EZ+9leZeu1qUCbP3uE7tZBXDnQ7BYi6hCABsm0ARpLyG2x/14jtotZRUCLAMs9Z2bv3QeMH22l39Esm1ZwJ8PWMk1MaTGSFzJq1dAkp4bMPYKuIGbnEyxV0CSnhsw9gq4gZucTLGpCpBDEA5akwHXNjZFAMntTUIzBJC4fBji32p42A3NEEDyR5DQDAHcckhA7ommCNgzcV3r0xGgia2VFgTwKpsg54tF3+1tnb82cR1nQcD0lZgu0rI0IaDlhOPYTAiQ3dz09wVxEiX9GgSc/V6AYOR97h8D2nJe539bwBE5bdGdjd/6jG8dL+slrxoEJBdo3dgJaP0OWcfXK6AGw/Guv7VfI4ZLffQKuJS5zzKvuALkvbz6twRLY48mspiAoxMoXb8TUMrg0fNL138DAAD//z1dAzYAAAAGSURBVAMALXhjXwvcUWQAAAAASUVORK5CYII='

// A purchasable shop skin preview (public/images/shop-skin-preview.png),
// embedded the same way as DEFAULT_SKIN_DATA_URL above - shown spinning in
// the Shop panel (Game.js's _openShopPanel). Not actually purchasable yet;
// see that method's own comment. Keep this in sync if that file's
// contents ever change.
// Alisa (2026-10-17): the free girl skin everyone owns, slim 3-pixel arms.
export const ALISA_SKIN_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAABIFBMVEUAAAAAAAAEBAQGBgYJCQkKCgoMCwsQEBATExMUFBQVExMYGBgcHBwdHR0fHx8gHR0hISEkJCQmJiYoKCgpKSkxMTE9PT1DJllNHmZRDFhREoJSErJTM2tTM2xZDVpdJXxgFZpgPXpgPXthDmVmH41rKsxvF7FwLZV7QNLbTurndgDnkADnnwDnrADnwADn4ezocgDodQDrhgDt1O/vmADyADXyAD3yAHfyAIryAK7yAMHyVADyXADyZQDyqQD1ugD2AJr2ALb2AM34ALf4swD4ywD6AJ38AIH8TAD83QD94wD96QD+AGP+7ej+8AD+9gD/AUH/AyH/BRL/BTr/BV7/BWH/BXf/CgX/GQX/MAf/Rgf/TAP/7gD/8Ov/9fL//ADwrExdAAAAAXRSTlMAQObYZgAAA6JJREFUWMPVlg1b2jAQx6PbnDgaQgU7NzYxFVTcpjD26qQIAjIRAZmgzvr9v8XukhTbAkLh2Z5nf8rlUno/LmlzKSFKzTOhZlaJBFXzrHl/35wHoDQ74OI36AIANmgmgNAcgMEQZgUMJnFmgHMbAwLqP4XqoHg0Dtbpq9Z9bXQUoFKv1OFYXAwtRl9EUzs7sl9R5yuDC0MQH00NAyy4dmNr42loIRSPpl6nUmvxNYi28PwHaMVF22Q7hIQUSaVI3Aegy3Tr5RZmUKnsQAYwkFVt1bIqlvUeDCELGI8ZWBUCGcTho7kA6eUny5BBIZ+3Tk6sfL4AGWjPtPV1c916l06mIR4JhBSsgmUVCBHxQDAxOgkHZLCXz+WyhnF3ZxjZXC6/BxmY5ltTiyVfJZMQj+FZYpwQg2QRAfGmSUwN4pMkncllcnAY+7u2vbtvyF4GMtCea5iBkuFpQCbmARnAuslkcPXYtnwAnH42psVci0p6nufjYSbsBE8wxsJO/0gpURJKDK6zzxmLjHgWbM75KADnK5HICudugD0lwLYDAYaHIACJEgImDEFMHQASHL8JjDsSUwpG+WJS5RyfC9m2H/Dwi31EKcYxhlb6BwcipSCAw9PNzdPDI+Uf/gBfZaiaRwA9Snu3N9dMv765Vf4NHLdMiEZAlDEXYFPqjRA4GNTr48X9nvR7fTh6EhBeAYU9AKZ+EQKnRWmr3aGgTlv67U+fwYwF+DPAoNZlK8HBKP8Sjpaux3RdlwBdn5AB7TZ0vdGl6De6jV9fGngCAXIOPAB/BjVKa7Wrmq6DUf7VV3FCHw3wZ4BB1SJMNC1WpV8tfgMzFjAqgzJFAC0L/7h8/B3M2Nvoz0A8KaUwpeGSfGrUkh4LEOKEk/9ccw8BAEDgDkfU0qxTRmU9CMSD5a+MaEQ9CAZQ9UD5oh6oDN2JjhfUAIr1QPmiHoy9WD2Jgw42vT4hlPR70pf1INAQ2h20nbb0ZT0IBMB6gEb5oh4Eu63dBiGNrnCdehAoHpa/MqJx1QP5u2c5j1K1iLZYlb67HkwJKLsapx4Ee7JLaEtc+kI80FrCPRKLi9OHDScyXEQeA3I+BLD/KmCuIXiWFzjOe4Lz3uBsunILniJ9T4Br154Z4H8vmFgX/AC1EahtYdzfMsI8AGYzB6D2c7X9PAJQIs4OxbwvBBMAS/BREoAltuQB6HJz18NTTKLM4OPgP9V2LAF0agAbAuhugNP/d4CJt3EOwB+zBE+GEOFcLwAAAABJRU5ErkJggg=='
export const SHOP_SKIN_PREVIEW_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAFE0lEQVR4AexaXWgdRRQ+WehDEUEooj7kQTCKfaj1oSoBrSCKICoGSooVEUXwL7X+pGksxJg2jcRUCoJvFX/ogw+CiEEUKpRCKZRCKKUPLZRCX/rz0lKS+5ObbO+3MMvJ6ezOnZy5d/eWBL6dc2bOnjnnm5m7M9mNyPHX1/t6rIHDfeHNTgKWlmpkw2cf77PWS9vCM3QE4CSgsVynL3dOE0qObw/tuqOOtxvZ0X/hzU4CMKKTBz9sabRhKxE6wx+nzsQhfToJaDSXgAYhg4Wvj0Y39YQkwUmAHFFfHUGHAE8aJITwCR9OAsxaRjkxeqSldQ9bA3QSAiGT5vE4CeAjPjLxmvdvAe+sjHLkesY/uOEJuu+Hd1JA94HLf9GkRHyEbXJ1/Mkkxk+3v0lbXnmBoNvs8ury9gyJ8wIvkVmrWSViQ+Inbl2FmCDL1tTLfUPeniFxWOAlnQF7dh2yrm8e2/rBdfTcry/Ts48dSJA16ln7Blsf3H8RcmSe8d9Mv0tG5mV9+G86NXs0AQLc9urTtLl3U4LnNx603sPv57KtD/gsEukMyBpN1Fc+/4MABHphroIiBdq/3v2TdfagzYXUUUGC9Tcg63nPY5y7fCZRse6/mtzmvT8wfSROCrxYZ0DW8/6vU9sJiQOIGbprhLPaTR/w00nIvqJbC5d6OOQzft3bTxHHkWPP9Bjw+4ws73fpcp8gA5T6zPz5mKP38HjMIe1dunMn6HIg26v1G6SB9NduPTwBtZtUVaDdCUv/4QnothngWoMbZmvEIe2l7lrzrnbpb+DK8ZgDO1IO7FI5uC1kOeJSj5aXGxQa1eb5gUPjvzq/QP33PpAAsi9kwlKPluNFCg10Yg5PkFvx/8XQlDWO2kKF/rl4LgFkX6D/PERLzRkQEo19/cmpEdMUHePs0N83QbKP4Z0zK+pwYJI20H1HXNojhjxEmulp7t3TPEgZOR79Pz034PBkzg04QBkblAe+/4RQulCbr5AGecmjLQgB+2c+WJHM0sh/KQl9m9ejn+TwtPXx6RV2ruTRLkfUV086z7lErazP1dgs7p5NujWHJ2yfj54dIl9fvmte2idB5FwisNwuoF8kDkButZ+x4cNkbH1HXNqj3zxEjcE+0sAEaiv/nXufOIzN+MgvaYKmjpdjUzvS9htDP5MGecmjLbpny0bSAL/UAI63KAEuQ5fYOzm44gkg27n+4sXfSAMkmQf1Vtis6dH9A2STTd3k3t/TdlOXVxr7vOBDtOkJaO4j+PTNknH+z2qz1Rt78++41ZYukqLL7433aGD+D9CuUhMb7nUS4DK429vVS6DbCVojoNtHUBv/2gzQMtjt95dyBvCvQdpNcCkJaNfXIDYyS0VAJ0fekFEqAjo58qUkwATVybJUM6CTiZu+SkFAEWu/VAQUsfZLRYAJJkTp6yP4EpDv9vofnYg5XAH+ORPHHDu2now5XPf7tgcnwDeAou3XCCh6BIruXz0D5JqXCV2vnCYOaf/dWwsxB94kcZh3i6bktpBlf766mgDbf3R96mqNGuH9IQDZF74JS3s9AcrvC2qNOp0+eS0BZF/IhHx1NQH8Lc5qZN8Rl/a+CUt7NQE+091mW1+skwYyIV+9cALkiPrqvglLez0BAX4DfNc9t5cJ+ep6Alp8N2ib/qjzHXFp75uwtFcT8Mj9b5AG+OBaA5mQr64m4OGHXiINxgbOkQa+CUt7NQHSYbfphROA74c00BJ+GwAA//9SzBGoAAAABklEQVQDAGToZHNtSgQHAAAAAElFTkSuQmCC'

// A real uploaded skin - 6 textured boxes at Minecraft's actual skin-
// pixel dimensions (this project's own proportions already match 1:1,
// see the UV support comment above), no hand-crafted hair/face/collar
// extras layered on top since a real skin's texture already carries all
// of that itself.
// Wraps a limb's textured box in its own pivot group, positioned at the
// limb's real-world attachment point (shoulder for arms, hip for legs)
// instead of the box's own geometric center - the box itself is offset
// upward inside the pivot by half its own height so the WORLD position
// of a limb at zero rotation is identical to the flat (non-pivoting)
// version this replaced. A caller that never rotates the returned pivot
// (the homepage preview) renders the exact same static pose as before;
// one that does (MinecraftPlayerBody's walk cycle) swings the limb from
// the correct joint instead of its own center.
function _buildLimbPivot(w, h, d, u, v, texture, texW, texH, mirror, pivotX, pivotY, overlayOrigin = null, overlayDepthRank = 0) {
  const mesh = _texturedBoxMesh(w, h, d, u, v, texture, texW, texH, mirror)
  mesh.position.y = -h / 2
  const pivot = new THREE.Group()
  pivot.position.set(pivotX, pivotY, 0)
  pivot.add(mesh)
  if (overlayOrigin) {
    const shell = _texturedBoxMesh(w, h, d, overlayOrigin[0], overlayOrigin[1], texture, texW, texH, false, BODY_OVERLAY_INFLATE, true)
    _rankOverlay(shell, overlayDepthRank)
    shell.position.y = -h / 2
    pivot.add(shell)
  }
  return pivot
}

// How much bigger each overlay shell is than its base part - Minecraft's own
// sizes: the hat puffs out 0.5 per side, the jacket/sleeves/pants 0.25 per
// side. The same values the skin designer's 3D preview uses, so a skin looks
// the same in-game as it did while you were making it.
const HAT_INFLATE = 1
const BODY_OVERLAY_INFLATE = 0.5
// Neighboring shells still overlap a little (sleeve and jacket fronts sit at
// the same depth where the arm meets the body, and so do the two legs'),
// which flickered as the two fought over the same pixels (2026-09-30
// report). A fixed depth nudge per part makes the overlap always draw the
// same way: arms over the jacket, the right leg over the jacket, the left
// leg over the right one.
function _rankOverlay(mesh, rank) {
  if (!rank) return
  mesh.material.polygonOffset = true
  mesh.material.polygonOffsetFactor = -rank
  mesh.material.polygonOffsetUnits = -rank
}

// 1 = plain Minecraft shape (2026-11-22, Gaymi: "it looks fat and short,
// make it just like minecraft" - was 1.25). How much wider the body, arms and legs are than a plain
// Minecraft-shaped skin. Capes (Cosmetics.makeCape) follow it.
export const BODY_WIDE = 1
// The head grows with the body (2026-11-20, Gaymi: "the body got bigger
// good but the face is still tiny"): HEAD_BIG times bigger every way,
// growing up from the neck (y 22), so its middle sits at HEAD_Y and its
// top at HEAD_TOP_Y. Hats (Cosmetics.wearCosmetics) and the emote face
// (Emotes.js) follow these.
export const HEAD_BIG = 1
export const HEAD_Y = 22 + 4 * HEAD_BIG
export const HEAD_TOP_Y = 22 + 8 * HEAD_BIG

// opts.clothes false: only the painted body (first-person arms). opts.hand
// true: also what the left hand holds (a bag, a wand...) - only where nobody
// fights, since that hand helps hold the gun in a game.
// opts.steps: a lighter body, this many steps round each edge (HordeCrowd.js).
export function buildTexturedCharacter(skin, opts = {}) {
  _steps = opts.steps || 0
  try {
    return _buildBody(skin, opts)
  } finally {
    _steps = 0
  }
}

function _buildBody(skin, opts) {
  const { texture, width, height } = skin
  const legacy = height <= 32
  // A skin object without overlayParts (built by hand rather than by
  // loadSkinTexture) gets no shells rather than guessing.
  const overlayParts = skin.overlayParts || new Set()
  const overlayFor = (part) => (overlayParts.has(part) ? OVERLAY_ORIGINS[part] : null)
  const group = new THREE.Group()

  const head = _texturedBoxMesh(8, 8, 8, 0, 0, texture, width, height, false)
  head.position.y = HEAD_Y
  head.scale.setScalar(HEAD_BIG)
  head.userData.isHead = true
  group.add(head)
  if (overlayFor('head')) {
    const hat = _texturedBoxMesh(8, 8, 8, OVERLAY_ORIGINS.head[0], OVERLAY_ORIGINS.head[1], texture, width, height, false, HAT_INFLATE, true)
    hat.position.y = HEAD_Y
    hat.scale.setScalar(HEAD_BIG)
    hat.userData.isHead = true
    group.add(hat)
  }

  // The player's own body type, height and weight (DollClothes.js); null for
  // the plain body, and for the first-person arms (the same for everyone).
  const shape = opts.clothes === false ? null : bodyShape(skin.look?.build)
  const mid = shape ? 4 : 0
  const torso = _texturedBoxMesh(8, 12, 4, 16, 16, texture, width, height, false, 0, false, mid)
  torso.position.y = 16
  group.add(torso)
  if (overlayFor('torso')) {
    const jacket = _texturedBoxMesh(8, 12, 4, OVERLAY_ORIGINS.torso[0], OVERLAY_ORIGINS.torso[1], texture, width, height, false, BODY_OVERLAY_INFLATE, true, mid)
    jacket.position.y = 16
    group.add(jacket)
  }

  // x=6, z=0 - flush against the torso (half-width 4) with zero gap and
  // zero overlap. Both alternatives tried here caused a worse visual
  // bug than the one being fixed: pushing the arm back in Z (x=6,z<0)
  // opens a gap that exposes the torso's own side color next to the
  // arm; pulling the arm in on X (x<6) overlaps the torso's geometry
  // and causes z-fighting (flickering interference stripes) wherever
  // the two meshes occupy the same space. x=6/z=0 is the only offset
  // with neither problem - the tradeoff is the arm can eclipse the
  // leg's texture at some profile angles, same as real Minecraft's
  // own non-jointed limb boxes. Shoulder pivot y=22 is the arm's own
  // top edge (was position.y=16, height 12 -> spans 10 to 22); hip
  // pivot y=10 is the leg's own top edge (was position.y=4, height 12
  // -> spans -2 to 10) - see _buildLimbPivot's own comment.
  // Slim arms (see _isSlimSkin) are 3 wide, so they sit half a unit closer
  // in to stay flush against the torso.
  const armW = skin.slim ? 3 : 4
  const armX = skin.slim ? 5.5 : 6
  const armR = _buildLimbPivot(armW, 12, 4, 40, 16, texture, width, height, false, armX, 22, overlayFor('rightArm'), 1)
  group.add(armR)
  const armL = legacy
    ? _buildLimbPivot(4, 12, 4, 40, 16, texture, width, height, true, -6, 22)
    : _buildLimbPivot(armW, 12, 4, 32, 48, texture, width, height, false, -armX, 22, overlayFor('leftArm'), 1)
  group.add(armL)

  const legR = _buildLimbPivot(4, 12, 4, 0, 16, texture, width, height, false, 2, 10, overlayFor('rightLeg'), 2)
  group.add(legR)
  const legL = legacy
    ? _buildLimbPivot(4, 12, 4, 0, 16, texture, width, height, true, -2, 10)
    : _buildLimbPivot(4, 12, 4, 16, 48, texture, width, height, false, -2, 10, overlayFor('leftLeg'), 3)
  group.add(legL)

  // Chunkier body (2026-11-20, Gaymi: "the character is very skinny
  // compared to bloxd"): the torso, arms and legs are BODY_WIDE times
  // wider and deeper; the height stays (the head has its own HEAD_BIG). Each limb's box is
  // widened inside its pivot (not the pivot itself), so a gun held in the
  // hand keeps its shape; the pivots move out to stay flush.
  for (const part of group.children) {
    if (part.userData.isHead) continue
    if (part.isMesh) part.scale.set(BODY_WIDE, 1, BODY_WIDE)
    else {
      part.position.x *= BODY_WIDE
      for (const box of part.children) box.scale.set(BODY_WIDE, 1, BODY_WIDE)
    }
  }

  // Exposed for a caller that wants to animate a walk cycle (third-person
  // bodies, other players, camp NPCs) - each is that limb's OWN pivot, so rotating
  // it directly swings the limb from its real joint. Ignored entirely by
  // a caller that doesn't touch it (the homepage preview).
  group.limbPivots = { armR, armL, legR, legL }
  if (shape) _fitBody(group, shape, armW / 2)
  if (skin.look && opts.clothes !== false) _wearCloset(group, skin, !!opts.hand)
  return group
}

// The plain body refitted to a build. Height is only noted down here
// (userData.tall): whoever places the body scales it, see bodyTall.
function _fitBody(group, shape, hw) {
  for (const part of group.children) {
    if (part.isMesh && !part.userData.isHead) fitGeometry(part.geometry, 'torso', shape, { dy: part.position.y })
  }
  for (const [at, pivot] of Object.entries(group.limbPivots)) {
    pivot.position.x = Math.sign(pivot.position.x) * (at.startsWith('arm') ? armJoint(shape, hw) : legJoint(shape)) * BODY_WIDE
    for (const box of pivot.children) fitGeometry(box.geometry, at, shape, { hw, dy: box.position.y })
  }
  group.userData.shape = shape
  group.userData.tall = shape.tall
}

// How much taller or shorter than the plain body to draw this one. In a game
// it's a gentler difference than in Dress Up (guesses): everybody is still hit
// as a body of 2 blocks, so where players shoot each other (versus) a head has
// to stay about where shots at it count, and elsewhere it has to fit indoors.
export function bodyTall(body, versus = false) {
  return 1 + ((body?.userData.tall || 1) - 1) * (versus ? 0.25 : 0.6)
}
// Sizes a body for the world: sc world units per body unit, feet on the floor.
// Returns how high it sits.
export function standBody(body, sc, versus = false) {
  const size = sc * bodyTall(body, versus)
  body.scale.setScalar(size)
  body.position.y = 2 * size
  return body.position.y
}

// The Closet's 3D clothes (long hair, skirts, wings...) on the body: head
// pieces turn with the head (isHead, like the hat shell), sleeves and shoes
// hang on their limb.
function _wearCloset(group, skin, hand) {
  for (const mesh of buildClothes(THREE, skin.look, { slim: !!skin.slim, hand })) {
    const at = mesh.userData.closetAt
    if (at === 'head') {
      mesh.position.y = HEAD_Y
      mesh.scale.setScalar(HEAD_BIG)
      mesh.userData.isHead = true
      group.add(mesh)
    } else (group.limbPivots[at] || group).add(mesh)
  }
  // How far the widest piece reaches from the middle, for framing (the
  // homepage picture backs up a little for big wings and ball gowns).
  let reach = 0
  for (const c of group.children) {
    if (!c.userData.closet) continue
    c.geometry.computeBoundingBox()
    const b = c.geometry.boundingBox
    reach = Math.max(reach, -b.min.x, b.max.x, -b.min.z * 0.8)
  }
  const shape = group.userData.shape
  if (shape) reach = Math.max(reach, 4 * shape.top + (skin.slim ? 3 : 4) * shape.arm + 0.5)
  group.userData.closetReach = reach
}

// skin (optional) - {texture, width, height} from loadSkinTexture(), a
// real uploaded skin file. The old hand-built flat-color fallback
// character (grey boxes with a black shirt) has been fully deleted - a
// real user kept seeing it flash briefly on reload/reset even after the
// hide-until-loaded fix below, so rather than fight that timing forever,
// there is now simply no other character it could ever show: no skin
// means an empty, invisible group until a real one (the bundled default,
// an upload, or a shared link) loads in via setSkin().
// Feet stay where the plain body's are (y -2), whatever the height.
const _standY = (body) => 2 * ((body.userData.tall || 1) - 1)
function buildCharacter(skin) {
  if (!skin) return new THREE.Group()
  const body = buildTexturedCharacter(skin, { hand: true })
  body.scale.setScalar(body.userData.tall || 1)
  body.position.y = _standY(body)
  return body
}

// Approx character bounding box (see buildCharacter's "skin pixel" units
// above: hair top y=~31.4 down to shoe bottom y=~-2, arms reaching to
// x=+-8) - used by _resize() to keep the camera far enough back to fit
// the WHOLE character regardless of the canvas's aspect ratio, not just
// its height. Bumped slightly (was 16/8) to cover the added hair/shoes.
const CHAR_HALF_HEIGHT = 17 // Minecraft size again (2026-11-22): head top ~y 31.4
const CHAR_HALF_WIDTH = 9 // arms reach x +-8
const CHAR_FIT_MARGIN = 0.85 // leaves ~15% breathing room on whichever axis is tightest
// While an emote plays the camera eases back just enough to fit that pose
// (2026-11-22, Gaymi: "when its doing a pose the hands are hidden").
// [reach from the middle at any spin angle, highest point], measured over
// each whole emote; the look target is y 16.
const EMOTE_REACH = {
  dance: [15.2, 35.3], wave: [16.9, 33.7], flex: [18.2, 31.4], cheer: [15.3, 35.6],
  point: [14.5, 30.5], sit: [12.9, 30.5], kiss: [16.8, 32.7], vogue: [18.2, 34.6],
  hairflip: [16.6, 32.7], heart: [12.3, 31.4], clap: [14.0, 30.8], spin: [18.3, 31.0],
  laugh: [10.0, 32.1], cry: [13.1, 33.3],
}
const EMOTE_FIT_MARGIN = 0.92
const EMOTE_ZOOM_S = 0.3 // ease out/in time
// Homepage pet (HomePet.js): stands a little behind and to the right of
// the character, so the frame widens and slides right to fit both.
const PET_X = 13
const PET_Z = -9
const PET_FRAME_HALF_WIDTH = 14.5
const PET_FRAME_CENTER_X = 5

export class MenuAvatar3D {
  constructor(canvas, skin, onReveal) {
    this.canvas = canvas
    // Hidden until the first real setSkin() call (see reveal()/setSkin()
    // below) - the very first character built a few lines down is always
    // the hand-guessed flat-color placeholder (buildCharacter with no skin
    // yet), and briefly showing that before the real default/uploaded skin
    // swaps in read as "the old character flashes on reload." A capped
    // safety timeout guarantees it becomes visible either way, even if
    // whatever call site was supposed to setSkin() never does.
    //
    // Measured directly (console timestamps, both localhost and prod): this
    // timeout is never actually what's limiting how long reveal() takes to
    // fire - Game.js's own constructor is one long synchronous call with no
    // real awaits of its own, so nothing scheduled during it (a setTimeout
    // here, the real setSkin() promise resolving) can run until that whole
    // constructor returns control to the browser, whichever finishes "last"
    // among them. Measured gap between "constructor returns" and "reveal()
    // fires" was under 10ms in both environments - this number was already
    // irrelevant on slower loads and only mattered on a fast one, where it
    // used to force an unnecessary wait up to its own value even after
    // everything was already ready. Lowered from 600 so a fast/warm-cache
    // load doesn't pay for it.
    canvas.style.opacity = '0'
    canvas.style.transition = 'opacity 0.15s ease'
    this._revealed = false
    // Optional - the Player Setup instance uses this to fade the nickname
    // header in at the exact same moment as the character, instead of the
    // header showing on its own fixed timer while the character is still
    // blank. In practice both are really gated on Game.js's own constructor
    // finishing (see the timeout comment above), not on anything here. The
    // shop-skin-preview instance passes nothing, and reveal() just no-ops
    // the callback as normal.
    this._onReveal = onReveal
    setTimeout(() => this.reveal(), 200)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    // A touch device's lighter homepage draws it with fewer pixels (LiteHome.js).
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, LITE_HOME ? 1.25 : 1.5))

    this.scene = new THREE.Scene()
    // far=100 used to be plenty for a roughly-square box - now that
    // _resize() can push the camera much further back to fit a very
    // narrow/tall aspect ratio without clipping the character's width,
    // the far plane has to cover that too, or the character silently
    // renders as nothing (clipped past the far plane, not an error).
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 300)
    this.camera.position.set(0, 20, 62)
    this.camera.lookAt(0, 16, 0)

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.7))
    const key = new THREE.DirectionalLight(0xffffff, 1.1)
    key.position.set(20, 40, 30)
    this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x9fc9ff, 0.4)
    rim.position.set(-20, 10, -30)
    this.scene.add(rim)

    this.character = buildCharacter(skin)
    // Slight starting turn so it doesn't read as a flat front-on sprite -
    // a static angle, not motion, so prefers-reduced-motion needs no
    // special case here.
    this.character.rotation.y = 0.5
    this.scene.add(this.character)

    this._running = false
    this._raf = null
    this._dragging = false
    this._lastFrameTime = 0
    this._resize()
    window.addEventListener('resize', () => this._resize())
    // Its box also changes size without the window doing so (a panel
    // opening, a theme switch, the stacked phone layout) - without this
    // the picture stayed at its old shape and stretched, so the character
    // looked fat in Inventory (2026-10-10 report). Deferred a frame, so a
    // resize never happens inside the observer's own callback.
    if (typeof ResizeObserver === 'function') {
      this._resizeObserver = new ResizeObserver(() => requestAnimationFrame(() => this._resize()))
      this._resizeObserver.observe(this.canvas)
    }
    this._bindDrag()
  }

  // Swaps in a new skin (or back to the flat-color default if skin is
  // falsy) without recreating the renderer/camera/lights - just rebuilds
  // the character group. Disposes the old geometries/materials first;
  // the default character's shared skinMat/shirtMat/etc. would double-
  // dispose harmlessly if this is ever called twice in a row with no
  // skin both times, but a textured character's per-part BoxGeometry and
  // MeshStandardMaterial are each unique to that build and would
  // otherwise leak every time the player re-uploads a skin.
  setSkin(skin) {
    const oldRotation = this.character.rotation.y
    this.scene.remove(this.character)
    this.character.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      if (obj.material) obj.material.dispose()
    })
    this.character = buildCharacter(skin)
    this.character.rotation.y = oldRotation
    this.scene.add(this.character)
    this._resize() // big wings or a ball gown need more room (closetReach)
    this.reveal()
  }

  // The homepage pet (HomePet.js built it: { group, tick, dispose }) or
  // null to clear it. It doesn't turn with the character.
  setPet(pet) {
    if (this._pet) {
      this.scene.remove(this._pet.group)
      this._pet.dispose()
    }
    this._pet = pet || null
    if (pet) {
      pet.group.position.set(PET_X, -2, PET_Z)
      pet.group.rotation.y = -0.35
      this.scene.add(pet.group)
    }
    this._resize()
    this._forceDraw = true
  }

  reveal() {
    if (this._revealed) return
    this._revealed = true
    this.canvas.style.opacity = '1'
    if (this._onReveal) this._onReveal()
  }

  // Click-and-drag to spin on the vertical axis only (horizontal drag
  // yaws) - matches the auto-spin's own single axis, so manual and idle
  // rotation never fight each other or leave the character at some
  // half-pitched angle. Pointer Events (not mouse-only) so this also
  // works via touch. Sets _dragging so the idle auto-spin in start()'s
  // loop() pauses itself while the player is actively turning it by hand.
  _bindDrag() {
    let lastX = 0
    let moved = 0
    let downAt = 0
    this.canvas.style.touchAction = 'none'
    this.canvas.addEventListener('pointerdown', (e) => {
      this._dragging = true
      lastX = e.clientX
      moved = 0
      downAt = performance.now()
      this.canvas.setPointerCapture(e.pointerId)
    })
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging) return
      const dx = e.clientX - lastX
      lastX = e.clientX
      moved += Math.abs(dx)
      this.character.rotation.y += dx * 0.02
    })
    const stop = () => { this._dragging = false }
    // A tap (no real drag) is for onTap - the homepage plays an emote.
    this.canvas.addEventListener('pointerup', () => {
      if (this._dragging && moved < 6 && performance.now() - downAt < 400) this.onTap?.()
      stop()
    })
    this.canvas.addEventListener('pointercancel', stop)
    this.canvas.addEventListener('pointerleave', stop)
  }

  // Shop preview (2026-10-23): drag also tilts the view up/down and the
  // wheel or a two-finger pinch zooms in, like Inspect. The camera orbits
  // the character's middle rather than the character tipping over.
  enableInspect() {
    if (this._inspect) return
    this._inspect = true
    this._pitch = 0
    this._zoom = 1
    const pointers = new Map()
    let lastY = 0
    let pinchDist = 0
    const twoFingerDist = () => {
      const [a, b] = [...pointers.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    this.canvas.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      lastY = e.clientY
      if (pointers.size === 2) pinchDist = twoFingerDist()
    })
    this.canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) {
        const d = twoFingerDist()
        if (pinchDist) this._setZoom(this._zoom * (d / pinchDist))
        pinchDist = d
        return
      }
      const dy = e.clientY - lastY
      lastY = e.clientY
      this._pitch = Math.max(-0.45, Math.min(0.9, this._pitch + dy * 0.01))
      this._placeCamera()
    })
    const lift = (e) => {
      pointers.delete(e.pointerId)
      pinchDist = 0
    }
    this.canvas.addEventListener('pointerup', lift)
    this.canvas.addEventListener('pointercancel', lift)
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault()
      this._setZoom(this._zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))
    }, { passive: false })
  }

  _setZoom(z) {
    this._zoom = Math.max(1, Math.min(2.5, z))
    this._placeCamera()
  }

  // At no tilt and no zoom this is exactly the old fixed spot: (0, 20, dist)
  // looking at (0, 16, 0).
  _placeCamera() {
    const dist = this._baseDist || this.camera.position.z
    const zoom = this._zoom || 1
    const r = Math.hypot(4, dist) / zoom
    const a = Math.atan2(4, dist) + (this._pitch || 0)
    this.camera.position.set(0, 16 + r * Math.sin(a), r * Math.cos(a))
    this.camera.lookAt(0, 16, 0)
  }

  // Reads real layout dimensions live (not a cached window size), so this
  // stays correct through a browser fullscreen toggle or any other resize
  // - and supports a non-square box (the showcase panel uses a tall
  // portrait frame, not the old fixed 84x84 square) by sizing width/height
  // independently instead of forcing both to the same value.
  //
  // The camera's distance is recomputed every resize, not fixed - a fixed
  // distance was tuned for a roughly square box, and once the showcase
  // panel grew into a much taller/narrower portrait, the vertical framing
  // stayed fine (vFOV never changed) but the character's shoulders/arms
  // clipped off the sides, since aspect ratio alone was shrinking the
  // horizontal FOV with nothing compensating. Solving for BOTH the
  // height-fit and width-fit distance and taking whichever is larger
  // guarantees the full character stays in frame no matter how extreme
  // the box's aspect ratio gets.
  _resize() {
    // Hidden (a closed panel measures 0): keep the last real size. Falling
    // back to 112x112 here made Inventory's character draw squashed for
    // a moment each time it opened again (2026-10-19, "the character
    // changes size or something").
    const measured = this.canvas.clientWidth || this.canvas.parentElement?.clientWidth
    if (!measured && this._sized) return
    if (measured) this._sized = true
    const width = measured || 112
    const height = this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || width
    this.renderer.setSize(width, height, false)
    const aspect = width / height
    this.camera.aspect = aspect
    const halfVFov = THREE.MathUtils.degToRad(this.camera.fov) / 2
    // Taller than the plain body: a step back, so the head stays in view.
    const tall = Math.max(1, this.character?.userData.tall || 1)
    const distForHeight = ((CHAR_HALF_HEIGHT + 32 * (tall - 1)) / CHAR_FIT_MARGIN) / Math.tan(halfVFov)
    const halfW = Math.max(this._pet ? PET_FRAME_HALF_WIDTH : CHAR_HALF_WIDTH, (this.character?.userData.closetReach || 0) * tall * CHAR_FIT_MARGIN)
    const cx = this._pet ? PET_FRAME_CENTER_X : 0
    const distForWidth = (halfW / CHAR_FIT_MARGIN) / (Math.tan(halfVFov) * aspect)
    this.camera.position.z = Math.max(distForHeight, distForWidth, 20)
    this.camera.position.x = cx
    this._baseDist = this.camera.position.z
    this._fitTan = Math.tan(halfVFov)
    this._fitCx = cx
    this._setEmoteDist()
    this._applyEmoteZoom()
    // Moving along z while x/y stay fixed changes the angle to the look
    // target, so the camera has to re-aim itself - lookAt isn't "sticky"
    // across a later position change, it only orients at call time.
    if (this._inspect) this._placeCamera()
    else this.camera.lookAt(cx, 16, 0)
    this.camera.updateProjectionMatrix()
  }

  // An emote from Emotes.js (dance / wave / flex) for EMOTE_S seconds
  // (2026-10-31: tapping your character on the homepage).
  playEmote(id) {
    this._emote = { id, at: performance.now() }
    if (!this._emoteBlend) this._emoteZoomAt = performance.now()
    // Only ever widens mid-zoom, so a new pose never pops in closer.
    const prev = this._emoteBlend ? this._emoteDist : 0
    this._emoteFitId = id
    this._setEmoteDist()
    if (prev > this._emoteDist) this._emoteDist = prev
  }

  // How far back the camera goes for the current (or last) emote.
  _setEmoteDist() {
    if (!this._baseDist || !this._fitTan) return
    const fit = EMOTE_REACH[this._emoteFitId]
    if (!fit) { this._emoteDist = this._baseDist; return }
    const forHeight = ((fit[1] + 1 - 16) / EMOTE_FIT_MARGIN) / this._fitTan
    const forWidth = ((fit[0] + 0.5 + Math.abs(this._fitCx || 0)) / EMOTE_FIT_MARGIN) / (this._fitTan * this.camera.aspect)
    this._emoteDist = Math.max(this._baseDist, forHeight, forWidth)
  }

  // Camera distance for the emote zoom: _baseDist when standing, eased
  // out to _emoteDist while a pose plays. Inspect (Shop) keeps its own
  // orbit camera and never zooms for emotes.
  _applyEmoteZoom() {
    if (this._inspect || !this._baseDist) return
    const b = this._emoteBlend || 0
    const e = b * b * (3 - 2 * b)
    this.camera.position.z = this._baseDist + ((this._emoteDist || this._baseDist) - this._baseDist) * e
  }

  // Poses this frame's emote, and stands the character back up after it.
  _updateEmote(now) {
    const lp = this.character?.limbPivots
    const step = Math.min(0.1, Math.max(0, (now - (this._emoteZoomAt || now)) / 1000)) / EMOTE_ZOOM_S
    this._emoteZoomAt = now
    const target = this._emote && lp ? 1 : 0
    const blend = this._emoteBlend || 0
    if (blend !== target) {
      this._emoteBlend = target > blend ? Math.min(1, blend + step) : Math.max(0, blend - step)
      this._applyEmoteZoom()
    }
    if (!this._emote || !lp) return
    const time = (now - this._emote.at) / 1000
    if (time > EMOTE_S) {
      for (const k of ['armR', 'armL', 'legR', 'legL']) lp[k].rotation.set(0, 0, 0)
      endEmote(this.character)
      this.character.position.y = _standY(this.character)
      this._emote = null
      return
    }
    this.character.position.y = _standY(this.character) + (poseEmote(lp, this._emote.id, time) || 0)
  }

  start() {
    if (this._running) return
    this._running = true
    this._lastFrameTime = performance.now()
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Drawn on the homepage's shared beat with the rain and the road water
    // (LiteHome.js onHomeFrame), or every frame while being dragged.
    const loop = (now, due) => {
      if (!this._running) return
      if (!due && !this._dragging && !this._emote && !this._emoteBlend && !this._forceDraw) return
      this._forceDraw = false
      // A still preview (Inventory) only needs a fresh picture now and
      // then (a new skin, a resize) unless it's being dragged.
      if (this.noSpin && !this._dragging && now - (this._lastStillDraw || 0) < STILL_REDRAW_MS) return
      if (this.noSpin) this._lastStillDraw = now
      const dt = Math.min((now - this._lastFrameTime) / 1000, 0.1)
      this._lastFrameTime = now
      // Skip actual rendering while the canvas isn't visible (menu hidden
      // during gameplay) - cheap to check, avoids fighting the main
      // game's own render loop for GPU time. _lastFrameTime is still
      // updated above even while skipped, so a long hidden stretch (e.g.
      // a whole run) doesn't come back as one huge dt-driven spin jump.
      if (this.canvas.offsetParent === null) return
      // Idle auto-spin - paused while the player is dragging it themselves
      // (see _bindDrag), and skipped entirely under prefers-reduced-motion
      // (same convention as every other ambient animation in this
      // codebase - ash/embers/rain on the homepage background, etc.).
      // noSpin (Inventory's preview, 2026-10-11): it only turns when dragged.
      if (!this._dragging && !reduceMotion && !this.noSpin) {
        this.character.rotation.y += (this.spinSpeed || IDLE_SPIN_SPEED) * dt
      }
      this._updateEmote(now)
      this._pet?.tick(dt)
      this.renderer.render(this.scene, this.camera)
    }
    // Only the homepage character pauses while a map is open (LiteHome).
    loop.duringPlay = this.canvas.id !== 'setup-avatar-canvas'
    this._stopLoop = onHomeFrame(loop)
  }

  stop() {
    this._running = false
    this._stopLoop?.()
    this._stopLoop = null
  }
}
