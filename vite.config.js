import { execSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import legacy from '@vitejs/plugin-legacy'

// Build version/hash for Credits (see _buildVersionLine) - short commit
// hash + build date, both computed once at build time. Falls back to
// 'dev' if git isn't available (e.g. a source zip with no .git folder)
// rather than failing the whole build over a Credits nicety.
function gitShortHash() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'dev'
  }
}

const buildHash = gitShortHash()

// Update-available check (see Game.js's _checkForUpdate) - deliberately
// NOT the git hash above: confirmed via a real production deploy that
// `vercel --prod`'s upload doesn't carry .git along (gitShortHash() falls
// back to the literal string 'dev' there), which would make __BUILD_HASH__
// 'dev' on every single deploy - permanently indistinguishable from any
// other deploy. A build timestamp has no dependency on git at all and is
// trivially unique every time `vite build` actually runs, which is exactly
// the property this check needs (it only cares "is this a different build
// than what's currently loaded," not anything about the repo). Baked into
// __BUILD_ID__ below and mirrored into version.json - one value computed
// once, used both places, so they can never drift apart.
const buildId = Date.now()

// Emitted via writeBundle (after Vite/Rollup finishes writing dist/)
// rather than a static public/ file, since public/ files are copied
// as-is and can't contain a value that changes every build.
function writeVersionFilePlugin() {
  return {
    name: 'write-version-file',
    writeBundle(options) {
      writeFileSync(join(options.dir, 'version.json'), JSON.stringify({ id: buildId }))
    },
  }
}

// Playing with no internet (2026-10-17): writes dist/sw.js from src/sw.js
// with this build's id and the list of every file the game can need, so the
// service worker can keep them all on the device after one online visit.
// Left out: the old-browser (legacy) bundles and files nothing loads.
// images/month-*: the eleven Monthly theme pictures (~450 KB each) aren't
// pre-saved for offline - only the month's own one is ever shown, and it's
// saved the first time it loads like any other file.
const SW_SKIP = [/^images\/month-/, /-legacy[-.]/, /^benchmark\.html$/, /^version\.json$/, /^undo\.json$/, /^sw\.js$/, /\.(txt|map)$/, /(^|\/)LICENSE/]
// Design a Skin (public/skin-designer/index.html, its own page) imports
// three.js through an import map - from the game itself rather than a CDN,
// so it works offline: these files are copied from node_modules into
// dist/skin-designer/three/ (and served from there by the dev server).
const DESIGNER_THREE = {
  'three.module.min.js': 'node_modules/three/build/three.module.min.js',
  'three.core.min.js': 'node_modules/three/build/three.core.min.js',
  'OrbitControls.js': 'node_modules/three/examples/jsm/controls/OrbitControls.js',
}
// Files the designer shares with the game: written once in src/game, served
// to both as they are (they import nothing).
const DESIGNER_SHARED = { 'doll-clothes.js': 'src/game/DollClothes.js' }
function serviceWorkerPlugin() {
  let outDir = 'dist'
  return {
    name: 'offline-service-worker',
    configResolved(config) {
      outDir = config.build.outDir
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/^\/skin-designer\/(three|shared)\/([\w.-]+)(?:\?.*)?$/)
        const from = m && (m[1] === 'three' ? DESIGNER_THREE : DESIGNER_SHARED)[m[2]]
        if (!from) return next()
        res.setHeader('Content-Type', 'text/javascript')
        res.end(readFileSync(from))
      })
    },
    closeBundle() {
      mkdirSync(join(outDir, 'skin-designer', 'three'), { recursive: true })
      for (const [name, from] of Object.entries(DESIGNER_THREE)) copyFileSync(from, join(outDir, 'skin-designer', 'three', name))
      mkdirSync(join(outDir, 'skin-designer', 'shared'), { recursive: true })
      for (const [name, from] of Object.entries(DESIGNER_SHARED)) copyFileSync(from, join(outDir, 'skin-designer', 'shared', name))
      const files = []
      const walk = (dir) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name)
          if (statSync(full).isDirectory()) walk(full)
          else files.push(relative(outDir, full).split(sep).join('/'))
        }
      }
      walk(outDir)
      const urls = files.filter((f) => !SW_SKIP.some((re) => re.test(f))).map((f) => '/' + f)
      urls.push('/')
      const build = JSON.stringify({ version: String(buildId), files: urls.sort() })
      const src = readFileSync('src/sw.js', 'utf8').replace(/\/\* build \*\/ \{[^\n]*\}/, () => build)
      writeFileSync(join(outDir, 'sw.js'), src)
    },
  }
}

export default {
  // Real report (2026-09-26): on an old Chromebook/phone, the main bundle
  // (<script type="module">, plus real optional-chaining/nullish-coalescing
  // syntax throughout Game.js) never ran at all - a browser too old for ES
  // modules just silently skips that script tag per spec, so the menu
  // painted (plain HTML/CSS) but nothing worked. This plugin builds a
  // SECOND, more-compatible bundle (transpiled + polyfilled) alongside the
  // normal one, loaded via a <script nomodule> fallback the modern browser
  // ignores - doesn't touch any game logic, purely a build-output change.
  plugins: [writeVersionFilePlugin(), legacy(), serviceWorkerPlugin()],
  // Every picture on the homepage's first screen (src/menu-art: the
  // background photo, logo, button plates, PLAY plate, settings gear,
  // profile plate) is inlined into the stylesheet as data, so it is
  // there in the very first frame - the stylesheet has to load before
  // anything paints at all. As separate files they arrived a moment after
  // the page had already painted, so every refresh showed bare text first
  // and then swapped the pictures in (2026-10-09). Keep these files small
  // (they all load with the stylesheet); other pictures stay in public/.
  build: {
    assetsInlineLimit: (file) => (file.includes('/src/menu-art/') ? true : undefined),
  },
  define: {
    __BUILD_HASH__: JSON.stringify(buildHash),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __BUILD_ID__: JSON.stringify(buildId),
    // The test site (src/game/TestSite.js): only the `test` branch's build.
    __TEST_SITE__: JSON.stringify(process.env.GAYZ_TEST_SITE === '1' || (process.env.VERCEL_ENV !== 'production' && process.env.VERCEL_GIT_COMMIT_REF === 'test')),
  },
}
