import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Nombre del repo en GitHub Pages: la app vive en https://<usuario>.github.io/app-recompensas/
// Ese origen es compartido con AppGym, así que el SW y el manifest quedan limitados a esta ruta.
const BASE = '/app-recompensas/';

export default defineConfig({
  base: BASE,
  build: {
    // Las fuentes se sirven como archivos propios, nunca inline ni desde CDN.
    assetsInlineLimit: 0,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // se registra a mano en src/main.js con scope explícito
      scope: BASE,
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        id: BASE,
        name: 'Quest Coins — Recompensas',
        short_name: 'QuestCoins',
        description: 'Hábitos que pagan monedas. Gustos que se ganan.',
        lang: 'es',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#000000',
        theme_color: '#1d2b53',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        cacheId: 'recompensas', // => cachés "recompensas-precache-…", no pisa las de AppGym
        globPatterns: ['**/*.{js,css,html,woff2,woff,png,webmanifest}'],
        cleanupOutdatedCaches: true,
        navigateFallback: `${BASE}index.html`,
        runtimeCaching: [], // nada de red en runtime
      },
    }),
  ],
});
