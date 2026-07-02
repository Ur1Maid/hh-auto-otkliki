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
  plugins: [
    {
      // ТОЛЬКО dev-server (apply: 'serve' — в сборку dist не попадает): строгий CSP
      // (`default-src 'none'` без connect-src) блокирует HMR-websocket Vite. Добавляем
      // connect-src на сам loopback dev-server; прод-CSP остаётся byte-в-byte строгим.
      name: 'hh-dev-csp-connect',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace(
          "default-src 'none';",
          "default-src 'none'; connect-src ws://127.0.0.1:5173 http://127.0.0.1:5173;",
        );
      },
    },
  ],
});
