import { defineConfig, type UserConfig } from 'vite';
import { singleFile } from './tools/build/single-plugin.mjs';

export default defineConfig(({ mode }): UserConfig => {
  const single = mode === 'single';
  return {
    base: './',
    cacheDir: process.env.HEARTH_CACHE || 'node_modules/.vite',
    build: {
      target: 'es2022',
      outDir: single ? 'dist-single' : 'dist',
      // `assets/` is reserved for public/assets, which is addressed by path at runtime.
      assetsDir: 'app',
      assetsInlineLimit: single ? Number.MAX_SAFE_INTEGER : 0,
      chunkSizeWarningLimit: 4000,
      copyPublicDir: !single,
      modulePreload: { polyfill: false },
      rollupOptions: {
        output: {
          // Some hosts don't know .mjs and serve it with a MIME type that module workers reject.
          assetFileNames: a => `app/[name]-[hash]${a.names[0]?.endsWith('.mjs') ? '.js' : '[extname]'}`,
          ...(single ? { inlineDynamicImports: true } : {}),
        },
      },
    },
    worker: { format: single ? 'iife' : 'es' },
    plugins: single ? [singleFile()] : [],
  };
});
