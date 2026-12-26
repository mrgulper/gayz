// Small status pills over the hotbar (2026-11-01): the metal detector's
// signal, jetpack fuel, potion timers. One shared stack (#play-pills,
// play-pause.css), one pill per id, made when first needed.
// show(id, text, low) puts it up (low = red); hide(id) takes it down.
// The story's four gem powers (GemPowers.js), gold plate, boots and gloves sit side by side in one row, or
// they'd stack up over the crosshair.
const ROW = new Set(['gfgem', 'gfjump', 'gfblast', 'gffreeze', 'gfplate', 'gfboots', 'gfrock'])
let box = null
const pills = new Map()

function el(id) {
  if (!box || !box.isConnected) {
    box = document.createElement('div')
    box.id = 'play-pills'
    document.body.appendChild(box)
    pills.clear()
  }
  let p = pills.get(id)
  if (!p) {
    p = document.createElement('div')
    p.className = 'play-pill'
    p.id = `pill-${id}`
    let into = box
    if (ROW.has(id)) {
      into = box.querySelector('.play-pill-row')
      if (!into) {
        into = document.createElement('div')
        into.className = 'play-pill-row'
        box.appendChild(into)
      }
    }
    into.appendChild(p)
    pills.set(id, p)
  }
  return p
}

export function showPill(id, text, low = false) {
  const p = el(id)
  if (p.textContent !== text) p.textContent = text
  p.classList.add('on')
  p.classList.toggle('low', !!low)
}

export function hidePill(id) {
  pills.get(id)?.classList.remove('on')
}

export function hideAllPills() {
  for (const p of pills.values()) p.classList.remove('on')
}
