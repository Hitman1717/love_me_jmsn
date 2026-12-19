import * as THREE from 'three';
import { READ_LANGS } from './phrases';

export const PHASES = [
  { id: 'bud', start: 0 },
  { id: 'stem', start: 6 },
  { id: 'bloom', start: 11 },
  { id: 'read', start: 20 },
  { id: 'love', start: 30 },
  { id: 'bouquet', start: 34.8 },
];
export const END = 51;
export const READ_START = 20;
export const READ_STEP = 2;
// the quote goes with the finished bouquet
export const quoteAt = (t) => t >= 46.78;

/* ---------- music sync ---------- */

// Seconds into public/music/love-me.mp3 where "LOVE (me)" is sung, measured from
// the audio. The first is the chorus landing: "I want you to LOVE ME".
const LOVE_ME_IN_SONG = [108.11, 111.06, 114.04, 117.04, 120.04, 122.98, 125.97, 128.97, 131.98,
  134.95, 137.97, 140.9, 143.89,
];
const BLOOM_AT = 11;
/** Song position that plays at timeline 0, so the first "love me" lands on the bloom. */
export const SONG_OFFSET = LOVE_ME_IN_SONG[0] - BLOOM_AT;
export const LOVE_BEATS = LOVE_ME_IN_SONG.map((s) => s - SONG_OFFSET);
// How far each of the first "love me"s pushes the petals open (sums to 1).
const OPEN_STEPS = [0.5, 0.3, 0.2];
const OPEN_TIME = 2.6;

const clamp01 = (x) => Math.min(1, Math.max(0, x));

// Fast attack right on the beat, then a long settle.
function openAt(t) {
  let open = 0;
  OPEN_STEPS.forEach((amount, i) => {
    open += amount * (1 - Math.pow(1 - clamp01((t - LOVE_BEATS[i]) / OPEN_TIME), 3));
  });
  return open;
}

// 0..1 glow that flares on every "love me" and fades before the next.
function pulseAt(t) {
  let pulse = 0;
  for (const b of LOVE_BEATS) {
    const d = t - b;
    if (d >= 0 && d < 2.5) pulse = clamp01(d / 0.08) * Math.exp(-d * 2.4);
  }
  return pulse;
}

/* ---------- "I love you" over the single rose ---------- */

// Like a phone's hello screen: a new language on every beat of the song.
export const LOVE_LINES = [
  'English', ...READ_LANGS, 'Korean', 'Italian', 'Japanese', 'Arabic', 'German', 'Tamil',
];
const BEAT = (LOVE_BEATS[9] - LOVE_BEATS[7]) / 8;
const LOVE_LINES_START = LOVE_BEATS[7] - 2 * BEAT;

/** Index into LOVE_LINES of the line showing at time t; out of range before and after. */
export const loveLineAt = (t) => Math.floor((t - LOVE_LINES_START) / BEAT);

/* ---------- bouquet ---------- */

const [RING1_BEAT, RING2_BEAT, TIE_BEAT] = LOVE_BEATS.slice(9);

/** Bouquet progress: each ring weaves in as buds, then opens on its "love me". */
function bouquetAt(t) {
  const part = (from, to) => clamp01((t - from) / (to - from));
  return {
    rings: [
      { grow: part(34.9, RING1_BEAT - 0.1), beat: RING1_BEAT },
      { grow: part(37.3, RING2_BEAT - 0.1), beat: RING2_BEAT },
    ],
    wrap: part(40.2, TIE_BEAT - 0.2),
    ribbon: part(42.2, TIE_BEAT + 0.5),
    amount: part(34.6, 38),
  };
}

/** How open a bouquet rose is: same quick attack as the first one, t seconds after its beat. */
export const bloomSince = (t) => 1 - Math.pow(1 - clamp01(t / OPEN_TIME), 3);

export function phaseAt(t) {
  let cur = PHASES[0];
  for (const p of PHASES) if (t >= p.start) cur = p;
  return cur.id;
}

// readPhraseIdx[k] = index in PHRASES of READ_LANGS[k]
export function uniformsAt(t, readPhraseIdx) {
  const gather = clamp01((t - 0.3) / 5.6);
  const stem = clamp01((t - 6) / 4.6);
  const open = openAt(t);
  const pulse = pulseAt(t);
  const bouquet = bouquetAt(t);
  let highlight = -1;
  let highlightAmt = 0;
  const r = readAt(t);
  if (r) {
    highlight = readPhraseIdx[r.slot];
    highlightAmt = clamp01(r.local / 0.35) * (1 - clamp01((r.local - 1.6) / 0.4));
  }
  return { gather, stem, open, pulse, highlight, highlightAmt, bouquet };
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
  { t: 11, p: V(0, 2.1, 5.2), q: V(0, 1.5, 0) },
  { t: 13.9, p: V(0.5, 3.2, 4.0), q: V(0, 1.75, 0) },
  { t: 16.4, p: V(-1.7, 3.3, 1.9), q: V(0, 1.85, 0) },
  { t: 18, p: V(-2.0, 1.0, 1.7), q: V(0, 1.45, 0) },
];
for (let i = 0; i < READ_LANGS.length; i++) {
  const phi = 0.6 + i * 1.25;
  const t0 = READ_START + i * READ_STEP;
  keys.push({ t: t0, p: V(Math.sin(phi) * 2.4, 2.8, Math.cos(phi) * 2.4), q: V(Math.sin(phi) * 0.3, 1.85, Math.cos(phi) * 0.3) });
  keys.push({ t: t0 + 1.7, p: V(Math.sin(phi + 0.2) * 2.2, 2.75, Math.cos(phi + 0.2) * 2.2), q: V(Math.sin(phi) * 0.3, 1.85, Math.cos(phi) * 0.3) });
}
keys.push({ t: 30, p: V(0, 4.0, 5.2), q: V(0, 0.95, 0) });
keys.push({ t: 34.6, p: V(1.2, 3.7, 4.9), q: V(0, 0.85, 0) });
// pull back as the other roses arrive, then circle to the front for the ribbon
keys.push({ t: 38, p: V(2.6, 4.6, 8.4), q: V(0, 0.1, 0) });
keys.push({ t: 41, p: V(-2.4, 4.8, 9.4), q: V(0, -0.2, 0) });
keys.push({ t: 44, p: V(-1.4, 2.8, 10.8), q: V(0, -0.35, 0) });
keys.push({ t: END, p: V(0.6, 3.2, 11.0), q: V(0, -0.3, 0) });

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
  lines.push({ t: 30.1, kind: 'ok', a: `✓ ${fmt(counts.rose)} phrases · ${phrases.length} languages · 1 blush rose` });
  lines.push({ t: 31.6, kind: 'phase', tag: 'love', a: 'no translation needed' });
  lines.push({ t: 34.9, kind: 'phase', tag: 'bouquet', a: `one is never enough · +${counts.extras} roses` });
  lines.push({ t: RING1_BEAT, kind: 'note', a: '· love me · first ring opens' });
  lines.push({ t: RING2_BEAT, kind: 'note', a: '· love me · second ring opens' });
  lines.push({ t: 41.2, kind: 'note', a: '· wrapping in paper' });
  lines.push({ t: TIE_BEAT, kind: 'note', a: '· love me · ribbon tied' });
  lines.push({ t: 46.8, kind: 'ok', a: `✓ ${fmt(counts.count)} phrases · ${counts.extras + 1} roses · for you` });
  return lines.sort((x, y) => x.t - y.t);
}
