import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  // Relative paths · the same build works on GitHub Pages (/rangla/) and inside the Android and iPhone apps
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    // Lets your phone open the dev server over Wi-Fi
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2020',
  },
  plugins: [
    // version.json · a tiny file the game checks to notice a newer version, never cached by the offline helper
    {
      name: 'rangla-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: pkg.version }) })
      },
    },
    // Makes the website installable (Add to Home Screen) and playable offline against bots
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'fonts/*.woff2'],
      manifest: {
        id: './',
        name: 'Rangla',
        short_name: 'Rangla',
        description: 'A colourful card game for friends · no ads, no tracking',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#EFEBE3',
        theme_color: '#17152B',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Take over as soon as a new version downloads, instead of waiting for every tab to close · iPhones rarely close tabs
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
})
