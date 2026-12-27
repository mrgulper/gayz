// Small status pills over the hotbar (2026-11-01): the metal detector's
// signal, jetpack fuel, potion timers. One shared stack (#play-pills,
// play-pause.css), one pill per id, made when first needed.
// show(id, text, low) puts it up (low = red); hide(id) takes it down.
// The story's four gem powers (GemPowers.js), gold plate, boots and gloves sit side by side in one row, or
// they'd stack up over the crosshair. Five or more at once (the story's last
// missions): each shows for some seconds when it says something new, then
// folds away (.crowd, 11b-play-hud.css), so you can see what you're fighting.
const CROWD = 5
const ROW = new Set(['gfgem', 'gfjump', 'gfblast', 'gffreeze', 'gfplate', 'gfboots', 'gfrock', 'gfrocket'])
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
  if (p.textContent !== text) {
    p.textContent = text
    // (Something new: its time starts again.)
    p.classList.toggle('again')
  }
  p.classList.toggle('low', !!low)
  if (p.classList.contains('on')) return
  p.classList.add('on')
  crowd(p)
}

function crowd(p) {
  const row = p.parentElement
  if (row?.className.startsWith('play-pill-row')) row.classList.toggle('crowd', row.querySelectorAll('.on').length >= CROWD)
}

export function hidePill(id) {
  const p = pills.get(id)
  if (!p?.classList.contains('on')) return
  p.classList.remove('on')
  crowd(p)
}

export function hideAllPills() {
  for (const p of pills.values()) p.classList.remove('on')
}

// Where the pills are on the screen right now, or null (none up).
export function pillsBox() {
  let b = null
  for (const p of pills.values()) {
    if (!p.classList.contains('on')) continue
    const r = p.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    b = b ? { left: Math.min(b.left, r.left), right: Math.max(b.right, r.right), top: Math.min(b.top, r.top), bottom: Math.max(b.bottom, r.bottom) } : { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  }
  return b
}
