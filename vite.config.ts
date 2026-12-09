import { defineConfig } from 'vite'

// One page: index.html is the menu and the game (src/main.ts). game.html only redirects old links to it
// and preview.html is a dev tool; both are served by the dev server but left out of the build.
// Normal build: GitHub Pages serves the site from /<repo-name>/, so asset URLs need that prefix.
// CrazyGames build (`npm run build:crazygames`, mode "crazygames"): relative URLs only (a CrazyGames rule: the files
// sit on their CDN), output in dist-crazygames/ (zip its contents and upload it in the Developer Portal).
// The GitHub Pages workflow deploys this build too, so the friends' test copy is the release game.
export default defineConfig(({ mode }) => ({
  base: mode === 'crazygames' ? './' : '/Color-Tiles/',
  build: {
    outDir: mode === 'crazygames' ? 'dist-crazygames' : 'dist',
    rollupOptions: {
      input: { main: 'index.html' },
    },
  },
}))
