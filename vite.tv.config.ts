import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The page a TV opens at …/tv/. Built apart from the app, because browsers in TVs are often years
 * old: older syntax, plain CSS and none of the app's own code. Runs after the app's build and adds to dist/.
 */
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    copyPublicDir: false,
    assetsDir: 'tv/assets',
    target: 'chrome69',
    cssTarget: 'chrome69',
    rollupOptions: { input: 'tv/index.html' },
  },
});
