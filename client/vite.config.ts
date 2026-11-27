import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

import { resolve } from 'node:path'

export default defineConfig({
  // two pages: the app, and the isolated code sandbox loaded in a sandboxed iframe
  build: { rollupOptions: { input: { main: resolve(__dirname, 'index.html'), sandbox: resolve(__dirname, 'sandbox.html') } } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Life OS',
        short_name: 'Life OS',
        description: 'Career roadmap, gym, diet and daily schedule tracker',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        importScripts: ['/push-sw.js'],
        globIgnores: ['**/typescript-*.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/sandbox/],
        runtimeCaching: [
          {
            // Saved roadmaps/plans/logs stay readable offline
            urlPattern: /\/api\//,
            method: 'GET',
            handler: 'NetworkFirst',
            options: { cacheName: 'api-cache', networkTimeoutSeconds: 4, expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
        ],
      },
    }),
  ],
  server: { proxy: { '/api': 'http://localhost:4000' } },
})
