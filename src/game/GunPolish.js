// Crisper, shinier guns (2026-12-24, Gaymi: "the gun models should be
// better" - picked: "realistic but nicer"). The models and their own
// colours stay; what changes is how they're drawn:
//
// - gunStudio: the room a gun's metal mirrors. A dark photo studio with a
//   few bright lamps, so edges catch a clean line of light (the plain white
//   room before it made every black gun look foggy grey).
// - polishGun: per gun material - pictures stay sharp at a slant (you see
//   your gun nearly end-on), fine detail is sharpened, a hair-thin grain
//   shows up close, and darks are darker and colours richer.
// - LOOK: small per-gun touches.
//
// Only the guns' own materials: gun skins (GunSkins.js) have theirs, and
// the arms, food and blocks in your hand are lit as before.
import * as THREE from 'three'

// shine: roughness multiplier (lower = shinier). bump: how deep the small
// shapes look. rich: colour strength. lift: brighter picture for a model
// painted nearly pure black. edge: bare steel along the blade's edge.
const LOOK = {
  rifle: { shine: 0.95, rich: 1.3 },
  pistol: { shine: 0.72, rich: 1.2 },
  revolver: { shine: 0.8, rich: 1.25 },
  shotgun: { shine: 0.9, rich: 1.3 },
  minigun: { shine: 0.8, lift: 1.15 },
  awp: { shine: 1.05, rich: 1.2, lift: 0.85 },
  flamethrower: { shine: 0.7, lift: 2.2, rich: 1.15 },
  rocket: { shine: 0.75, rich: 1.25 },
  crossbow: { shine: 0.75, lift: 1.3 },
  launcher: { shine: 0.75 },
  suppressedsmg: { shine: 0.75 },
  gpmg: { shine: 0.75, rich: 1.2 },
  melee: { shine: 0.65 },
  tomahawk: { shine: 0.6, lift: 2.4 },
}

const done = new WeakSet()

// (Per-gun numbers are uniforms, not written into the shader: then every gun
// shares one shader, and swapping guns doesn't make the graphics card stop
// to prepare a new one - 2026-12-25 stutter hunt.)

export function polishGun(id, material) {
  for (const m of Array.isArray(material) ? material : [material]) {
    if (!m?.isMeshStandardMaterial || done.has(m)) continue
    done.add(m)
    const look = LOOK[id] || {}
    const { shine = 0.85, bump = 1.25, rich = 1.15, lift = 1 } = look
    for (const tx of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) {
      if (!tx || tx.anisotropy >= 8) continue
      tx.anisotropy = 8
      tx.needsUpdate = true
    }
    m.normalScale?.multiplyScalar(bump)
    m.envMapIntensity = 1.1
    m.onBeforeCompile = (sh) => {
      sh.uniforms.gunLift = { value: lift }
      sh.uniforms.gunShine = { value: shine }
      sh.uniforms.gunRich = { value: rich }
      sh.fragmentShader = `uniform float gunLift;\nuniform float gunShine;\nuniform float gunRich;\n${sh.fragmentShader}`
        .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  {
    vec3 soft = texture2D( map, vMapUv, 2.5 ).rgb;
    vec3 crisp = texture2D( map, vMapUv, -0.3 ).rgb;
    vec2 g = floor( vMapUv * 1400.0 );
    float grain = fract( sin( dot( g, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
    diffuseColor.rgb = diffuse * max( crisp + ( crisp - soft ) * 0.45, 0.0 ) * ( 1.0 + grain * 0.07 ) * gunLift;
  }
#endif`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp( roughnessFactor * gunShine, 0.12, 1.0 );`)
        .replace('#include <opaque_fragment>', `  {
    float lum = dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 c = max( mix( vec3( lum ), outgoingLight, gunRich ), 0.0 );
    outgoingLight = c * mix( 0.62, 1.12, smoothstep( 0.0, 0.42, lum ) );
  }
#include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => 'gun'
    m.needsUpdate = true
  }
}

// What a gun's metal mirrors (one per renderer: call once, keep it).
// size: pixels per side of the room's picture (smaller is quicker).
export function gunStudio(renderer, size = 256) {
  const room = new THREE.Scene()
  const add = (w, h, d, x, y, z, hex, power, side = THREE.FrontSide) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side }))
    m.position.set(x, y, z)
    room.add(m)
  }
  add(20, 12, 20, 0, 0, 0, 0x8d96a3, 0.42, THREE.BackSide)
  // The floor and a warm bounce off it.
  add(20, 0.1, 20, 0, -5.9, 0, 0x6b5a48, 0.4)
  // A big soft lamp overhead, a tall strip each side, a cool one behind.
  add(7, 0.1, 9, 0, 5.8, -1, 0xffffff, 7)
  add(0.1, 8, 1.6, -9.8, 0.5, -2, 0xfff1dd, 11)
  add(0.1, 8, 1.6, 9.8, 0.5, 2, 0xeaf2ff, 10)
  add(10, 1.2, 0.1, 0, 3.2, 9.8, 0xdfeaff, 9)
  add(6, 3, 0.1, 2, 2, -9.8, 0xffffff, 4)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const texture = pmrem.fromScene(room, 0.015, 0.1, 100, { size }).texture
  pmrem.dispose()
  room.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
  return texture
}

// The Void Ripper's charge: a glowing violet bar between its two
// rails (cfg: Viewmodels' entry).
export function gunGlow(group, cfg) {
  const m = new THREE.MeshStandardMaterial({ color: 0x1a0b2e, emissive: cfg.glow, emissiveIntensity: 1.8, roughness: 0.4 })
  const bar = (w, h, d, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    mesh.position.set(x, y, z)
    mesh.castShadow = false
    mesh.frustumCulled = false
    group.add(mesh)
  }
  bar(0.014, 0.012, 0.39, 0, 0.066, -0.545)
}
