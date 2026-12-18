import * as THREE from 'three';
import { READ_LANGS } from './phrases';

export const PHASES = [
  { id: 'bud', start: 0 },
  { id: 'stem', start: 6 },
  { id: 'bloom', start: 11 },
  { id: 'read', start: 20 },
  { id: 'love', start: 30 },
];
export const END = 36;
export const READ_START = 20;
export const READ_STEP = 2;
export const QUOTE_AT = 31;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export function phaseAt(t) {
  let cur = PHASES[0];
  for (const p of PHASES) if (t >= p.start) cur = p;
  return cur.id;
}

// readPhraseIdx[k] = index in PHRASES of READ_LANGS[k]
export function uniformsAt(t, readPhraseIdx) {
  const gather = clamp01((t - 0.3) / 5.6);
  const stem = clamp01((t - 6) / 4.6);
  const open = smooth((t - 11) / 5.5);
  let highlight = -1;
  let highlightAmt = 0;
  const r = readAt(t);
  if (r) {
    highlight = readPhraseIdx[r.slot];
    highlightAmt = clamp01(r.local / 0.35) * (1 - clamp01((r.local - 1.6) / 0.4));
  }
  return { gather, stem, open, highlight, highlightAmt };
}

/** Which language is being "read" at time t (index into READ_LANGS + local time). */
export function readAt(t) {
  const k = Math.floor((t - READ_START) / READ_STEP);
  if (t < READ_START || k >= READ_LANGS.length) return null;
  return { slot: k, lang: READ_LANGS[k], local: t - READ_START - k * READ_STEP };
}

/* ---------- camera ---------- */

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const keys = [
  { t: 0, p: V(0, 1.2, 10.5), q: V(0, 1.0, 0) },
  { t: 3, p: V(1.4, 1.7, 8.6), q: V(0, 1.4, 0) },
  { t: 6, p: V(2.8, 1.1, 7.2), q: V(0, 0.7, 0) },
  { t: 8.5, p: V(1.9, -0.6, 7.0), q: V(0, -0.2, 0) },
  { t: 11, p: V(0, 0.7, 7.4), q: V(0, 0.2, 0) },
  { t: 13.5, p: V(0.5, 3.8, 2.6), q: V(0, 1.85, 0) },
  { t: 16, p: V(-1.7, 3.3, 0.9), q: V(0, 1.9, 0) },
  { t: 18, p: V(-2.0, 1.0, 1.7), q: V(0, 1.45, 0) },
];
for (let i = 0; i < READ_LANGS.length; i++) {
  const phi = 0.6 + i * 1.25;
  const t0 = READ_START + i * READ_STEP;
  keys.push({ t: t0, p: V(Math.sin(phi) * 2.4, 2.8, Math.cos(phi) * 2.4), q: V(Math.sin(phi) * 0.3, 1.85, Math.cos(phi) * 0.3) });
  keys.push({ t: t0 + 1.7, p: V(Math.sin(phi + 0.2) * 2.2, 2.75, Math.cos(phi + 0.2) * 2.2), q: V(Math.sin(phi) * 0.3, 1.85, Math.cos(phi) * 0.3) });
}
keys.push({ t: 30, p: V(0, 1.5, 6.9), q: V(0, 0.55, 0) });
keys.push({ t: END, p: V(1.3, 1.2, 6.6), q: V(0, 0.55, 0) });

const posCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.p), false, 'centripetal');
const tgtCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.q), false, 'centripetal');

export function cameraAt(t, outPos, outTarget) {
  const tt = Math.min(Math.max(t, 0), END);
  let i = 0;
  while (i < keys.length - 2 && tt >= keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1];
  let local = clamp01((tt - a.t) / (b.t - a.t));
  if (i === 0 || i === keys.length - 2) local = local * local * (3 - 2 * local);
  const u = (i + local) / (keys.length - 1);
  posCurve.getPoint(u, outPos);
  tgtCurve.getPoint(u, outTarget);
}

/* ---------- terminal script ---------- */

const fmt = (n) => n.toLocaleString('en-US');

export function buildScript(phrases, counts) {
  const lines = [
    { t: 0.15, kind: 'sys', a: '› loading noto scripts ··············', b: 'ok' },
    { t: 0.7, kind: 'sys', a: '› packing glyph atlas 4096×2048 ·······', b: 'ok' },
  ];
  const t0 = 1.2, t1 = 10.4;
  phrases.forEach((p, i) => {
    lines.push({ t: t0 + ((t1 - t0) * i) / phrases.length, kind: 'add', a: p.lang.toLowerCase(), b: p.text, rtl: p.rtl });
  });
  lines.push({ t: 6.05, kind: 'phase', tag: 'stem', a: `rising · ${fmt(counts.stemCount)} stem & leaf words` });
  lines.push({ t: 10.9, kind: 'phase', tag: 'bloom', a: `unfurling ${fmt(counts.petalCount)} petal words` });
  lines.push({ t: 12.5, kind: 'note', a: '· petals open · outer → inner' });
  lines.push({ t: 14.0, kind: 'note', a: '· macro pass · depth focus on' });
  lines.push({ t: 17.2, kind: 'note', a: '· underside · sepals + calyx' });
  lines.push({ t: 19.0, kind: 'note', a: '· orbit · hero portrait' });
  READ_LANGS.forEach((lang, i) => {
    const p = phrases.find((x) => x.lang === lang);
    lines.push({ t: READ_START + i * READ_STEP, kind: 'phase', tag: 'read', a: `${lang.toLowerCase()} →`, b: p.text, rtl: p.rtl });
  });
  lines.push({ t: 30.1, kind: 'ok', a: `✓ ${fmt(counts.count)} phrases · ${phrases.length} languages · 1 blush rose` });
  lines.push({ t: 31.6, kind: 'phase', tag: 'love', a: 'no translation needed' });
  return lines.sort((x, y) => x.t - y.t);
}
