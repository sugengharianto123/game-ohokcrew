import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  base: '/game-ohokcrew/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/game-ohokcrew/',
        name: 'Rolikuran',
        short_name: 'Rolikuran',
        description:
          'Rolikuran — game kartu 21 untuk nongkrong. Satu HP di tengah meja, tanpa perlu mengetik.',
        lang: 'id',
        start_url: '/game-ohokcrew/',
        scope: '/game-ohokcrew/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0a2622',
        theme_color: '#0a2622',
        categories: ['games', 'entertainment'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
