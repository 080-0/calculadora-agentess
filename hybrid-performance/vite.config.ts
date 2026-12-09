import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// identificação da versão exibida em Perfil › App (data/hora de Brasília + commit)
const BUILD = `${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}${process.env.GITHUB_SHA ? ' · ' + process.env.GITHUB_SHA.slice(0, 7) : ''}`;

export default defineConfig({
  base: './',
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.svg'],
      manifest: {
        name: 'Hybrid Performance',
        short_name: 'Hybrid',
        description: 'Musculação, corrida, ciclismo, nutrição, saúde intestinal e evolução física.',
        lang: 'pt-BR',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b0b0c',
        theme_color: '#0b0b0c',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // miniaturas dos exercícios (~1,2 MB) ficam no pré-cache: aparecem offline desde a 1ª abertura
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}', 'exercises/*-t.webp'],
        runtimeCaching: [
          {
            // imagens ampliadas (posições do movimento): baixadas uma vez e servidas do cache depois
            urlPattern: ({ url }) => url.pathname.includes('/exercises/') && url.pathname.endsWith('.webp'),
            handler: 'CacheFirst',
            options: { cacheName: 'exercise-images', expiration: { maxEntries: 1000, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'] },
} as any);
