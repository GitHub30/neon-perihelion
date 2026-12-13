import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    minify: 'esbuild',
    cssMinify: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('webgpuRenderer')) return 'webgpu-renderer';
          if (id.includes('webgl2Renderer')) return 'webgl2-renderer';
          if (id.includes('i18n/locales/ja')) return 'locale-ja';
          if (id.includes('i18n/locales/zh')) return 'locale-zh';
          if (id.includes('i18n/locales/ko')) return 'locale-ko';
          if (id.includes('i18n/locales/vi')) return 'locale-vi';
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
