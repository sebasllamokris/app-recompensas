import { PALETTE, spriteGrid } from './sprite-data.js';

const cache = new Map();

function drawGrid(ctx, grid, ox = 0) {
  grid.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c < 0) return;
      ctx.fillStyle = PALETTE[c];
      ctx.fillRect(ox + x, y, 1, 1);
    }),
  );
}

/** data: URL de un sprite 16×16 (se escala con image-rendering: pixelated). */
export function spriteURL(name) {
  if (cache.has(name)) return cache.get(name);
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  drawGrid(c.getContext('2d'), spriteGrid(name));
  const url = c.toDataURL('image/png');
  cache.set(name, url);
  return url;
}

export function spriteImg(name, size = 32, cls = '') {
  const img = document.createElement('img');
  img.src = spriteURL(name);
  img.width = img.height = size;
  img.alt = '';
  img.className = `sprite ${cls}`.trim();
  return img;
}

/** Hoja de 4 cuadros de la moneda girando (64×16), generada comprimiendo el sprite en X. */
export function coinSheetURL() {
  if (cache.has('__coinsheet')) return cache.get('__coinsheet');
  const src = spriteGrid('coin');
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext('2d');
  [1, 0.55, 0.15, 0.55].forEach((f, i) => {
    const frame = src.map((row) =>
      row.map((_, x) => {
        const sx = Math.round(7.5 + (x - 7.5) / f);
        return sx >= 0 && sx < 16 ? row[sx] : -1;
      }),
    );
    drawGrid(ctx, frame, i * 16);
  });
  const url = c.toDataURL('image/png');
  cache.set('__coinsheet', url);
  return url;
}
