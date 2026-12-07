// Hello Collector (2026-12-07, Sixteenth idea list #4: "people in each
// country greet you in the local language; word book fills up;
// achievement").
//
// World Map mode only. In a country (CountryFacts.js knows its languages)
// a local person turns up NEAR..FAR blocks from you, a "Say hi!" tag over
// their head. Walk up to them (GREET_R) and they say hello in one of that
// country's languages (a new one first, when there is one), in a small
// card. Each new word goes in the word book (the passport book's last
// row), pays HELLO_COINS, and POLYGLOT_AT different words unlock Polyglot.
// After a greeting the next person comes EVERY_S later, once you've walked
// on. Words are kept on this device (KEY, written only when one is added).
//
// Greetings are the everyday "hello" of each language, simplified (some
// languages have several; one is picked). Non-Latin ones carry how to say
// them in Latin letters.
import { t } from './i18n.js'
import { countryInfo } from './CountryFacts.js'
import { makePerson, disposePerson } from './NpcPeople.js'

const KEY = 'gayz-hello-words-v1'
export const HELLO_COINS = 5
export const POLYGLOT_AT = 20
export const NEAR = 10
export const FAR = 22
export const GREET_R = 4
// The person leaves once you're this far away (or in another country).
const MOVE_AT = 70
// Seconds before the first person, and between one greeting and the next.
const FIRST_S = 6
const EVERY_S = 60
const CHECK_S = 1.5
const CARD_MS = 12000

// language code (cfLang_<code>) -> [hello, how to say it (non-Latin only)]
export const HELLO = {
  en: ['Hello'],
  fj: ['Bula'],
  hi: ['नमस्ते', 'namaste'],
  sw: ['Jambo'],
  fr: ['Bonjour'],
  kk: ['Сәлем', 'sälem'],
  ru: ['Привет', 'privet'],
  uz: ['Salom'],
  tpi: ['Gude'],
  id: ['Halo'],
  es: ['Hola'],
  so: ['Iska warran'],
  ar: ['مرحبا', 'marhaba'],
  ht: ['Bonjou'],
  no: ['Hei'],
  kl: ['Aluu'],
  da: ['Hej'],
  tet: ['Bondia'],
  pt: ['Olá'],
  zu: ['Sawubona'],
  xh: ['Molo'],
  st: ['Lumela'],
  qu: ['Allillanchu'],
  ay: ['Kamisaki'],
  nl: ['Hallo'],
  sn: ['Mhoro'],
  tn: ['Dumela'],
  bm: ['I ni ce'],
  ha: ['Sannu'],
  yo: ['Bawo'],
  sg: ['Balao'],
  ny: ['Moni'],
  ss: ['Sawubona'],
  rn: ['Amahoro'],
  he: ['שלום', 'shalom'],
  mg: ['Manao ahoana'],
  ber: ['ⴰⵣⵓⵍ', 'azul'],
  ku: ['Silav'],
  bi: ['Halo'],
  km: ['សួស្តី', 'suosdei'],
  th: ['สวัสดี', 'sawasdee'],
  lo: ['ສະບາຍດີ', 'sabaidee'],
  my: ['မင်္ဂလာပါ', 'mingalaba'],
  vi: ['Xin chào'],
  ko: ['안녕하세요', 'annyeonghaseyo'],
  mn: ['Сайн байна уу', 'sain baina uu'],
  bn: ['নমস্কার', 'nomoskar'],
  dz: ['ཀུ་ཟུ་ཟང་པོ', 'kuzuzangpo'],
  ne: ['नमस्ते', 'namaste'],
  ur: ['السلام علیکم', 'assalam o alaikum'],
  ps: ['سلام', 'salaam'],
  fa: ['سلام', 'salaam'],
  tg: ['Салом', 'salom'],
  ky: ['Салам', 'salam'],
  tk: ['Salam'],
  hy: ['Բարեւ', 'barev'],
  sv: ['Hej'],
  be: ['Прывітанне', 'pryvitannie'],
  uk: ['Привіт', 'pryvit'],
  pl: ['Cześć'],
  de: ['Hallo'],
  hu: ['Szia'],
  ro: ['Salut'],
  lt: ['Labas'],
  lv: ['Sveiki'],
  et: ['Tere'],
  bg: ['Здравей', 'zdravei'],
  el: ['Γεια σου', 'yia sou'],
  tr: ['Merhaba'],
  sq: ['Përshëndetje'],
  hr: ['Bok'],
  it: ['Ciao'],
  lb: ['Moien'],
  ga: ['Dia duit'],
  mi: ['Kia ora'],
  si: ['ආයුබෝවන්', 'ayubowan'],
  ta: ['வணக்கம்', 'vanakkam'],
  zh: ['你好', 'nǐ hǎo'],
  is: ['Halló'],
  az: ['Salam'],
  ka: ['გამარჯობა', 'gamarjoba'],
  tl: ['Kumusta'],
  ms: ['Apa khabar'],
  sl: ['Živjo'],
  fi: ['Hei'],
  sk: ['Ahoj'],
  cs: ['Ahoj'],
  ti: ['ሰላም', 'selam'],
  ja: ['こんにちは', 'konnichiwa'],
  gn: ["Mba'éichapa"],
  am: ['ሰላም', 'selam'],
  rw: ['Muraho'],
  bs: ['Zdravo'],
  sr: ['Здраво', 'zdravo'],
  mk: ['Здраво', 'zdravo'],
  cnr: ['Zdravo'],
}
export const HELLO_LANGS = Object.keys(HELLO)

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// A country's languages that have a greeting.
export function helloLangs(country) {
  const c = countryInfo(country)
  return c ? c.langs.filter((l) => HELLO[l]) : []
}

class HelloCollectorBook {
  constructor() {
    this._words = null
    this.greeter = null // { x, y, z, country, lang, person, greeted }
    this._wait = FIRST_S
    this._check = 0
    this._cardTimer = 0
  }

  get words() {
    if (!this._words) {
      this._words = new Set()
      try {
        const raw = JSON.parse(localStorage.getItem(KEY) || '[]')
        if (Array.isArray(raw)) for (const l of raw) if (typeof l === 'string' && HELLO[l]) this._words.add(l)
      } catch {
        // Unreadable: start fresh (only the word book is lost).
      }
    }
    return this._words
  }

  get total() {
    return HELLO_LANGS.length
  }

  // Adds `lang`. -> true the first time: coins (survival) + Polyglot check.
  collect(lang, survival, game) {
    if (!HELLO[lang] || this.words.has(lang)) return false
    this.words.add(lang)
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.words]))
    } catch {
      // Storage full or blocked: it still counts for now.
    }
    if (survival?.active) {
      survival._earn?.(HELLO_COINS)
      survival._renderHud?.()
    }
    if (this.words.size >= POLYGLOT_AT) game?.achievements?.unlock('polyglot')
    return true
  }

  // Which language this country's next person speaks: a new one first.
  pickLang(country) {
    const langs = helloLangs(country)
    if (!langs.length) return null
    const fresh = langs.filter((l) => !this.words.has(l))
    const from = fresh.length ? fresh : langs
    return from[Math.floor(Math.random() * from.length)]
  }

  // Each frame in World Map mode (BuildTryMode._worldTravel), after the
  // spawn is picked. me: the body's spot (blocks); country: where it is.
  update(s, me, country, dt, game) {
    if (!s?.active || s.dead) {
      this.clear()
      return
    }
    this._wait -= dt
    const G = this.greeter
    if (G) {
      const d = Math.hypot(me.x - G.x, me.z - G.z)
      // Walked off (or the next one is due and you're past them): goes.
      if (d > MOVE_AT || G.country !== country || (G.greeted && this._wait <= 0 && d > NEAR)) {
        this.clear(false)
        if (!G.greeted) this._wait = Math.min(this._wait, FIRST_S)
        return
      }
      if (G.person.body) G.person.group.rotation.y = Math.atan2(me.x - G.x, me.z - G.z)
      // A happy hop just after saying hello.
      if (G.hop > 0) {
        G.hop = Math.max(0, G.hop - dt)
        G.person.group.position.y = (G.y + Math.abs(Math.sin(G.hop * 9)) * 0.5 * (G.hop / 1.2)) * s.B
      }
      if (!G.greeted && d < GREET_R && Math.abs(me.y - G.y) < 4) this.greet(s, game)
      return
    }
    this._check -= dt
    if (this._wait > 0 || this._check > 0 || !country) return
    this._check = CHECK_S
    const lang = this.pickLang(country)
    if (lang) this._place(s, me, country, lang)
  }

  // A spot on dry land near `me`, on the ground.
  _place(s, me, country, lang) {
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x = Math.floor(me.x + Math.cos(a) * d) + 0.5
      const z = Math.floor(me.z + Math.sin(a) * d) + 0.5
      if (s.camp?.inside?.(x, z, 3)) continue
      const y = s._groundUnder?.(x, me.y + 20, z)
      if (!Number.isFinite(y) || Math.abs(y - me.y) > 10) continue
      const under = s.bm.getBlockAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z))
      if (!under || under === 'water' || under === 'lava') continue
      if (s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z)) === 'water') continue
      const person = makePerson(s, { x, y, z }, t('helloTag'))
      this.greeter = { x, y, z, country, lang, person, greeted: false, hop: 0 }
      return true
    }
    return false
  }

  // They say hello: the card, and the word if it's new.
  greet(s, game) {
    const G = this.greeter
    if (!G || G.greeted) return false
    G.greeted = true
    G.hop = 1.2
    this._wait = EVERY_S
    const fresh = this.collect(G.lang, s, game)
    this.showCard(G.lang, { fresh, paid: !!s?.active, country: G.country })
    return fresh
  }

  // The card's inside (HTML).
  cardHtml(lang, { fresh = false, paid = false, country = '' } = {}) {
    const h = HELLO[lang]
    if (!h) return ''
    const say = h[1] ? `<span class="hc-say">${esc(t('helloSay', { say: h[1] }))}</span>` : ''
    const coins = fresh ? `<p class="hc-new">${esc(paid ? t('helloNewPaid', { n: HELLO_COINS }) : t('helloNew'))}</p>` : ''
    const who = country ? t('helloWho', { country }) : t('helloWhoAny')
    return `<span class="ls-tag">${esc(who)}</span><strong class="hc-word">${esc(h[0])}!</strong>${say}<p class="hc-means">${esc(t('helloMeans', { lang: t(`cfLang_${lang}`) }))}</p>${coins}<p class="ls-count">${esc(t('helloCount', { n: this.words.size, total: this.total }))}</p>`
  }

  showCard(lang, opts) {
    let el = document.getElementById('hello-card')
    if (!el) {
      el = document.createElement('div')
      el.id = 'hello-card'
      el.setAttribute('role', 'dialog')
      el.setAttribute('aria-live', 'polite')
      for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) this.hideCard()
      })
      document.body.appendChild(el)
    }
    el.innerHTML = `<button type="button" data-close="1" aria-label="${esc(t('helloClose'))}">✕</button>${this.cardHtml(lang, opts)}`
    el.classList.add('open')
    clearTimeout(this._cardTimer)
    this._cardTimer = setTimeout(() => this.hideCard(), CARD_MS)
  }

  hideCard() {
    clearTimeout(this._cardTimer)
    document.getElementById('hello-card')?.classList.remove('open')
  }

  // The person goes (hideCard false: the card stays up to finish reading).
  clear(hideCard = true) {
    if (this.greeter) disposePerson(this.greeter.person)
    this.greeter = null
    if (hideCard) this.hideCard()
  }

  // Leaving World Map mode.
  reset() {
    this.clear()
    this._wait = FIRST_S
    this._check = 0
  }

  // The passport book's "Hello words" row: every word collected.
  bookHtml() {
    const chips = [...this.words].map((l) => `<span class="ls-chip hc-chip" title="${esc(t(`cfLang_${l}`))}">${esc(HELLO[l][0])} <small>${esc(t(`cfLang_${l}`))}</small></span>`).join('')
    return `<div class="passport-landmarks passport-hello"><b>${esc(t('helloBookTitle', { n: this.words.size, total: this.total }))}</b>${chips ? `<div class="ls-chips">${chips}</div>` : `<small>${esc(t('helloBookEmpty'))}</small>`}</div>`
  }
}

export const helloCollector = new HelloCollectorBook()
