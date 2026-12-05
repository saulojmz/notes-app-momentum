import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import path from 'path';

const csp =
  "default-src 'self' stash:; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' stash: data: blob:; media-src 'self' stash:; font-src 'self'; connect-src 'self' stash:";

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    {
      name: 'stash-csp',
      transformIndexHtml(html) {
        // The dev server needs Vite's inline preamble; the packaged app gets a strict policy.
        if (command !== 'build') return html;
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
      },
    },
    electron([
      {
        entry: 'electron/main.ts',
        onstart(options) {
          delete process.env.ELECTRON_RUN_AS_NODE;
          options.startup();
        },
        vite: { build: { outDir: 'dist-electron', rollupOptions: { external: ['electron'] } } },
      },
      {
        entry: 'electron/preload.ts',
        onstart(options) {
          options.reload();
        },
        vite: { build: { outDir: 'dist-electron', rollupOptions: { external: ['electron'] } } },
      },
      {
        entry: 'electron/capture-preload.ts',
        vite: { build: { outDir: 'dist-electron', rollupOptions: { external: ['electron'] } } },
      },
    ]),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src'), '@shared': path.resolve(__dirname, './shared') },
  },
  base: './',
  build: { rollupOptions: { input: { main: path.resolve(__dirname, 'index.html'), capture: path.resolve(__dirname, 'capture.html') } } },
  server: { port: 5173 },
}));
