// Генератор иконок панели (M33.3) — БЕЗ внешних зависимостей.
// Рисует монохромный TURA-знак: почти-чёрная скруглённая плита + белый жирный «HH».
// PNG собирается вручную (IHDR + IDAT + IEND, CRC32), сжатие — встроенный node:zlib.
// Идемпотентен: одинаковый вход → deflateSync даёт те же байты → те же файлы.
//
// Запуск:  node build/gen-icon.mjs
// Выход:   build/icon.png (256×256), build/tray-32.png, build/tray-16.png
import { deflateSync } from 'node:zlib';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// Палитра TURA (монохром): плита — почти чёрная (--bg-inset #101216), знак — белый.
const PLATE = [0x10, 0x12, 0x16, 255];
const MARK = [255, 255, 255, 255];
const SS = 4; // суперсэмплинг для гладких скруглений/краёв букв

/** Скруглённый прямоугольник во всём поле [0,1]² (SDF-тест угла). */
function inPlate(u, v) {
  const rr = 0.18;
  const cx = Math.min(Math.max(u, rr), 1 - rr);
  const cy = Math.min(Math.max(v, rr), 1 - rr);
  const dx = u - cx;
  const dy = v - cy;
  return dx * dx + dy * dy <= rr * rr;
}

/** Одна жирная «H» в колонке [x0, x0+w]. */
function inH(u, v, x0) {
  const w = 0.24;
  const stem = 0.085;
  const x1 = x0 + w;
  if (v < 0.28 || v > 0.72) return false;
  const inLeft = u >= x0 && u <= x0 + stem;
  const inRight = u >= x1 - stem && u <= x1;
  const inBar = v >= 0.45 && v <= 0.55 && u >= x0 && u <= x1;
  return inLeft || inRight || inBar;
}

/** «HH» — две глифа-колонки по центру. */
function inMark(u, v) {
  return inH(u, v, 0.215) || inH(u, v, 0.545);
}

/** CRC32 (PNG-полином) без таблицы — вызывается лишь на чанк, скорость не важна. */
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

/** PNG-чанк: длина(4) + тип(4) + данные + CRC(4). */
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Рисует RGBA-иконку size×size и кодирует в PNG-буфер. */
function renderPng(size) {
  // Сырые сканлайны: на каждую строку ведущий фильтр-байт 0 (None) + size*4 RGBA.
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      // Суперсэмплинг SS×SS: доля субпикселей в знаке/плите → straight-alpha край.
      let opaque = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          let col = null;
          if (inPlate(u, v)) col = inMark(u, v) ? MARK : PLATE;
          if (col) {
            opaque++;
            r += col[0];
            g += col[1];
            b += col[2];
          }
        }
      }
      const n = SS * SS;
      const off = rowStart + 1 + x * 4;
      if (opaque === 0) {
        raw[off] = raw[off + 1] = raw[off + 2] = raw[off + 3] = 0;
      } else {
        raw[off] = Math.round(r / opaque);
        raw[off + 1] = Math.round(g / opaque);
        raw[off + 2] = Math.round(b / opaque);
        raw[off + 3] = Math.round((opaque / n) * 255);
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  return Buffer.concat([
    PNG_SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Проверка валидности: сигнатура + размеры из IHDR. Бросает при несовпадении. */
function verify(path, expected) {
  const buf = readFileSync(path);
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error(`${path}: битая PNG-сигнатура`);
  if (buf.toString('ascii', 12, 16) !== 'IHDR') throw new Error(`${path}: нет IHDR`);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== expected || h !== expected) throw new Error(`${path}: ${w}×${h}, ожидалось ${expected}×${expected}`);
  return { w, h, bytes: buf.length };
}

const TARGETS = [
  ['icon.png', 256],
  // macOS: electron-builder конвертит PNG→.icns только из ≥512×512 (сборка dmg в Actions).
  ['icon-512.png', 512],
  ['tray-32.png', 32],
  ['tray-16.png', 16],
];

for (const [name, size] of TARGETS) {
  const path = join(here, name);
  writeFileSync(path, renderPng(size));
  const info = verify(path, size);
  console.log(`build/${name}: ${info.w}×${info.h}, ${info.bytes} байт — ок`);
}
