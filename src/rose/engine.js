import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildAtlas, ATLAS_W, ATLAS_H } from './atlas';
import { buildRose, BOUQUET_LEAVES } from './geometry';
import { rosePlacements, placementMatrix, buildWrap, buildRibbon } from './bouquet';
import { vertexShader, fragmentShader, petalVertexShader, petalFragmentShader } from './shaders';
import { cameraAt, uniformsAt, bloomSince, END } from './timeline';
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

  const uniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uHighlight: { value: -1 },
    uHighlightAmt: { value: 0 },
    uOpacity: { value: 1 },
    uAtlas: { value: atlas.texture },
    uAtlasSize: { value: new THREE.Vector2(ATLAS_W, ATLAS_H) },
  };
  const trash = [quad];

  /** Uploads one built shape (words + solid surface) so several objects can share it. */
  function upload(shape) {
    const words = new THREE.InstancedBufferGeometry();
    words.index = quad.index;
    words.setAttribute('position', quad.attributes.position);
    words.setAttribute('uv', quad.attributes.uv);
    for (const [name, { array, size }] of Object.entries(shape.attributes)) {
      words.setAttribute(name, new THREE.InstancedBufferAttribute(array, size));
    }
    words.instanceCount = shape.count;
    const solid = new THREE.BufferGeometry();
    const s = shape.surface;
    const attr = (array, size) => new THREE.Float32BufferAttribute(array, size);
    solid.setIndex(s.index);
    solid.setAttribute('position', attr(s.p1, 3));
    solid.setAttribute('aP0', attr(s.p0, 3));
    solid.setAttribute('aP1', solid.attributes.position);
    solid.setAttribute('aColor', attr(s.color, 3));
    solid.setAttribute('aInfo', attr(s.info, 3));
    solid.setAttribute('aKind', attr(s.kind, 2));
    trash.push(words, solid);
    return { words, solid };
  }

  /** Adds an uploaded shape to the scene with its own growth; everything else is shared. */
  function plant({ words, solid }, matrix, calm = 1) {
    const own = { uGather: { value: 0 }, uStem: { value: 0 }, uOpen: { value: 0 }, uCalm: { value: calm } };
    const shared = { ...uniforms, ...own };
    const wordMat = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: shared,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const solidMat = new THREE.ShaderMaterial({
      vertexShader: petalVertexShader, fragmentShader: petalFragmentShader, uniforms: shared,
      side: THREE.DoubleSide,
      polygonOffset: true, // sit just behind the words
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    trash.push(wordMat, solidMat);
    const group = new THREE.Group();
    for (const mesh of [new THREE.Mesh(words, wordMat), new THREE.Mesh(solid, solidMat)]) {
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    if (matrix) group.applyMatrix4(matrix);
    scene.add(group);
    return {
      set(gather, stem, open) {
        own.uGather.value = gather;
        own.uStem.value = stem;
        own.uOpen.value = open;
        group.visible = gather > 0 || stem > 0;
      },
    };
  }

  const hero = plant(upload(rose), null, 0);
  // Two different roses, turned every which way, are enough for a varied bouquet. They are
  // seen from further off, so larger words and a coarser surface look the same and draw faster.
  const variants = [23, 31].map((seed) => buildRose(phrases.length, atlas.rects, {
    seed, leaves: BOUQUET_LEAVES, textScale: 1.45, detail: 0.55,
  }));
  const variantGeo = variants.map(upload);
  const extras = rosePlacements().map((place, i) => ({
    ...place,
    count: variants[i % 2].count,
    plant: plant(variantGeo[i % 2], placementMatrix(place)),
  }));
  const wrapShape = buildWrap(phrases.length, atlas.rects);
  const ribbonShape = buildRibbon(phrases.length, atlas.rects);
  const wrap = plant(upload(wrapShape));
  const ribbon = plant(upload(ribbonShape));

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
  controls.maxDistance = 30;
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
    hero.set(u.gather, u.stem, u.open);
    const b = u.bouquet;
    for (const e of extras) {
      const { grow, beat } = b.rings[e.ring];
      e.plant.set(grow, grow, e.open * bloomSince(t - beat - e.lag));
    }
    wrap.set(0, b.wrap, 0);
    ribbon.set(0, b.ribbon, 0);
    uniforms.uPulse.value = u.pulse;
    uniforms.uHighlight.value = u.highlight;
    uniforms.uHighlightAmt.value = u.highlightAmt;
    if (!free) {
      cameraAt(t, camPos, camTgt);
      // narrow (portrait) screens: pull back so the rose still fits
      const fit = Math.max(1, (0.7 + 0.25 * u.bouquet.amount) / camera.aspect);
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
    counts: {
      rose: rose.count,
      petalCount: rose.petalCount,
      stemCount: rose.stemCount,
      extras: extras.length,
      rings: [0, 1].map((r) => extras.filter((e) => e.ring === r).reduce((n, e) => n + e.count, 0)),
      wrap: wrapShape.count,
      ribbon: ribbonShape.count,
      count: rose.count + extras.reduce((n, e) => n + e.count, 0) + wrapShape.count + ribbonShape.count,
    },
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
      trash.forEach((x) => x.dispose());
      atlas.texture.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
