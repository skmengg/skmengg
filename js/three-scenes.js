// SKM Engg: immersive 3D layer (three.js r186, loaded through the import map in each page).
// Three scenes, each built only when its element nears the viewport and paused when off screen:
//   [data-banyan-3d]    the banyan rebuilt from instanced leaves; grows from the roots as you scroll
//   [data-steel-viewer] steel sections as turnable metal, chosen with the buttons beside it
//   [data-leaves]       a few leaves drifting behind the green page headers
// Without WebGL, or if this file fails to load, the static design underneath stays as it is.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
const small = window.matchMedia("(max-width: 700px)").matches;

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (e) {
    return false;
  }
}
if (!webglAvailable()) throw new Error("WebGL unavailable: keeping the static design");

// ---------------------------------------------------------------- shared helpers

function makeRenderer(canvas, { alpha = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // cap fill rate on high-DPI screens
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

// Runs `start` once the element is near the viewport; afterwards calls `visible(bool)` as it enters and leaves.
function whenNear(el, start, visible) {
  let started = false;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && !started) {
          started = true;
          start();
        }
        if (started) visible(entry.isIntersecting);
      }
    },
    { rootMargin: "200px 0px" },
  );
  io.observe(el);
}

function fitToBox(renderer, camera, box) {
  const w = Math.max(1, box.clientWidth);
  const h = Math.max(1, box.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// A leaf: two quadratic curves meeting at the tips, like the leaves in the brand artwork.
function leafGeometry(size) {
  const s = new THREE.Shape();
  s.moveTo(0, -size);
  s.quadraticCurveTo(size * 0.62, 0, 0, size);
  s.quadraticCurveTo(-size * 0.62, 0, 0, -size);
  return new THREE.ShapeGeometry(s, 3);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------------------------------------------------------------- 1. living banyan

async function banyanScene(host) {
  const img = await loadImage(host.dataset.src || "img/web/banyan.png");
  // Sample the tree's silhouette from the artwork's alpha channel.
  const SW = small ? 150 : 210;
  const SH = Math.round((SW * img.height) / img.width);
  const sampler = document.createElement("canvas");
  sampler.width = SW;
  sampler.height = SH;
  const ctx = sampler.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, SW, SH);
  const data = ctx.getImageData(0, 0, SW, SH).data;
  const pts = [];
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < SW; x++) {
      if (data[(y * SW + x) * 4 + 3] > 140) pts.push([x, y]);
    }
  }
  const COUNT = Math.min(pts.length, small ? 2600 : 5200);
  // shuffle so a capped count still covers the whole silhouette
  for (let i = pts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }

  const canvas = document.createElement("canvas");
  canvas.className = "scene-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0.2, 11);

  const worldW = 6.4;
  const worldH = (worldW * img.height) / img.width;
  const canopyLine = 0.66; // below this fraction of the height the artwork is trunk and hanging roots

  const geo = leafGeometry(small ? 0.06 : 0.048);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); // unlit: the brand greens stay exact
  const leaves = new THREE.InstancedMesh(geo, mat, COUNT);
  leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const palette = ["#b8efbf", "#8fd89a", "#6cc27a", "#4fae62", "#3f9a52"].map((c) => new THREE.Color(c));
  const trunkColors = ["#3f9a52", "#2f7f41", "#367f45"].map((c) => new THREE.Color(c));

  const target = new Float32Array(COUNT * 3);
  const start = new Float32Array(COUNT * 3);
  const meta = new Float32Array(COUNT * 4); // delay, phase, spin, sway weight
  for (let i = 0; i < COUNT; i++) {
    const [px, py] = pts[i];
    const fy = py / SH;
    const tx = (px / SW - 0.5) * worldW;
    const ty = (0.5 - fy) * worldH;
    const isCanopy = fy < canopyLine;
    const depth = isCanopy ? 0.9 * Math.cos(((px / SW) - 0.5) * Math.PI) : 0.25; // a rounded crown, a flat trunk
    const tz = (Math.random() * 2 - 1) * depth;
    target.set([tx, ty, tz], i * 3);
    // every leaf starts low, near the roots, and rises into place
    start.set([tx * 0.35 + (Math.random() - 0.5) * 2.5, -worldH * 0.55 - Math.random() * 1.6, (Math.random() - 0.5) * 3], i * 3);
    meta.set([(1 - fy) * 0.55, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 2, isCanopy ? 1 - fy / canopyLine : 0], i * 4);
    const col = isCanopy ? palette[Math.floor(Math.random() * palette.length)] : trunkColors[Math.floor(Math.random() * trunkColors.length)];
    leaves.setColorAt(i, col);
  }
  leaves.instanceColor.needsUpdate = true;

  const group = new THREE.Group();
  group.add(leaves);

  // The original silhouette, recoloured, sits just behind the leaves and fades in as the tree
  // completes, so the trunk and branches of the brand artwork stay readable.
  const silhouette = document.createElement("canvas");
  silhouette.width = img.width;
  silhouette.height = img.height;
  const sctx = silhouette.getContext("2d");
  sctx.drawImage(img, 0, 0);
  sctx.globalCompositeOperation = "source-in";
  sctx.fillStyle = "#2f8a45";
  sctx.fillRect(0, 0, img.width, img.height);
  const silTex = new THREE.CanvasTexture(silhouette);
  silTex.colorSpace = THREE.SRGBColorSpace; // a canvas used as colour is sRGB
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldH),
    new THREE.MeshBasicMaterial({ map: silTex, transparent: true, opacity: 0, depthWrite: false }),
  );
  backdrop.position.z = -0.35;
  group.add(backdrop);
  // stand the tree on the bottom edge of the stage, where the timeline's branch line begins
  const halfView = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  group.position.y = -(halfView - worldH / 2) + 0.06;
  scene.add(group);

  // Ground line the tree stands on: matches the timeline branch below it.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW * 1.15, 0.018),
    new THREE.MeshBasicMaterial({ color: 0x8fd89a, transparent: true, opacity: 0.0 }),
  );
  ground.position.y = -worldH * 0.5 + 0.02;
  group.add(ground);

  const dummy = new THREE.Object3D();
  const pointer = new THREE.Vector2();
  const look = new THREE.Vector2();
  let progress = reduceMotion ? 1 : 0;
  const timer = new THREE.Timer();
  timer.connect(document);

  if (!reduceMotion && !coarsePointer) {
    window.addEventListener("pointermove", (e) => {
      pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    }, { passive: true });
  }

  function scrollProgress() {
    const r = host.getBoundingClientRect();
    const vh = window.innerHeight;
    // 0 when the stage's top enters the bottom of the screen, 1 when its centre passes the middle
    return THREE.MathUtils.clamp((vh - r.top) / (vh * 0.5 + r.height * 0.5), 0, 1);
  }

  function update(t) {
    for (let i = 0; i < COUNT; i++) {
      const d = meta[i * 4];
      const local = THREE.MathUtils.clamp((progress - d * 0.6) / 0.55, 0, 1);
      const e = 1 - Math.pow(1 - local, 3);
      const sway = reduceMotion ? 0 : Math.sin(t * 1.3 + meta[i * 4 + 1]) * 0.03 * meta[i * 4 + 3];
      dummy.position.set(
        THREE.MathUtils.lerp(start[i * 3], target[i * 3], e) + sway,
        THREE.MathUtils.lerp(start[i * 3 + 1], target[i * 3 + 1], e),
        THREE.MathUtils.lerp(start[i * 3 + 2], target[i * 3 + 2], e),
      );
      const spin = meta[i * 4 + 2];
      dummy.rotation.set(spin * 0.6, spin * 0.8 + sway * 6, meta[i * 4 + 1] + (1 - e) * spin * 3);
      dummy.scale.setScalar(0.35 + 0.65 * e);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;
    ground.material.opacity = THREE.MathUtils.clamp((progress - 0.75) * 4, 0, 0.9);
    backdrop.material.opacity = 0.85 * THREE.MathUtils.smoothstep(progress, 0.55, 1);
  }

  function frame() {
    timer.update();
    const t = timer.getElapsed();
    if (!reduceMotion) progress += (scrollProgress() - progress) * 0.08;
    look.lerp(pointer, 0.05);
    group.rotation.y = reduceMotion ? 0 : look.x * 0.35 + Math.sin(t * 0.25) * 0.12;
    group.rotation.x = reduceMotion ? 0 : look.y * 0.06;
    update(t);
    renderer.render(scene, camera);
  }

  const resize = () => {
    fitToBox(renderer, camera, host);
    if (reduceMotion) frame();
  };
  new ResizeObserver(resize).observe(host);
  resize();
  host.classList.add("is-3d");

  return (on) => {
    if (reduceMotion) return frame();
    renderer.setAnimationLoop(on ? frame : null);
  };
}

// ---------------------------------------------------------------- 2. steel viewer

// Section profiles in metres-ish units, extruded along the bar length.
function profileShape(kind) {
  const s = new THREE.Shape();
  if (kind === "beam") {
    const w = 0.9, h = 1.1, tf = 0.11, tw = 0.07;
    s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, -h / 2 + tf); s.lineTo(tw / 2, -h / 2 + tf);
    s.lineTo(tw / 2, h / 2 - tf); s.lineTo(w / 2, h / 2 - tf); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2);
    s.lineTo(-w / 2, h / 2 - tf); s.lineTo(-tw / 2, h / 2 - tf); s.lineTo(-tw / 2, -h / 2 + tf); s.lineTo(-w / 2, -h / 2 + tf);
  } else if (kind === "channel") {
    const w = 0.5, h = 1.0, t = 0.09;
    s.moveTo(0, -h / 2); s.lineTo(w, -h / 2); s.lineTo(w, -h / 2 + t); s.lineTo(t, -h / 2 + t);
    s.lineTo(t, h / 2 - t); s.lineTo(w, h / 2 - t); s.lineTo(w, h / 2); s.lineTo(0, h / 2);
  } else if (kind === "angle") {
    const a = 0.8, t = 0.1;
    s.moveTo(0, 0); s.lineTo(a, 0); s.lineTo(a, t); s.lineTo(t, t); s.lineTo(t, a); s.lineTo(0, a);
  } else if (kind === "pipe") {
    s.absarc(0, 0, 0.32, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.27, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  return s;
}

function extruded(kind, length) {
  const g = new THREE.ExtrudeGeometry(profileShape(kind), {
    depth: length, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 40,
  });
  g.center();
  return g;
}

// A TMT bar: a cylinder with helical ribs and two longitudinal ribs pressed into its surface.
function tmtGeometry(radius, length) {
  const g = new THREE.CylinderGeometry(radius, radius, length, 64, 220, false);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = Math.hypot(v.x, v.z);
    if (r < radius * 0.5) continue; // cap centres
    const a = Math.atan2(v.z, v.x);
    const helix = Math.pow(Math.max(0, Math.sin(a * 2 + v.y * 22)), 6) * 0.13;
    const longi = Math.pow(Math.max(0, Math.cos(a * 2)), 40) * 0.08;
    const k = 1 + helix + longi;
    v.x *= k; v.z *= k;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.rotateX(Math.PI / 2); // lie along z like the extruded sections
  return g;
}

function buildBundle(kind, steel, darkSteel) {
  const group = new THREE.Group();
  const L = 3.2;
  const add = (geo, m, x, y, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, 0);
    mesh.rotation.z = rz;
    group.add(mesh);
  };
  if (kind === "beam") {
    const g = extruded("beam", L);
    add(g, steel, -0.5, -0.56); add(g, steel, 0.5, -0.56); add(g, steel, 0, 0.56);
  } else if (kind === "channel") {
    const g = extruded("channel", L);
    add(g, steel, -0.45, 0); add(g, steel, 0.1, 0); add(g, steel, 0.65, 0);
  } else if (kind === "angle") {
    const g = extruded("angle", L);
    add(g, steel, -0.1, -0.1); add(g, steel, 0.06, 0.06); add(g, steel, 0.22, 0.22);
  } else if (kind === "pipe") {
    const g = extruded("pipe", L);
    const r = 0.33;
    [[-2, 0], [0, 0], [2, 0], [-1, 1.73], [1, 1.73], [0, 3.46]].forEach(([x, y]) => add(g, steel, x * r, y * r - 0.55));
  } else if (kind === "tmt") {
    const g = tmtGeometry(0.16, L);
    const r = 0.36;
    add(g, darkSteel, 0, 0);
    for (let k = 0; k < 6; k++) add(g, darkSteel, Math.cos((k * Math.PI) / 3) * r, Math.sin((k * Math.PI) / 3) * r);
  } else if (kind === "plate") {
    const g = new THREE.BoxGeometry(2.0, 0.08, 3.0);
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(g, darkSteel); // hot-rolled plate: the darker mill finish
      m.position.set(k * 0.08, k * 0.11 - 0.1, -k * 0.12);
      m.rotation.y = k * 0.06;
      group.add(m);
    }
    group.rotation.x = 0.35;
  }
  // each section sized to fill the stage about equally; the outer group carries the swap animation
  const fill = { beam: 1, channel: 1.15, angle: 1.35, pipe: 1.15, tmt: 1.75, plate: 1.05 }[kind];
  group.scale.setScalar(fill);
  const outer = new THREE.Group();
  outer.add(group);
  return outer;
}

async function steelViewer(host) {
  const stage = host.querySelector(".steel-canvas");
  const canvas = document.createElement("canvas");
  canvas.className = "scene-canvas";
  canvas.setAttribute("role", "img");
  stage.appendChild(canvas);

  const renderer = makeRenderer(canvas);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture; // studio reflections for the metal
  room.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 4, 5);
  const rim = new THREE.DirectionalLight(0xcfeed4, 0.55); // a faint leaf-green rim, the brand in the light
  rim.position.set(-4, 2, -4);
  scene.add(key, rim);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(5.6, 3.0, 7.0);

  const steel = new THREE.MeshStandardMaterial({ color: 0xb9c1c6, metalness: 1, roughness: 0.32 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x7d858a, metalness: 1, roughness: 0.5 });

  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.6;
  controls.maxPolarAngle = 1.9;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 1.2;
  if (coarsePointer) controls.enabled = false; // let a finger scroll the page; the model turns by itself

  const timer = new THREE.Timer();
  timer.connect(document);

  const cache = {};
  let current = null; // the bundle on show
  let outgoing = null; // the bundle shrinking away
  let swap = 1; // 0 → 1: first half shrinks the old bundle, second half grows the new one

  const buttons = Array.from(host.querySelectorAll("[data-kind]"));
  const caption = host.querySelector(".steel-caption");

  function select(btn) {
    const kind = btn.dataset.kind;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    if (caption) {
      caption.querySelector(".steel-name").textContent = btn.dataset.name;
      caption.querySelector(".steel-spec").textContent = btn.dataset.spec;
    }
    canvas.setAttribute("aria-label", `3D model of ${btn.dataset.name.toLowerCase()}. ${btn.dataset.spec}`);
    if (!cache[kind]) cache[kind] = buildBundle(kind, steel, darkSteel);
    const next = cache[kind];
    if (current === next) return;
    if (outgoing) scene.remove(outgoing);
    outgoing = current;
    current = next;
    if (reduceMotion || !outgoing) {
      if (outgoing) scene.remove(outgoing);
      outgoing = null;
      current.scale.setScalar(reduceMotion ? 1 : 0.001);
      scene.add(current);
      swap = reduceMotion ? 1 : 0.5; // first show: just grow in
      if (reduceMotion) renderer.render(scene, camera);
      return;
    }
    current.scale.setScalar(0.001);
    swap = 0;
  }
  buttons.forEach((b) => b.addEventListener("click", () => select(b)));
  select(buttons.find((b) => b.getAttribute("aria-pressed") === "true") || buttons[0]);

  function frame() {
    timer.update();
    const dt = timer.getDelta();
    if (swap < 1) {
      swap = Math.min(1, swap + dt * 3.2);
      if (outgoing) {
        outgoing.scale.setScalar(Math.max(0.001, 1 - swap * 2));
        if (swap >= 0.5) { scene.remove(outgoing); outgoing.scale.setScalar(1); outgoing = null; }
      }
      if (swap >= 0.5) {
        if (!current.parent) scene.add(current);
        const e = (swap - 0.5) * 2;
        current.scale.setScalar(Math.max(0.001, 1 - Math.pow(1 - e, 3)));
      }
    }
    controls.update(dt);
    renderer.render(scene, camera);
  }

  const resize = () => {
    fitToBox(renderer, camera, stage);
    if (reduceMotion) renderer.render(scene, camera);
  };
  new ResizeObserver(resize).observe(stage);
  resize();
  host.classList.add("is-3d");

  if (reduceMotion) controls.addEventListener("change", () => renderer.render(scene, camera));
  return (on) => {
    if (reduceMotion) { controls.update(); return renderer.render(scene, camera); }
    renderer.setAnimationLoop(on ? frame : null);
  };
}

// ---------------------------------------------------------------- 3. drifting leaves behind page headers

async function leavesScene(host) {
  const canvas = document.createElement("canvas");
  canvas.className = "scene-canvas leaves-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
  camera.position.z = 12;

  const COUNT = small ? 40 : 90;
  const leaves = new THREE.InstancedMesh(
    leafGeometry(0.16),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.32, depthWrite: false }), // faint: text sits on top
    COUNT,
  );
  const palette = ["#8fd89a", "#6cc27a", "#b8efbf"].map((c) => new THREE.Color(c));
  const seeds = [];
  for (let i = 0; i < COUNT; i++) {
    seeds.push({ x: (Math.random() - 0.5) * 22, y: (Math.random() - 0.5) * 10, z: (Math.random() - 0.5) * 8, s: 0.15 + Math.random() * 0.35, p: Math.random() * 6.28, r: Math.random() * 6.28 });
    leaves.setColorAt(i, palette[i % palette.length]);
  }
  scene.add(leaves);
  const dummy = new THREE.Object3D();
  const timer = new THREE.Timer();
  timer.connect(document);

  function place(t) {
    for (let i = 0; i < COUNT; i++) {
      const s = seeds[i];
      const y = ((s.y - t * s.s + 5) % 10 + 10) % 10 - 5; // fall slowly and wrap
      dummy.position.set(s.x + Math.sin(t * 0.6 + s.p) * 0.6, y, s.z);
      dummy.rotation.set(Math.sin(t + s.p) * 0.8, t * s.s * 2 + s.r, s.r);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;
  }

  function frame() {
    timer.update();
    place(timer.getElapsed());
    renderer.render(scene, camera);
  }
  const resize = () => {
    fitToBox(renderer, camera, host);
    if (reduceMotion) { place(0); renderer.render(scene, camera); }
  };
  new ResizeObserver(resize).observe(host);
  resize();

  return (on) => {
    if (reduceMotion) return;
    renderer.setAnimationLoop(on ? frame : null);
  };
}

// ---------------------------------------------------------------- boot

function mount(selector, factory) {
  document.querySelectorAll(selector).forEach((el) => {
    let setVisible = null;
    let pending = false;
    whenNear(
      el,
      async () => {
        try {
          setVisible = await factory(el);
          setVisible(pending);
        } catch (err) {
          console.warn("3D scene skipped:", err);
        }
      },
      (on) => {
        pending = on;
        if (setVisible) setVisible(on);
      },
    );
  });
}

mount("[data-banyan-3d]", banyanScene);
mount("[data-steel-viewer]", steelViewer);
mount("[data-leaves]", leavesScene);
