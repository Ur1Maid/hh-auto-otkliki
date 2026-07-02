import { defineConfig } from 'vite';

// Сборка рендерера Electron-панели (src/ui) в статические файлы src/ui/dist/,
// которые прод грузит офлайн через loadFile (CSP script-src 'self', без CDN).
export default defineConfig({
  root: 'src/ui',
  // Относительные пути ассетов — обязательны для file:// (loadFile).
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Единственная среда исполнения — Chromium из Electron 43 (>=140);
    // консервативный floor, транспиляция под старые браузеры не нужна.
    target: 'chrome140',
  },
  // JSX без плагинов/бабеля: esbuild transform с automatic runtime Preact.
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: 'preact',
  },
  server: {
    // Dev-server (только под HH_UI_DEV=1, см. M22.3) — строго loopback.
    host: '127.0.0.1',
  },
});
