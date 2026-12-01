import { defineConfig } from 'vite'

// host: true lets your phone open the dev server over Wi-Fi
export default defineConfig({
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2020',
  },
})
