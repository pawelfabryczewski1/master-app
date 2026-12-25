/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type HtmlTagDescriptor } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import { appConfig } from './src/app/config.ts';
import { SPLASH_CSS, bootScript, splashMarkup } from './src/core/launch/splashHtml.ts';
import { LAUNCH_SCREENS } from './src/core/launch/screens.ts';
import { THEMES } from './src/core/theme/themes.ts';

// BASE_PATH lets the same build run at / (local) or /master-app/ (GitHub Pages).
const base = process.env.BASE_PATH ?? '/';
const background = THEMES.find((x) => x.id === appConfig.defaultTheme)!.tokens.bg;
const commit = () => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const version = [pkg.version, (process.env.GITHUB_SHA ?? '').slice(0, 7) || commit()].filter(Boolean).join(' · ');
/** Names of stored files start with the app's id, because apps on one address share that storage. */
const cache = (name: string) => `${appConfig.id}-${name}`;
const kept = { statuses: [0, 200] };

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    {
      // Name, theme colours and splash inline in index.html, so they are there with the very first frame.
      name: 'launch',
      transformIndexHtml: (_html, ctx): HtmlTagDescriptor[] => (ctx.path.startsWith('/tv/') ? [] : [
        { tag: 'title', children: appConfig.name, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'description', content: appConfig.description }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'theme-color', content: background }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: appConfig.name }, injectTo: 'head' },
        ...LAUNCH_SCREENS.map(([w, h, r]): HtmlTagDescriptor => ({
          tag: 'link', injectTo: 'head', attrs: {
            rel: 'apple-touch-startup-image', href: `${base}splash/launch-${w * r}x${h * r}.png`,
            media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
          },
        })),
        { tag: 'style', children: `html{background:${background}}${SPLASH_CSS}`, injectTo: 'head' },
        { tag: 'script', children: bootScript(appConfig), injectTo: 'head' },
        { tag: 'div', attrs: { 'data-splash-host': '' }, children: splashMarkup(appConfig), injectTo: 'body-prepend' },
      ]),
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        id: base,
        name: appConfig.name,
        short_name: appConfig.name,
        description: appConfig.description,
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: background,
        theme_color: background,
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        cacheId: appConfig.id,
        globPatterns: ['**/*.{js,css,html,svg,png,mp3,wav,json,woff2}'],
        // iPhone reads launch screens when the app is added to the home screen. The TV page needs the network.
        globIgnores: ['splash/**', 'media/**', 'tv/**'],
        runtimeCaching: [{
          // Body tracking, about 20 MB: kept the first time it is used, then it works offline.
          urlPattern: /\.(?:wasm|task|tflite)$/,
          handler: 'CacheFirst',
          options: { cacheName: cache('vision'), cacheableResponse: kept, expiration: { maxEntries: 4 } },
        }, {
          urlPattern: /\/intro\/.*\.(?:webm|mp4|jpg|webp)$/,
          handler: 'CacheFirst',
          options: { cacheName: cache('intro'), rangeRequests: true, cacheableResponse: kept, expiration: { maxEntries: 6 } },
        }, {
          // Pictures and videos of modules (public/media/): kept the first time they are shown, then offline too.
          urlPattern: /\/media\/.*\.(?:mp4|webm|webp|jpg|png)$/,
          handler: 'CacheFirst',
          options: { cacheName: cache('media'), rangeRequests: true, cacheableResponse: kept, expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 180 } },
        }],
        navigateFallback: `${base}index.html`,
        // The TV page is a page of its own (vite.tv.config.ts).
        navigateFallbackDenylist: [/\/tv\//],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
  },
});
