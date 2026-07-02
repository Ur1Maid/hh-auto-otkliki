// Чистые URL-хелперы для нормализации ссылок hh.ru.
// Never-throw: мусорный вход (не-строка, битый URL) → '' — конвенция хелперов проекта.

export function normalizeHhUrl(url) {
  if (typeof url !== 'string') return '';
  let parsed;
  try {
    parsed = new URL(url, 'https://hh.ru');
  } catch {
    return '';
  }
  parsed.hash = '';
  return parsed.toString();
}

export function normalizeVacancyUrl(url) {
  if (typeof url !== 'string') return '';
  let parsed;
  try {
    parsed = new URL(url, 'https://hh.ru');
  } catch {
    return '';
  }
  const match = parsed.pathname.match(/^\/vacancy\/\d+/);
  if (!match) return '';
  parsed.pathname = match[0];
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}
