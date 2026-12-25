/// <reference types="vitest" />
import { fileURLToPath, URL } from 'node:url';

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import svgLoader from 'vite-svg-loader';
import vueJsx from '@vitejs/plugin-vue-jsx';
import mdx from '@mdx-js/rollup';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig((config) => {
  return {
    plugins: [
      vue({ isProduction: config.mode === 'production' }),
      svgLoader(),
      mdx({
        jsx: true,
      }),
      // 2. Process the compiled JSX using the Vue JSX runtime
      vueJsx({
        include: [/\.[jt]sx$/, /\.mdx?$/],
      }),
      VitePWA({
        // custom service worker (src/sw.ts) so we can handle push events
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        // registered from src/registerServiceWorker.ts
        injectRegister: false,
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        manifest: {
          name: 'zug',
          short_name: 'zug',
          description: 'Sumo meets chess',
          // same as the id browsers derived from start_url before, so existing installs keep their identity
          id: '/',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          // ask Chromium to open in-scope links (e.g. match links in digest emails) in the installed app
          handle_links: 'preferred',
          // reuse an open app window instead of stacking a new one per link
          launch_handler: { client_mode: ['navigate-existing', 'auto'] },
          theme_color: '#f28d67',
          background_color: '#ffffff',
          icons: [
            {
              src: '/android-chrome-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/android-chrome-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      // external (not inline) so the dev bundle stays under the SW precache size limit
      sourcemap: config.mode === 'development',
      rollupOptions: {
        external: ['react'],
      },
    },
    define: {
      __VUE_PROD_DEVTOOLS__: config.mode === 'development',
    },
    // fixes local dev, vite trying to bundle react from boardgame.io
    optimizeDeps: {
      exclude: ['react'],
    },
    test: {
      setupFiles: [
        fileURLToPath(new URL('./src/test-setup.ts', import.meta.url)),
      ],
    },
  };
});
