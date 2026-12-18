import * as THREE from 'three';

export const ATLAS_W = 4096;
export const ATLAS_H = 2048;
const CELL_W = 1024;
const CELL_H = 56;
const COLS = ATLAS_W / CELL_W;
const ROWS = Math.floor(ATLAS_H / CELL_H);

// The browser falls back per glyph, so a broad stack covers every script we use.
const FONT_STACK = [
  "'Segoe UI'", "'Nirmala UI'", "'Noto Sans'", "'Leelawadee UI'", "'Malgun Gothic'",
  "'Yu Gothic'", "'Microsoft YaHei'", "'Ebrima'", "'Myanmar Text'", "'Khmer UI'",
  "'Lao UI'", "'Sylfaen'", "'Gadugi'", "'Segoe UI Historic'", 'system-ui', 'sans-serif',
].join(', ');

/** Renders every phrase once into a big texture; instances sample their own cell. */
export function buildAtlas(phrases) {
  if (phrases.length > COLS * ROWS) {
    throw new Error(`atlas holds ${COLS * ROWS} phrases, got ${phrases.length}`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const rects = new Float32Array(phrases.length * 4);
  phrases.forEach((p, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    let size = 38;
    ctx.font = `500 ${size}px ${FONT_STACK}`;
    ctx.direction = p.rtl ? 'rtl' : 'ltr';
    let w = ctx.measureText(p.text).width;
    const maxW = CELL_W - 32;
    if (w > maxW) {
      size *= maxW / w;
      ctx.font = `500 ${size}px ${FONT_STACK}`;
      w = ctx.measureText(p.text).width;
    }
    const x = col * CELL_W + 12;
    const y = row * CELL_H + CELL_H / 2;
    // with direction rtl, textAlign 'left' still anchors at the left edge
    ctx.fillText(p.text, x, y);

    const x0 = col * CELL_W + 4;
    const x1 = Math.min(col * CELL_W + 12 + w + 8, (col + 1) * CELL_W - 2);
    // CanvasTexture flips Y: canvas top is v = 1
    rects[i * 4 + 0] = x0 / ATLAS_W;
    rects[i * 4 + 1] = 1 - ((row + 1) * CELL_H) / ATLAS_H;
    rects[i * 4 + 2] = x1 / ATLAS_W;
    rects[i * 4 + 3] = 1 - (row * CELL_H) / ATLAS_H;
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return { texture, rects };
}
