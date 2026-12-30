// App Check (2026-12-25): the game shows Firebase a pass that says "this is
// the real Tazbot.io page", made by Google's reCAPTCHA (invisible, nobody has to
// click anything). Only WATCHING for now: Firebase counts who comes with a
// pass and who doesn't, and turns nobody away.
//
// Off until APP_CHECK_KEY is filled in. To switch it on:
// 1. Google Cloud (project gayz-aa69c) -> reCAPTCHA -> a Website key for
//    gayz.vercel.app, no checkbox challenge.
// 2. Firebase -> App Check -> register the web app with that key, tokens
//    good for 7 days (10,000 free checks a month).
// 3. The key below (it's public, like FIREBASE_CONFIG), and a line about
//    reCAPTCHA in the Privacy Policy, with Google's own privacy + terms links.
//
// Before ever turning "enforce" on in Firebase: players whose ad blocker or
// country stops Google's script have no pass and would lose chat, saves and
// friends. And the pass would have to be ready before the first read, not
// after it as here.
const APP_CHECK_KEY = ''
const HOST = 'gayz.vercel.app'
const SCRIPT = 'https://www.google.com/recaptcha/enterprise.js?render=explicit'
const LOAD_MS = 15000

// Firebase's own loader waits forever when the script is blocked, and every
// read and write waits with it. So the script comes first, on the side, and
// Firebase only hears about it once it's really there.
function loadScript(src) {
  return new Promise((resolve) => {
    const el = document.createElement('script')
    const timer = setTimeout(() => resolve(false), LOAD_MS)
    const done = (ok) => { clearTimeout(timer); resolve(ok) }
    el.onload = () => done(!!window.grecaptcha?.enterprise)
    el.onerror = () => done(false)
    el.async = true
    el.src = src
    document.head.appendChild(el)
  })
}

// Never waited for (CloudSync.ensureApp). -> did it start?
export async function startAppCheck(app, { key = APP_CHECK_KEY, host = location.hostname, src = SCRIPT } = {}) {
  if (!key || host !== HOST) return false
  try {
    if (!(await loadScript(src))) return false
    const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check')
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(key), isTokenAutoRefreshEnabled: true })
    return true
  } catch {
    return false // the game works the same without it
  }
}
