export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uGather;
uniform float uStem;
uniform float uOpen;
uniform float uPulse;
uniform float uCalm; // 1: hide words until they are close to landing
uniform float uHighlight;
uniform float uHighlightAmt;
uniform vec2 uAtlasSize;

attribute vec3 aScatter;
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aX0;
attribute vec3 aX1;
attribute vec3 aY0;
attribute vec3 aY1;
attribute vec3 aColor;
attribute vec4 aMeta;   // phrase, delay, size, isStem
attribute vec4 aRect;   // atlas u0 v0 u1 v1

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

const float FLIGHT = 0.3;
const float PRE = 0.12;

void main() {
  float prog = mix(uGather, uStem, aMeta.w);
  float rel = prog - aMeta.y;
  float appear = clamp((rel + PRE) / PRE, 0.0, 1.0);
  float p = clamp(rel / FLIGHT, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);

  // resting place on the rose: blend closed bud -> open bloom
  vec3 target = mix(aP0, aP1, uOpen);
  vec3 tx = normalize(mix(aX0, aX1, uOpen) + vec3(1e-5));
  vec3 ty = mix(aY0, aY1, uOpen);
  ty = normalize(ty - dot(ty, tx) * tx + vec3(1e-5));

  // floating in the dark before it is woven in
  float seed = aMeta.y * 91.7 + aMeta.x * 3.1;
  vec3 drift = vec3(
    sin(uTime * 0.31 + seed),
    sin(uTime * 0.23 + seed * 1.7) * 0.7,
    cos(uTime * 0.27 + seed * 0.6)) * 0.2;
  vec3 sc = aScatter + drift;

  // camera axes in this rose's own space (model matrices only rotate and move)
  vec3 camR = vec3(modelViewMatrix[0][0], modelViewMatrix[1][0], modelViewMatrix[2][0]);
  vec3 camU = vec3(modelViewMatrix[0][1], modelViewMatrix[1][1], modelViewMatrix[2][1]);

  vec3 c = mix(sc, target, p);
  float sw = sin(3.14159 * p);
  vec3 tang = normalize(vec3(-c.z, 0.0, c.x) + vec3(1e-4, 0.0, 0.0));
  c += tang * sw * 0.5 + vec3(0.0, sw * 0.25, 0.0);

  vec3 X = normalize(mix(camR, tx, p));
  vec3 Y = mix(camU, ty, p);
  Y = normalize(Y - dot(Y, X) * X + vec3(1e-5));

  float isHl = 1.0 - step(0.5, abs(aMeta.x - uHighlight));
  float hl = isHl * uHighlightAmt;
  // only ~1 in 12 words drifts visibly in the dark; the rest fade in mid-flight
  float floater = step(fract(aMeta.y * 173.13 + aMeta.x * 0.371), 0.085);
  float vis = mix(max(floater * appear, smoothstep(0.05, 0.6, p)), smoothstep(0.72, 0.97, p), uCalm);
  vec2 px = (aRect.zw - aRect.xy) * uAtlasSize;
  float aspect = px.x / px.y;
  float size = aMeta.z * mix(1.6, 1.0, p) * (1.0 + hl * 0.15);

  // aX0/aX1 carry a width scale in their length (words are narrower on the closed bud)
  float squeeze = mix(1.0, mix(length(aX0), length(aX1), uOpen), p);
  vec3 world = c + X * (position.x * size * aspect * squeeze) + Y * (position.y * size);
  vec4 mv = modelViewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mv;

  vUv = mix(aRect.xy, aRect.zw, uv);
  vec3 col = mix(aColor, vec3(1.0, 0.86, 0.6) * 0.85, hl);
  float dim = 1.0 - 0.72 * uHighlightAmt * (1.0 - isHl);
  vColor = col * dim * mix(1.2, 1.0, aMeta.w) * (1.0 + 0.35 * uPulse * (1.0 - aMeta.w));

  float nearFade = smoothstep(0.1, 0.45, -mv.z);
  vAlpha = vis * nearFade * mix(0.75, 1.0, p);
}
`;

export const fragmentShader = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float a = min(1.0, texture2D(uAtlas, vUv).r * vAlpha * uOpacity);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}
`;

export const petalVertexShader = /* glsl */ `
uniform float uOpen;
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aColor;
attribute vec3 aInfo; // u, v, layer (0 heart .. 1 outside)
attribute vec2 aKind; // 0 petal, 1 leaf, 2 stem, 3 sepal, 4 paper/ribbon; delay
varying vec3 vColor;
varying vec3 vInfo;
varying vec2 vKind;
void main() {
  vColor = aColor;
  vInfo = aInfo;
  vKind = aKind;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(aP0, aP1, uOpen), 1.0);
}
`;

export const petalFragmentShader = /* glsl */ `
uniform float uGather;
uniform float uStem;
uniform float uPulse;
uniform float uHighlightAmt;
varying vec3 vColor;
varying vec3 vInfo;
varying vec2 vKind;

const float STALK = 0.1; // keep in step with geometry.js
const float VEINS = 10.0;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float green = step(0.5, vKind.x);
  // dissolve in as the words on this part land
  float k = mix(
    smoothstep(0.25, 0.65, uGather - 0.35 * vInfo.z),
    smoothstep(0.12, 0.3, uStem - vKind.y), green);
  if (hash(floor(vInfo.xy * 90.0) + vInfo.z * 17.0) >= k) discard;
  // a dark outline separates each petal from the one behind it
  float gap = smoothstep(0.0, 0.035, min(1.0 - vInfo.y, (1.0 - abs(vInfo.x)) * 0.8));
  float body = 0.3 * gap * smoothstep(0.0, 0.5, vInfo.y + 0.15);
  float edge = 1.0 - abs(vInfo.x);
  if (vKind.x > 3.5) {
    body = 0.42 * smoothstep(0.0, 0.03, edge);
  } else if (vKind.x > 2.5) {
    body = 0.3 * smoothstep(0.0, 0.25, edge);
  } else if (vKind.x > 1.5) {
    body = 0.3;
  } else if (vKind.x > 0.5) {
    // leaf blade: dark between bright veins, with a light serrated edge
    float b = (vInfo.y - STALK) / (1.0 - STALK);
    float row = b * VEINS;
    float vein = 1.0 - smoothstep(0.03, 0.1, abs(row - floor(row + 0.5)));
    vein *= step(0.0, b) * smoothstep(0.0, 0.2, edge);
    float rib = 1.0 - smoothstep(0.02, 0.05, abs(vInfo.x));
    rib = max(rib, 1.0 - step(0.0, b));
    float lip = 1.0 - smoothstep(0.03, 0.07, edge);
    body = 0.22 + 0.75 * max(rib, max(0.65 * vein, 0.7 * lip));
  }
  gl_FragColor = vec4(vColor * body * (1.0 + 0.35 * uPulse * (1.0 - green)) * (1.0 - 0.72 * uHighlightAmt), 1.0);
}
`;
