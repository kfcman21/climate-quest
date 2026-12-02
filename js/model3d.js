/* 3D 기후 디오라마 — Tripo 3D 연계 & 실시간 기상 파티클
 *
 * 1) models/ 폴더에 Tripo(https://studio.tripo3d.ai)에서 만든 GLB 파일을 넣으면 자동 적용됩니다.
 * 2) 브라우저에서 GLB 파일을 바로 드래그 앤 드롭하거나 슬롯별 버튼으로 선택해 즉시 체험할 수 있습니다.
 * 3) 파일이 없을 때는 내장 로우폴리 3D 모델로 자동 대체됩니다.
 * 4) 위 2D 시뮬레이터의 #year-temp / #year-val을 감지해 연도·실천 변화에 맞춰 실시간 연동됩니다.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const TRIPO_SLOTS = [
  {
    key: 'bear',
    scene: 'arctic',
    label: '❄️ 북극곰',
    file: 'models/polar-bear.glb',
    prompt: 'cute low-poly polar bear standing on four legs, white fur, stylized game asset, clean topology'
  },
  {
    key: 'penguin',
    scene: 'antarctic',
    label: '🧊 황제펭귄',
    file: 'models/penguin.glb',
    prompt: 'cute low-poly emperor penguin standing upright, black white yellow neck, stylized game asset'
  },
  {
    key: 'iceberg',
    scene: 'antarctic',
    label: '🧊 남극 빙산',
    file: 'models/iceberg.glb',
    prompt: 'low-poly tabular iceberg, flat top, white and light blue glacial ice, stylized diorama prop'
  },
  {
    key: 'mountain',
    scene: 'himalaya',
    label: '🏔️ 히말라야 산맥',
    file: 'models/glacier-mountain.glb',
    prompt: 'low-poly rocky mountain range with central valley, bare gray stone, no snow, stylized diorama'
  },
  {
    key: 'city',
    scene: 'coast',
    label: '🌊 해안 도시',
    file: 'models/coastal-city.glb',
    prompt: 'low-poly coastal city skyline buildings block on flat base, stylized diorama, clean geometry'
  },
  {
    key: 'tree',
    scene: 'wildfire',
    label: '🔥 침엽수 소나무',
    file: 'models/pine-tree.glb',
    prompt: 'low-poly stylized pine tree with layered green foliage and brown trunk, game asset'
  }
];

const MODEL_FILES = Object.fromEntries(TRIPO_SLOTS.map((s) => [s.key, s.file]));
const SCENE_PRIMARY_SLOT = {
  arctic: 'bear',
  antarctic: 'penguin',
  himalaya: 'mountain',
  coast: 'city',
  wildfire: 'tree'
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
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  } catch (e) {
    $('v3-loading').textContent = '이 브라우저에서는 3D(WebGL)를 표시할 수 없어요.';
    return;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9fd3f5, 22, 62);
  const camera = new THREE.PerspectiveCamera(40, 16 / 8, 0.1, 200);
  camera.position.set(10, 6.8, 11.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.65;
  controls.minDistance = 5.5;
  controls.maxDistance = 28;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.target.set(0, 0.9, 0);

  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x34506a, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(9, 13, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 });
  scene.add(sun);

  const sunBall = new THREE.Mesh(
    new THREE.SphereGeometry(1.3, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false })
  );
  sunBall.position.set(-16, 11.5, -22);
  scene.add(sunBall);

  /* ---------- GLB 로더 (Draco 압축 Tripo GLB 완벽 지원) ---------- */
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
  loader.setDRACOLoader(draco);

  const cache = {};
  const customUrls = {};
  const usedTripo = new Set();

  function loadModel(key) {
    if (!cache[key]) {
      const url = customUrls[key] || MODEL_FILES[key];
      cache[key] = new Promise((resolve) => {
        loader.load(
          url,
          (gltf) => {
            const obj = gltf.scene;
            obj.traverse((o) => {
              if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
              }
            });
            resolve(obj);
          },
          undefined,
          () => resolve(null)
        );
      });
    }
    return cache[key];
  }

  // 크기를 맞추고 바닥을 y=0, 중심을 원점에 둔 그룹으로 정규화
  function fit(obj, size) {
    const box = new THREE.Box3().setFromObject(obj);
    const v = box.getSize(new THREE.Vector3());
    obj.scale.multiplyScalar(size / Math.max(v.x, v.y, v.z, 1e-6));
    box.setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    obj.position.x -= c.x;
    obj.position.z -= c.z;
    obj.position.y -= box.min.y;
    const g = new THREE.Group();
    g.add(obj);
    return g;
  }

  async function getModel(key, size, fallback) {
    const m = await loadModel(key);
    if (m) {
      usedTripo.add(key);
      return fit(m.clone(true), size);
    }
    return fit(fallback(), size);
  }

  /* ---------- 공용 재질·물결·파티클 ---------- */
  const std = (color, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...extra });
  const ICE = std(0xf7fcff, { roughness: 0.42 });
  const ICE_SIDE = std(0xbfe2f3, { roughness: 0.38 });

  function makeWater(size = 140, yBase = 0) {
    const geo = new THREE.PlaneGeometry(size, size, 64, 64);
    geo.rotateX(-Math.PI / 2);
    const mat = std(0x2c6f9c, { roughness: 0.24, metalness: 0.12, transparent: true, opacity: 0.92 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = yBase;
    mesh.receiveShadow = true;
    const base = geo.attributes.position.array.slice();
    mesh.userData.amp = 0.06;
    mesh.userData.tick = (t) => {
      const p = geo.attributes.position.array;
      const a = mesh.userData.amp;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] = Math.sin(base[i] * 0.55 + t * 1.4) * a + Math.cos(base[i + 2] * 0.5 + t * 1.1) * a;
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    };
    return mesh;
  }

  // 3D 파티클 생성기 (snow | rain | ember)
  function makeParticles(kind, count = 220) {
    const pos = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 20;
      pos[i * 3 + 1] = Math.random() * 11;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 20;
      spd[i] = 0.6 + Math.random() * 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const color = kind === 'snow' ? 0xffffff : kind === 'rain' ? 0x9cd4ff : 0xff7b29;
    const size = kind === 'snow' ? 0.16 : kind === 'rain' ? 0.13 : 0.22;
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const pts = new THREE.Points(geo, mat);
    pts.userData.tick = (dt, t) => {
      if (mat.opacity <= 0.02) return;
      const arr = geo.attributes.position.array;
      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        if (kind === 'snow') {
          arr[idx] += Math.sin(t + i) * dt * 0.35;
          arr[idx + 1] -= dt * 1.2 * spd[i];
          if (arr[idx + 1] < 0) arr[idx + 1] = 11;
        } else if (kind === 'rain') {
          arr[idx] -= dt * 2.4;
          arr[idx + 1] -= dt * 12.0 * spd[i];
          if (arr[idx + 1] < 0) {
            arr[idx] = (Math.random() - 0.5) * 20;
            arr[idx + 1] = 11;
          }
        } else {
          arr[idx] += Math.sin(t * 2 + i) * dt * 0.65;
          arr[idx + 1] += dt * 2.4 * spd[i];
          if (arr[idx + 1] > 10) {
            arr[idx] = (Math.random() - 0.5) * 11;
            arr[idx + 1] = 0.2;
            arr[idx + 2] = (Math.random() - 0.5) * 11;
          }
        }
      }
      geo.attributes.position.needsUpdate = true;
    };
    return pts;
  }

  /* ---------- 내장 대체 로우폴리 3D 모델 ---------- */
  function fallbackBear() {
    const g = new THREE.Group(), fur = std(0xf6f1e4);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), fur); body.scale.set(1.5, 0.95, 0.9); body.position.y = 1.15; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), fur); head.position.set(1.55, 1.45, 0); g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), fur); snout.position.set(2.0, 1.33, 0); g.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), std(0x222222)); nose.position.set(2.27, 1.38, 0); g.add(nose);
    [[-0.2, 0.42], [-0.2, -0.42]].forEach(([y, z]) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), fur);
      e.position.set(1.45, 1.95 + y + 0.2, z * 0.7); g.add(e);
    });
    [[1.6, 0.18], [1.6, -0.18]].forEach(([x, z]) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), std(0x111111));
      e.position.set(x + 0.28, 1.6, z); g.add(e);
    });
    [[-0.8, 0.45], [-0.8, -0.45], [0.8, 0.45], [0.8, -0.45]].forEach(([x, z]) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.9, 8), fur);
      l.position.set(x, 0.45, z); g.add(l);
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
    [0.2, -0.2].forEach((z) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.18), std(0xff9a2e));
      f.position.set(0.1, 0.04, z); g.add(f);
    });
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
    const geo = new THREE.PlaneGeometry(14, 14, 80, 80);
    geo.rotateX(-Math.PI / 2);
    const peaks = [[0, -1.2, 5.2, 2.2], [-3.2, -2.5, 3.6, 1.8], [3.4, -2.2, 3.9, 1.9], [-1.5, 2.4, 1.8, 2.4], [4.8, 1.8, 2.2, 2], [-5, 1, 2.4, 2.2]];
    const p = geo.attributes.position;
    const colors = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let h = 0;
      for (const [px, pz, ph, pw] of peaks) h += ph * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (2 * pw * pw));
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

  function fallbackCity() {
    const g = new THREE.Group();
    const specs = [
      [-3.2, -2.2, 1.4, 3.4, 1.4, 0x334e6b], [-1.2, -2.4, 1.6, 4.8, 1.5, 0x2b425b],
      [1.0, -2.1, 1.8, 5.8, 1.6, 0x3a5878], [3.1, -2.3, 1.5, 3.8, 1.4, 0x2c4661],
      [-2.8, 0.2, 1.5, 2.6, 1.3, 0x3d5c7a], [-0.8, 0.4, 1.6, 4.1, 1.5, 0x2d4a66],
      [1.4, 0.3, 1.4, 3.1, 1.4, 0x385573], [3.2, 0.4, 1.5, 2.4, 1.3, 0x2a4059],
      [-2.0, 2.3, 1.3, 1.8, 1.2, 0x3b5875], [0.2, 2.4, 1.4, 2.2, 1.2, 0x314c69],
      [2.2, 2.2, 1.3, 1.7, 1.2, 0x2f4863]
    ];
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffdc73 });
    specs.forEach(([x, z, w, h, d, c]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(c, { roughness: 0.6 }));
      m.position.set(x, h / 2, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      // 창문 포인트
      for (let wy = 0.6; wy < h - 0.3; wy += 0.65) {
        const wStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.14, d + 0.03), winMat);
        wStrip.position.set(x, wy, z);
        g.add(wStrip);
      }
    });
    return g;
  }

  function fallbackTree() {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.9, 7), std(0x5c3e26));
    trunk.position.y = 0.45; g.add(trunk);
    const leafMat = std(0x2e8547, { roughness: 0.85 });
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.4, 7), leafMat); c1.position.y = 1.3; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.2, 7), leafMat); c2.position.y = 2.05; g.add(c2);
    const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 7), leafMat); c3.position.y = 2.65; g.add(c3);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  /* ---------- 장면 1: 북극 ---------- */
  async function buildArctic() {
    const g = new THREE.Group();
    const water = makeWater(); g.add(water);
    const snow = makeParticles('snow', 220); g.add(snow);
    const defs = [
      { x: 0, z: 0, r: 2.7, th: 9, main: true }, { x: -4.6, z: -1.8, r: 1.7, th: 0.6 }, { x: 4.2, z: -2.4, r: 1.5, th: 0.45 },
      { x: -3.5, z: 3.2, r: 1.6, th: 0.75 }, { x: 3.6, z: 2.8, r: 1.3, th: 0.35 }, { x: 0.5, z: -5, r: 1.8, th: 0.5 },
      { x: -7, z: 1.2, r: 1.2, th: 0.3 }, { x: 7, z: 0.4, r: 1.4, th: 0.4 }, { x: 1.5, z: 5.5, r: 1.1, th: 0.25 }
    ];
    const floes = defs.map((d, i) => {
      const geo = new THREE.CylinderGeometry(d.r, d.r * 1.08, 0.45, 9 + (i % 3));
      const m = new THREE.Mesh(geo, [ICE_SIDE, ICE, ICE_SIDE]);
      m.position.set(d.x, 0.1, d.z); m.rotation.y = i;
      m.castShadow = m.receiveShadow = true;
      m.userData = { ...d, phase: i * 0.9 }; g.add(m);
      return m;
    });
    const bear = await getModel('bear', 1.95, fallbackBear);
    bear.position.set(0, 0.33, 0); bear.rotation.y = -0.6;
    g.add(bear);
    let mainBaseY = 0.33;
    return {
      group: g, water,
      update(s) {
        floes.forEach((m) => {
          const d = m.userData;
          const k = d.main ? Math.max(0.42, 1 - s * 0.62) : clamp(1 - s / d.th);
          m.visible = k > 0.03;
          m.scale.set(Math.max(k, 0.03), 0.5 + 0.5 * k, Math.max(k, 0.03));
        });
        water.material.color.copy(col(0x3a8cc0, 0x2f78a6, s));
        water.userData.amp = lerp(0.05, 0.12, s);
        mainBaseY = 0.1 + 0.23 * (0.5 + 0.5 * Math.max(0.42, 1 - s * 0.62));
        snow.material.opacity = clamp((0.55 - s) * 1.6, 0, 0.82);
      },
      tick(dt, t) {
        snow.userData.tick(dt, t);
        floes.forEach((m) => {
          if (!m.visible) return;
          const bob = Math.sin(t * 1.3 + m.userData.phase) * 0.04;
          m.position.y = 0.1 + bob;
          if (m.userData.main) {
            bear.position.y = mainBaseY + bob;
            bear.rotation.z = Math.sin(t * 1.1) * 0.03;
          }
        });
      },
      weather: (s) => s < 0.35 ? '❄️ 눈 내림 · 해빙 안정' : s < 0.66 ? '🌤️ 해빙 융해 진행' : '🔥 여름 해빙 소멸 위험',
      warn: (s) => s > 0.66 ? '⚠ 여름철 해빙 소멸 — 북극곰이 사냥할 얼음이 사라져요' : '',
      desc: '북극 바다의 해빙은 북극곰의 사냥터이자 햇빛을 반사하는 거울이에요. 실천으로 온도가 내려가면 눈이 내리고 해빙이 되살아나요.'
    };
  }

  /* ---------- 장면 2: 남극 ---------- */
  async function buildAntarctic() {
    const g = new THREE.Group();
    const water = makeWater(); g.add(water);
    const snow = makeParticles('snow', 220); g.add(snow);
    const inland = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), ICE);
    inland.scale.set(9, 2.6, 12); inland.position.set(-13, -0.6, 0); inland.receiveShadow = true; g.add(inland);
    const shelfGeo = new THREE.BoxGeometry(1, 1.3, 9, 1, 1, 6);
    const shelf = new THREE.Mesh(shelfGeo, [ICE_SIDE, ICE_SIDE, ICE, ICE_SIDE, ICE_SIDE, ICE_SIDE]);
    shelf.castShadow = shelf.receiveShadow = true; g.add(shelf);
    const cracks = new THREE.Group(); g.add(cracks);
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 3 + i * 0.6), std(0x4f8fb8));
      c.rotation.y = 0.2 * (i % 2 ? 1 : -1); cracks.add(c);
    }
    const bergs = [];
    for (let i = 0; i < 7; i++) {
      const b = await getModel('iceberg', 1.2 + ((i * 37) % 10) / 10, fallbackIceberg);
      b.rotation.y = i * 1.7;
      b.userData.phase = i * 1.1;
      g.add(b); bergs.push(b);
    }
    const penguins = [];
    for (let i = 0; i < 9; i++) {
      const p = await getModel('penguin', 0.78, fallbackPenguin);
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
          b.position.set(edge + 1.6 + (i % 4) * 1.9, -0.22, -3.2 + Math.floor(i / 4) * 4.2 + ((i * 1.7) % 1.6));
        });
        const pn = Math.round(9 * (1 - s * 0.85));
        penguins.forEach((p, i) => {
          p.visible = i < pn;
          const span = Math.max(1, L - 1.6);
          p.position.set(x0 + 0.8 + ((i * 0.37) % 1) * span, 1.1, -3.4 + (i % 5) * 1.6);
        });
        water.material.color.copy(col(0x3888bb, 0x3277a3, s));
        water.userData.amp = lerp(0.05, 0.11, s);
        snow.material.opacity = clamp((0.55 - s) * 1.6, 0, 0.82);
      },
      tick(dt, t) {
        snow.userData.tick(dt, t);
        bergs.forEach((b) => {
          if (!b.visible) return;
          b.position.y = -0.22 + Math.sin(t * 1.2 + b.userData.phase) * 0.05;
        });
      },
      weather: (s) => s < 0.35 ? '❄️ 눈 내림 · 빙붕 안정' : s < 0.6 ? '🧊 빙붕 균열 확대' : '⚠️ 빙붕 붕괴 가속',
      warn: (s) => s > 0.6 ? '⚠ 빙붕 붕괴 가속 — 거대 빙산이 떨어져 나가고 해수면이 급상승해요' : '',
      desc: '남극 빙붕은 내륙 빙하가 바다로 쏟아지는 것을 막는 "코르크 마개"예요. 빙붕이 무너지면 펭귄 서식지가 사라지고 해수면 상승이 빨라집니다.'
    };
  }

  /* ---------- 장면 3: 히말라야 ---------- */
  async function buildHimalaya() {
    const g = new THREE.Group();
    const snow = makeParticles('snow', 220); g.add(snow);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 48), std(0x5d8a4c));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; g.add(ground);
    const mountain = await getModel('mountain', 13, fallbackMountain);
    g.add(mountain);
    mountain.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mountain);
    const snowPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xf8fcff, roughness: 0.55, flatShading: true,
      clippingPlanes: [snowPlane], polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const meshes = [];
    mountain.traverse((o) => { if (o.isMesh) meshes.push(o); });
    meshes.forEach((o) => { const sMesh = new THREE.Mesh(o.geometry, snowMat); sMesh.receiveShadow = true; o.add(sMesh); });

    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 32), std(0x49b3c9, { roughness: 0.2 }));
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(0.3, 0.05, lerp(box.max.z, 0, 0.16));
    g.add(lake);

    // 하류 강줄기
    const river = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 6.2), std(0x45a8c9, { roughness: 0.25 }));
    river.rotation.x = -Math.PI / 2;
    river.rotation.z = -0.55;
    river.position.set(2.3, 0.03, Math.min(7.5, box.max.z + 2.1));
    g.add(river);

    const houses = new THREE.Group();
    [[3.5, 6.4], [4.6, 5.9], [5.4, 6.9]].forEach(([x, z]) => {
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
        snowPlane.constant = -lerp(yMin + (yMax - yMin) * 0.28, yMin + (yMax - yMin) * 0.87, s);
        const r = lerp(0.35, 2.7, s);
        lake.scale.set(r * 1.25, r, 1);
        river.scale.x = lerp(1.15, 0.22, s);
        ground.material.color.copy(col(0x5d8a4c, 0x917a48, s));
        snow.material.opacity = clamp((0.5 - s) * 1.6, 0, 0.8);
      },
      tick(dt, t) { snow.userData.tick(dt, t); },
      weather: (s) => s < 0.35 ? '❄️ 만년설·수원 안정' : s < 0.55 ? '💧 빙하 후퇴·빙하호 팽창' : '⚠️ 빙하호 범람(GLOF) 위험',
      warn: (s) => s > 0.45 ? '⚠ 빙하호 범람(GLOF) 위험 — 커진 빙하호가 하류 마을을 위협해요' : '',
      desc: '히말라야의 만년설과 빙하는 아시아 약 20억 명의 식수원이에요. 온도가 오르면 설선이 후퇴하고 빙하호가 커져 범람과 가뭄을 부릅니다.'
    };
  }

  /* ---------- 장면 4: 해안 도시 침수 & 극한 폭우 ---------- */
  async function buildCoast() {
    const g = new THREE.Group();
    const island = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.8, 9.5), std(0x8a99a6, { roughness: 0.8 }));
    island.position.set(0, 0.1, 0); island.receiveShadow = true; g.add(island);

    // 방파제
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.35, 0.35), std(0xb3c2cf));
    wall.position.set(0, 0.6, 4.75); g.add(wall);

    const city = await getModel('city', 8.6, fallbackCity);
    city.position.set(0, 0.5, -0.3);
    g.add(city);

    // 2026 해수면 기준선 표시 링
    const markGeo = new THREE.RingGeometry(6.1, 6.25, 48);
    markGeo.rotateX(-Math.PI / 2);
    const mark = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    mark.position.y = 0.08;
    g.add(mark);

    const water = makeWater(140, 0.0);
    g.add(water);
    const rain = makeParticles('rain', 340);
    g.add(rain);

    return {
      group: g, water,
      update(s) {
        // 해수면 상승 (0.0 → 2.15까지 올라 도시 저층부 침수)
        water.position.y = lerp(0.05, 2.25, s);
        // 침수돼도 화면이 너무 어둡지 않게: 밝은 청록 → 탁한 하늘색, 약간 투명하게 해서 잠긴 건물이 보이도록
        water.material.color.copy(col(0x3a9bd1, 0x3f86b3, s));
        water.material.opacity = lerp(0.9, 0.78, s);
        water.userData.amp = lerp(0.04, 0.16, s);
        rain.material.opacity = clamp((s - 0.35) * 1.4, 0, 0.85);
      },
      tick(dt, t) { rain.userData.tick(dt, t); },
      weather: (s) => s < 0.3 ? '☀️ 해안 방어 안정' : s < 0.62 ? '🌧️ 폭풍 해일·만조 침수' : '🌀 슈퍼 태풍·도시 침수',
      warn: (s) => s > 0.5 ? '⚠ 해안 저지대 침수 — 방파제를 넘어 도시가 물에 잠기고 있어요' : '',
      desc: '남극·그린란드·산악 빙하가 녹고 바닷물이 팽창하면 해수면이 상승해요. 폭풍 해일과 극한 호우가 겹치면 해안 도시가 침수됩니다.'
    };
  }

  /* ---------- 장면 5: 폭염·가뭄 & 대형 산불 숲 ---------- */
  async function buildWildfire() {
    const g = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 48), std(0x3f7d46));
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0; ground.receiveShadow = true; g.add(ground);

    // 계곡 하천
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 16), std(0x47b5d6, { roughness: 0.2, transparent: true, opacity: 1 }));
    stream.rotation.x = -Math.PI / 2; stream.rotation.z = 0.28; stream.position.set(-0.5, 0.03, 0.5);
    g.add(stream);

    // 소나무 숲 16그루 (Tripo tree.glb 적용 시 전체 숲이 교체됨!)
    const treeCoords = [
      [-4.8, -3.5, 1.1], [-2.5, -4.0, 1.25], [0.5, -3.8, 1.0], [3.2, -3.4, 1.2], [5.1, -2.2, 0.95],
      [-5.2, -0.8, 1.0], [-2.9, -1.1, 1.3], [1.8, -1.2, 1.15], [4.2, -0.3, 1.1],
      [-4.3, 2.2, 1.15], [-1.8, 2.6, 0.95], [1.6, 2.1, 1.25], [4.5, 2.4, 1.05],
      [-3.1, 4.4, 0.9], [0.4, 4.2, 1.1], [3.0, 4.5, 0.95]
    ];
    const trees = [];
    for (let i = 0; i < treeCoords.length; i++) {
      const [x, z, k] = treeCoords[i];
      const tModel = await getModel('tree', 2.4 * k, fallbackTree);
      tModel.position.set(x, 0, z);
      tModel.rotation.y = i * 1.1;
      tModel.userData = { idx: i };
      g.add(tModel);
      trees.push(tModel);
    }

    // 3D 산불 불꽃 메쉬 + 동적 오렌지 포인트 라이트
    const flames = [];
    const flameMatOut = new THREE.MeshBasicMaterial({ color: 0xff4d1a, transparent: true, opacity: 0.9 });
    const flameMatIn = new THREE.MeshBasicMaterial({ color: 0xffd147, transparent: true, opacity: 0.95 });
    const fireSpots = [[-2.7, -1.0], [1.9, -1.0], [3.3, -3.2], [-4.2, 2.1], [1.7, 2.2], [4.2, 0.0], [-2.4, -3.7]];
    fireSpots.forEach(([x, z], i) => {
      const fg = new THREE.Group();
      const out = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 6), flameMatOut); out.position.y = 0.9; fg.add(out);
      const inn = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.15, 6), flameMatIn); inn.position.y = 0.58; fg.add(inn);
      fg.position.set(x, 0, z);
      fg.userData = { phase: i * 1.4 };
      fg.visible = false;
      g.add(fg);
      flames.push(fg);
    });

    const fireLight = new THREE.PointLight(0xff6b2b, 0, 18);
    fireLight.position.set(0.5, 3.2, 0);
    g.add(fireLight);

    const embers = makeParticles('ember', 240);
    g.add(embers);

    let sev = 0;
    return {
      group: g, water: null,
      update(s) {
        sev = s;
        ground.material.color.copy(col(0x3f7d46, 0x4f3823, s));
        stream.scale.x = lerp(1.1, 0.08, s);
        stream.material.opacity = clamp(1 - s * 0.9, 0.1, 1);

        const activeFlames = s > 0.36 ? Math.max(1, Math.round(((s - 0.36) / 0.64) * flames.length)) : 0;
        flames.forEach((fg, i) => {
          fg.visible = i < activeFlames;
          const sc = lerp(0.55, 1.35, clamp((s - 0.36) / 0.64));
          fg.scale.set(sc, sc, sc);
        });
        fireLight.intensity = activeFlames > 0 ? lerp(2, 10, clamp((s - 0.36) / 0.64)) : 0;
        embers.material.opacity = clamp((s - 0.36) * 1.4, 0, 0.9);

        // 내장 모델일 때 나무 잎 색조 변화 (건강한 초록 → 메마른 갈색/탄 나무)
        if (!usedTripo.has('tree')) {
          trees.forEach((tr, idx) => {
            const burned = s > 0.45 && idx % 3 === 1;
            const target = burned ? new THREE.Color(0x26201c) : col(0x2e8547, 0xa8762c, clamp(s * 1.1));
            tr.traverse((o) => {
              if (o.isMesh && o.geometry.type === 'ConeGeometry') {
                o.material.color.copy(target);
              }
            });
          });
        }
      },
      tick(dt, t) {
        embers.userData.tick(dt, t);
        flames.forEach((fg) => {
          if (!fg.visible) return;
          const flick = 0.85 + Math.sin(t * 9 + fg.userData.phase) * 0.2;
          fg.scale.y = Math.max(0.4, flick * lerp(0.6, 1.4, clamp((sev - 0.36) / 0.64)));
        });
        if (fireLight.intensity > 0) {
          fireLight.intensity = lerp(2, 10, clamp((sev - 0.36) / 0.64)) * (0.85 + Math.sin(t * 11) * 0.15);
        }
      },
      weather: (s) => s < 0.3 ? '🌲 산림 생태계 건강' : s < 0.55 ? '☀️ 극한 폭염·가뭄 건조' : '🔥 대형 산불 확산 경보',
      warn: (s) => s > 0.5 ? '⚠ 극한 폭염·산불 확산 — 숲이 타며 온실가스가 다시 방출돼요' : '',
      desc: '북극이 따뜻해져 제트기류가 약해지면 열돔과 가뭄이 길어져 초대형 산불이 발생해요. 실천으로 온도가 낮아지면 불길이 꺼지고 숲이 되살아나요.'
    };
  }

  /* ---------- 장면 전환 ---------- */
  const BUILDERS = {
    arctic: buildArctic,
    antarctic: buildAntarctic,
    himalaya: buildHimalaya,
    coast: buildCoast,
    wildfire: buildWildfire
  };
  const built = {};
  let cur = null, curKey = '', sNow = -1, sTarget = 0;

  async function show(key, forceRebuild = false) {
    curKey = key;
    $('v3-loading').hidden = false;
    if (forceRebuild && built[key]) {
      if (cur === built[key]) {
        scene.remove(cur.group);
        cur = null;
      }
      delete built[key];
    }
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
    renderTripoPanel();
    render();
  }

  function updateSource() {
    const need = TRIPO_SLOTS.filter((sl) => sl.scene === curKey).map((sl) => sl.key);
    const tripo = need.filter((k) => usedTripo.has(k));
    $('v3-src').innerHTML = tripo.length
      ? `<b>✨ Tripo 3D 적용 중</b> (${tripo.map((k) => MODEL_FILES[k].replace('models/', '')).join(', ')})`
      : '기본 로우폴리 3D · <a href="#tripo-panel" id="v3-open-tripo">Tripo GLB 바로 적용하기 ▾</a>';
    const openLink = $('v3-open-tripo');
    if (openLink) {
      openLink.addEventListener('click', () => {
        const panel = $('tripo-panel');
        if (panel) panel.open = true;
      });
    }
  }

  /* ---------- Tripo 3D 커스텀 스튜디오 UI & GLB 즉시 적용 ---------- */
  async function applyLocalGlb(slotKey, file) {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      alert('Tripo 3D에서 내려받은 .glb 또는 .gltf 파일을 선택해 주세요.');
      return;
    }
    if (customUrls[slotKey]) URL.revokeObjectURL(customUrls[slotKey]);
    customUrls[slotKey] = URL.createObjectURL(file);
    delete cache[slotKey];
    usedTripo.delete(slotKey);

    const slot = TRIPO_SLOTS.find((s) => s.key === slotKey);
    const targetScene = slot ? slot.scene : curKey;
    // 현재 장면과 해당 슬롯 장면 모두 재빌드
    delete built[targetScene];
    await show(targetScene, true);
  }

  function renderTripoPanel() {
    const grid = $('tripo-grid');
    if (!grid) return;
    grid.innerHTML = TRIPO_SLOTS.map((sl) => {
      const loaded = usedTripo.has(sl.key);
      return `
        <div class="tripo-slot ${loaded ? 'loaded' : ''}" data-key="${sl.key}">
          <div class="ts-top">
            <span class="ts-name">${sl.label}</span>
            <span class="ts-badge">${loaded ? '✓ Tripo 적용됨' : '기본 모델'}</span>
          </div>
          <div class="ts-file">${sl.file}</div>
          <div class="ts-prompt">${sl.prompt}</div>
          <div class="ts-actions">
            <button type="button" class="btn ghost small ts-copy" data-prompt="${sl.prompt.replace(/"/g, '&quot;')}">📋 프롬프트 복사</button>
            <label class="btn primary small">📦 GLB 즉시 적용<input type="file" accept=".glb,.gltf" class="ts-file-input" data-slot="${sl.key}" /></label>
          </div>
        </div>`;
    }).join('');
  }

  function initTripoEvents() {
    const grid = $('tripo-grid');
    if (grid) {
      grid.addEventListener('click', async (e) => {
        const btn = e.target.closest('.ts-copy');
        if (!btn) return;
        try {
          await navigator.clipboard.writeText(btn.dataset.prompt);
          const prev = btn.textContent;
          btn.textContent = '✓ 복사됨!';
          setTimeout(() => { btn.textContent = prev; }, 1600);
        } catch (err) {}
      });
      grid.addEventListener('change', (e) => {
        const input = e.target.closest('.ts-file-input');
        if (input && input.files && input.files[0]) {
          applyLocalGlb(input.dataset.slot, input.files[0]);
        }
      });
    }

    // 3D 스테이지 직접 드래그 앤 드롭 지원
    const stage = $('v3-stage');
    const overlay = $('v3-drop-overlay');
    if (stage && overlay) {
      let dragDepth = 0;
      stage.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragDepth++;
        stage.classList.add('drag-over');
        overlay.hidden = false;
      });
      stage.addEventListener('dragover', (e) => { e.preventDefault(); });
      stage.addEventListener('dragleave', () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
          stage.classList.remove('drag-over');
          overlay.hidden = true;
        }
      });
      stage.addEventListener('drop', (e) => {
        e.preventDefault();
        dragDepth = 0;
        stage.classList.remove('drag-over');
        overlay.hidden = true;
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          const primary = SCENE_PRIMARY_SLOT[curKey] || 'bear';
          applyLocalGlb(primary, file);
        }
      });
    }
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
    const skyCool = curKey === 'coast' ? 0x7bc2ea : 0x9fd3f5;
    const skyHot = curKey === 'wildfire' ? 0xb54828 : curKey === 'coast' ? 0x9fb3c6 : 0xe39a74;
    scene.background = col(skyCool, skyHot, s);
    scene.fog.color.copy(scene.background);
    sun.color.copy(col(0xffffff, curKey === 'wildfire' ? 0xff8040 : 0xffb27a, s));
    sun.intensity = curKey === 'coast' ? lerp(2.3, 2.1, s) : lerp(2.2, 2.9, s);
    hemi.intensity = curKey === 'coast' ? 1.35 : 0.95;
    renderer.toneMappingExposure = curKey === 'coast' ? 1.2 : 1.05;
    hemi.color.copy(col(0xdff2ff, curKey === 'coast' ? 0xc6d4e1 : 0xffd8b8, s));
    sunBall.material.color.copy(col(0xfff3c4, 0xff5e26, s));
    sunBall.scale.setScalar(lerp(1, 1.85, s));
    sunBall.visible = !(curKey === 'coast' && s > 0.65);

    const w = cur.warn(s);
    $('v3-warn').hidden = !w;
    $('v3-warn').textContent = w;
    if ($('v3-wx') && cur.weather) $('v3-wx').textContent = cur.weather(s);
  }

  /* ---------- 렌더 루프 (화면에 보일 때만) ---------- */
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
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    if (sNow < 0) sNow = sTarget;
    sNow += (sTarget - sNow) * 0.08;
    if (Math.abs(sTarget - sNow) < 0.0005) sNow = sTarget;
    applySeverity(sNow);
    if (cur && cur.water) cur.water.userData.tick(t);
    if (cur && cur.tick) cur.tick(dt, t);
    controls.update();
    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(frame);
  }
  function render() { if (!raf) raf = requestAnimationFrame(frame); }
  new ResizeObserver(() => { resize(); render(); }).observe(host);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) render(); }, { threshold: 0.05 }).observe(host);

  /* ---------- 컨트롤 버튼 ---------- */
  document.querySelectorAll('.v3-tabs button').forEach((b) =>
    b.addEventListener('click', () => show(b.dataset.v3))
  );

  const rotBtn = $('v3-rotate');
  if (rotBtn) {
    rotBtn.addEventListener('click', () => {
      controls.autoRotate = !controls.autoRotate;
      rotBtn.setAttribute('aria-pressed', controls.autoRotate ? 'true' : 'false');
      rotBtn.textContent = controls.autoRotate ? '🔄 회전 ON' : '⏸ 회전 OFF';
    });
  }
  renderer.domElement.addEventListener('pointerdown', () => {
    if (controls.autoRotate) {
      controls.autoRotate = false;
      if (rotBtn) { rotBtn.setAttribute('aria-pressed', 'false'); rotBtn.textContent = '⏸ 회전 OFF'; }
    }
  });

  const snapBtn = $('v3-snap');
  if (snapBtn) {
    snapBtn.addEventListener('click', () => {
      renderer.render(scene, camera);
      const a = document.createElement('a');
      a.download = `1.5도-퀘스트-3D-${curKey}-${$('year-val')?.textContent || '2100'}.png`;
      a.href = renderer.domElement.toDataURL('image/png');
      a.click();
    });
  }

  const resetBtn = $('v3-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      camera.position.set(10, 6.8, 11.5);
      controls.target.set(0, 0.9, 0);
      controls.autoRotate = true;
      if (rotBtn) { rotBtn.setAttribute('aria-pressed', 'true'); rotBtn.textContent = '🔄 회전 ON'; }
      render();
    });
  }

  initTripoEvents();
  renderTripoPanel();
  resize();
  syncFromSim();
  show('arctic');
}
