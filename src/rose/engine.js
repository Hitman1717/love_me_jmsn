import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildAtlas, ATLAS_W, ATLAS_H } from './atlas';
import { buildRose } from './geometry';
import { vertexShader, fragmentShader, petalVertexShader, petalFragmentShader } from './shaders';
import { cameraAt, uniformsAt, END } from './timeline';
import { READ_LANGS } from './phrases';

/**
 * Owns the WebGL side: renderer, the instanced word-rose, camera choreography.
 * Everything visual is a pure function of the timeline time t, so seeking is free.
 */
export function createEngine(canvas, { phrases, onTick, songTime, startTime = 0, frozen = false, autoplay = true }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // pure black: the composer's render target clears without colour conversion,
  // and black is the only value that survives that unchanged
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);

  const atlas = buildAtlas(phrases);
  const rose = buildRose(phrases.length, atlas.rects);

  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  for (const [name, { array, size }] of Object.entries(rose.attributes)) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(array, size));
  }
  geo.instanceCount = rose.count;

  const uniforms = {
    uTime: { value: 0 },
    uGather: { value: 0 },
    uStem: { value: 0 },
    uOpen: { value: 0 },
    uPulse: { value: 0 },
    uHighlight: { value: -1 },
    uHighlightAmt: { value: 0 },
    uOpacity: { value: 1 },
    uAtlas: { value: atlas.texture },
    uAtlasSize: { value: new THREE.Vector2(ATLAS_W, ATLAS_H) },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const surfGeo = new THREE.BufferGeometry();
  surfGeo.setIndex(rose.surface.index);
  surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(rose.surface.p1, 3));
  surfGeo.setAttribute('aP0', new THREE.Float32BufferAttribute(rose.surface.p0, 3));
  surfGeo.setAttribute('aP1', surfGeo.attributes.position);
  surfGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(rose.surface.color, 3));
  surfGeo.setAttribute('aInfo', new THREE.Float32BufferAttribute(rose.surface.info, 3));
  surfGeo.setAttribute('aKind', new THREE.Float32BufferAttribute(rose.surface.kind, 2));
  const surfMat = new THREE.ShaderMaterial({
    vertexShader: petalVertexShader,
    fragmentShader: petalFragmentShader,
    uniforms, // shared with the words
    side: THREE.DoubleSide,
    polygonOffset: true, // sit just behind the words
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const surface = new THREE.Mesh(surfGeo, surfMat);
  surface.frustumCulled = false;
  scene.add(surface);

  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = 4; // smooth petal edges
  composer.renderTarget2.samples = 4;
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.4, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 1.2;
  controls.maxDistance = 14;
  controls.autoRotateSpeed = 0.5;

  const readPhraseIdx = READ_LANGS.map((l) => phrases.findIndex((p) => p.lang === l));

  let width = 1, height = 1;
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    width = Math.max(1, Math.floor(r.width));
    height = Math.max(1, Math.floor(r.height));
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement);
  resize();

  let t = startTime;
  let playing = !frozen && autoplay;
  let free = false; // after the film ends the user can orbit
  let last = performance.now();
  let raf = 0;
  const camPos = new THREE.Vector3();
  const camTgt = new THREE.Vector3();

  function applyTimeline() {
    const u = uniformsAt(t, readPhraseIdx);
    uniforms.uGather.value = u.gather;
    uniforms.uStem.value = u.stem;
    uniforms.uOpen.value = u.open;
    uniforms.uPulse.value = u.pulse;
    uniforms.uHighlight.value = u.highlight;
    uniforms.uHighlightAmt.value = u.highlightAmt;
    if (!free) {
      cameraAt(t, camPos, camTgt);
      // narrow (portrait) screens: pull back so the rose still fits
      const fit = Math.max(1, 0.7 / camera.aspect);
      camPos.sub(camTgt).multiplyScalar(fit).add(camTgt);
      camera.position.copy(camPos);
      camera.lookAt(camTgt);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    uniforms.uTime.value += dt;
    if (playing && t < END) {
      t += dt;
      // While the song plays it is the master clock: ease out small drift, jump over big gaps.
      const st = songTime?.();
      if (st != null) t += Math.abs(st - t) > 0.25 ? st - t : (st - t) * 0.15;
      t = Math.max(0, Math.min(END, t));
    }
    if (t >= END && !free && !frozen) {
      free = true;
      controls.target.copy(camTgt);
      controls.enabled = true;
      controls.autoRotate = true;
      controls.update();
    }
    applyTimeline();
    if (free) controls.update();
    composer.render();
    onTick?.(t);
  }
  raf = requestAnimationFrame(frame);

  return {
    counts: { count: rose.count, petalCount: rose.petalCount, stemCount: rose.stemCount },
    play() {
      playing = !frozen;
    },
    seek(nt) {
      t = Math.max(0, Math.min(END, nt));
      free = false;
      controls.enabled = false;
      controls.autoRotate = false;
      playing = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      geo.dispose();
      quad.dispose();
      material.dispose();
      surfGeo.dispose();
      surfMat.dispose();
      atlas.texture.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
