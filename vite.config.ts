import { defineConfig } from 'vite'

// One page: index.html is the menu and the game (src/main.ts). game.html only redirects old links to it
// and preview.html is a dev tool; both are served by the dev server but left out of the build.
// Normal build: GitHub Pages serves the site from /<repo-name>/, so asset URLs need that prefix.
// Poki build (`npm run build:poki`, mode "poki"): relative URLs, output in dist-poki/ (zip its contents for Poki).
export default defineConfig(({ mode }) => ({
  base: mode === 'poki' ? './' : '/Color-Tiles/',
  build: {
    outDir: mode === 'poki' ? 'dist-poki' : 'dist',
    rollupOptions: {
      input: { main: 'index.html' },
    },
  },
}))
