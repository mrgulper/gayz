// An in-memory stand-in for Firebase Realtime Database with just the two
// calls api/_lib/servers.js uses (get a path, multi-path update), so the
// tests run the servers' real rules without Firebase.
export function fakeServerDb() {
  const root = {}
  const parts = (path) => path.split('/').filter(Boolean)
  function get(path) {
    let node = root
    for (const k of parts(path)) {
      if (node == null || typeof node !== 'object') return null
      node = node[k]
    }
    return node === undefined ? null : JSON.parse(JSON.stringify(node))
  }
  function set(path, value) {
    const ks = parts(path)
    let node = root
    for (const k of ks.slice(0, -1)) {
      if (node[k] == null || typeof node[k] !== 'object') node[k] = {}
      node = node[k]
    }
    const last = ks[ks.length - 1]
    if (value === null) delete node[last]
    else node[last] = JSON.parse(JSON.stringify(value))
  }
  return {
    root,
    async get(path) {
      return get(path)
    },
    async transaction(path, fn) {
      const next = fn(get(path))
      if (next === undefined) return { committed: false, value: get(path) }
      set(path, next)
      return { committed: true, value: get(path) }
    },
    async increment(paths) {
      for (const [path, n] of Object.entries(paths)) set(path, (Number(get(path)) || 0) + n)
    },
    async update(paths) {
      // Firebase refuses an update where one path sits inside another.
      const keys = Object.keys(paths)
      for (const a of keys) {
        for (const b of keys) {
          if (a !== b && b.startsWith(`${a}/`)) throw new Error(`overlapping update paths: ${a} and ${b}`)
        }
      }
      for (const [path, value] of Object.entries(paths)) set(path, value)
    },
  }
}

// The time for tests where several real pages share one pretend server. The
// servers drop a player who's silent for 10 s (STALE_MS), and a busy test
// machine can freeze a page longer than that - then the friend was thrown
// out in the middle of a test and a bot took their place (December's big
// test, 2026-12-25). So this clock waits for a page that's behind: it never
// gets more than HOLD_MS past anyone still playing. Someone who leaves, or
// says nothing for a whole minute, isn't waited for.
const HOLD_MS = 5000
export function fairClock() {
  const heard = new Map() // page -> [this clock's time, real time] of its last call
  let now = Date.now()
  let real = now
  return {
    // `who` calls the server now -> the time to give it.
    tick(who, t = Date.now()) {
      let next = now + (t - real)
      for (const [k, [at, seen]] of heard) if (k !== who && t - seen < 60000) next = Math.min(next, at + HOLD_MS)
      now = Math.max(now, next)
      real = t
      heard.set(who, [now, t])
      return now
    },
    gone(who) {
      heard.delete(who)
    },
    // What time it is here. It falls behind the real time for good each time a
    // page freezes, so the owner's drop-in to a live player has to use this one
    // (on the real time, dropIn said 'gone' to someone still playing).
    now: () => now,
  }
}

// The servers' calls for one page, on that clock.
export function serverCalls(db, clock, page, { listServers, createServer, joinServer, leaveServer, syncServer }) {
  page.on('close', () => clock.gone(page))
  return {
    list: () => listServers(db),
    create: (b) => createServer(db, b, clock.tick(page)),
    join: (b) => joinServer(db, b, clock.tick(page)),
    leave: async (b) => {
      const out = await leaveServer(db, b, clock.tick(page))
      clock.gone(page)
      return out
    },
    sync: (b) => syncServer(db, b, clock.tick(page)),
  }
}
