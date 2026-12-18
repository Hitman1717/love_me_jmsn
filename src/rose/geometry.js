import * as THREE from 'three';

export const HEAD_Y = 1.5;
const STEM_BOTTOM = -3.4;
const TAU = Math.PI * 2;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Blush pink: deep rose at the heart, soft blush body, almost-white edges.
const PETAL_STOPS = ['#9e3f56', '#c97287', '#e3a0ae', '#f0bcc6', '#f6cfd6', '#fadde2'].map(
  (h) => new THREE.Color(h)
);
const GREEN_STOPS = ['#2d6a52', '#55a883', '#8fd6b0', '#c8f1da'].map((h) => new THREE.Color(h));

function ramp(stops, t, out) {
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

const LAYERS = [3, 4, 5, 5, 6, 7, 8];

function makePetals(rng) {
  const petals = [];
  LAYERS.forEach((n, k) => {
    const f = k / (LAYERS.length - 1);
    for (let j = 0; j < n; j++) {
      const theta = k * 0.93 + (j * TAU) / n + (rng() - 0.5) * 0.25;
      petals.push({
        theta,
        f,
        y0: HEAD_Y - 0.07 * f,
        bud: {
          L: lerp(0.6, 0.95, f),
          tilt: lerp(0.12, 0.5, f),
          curl: lerp(-0.4, -1.15, f),
          r0: lerp(0.015, 0.05, f),
          hw: (Math.PI / n) * 1.45,
          edge: 0,
        },
        open: {
          L: lerp(0.9, 1.0, f) * (0.92 + rng() * 0.16),
          tilt: lerp(0.1, 0.7, Math.pow(f, 1.4)),
          curl: lerp(0.25, 1.0, Math.pow(f, 1.6)),
          r0: lerp(0.03, 0.17, f),
          hw: (Math.PI / n) * 1.3,
          edge: lerp(0.04, 0.28, f),
        },
      });
    }
  });
  return petals;
}

// Point on a petal surface. u in [-1,1] across, v in [0,1] base to tip.
function petalPoint(pt, st, u, v, out) {
  const steps = 12;
  const ds = v / steps;
  let rad = st.r0;
  let y = pt.y0;
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) * ds;
    const a = st.tilt + st.curl * s * s;
    rad += st.L * Math.sin(a) * ds;
    y += st.L * Math.cos(a) * ds;
  }
  const w = 0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.78));
  const ang = pt.theta + u * st.hw * w;
  const e = st.edge * u * u * v * v * st.L; // edges roll back
  rad += e;
  y -= e * 0.4;
  rad = Math.max(rad, 0.004);
  return out.set(rad * Math.cos(ang), y, rad * Math.sin(ang));
}

/* ---------- builder ---------- */

export function buildRose(phraseCount, rects, { petalCount = 16000, seed = 7 } = {}) {
  const rng = mulberry32(seed);
  const leaves = [
    { y: -0.35, dir: [1, 0.45, 0.35], len: 1.05, count: 900 },
    { y: -1.45, dir: [-1, 0.4, 0.2], len: 1.25, count: 1000 },
    { y: 0.55, dir: [-0.5, 0.55, -0.9], len: 0.7, count: 500 },
  ];
  const stemRings = 1800;
  const calyx = 300;
  const sepalsPer = 130;
  const sepalCount = 5;
  const stemTotal =
    stemRings + calyx + sepalsPer * sepalCount + leaves.reduce((s, l) => s + l.count, 0);
  const count = petalCount + stemTotal;

  const A = {
    aScatter: { array: new Float32Array(count * 3), size: 3 },
    aP0: { array: new Float32Array(count * 3), size: 3 },
    aP1: { array: new Float32Array(count * 3), size: 3 },
    aX0: { array: new Float32Array(count * 3), size: 3 },
    aX1: { array: new Float32Array(count * 3), size: 3 },
    aY0: { array: new Float32Array(count * 3), size: 3 },
    aY1: { array: new Float32Array(count * 3), size: 3 },
    aColor: { array: new Float32Array(count * 3), size: 3 },
    aMeta: { array: new Float32Array(count * 4), size: 4 }, // phrase, delay, size, isStem
    aRect: { array: new Float32Array(count * 4), size: 4 },
  };
  const phraseOf = new Uint16Array(count);

  const tmp = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  function scatter(out) {
    const th = rng() * TAU;
    const ph = Math.acos(2 * rng() - 1);
    const r = 2.8 + Math.pow(rng(), 0.7) * 7;
    return out.set(
      r * Math.sin(ph) * Math.cos(th),
      0.6 + r * Math.cos(ph) * 0.65,
      r * Math.sin(ph) * Math.sin(th)
    );
  }

  const orthoY = (x, y) => {
    y.addScaledVector(x, -y.dot(x));
    if (y.lengthSq() < 1e-8) y.set(0, 1, 0).addScaledVector(x, -x.y);
    return y.normalize();
  };

  let idx = 0;
  function push({ p0, p1, x0, x1, y0, y1, color, delay, size, isStem }) {
    const i = idx++;
    const phrase = Math.floor(rng() * phraseCount);
    phraseOf[i] = phrase;
    scatter(tmp).toArray(A.aScatter.array, i * 3);
    p0.toArray(A.aP0.array, i * 3);
    (p1 || p0).toArray(A.aP1.array, i * 3);
    x0.toArray(A.aX0.array, i * 3);
    (x1 || x0).toArray(A.aX1.array, i * 3);
    y0.toArray(A.aY0.array, i * 3);
    (y1 || y0).toArray(A.aY1.array, i * 3);
    A.aColor.array[i * 3] = color.r;
    A.aColor.array[i * 3 + 1] = color.g;
    A.aColor.array[i * 3 + 2] = color.b;
    A.aMeta.array.set([phrase, delay, size, isStem ? 1 : 0], i * 4);
    A.aRect.array.set(rects.subarray(phrase * 4, phrase * 4 + 4), i * 4);
  }

  /* petals */
  const petals = makePetals(rng);
  const weights = petals.map((p) => p.open.L * (p.open.r0 + 0.6 * p.open.L) * p.open.hw);
  const totalW = weights.reduce((a, b) => a + b, 0);
  const cum = [];
  weights.reduce((acc, w) => (cum.push(acc + w / totalW), acc + w / totalW), 0);

  const P = new THREE.Vector3(), Pu = new THREE.Vector3(), Pv = new THREE.Vector3();
  const res = {};
  const eps = 0.012;
  function petalFrame(pt, st, u, v, key) {
    petalPoint(pt, st, u, v, P);
    petalPoint(pt, st, Math.min(1, u + eps), v, Pu);
    petalPoint(pt, st, u, Math.min(1, v + eps), Pv);
    const x = Pu.clone().sub(P);
    if (x.lengthSq() < 1e-12) x.set(-Math.sin(pt.theta), 0, Math.cos(pt.theta));
    x.normalize();
    const y = orthoY(x, Pv.clone().sub(P));
    res[key] = { p: P.clone(), x, y };
  }

  for (let n = 0; n < petalCount; n++) {
    const r = rng();
    let pi = cum.findIndex((c) => r <= c);
    if (pi < 0) pi = petals.length - 1;
    const pt = petals[pi];
    const u = rng() * 2 - 1;
    const v = rng();
    petalFrame(pt, pt.bud, u, v, 'b');
    petalFrame(pt, pt.open, u, v, 'o');
    const tone =
      0.06 + 0.62 * v + 0.2 * pt.f * v + 0.1 * Math.abs(u) - 0.12 * (1 - pt.f) * (1 - v) +
      (rng() - 0.5) * 0.14;
    ramp(PETAL_STOPS, tone, col);
    push({
      p0: res.b.p, p1: res.o.p, x0: res.b.x, x1: res.o.x, y0: res.b.y, y1: res.o.y,
      color: col,
      delay: 0.7 * clamp01(0.55 * pt.f + 0.45 * rng()),
      size: (0.026 + rng() * 0.028) * (0.85 + 0.4 * pt.f),
      isStem: false,
    });
  }

  /* stem rings */
  const range = HEAD_Y - 0.2 - STEM_BOTTOM;
  for (let n = 0; n < stemRings; n++) {
    const h = rng();
    const y = STEM_BOTTOM + h * range;
    const phi = rng() * TAU;
    const rad = 0.066 - 0.014 * h;
    const c = stemPoint(y);
    const p = new THREE.Vector3(c.x + Math.cos(phi) * rad, y, c.z + Math.sin(phi) * rad);
    ramp(GREEN_STOPS, 0.3 + 0.45 * rng(), col);
    push({
      p0: p,
      x0: new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi)),
      y0: up.clone(),
      color: col,
      delay: 0.7 * clamp01(0.6 * h + 0.4 * rng()),
      size: 0.018 + rng() * 0.008,
      isStem: true,
    });
  }

  /* calyx bulb under the head */
  for (let n = 0; n < calyx; n++) {
    const s = rng();
    const y = HEAD_Y - 0.22 + 0.2 * s;
    const phi = rng() * TAU;
    const rad = 0.06 + 0.07 * Math.sin(Math.PI * 0.55 * s);
    const c = stemPoint(y);
    ramp(GREEN_STOPS, 0.4 + 0.4 * rng(), col);
    push({
      p0: new THREE.Vector3(c.x + Math.cos(phi) * rad, y, c.z + Math.sin(phi) * rad),
      x0: new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi)),
      y0: up.clone(),
      color: col,
      delay: 0.7 * clamp01(0.6 + 0.4 * rng()),
      size: 0.018,
      isStem: true,
    });
  }

  /* sepals: hug the bud, then curl outward and down as it blooms */
  for (let k = 0; k < sepalCount; k++) {
    const a = (k * TAU) / sepalCount + 0.3;
    const rh = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const tg = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const base = new THREE.Vector3(0, HEAD_Y - 0.06, 0);
    const openPt = (s, lat) =>
      base.clone()
        .addScaledVector(rh, 0.1 + 0.8 * s)
        .addScaledVector(up, 0.18 * s - 0.62 * s * s)
        .addScaledVector(tg, 0.12 * Math.sin(Math.PI * s) + lat);
    const budPt = (s, lat) =>
      base.clone()
        .addScaledVector(rh, 0.1 + 0.17 * Math.sin(Math.PI * 0.6 * s))
        .addScaledVector(up, 0.5 * s)
        .addScaledVector(tg, lat);
    for (let n = 0; n < sepalsPer; n++) {
      const s = rng();
      const lat = (rng() - 0.5) * 0.07 * (1 - s);
      const p0 = budPt(s, lat), p1 = openPt(s, lat);
      const x0 = budPt(s + 0.01, lat).sub(p0).normalize();
      const x1 = openPt(s + 0.01, lat).sub(p1).normalize();
      ramp(GREEN_STOPS, 0.35 + 0.45 * s + 0.1 * rng(), col);
      push({
        p0, p1, x0, x1,
        y0: orthoY(x0, tg.clone()),
        y1: orthoY(x1, tg.clone()),
        color: col,
        delay: 0.7 * clamp01(0.7 + 0.3 * s * rng()),
        size: 0.018 + rng() * 0.006,
        isStem: true,
      });
    }
  }

  /* leaves: words run along the veins, midrib and edge */
  for (const leaf of leaves) {
    const base = stemPoint(leaf.y);
    const d = new THREE.Vector3(...leaf.dir).normalize();
    const side = new THREE.Vector3().crossVectors(d, up).normalize();
    const N = new THREE.Vector3().crossVectors(side, d).normalize();
    const len = leaf.len;
    const width = (s) => len * 0.28 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(s), 0.75)), 0.9);
    const leafPt = (s, t, sgn) => {
      const w = width(s);
      return base.clone()
        .addScaledVector(d, len * s + 0.55 * w * t)
        .addScaledVector(up, -0.22 * len * s * s)
        .addScaledVector(side, sgn * w * t)
        .addScaledVector(N, len * 0.08 * t * t + len * 0.06 * Math.sin(Math.PI * s));
    };
    const hLeaf = (leaf.y - STEM_BOTTOM) / range;
    for (let n = 0; n < leaf.count; n++) {
      const kind = rng();
      const sgn = rng() < 0.5 ? -1 : 1;
      let s, t, alongS;
      if (kind < 0.14) {
        s = 0.02 + rng() * 0.94; t = 0; alongS = true; // midrib
      } else if (kind < 0.34) {
        s = 0.02 + rng() * 0.96; t = 1; alongS = true; // edge
      } else {
        s = 0.06 + Math.floor(rng() * 11) * 0.083 + (rng() - 0.5) * 0.012; t = rng(); alongS = false; // vein
      }
      const p = leafPt(s, t, sgn);
      const x = (alongS ? leafPt(s + 0.01, t, sgn) : leafPt(s, t + 0.02, sgn)).sub(p).normalize();
      const y = new THREE.Vector3().crossVectors(N, x).normalize();
      ramp(GREEN_STOPS, (alongS ? 0.65 : 0.3 + 0.4 * t) + (rng() - 0.5) * 0.15, col);
      push({
        p0: p, x0: x, y0: y,
        color: col,
        delay: 0.7 * clamp01(0.3 * hLeaf + 0.45 * s + 0.2 * rng()),
        size: 0.017 + rng() * 0.009,
        isStem: true,
      });
    }
  }

  return { attributes: A, count, petalCount, stemCount: stemTotal, phraseOf };
}
