export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uGather;
uniform float uStem;
uniform float uOpen;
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

  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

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
  float vis = max(floater * appear, smoothstep(0.05, 0.6, p));
  vec2 px = (aRect.zw - aRect.xy) * uAtlasSize;
  float aspect = px.x / px.y;
  // long phrases get smaller once woven, so they hug the surface instead of sticking out
  float base = mix(aMeta.z, min(aMeta.z, 0.24 / aspect), p);
  float size = base * mix(1.6, 1.0, p) * (1.0 + hl * 0.9);

  vec3 world = c + X * (position.x * size * aspect) + Y * (position.y * size);
  vec4 mv = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mv;

  vUv = mix(aRect.xy, aRect.zw, uv);
  vec3 col = mix(aColor, vec3(1.0, 0.96, 0.97) * 1.7, hl);
  float dim = 1.0 - 0.72 * uHighlightAmt * (1.0 - isHl);
  vColor = col * dim;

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
  float a = texture2D(uAtlas, vUv).r * vAlpha * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}
`;
