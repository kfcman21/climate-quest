/* 3D 기후 디오라마 — Tripo 3D 모델 연계
 *
 * models/ 폴더에 Tripo(https://www.tripo3d.ai)로 만든 GLB 파일을 넣으면 자동으로 사용합니다.
 * 파일이 없으면 내장 로우폴리 모델로 대체합니다. (파일 이름: models/README.md 참고)
 *
 * 위 2D 시뮬레이터의 #year-temp(해당 연도 기온 상승)를 읽어 심각도를 계산하므로
 * app.js와 직접 연결하지 않아도 연도·시나리오 변경에 맞춰 장면이 바뀝니다.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_FILES = {
  bear: 'models/polar-bear.glb',
  penguin: 'models/penguin.glb',
  mountain: 'models/glacier-mountain.glb',
  iceberg: 'models/iceberg.glb'
};

const NOW_T = 1.4;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const col = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t));
const $ = (id) => document.getElementById(id);

const host = $('v3-canvas');
if (host) init();

function init() {
  /* ---------- 렌더러 ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch (e) {
    $('v3-loading').textContent = '이 브라우저에서는 3D(WebGL)를 표시할 수 없어요.';
    return;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9fd3f5, 20, 60);
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 200);
  camera.position.set(9, 6.5, 11);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.6;
  controls.minDistance = 6;
  controls.maxDistance = 26;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.target.set(0, 0.8, 0);
  renderer.domElement.addEventListener('pointerdown', () => { controls.autoRotate = false; });

  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x34506a, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(8, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  scene.add(sun);
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
  sunBall.position.set(-16, 11, -22);
  scene.add(sunBall);

  /* ---------- 모델 로딩 (Tripo GLB → 없으면 null) ---------- */
  const loader = new GLTFLoader();
  const cache = {};
  const usedTripo = new Set();
  function loadModel(key) {
    if (!cache[key]) {
      cache[key] = new Promise((resolve) => {
        loader.load(MODEL_FILES[key], (gltf) => {
          const obj = gltf.scene;
          obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          resolve(obj);
        }, undefined, () => resolve(null));
      });
    }
    return cache[key];
  }
  // 크기를 맞추고 바닥을 y=0, 중심을 원점에 둔 그룹으로 감싼다
  function fit(obj, size) {
    const box = new THREE.Box3().setFromObject(obj);
    const v = box.getSize(new THREE.Vector3());
    obj.scale.multiplyScalar(size / Math.max(v.x, v.y, v.z, 1e-6));
    box.setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
    const g = new THREE.Group(); g.add(obj);
    return g;
  }
  async function getModel(key, size, fallback) {
    const m = await loadModel(key);
    if (m) { usedTripo.add(key); return fit(m.clone(true), size); }
    return fit(fallback(), size);
  }

  /* ---------- 공용 재질/도형 ---------- */
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...extra });
  const ICE = std(0xf7fcff, { roughness: 0.45 });
  const ICE_SIDE = std(0xbfe2f3, { roughness: 0.4 });

  function makeWater(size = 140) {
    const geo = new THREE.PlaneGeometry(size, size, 70, 70);
    geo.rotateX(-Math.PI / 2);
    const mat = std(0x2c6f9c, { roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.94 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    const base = geo.attributes.position.array.slice();
    mesh.userData.tick = (t) => {
      const p = geo.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] = Math.sin(base[i] * 0.6 + t * 1.2) * 0.06 + Math.cos(base[i + 2] * 0.5 + t) * 0.06;
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    };
    return mesh;
  }

  /* 내장 대체 모델 (Tripo 모델이 없을 때) */
  function fallbackBear() {
    const g = new THREE.Group(), fur = std(0xf6f1e4);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), fur); body.scale.set(1.5, 0.95, 0.9); body.position.y = 1.15; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), fur); head.position.set(1.55, 1.45, 0); g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), fur); snout.position.set(2.0, 1.33, 0); g.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), std(0x222222)); nose.position.set(2.27, 1.38, 0); g.add(nose);
    [[-0.2, 0.42], [-0.2, -0.42]].forEach(([y, z]) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), fur); e.position.set(1.45, 1.95 + y + 0.2, z * 0.7); g.add(e); });
    [[1.6, 0.18], [1.6, -0.18]].forEach(([x, z]) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), std(0x111111)); e.position.set(x + 0.28, 1.6, z); g.add(e); });
    [[-0.8, 0.45], [-0.8, -0.45], [0.8, 0.45], [0.8, -0.45]].forEach(([x, z]) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.9, 8), fur); l.position.set(x, 0.45, z); g.add(l);
    });
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  function fallbackPenguin() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.9, 4, 10), std(0x1b2430)); body.position.y = 0.95; g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), std(0xffffff)); belly.scale.set(0.6, 1.25, 0.9); belly.position.set(0.22, 0.85, 0); g.add(belly);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 6), std(0xff9a2e)); beak.rotation.z = -Math.PI / 2; beak.position.set(0.55, 1.6, 0); g.add(beak);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), std(0xffc23a)); cheek.position.set(0.3, 1.62, 0.3); g.add(cheek);
    [0.2, -0.2].forEach((z) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.18), std(0xff9a2e)); f.position.set(0.1, 0.04, z); g.add(f); });
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  function fallbackIceberg() {
    const geo = new THREE.CylinderGeometry(1, 1.15, 1, 7, 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > 0) p.setY(i, y + (Math.sin(i * 12.9) * 0.5 + 0.5) * 0.35);
      p.setX(i, p.getX(i) * (0.9 + Math.sin(i * 7.3) * 0.12));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, ICE); m.castShadow = true;
    return m;
  }
  function fallbackMountain() {
    const geo = new THREE.PlaneGeometry(14, 14, 90, 90);
    geo.rotateX(-Math.PI / 2);
    const peaks = [[0, -1.2, 5.2, 2.2], [-3.2, -2.5, 3.6, 1.8], [3.4, -2.2, 3.9, 1.9], [-1.5, 2.4, 1.8, 2.4], [4.8, 1.8, 2.2, 2], [-5, 1, 2.4, 2.2]];
    const p = geo.attributes.position;
    const colors = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let h = 0;
      for (const [px, pz, ph, pw] of peaks) h += ph * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (2 * pw * pw));
      // 빙하 계곡 (봉우리 앞쪽으로 파인 골짜기)
      h -= 1.1 * Math.exp(-((x - 0.3) ** 2) / 0.9) * clamp((z + 0.5) / 4);
      h += (Math.sin(x * 3.1) * Math.cos(z * 2.7)) * 0.12;
      p.setY(i, Math.max(0, h));
      const c = col(0x6b5a48, 0x7d8794, clamp(h / 4));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /* ---------- 장면 1: 북극 ---------- */
  async function buildArctic() {
    const g = new THREE.Group();
    const water = makeWater(); g.add(water);
    const defs = [
      { x: 0, z: 0, r: 2.6, th: 9, main: true }, { x: -4.6, z: -1.8, r: 1.7, th: 0.6 }, { x: 4.2, z: -2.4, r: 1.5, th: 0.45 },
      { x: -3.5, z: 3.2, r: 1.6, th: 0.75 }, { x: 3.6, z: 2.8, r: 1.3, th: 0.35 }, { x: 0.5, z: -5, r: 1.8, th: 0.5 },
      { x: -7, z: 1.2, r: 1.2, th: 0.3 }, { x: 7, z: 0.4, r: 1.4, th: 0.4 }, { x: 1.5, z: 5.5, r: 1.1, th: 0.25 }
    ];
    const floes = defs.map((d, i) => {
      const geo = new THREE.CylinderGeometry(d.r, d.r * 1.08, 0.45, 9 + (i % 3));
      const m = new THREE.Mesh(geo, [ICE_SIDE, ICE, ICE_SIDE]);
      m.position.set(d.x, 0.1, d.z); m.rotation.y = i;
      m.castShadow = m.receiveShadow = true;
      m.userData = d; g.add(m);
      return m;
    });
    const bear = await getModel('bear', 1.9, fallbackBear);
    bear.position.set(0, 0.33, 0); bear.rotation.y = -0.6;
    g.add(bear);
    return {
      group: g, water,
      update(s) {
        floes.forEach((m) => {
          const d = m.userData;
          const k = d.main ? Math.max(0.42, 1 - s * 0.62) : clamp(1 - s / d.th);
          m.visible = k > 0.03;
          m.scale.set(Math.max(k, 0.03), 0.5 + 0.5 * k, Math.max(k, 0.03));
        });
        water.material.color.copy(col(0x2f78a8, 0x123a58, s));
        bear.position.y = 0.1 + 0.23 * (0.5 + 0.5 * Math.max(0.42, 1 - s * 0.62));
      },
      warn: (s) => s > 0.66 ? '⚠ 여름철 해빙 소멸 — 북극곰이 사냥할 얼음이 사라져요' : '',
      desc: '북극 바다의 해빙은 북극곰이 물범을 사냥하는 발판이에요. 온도가 오를수록 얼음판이 작아지고 흩어집니다.'
    };
  }

  /* ---------- 장면 2: 남극 ---------- */
  async function buildAntarctic() {
    const g = new THREE.Group();
    const water = makeWater(); g.add(water);
    const inland = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), ICE);
    inland.scale.set(9, 2.6, 12); inland.position.set(-13, -0.6, 0); inland.receiveShadow = true; g.add(inland);
    const shelfGeo = new THREE.BoxGeometry(1, 1.3, 9, 1, 1, 6);
    const shelf = new THREE.Mesh(shelfGeo, [ICE_SIDE, ICE_SIDE, ICE, ICE_SIDE, ICE_SIDE, ICE_SIDE]);
    shelf.castShadow = shelf.receiveShadow = true; g.add(shelf);
    const cracks = new THREE.Group(); g.add(cracks);
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3 + i * 0.6), std(0x4f8fb8));
      c.rotation.y = 0.2 * (i % 2 ? 1 : -1); cracks.add(c);
    }
    const bergs = [];
    for (let i = 0; i < 7; i++) {
      const b = await getModel('iceberg', 1.2 + ((i * 37) % 10) / 10, fallbackIceberg);
      b.rotation.y = i * 1.7;
      g.add(b); bergs.push(b);
    }
    const penguins = [];
    for (let i = 0; i < 9; i++) {
      const p = await getModel('penguin', 0.75, fallbackPenguin);
      p.rotation.y = Math.PI / 2 + Math.sin(i * 3) * 0.6;
      g.add(p); penguins.push(p);
    }
    return {
      group: g, water,
      update(s) {
        const L = lerp(10, 3.2, s), x0 = -6.5;
        shelf.scale.x = L; shelf.position.set(x0 + L / 2, 0.45, 0);
        const edge = x0 + L;
        cracks.children.forEach((c, i) => {
          c.visible = s > 0.2 + i * 0.12;
          c.position.set(edge - 1 - i * 1.3, 1.11, (i % 2 ? 0.8 : -0.6));
        });
        const bn = Math.round(s * 7);
        bergs.forEach((b, i) => {
          b.visible = i < bn;
          b.position.set(edge + 1.6 + (i % 4) * 1.9, -0.25, -3.2 + Math.floor(i / 4) * 4.2 + ((i * 1.7) % 1.6));
        });
        const pn = Math.round(9 * (1 - s * 0.85));
        penguins.forEach((p, i) => {
          p.visible = i < pn;
          const span = Math.max(1, L - 1.6);
          p.position.set(x0 + 0.8 + ((i * 0.37) % 1) * span, 1.1, -3.4 + (i % 5) * 1.6);
        });
        water.material.color.copy(col(0x2c6f9c, 0x173d5e, s));
      },
      warn: (s) => s > 0.6 ? '⚠ 빙붕 붕괴 가속 — 빙산이 떨어져 나가고 펭귄 서식지가 줄어요' : '',
      desc: '남극 빙붕은 내륙의 빙하가 바다로 흘러드는 것을 막는 "코르크 마개"예요. 빙붕이 무너지면 해수면 상승이 빨라집니다.'
    };
  }

  /* ---------- 장면 3: 히말라야 ---------- */
  async function buildHimalaya() {
    const g = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 48), std(0x5d8a4c));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; g.add(ground);
    const mountain = await getModel('mountain', 13, fallbackMountain);
    g.add(mountain);
    mountain.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mountain);
    // 설선 위만 하얗게 덮는 '눈' 레이어 (클리핑 평면)
    const snowPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fcff, roughness: 0.55, flatShading: true, clippingPlanes: [snowPlane], polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const meshes = [];
    mountain.traverse((o) => { if (o.isMesh) meshes.push(o); });
    meshes.forEach((o) => { const snow = new THREE.Mesh(o.geometry, snowMat); snow.receiveShadow = true; o.add(snow); });
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 32), std(0x49b3c9, { roughness: 0.2 }));
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(0.3, 0.04, lerp(box.max.z, 0, 0.18));
    g.add(lake);
    const houses = new THREE.Group();
    [[3.5, 6.8], [4.6, 6.2], [5.4, 7.2]].forEach(([x, z]) => {
      const h = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.5), std(0xc9845a)); b.position.y = 0.22; h.add(b);
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.35, 4), std(0x8a3f2a)); r.position.y = 0.62; r.rotation.y = Math.PI / 4; h.add(r);
      h.position.set(x, 0, Math.min(z, box.max.z + 3)); h.traverse((o) => { o.castShadow = true; }); houses.add(h);
    });
    g.add(houses);
    const yMin = box.min.y, yMax = box.max.y;
    return {
      group: g, water: null,
      update(s) {
        snowPlane.constant = -lerp(yMin + (yMax - yMin) * 0.3, yMin + (yMax - yMin) * 0.86, s);
        const r = lerp(0.35, 2.6, s);
        lake.scale.set(r * 1.25, r, 1);
        ground.material.color.copy(col(0x5d8a4c, 0x8a7a4c, s));
      },
      warn: (s) => s > 0.45 ? '⚠ 빙하호 범람(GLOF) 위험 — 커진 빙하호가 하류 마을을 위협해요' : '',
      desc: '히말라야의 눈과 빙하는 약 20억 명이 기대어 사는 강의 수원이에요. 설선이 올라가고 빙하가 녹은 물이 빙하호에 고입니다.'
    };
  }

  /* ---------- 장면 전환 ---------- */
  const BUILDERS = { arctic: buildArctic, antarctic: buildAntarctic, himalaya: buildHimalaya };
  const built = {};
  let cur = null, curKey = '', sNow = -1, sTarget = 0;

  async function show(key) {
    curKey = key;
    $('v3-loading').hidden = false;
    if (!built[key]) built[key] = await BUILDERS[key]();
    if (curKey !== key) return;
    if (cur) scene.remove(cur.group);
    cur = built[key];
    scene.add(cur.group);
    sNow = -1;
    $('v3-loading').hidden = true;
    $('v3-desc').textContent = cur.desc;
    document.querySelectorAll('.v3-tabs button').forEach((b) => {
      const on = b.dataset.v3 === key;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    updateSource();
    render();
  }

  function updateSource() {
    const need = { arctic: ['bear'], antarctic: ['penguin', 'iceberg'], himalaya: ['mountain'] }[curKey] || [];
    const tripo = need.filter((k) => usedTripo.has(k));
    $('v3-src').innerHTML = tripo.length
      ? `<b>Tripo 3D</b> 모델 사용 중 (${tripo.map((k) => MODEL_FILES[k].replace('models/', '')).join(', ')})`
      : '기본 3D 모델 · <a href="https://github.com/" data-readme>Tripo GLB를 models/ 폴더에 넣으면 자동 교체</a>';
    const a = $('v3-src').querySelector('[data-readme]');
    if (a) a.href = 'models/README.md';
  }

  /* ---------- 2D 시뮬레이터와 연동 ---------- */
  function readTemp() {
    const t = parseFloat(($('year-temp')?.textContent || '').replace('+', ''));
    return isNaN(t) ? NOW_T : t;
  }
  function syncFromSim() {
    const T = readTemp();
    sTarget = clamp((T - NOW_T) / 3.0);
    $('v3-temp').textContent = `+${T.toFixed(2)}°C`;
    $('v3-temp').style.color = $('year-temp')?.style.color || '';
    $('v3-year').textContent = `${$('year-val')?.textContent || ''}년`;
    const yr = $('year'), mine = $('v3-year-range');
    if (yr && mine && document.activeElement !== mine) mine.value = yr.value;
    render();
  }
  ['year-temp', 'year-val'].forEach((id) => {
    const el = $(id);
    if (el) new MutationObserver(syncFromSim).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const myRange = $('v3-year-range');
  if (myRange) myRange.addEventListener('input', () => {
    const yr = $('year');
    if (!yr) return;
    yr.value = myRange.value;
    yr.dispatchEvent(new Event('input', { bubbles: true }));
  });

  function applySeverity(s) {
    if (!cur) return;
    cur.update(s);
    scene.background = col(0x9fd3f5, 0xe39a74, s);
    scene.fog.color.copy(scene.background);
    sun.color.copy(col(0xffffff, 0xffb27a, s));
    sun.intensity = lerp(2.2, 2.9, s);
    hemi.color.copy(col(0xdff2ff, 0xffd8b8, s));
    sunBall.material.color.copy(col(0xfff3c4, 0xff7a2e, s));
    sunBall.scale.setScalar(lerp(1, 1.8, s));
    const w = cur.warn(s);
    $('v3-warn').hidden = !w;
    $('v3-warn').textContent = w;
  }

  /* ---------- 루프 (화면에 보일 때만) ---------- */
  let visible = false, raf = 0;
  const clock = new THREE.Clock();
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function frame() {
    raf = 0;
    const t = clock.getElapsedTime();
    if (sNow < 0) sNow = sTarget;
    sNow += (sTarget - sNow) * 0.08;
    if (Math.abs(sTarget - sNow) < 0.0005) sNow = sTarget;
    applySeverity(sNow);
    if (cur && cur.water) cur.water.userData.tick(t);
    controls.update();
    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(frame);
  }
  function render() { if (!raf) raf = requestAnimationFrame(frame); }
  new ResizeObserver(() => { resize(); render(); }).observe(host);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) render(); }, { threshold: 0.05 }).observe(host);

  document.querySelectorAll('.v3-tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.v3)));
  const reset = $('v3-reset');
  if (reset) reset.addEventListener('click', () => { camera.position.set(9, 6.5, 11); controls.target.set(0, 0.8, 0); controls.autoRotate = true; render(); });

  resize();
  syncFromSim();
  show('arctic');
}
