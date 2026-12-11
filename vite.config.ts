import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CRAZYGAMES_SDK_URL, wantsCrazyGamesSdk } from './src/platform/sdkConfig.ts'

// Rapier's physics engine (WebAssembly) as its own file instead of base64 text inside the game file (W2H).
// @dimforge/rapier3d-compat ships its .wasm twice: inlined as base64 in dist/rapier.mjs (what init() uses) and as
// dist/rapier_wasm3d_bg.wasm. This swaps the inlined copy for a URL to that file, so the browser downloads 0.4 MB
// less (gzip), compiles it while it downloads (WebAssembly.instantiateStreaming, in Rapier's own loader) and caches it
// apart from the game file. Same package version, same JS, same WASM bytes (checked below on every build and dev
// start), so the physics is unchanged. Unity comparison: moving a big asset out of the main bundle into its own file.
// If a Rapier update changes the code this looks for, the build stops with an error instead of shipping it inlined.
const RAPIER_WASM = 'rapier_wasm3d_bg.wasm'
function rapierWasmFile(): Plugin {
  return {
    name: 'rapier-wasm-file',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]@dimforge[\\/]rapier3d-compat[\\/]dist[\\/]rapier\.mjs$/.test(id.split('?')[0])) return null
      const m = /\b[A-Za-z_$][\w$]*\.toByteArray\("([A-Za-z0-9+/=]{100000,})"\)\.buffer/.exec(code)
      if (!m || code.indexOf('.toByteArray("', m.index + m[0].length) !== -1)
        this.error('rapier-wasm-file: the inlined WASM was not found (Rapier updated?): update vite.config.ts')
      const file = join(dirname(id.split('?')[0]), RAPIER_WASM)
      if (!Buffer.from(m[1], 'base64').equals(readFileSync(file)))
        this.error(`rapier-wasm-file: ${RAPIER_WASM} differs from the WASM inlined in rapier.mjs`)
      // init() passes this to Rapier's loader as module_or_path: a URL string, which it fetches
      return {
        code: `import __rapierWasmUrl from "./${RAPIER_WASM}?url";\n` +
          code.slice(0, m.index) + '__rapierWasmUrl' + code.slice(m.index + m[0].length),
        map: null,
      }
    },
  }
}

// Start the big downloads with the page (W2H): index.html asks for the physics .wasm (and, in builds that use it, the
// CrazyGames SDK script) right away, in parallel with the game file, instead of after the game file has run.
// The game still loads them itself as before (Rapier's init(), crazygames.ts); the browser hands it the preloaded copy.
// Builds only: the dev server has no hashed file names, and the dev server's ?sdk=crazygames is decided at run time.
function earlyDownloads(mode: string): Plugin {
  let base = '/'
  return {
    name: 'early-downloads',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const wasm = Object.values(ctx.bundle ?? {}).find((f) => f.type === 'asset' && f.fileName.endsWith('.wasm') && f.fileName.includes('rapier'))
        if (!wasm) throw new Error('early-downloads: the Rapier .wasm is not in the build (see rapierWasmFile)')
        const url = (file: string) => (base === './' || base === '' ? './' : base) + file
        // as="fetch" + crossorigin: matches Rapier's fetch() of the same URL, so it is downloaded once
        const tags: HtmlTagDescriptor[] = [
          { tag: 'link', attrs: { rel: 'preload', href: url(wasm.fileName), as: 'fetch', type: 'application/wasm', crossorigin: '' }, injectTo: 'head' },
        ]
        // The SDK: only where initPlatform() will load it too, which depends on the address (CrazyGames, localhost),
        // so a tiny inline script runs the same function (src/platform/sdkConfig.ts, copied in as text) and adds the
        // preload. GitHub Pages: nothing is preloaded.
        const pick = `(${wantsCrazyGamesSdk.toString()})(${mode === 'crazygames'}, location.hostname, location.search)`
        const add = `var l=document.createElement("link");l.rel="preload";l.as="script";l.href=${JSON.stringify(CRAZYGAMES_SDK_URL)};document.head.appendChild(l)`
        tags.push({ tag: 'script', children: `try{if(${pick}){${add}}}catch(e){}`, injectTo: 'head' })
        return tags
      },
    },
  }
}

// One page: index.html is the menu and the game (src/main.ts). game.html only redirects old links to it
// and preview.html is a dev tool; both are served by the dev server but left out of the build.
// Normal build: GitHub Pages serves the site from /<repo-name>/, so asset URLs need that prefix.
// CrazyGames build (`npm run build:crazygames`, mode "crazygames"): relative URLs only (a CrazyGames rule: the files
// sit on their CDN), output in dist-crazygames/ (zip its contents and upload it in the Developer Portal).
// The GitHub Pages workflow deploys this build too, so the friends' test copy is the release game.
export default defineConfig(({ mode }) => ({
  base: mode === 'crazygames' ? './' : '/Color-Tiles/',
  plugins: [rapierWasmFile(), earlyDownloads(mode)],
  // Rapier is not pre-bundled on the dev server, so the plugin above runs there too (dev loads the same .wasm file)
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
  build: {
    outDir: mode === 'crazygames' ? 'dist-crazygames' : 'dist',
    rollupOptions: {
      input: { main: 'index.html' },
    },
  },
}))
