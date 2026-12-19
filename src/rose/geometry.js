import * as THREE from 'three';
import { ATLAS_W, ATLAS_H } from './atlas';
import { FAVOURITES, FAVOURITE_SHARE } from './phrases';

export const HEAD_Y = 1.5;
const STEM_BOTTOM = -3.4;
export const TAU = Math.PI * 2;

export const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Blush rose: light yellow at the base, white body, dark pink rim. [position, colour]
const PETAL_STOPS = [
  [0, '#efd778'],
  [0.22, '#f8eab0'],
  [0.45, '#fff8ee'],
  [0.66, '#fde3e8'],
  [0.82, '#fb8ab2'],
  [1, '#ee2a78'],
].map(([at, h]) => ({ at, color: new THREE.Color(h) }));

function petalColor(x, out) {
  const t = clamp01(x);
  let i = 0;
  while (i < PETAL_STOPS.length - 2 && t > PETAL_STOPS[i + 1].at) i++;
  const a = PETAL_STOPS[i], b = PETAL_STOPS[i + 1];
  return out.copy(a.color).lerp(b.color, (t - a.at) / (b.at - a.at));
}
const GREEN_STOPS = ['#1d5a3a', '#3c9160', '#74c48a', '#c3edc6'].map((h) => new THREE.Color(h));

export function ramp(stops, t, out) {
  const x = clamp01(t) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  return out.copy(stops[i]).lerp(stops[i + 1], x - i);
}

const stemOffX = (y) => 0.09 * Math.sin((y - STEM_BOTTOM) * 0.75);
const stemOffZ = (y) => 0.06 * Math.sin((y - STEM_BOTTOM) * 1.1 + 0.6);
export function stemPoint(y, out = new THREE.Vector3()) {
  return out.set(stemOffX(y) - stemOffX(HEAD_Y), y, stemOffZ(y) - stemOffZ(HEAD_Y));
}

/* ---------- petals ---------- */

// Few, large petals so each one reads on its own: a wrapped heart, then open cups.
const LAYERS = [2, 3, 3, 4, 5, 5];

function makePetals(rng) {
  const petals = [];
  LAYERS.forEach((n, k) => {
    const f = k / (LAYERS.length - 1);
    for (let j = 0; j < n; j++) {
      petals.push({
        theta: k * 0.93 + (j * TAU) / n + (rng() - 0.5) * 0.2,
        f,
        y0: HEAD_Y - 0.1 * f,
        // a0: lean at the base, a1: lean of the wall, flare: how far the lip rolls out
        bud: {
          L: lerp(0.72, 0.92, f),
          a0: lerp(0.3, 1.25, f),
          a1: lerp(-0.02, -0.08, f),
          flare: 0,
          r0: lerp(0.02, 0.05, f),
          hw: Math.min(2.6, (Math.PI / n) * 1.5),
          edge: 0,
          lap: 0.012,
        },
        open: {
          L: lerp(0.8, 1.12, f) * (0.95 + rng() * 0.1),
          a0: lerp(0.5, 1.5, f),
          a1: lerp(0.0, 0.5, Math.pow(f, 1.3)),
          flare: lerp(0.1, 1.7, Math.pow(f, 1.5)),
          r0: lerp(0.03, 0.08, f),
          hw: Math.min(2.4, (Math.PI / n) * 1.32),
          edge: lerp(0.0, 0.1, f),
          lap: lerp(0.02, 0.05, f),
        },
      });
    }
  });
  return petals;
}

// Point on a petal surface. u in [-1,1] across, v in [0,1] base to tip.
function petalPoint(pt, st, u, v, out) {
  const au = Math.abs(u);
  const reach = v * (1 - 0.24 * Math.pow(au, 2.6)); // rounded top
  const steps = 14;
  const ds = reach / steps;
  let rad = st.r0;
  let y = pt.y0;
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) * ds;
    const a = st.a1 + (st.a0 - st.a1) * Math.exp(-5 * s) + st.flare * Math.pow(s, 5);
    rad += st.L * Math.sin(a) * ds;
    y += st.L * Math.cos(a) * ds;
  }
  const w = 0.5 + 0.5 * Math.sin(Math.PI * Math.min(0.5, 0.1 + v * 0.6));
  const ang = pt.theta + u * st.hw * w;
  const e = st.edge * u * u * v * v;
  // one side tucks under its neighbour, the other lies over it
  rad = Math.max(rad + e + st.lap * u * Math.min(1, v * 3), 0.004);
  return out.set(rad * Math.cos(ang), y - e * 0.4, rad * Math.sin(ang));
}

const rimAt = (u, v) => Math.max(v, Math.pow(Math.abs(u), 7) * (0.35 + 0.65 * v));

// Pink follows the rim: the tip, plus a thin line down both side edges.
function petalTone(pt, u, v, jitter, out) {
  const rim = rimAt(u, v);
  petalColor(rim + jitter, out);
  return out.multiplyScalar(lerp(0.8, 1, rim * rim) * lerp(0.75, 1, Math.max(pt.f, v)));
}

// Position and tangent frame on one face of a petal. side: 1 outer face, -1 inner.
// The frame is oriented so text reads left to right from that side.
function petalFrame(pt, st, u, v, side) {
  const eps = 0.01;
  const p = petalPoint(pt, st, u, v, new THREE.Vector3());
  const du = petalPoint(pt, st, u + eps, v, new THREE.Vector3())
    .sub(petalPoint(pt, st, u - eps, v, new THREE.Vector3()));
  const perU = du.length() / (2 * eps);
  const dv = petalPoint(pt, st, u, v + eps, new THREE.Vector3())
    .sub(petalPoint(pt, st, u, v - eps, new THREE.Vector3()));
  const x = du.normalize().multiplyScalar(-side);
  const y = dv.addScaledVector(x, -dv.dot(x)).normalize();
  const n = new THREE.Vector3().crossVectors(x, y);
  return { p, x, y, n, perU, rad: Math.hypot(p.x, p.z) };
}

const pickPhrase = (phraseCount, rng) =>
  rng() < FAVOURITE_SHARE
    ? FAVOURITES[Math.floor(rng() * FAVOURITES.length)]
    : Math.floor(rng() * phraseCount);

// Favourite languages are lit in warm gold so they stand out from their petal.
const GOLD = new THREE.Color('#ffd873');
const favourite = new Set(FAVOURITES);

export const aspects = (rects) => (i) =>
  ((rects[i * 4 + 2] - rects[i * 4]) * ATLAS_W) / ((rects[i * 4 + 3] - rects[i * 4 + 1]) * ATLAS_H);

/** Sets words in tidy rows across both faces of every petal, like lines on a page. */
function layoutPetalWords(petals, phraseCount, rects, rng, textScale) {
  const ROW = 0.0245 * textScale; // line spacing
  const TEXT = ROW * 1.28; // atlas cells have padding, so lines may overlap a little
  const words = [];
  const aspectOf = aspects(rects);
  for (const pt of petals) {
    for (const side of [1, -1]) {
      const rows = Math.floor((0.9 * pt.open.L) / ROW);
      for (let r = 0; r < rows; r++) {
        const v = 0.06 + (0.9 * (r + 0.5)) / rows;
        let u = -0.95 + rng() * 0.03;
        while (u < 0.93) {
          const here = petalFrame(pt, pt.open, u, v, side);
          const room = (0.95 - u) * here.perU;
          const maxW = Math.min(0.26, 0.95 * here.rad, room);
          // long phrases may shrink a little, so every language gets onto the petals
          let phrase = 0, aspect = 1e9;
          for (let k = 0; k < 8; k++) {
            const c = pickPhrase(phraseCount, rng);
            const a = Math.abs(aspectOf(c));
            if (a < aspect || k === 0) { phrase = c; aspect = a; }
            if (a * TEXT * 0.7 <= maxW) break;
          }
          const size = Math.min(TEXT, maxW / aspect);
          const width = size * aspect;
          const uc = u + width / 2 / here.perU;
          u += (width + 0.002) / here.perU;
          if (size < TEXT * 0.45) { u += 0.01; continue; }
          const o = petalFrame(pt, pt.open, uc, v, side);
          const b = petalFrame(pt, pt.bud, uc, v, side);
          const squeeze = Math.min(1, Math.max(0.15, b.perU / o.perU));
          // lift flat words clear of the curved surface beneath them
          const lift = (w, rad) => 0.004 + Math.min(0.02, (w * w) / (8 * Math.max(rad, 0.02)));
          o.p.addScaledVector(o.n, lift(width, o.rad));
          b.p.addScaledVector(b.n, Math.min(0.008, lift(width * squeeze, b.rad)));
          words.push({
            phrase,
            p0: b.p, p1: o.p,
            x0: b.x.multiplyScalar(squeeze), x1: o.x, // length of x = width scale
            y0: b.y, y1: o.y,
            color: petalTone(pt, uc, v, (rng() - 0.5) * 0.06, new THREE.Color()),
            delay: 0.7 * clamp01(0.55 * pt.f + 0.45 * rng()),
            size,
            isStem: false,
          });
        }
      }
    }
  }
  return words;
}

/* ---------- stem, sepals and leaves ---------- */

const STEM_TOP = HEAD_Y - 0.08;
const stemH = (y) => (y - STEM_BOTTOM) / (STEM_TOP - STEM_BOTTOM);

// The stem swells into a small cup (the calyx) right under the petals.
function stemSurface(phi, y, out = new THREE.Vector3()) {
  const swell = clamp01((y - (STEM_TOP - 0.2)) / 0.2);
  const rad = 0.06 - 0.012 * stemH(y) + 0.075 * Math.sin(swell * Math.PI * 0.5) ** 2;
  stemPoint(y, out);
  out.x += Math.cos(phi) * rad;
  out.z += Math.sin(phi) * rad;
  return out;
}
const stemDelay = (y) => 0.42 * clamp01(stemH(y));

const SEPALS = 5;
// Sepals hug the bud, then curl outward and down as it blooms. q in [-1,1], s in [0,1].
function sepalPoint(k, q, s, open, out = new THREE.Vector3()) {
  const a = (k * TAU) / SEPALS + 0.3;
  const c = Math.cos(a), n = Math.sin(a);
  const half = 0.085 * Math.pow(1 - s, 0.7) * (0.65 + 1.4 * s * (1 - s));
  const r = open ? 0.09 + 0.56 * s : 0.1 + 0.18 * Math.sin(Math.PI * 0.6 * s);
  const y = HEAD_Y - 0.13 + (open ? 0.1 * s - 0.46 * s * s : 0.52 * s);
  const cup = (open ? 0.3 : -0.35) * half * q * q;
  return out.set(c * r - n * q * half + c * cup, y + (open ? cup : 0), n * r + c * q * half + n * cup);
}
const sepalDelay = (s) => 0.5 + 0.18 * s;

const placeLeaf = (l) => {
  const d = new THREE.Vector3(...l.dir).normalize();
  // face up, rolled a little towards the viewer so the blade shows
  const n = new THREE.Vector3(0, 1, 0.6);
  n.addScaledVector(d, -n.dot(d)).normalize();
  return { ...l, d, n, side: new THREE.Vector3().crossVectors(d, n), base: stemPoint(l.y) };
};
const LEAVES = [
  { y: -0.35, dir: [1, 0.5, 0.3], len: 1.2 },
  { y: -1.45, dir: [-1, 0.45, 0.25], len: 1.35 },
  { y: 0.4, dir: [-0.85, 0.6, 0.3], len: 0.82 },
].map(placeLeaf);
/** Roses in the bouquet only carry leaves up by the flower, above the paper. */
export const BOUQUET_LEAVES = [
  { y: 0.45, dir: [-0.85, 0.75, 0.3], len: 0.8 },
  { y: 0.6, dir: [0.8, 0.8, -0.35], len: 0.85 },
].map(placeLeaf);
const STALK = 0.1; // share of the leaf's length that is bare stalk
const TEETH = 20;
const VEINS = 10; // keep STALK and VEINS in step with shaders.js

// Point on a leaf. Lines of constant s run from the midrib to the edge, like veins.
function leafPoint(leaf, q, s, out = new THREE.Vector3()) {
  const b = clamp01((s - STALK) / (1 - STALK));
  const tooth = 1 - 0.1 * (1 - ((b * TEETH) % 1)) * Math.abs(q) ** 6;
  const half = leaf.len * (0.008 + 0.8 * Math.pow(b, 0.6) * Math.pow(1 - b, 0.9));
  const aq = Math.abs(q);
  return out.copy(leaf.base)
    .addScaledVector(leaf.d, leaf.len * s + 0.5 * half * aq * Math.min(1, (1 - b) * 4))
    .addScaledVector(leaf.side, q * half * tooth)
    .addScaledVector(leaf.n,
      half * (0.3 * Math.pow(aq, 1.4) + 0.05 * Math.sin(b * 22) * q * q) + leaf.len * 0.07 * Math.sin(Math.PI * s))
    .setY(out.y - 0.24 * leaf.len * s * s);
}
const leafDelay = (leaf, s) => 0.7 * clamp01(0.35 * stemH(leaf.y) + 0.1 + 0.45 * s);

/**
 * Sets phrases end to end along a line. at(t, open) gives { p, x, n }: position, reading
 * direction and the face the text sits on.
 */
export function setLine(words, {
  at, length, size, tone, delay, morph = false, stops = GREEN_STOPS, maxWidth = 0.26, phraseCount, aspectOf, rng,
}) {
  let pos = rng() * 0.02;
  while (pos < length - size) {
    const room = length - pos;
    let phrase = 0, aspect = 1e9;
    for (let k = 0; k < 14; k++) {
      const c = pickPhrase(phraseCount, rng);
      const a = Math.abs(aspectOf(c));
      if (a < aspect) { phrase = c; aspect = a; }
      if (a * size * 0.8 <= Math.min(room, maxWidth)) break;
    }
    const sz = Math.min(size, Math.min(room, maxWidth) / aspect);
    if (sz < size * 0.5) break;
    const t = (pos + (sz * aspect) / 2) / length;
    pos += sz * aspect + 0.003;
    const place = (open) => {
      const { p, x, n } = at(t, open);
      return { p: p.addScaledVector(n, 0.007), x, y: new THREE.Vector3().crossVectors(n, x).normalize() };
    };
    const a = place(0), b = morph ? place(1) : a;
    words.push({
      phrase, p0: a.p, p1: b.p, x0: a.x, x1: b.x, y0: a.y, y1: b.y,
      color: ramp(stops, tone(t) + (rng() - 0.5) * 0.12, new THREE.Color()),
      delay: Math.min(0.7, delay(t) + rng() * 0.05),
      size: sz,
      isStem: true,
    });
  }
}

function layoutGreenWords(phraseCount, rects, rng, leaves) {
  const words = [];
  const common = { phraseCount, aspectOf: aspects(rects), rng };
  const V3 = () => new THREE.Vector3();

  // stem: columns of text climbing towards the flower
  const cols = 13;
  for (let i = 0; i < cols; i++) {
    const phi = (i * TAU) / cols;
    const n = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi));
    const yAt = (t) => lerp(STEM_BOTTOM, STEM_TOP - 0.02, t);
    setLine(words, {
      ...common, length: STEM_TOP - STEM_BOTTOM, size: 0.031,
      at: (t) => {
        const p = stemSurface(phi, yAt(t));
        const x = stemSurface(phi, yAt(t) + 0.01).sub(p).normalize();
        return { p, x, n: n.clone().addScaledVector(x, -n.dot(x)).normalize() };
      },
      tone: () => 0.45,
      delay: (t) => stemDelay(yAt(t)),
    });
  }

  for (const side of [1, -1]) {
    for (let k = 0; k < SEPALS; k++) {
      for (const q of [-0.6, 0, 0.6]) {
        const sAt = (t) => lerp(0.02, q ? 0.72 : 0.95, t);
        setLine(words, {
          ...common, morph: true, length: 0.66 * (q ? 0.7 : 0.93), size: 0.024,
          at: (t, open) => {
            const p = sepalPoint(k, q, sAt(t), open);
            const x = sepalPoint(k, q, sAt(t) + 0.01, open).sub(p).normalize();
            const w = sepalPoint(k, q + 0.05, sAt(t), open).sub(sepalPoint(k, q - 0.05, sAt(t), open));
            return { p, x, n: V3().crossVectors(x, w).normalize().multiplyScalar(side) };
          },
          tone: (t) => 0.4 + 0.3 * t,
          delay: (t) => sepalDelay(sAt(t)),
        });
      }
    }

    // leaves: three lines of text between each pair of veins
    for (const leaf of leaves) {
      for (let r = 0; r < VEINS * 4; r++) {
        if (r % 4 === 0) continue;
        const s = STALK + ((1 - STALK) * r) / (VEINS * 4);
        for (const half of [1, -1]) {
          const q0 = 0.07, q1 = 0.9;
          const a = leafPoint(leaf, half * q0, s), b = leafPoint(leaf, half * q1, s);
          setLine(words, {
            ...common, length: a.distanceTo(b), size: 0.0285 * leaf.len,
            at: (t) => {
              const q = half * lerp(q0, q1, t);
              const p = leafPoint(leaf, q, s);
              const along = leafPoint(leaf, q + 0.02 * half, s).sub(p).normalize();
              const tip = leafPoint(leaf, q, s + 0.01).sub(p);
              const n = V3().crossVectors(along, tip).normalize();
              if (n.dot(leaf.n) * side < 0) n.negate();
              // keep the tops of the letters towards the leaf tip
              if (V3().crossVectors(n, along).dot(tip) < 0) along.negate();
              return { p, x: along, n };
            },
            tone: (t) => 0.42 + 0.35 * t,
            delay: () => leafDelay(leaf, s),
          });
        }
      }
    }
  }
  return words;
}

/* ---------- solid surfaces ---------- */

export const KIND = { petal: 0, leaf: 1, plain: 2, sepal: 3, sheet: 4 };

/** Collects solid shapes. They sit under the words and hide whatever is behind. */
export function createGrid() {
  const out = { p0: [], p1: [], color: [], info: [], kind: [], index: [] };
  // point(u, v, open), u in [-1,1], v in [0,1]
  const grid = (nu, nv, kind, point, tone, info, delay) => {
    const base = out.p0.length / 3;
    for (let i = 0; i <= nv; i++) {
      for (let j = 0; j <= nu; j++) {
        const u = (j / nu) * 2 - 1;
        const v = i / nv;
        out.p0.push(...point(u, v, 0).toArray());
        out.p1.push(...point(u, v, 1).toArray());
        out.color.push(...tone(u, v).toArray());
        out.info.push(u, v, info);
        out.kind.push(kind, delay(v));
        if (i < nv && j < nu) {
          const a = base + i * (nu + 1) + j;
          out.index.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
        }
      }
    }
  };
  return { out, grid };
}

function buildSurface(petals, leaves, detail) {
  const n = (x) => Math.round(x * detail);
  const { out, grid } = createGrid();
  const c = new THREE.Color();
  const p = new THREE.Vector3();
  for (const pt of petals) {
    grid(n(36), n(30), KIND.petal, (u, v, open) => petalPoint(pt, open ? pt.open : pt.bud, u, v, p),
      (u, v) => petalTone(pt, u, v, 0, c), pt.f, () => 0);
  }
  const yAt = (v) => lerp(STEM_BOTTOM, STEM_TOP, v);
  grid(n(20), n(120), KIND.plain, (u, v) => stemSurface(u * Math.PI, yAt(v), p),
    () => ramp(GREEN_STOPS, 0.35, c), 0, (v) => stemDelay(yAt(v)));
  for (let k = 0; k < SEPALS; k++) {
    grid(8, 24, KIND.sepal, (u, v, open) => sepalPoint(k, u, v, open, p),
      (u, v) => ramp(GREEN_STOPS, 0.35 + 0.3 * v, c), 0, sepalDelay);
  }
  for (const leaf of leaves) {
    grid(n(28), n(200), KIND.leaf, (u, v) => leafPoint(leaf, u, v, p),
      (u) => ramp(GREEN_STOPS, 0.35 + 0.35 * Math.abs(u), c), 0, (v) => leafDelay(leaf, v));
  }
  return out;
}

/* ---------- builder ---------- */

/** Turns a list of laid-out words into instanced attributes. */
export function packWords(words, rects, rng) {
  const count = words.length;
  const A = {
    aMeta: { array: new Float32Array(count * 4), size: 4 }, // phrase, delay, size, isStem
    aRect: { array: new Float32Array(count * 4), size: 4 },
  };
  for (const name of ['aScatter', 'aP0', 'aP1', 'aX0', 'aX1', 'aY0', 'aY1', 'aColor']) {
    A[name] = { array: new Float32Array(count * 3), size: 3 };
  }
  words.forEach((w, i) => {
    // where the word floats before it is woven in
    const th = rng() * TAU;
    const ph = Math.acos(2 * rng() - 1);
    const r = 2.8 + Math.pow(rng(), 0.7) * 7;
    A.aScatter.array.set(
      [r * Math.sin(ph) * Math.cos(th), 0.6 + r * Math.cos(ph) * 0.65, r * Math.sin(ph) * Math.sin(th)], i * 3);
    w.p0.toArray(A.aP0.array, i * 3);
    w.p1.toArray(A.aP1.array, i * 3);
    w.x0.toArray(A.aX0.array, i * 3);
    w.x1.toArray(A.aX1.array, i * 3);
    w.y0.toArray(A.aY0.array, i * 3);
    w.y1.toArray(A.aY1.array, i * 3);
    if (favourite.has(w.phrase)) w.color.lerp(GOLD, 0.65).multiplyScalar(1.25);
    w.color.toArray(A.aColor.array, i * 3);
    A.aMeta.array.set([w.phrase, w.delay, w.size, w.isStem ? 1 : 0], i * 4);
    A.aRect.array.set(rects.subarray(w.phrase * 4, w.phrase * 4 + 4), i * 4);
  });
  return { attributes: A, count };
}

export function buildRose(phraseCount, rects, { seed = 7, leaves = LEAVES, textScale = 1, detail = 1 } = {}) {
  const rng = mulberry32(seed);
  const petals = makePetals(rng);
  const words = layoutPetalWords(petals, phraseCount, rects, rng, textScale);
  const greens = layoutGreenWords(phraseCount, rects, rng, leaves);
  return {
    ...packWords([...words, ...greens], rects, rng),
    surface: buildSurface(petals, leaves, detail),
    petalCount: words.length,
    stemCount: greens.length,
  };
}
