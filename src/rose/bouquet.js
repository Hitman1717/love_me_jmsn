import * as THREE from 'three';
import { KIND, TAU, aspects, createGrid, lerp, mulberry32, packWords, ramp, setLine } from './geometry';

// Every stem passes through this point, where the ribbon ties them together.
export const TIE_Y = -2.3;

/**
 * Where the extra roses stand. Each leans out from the tie point, so the heads form a dome.
 * ring 0 blooms first, ring 1 on the next "love me". open < 1 keeps neighbours from colliding.
 */
export function rosePlacements(seed = 11) {
  const rng = mulberry32(seed);
  const out = [];
  const ring = (n, lean, open, offset, index) => {
    for (let i = 0; i < n; i++) {
      out.push({
        ring: index,
        around: offset + (i * TAU) / n + (rng() - 0.5) * 0.1,
        lean: lean + (rng() - 0.5) * 0.05,
        spin: rng() * TAU,
        open: open + (rng() - 0.5) * 0.14,
        lag: rng() * 0.35, // seconds behind the beat, so they don't move as one
      });
    }
  };
  ring(6, 0.41, 0.74, 0.3, 0);
  ring(10, 0.73, 0.78, 0.1, 1);
  return out;
}

export function placementMatrix({ around, lean, spin }) {
  const axis = new THREE.Vector3(Math.sin(around), 0, -Math.cos(around)); // tips towards `around`
  return new THREE.Matrix4()
    .makeTranslation(0, TIE_Y, 0)
    .multiply(new THREE.Matrix4().makeRotationAxis(axis, -lean))
    .multiply(new THREE.Matrix4().makeRotationY(spin))
    .multiply(new THREE.Matrix4().makeTranslation(0, -TIE_Y, 0));
}

const colors = (list) => list.map((h) => new THREE.Color(h));
const PAPER = colors(['#b98f6e', '#e3c3a2', '#fbe9d3']);
const RIBBON = colors(['#8f1240', '#d42a6b', '#ff7fa9']);

/* ---------- shapes: point(u, v) with u in [-1,1], v in [0,1] ---------- */

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A sheet rolled into a cone, its two edges overlapping at the front.
function paper(u, v) {
  const a = Math.PI * 1.5 + u * Math.PI * 1.12;
  const au = Math.abs(u);
  const fold = Math.max(0, (au - 0.72) / 0.28); // front corners fold down and away
  const reach = v * (1 + 0.05 * Math.cos(a * 9) - 0.2 * fold * fold);
  const r = 0.27 + 2.42 * reach + 0.05 * u * Math.min(1, v * 4) + 0.1 * v ** 6;
  return V(Math.cos(a) * r, TIE_Y + 2.35 * reach, Math.sin(a) * r);
}
// The part of the sheet that flares out again below the ribbon.
function skirt(u, v) {
  const a = Math.PI * 1.5 + u * Math.PI;
  const r = 0.27 + 0.6 * v + 0.05 * Math.cos(a * 9) * v;
  return V(Math.cos(a) * r, TIE_Y - 0.62 * v * (1 + 0.08 * Math.cos(a * 9)), Math.sin(a) * r);
}
function band(u, v) {
  const a = Math.PI * 1.5 + u * Math.PI;
  const r = 0.35 + 0.02 * Math.sin(v * Math.PI);
  return V(Math.cos(a) * r, TIE_Y + 0.13 - 0.26 * v, Math.sin(a) * r);
}
// Bow loops go out along the front and come back behind.
const loop = (side) => (u, v) => {
  const s = Math.sin(Math.PI * v);
  const half = 0.07 + 0.17 * s;
  return V(side * 0.85 * Math.pow(s, 0.8), TIE_Y + 0.16 * s + u * half, 0.46 + 0.17 * Math.sin(TAU * v) + 0.06 * s * u * u);
};
const tail = (side) => (u, v) =>
  V(side * (0.05 + 0.42 * v) + u * (0.06 + 0.07 * v), TIE_Y - 0.04 - 1.15 * v + 0.07 * v * Math.abs(u), 0.46 + 0.62 * v + 0.05 * Math.sin(v * 9));
function knot(u, v) {
  const a = Math.PI * 1.5 + u * Math.PI;
  const s = Math.sin(Math.PI * v);
  return V(Math.cos(a) * 0.12 * s, TIE_Y + 0.13 * Math.cos(Math.PI * v), 0.5 + Math.sin(a) * 0.1 * s);
}

/** Paper and ribbon, covered in words the same way as the petals. */
function buildSheets(sheets, phraseCount, rects, seed) {
  const rng = mulberry32(seed);
  const aspectOf = aspects(rects);
  const words = [];
  const { out, grid } = createGrid();
  const c = new THREE.Color();
  for (const { point, stops, text, rows, nu, nv, faces = [1], delay = (v) => 0.6 * v, kind = KIND.sheet } of sheets) {
    grid(nu, nv, kind, point, (u, v) => ramp(stops, 0.45 + 0.4 * v, c), 0, delay);
    for (const face of faces) {
      for (let r = 0; r < rows; r++) {
        const v = (r + 0.7) / (rows + 0.4);
        let length = 0;
        for (let i = 0; i < 24; i++) length += point(-0.97 + (i * 1.94) / 24, v).distanceTo(point(-0.97 + ((i + 1) * 1.94) / 24, v));
        setLine(words, {
          phraseCount, aspectOf, rng, stops, length, size: text, maxWidth: text * 5.5,
          at: (t) => {
            const u = lerp(-0.97, 0.97, t);
            const p = point(u, v);
            const x = point(u + 0.004, v).sub(point(u - 0.004, v)).normalize();
            const up = point(u, v + 0.004).sub(point(u, v - 0.004));
            const n = V(0, 0, 0).crossVectors(x, up).normalize().multiplyScalar(face);
            // letters stand upright whichever way the sheet runs
            if (V(0, 0, 0).crossVectors(n, x).y < 0) x.negate();
            return { p, x, n };
          },
          tone: () => 0.5 + 0.4 * v,
          delay: () => delay(v),
        });
      }
    }
  }
  return { ...packWords(words, rects, rng), surface: out };
}

export function buildWrap(phraseCount, rects) {
  return buildSheets([
    { point: paper, stops: PAPER, text: 0.068, rows: 56, nu: 220, nv: 50, faces: [1, -1] },
    { point: skirt, stops: PAPER, text: 0.05, rows: 13, nu: 120, nv: 16, faces: [1, -1], delay: () => 0.05 },
  ], phraseCount, rects, 21);
}

export function buildRibbon(phraseCount, rects) {
  const bow = { stops: RIBBON, text: 0.045, faces: [1, -1] };
  return buildSheets([
    { ...bow, point: band, rows: 6, nu: 60, nv: 8, faces: [1, -1], delay: () => 0 },
    { ...bow, point: loop(1), rows: 22, nu: 10, nv: 50, delay: (v) => 0.15 + 0.4 * v },
    { ...bow, point: loop(-1), rows: 22, nu: 10, nv: 50, delay: (v) => 0.15 + 0.4 * v },
    { ...bow, point: tail(1), rows: 24, nu: 8, nv: 40, delay: (v) => 0.3 + 0.4 * v },
    { ...bow, point: tail(-1), rows: 24, nu: 8, nv: 40, delay: (v) => 0.3 + 0.4 * v },
    { ...bow, point: knot, rows: 6, nu: 30, nv: 14, kind: KIND.plain, delay: () => 0.55 },
  ], phraseCount, rects, 22);
}

