// A small in-memory Firestore shared by several test pages (2026-12-03).
// The game's own cloud code (CloudSync.js, PetsOnline.js...) runs as it is:
// CloudSync.ensureApp() hands it `window.__fsForTests` instead of the real
// Firebase, and every read and write here goes to one store in Node - so
// two pages see each other's docs and live listeners fire across pages.
// Never touches live Firebase. Security rules are NOT checked here.

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

export function fakeFirestore() {
  const docs = new Map() // 'col/id' or 'col/id/sub/id' -> data
  const listeners = new Map() // lid -> { page, target, last }
  let autoId = 0
  const pages = new Set()

  const parentOf = (path) => path.split('/').slice(0, -1).join('/')
  const idOf = (path) => path.split('/').pop()
  const getField = (data, f) => {
    if (f === '__name__') return undefined
    return String(f).split('.').reduce((o, k) => (o == null ? undefined : o[k]), data)
  }
  const resolve = (val, old) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if (val.__op === 'ts') return Date.now()
      if (val.__op === 'inc') return (Number(old) || 0) + val.n
      if (val.__op === 'union') return [...new Set([...(Array.isArray(old) ? old : []), ...val.v])]
      if (val.__op === 'remove') return (Array.isArray(old) ? old : []).filter((x) => !val.v.includes(x))
      if (val.__op === 'del') return undefined
      const out = {}
      for (const [k, v] of Object.entries(val)) {
        const r = resolve(v, old?.[k])
        if (r !== undefined) out[k] = r
      }
      return out
    }
    return val
  }
  const setPath = (obj, dotted, val) => {
    const ks = dotted.split('.')
    let o = obj
    for (const k of ks.slice(0, -1)) {
      if (!o[k] || typeof o[k] !== 'object') o[k] = {}
      o = o[k]
    }
    const last = ks[ks.length - 1]
    const r = resolve(val, o[last])
    if (r === undefined) delete o[last]
    else o[last] = r
  }
  const write = {
    set(path, data, merge) {
      const old = docs.get(path)
      if (merge && old) {
        const next = clone(old)
        for (const [k, v] of Object.entries(data)) setPath(next, k, v)
        docs.set(path, next)
      } else docs.set(path, resolve(clone(data), {}))
    },
    update(path, data) {
      const old = docs.get(path)
      if (!old) throw Object.assign(new Error('not-found'), { code: 'not-found' })
      const next = clone(old)
      for (const [k, v] of Object.entries(data)) setPath(next, k, v)
      docs.set(path, next)
    },
    delete(path) {
      docs.delete(path)
    },
  }
  const cmp = (a, b) => (a === b ? 0 : a === undefined ? -1 : b === undefined ? 1 : a < b ? -1 : 1)
  function runQuery(q) {
    let rows = [...docs.entries()].filter(([p]) => parentOf(p) === q.path).map(([p, d]) => ({ id: idOf(p), path: p, data: d }))
    for (const c of q.cons || []) {
      if (c.k !== 'where') continue
      rows = rows.filter((r) => {
        const v = c.f === '__name__' ? r.id : getField(r.data, c.f)
        switch (c.op) {
          case '==': return v === c.v
          case '!=': return v !== c.v && v !== undefined
          case '<': return v !== undefined && v < c.v
          case '<=': return v !== undefined && v <= c.v
          case '>': return v !== undefined && v > c.v
          case '>=': return v !== undefined && v >= c.v
          case 'in': return c.v.includes(v)
          case 'not-in': return v !== undefined && !c.v.includes(v)
          case 'array-contains': return Array.isArray(v) && v.includes(c.v)
          case 'array-contains-any': return Array.isArray(v) && v.some((x) => c.v.includes(x))
          default: throw new Error(`fakeFirestore: op ${c.op}`)
        }
      })
    }
    const orders = (q.cons || []).filter((c) => c.k === 'orderBy')
    // Firestore leaves out docs without an orderBy field.
    for (const o of orders) rows = rows.filter((r) => getField(r.data, o.f) !== undefined)
    rows.sort((a, b) => {
      for (const o of orders) {
        const d = cmp(getField(a.data, o.f), getField(b.data, o.f)) * (o.dir === 'desc' ? -1 : 1)
        if (d) return d
      }
      return cmp(a.id, b.id)
    })
    const lim = (q.cons || []).find((c) => c.k === 'limit')
    if (lim) rows = rows.slice(0, lim.n)
    return rows.map((r) => ({ id: r.id, path: r.path, data: clone(r.data) }))
  }
  const read = (target) => (target.type === 'doc' ? { id: idOf(target.path), path: target.path, data: clone(docs.get(target.path)) ?? null } : runQuery(target))

  // One push round at a time, in commit order (two at once could deliver
  // an older doc after a newer one - real Firestore never does).
  let queue = Promise.resolve()
  const fire = () => (queue = queue.then(fireNow, fireNow))
  async function fireNow() {
    for (const [lid, l] of listeners) {
      const now = JSON.stringify(read(l.target))
      if (now === l.last) continue
      l.last = now
      await l.page.evaluate(([id, v]) => window.__fsPush?.(id, v), [lid, JSON.parse(now)]).catch(() => {})
    }
  }

  // Calls from a page.
  async function call(page, op, a = {}) {
    switch (op) {
      case 'id': return `fs${++autoId}`
      case 'get': return read({ type: 'doc', path: a.path })
      case 'query': return runQuery(a.q)
      case 'count': return runQuery({ ...a.q, cons: (a.q.cons || []).filter((c) => c.k !== 'limit') }).length
      case 'commit':
        for (const w of a.ops) {
          if (w.op === 'set') write.set(w.path, w.data, w.merge)
          else if (w.op === 'update') write.update(w.path, w.data)
          else write.delete(w.path)
        }
        await fire()
        return true
      case 'listen': {
        const v = read(a.target)
        listeners.set(a.lid, { page, target: a.target, last: JSON.stringify(v) })
        return v
      }
      case 'unlisten':
        listeners.delete(a.lid)
        return true
      default: throw new Error(`fakeFirestore: ${op}`)
    }
  }

  // Wires a page up (before it loads).
  async function attach(page) {
    pages.add(page)
    await page.exposeFunction('__fs', async (op, a) => {
      try {
        return { ok: await call(page, op, a) }
      } catch (err) {
        return { err: err.code || err.message }
      }
    })
    await page.addInitScript(PAGE_SIDE)
  }

  return { docs, attach, fire, listeners }
}

// The page's side: a firebase/firestore look-alike over window.__fs.
const PAGE_SIDE = `(() => {
  const call = async (op, a) => {
    const r = await window.__fs(op, a)
    if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
    return r.ok
  }
  const db = { __db: true }
  const join = (...p) => p.filter((x) => x !== undefined && x !== null).map(String).join('/')
  const snapOf = (r) => ({ id: r.id, ref: { type: 'doc', path: r.path, id: r.id }, exists: () => r.data != null, data: () => (r.data == null ? undefined : JSON.parse(JSON.stringify(r.data))), get: (f) => r.data?.[f] })
  const qsOf = (rows) => {
    const list = rows.map(snapOf)
    return { docs: list, size: list.length, empty: !list.length, forEach: (f) => list.forEach(f), docChanges: () => list.map((d) => ({ type: 'added', doc: d })) }
  }
  let lid = 0
  const cbs = new Map()
  window.__fsPush = (id, v) => cbs.get(id)?.(v)
  const fsMod = {
    getFirestore: () => db,
    collection: (base, ...segs) => ({ type: 'col', path: base && base.__db ? join(...segs) : join(base.path, ...segs) }),
    doc(base, ...segs) {
      if (base && base.__db) { const path = join(...segs); return { type: 'doc', path, id: path.split('/').pop() } }
      if (base.type === 'col' && !segs.length) {
        const id = 'auto' + Math.random().toString(36).slice(2, 12)
        return { type: 'doc', path: join(base.path, id), id }
      }
      const path = join(base.path, ...segs)
      return { type: 'doc', path, id: path.split('/').pop() }
    },
    query: (col, ...cons) => ({ type: 'query', path: col.path, cons: [...(col.cons || []), ...cons] }),
    where: (f, op, v) => ({ k: 'where', f: typeof f === 'object' ? '__name__' : f, op, v }),
    orderBy: (f, dir = 'asc') => ({ k: 'orderBy', f: typeof f === 'object' ? '__name__' : f, dir }),
    limit: (n) => ({ k: 'limit', n }),
    documentId: () => ({ __name: true }),
    FieldPath: { documentId: () => ({ __name: true }) },
    serverTimestamp: () => ({ __op: 'ts' }),
    increment: (n) => ({ __op: 'inc', n }),
    arrayUnion: (...v) => ({ __op: 'union', v }),
    arrayRemove: (...v) => ({ __op: 'remove', v }),
    deleteField: () => ({ __op: 'del' }),
    async getDoc(ref) { return snapOf(await call('get', { path: ref.path })) },
    async getDocs(q) { return qsOf(await call('query', { q: q.type === 'col' ? { path: q.path, cons: [] } : q })) },
    async getCountFromServer(q) { const n = await call('count', { q }); return { data: () => ({ count: n }) } },
    async setDoc(ref, data, opts) { await call('commit', { ops: [{ op: 'set', path: ref.path, data, merge: !!opts?.merge }] }) },
    async updateDoc(ref, data) { await call('commit', { ops: [{ op: 'update', path: ref.path, data }] }) },
    async deleteDoc(ref) { await call('commit', { ops: [{ op: 'delete', path: ref.path }] }) },
    async addDoc(col, data) { const ref = fsMod.doc(col); await fsMod.setDoc(ref, data); return ref },
    writeBatch() {
      const ops = []
      return {
        set(ref, data, opts) { ops.push({ op: 'set', path: ref.path, data, merge: !!opts?.merge }); return this },
        update(ref, data) { ops.push({ op: 'update', path: ref.path, data }); return this },
        delete(ref) { ops.push({ op: 'delete', path: ref.path }); return this },
        commit: () => call('commit', { ops }),
      }
    },
    async runTransaction(_db, fn) {
      const ops = []
      const tx = {
        get: async (ref) => snapOf(await call('get', { path: ref.path })),
        set(ref, data, opts) { ops.push({ op: 'set', path: ref.path, data, merge: !!opts?.merge }); return tx },
        update(ref, data) { ops.push({ op: 'update', path: ref.path, data }); return tx },
        delete(ref) { ops.push({ op: 'delete', path: ref.path }); return tx },
      }
      const out = await fn(tx)
      if (ops.length) await call('commit', { ops })
      return out
    },
    onSnapshot(target, cb, onErr) {
      const id = 'l' + (++lid) + Math.random().toString(36).slice(2, 6)
      const t = target.type === 'doc' ? { type: 'doc', path: target.path } : { type: 'query', path: target.path, cons: target.cons || [] }
      const deliver = (v) => { try { cb(t.type === 'doc' ? snapOf(v) : qsOf(v)) } catch (e) { console.error(e) } }
      cbs.set(id, deliver)
      call('listen', { lid: id, target: t }).then(deliver).catch((e) => onErr?.(e))
      return () => { cbs.delete(id); call('unlisten', { lid: id }).catch(() => {}) }
    },
  }
  window.__fsForTests = { app: {}, auth: { currentUser: null }, db, authMod: {}, fsMod }
})()`
