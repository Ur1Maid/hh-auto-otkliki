import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Корень записываемого состояния из env (never-throw на мусоре → fallback).
 * @param {unknown} envDir — обычно process.env.HH_STATE_DIR.
 * @param {string} fallback — корень по умолчанию (rootDir).
 */
export function resolveStateRoot(envDir, fallback) {
  const dir = typeof envDir === 'string' ? envDir.trim() : '';
  return dir || fallback;
}

// Всё записываемое (сессии, кэши, логи, аккаунты-PII, input) висит на stateRoot. В УПАКОВАННОМ
// Electron main выставляет HH_STATE_DIR=userData (lib/packagedPaths.js) и пробрасывает его
// спавнимым детям через env (nodeSpawnEnv копирует process.env) — панель и дочерние review/daemon
// пишут/читают один каталог. Под обычным node/CLI и в dev-Electron переменной нет → stateRoot =
// rootDir, поведение байт-в-байт как раньше. В asar (read-only) писать рядом с исходником нельзя.
export const stateRoot = resolveStateRoot(process.env.HH_STATE_DIR, rootDir);
export const sessionDir = path.join(stateRoot, '.hh-session');
export const storageStatePath = path.join(sessionDir, 'storage-state.json');
export const dataDir = path.join(stateRoot, 'data');
export const inputDir = path.join(stateRoot, 'input');
export const logsDir = path.join(stateRoot, 'logs');
export const statusDir = path.join(logsDir, 'status');
export const configDir = path.join(stateRoot, 'config');
// .env с ключами — тоже writable-input: в упаковке лежит рядом с состоянием (userData),
// не в read-only asar/установочной папке. Dev/CLI: stateRoot === rootDir → как раньше.
export const envPath = path.join(stateRoot, '.env');
export const accountsConfigDir = path.join(configDir, 'accounts');
export const logPath = path.join(logsDir, 'responses-log.jsonl');
export const resourcesLogPath = path.join(logsDir, 'resources.jsonl');
export const accountSearchPath = path.join(dataDir, 'account-search.json');

export function normalizeAccountName(account = 'default') {
  return String(account || 'default')
    .trim()
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    // Имя из одних точек ('.', '..', '...') → path-traversal ('..' = родитель) при
    // path.join. Схлопываем в 'default' (безобидный чокпоинт), чтобы getAccountConfigDir/
    // getAccountSessionDir никогда не указывали ВЫШЕ каталога accounts. Обычные имена с
    // точками ('.env', 'a.b') не трогаем — сегмент с буквой не является traversal.
    .replace(/^\.+$/, '') || 'default';
}

export function getAccountSessionDir(account = 'default') {
  const normalized = normalizeAccountName(account);
  return normalized === 'default'
    ? sessionDir
    : path.join(sessionDir, 'accounts', normalized);
}

export function getAccountStorageStatePath(account = 'default') {
  return path.join(getAccountSessionDir(account), 'storage-state.json');
}

export function getAccountLogPath(account = 'default') {
  const normalized = normalizeAccountName(account);
  return normalized === 'default'
    ? logPath
    : path.join(logsDir, `responses-${normalized}.jsonl`);
}

export function getMessagesLogPath(account = 'default') {
  const normalized = normalizeAccountName(account);
  return normalized === 'default'
    ? path.join(logsDir, 'messages-log.jsonl')
    : path.join(logsDir, `messages-${normalized}.jsonl`);
}

export function getAccountConfigDir(account = 'default') {
  return path.join(accountsConfigDir, normalizeAccountName(account));
}

export function getAccountResumePath(account = 'default') {
  return path.join(getAccountConfigDir(account), 'resume.md');
}

export function getAccountSalaryPath(account = 'default') {
  return path.join(getAccountConfigDir(account), 'salary.md');
}

export function getAccountPreferencesPath(account = 'default') {
  return path.join(getAccountConfigDir(account), 'preferences.txt');
}

export function getAccountSummaryPath(account = 'default') {
  const normalized = normalizeAccountName(account);
  return normalized === 'default'
    ? path.join(logsDir, 'summary.json')
    : path.join(logsDir, `summary-${normalized}.json`);
}

export function getAccountStatusPath(account = 'default') {
  return path.join(statusDir, `${normalizeAccountName(account)}.json`);
}

/**
 * Путь sentinel-файла завершения панельного логина (M19.4/M19.5).
 * Панель пишет этот файл (эндпоинт /api/login-done), login.js --panel опрашивает его,
 * чтобы сохранить сессию без stdin. Файл транзиентный и git-ignored (logs/login-*.done).
 */
export function getLoginSentinelPath(account = 'default') {
  return path.join(logsDir, `login-${normalizeAccountName(account)}.done`);
}

function normalizeStatusTask(task) {
  return String(task || '')
    .trim()
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getAccountTaskStatusPath(account = 'default', task = '') {
  const acc = normalizeAccountName(account);
  const t = normalizeStatusTask(task);
  // Пустой task → файл уровня аккаунта (обратная совместимость с вызовами без задачи).
  return path.join(statusDir, t ? `${acc}__${t}.json` : `${acc}.json`);
}

export async function ensureAppDirs() {
  await mkdir(sessionDir, { recursive: true });
  await mkdir(dataDir, { recursive: true });
  await mkdir(inputDir, { recursive: true });
  await mkdir(logsDir, { recursive: true });
  await mkdir(statusDir, { recursive: true });
  await mkdir(configDir, { recursive: true });
  await mkdir(accountsConfigDir, { recursive: true });
}
