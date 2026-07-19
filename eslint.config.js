// ESLint flat config — минимальный, под ESM/Node 20 стиль этого репо.
// Линтит src/** и test/**. Vite + Preact renderer в src/ui/src/** получает отдельный ESM/JSX-блок
// с браузерными глобалами ниже. Запуск: npm run lint.

import js from '@eslint/js';

export default [
  {
    ignores: [
      'node_modules/**',
      '.claude/**',
      'ralph/logs/**',
      'logs/**',
      'data/**',
      '.hh-session/**',
      'coverage/**',
      'dist_electron/**',
      'src/ui/dist/**',
      'src/ui/vendor/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'test/**/*.mjs', 'build/**/*.mjs', '*.js'],
    ignores: ['src/ui/src/**'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        // Node-окружение (без отдельного пакета globals — перечисляем явно используемое).
        process: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        structuredClone: 'readonly',
        URL: 'readonly',
        Buffer: 'readonly',
        performance: 'readonly',
        __dirname: 'readonly',
        globalThis: 'readonly',
        // Браузерный контекст: код внутри page.evaluate(() => …) исполняется в браузере
        // hh.ru, а не в Node. Эти глобалы там легитимны (Playwright сериализует колбэк).
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        getComputedStyle: 'readonly',
        HTMLElement: 'readonly',
        HTMLInputElement: 'readonly',
        CSS: 'readonly',
      },
    },
    rules: {
      // Стиль репо: .catch(() => fallback) и catch {} — не требуем биндинг ошибки.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      // Неразрывные пробелы (nbsp) намеренно живут в регэкспах разбора hh.ru-плашек
      // (страница отдаёт &nbsp;) и в поясняющих их комментариях — урок M11.6. Строки уже
      // пропускаются по умолчанию; разрешаем nbsp также в комментариях и регэкспах.
      'no-irregular-whitespace': ['error', { skipComments: true, skipRegExps: true, skipStrings: true }],
      // Репо намеренно использует защитную инициализацию (let x = []; потом try/catch
      // перезапишет). Не считаем это ошибкой — иначе провоцируем рискованные «починки».
      'no-useless-assignment': 'off',
    },
  },
  {
    // Vite + Preact renderer: ESM с JSX, выполняется в браузерном контексте Electron.
    files: ['src/ui/src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: {
        window: 'readonly',
        document: 'readonly',
        console: 'readonly',
        alert: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        localStorage: 'readonly',
        location: 'readonly',
        getComputedStyle: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // Legacy-скрипты в корне src/ui не используют import/export.
    files: ['src/ui/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        window: 'readonly',
        document: 'readonly',
        console: 'readonly',
        alert: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        Chart: 'readonly',
      },
    },
  },
];
