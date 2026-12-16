// The 3D picture of the machine: cabinet, glass, backbox with translite and
// display, the printed playfield under clear coat, steel guides, plastics,
// bumpers, ramps, toys, inserts, bulbs, particles, light shows and the lens pass.
// Reads the physics (sim) and the rules state (game.state); owns no game logic.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TUNE, TABLE, rampPoint } from './sim.js';
import { MODES } from './game.js';
import {
  C, F, drawPlayfield, drawTranslite, drawSpeakerPanel, drawSideArt, drawFront, drawApron, drawInsert,
  drawBumperCap, drawSlingPlastic, drawSign, drawCounter, drawSpinnerFace, drawTargetFace, drawGlass,
} from './art.js';

const WALL_H = 0.28;

// lens pass: soft vignette, a trace of colour fringing and a flash that kicks on big moments
const LensShader = {
  uniforms: { tDiffuse: { value: null }, kick: { value: 0 }, tint: { value: new THREE.Color(0, 0, 0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float kick; uniform vec3 tint; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      float ca = (0.0005 + kick * 0.0045) * smoothstep(0.02, 0.3, r2);
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + d * ca * 2.0).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - d * ca * 2.0).b;
      c *= 1.0 - smoothstep(0.12, 0.62, r2) * 0.55;
      c += tint * (0.25 + r2);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createView(sim, game) {
  const S = game.state;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // A phone has a 3x screen and a fraction of a desktop's graphics chip: it starts at 1.5 pixels per point, not 2.
  // (The frame-rate probe below only steps down after some 10 seconds, and most phone visits were shorter than that.)
  const PR_MAX = matchMedia('(pointer: coarse)').matches ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, PR_MAX));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // the soft variant is gone from this three.js; it fell back to this one anyway
  renderer.shadowMap.autoUpdate = false; // refreshed every second frame in render()
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05040c);
  let roomCube = null; // the room as a cube map: what the sheet of glass mirrors
  // The room the machine stands in, as far as its shiny parts can tell: a dark arcade with a
  // light tube overhead (the streak in the clear coat), the glow of the machine's own head, and
  // neon to the left and right. World axes: z is up, y is away from the player.
  {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.04, 0.035, 0.07), side: THREE.BackSide })));
    const lit = (r, g, b, x, y, z, w, h) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    lit(6, 6, 7, 0, -7, 22, 22, 1.1);
    lit(0.9, 0.5, 1.05, 0, 22, 12, 12, 7);
    lit(0.4, 2.2, 2.8, -24, 5, 8, 14, 7);
    lit(2.8, 0.5, 2.4, 24, 5, 8, 14, 7);
    lit(1.5, 1.25, 1.0, 0, -22, 14, 16, 5);
    // the ceiling: dim, with rows of neutral tubes, so steel shows streaks of light and reads as steel, not as neon
    lit(0.1, 0.1, 0.12, 0, 0.01, 46, 80, 80);
    for (const x of [-26, -13, 13, 26]) lit(1.5, 1.5, 1.65, x, 0.01, 40, 3.2, 70);
    // what the glass, the clear coat and the top of the side rails mirror from where the player stands:
    // a broad soft light box high on the far wall, and two bright tubes that show as streaks in the glass
    lit(0.5, 0.46, 0.62, 0, 44, 36, 30, 10);
    lit(6, 5.8, 6.6, -6, 40, 52, 0.7, 26);
    lit(6, 5.2, 5.6, 9, 46, 44, 0.6, 20);
    for (const x of [-22, -14, 14, 22]) lit(3.2, 3.1, 3.5, x, 42, 30, 0.9, 24);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.02).texture;
    roomCube = new THREE.WebGLCubeRenderTarget(128);
    new THREE.CubeCamera(1, 100, roomCube).update(renderer, env);
  }
  scene.environmentIntensity = 1;

  const camera = new THREE.PerspectiveCamera(36, 1, 2, 200);
  camera.up.set(0, 0, 1);

  const sun = new THREE.DirectionalLight(0xfff1e0, 1.25);
  sun.position.set(-3, -4, 13);
  sun.target.position.set(0, 6, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0006;
  const hemi = new THREE.HemisphereLight(0xb9a8ff, 0x2a1030, 0.75);
  scene.add(sun, sun.target, hemi);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 1.18);
  composer.addPass(bloom);
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  composer.addPass(new OutputPass());

  // ---------- helpers and materials ----------
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 28);
  cylGeo.rotateX(Math.PI / 2); // axis along z (up from the playfield)
  const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 18); // axis along y (up the table)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const sphereGeo = new THREE.SphereGeometry(1, 28, 18);
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const domeGeo = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  domeGeo.rotateX(Math.PI / 2); // a half ball, round side up
  const std = (color, roughness = 0.5, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const steel = std(0xb9bfca, 0.36, 1, { envMapIntensity: 1.1 });
  const chrome = std(0xe8ebf2, 0.07, 1, { envMapIntensity: 1.6 });
  // wireforms: brushed steel, darker than the chrome trim so the rails read as metal and do not bloom white
  const wire = std(0x7d8494, 0.34, 1, { envMapIntensity: 0.55 });
  let railSteel = null; // brushed stainless for the side rails and the lockdown bar, made below once canvasTex exists // polished stainless: side rails and lockdown bar
  const lacquer = std(0x0d0c14, 0.3, 0.25);
  const dark = std(0x15151c, 0.45, 0.4);
  const rubber = std(0x0b0b0e, 0.85);
  const redRubber = std(0xd0202e, 0.55, 0, { emissive: 0x500008, emissiveIntensity: 0.6 });
  const whitePlastic = std(0xeeeef4, 0.35);
  const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

  function post(x, y, r, h, material, parent = scene, z = 0) {
    const mesh = new THREE.Mesh(cylGeo, material);
    mesh.scale.set(r, r, h);
    mesh.position.set(x, y, z + h / 2);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function bar(a, b, r, h, material, parent = scene, z = 0) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const mesh = new THREE.Mesh(boxGeo, material);
    mesh.scale.set(Math.hypot(dx, dy), r * 2, h);
    mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z + h / 2);
    mesh.rotation.z = Math.atan2(dy, dx);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function box(w, d, h, x, y, z, material, parent = scene) {
    const mesh = new THREE.Mesh(boxGeo, material);
    mesh.scale.set(w, d, h);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }
  // brushed stainless: fine scratches along the length and a soft roll of light across the width,
  // so a rail reads as a rounded steel section even where the room gives it nothing to mirror
  const brushed = (along) => {
    const tex = canvasTex(64, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#5d6068'); gr.addColorStop(0.16, '#b9bdc6'); gr.addColorStop(0.36, '#f4f6fa'); gr.addColorStop(0.55, '#aeb3bd'); gr.addColorStop(0.86, '#8b9099'); gr.addColorStop(1, '#4c4f57');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      let seed = 11;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.07})`; g.fillRect(rnd() * w, rnd() * h, 1, 20 + rnd() * 120); }
    });
    if (along === 'x') { tex.center.set(0.5, 0.5); tex.rotation = Math.PI / 2; }
    return std(0xffffff, 0.3, 0.82, { map: tex, envMapIntensity: 1.0 });
  };
  railSteel = brushed('y');
  const barSteel = brushed('x');
  // a flat printed panel that stands up and faces the direction (nx, ny)
  function panel(w, h, x, y, z, nx, ny, material, parent = scene) {
    const mesh = new THREE.Mesh(planeGeo, material);
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    mesh.up.set(0, 0, 1);
    parent.add(mesh);
    mesh.lookAt(mesh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(nx, ny, 0)));
    return mesh;
  }
  // a star post: chrome core, rubber ring, coloured star cap
  const capMat = { red: std(0xe0263a, 0.3), blue: std(0x2a6df0, 0.3), yellow: std(0xffd21f, 0.3), white: whitePlastic };
  const grounded = []; // [x, y, size] of everything that stands on the sheet and darkens it a little where it touches
  const starGeo = new THREE.CylinderGeometry(0.82, 1, 1, 8);
  starGeo.rotateX(Math.PI / 2);
  const ringGeo1 = new THREE.TorusGeometry(1, 0.34, 8, 20); // a rubber ring, unit radius
  function starPost(x, y, r = 0.065, cap = 'red', parent = scene) {
    if (parent === scene) grounded.push([x, y, r * 8]);
    post(x, y, r * 0.6, WALL_H + 0.1, chrome, parent);
    post(x, y, r * 1.25, 0.03, capMat[cap], parent, 0.0).castShadow = false; // the foot of the plastic post
    const ring = new THREE.Mesh(ringGeo1, rubber);
    ring.scale.set(r * 1.25, r * 1.25, r * 1.5);
    ring.position.set(x, y, 0.145);
    ring.castShadow = true;
    parent.add(ring);
    const top = new THREE.Mesh(starGeo, capMat[cap]);
    top.scale.set(r * 1.5, r * 1.5, 0.075);
    top.position.set(x, y, WALL_H + 0.1);
    top.castShadow = true;
    parent.add(top);
    const sc = new THREE.Mesh(domeGeo, chrome);
    sc.scale.set(r * 0.5, r * 0.5, 0.016);
    sc.position.set(x, y, WALL_H + 0.137);
    parent.add(sc);
  }

  // ---------- the machine's measures ----------
  const X0 = TABLE.left - 0.25;
  const X1 = TABLE.laneRight + 0.15;
  const Y1 = TABLE.top + 0.15;
  const CX = (X0 + X1) / 2;
  const TH = 0.34; // thickness of the cabinet sides
  const YF = -0.75; // inside of the front wall
  const ZF = 0.86; // glass height at the front: low, so the player sees the apron and its cards over the lockdown bar
  const ZB = 2.25; // glass height at the back
  const glassZ = (y) => ZF + ((y - YF) / (Y1 + 0.1 - YF)) * (ZB - ZF);
  const slope = Math.atan2(ZB - ZF, Y1 + 0.1 - YF);
  const OUTW = X1 - X0 + TH * 2;

  // ---------- playfield: printed sheet under clear coat ----------
  const PX = 250;
  const DIAL = { x: 0, y: 2.5, r: 0.62 };
  const modeArc = MODES.map((mo, i) => {
    const a = (152 - (124 * i) / Math.max(1, MODES.length - 1)) * (Math.PI / 180);
    return { x: DIAL.x + Math.cos(a) * 1.02, y: DIAL.y + Math.sin(a) * 1.02 };
  });
  const artTex = canvasTex(Math.round((X1 - X0) * PX), Math.round(Y1 * PX), (g, w, h) => drawPlayfield(g, w, h, { X0, Y1, PX, T: TABLE, modeArc, dial: DIAL }));
  const field = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Y1), new THREE.MeshPhysicalMaterial({
    map: artTex, roughness: 0.55, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.6,
  }));
  field.position.set(CX, Y1 / 2, 0);
  field.receiveShadow = true;
  scene.add(field);
  box(X1 - X0, 0.8, 0.04, CX, -0.38, -0.02, dark);

  // the needle of the USERS dial: it barely ever leaves zero
  const needle = new THREE.Group();
  {
    const arm = new THREE.Mesh(boxGeo, glow(C.red, 1.1));
    arm.scale.set(0.5, 0.035, 0.012);
    arm.position.set(0.3, 0, 0);
    needle.add(arm);
    needle.position.set(DIAL.x, DIAL.y, 0.012);
    scene.add(needle);
  }
  let needleKick = 0;

  // ---------- cabinet ----------
  const toYZX = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
  const YE = Y1 + 2.15; // back end of the cabinet
  const sideShape = new THREE.Shape();
  [[-1.25, -3.4], [-1.25, ZF + 0.02], [Y1 + 0.15, ZB + 0.02], [YE, ZB + 0.02], [YE, -4.6]].forEach(([y, z], i) => (i ? sideShape.lineTo(y, z) : sideShape.moveTo(y, z)));
  const sideArt = canvasTex(2048, 880, drawSideArt);
  const btnMat = std(0xe0263a, 0.3, 0, { emissive: 0xff2040, emissiveIntensity: 0.3 });
  const RAIL_L = Math.hypot(Y1 + 0.9, ZB - ZF) + 0.5;
  // stainless that mirrors the room, with the fine grain and the roll of light of a brushed section
  railSteel.map.wrapT = THREE.RepeatWrapping;
  const polished = std(0xffffff, 0.2, 1, { map: railSteel.map, envMapIntensity: 1.7 });
  const sectionUV = (geo, w, len) => { const p = geo.attributes.position; const uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getZ(i) / len) * 5); return geo; };
  const roundTop = (w, h, flat, n = 14) => {
    // a cross-section: flat underneath, flat on top for `flat` of its width, rolled over at both edges
    const sh = new THREE.Shape();
    const r = (w * (1 - flat)) / 2;
    sh.moveTo(-w / 2, 0);
    for (let i = 0; i <= n; i++) { const a = Math.PI - (i / n) * (Math.PI / 2); sh.lineTo(-w / 2 + r + Math.cos(a) * r, Math.sin(a) * h); }
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 - (i / n) * (Math.PI / 2); sh.lineTo(w / 2 - r + Math.cos(a) * r, Math.sin(a) * h); }
    sh.lineTo(w / 2, 0);
    sh.closePath();
    return sh;
  };
  const railGeo = sectionUV(new THREE.ExtrudeGeometry(roundTop(TH + 0.08, 0.1, 0.5), { depth: RAIL_L, bevelEnabled: false, curveSegments: 4 }), TH + 0.08, RAIL_L);
  railGeo.rotateX(Math.PI / 2); // section in x/z, length along y
  railGeo.translate(0, RAIL_L / 2, 0);
  for (const sgn of [-1, 1]) {
    const x = sgn < 0 ? X0 - TH : X1;
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(sideShape, { depth: TH, bevelEnabled: false }).applyMatrix4(toYZX), lacquer);
    body.position.x = x;
    scene.add(body);
    const tex = sgn < 0 ? sideArt.clone() : sideArt;
    const Lw = YE + 1.25;
    tex.repeat.set(sgn / Lw, 1 / 6.9);
    tex.offset.set(sgn < 0 ? 1 - 1.25 / Lw : 1.25 / Lw, 4.6 / 6.9);
    tex.needsUpdate = true;
    const art = new THREE.Mesh(new THREE.ShapeGeometry(sideShape).applyMatrix4(toYZX), std(0xffffff, 0.35, 0.1, { map: tex, side: THREE.DoubleSide }));
    art.position.x = sgn < 0 ? X0 - TH - 0.006 : X1 + TH + 0.006;
    scene.add(art);
    // stainless side rail on top of the cabinet side, sloping with the glass
    // a real side rail is a rolled stainless section: flat on top, rounded over both edges, so the room slides along it
    const rail = new THREE.Mesh(railGeo, polished);
    rail.position.set(x + TH / 2, (Y1 + 0.15 - 1.25) / 2, (ZF + ZB) / 2 + 0.02);
    rail.rotation.x = slope;
    scene.add(rail);
    // the black glass channel under its inner edge
    const lipIn = box(0.05, RAIL_L, 0.06, sgn < 0 ? X0 + 0.005 : X1 - 0.005, (Y1 + 0.15 - 1.25) / 2, (ZF + ZB) / 2 + 0.0, dark);
    lipIn.rotation.x = slope;
    // the screws that hold it down
    for (let k = 0; k < 5; k++) {
      const yy = -0.9 + k * ((Y1 + 0.6) / 4);
      const sc = new THREE.Mesh(domeGeo, chrome);
      sc.scale.set(0.045, 0.045, 0.018);
      sc.position.set(x + TH / 2, yy, glassZ(yy) + 0.115);
      scene.add(sc);
    }
    // flipper button
    const btn = new THREE.Mesh(rodGeo, btnMat);
    btn.rotation.z = Math.PI / 2;
    btn.scale.set(0.16, 0.1, 0.16);
    btn.position.set(sgn < 0 ? X0 - TH - 0.04 : X1 + TH + 0.04, -0.5, 0.3);
    scene.add(btn);
    // LED strip inside the cabinet wall: the neon of the old picture, now only an underglow
  }
  // front: body, coin door art, lockdown bar, start button
  box(OUTW, 0.5, ZF + 3.4, CX, -1.0, (ZF - 3.4) / 2, lacquer);
  panel(OUTW, 3.75, CX, -1.256, -1.5, 0, -1, std(0xffffff, 0.35, 0.1, { map: canvasTex(1536, 860, drawFront) }));
  {
    // the lockdown bar: one rolled piece of stainless across the front, thick and rounded where the hands rest
    const geo = sectionUV(new THREE.ExtrudeGeometry(roundTop(0.7, 0.17, 0.42), { depth: OUTW + 0.14, bevelEnabled: false, curveSegments: 4 }), 0.7, OUTW + 0.14).applyMatrix4(toYZX);
    geo.translate(-(OUTW + 0.14) / 2, 0, 0);
    const lock = new THREE.Mesh(geo, polished);
    lock.position.set(CX, -1.03, ZF - 0.06);
    lock.rotation.x = slope;
    scene.add(lock);
    const lip = new THREE.Mesh(rodGeo, polished);
    lip.rotation.z = Math.PI / 2;
    lip.scale.set(0.1, OUTW + 0.14, 0.1);
    lip.position.set(CX, -1.33, ZF - 0.04);
    scene.add(lip);
  }
  const startBtn = new THREE.Mesh(rodGeo, glow(C.amber, 1));
  startBtn.scale.set(0.2, 0.1, 0.2);
  startBtn.position.set(X0 - TH + OUTW * 0.12, -1.29, -0.72);
  scene.add(startBtn);
  {
    const bezel = new THREE.Mesh(rodGeo, chrome);
    bezel.scale.set(0.25, 0.05, 0.25);
    bezel.position.set(startBtn.position.x, -1.27, startBtn.position.z);
    scene.add(bezel);
    box(OUTW - 0.3, 0.03, 0.55, CX, -1.262, -3.05, steel); // kick plate
  }
  // back wall of the playfield and the legs
  box(X1 - X0, 0.16, ZB + 0.1, CX, Y1 + 0.2, (ZB - 0.1) / 2, lacquer);
  for (const [x, y] of [[X0 - TH - 0.05, -1.05], [X1 + TH + 0.05, -1.05], [X0 - TH - 0.05, YE - 0.3], [X1 + TH + 0.05, YE - 0.3]]) {
    box(0.3, 0.3, 7.2, x, y, -5.9, steel);
    box(0.4, 0.4, 0.18, x, y, -9.42, rubber);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshBasicMaterial({
    map: canvasTex(256, 256, (g) => {
      const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128);
      gr.addColorStop(0, 'rgba(120,70,255,0.26)');
      gr.addColorStop(0.35, 'rgba(255,61,242,0.07)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
    }), transparent: true, depthWrite: false,
  }));
  floor.position.set(CX, 6, -9.5);
  scene.add(floor);
  {
    // the arcade carpet: dark, loud and a little out of focus, fading into the dark away from the machines
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.MeshBasicMaterial({ map: canvasTex(2048, 2048, (g, w) => {
      g.fillStyle = '#0b0824'; g.fillRect(0, 0, w, w);
      let seed = 77;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      const cols = ['#ff3df2', '#22d3ee', '#ffd166', '#4ade80', '#8b5cf6', '#ff4d6d'];
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 0; i < 1700; i++) {
        const sz = 10 + rnd() * 16;
        g.save(); g.translate(rnd() * w, rnd() * w); g.rotate(rnd() * 7);
        g.globalAlpha = 0.45 + rnd() * 0.35;
        g.strokeStyle = g.fillStyle = cols[(rnd() * cols.length) | 0];
        g.lineWidth = 4;
        const k = (rnd() * 5) | 0;
        g.beginPath();
        if (k === 0) { g.moveTo(-sz, 0); g.lineTo(-sz / 2, -sz / 2); g.lineTo(0, 0); g.lineTo(sz / 2, -sz / 2); g.lineTo(sz, 0); g.stroke(); }
        else if (k === 1) { g.moveTo(0, -sz * 0.7); g.lineTo(sz * 0.6, sz * 0.5); g.lineTo(-sz * 0.6, sz * 0.5); g.closePath(); g.stroke(); }
        else if (k === 2) { g.arc(0, 0, sz * 0.3, 0, 7); g.fill(); }
        else if (k === 3) { g.arc(0, 0, sz * 0.6, 0, 4); g.stroke(); }
        else g.fillRect(-sz * 0.5, -2.5, sz, 5);
        g.restore();
      }
      g.globalAlpha = 1;
      const gr = g.createRadialGradient(w / 2, w / 2, w * 0.06, w / 2, w / 2, w * 0.5);
      gr.addColorStop(0, 'rgba(5,4,12,0.3)'); gr.addColorStop(0.5, 'rgba(5,4,12,0.78)'); gr.addColorStop(0.9, 'rgba(5,4,12,1)');
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    }) }));
    carpet.position.set(CX, 6, -9.52);
    scene.add(carpet);
  }
  // a soft-focus arcade behind the machine, so it stands in a room and not in a void
  panel(90, 44, CX, Y1 + 16, 6, 0, -1, new THREE.MeshBasicMaterial({
    map: canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#05040c'; g.fillRect(0, 0, w, h);
      const blobs = [[70, 150, 60, '255,61,242'], [180, 90, 40, '34,211,238'], [330, 160, 55, '139,92,246'], [440, 100, 45, '255,180,84'], [250, 60, 30, '74,222,128'], [20, 60, 30, '34,211,238'], [490, 190, 40, '255,61,242']];
      for (const [x, y, r, c] of blobs) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${c},0.34)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    }),
  }));

  // glass: faint reflections, dust and fingerprints
  const glass = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({
    map: canvasTex(512, 1024, drawGlass), transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glass.scale.set(X1 - X0, Math.hypot(Y1 + 0.1 - YF, ZB - ZF), 1);
  glass.position.set(CX, (Y1 + 0.1 + YF) / 2, (ZF + ZB) / 2);
  glass.rotation.x = slope;
  glass.renderOrder = 5;
  scene.add(glass);

  const glassShine = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({
    color: 0x000000, envMap: roomCube.texture, combine: THREE.AddOperation, reflectivity: 1, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glassShine.scale.copy(glass.scale);
  glassShine.position.copy(glass.position);
  glassShine.rotation.x = slope;
  glassShine.renderOrder = 6;
  scene.add(glassShine);
  box(X1 - X0, 0.05, 0.05, CX, YF + 0.03, ZF + 0.035, dark); // the glass channel at the lockdown bar
  let glassMirror = null;
  // the ceiling tubes in the glass: two sharp streaks that slide across it as the head moves, the way a real reflection does
  const glareTex = canvasTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const streak = (x0, wd, a) => {
      const gr = g.createLinearGradient(x0, 0, x0 + wd, 0);
      gr.addColorStop(0, 'rgba(215,225,255,0)'); gr.addColorStop(0.42, `rgba(225,232,255,${a * 0.35})`); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(0.58, `rgba(225,232,255,${a * 0.35})`); gr.addColorStop(1, 'rgba(215,225,255,0)');
      g.fillStyle = gr; g.fillRect(x0, 0, wd, h);
    };
    streak(w * 0.1, w * 0.1, 0.9); streak(w * 0.27, w * 0.035, 0.6); streak(w * 0.62, w * 0.14, 0.7);
    // the streaks die away towards the player and towards the head
    const fade = g.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.25, 'rgba(0,0,0,0)'); fade.addColorStop(0.7, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(0, 0, w, h);
  });
  glareTex.wrapS = THREE.RepeatWrapping;
  glareTex.repeat.set(0.8, 1);
  const glareMat = new THREE.MeshBasicMaterial({ map: glareTex, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false });
  {
    // sheared, so the streaks lean the way light falls across a sloping sheet
    const geo = new THREE.PlaneGeometry(1, 1);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + uv.getY(i) * 0.35);
    const glare = new THREE.Mesh(geo, glareMat);
    glare.scale.copy(glass.scale);
    glare.position.copy(glass.position);
    glare.position.z += 0.004;
    glare.rotation.x = slope;
    glare.renderOrder = 6;
    scene.add(glare);
  }

  // apron: sloping metal cover with the two cards and the lamp counter of the running joke
  const AW = 2.55 - X0;
  const ACX = (X0 + 2.55) / 2;
  const apronY1 = 0.54;
  const apronZ0 = 0.54;
  const apronZ1 = 0.32;
  const apronSlope = Math.atan2(apronZ1 - apronZ0, apronY1 - YF);
  const apron = new THREE.Mesh(planeGeo, std(0xffffff, 0.4, 0.3, { map: canvasTex(1536, 620, drawApron) }));
  apron.scale.set(AW, Math.hypot(apronY1 - YF, apronZ0 - apronZ1), 1);
  apron.position.set(ACX, (apronY1 + YF) / 2, (apronZ0 + apronZ1) / 2);
  apron.rotation.x = apronSlope;
  apron.receiveShadow = true;
  scene.add(apron);
  box(AW, 0.5 - YF, 0.2, ACX, (0.5 + YF) / 2, 0.02, lacquer);
  box(0.06, 0.5 - YF, 0.5, 2.55, (0.5 + YF) / 2, 0.25, steel);
  const counterCv = document.createElement('canvas');
  counterCv.width = 640;
  counterCv.height = 260;
  const counterTex = new THREE.CanvasTexture(counterCv);
  counterTex.colorSpace = THREE.SRGBColorSpace;
  const counterMat = new THREE.MeshBasicMaterial({ map: counterTex });
  let counterKey = '';
  let counterFlash = 0;
  {
    const mesh = new THREE.Mesh(planeGeo, counterMat);
    // high on the apron, where the player's eye still reaches it over the lockdown bar
    const counterY = 0.21;
    mesh.scale.set(1.36, 0.52, 1);
    mesh.position.set(ACX, counterY, apronZ0 + (apronZ1 - apronZ0) * ((counterY - YF) / (apronY1 - YF)) + 0.015);
    mesh.rotation.x = apronSlope;
    scene.add(mesh);
  }

  // ---------- backbox: translite, speaker panel, the display, a topper with the two numbers ----------
  const BW = OUTW + 0.7;
  const BD = 1.9;
  const BZ = ZB + 0.05;
  const BH = 6.3;
  const BY = Y1 + 0.25; // front face
  box(BW, BD, BH, CX, BY + BD / 2, BZ + BH / 2, lacquer);
  box(BW + 0.16, BD + 0.16, 0.14, CX, BY + BD / 2, BZ + BH + 0.07, dark);
  const transMat = new THREE.MeshBasicMaterial({ map: canvasTex(1792, 1024, drawTranslite) });
  panel(BW - 0.5, 4.0, CX, BY - 0.012, BZ + 2.12 + 2.0, 0, -1, transMat);
  panel(BW - 0.5, 1.86, CX, BY - 0.012, BZ + 0.12 + 0.93, 0, -1, std(0xffffff, 0.45, 0.2, { map: canvasTex(1792, 476, drawSpeakerPanel) }));
  for (const z of [BZ + 0.06, BZ + 2.05, BZ + BH - 0.09]) box(BW - 0.36, 0.08, 0.1, CX, BY - 0.03, z, steel);
  for (const sgn of [-1, 1]) {
    box(0.1, 0.08, BH - 0.1, CX + sgn * (BW / 2 - 0.2), BY - 0.03, BZ + BH / 2, steel);
    const tex = sideArt.clone();
    tex.repeat.set(0.24, 1);
    tex.offset.set(0.38, 0);
    tex.needsUpdate = true;
    panel(BD, BH, CX + sgn * (BW / 2 + 0.006), BY + BD / 2, BZ + BH / 2, sgn, 0, std(0xffffff, 0.35, 0.1, { map: tex }));
  }
  {
    // what a player really sees in the glass: the lit head of the machine, upside down and faint
    const y0 = 7.4;
    const y1 = Y1 - 0.1;
    const geo = new THREE.PlaneGeometry(1, 1, 1, 4);
    const col = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < geo.attributes.position.count; i++) { const v = Math.max(0, geo.attributes.position.getY(i) + 0.5) ** 1.5; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tex = transMat.map.clone();
    tex.repeat.set(1, -1);
    tex.offset.set(0, 1);
    tex.needsUpdate = true;
    glassMirror = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
    glassMirror.scale.set(X1 - X0 - 0.5, Math.hypot(y1 - y0, glassZ(y1) - glassZ(y0)), 1);
    glassMirror.position.set(CX, (y0 + y1) / 2, glassZ((y0 + y1) / 2) + 0.01);
    glassMirror.rotation.x = slope;
    glassMirror.renderOrder = 6;
    scene.add(glassMirror);
  }
  const dmdCanvas = document.getElementById('dmd-canvas');
  let dmdTex = null;
  if (dmdCanvas) {
    dmdTex = new THREE.CanvasTexture(dmdCanvas);
    dmdTex.colorSpace = THREE.SRGBColorSpace;
    dmdTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const DW = (BW - 0.5) * 0.7;
    const DZ = BZ + 0.12 + 0.93;
    panel(DW, DW / 4, CX, BY - 0.03, DZ, 0, -1, new THREE.MeshBasicMaterial({ map: dmdTex, color: new THREE.Color(1.45, 1.45, 1.45) }));
    // the bezel: a black frame that stands proud of the panel, with a thin steel trim
    for (const sz of [-1, 1]) {
      box(DW + 0.2, 0.09, 0.1, CX, BY - 0.05, DZ + sz * (DW / 8 + 0.05), dark);
      box(0.1, 0.09, DW / 4 + 0.2, CX + sz * (DW / 2 + 0.05), BY - 0.05, DZ, dark);
      box(DW + 0.3, 0.05, 0.025, CX, BY - 0.04, DZ + sz * (DW / 8 + 0.112), steel);
    }
  }
  panel(3.6, 0.9, CX, BY + 0.5, BZ + BH + 0.14 + 0.62, 0, -1, counterMat);
  box(3.8, 0.2, 1.1, CX, BY + 0.62, BZ + BH + 0.14 + 0.62, dark);

  // ---------- the arcade: a machine on either side. Somebody shipped those too. Nobody is playing them. ----------
  const rowMats = [];
  {
    const sideGeo = new THREE.ExtrudeGeometry(sideShape, { depth: TH, bevelEnabled: false }).applyMatrix4(toYZX);
    const faceGeo = new THREE.ShapeGeometry(sideShape).applyMatrix4(toYZX);
    const Lw = YE + 1.25;
    const others = [
      [-1, 'WAITLIST PINBALL', 'COMING SOON', 'JOIN THE WAITLIST', '#22d3ee', '#0b3a58'],
      [1, 'UBER FOR PINBALL', 'YOUR BALL IS', '4 MINUTES AWAY', '#ffb454', '#5a2408'],
    ];
    for (const [sgn, title, l1, l2, col, deep] of others) {
      const grp = new THREE.Group();
      const fs = -sgn; // the side of it that faces our machine
      const art = canvasTex(1024, 440, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, w, h);
        gr.addColorStop(0, '#0a0718'); gr.addColorStop(1, deep);
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.save(); g.globalAlpha = 0.45; g.strokeStyle = col; g.lineWidth = 26;
        for (let x = -h; x < w; x += 150) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h * 0.7, 0); g.stroke(); }
        g.restore();
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.font = F(92); g.lineWidth = 24; g.strokeStyle = '#06040e'; g.fillStyle = col;
        g.strokeText(title, w * 0.47, h * 0.5); g.fillText(title, w * 0.47, h * 0.5);
      });
      art.repeat.set(fs / Lw, 1 / 6.9);
      art.offset.set(fs < 0 ? 1 - 1.25 / Lw : 1.25 / Lw, 4.6 / 6.9);
      for (const s2 of [-1, 1]) {
        const x = s2 < 0 ? X0 - TH : X1;
        const body = new THREE.Mesh(sideGeo, lacquer);
        body.position.x = x;
        grp.add(body);
        const rail = new THREE.Mesh(railGeo, polished);
        rail.position.set(x + TH / 2, (Y1 + 0.15 - 1.25) / 2, (ZF + ZB) / 2 + 0.02);
        rail.rotation.x = slope;
        grp.add(rail);
      }
      const face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: art, color: new THREE.Color(0.5, 0.5, 0.5), side: THREE.DoubleSide }));
      face.position.x = fs < 0 ? X0 - TH - 0.006 : X1 + TH + 0.006;
      grp.add(face);
      // its playfield under its glass: lit, in attract mode, for nobody
      const deckMat = new THREE.MeshBasicMaterial({ map: canvasTex(256, 512, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0d0a2a'); bg.addColorStop(1, deep);
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        let seed = sgn < 0 ? 5 : 19;
        const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
        for (let i = 0; i < 26; i++) {
          const x = 20 + rnd() * (w - 40); const y = 30 + rnd() * (h - 60); const r = 8 + rnd() * 22;
          const bl = g.createRadialGradient(x, y, 0, x, y, r);
          const c2 = ['255,61,242', '34,211,238', '255,209,102', '74,222,128'][(rnd() * 4) | 0];
          bl.addColorStop(0, `rgba(${c2},0.85)`); bl.addColorStop(1, `rgba(${c2},0)`);
          g.fillStyle = bl; g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = F(30); g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#06040e'; g.fillStyle = col;
        const [a, b2] = [title.replace(' PINBALL', ''), 'PINBALL'];
        g.strokeText(a, w / 2, h * 0.56); g.fillText(a, w / 2, h * 0.56);
        g.strokeText(b2, w / 2, h * 0.64); g.fillText(b2, w / 2, h * 0.64);
      }) });
      const deck = new THREE.Mesh(planeGeo, deckMat);
      deck.scale.copy(glass.scale);
      deck.position.copy(glass.position);
      deck.position.z -= 0.3;
      deck.rotation.x = slope;
      grp.add(deck);
      box(OUTW, 0.5, ZF + 3.4, CX, -1.0, (ZF - 3.4) / 2, lacquer, grp);
      box(OUTW + 0.14, 0.7, 0.2, CX, -1.05, ZF - 0.02, barSteel, grp).rotation.x = slope;
      box(X1 - X0, 0.16, ZB + 0.1, CX, Y1 + 0.2, (ZB - 0.1) / 2, lacquer, grp);
      box(BW, BD, BH, CX, BY + BD / 2, BZ + BH / 2, lacquer, grp);
      const headMat = new THREE.MeshBasicMaterial({ map: canvasTex(512, 384, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0b0a3a'); bg.addColorStop(1, deep);
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = '#06040e';
        g.font = F(58); g.lineWidth = 14; g.fillStyle = col;
        const [a, b2] = [title.replace(' PINBALL', ''), 'PINBALL'];
        g.strokeText(a, w / 2, h * 0.26); g.fillText(a, w / 2, h * 0.26);
        g.strokeText(b2, w / 2, h * 0.46); g.fillText(b2, w / 2, h * 0.46);
        g.font = F(30, false); g.lineWidth = 8; g.fillStyle = '#fff';
        g.strokeText(l1, w / 2, h * 0.7); g.fillText(l1, w / 2, h * 0.7);
        g.strokeText(l2, w / 2, h * 0.82); g.fillText(l2, w / 2, h * 0.82);
      }) });
      panel(BW - 0.5, 4.0, CX, BY - 0.012, BZ + 2.12 + 2.0, 0, -1, headMat, grp);
      // where its display would be: the number of players it has had
      panel((BW - 0.5) * 0.7, 0.9, CX, BY - 0.02, BZ + 1.05, 0, -1, new THREE.MeshBasicMaterial({ map: canvasTex(384, 96, (g, w, h) => {
        g.fillStyle = '#1a0d04'; g.fillRect(0, 0, w, h);
        g.font = `900 40px ui-monospace, Menlo, Consolas, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffab3d';
        g.fillText('PLAYERS: 0', w / 2, h / 2 + 2);
      }) }), grp);
      for (const [x, y] of [[X0 - TH - 0.05, -1.05], [X1 + TH + 0.05, -1.05], [X0 - TH - 0.05, YE - 0.3], [X1 + TH + 0.05, YE - 0.3]]) box(0.3, 0.3, 7.2, x, y, -5.9, steel, grp);
      grp.position.x = sgn * (OUTW + 3.4); // elbow room: a player at each machine, hands on the flipper buttons
      scene.add(grp);
      rowMats.push({ deckMat, headMat, faceMat: face.material, ph: sgn * 1.7 });
    }
  }

  // ---------- ball guides, lane guides, posts ----------
  const LANE_FIRST = TABLE.walls.length - 5;
  const guide = std(0xd4d9e3, 0.24, 1, { envMapIntensity: 1.25 }); // ball guides: bright stainless strip
  const lamps = []; // strips and plastics that take part in the light shows: { mat, base, y }
  TABLE.walls.forEach((path, i) => {
    if (i === 8 || i === 9) return; // the slingshots have rubber, not steel
    const r = TUNE.wallRadius;
    if (i >= LANE_FIRST) {
      // rollover lane guides: lit plastic between two posts
      const mat = glow(C.amber, 0.7);
      bar(path[0], path[1], r * 0.9, WALL_H * 0.75, mat);
      for (const p of path) { post(p[0], p[1], r * 1.15, WALL_H * 0.8, whitePlastic); post(p[0], p[1], r * 0.6, 0.03, chrome, scene, WALL_H * 0.8); }
      lamps.push({ mat, base: new THREE.Color(C.amber), y: 10.6, k: 0.7 });
      return;
    }
    path.forEach((p, k) => {
      post(p[0], p[1], r, WALL_H, guide);
      if (k) {
        bar(path[k - 1], p, r, WALL_H, guide);
        // the rolled top edge of the strip catches the light
        bar(path[k - 1], p, r * 0.5, 0.014, chrome, scene, WALL_H).castShadow = false;
      }
    });
    if (i >= 6) for (const p of [path[0], path[path.length - 1]]) starPost(p[0], p[1], r * 1.25, i < 8 ? 'blue' : i < 12 ? 'yellow' : 'red');
  });
  for (const p of TABLE.posts) starPost(p.x, p.y, p.r, 'white');
  // LED strips along the inside of the cabinet: what is left of the old neon tubes
  for (const [a, b, col] of [[[X0 + 0.03, 0.6], [X0 + 0.03, Y1 - 0.2], C.violet], [[X1 - 0.03, 0.6], [X1 - 0.03, Y1 - 0.2], C.violet], [[X0 + 0.2, Y1 + 0.1], [X1 - 0.2, Y1 + 0.1], C.magenta]]) {
    const mat = glow(col, 1);
    bar(a, b, 0.02, 0.05, mat, scene, 0.62).castShadow = false;
    lamps.push({ mat, base: new THREE.Color(col), y: (a[1] + b[1]) / 2, k: 1 });
  }
  const gateGroup = new THREE.Group();
  bar(TABLE.gate[0], TABLE.gate[1], 0.012, 0.012, chrome, gateGroup, WALL_H * 0.9);
  bar(TABLE.gate[0], TABLE.gate[1], 0.008, WALL_H * 0.7, std(0xff4d6d, 0.4, 0, { transparent: true, opacity: 0.55 }), gateGroup, 0.05);
  scene.add(gateGroup);

  // ---------- inserts: translucent plastic windows lit from below ----------
  const inserts = [];
  const insertTex = new Map();
  function insert({ x, y, r = 0.13, color, label = '', shape = 'circle', rot = 0, wide = 1 }) {
    const key = `${shape}|${label}`;
    if (!insertTex.has(key)) insertTex.set(key, canvasTex(128, 128, (c) => drawInsert(c, shape, label)));
    const material = new THREE.MeshBasicMaterial({ map: insertTex.get(key), transparent: true });
    const mesh = new THREE.Mesh(planeGeo, material);
    mesh.scale.set(r * 2 * wide, r * 2, 1);
    mesh.position.set(x, y, 0.004 + inserts.length * 0.00003);
    mesh.rotation.z = rot;
    scene.add(mesh);
    const it = { material, base: new THREE.Color(color), level: 0, x, y, pool: null, tint: null };
    inserts.push(it);
    return it;
  }
  // a lit shot throws its colour onto the printed sheet around it, the way a lamp under an insert does
  let poolTex = null;
  function sheetGlow(x, y, r) {
    poolTex ??= canvasTex(64, 64, (c) => {
      const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    });
    const m = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.scale.set(r, r, 1);
    m.position.set(x, y, 0.0032);
    m.renderOrder = 1;
    scene.add(m);
    return m.material;
  }
  function pool(it, r) {
    it.pool = sheetGlow(it.x, it.y, r);
    return it;
  }
  // Four real lights are shared by every lamp that can flash (bumpers, slingshots, flasher domes): each frame they go
  // to the four hottest ones. The shaders always loop over four lights, however many lamps the table has.
  const hot = [];
  const hotSrc = (x, y, z, d) => { const src = { x, y, z, d, c: new THREE.Color(), v: 0, used: -1 }; hot.push(src); return src; };
  const hotLights = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight(0xffffff, 0, 4, 1.6); scene.add(l); return l; });
  const L = {
    lanes: TABLE.topLanes.map((l) => insert({ x: l.x, y: l.y - 0.02, r: 0.19, color: C.amber, label: l.letter })),
    drops: TABLE.drops.map((d) => insert({ x: d.x + 0.05, y: d.y - 0.3, r: 0.095, color: C.magenta, label: d.letter })),
    prompt: insert({ x: 0.66, y: 5.66, r: 0.24, color: C.magenta, shape: 'arrow' }),
    mystery: insert({ x: 0.7, y: 5.24, r: 0.15, color: C.gold, label: '?' }),
    ramp: insert({ x: 1.22, y: 5.42, r: 0.24, color: C.green, shape: 'arrow', rot: -0.33 }),
    center: insert({ x: 0.07, y: 5.72, r: 0.22, color: C.orange, shape: 'arrow' }),
    locks: [0, 1, 2].map((i) => insert({ x: 1.22 + i * 0.18, y: 5.1 - i * 0.03, r: 0.075, color: C.green })),
    orbitL: insert({ x: -2.26, y: 5.3, r: 0.23, color: C.cyan, shape: 'arrow', rot: 0.06 }),
    orbitR: insert({ x: 2.26, y: 5.3, r: 0.23, color: C.cyan, shape: 'arrow', rot: -0.06 }),
    user: insert({ x: -1.45, y: 5.46, r: 0.16, color: C.gold, label: '☺' }),
    bed: [0, 1, 2, 3, 4].map((i) => insert({ x: -1.76 + i * 0.19, y: 6.98 - Math.abs(i - 2) * 0.015, r: 0.075, color: C.violet })),
    hammock: insert({ x: -0.86, y: 7.72, r: 0.14, color: C.violet, label: 'ZZ' }),
    standups: TABLE.standups.map((t) => insert({ x: t.x + t.nx * 0.27, y: t.y, r: 0.1, color: t.bank === 'fix' ? C.amber : C.green, label: t.letter, shape: 'rect' })),
    modes: MODES.map((mo, i) => insert({ x: modeArc[i].x, y: modeArc[i].y, r: 0.17, color: C.violet, label: mo.short || '' })),
    wizard: insert({ x: DIAL.x, y: DIAL.y, r: 0.14, color: C.red, label: '!!' }),
    save: insert({ x: 0, y: 1.9, r: 0.12, color: C.green }),
    inL: insert({ x: -1.9, y: 2.75, r: 0.1, color: C.blue }),
    inR: insert({ x: 1.9, y: 2.75, r: 0.1, color: C.blue }),
    outL: insert({ x: -2.36, y: 2.6, r: 0.11, color: C.green, shape: 'arrow' }),
    outR: insert({ x: 2.36, y: 2.6, r: 0.11, color: C.green, shape: 'arrow' }),
  };
  // the sign-up page: a lit plaque at the mouth of the left orbit, dark until somebody clicks the link
  const signupMat = new THREE.MeshBasicMaterial({ map: canvasTex(384, 96, (c, cw, ch) => drawSign(c, cw, ch, 'SIGN-UP PAGE', C.gold)), transparent: true });
  {
    const m = new THREE.Mesh(planeGeo, signupMat);
    m.scale.set(0.8, 0.2, 1);
    m.position.set(-2.06, 4.93, 0.006);
    m.rotation.z = 0.06;
    scene.add(m);
  }
  for (const it of [L.prompt, L.ramp, L.center, L.orbitL, L.orbitR]) pool(it, 1.5);
  pool(L.user, 1.1); pool(L.hammock, 1.1); pool(L.save, 0.9); pool(L.inL, 1.3);
  const SHOT_INS = { ramp: L.ramp, center: L.center, orbitL: L.orbitL, orbitR: L.orbitR, scoop: L.prompt, hammock: L.hammock };
  const chainIns = [['ramp', L.ramp], ['center', L.center], ['orbitL', L.orbitL], ['orbitR', L.orbitR], ['scoop', L.prompt], ['hammock', L.hammock]];
  const pulses = new Map();
  const pulse = (it, t = 0.35) => pulses.set(it, t);

  // ---------- general illumination: small warm bulbs all over the table ----------
  const GI = [[-1.68, 3.85], [1.68, 3.85], [-1.74, 2.4], [1.74, 2.4], [-2.12, 3.4], [2.12, 3.4], [-0.95, 1.95], [0.95, 1.95],
    [-2.45, 4.75], [2.45, 4.75], [-1.3, 7.05], [-0.3, 6.95], [0.4, 6.9], [1.05, 7.1], [-1.55, 9.5], [1.75, 9.5], [-0.3, 8.45], [0.55, 8.5],
    [-2.3, 9.8], [2.3, 10.2], [-1.25, 11.2], [-0.5, 11.25], [0.25, 11.35], [1.0, 11.25], [1.75, 11.2], [-1.9, 11.7], [2.3, 11.6], [0.12, 9.9]];
  const giPos = new Float32Array(GI.length * 3);
  const giCol = new Float32Array(GI.length * 3);
  GI.forEach(([x, y], i) => { giPos[i * 3] = x; giPos[i * 3 + 1] = y; giPos[i * 3 + 2] = 0.3; post(x, y, 0.03, 0.24, whitePlastic).castShadow = false; });
  const sparkTex = canvasTex(64, 64, (c) => {
    const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
  });
  const giGeo = new THREE.BufferGeometry();
  giGeo.setAttribute('position', new THREE.BufferAttribute(giPos, 3));
  giGeo.setAttribute('color', new THREE.BufferAttribute(giCol, 3));
  const giPoints = new THREE.Points(giGeo, new THREE.PointsMaterial({ size: 0.5, map: sparkTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  giPoints.frustumCulled = false;
  scene.add(giPoints);

  // ---------- pop bumpers: skirt, lit body, steel ring, printed cap ----------
  const turned = (pts) => { const g2 = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r * TUNE.bumperRadius, z)), 36); g2.rotateX(Math.PI / 2); return g2; };
  const skirtGeo = turned([[0.5, 0.0], [1.36, 0.0], [1.34, 0.022], [1.12, 0.045], [0.95, 0.06], [0.5, 0.062]]);
  const collarGeo = turned([[0.82, 0.215], [0.98, 0.222], [1.0, 0.24], [1.1, 0.248], [1.13, 0.268], [0.82, 0.27]]);
  const capScrews = [];
  const bumpers = TABLE.bumpers.map((b, i) => {
    const R = TUNE.bumperRadius;
    for (const [geo, mat] of [[skirtGeo, whitePlastic], [collarGeo, chrome]]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(b.x, b.y, 0);
      m.castShadow = true;
      scene.add(m);
    }
    post(b.x, b.y, R * 0.6, 0.3, dark);
    const body = glow(C.red, 0.8);
    const bodyMesh = post(b.x, b.y, R * 0.8, 0.17, body, scene, 0.06);
    bodyMesh.material.transparent = true;
    bodyMesh.material.opacity = 0.85;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 1.04, 0.03, 10, 36), chrome);
    ring.position.set(b.x, b.y, 0.15);
    ring.castShadow = true;
    scene.add(ring);
    for (const sx of [-1, 1]) post(b.x + sx * R * 1.04, b.y, 0.018, 0.15, chrome);
    const cap = glow(C.red, 1);
    const capMesh = post(b.x, b.y, R * 1.1, 0.07, cap, scene, 0.27);
    const top = new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (c) => drawBumperCap(c, 256, ['YES!', 'DONE!', 'SURE!'][i % 3])) });
    const label = new THREE.Mesh(new THREE.CircleGeometry(R * 1.1, 40), top);
    label.position.set(b.x, b.y, 0.345);
    scene.add(label);
    const light = hotSrc(b.x, b.y, 0.6, 3.2);
    const lamp = sheetGlow(b.x, b.y, R * 5.2); // the bulb in the body, as it lands on the sheet
    grounded.push([b.x, b.y, R * 3.3]);
    // the two screws through the cap
    for (const sy of [-1, 1]) { const sc = new THREE.Mesh(domeGeo, chrome); sc.scale.set(0.022, 0.022, 0.012); sc.position.set(b.x, b.y + sy * R * 0.82, 0.346); scene.add(sc); capScrews.push(sc); }
    return { ...b, body, cap, top, capMesh, label, ring, light, lamp, flash: 0 };
  });

  // ---------- slingshots: printed plastic on three star posts, a rubber band that kicks ----------
  const slings = TABLE.slings.map((s) => {
    const sgn = s.side === 'left' ? -1 : 1;
    const bpt = [sgn * 1.68, 2.45];
    const shape = new THREE.Shape();
    shape.moveTo(s.a[0], s.a[1] + 0.1);
    shape.lineTo(bpt[0] + sgn * 0.06, bpt[1] - 0.05);
    shape.lineTo(s.c[0] - sgn * 0.04, s.c[1] - 0.06);
    shape.closePath();
    const tex = canvasTex(192, 480, (c, w, h) => drawSlingPlastic(c, w, h, s.side, [s.side === 'left' ? 'FIX IT' : 'BUT GOOD']));
    const xmin = sgn < 0 ? -1.76 : 1.0;
    tex.repeat.set(1 / 0.76, 1 / 1.9);
    tex.offset.set(-xmin / 0.76, -1.95 / 1.9);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(C.magenta).multiplyScalar(0.8), transparent: true, opacity: 0.9 });
    const plastic = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
    plastic.position.z = WALL_H + 0.13;
    scene.add(plastic);
    for (const p of [s.a, bpt, s.c]) starPost(p[0], p[1], 0.06, 'yellow');
    bar(s.a, bpt, 0.035, 0.07, rubber, scene, 0.1);
    bar(bpt, s.c, 0.035, 0.07, rubber, scene, 0.1);
    const band = bar(s.a, s.c, 0.035, 0.07, redRubber, scene, 0.1);
    const home = band.position.clone();
    const light = hotSrc(sgn * 1.4, 2.8, 0.5, 2.5);
    light.c.set(C.magenta);
    // the screws that hold the plastic on its posts
    for (const p of [s.a, bpt, s.c]) { const sc = new THREE.Mesh(domeGeo, chrome); sc.scale.set(0.03, 0.03, 0.014); sc.position.set(p[0] * 0.97 + sgn * 0.0, p[1], WALL_H + 0.185); scene.add(sc); }
    return { ...s, band, home, mat, light, flash: 0 };
  });

  // ---------- drop targets (SHIP IT) ----------
  const slotMat = new THREE.MeshBasicMaterial({ color: 0x020203 });
  const dropMeshes = TABLE.drops.map((d) => {
    const grp = new THREE.Group();
    const faceMat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (c) => drawTargetFace(c, 64, d.letter, false)), color: new THREE.Color(0xffc9fb) });
    const body = new THREE.Mesh(boxGeo, std(0xf2e9f2, 0.35, 0, { emissive: C.magenta, emissiveIntensity: 0.25 }));
    body.scale.set(d.hw * 2, d.hh * 2, 0.27);
    body.castShadow = true;
    const top = new THREE.Mesh(planeGeo, faceMat);
    top.scale.set(d.hw * 2, d.hh * 2 + 0.06, 1);
    top.position.z = 0.137;
    const front = new THREE.Mesh(planeGeo, faceMat);
    front.scale.set(d.hw * 2 - 0.01, 0.24, 1);
    front.rotation.x = Math.PI / 2;
    front.position.y = -d.hh - 0.002;
    grp.add(body, top, front);
    grp.position.set(d.x, d.y, 0.135);
    grp.rotation.z = d.angle;
    scene.add(grp);
    const slot = new THREE.Mesh(planeGeo, slotMat);
    slot.scale.set(d.hw * 2 + 0.05, d.hh * 2 + 0.05, 1);
    slot.position.set(d.x, d.y, 0.0036);
    slot.rotation.z = d.angle;
    scene.add(slot);
    return { grp, z: 0.135 };
  });

  // ---------- stand-up targets on the walls (F-I-X, Y-E-S) and the REAL USER target ----------
  const standups = TABLE.standups.map((t) => {
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (c) => drawTargetFace(c, 64, t.letter, false)) });
    box(0.03, 0.2, 0.26, 0, 0, 0.13, steel, grp);
    box(0.035, 0.19, 0.2, t.nx * 0.03, 0, 0.17, whitePlastic, grp);
    panel(0.19, 0.2, t.nx * 0.05, 0, 0.17, t.nx, 0, mat, grp);
    const cap = new THREE.Mesh(planeGeo, mat);
    cap.scale.set(0.09, 0.19, 1);
    cap.position.set(t.nx * 0.02, 0, 0.275);
    grp.add(cap);
    grp.position.set(t.x, t.y, 0);
    scene.add(grp);
    return { ...t, grp, mat, flash: 0, base: new THREE.Color(t.bank === 'fix' ? C.amber : C.green) };
  });
  const userT = TABLE.userTarget;
  const userMat = new THREE.MeshBasicMaterial({ map: canvasTex(96, 96, (c) => drawTargetFace(c, 96, '☺', true)) });
  {
    post(userT.x, userT.y, userT.r * 0.5, 0.2, steel);
    post(userT.x, userT.y, userT.r, 0.07, whitePlastic, scene, 0.17);
    const face = new THREE.Mesh(new THREE.CircleGeometry(userT.r, 28), userMat);
    face.position.set(userT.x, userT.y, 0.245);
    scene.add(face);
  }
  let userFlash = 0;
  // the safety net: the post between the flippers
  const postMat = glow(C.green, 0.4);
  const centerPost = new THREE.Group();
  {
    const cp = TABLE.centerPost;
    post(0, 0, cp.r * 0.8, 0.3, chrome, centerPost);
    post(0, 0, cp.r * 1.2, 0.09, rubber, centerPost, 0.09);
    post(0, 0, cp.r * 0.75, 0.03, postMat, centerPost, 0.3);
    centerPost.position.set(cp.x, cp.y, -0.34);
    scene.add(centerPost);
    post(cp.x, cp.y, cp.r * 1.35, 0.004, rubber).castShadow = false;
  }
  let postZ = -0.34;
  let postFlash = 0;

  // ---------- flippers: tapered cream bats with a red rubber ring ----------
  const flipperMat = std(0xfff1d0, 0.28, 0, { emissive: 0xff9a2a, emissiveIntensity: 0.08 });
  function batShape(Lf, r0, r1) {
    const sh = new THREE.Shape();
    const a = Math.asin((r0 - r1) / Lf);
    sh.absarc(0, 0, r0, Math.PI / 2 + a, Math.PI * 1.5 - a, false);
    sh.absarc(Lf, 0, r1, -Math.PI / 2 - a, Math.PI / 2 + a, false);
    sh.closePath();
    return sh;
  }
  const flipperMeshes = {};
  {
    const nutGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    nutGeo.rotateX(Math.PI / 2);
    // the maker's mark pressed into the top of the bat
    const markMat = new THREE.MeshBasicMaterial({ map: canvasTex(256, 64, (c) => {
      c.clearRect(0, 0, 256, 64);
      c.font = F(34); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(190,40,60,0.9)';
      c.fillText('SHIP IT!', 128, 34);
    }), transparent: true, depthWrite: false });
    const makeGeos = (Lf, R) => {
      const k = R / TUNE.flipperRadius;
      return {
        batGeo: new THREE.ExtrudeGeometry(batShape(Lf, R * 1.04, R * 0.72), { depth: 0.23, bevelEnabled: true, bevelSize: 0.022 * k, bevelThickness: 0.03 * k, bevelSegments: 3, curveSegments: 16 }),
        ringGeo: new THREE.ExtrudeGeometry(batShape(Lf, R * 1.3, R * 1.0), { depth: 0.1, bevelEnabled: true, bevelSize: 0.03 * k, bevelThickness: 0.03 * k, bevelSegments: 3, curveSegments: 16 }),
      };
    };
    const mainGeos = makeGeos(TUNE.flipperLength, TUNE.flipperRadius);
    const upperGeos = makeGeos(TUNE.upperFlipperLength, TUNE.upperFlipperRadius);
    const addFlipperMesh = (side, Lf, R, { batGeo, ringGeo }) => {
      const grp = new THREE.Group();
      const bat = new THREE.Mesh(batGeo, flipperMat);
      bat.position.z = 0.035;
      bat.castShadow = true;
      const ring = new THREE.Mesh(ringGeo, redRubber);
      ring.castShadow = true;
      ring.position.z = 0.085;
      grp.add(bat, ring);
      // hub: a chrome washer, a hex nut and the end of the shaft
      post(0, 0, R * 0.74, 0.025, chrome, grp, 0.28);
      const nut = new THREE.Mesh(nutGeo, steel);
      nut.scale.set(R * 0.5, R * 0.5, 0.045);
      nut.position.z = 0.325;
      grp.add(nut);
      post(0, 0, R * 0.22, 0.03, chrome, grp, 0.345);
      const mark = new THREE.Mesh(planeGeo, markMat);
      mark.scale.set(Lf * 0.62, Lf * 0.155, 1);
      mark.position.set(Lf * 0.56, 0, 0.283);
      if (side !== 'left') mark.rotation.z = Math.PI;
      grp.add(mark);
      const p = sim.flippers[side].body.translation();
      grp.position.set(p.x, p.y, 0);
      scene.add(grp);
      flipperMeshes[side] = grp;
    };
    for (const side of ['left', 'right']) addFlipperMesh(side, TUNE.flipperLength, TUNE.flipperRadius, mainGeos);
    addFlipperMesh('upper', TUNE.upperFlipperLength, TUNE.upperFlipperRadius, upperGeos);
  }

  // ---------- ramps: clear plastic channels with steel wires, flaps, legs and signs ----------
  const ramps = TABLE.ramps.map((r, id) => {
    const col = id === 0 ? C.green : C.orange;
    const wire = std(0xc3c9d4, 0.2, 1, { envMapIntensity: 1.15 }); // habitrail: polished steel wire
    const N = 120;
    let legs = 0;
    const W = 0.185;
    const H = 0.15;
    const NP = id === 0 ? 17 : 12; // samples of clear plastic at the entrance; after that the ball rides steel wires
    const pos = [];
    const idx = [];
    const edge = [[], []];
    const wires = [[], []];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const p = rampPoint(s, id);
      const q = rampPoint(Math.min(1, s + 0.004), id);
      const o = rampPoint(Math.max(0, s - 0.004), id);
      const tl = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
      const ux = -(q[1] - o[1]) / tl;
      const uy = (q[0] - o[0]) / tl;
      const z = p[2] - 0.012;
      if (i <= NP) {
        pos.push(p[0] + ux * W, p[1] + uy * W, z + H, p[0] + ux * W, p[1] + uy * W, z, p[0] - ux * W, p[1] - uy * W, z, p[0] - ux * W, p[1] - uy * W, z + H);
        if (i) for (let k = 0; k < 3; k++) { const a = (i - 1) * 4 + k; const c = i * 4 + k; idx.push(a, a + 1, c, a + 1, c + 1, c); }
        edge[0].push(new THREE.Vector3(p[0] + ux * W, p[1] + uy * W, z + H));
        edge[1].push(new THREE.Vector3(p[0] - ux * W, p[1] - uy * W, z + H));
      }
      if (i >= NP - 1) {
        const at = (side, zz) => new THREE.Vector3(p[0] + ux * side, p[1] + uy * side, zz);
        // a wireform: two rails the ball rides on, a U-shaped hoop now and then, two legs for the whole run
        const hoop = [at(W, z + 0.2), at(0.105, z + 0.03), at(-0.105, z + 0.03), at(-W, z + 0.2)];
        wires[0].push(hoop[1]);
        wires[1].push(hoop[2]);
        if ((i - NP) % 16 === 6 || i === N) {
          scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([hoop[0], at(W * 0.98, z + 0.07), hoop[1], at(0, z - 0.012), hoop[2], at(-W * 0.98, z + 0.07), hoop[3]]), 14, 0.015, 6), wire));
          for (const v of [hoop[0], hoop[3]]) { const tip = new THREE.Mesh(sphereGeo, wire); tip.scale.setScalar(0.024); tip.position.copy(v); scene.add(tip); }
          if (legs < 3 && (i - NP) % 32 === 6 && p[2] > 0.45 && Math.abs(p[0]) < 2.4) {
            legs++;
            post(p[0], p[1], 0.03, z - 0.01, steel);
            post(p[0], p[1], 0.075, 0.025, dark).castShadow = false;
            post(p[0], p[1], 0.045, 0.03, chrome, scene, z - 0.04);
            grounded.push([p[0], p[1], 0.42]);
          }
        }
      } else if (i % 6 === 3 && p[2] > 0.2) {
        post(p[0] + ux * W, p[1] + uy * W, 0.026, z + H, chrome);
        post(p[0] - ux * W, p[1] - uy * W, 0.026, z + H, chrome);
        grounded.push([p[0] + ux * W, p[1] + uy * W, 0.3], [p[0] - ux * W, p[1] - uy * W, 0.3]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.22, roughness: 0.1, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    scene.add(mesh);
    // a steel rail rolled over each edge of the plastic
    for (const pts of edge) { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.02, 8), chrome); m.castShadow = true; scene.add(m); }
    for (const pts of wires) {
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 170, 0.022, 8), wire);
      tube.castShadow = true;
      scene.add(tube);
    }
    // steel entry flap, hinged at the ramp
    const flap = new THREE.Group();
    const plate = new THREE.Mesh(boxGeo, steel);
    plate.scale.set(W * 2 + 0.03, 0.36, 0.014);
    plate.position.set(0, -0.18, 0);
    plate.castShadow = true;
    flap.add(plate);
    // the hinge rod across the mouth and the two rivets that hold the flap
    const hinge = new THREE.Mesh(rodGeo, chrome);
    hinge.rotation.z = Math.PI / 2;
    hinge.scale.set(0.022, W * 2 + 0.1, 0.022);
    flap.add(hinge);
    for (const sx of [-1, 1]) { const rv = new THREE.Mesh(domeGeo, chrome); rv.scale.set(0.026, 0.026, 0.014); rv.position.set(sx * W * 0.6, -0.06, 0.008); flap.add(rv); }
    flap.position.set(r.x + r.dir[0] * 0.12, r.y + r.dir[1] * 0.12, 0.05);
    flap.rotation.order = 'ZXY';
    flap.rotation.z = Math.atan2(r.dir[1], r.dir[0]) - Math.PI / 2;
    flap.rotation.x = 0.14;
    scene.add(flap);
    return { ...r, mat, flap, wobble: 0, col, wire, vis: 0 };
  });
  const signs = [['PUBLISH', C.green, 1.52, 6.78, 0.98, -0.33, 0.95], ['LAUNCH', C.orange, 0.06, 6.98, 0.86, 0, 0.62], ['PROMPT BOX', C.magenta, 0.64, 6.62, 0.6, 0, 0.82]].map(([text, col, x, y, z, rz, w]) => {
    const mat = new THREE.MeshBasicMaterial({ map: canvasTex(384, 110, (c, cw, ch) => drawSign(c, cw, ch, text, col)), transparent: true });
    const sign = new THREE.Mesh(planeGeo, mat);
    sign.scale.set(w, w * 0.29, 1);
    sign.position.set(x, y, z);
    sign.rotation.set(Math.PI / 2 - 0.5, 0, rz, 'ZXY');
    scene.add(sign);
    for (const sx of [-1, 1]) post(x + sx * (w / 2 - 0.03) * Math.cos(rz), y + sx * (w / 2 - 0.03) * Math.sin(rz) + 0.04, 0.018, z - 0.05, chrome).castShadow = false;
    return mat;
  });

  // ---------- small parts ----------
  const spinFace = canvasTex(128, 64, drawSpinnerFace);
  const spinners = TABLE.spinners.map((sp) => {
    const plate = new THREE.Group();
    const m = std(0xffffff, 0.35, 0.3, { map: spinFace, emissive: 0x4a1688, emissiveIntensity: 0.5 });
    const a = box(0.42, 0.02, 0.23, 0, 0, 0, steel, plate);
    a.castShadow = true;
    for (const sy of [-1, 1]) {
      const f = new THREE.Mesh(planeGeo, m);
      f.scale.set(0.4, 0.21, 1);
      f.rotation.x = sy * Math.PI / 2;
      f.position.y = -sy * 0.012;
      plate.add(f);
    }
    plate.position.set(sp.x, sp.y, 0.2);
    scene.add(plate);
    // wire bracket: two legs and the axle
    for (const sx of [-1, 1]) {
      post(sp.x + sx * 0.24, sp.y, 0.02, 0.36, chrome);
      post(sp.x + sx * 0.24, sp.y, 0.05, 0.022, steel).castShadow = false;
      const knob = new THREE.Mesh(sphereGeo, chrome); knob.scale.setScalar(0.03); knob.position.set(sp.x + sx * 0.24, sp.y, 0.36); scene.add(knob);
      grounded.push([sp.x + sx * 0.24, sp.y, 0.32]);
    }
    bar([sp.x - 0.24, sp.y], [sp.x + 0.24, sp.y], 0.01, 0.02, chrome, scene, 0.19);
    bar([sp.x - 0.24, sp.y], [sp.x + 0.24, sp.y], 0.014, 0.028, chrome, scene, 0.335);
    return { ...sp, plate, speed: 0 };
  });

  // Prompt Box: the hole and its glowing rim
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  hole.position.set(TABLE.scoop.x, TABLE.scoop.y, 0.006);
  const holeRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 32), glow(C.magenta, 1));
  holeRing.position.set(TABLE.scoop.x, TABLE.scoop.y, 0.007);
  scene.add(hole, holeRing);

  // Hallucination Magnet: flush electromagnet core in the middle of the playfield with outer & spinning inner rings
  const magGlow = sheetGlow(TABLE.magnet.x, TABLE.magnet.y, 1.35);
  const magOuterMat = glow(C.magenta, 0.35);
  const magInnerMat = glow(C.cyan, 0.35);
  const magSpinGroup = new THREE.Group();
  {
    const mg = TABLE.magnet;
    const core = new THREE.Mesh(new THREE.CircleGeometry(mg.r * 0.92, 36), std(0x161722, 0.32, 0.85));
    core.position.set(mg.x, mg.y, 0.0046);
    const pole = new THREE.Mesh(new THREE.CircleGeometry(mg.r * 0.36, 28), std(0x474f63, 0.25, 0.9));
    pole.position.set(mg.x, mg.y, 0.0052);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(mg.r * 0.92, mg.r * 1.12, 40), magOuterMat);
    outerRing.position.set(mg.x, mg.y, 0.0058);
    const SEG_N = 8;
    const segGeo = new THREE.RingGeometry(mg.r * 0.56, mg.r * 0.76, 6, 1, 0, ((Math.PI * 2) / SEG_N) * 0.56);
    for (let i = 0; i < SEG_N; i++) {
      const seg = new THREE.Mesh(segGeo, magInnerMat);
      seg.rotation.z = (i * Math.PI * 2) / SEG_N;
      magSpinGroup.add(seg);
    }
    magSpinGroup.position.set(mg.x, mg.y, 0.0065);
    scene.add(core, pole, outerRing, magSpinGroup);
  }
  let magnetFlash = 0;
  // SHIP ON FRIDAY: a ring of segments around the hole that fills while both flippers are held
  const FRI_N = 20;
  const friOn = glow(C.orange, 1.9);
  const friOff = glow(C.orange, 0.22);
  const friSegs = Array.from({ length: FRI_N }, (_, i) => {
    const a = Math.PI / 2 - (i + 0.5) * ((Math.PI * 2) / FRI_N);
    const m = new THREE.Mesh(boxGeo, friOff);
    m.scale.set(0.1, 0.055, 0.014);
    m.position.set(TABLE.scoop.x + Math.cos(a) * 0.4, TABLE.scoop.y + Math.sin(a) * 0.4, 0.02);
    m.rotation.z = a + Math.PI / 2;
    m.visible = false;
    scene.add(m);
    return m;
  });
  const friGlow = sheetGlow(TABLE.scoop.x, TABLE.scoop.y, 1.7);
  const friCv = document.createElement('canvas');
  friCv.width = 384;
  friCv.height = 112;
  const friTex = new THREE.CanvasTexture(friCv);
  friTex.colorSpace = THREE.SRGBColorSpace;
  const friCard = new THREE.Sprite(new THREE.SpriteMaterial({ map: friTex, transparent: true, depthTest: false, depthWrite: false }));
  friCard.scale.set(1.9, 0.554, 1);
  friCard.position.set(TABLE.scoop.x, TABLE.scoop.y - 0.55, 0.9);
  friCard.renderOrder = 11;
  friCard.visible = false;
  scene.add(friCard);
  let friStep = -1;
  function drawFriday(step) {
    const c = friCv.getContext('2d');
    c.clearRect(0, 0, 384, 112);
    c.beginPath(); c.roundRect(4, 4, 376, 104, 16);
    c.fillStyle = 'rgba(12,6,4,0.92)'; c.fill();
    c.lineWidth = 6; c.strokeStyle = '#ff9a4a'; c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd9b0'; c.font = F(30);
    c.fillText(step ? 'KEEP HOLDING...' : 'SHIP ON FRIDAY?', 192, 36);
    c.font = F(17); c.fillStyle = '#ff9a4a';
    if (!step) c.fillText('HOLD BOTH FLIPPERS', 192, 80);
    else {
      c.fillStyle = '#3a1c08'; c.fillRect(28, 66, 328, 24);
      c.fillStyle = '#ff9a4a'; c.fillRect(28, 66, 328 * (step / FRI_N), 24);
    }
    friTex.needsUpdate = true;
  }

  // shooter: rod, rubber tip, spring and the knob outside the cabinet
  const laneX = (TABLE.right + TABLE.laneRight) / 2;
  const plunger = new THREE.Group();
  {
    const part = (r, len, y, material) => { const mm = new THREE.Mesh(rodGeo, material); mm.scale.set(r, len, r); mm.position.set(0, y, 0); plunger.add(mm); return mm; };
    part(0.032, 2.0, -1.0, chrome);
    part(0.085, 0.12, 0, rubber);
    part(0.12, 0.26, -2.05, lacquer);
    part(0.07, 0.03, -1.9, chrome);
    const coil = new THREE.TorusGeometry(0.06, 0.012, 6, 16);
    coil.rotateX(Math.PI / 2);
    for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(coil, steel); c.position.set(laneX, 0.3 - i * 0.075, 0.14); scene.add(c); }
    plunger.position.set(laneX, 0.42, 0.14);
    scene.add(plunger);
  }

  // the hammock with the vibe coder asleep in it, laptop on the belly
  const hammock = new THREE.Group();
  const swing = new THREE.Group();
  const laptopMat = glow(C.cyan, 1.2);
  let zzz = null;
  {
    const hx = TABLE.hammock.x;
    const hy = TABLE.hammock.y;
    const wood = std(0xb9763a, 0.6);
    for (const sx of [-1, 1]) { post(sx * 0.36, 0, 0.03, 0.56, wood, hammock); post(sx * 0.36, 0, 0.045, 0.03, chrome, hammock, 0.56); }
    const clothGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    clothGeo.rotateX(Math.PI / 2);
    const cloth = new THREE.Mesh(clothGeo, std(0xff5cf4, 0.7, 0, { side: THREE.DoubleSide, emissive: 0x7a1070, emissiveIntensity: 0.5 }));
    cloth.scale.set(0.36, 0.17, 0.17);
    cloth.castShadow = true;
    const body = new THREE.Mesh(sphereGeo, std(0x3b82f6, 0.6));
    body.scale.set(0.2, 0.09, 0.07);
    body.position.set(0.03, 0, -0.07);
    const head = new THREE.Mesh(sphereGeo, std(0xffd9b0, 0.6));
    head.scale.setScalar(0.065);
    head.position.set(-0.21, 0, -0.03);
    const cap = new THREE.Mesh(domeGeo, std(0x4ade80, 0.5));
    cap.scale.setScalar(0.068);
    cap.position.set(-0.22, 0, -0.01);
    const laptop = new THREE.Mesh(boxGeo, laptopMat);
    laptop.scale.set(0.13, 0.1, 0.012);
    laptop.position.set(0.05, 0, 0.005);
    laptop.rotation.y = -0.3;
    swing.add(cloth, body, head, cap, laptop);
    swing.position.z = 0.52;
    hammock.add(swing);
    hammock.position.set(hx, hy, 0);
    hammock.scale.setScalar(1.35);
    // the blanket hanging over the side and the glow of the screen on the sleeper's face
    const blanket = new THREE.Mesh(boxGeo, std(0xffe14a, 0.8, 0, { emissive: 0x6a5200, emissiveIntensity: 0.5 }));
    blanket.scale.set(0.2, 0.012, 0.13);
    blanket.position.set(0.08, -0.165, -0.06);
    blanket.rotation.x = 0.25;
    swing.add(blanket);
    scene.add(hammock);
    zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (c) => {
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = '#0a0612'; c.fillStyle = '#fff';
      [[30, 96, 30], [62, 66, 42], [96, 30, 54]].forEach(([x, y, px]) => { c.font = F(px); c.lineWidth = px * 0.2; c.strokeText('Z', x, y); c.fillText('Z', x, y); });
    }), transparent: true, depthWrite: false }));
    zzz.scale.set(0.5, 0.5, 1);
    zzz.position.set(hx + 0.12, hy, 1.2);
    scene.add(zzz);
  }
  let hammockFlash = 0;

  // what YESBOT says, in a speech bubble next to its eye
  const SAYS = ["You're absolutely right!", 'Done!', 'Great idea!', 'Shipped it!', 'Fixed! (probably)', 'Accepted!', 'It works on my end!'];
  const sayCv = document.createElement('canvas');
  sayCv.width = 512;
  sayCv.height = 128;
  const sayTex = new THREE.CanvasTexture(sayCv);
  sayTex.colorSpace = THREE.SRGBColorSpace;
  const sayBubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: sayTex, transparent: true, depthTest: false, depthWrite: false }));
  sayBubble.renderOrder = 9;
  sayBubble.visible = false;
  scene.add(sayBubble);
  let sayT = 9;
  let sayNext = 0;
  function botSays(text) {
    const c = sayCv.getContext('2d');
    c.clearRect(0, 0, 512, 128);
    c.beginPath(); c.roundRect(8, 8, 496, 88, 40);
    c.moveTo(120, 94); c.lineTo(96, 124); c.lineTo(170, 94);
    c.fillStyle = '#f4fbff'; c.fill();
    c.lineWidth = 7; c.strokeStyle = '#0a0612'; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.roundRect(12, 12, 488, 80, 36); c.fillStyle = '#f4fbff'; c.fill();
    let px = 40;
    c.font = F(px);
    const tw = c.measureText(text).width;
    if (tw > 440) px *= 440 / tw;
    c.font = F(px); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#0a0612';
    c.fillText(text, 256, 54);
    sayTex.needsUpdate = true;
    sayT = 0;
    sayBubble.visible = true;
  }

  // YESBOT: an eager eye on a chrome stalk at the top of the table. It watches the ball and nods.
  const core = new THREE.Group();
  const coreIris = glow(C.cyan, 1.6);
  {
    const shell = new THREE.Mesh(sphereGeo, std(0xdff6ff, 0.12, 0.3));
    shell.scale.setScalar(0.3);
    const visor = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), new THREE.MeshBasicMaterial({ color: 0x06080f }));
    visor.position.z = 0.228;
    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.15, 32), coreIris);
    iris.position.z = 0.26;
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    pupil.position.z = 0.268;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.015, 8, 48), glow(C.magenta, 1.4));
    ring.name = 'ring';
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.01, 8, 48), glow(C.cyan, 1.2));
    ring2.name = 'ring2';
    core.add(shell, visor, iris, pupil, ring, ring2);
    core.position.set(0.25, 11.75, 1.05);
    scene.add(core);
    post(0.25, 11.95, 0.035, 0.95, chrome);
    post(0.25, 11.95, 0.12, 0.05, dark);
  }

  // the app factory on the back wall: a conveyor that ships app after app into a bin nobody opens
  const BELT_X0 = X0 + 0.5;
  const BELT_LEN = X1 - X0 - 1.0;
  const beltApps = [];
  {
    const by = Y1 + 0.02;
    box(BELT_LEN, 0.22, 0.05, BELT_X0 + BELT_LEN / 2, by, 1.42, rubber);
    for (const x of [BELT_X0, BELT_X0 + BELT_LEN]) { const roll = new THREE.Mesh(rodGeo, steel); roll.scale.set(0.05, 0.26, 0.05); roll.position.set(x, by, 1.42); scene.add(roll); }
    const cols = [C.green, C.gold, C.cyan, C.red, C.magenta, C.violet, C.blue, C.amber];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(boxGeo, std(cols[i % cols.length], 0.35, 0, { emissive: cols[i % cols.length], emissiveIntensity: 0.45 }));
      m.scale.set(0.2, 0.2, 0.2);
      m.position.set(0, by, 1.55);
      scene.add(m);
      beltApps.push(m);
    }
    const signMat = new THREE.MeshBasicMaterial({ map: canvasTex(512, 96, (c, w, h) => drawSign(c, w, h, 'APP FACTORY  ·  OPEN ALL NIGHT', C.gold)) });
    panel(2.6, 0.48, CX, Y1 + 0.11, 1.95, 0, -1, signMat);
  }
  let beltPhase = 0;
  let beltBoost = 0;

  // flasher domes: on the slingshot plastics and in the back corners
  const flashers = [[-1.57, 3.5, WALL_H + 0.14, C.red], [1.57, 3.5, WALL_H + 0.14, C.red], [-2.45, 11.55, 0.05, C.yellow], [2.4, 11.9, 0.05, C.blue]].map(([x, y, z, col], i) => {
    const mat = glow(col, 0.3);
    post(x, y, 0.14, 0.04, dark, scene, z);
    const dome = new THREE.Mesh(domeGeo, mat);
    dome.scale.set(0.12, 0.12, 0.11);
    dome.position.set(x, y, z + 0.04);
    scene.add(dome);
    const light = hotSrc(x * 0.85, y, 1.3, 5);
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    flare.position.set(x, y, z + 0.16);
    scene.add(flare);
    return { mat, light, flare, level: 0, y, base: new THREE.Color(col), i };
  });

  // USERS ONLINE: a little lit sign behind the REAL USER target. It says 0. It nearly always says 0.
  const onlineCv = document.createElement('canvas');
  onlineCv.width = 384;
  onlineCv.height = 150;
  const onlineTex = new THREE.CanvasTexture(onlineCv);
  onlineTex.colorSpace = THREE.SRGBColorSpace;
  const onlineMat = new THREE.MeshBasicMaterial({ map: onlineTex, transparent: true });
  let onlineKey = '';
  {
    const [x, y, z, w] = [userT.x - 0.28, userT.y + 0.66, 0.8, 1.12];
    const sign = new THREE.Mesh(planeGeo, onlineMat);
    sign.scale.set(w, w * 0.39, 1);
    sign.position.set(x, y, z + 0.04);
    sign.rotation.set(Math.PI / 2 - 0.5, 0, 0.12, 'ZXY');
    scene.add(sign);
    for (const sx of [-1, 1]) post(x + sx * (w / 2 - 0.04), y + 0.05, 0.018, z - 0.05, chrome).castShadow = false;
  }
  function drawOnline(n, who, visiting, builders = 0) {
    const c = onlineCv.getContext('2d');
    const col = n ? '#4ade80' : visiting ? '#ffd166' : '#ff4d6d';
    c.clearRect(0, 0, 384, 150);
    c.beginPath(); c.roundRect(5, 5, 374, 140, 18);
    c.fillStyle = '#08060e'; c.fill();
    c.lineWidth = 8; c.strokeStyle = col; c.stroke();
    c.textBaseline = 'middle'; c.textAlign = 'center';
    // "in your app", so nobody takes it for the real count of people playing this game (that one is on the high score panel)
    let text = n ? `IN YOUR APP: ${who}` : visiting ? 'IN YOUR APP: 0 ?' : 'IN YOUR APP: 0';
    let px = 56;
    c.font = F(px);
    const tw = c.measureText(text).width;
    if (tw > 340) px *= 340 / tw;
    c.font = F(px);
    c.fillStyle = col;
    c.fillText(text, 192, 50);
    // the other builders, who are here to see how you did it. They leave the moment a user shows up.
    c.fillStyle = '#1b1830'; c.fillRect(14, 92, 356, 3);
    c.font = F(n ? 23 : 29, false);
    c.fillStyle = n ? '#8b93a8' : '#e6ebf7';
    c.fillText(n ? '0 BUILDERS WATCHING. THEY LEFT.' : `${builders} BUILDERS WATCHING`, 192, 119);
    onlineTex.needsUpdate = true;
  }

  // a sticky note on the head of the machine. What it says changes with the rank; nobody acts on it.
  const NOTES = [['REMEMBER', 'TO ADD', 'USERS'], ['ASK MUM', 'TO TRY', 'THE APP'], ['WHAT IS', 'A SERVER?', '(ask YESBOT)'], ['USERS??', '(later)'], ['WRITE THE', 'COURSE ON', 'GETTING USERS']];
  const noteCv = document.createElement('canvas');
  noteCv.width = noteCv.height = 192;
  const noteTex = new THREE.CanvasTexture(noteCv);
  noteTex.colorSpace = THREE.SRGBColorSpace;
  let noteKey = -1;
  {
    const note = panel(0.8, 0.8, CX + BW / 2 - 0.62, BY - 0.07, BZ + 1.3, 0, -1, std(0xffffff, 0.8, 0, { map: noteTex, emissive: 0xffffff, emissiveMap: noteTex, emissiveIntensity: 0.35 }));
    note.rotateZ(-0.09);
  }
  function drawNote(i) {
    const c = noteCv.getContext('2d');
    const gr = c.createLinearGradient(0, 0, 0, 192);
    gr.addColorStop(0, '#fff29a'); gr.addColorStop(1, '#f2d94e');
    c.fillStyle = gr; c.fillRect(0, 0, 192, 192);
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(0, 0, 192, 26);
    c.fillStyle = '#23304a'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const lines = NOTES[Math.min(NOTES.length - 1, Math.max(0, i))];
    lines.forEach((ln, k) => {
      let px = 36;
      c.font = `italic 700 ${px}px "Marker Felt", "Comic Sans MS", "Bradley Hand", cursive`;
      const tw = c.measureText(ln).width; if (tw > 172) px *= 172 / tw;
      c.font = `italic 700 ${Math.round(px)}px "Marker Felt", "Comic Sans MS", "Bradley Hand", cursive`;
      c.fillText(ln, 96, 108 + (k - (lines.length - 1) / 2) * 44);
    });
    noteTex.needsUpdate = true;
  }

  // the show rig: a wash of colour over the whole sheet and two spots that sweep it on the big moments
  const washMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  {
    const wash = new THREE.Mesh(planeGeo, washMat);
    wash.scale.set(X1 - X0, Y1, 1);
    wash.position.set(CX, Y1 / 2, 0.018);
    wash.renderOrder = 3;
    scene.add(wash);
  }
  const spots = [0, 1].map(() => {
    const m = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: sparkTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.scale.set(4.2, 4.2, 1);
    m.position.z = 0.02;
    m.renderOrder = 4;
    m.visible = false;
    scene.add(m);
    return m;
  });
  const wave = { x: 0, y: 0, t: 9 };
  let dimNow = 1;
  const lastLow = { x: 0, y: 4 };

  // ---------- particles, rings, score pop-ups ----------
  const PN = 700;
  const pPos = new Float32Array(PN * 3);
  const pCol = new Float32Array(PN * 3);
  const parts = Array.from({ length: PN }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, grav: 0 }));
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 0.085, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: sparkTex,
  }));
  points.frustumCulled = false;
  scene.add(points);
  let pNext = 0;
  const tc = new THREE.Color();
  function spark(x, y, z, color, n = 10, speed = 3, life = 0.5, grav = 6, up = 1.5) {
    tc.set(color);
    for (let i = 0; i < n; i++) {
      const p = parts[pNext];
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.vz = Math.random() * up;
      p.life = p.max = life * (0.5 + Math.random() * 0.5);
      p.r = tc.r; p.g = tc.g; p.b = tc.b;
      p.grav = grav;
      pPos[pNext * 3] = x; pPos[pNext * 3 + 1] = y; pPos[pNext * 3 + 2] = z;
      pNext = (pNext + 1) % PN;
    }
  }
  const CONFETTI = [C.magenta, C.cyan, C.gold, C.green, C.white];
  function confetti(n = 160) {
    for (let i = 0; i < n; i++) spark(-2.4 + Math.random() * 5, focusY - 2 + Math.random() * 6, 1.2 + Math.random() * 0.8, CONFETTI[i % 5], 1, 1.5, 2.2, 1.4, 0);
  }

  const rings = Array.from({ length: 8 }, () => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40),
      new THREE.MeshBasicMaterial({ color: C.white, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.position.z = 0.02;
    scene.add(mesh);
    return { mesh, t: 1, size: 1 };
  });
  let ringNext = 0;
  function shock(x, y, color, size = 1) {
    const r = rings[ringNext];
    ringNext = (ringNext + 1) % rings.length;
    r.mesh.position.set(x, y, 0.02);
    r.mesh.material.color.set(color).multiplyScalar(1.5);
    r.t = 0;
    r.size = size;
  }

  const sweep = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: canvasTex(8, 128, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.55, 'rgba(255,255,255,1)'); gr.addColorStop(0.62, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 8, 128);
  }), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  sweep.scale.set(X1 - X0, 3.2, 1);
  sweep.position.set(CX, 0, 0.016);
  sweep.renderOrder = 4;
  scene.add(sweep);

  const popups = Array.from({ length: 10 }, () => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 64;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    sprite.visible = false;
    sprite.renderOrder = 10;
    scene.add(sprite);
    return { cv, tex, sprite, t: 1 };
  });
  let popNext = 0;
  function popup(textStr, x, y, color = '#ffd166') {
    const p = popups[popNext];
    popNext = (popNext + 1) % popups.length;
    const c = p.cv.getContext('2d');
    c.clearRect(0, 0, 256, 64);
    let px = 40;
    c.font = F(px);
    const tw = c.measureText(textStr).width;
    if (tw > 236) px *= 236 / tw;
    c.font = F(px);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = px * 0.22;
    c.strokeStyle = 'rgba(10,6,18,0.95)';
    c.strokeText(textStr, 128, 34);
    c.fillStyle = color;
    c.fillText(textStr, 128, 34);
    p.tex.needsUpdate = true;
    const big = textStr.length > 9 ? 1.7 : textStr.length > 6 ? 1.25 : 1;
    p.sprite.scale.set(1.5 * big, 0.375 * big, 1);
    p.sprite.position.set(x, y, 0.6);
    p.sprite.visible = true;
    p.t = 0;
  }
  // the app that was just shipped, as a little store card that rises from where the ramp let the ball go
  const appCv = document.createElement('canvas');
  appCv.width = 512;
  appCv.height = 144;
  const appTex = new THREE.CanvasTexture(appCv);
  appTex.colorSpace = THREE.SRGBColorSpace;
  const appCard = new THREE.Sprite(new THREE.SpriteMaterial({ map: appTex, transparent: true, depthTest: false, depthWrite: false }));
  appCard.scale.set(2.5, 0.703, 1);
  appCard.renderOrder = 10;
  appCard.visible = false;
  scene.add(appCard);
  let appT = 9;
  const APP_ICONS = [['✓', '#4ade80'], ['$', '#ffd166'], ['?', '#22d3ee'], ['★', '#ff3df2'], ['♥', '#ff4d6d'], ['+', '#3b82f6'], ['☺', '#ffb454']];
  function shipCard(x, y) {
    const name = S.lastApp;
    if (!name) return;
    const c = appCv.getContext('2d');
    c.clearRect(0, 0, 512, 144);
    c.beginPath(); c.roundRect(4, 4, 504, 136, 22);
    c.fillStyle = 'rgba(10,7,20,0.94)'; c.fill();
    c.lineWidth = 5; c.strokeStyle = '#4ade80'; c.stroke();
    const [sym, col] = APP_ICONS[S.apps % APP_ICONS.length];
    c.beginPath(); c.roundRect(20, 24, 96, 96, 22); c.fillStyle = col; c.fill();
    c.fillStyle = '#0a0612'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 64px "Arial Unicode MS", "Apple Symbols", "Segoe UI Symbol", Menlo, sans-serif';
    c.fillText(sym, 68, 76);
    c.textAlign = 'left';
    c.font = F(19, false); c.fillStyle = '#4ade80';
    c.fillText(`APP #${S.apps} SHIPPED`, 134, 32);
    let px = 40;
    c.font = F(px);
    const tw = c.measureText(name).width;
    if (tw > 356) px *= 356 / tw;
    c.font = F(px); c.fillStyle = '#fff';
    c.fillText(name, 134, 74);
    c.font = F(19, false); c.fillStyle = S.users ? '#ffd166' : '#ff6b84';
    c.fillText(S.users ? `USERS: ${S.users}. NOT OF THIS ONE.` : 'USERS: 0     RATING: NONE YET', 134, 114);
    appTex.needsUpdate = true;
    appCard.position.set(x, y, 0.9);
    appCard.visible = true;
    appT = 0;
  }
  const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : `${n}`);

  // ---------- reactions ----------
  let shake = 0;
  let kick = 0;
  const show = { name: '', t: 0, dur: 0 };
  const SHOW_DUR = { jackpot: 1.6, mode: 1.8, multiball: 3.2, drain: 2.2, bank: 0.9, tilt: 4 };
  function startShow(name) {
    show.name = name;
    show.t = 0;
    show.dur = SHOW_DUR[name] || 1;
    if (name === 'jackpot' || name === 'bank' || name === 'multiball') { wave.x = lastLow.x; wave.y = lastLow.y; wave.t = 0; }
    if (name === 'jackpot') { kick = 1; confetti(220); }
    if (name === 'multiball') { kick = 0.8; confetti(120); }
    if (name === 'bank') kick = Math.max(kick, 0.4);
    if (name === 'mode') kick = Math.max(kick, 0.6);
  }

  function onEvent(ev, gained = 0) {
    const pop = (x, y, col) => gained >= 1000 && popup(`+${short(gained)}`, x, y, col);
    switch (ev.type) {
      case 'bumper': {
        const b = bumpers[ev.id];
        if (!b) break;
        b.flash = 1;
        shake = Math.min(1, shake + 0.25);
        spark(b.x, b.y, 0.35, C.red, 14, 3.5, 0.45);
        shock(b.x, b.y, C.red, 0.9);
        // every tenth download looks like a user for a moment
        if (S.phase === 'play' && S.downloads > 0 && S.downloads % 10 === 0) { popup('A USER?!', b.x, b.y + 0.5, '#ffe14a'); needleKick = 0.6; }
        else pop(b.x, b.y + 0.35, '#ff9aa9');
        break;
      }
      case 'sling': {
        const s = slings.find((q) => q.side === ev.side);
        s.flash = 1;
        shake = Math.min(1, shake + 0.18);
        spark((s.a[0] + s.c[0]) / 2, (s.a[1] + s.c[1]) / 2, 0.2, C.magenta, 10, 3, 0.4);
        break;
      }
      case 'drop': {
        const d = TABLE.drops[ev.id];
        spark(d.x, d.y - 0.1, 0.2, C.magenta, 12, 2.5, 0.5);
        pop(d.x, d.y - 0.4, '#ff9cf7');
        break;
      }
      case 'hammock':
        hammockFlash = 1;
        spark(TABLE.hammock.x, TABLE.hammock.y, 0.5, C.violet, 16, 3, 0.6);
        shock(TABLE.hammock.x, TABLE.hammock.y, C.violet, 0.8);
        pop(TABLE.hammock.x, TABLE.hammock.y + 0.4, '#d9ccff');
        break;
      case 'hammockOut':
        hammockFlash = 0.7;
        spark(TABLE.hammock.x + 0.3, TABLE.hammock.y, 0.4, C.white, 10, 2.5, 0.4);
        break;
      case 'standup': {
        const st = standups[ev.id];
        if (!st) break;
        st.flash = 1;
        pulse(L.standups[ev.id], 0.4);
        spark(st.x + st.nx * 0.1, st.y, 0.2, st.bank === 'fix' ? C.amber : C.green, 10, 2.5, 0.4);
        pop(st.x + st.nx * 0.6, st.y + 0.2, st.bank === 'fix' ? '#ffd9a0' : '#b6ffcf');
        break;
      }
      case 'user':
        userFlash = 1;
        needleKick = 1;
        pulse(L.user, 0.6);
        spark(userT.x, userT.y, 0.3, C.gold, S.userLit ? 40 : 8, 3.5, 0.8);
        if (S.userLit) shock(userT.x, userT.y, C.gold, 1.4);
        pop(userT.x, userT.y + 0.4, '#ffe14a');
        break;
      case 'spin': {
        const sp = spinners[ev.id ?? 0] || spinners[0];
        sp.speed = Math.min(70, sp.speed + (ev.count || 1) * 6);
        spark(sp.x, sp.y, 0.2, C.violet, 3, 1.5, 0.3);
        break;
      }
      case 'lane': {
        const l = TABLE.topLanes[ev.id];
        pulse(L.lanes[ev.id], 0.3);
        pop(l.x, l.y - 0.4, '#ffd166');
        break;
      }
      case 'hit':
        if (ev.strength > 16) shake = Math.min(1, shake + (ev.strength - 16) / 50);
        if (ev.strength > 9) spark(ev.x, ev.y, 0.12, C.white, 3, 1.6, 0.22, 3, 0.6);
        break;
      case 'inlane': pulse(ev.side === 'left' ? L.inL : L.inR); break;
      case 'outlane': pulse(ev.side === 'left' ? L.outL : L.outR, 1); break;
      case 'orbit':
        pulse(ev.side === 'left' ? L.orbitL : L.orbitR, 0.6);
        pop(ev.side === 'left' ? -2.3 : 2.3, 8.3, '#7fe9ff');
        break;
      case 'ramp': {
        const r = ramps[ev.id ?? 0] || ramps[0];
        r.wobble = 1;
        spark(r.x, r.y, 0.2, r.col, 14, 2.5, 0.5);
        break;
      }
      case 'rampDone': {
        const id = ev.id ?? 0;
        const sx = id === 0 ? -1 : 1;
        pulse(id === 0 ? L.ramp : L.center, 0.8);
        pop(sx * 1.9, 4.1, id === 0 ? '#9dffbf' : '#ffc78f');
        shock(sx * 1.9, 3.6, ramps[id]?.col ?? C.green, 0.7);
        beltBoost = 1;
        botSays(SAYS[sayNext++ % SAYS.length]);
        shipCard(sx * 1.25, 5.0);
        break;
      }
      case 'scoop':
        pulse(L.prompt, 0.8);
        spark(TABLE.scoop.x, TABLE.scoop.y, 0.1, C.magenta, 22, 2.5, 0.7, 2, 3);
        shock(TABLE.scoop.x, TABLE.scoop.y, C.magenta, 1.1);
        botSays(SAYS[0]);
        break;
      case 'post': {
        const cp = TABLE.centerPost;
        postFlash = 1;
        shake = Math.min(1, shake + 0.2);
        spark(cp.x, cp.y, 0.25, C.green, 18, 3, 0.5);
        shock(cp.x, cp.y, C.green, 0.8);
        popup('SAFETY NET!', cp.x, cp.y + 0.7, '#b6ffcf');
        break;
      }
      case 'eject': spark(TABLE.scoop.x, TABLE.scoop.y - 0.3, 0.1, C.white, 10, 2.5, 0.3); break;
      case 'magnet':
        magnetFlash = 1;
        shake = Math.min(1, shake + 0.15);
        kick = Math.max(kick, S.lit?.magnet ? 0.3 : 0.15);
        spark(TABLE.magnet.x, TABLE.magnet.y, 0.15, C.magenta, S.lit?.magnet ? 24 : 12, 3.2, 0.6);
        shock(TABLE.magnet.x, TABLE.magnet.y, C.cyan, S.lit?.magnet ? 1.1 : 0.75);
        pop(TABLE.magnet.x, TABLE.magnet.y + 0.4, '#ff9cf7');
        break;
      case 'magnetDone':
        magnetFlash = 1;
        kick = Math.max(kick, 0.25);
        spark(TABLE.magnet.x, TABLE.magnet.y, 0.15, C.cyan, 20, 3.6, 0.55);
        shock(TABLE.magnet.x, TABLE.magnet.y, C.magenta, 1.0);
        break;
      case 'upperFlip':
        shake = Math.min(1, shake + 0.1);
        spark(TABLE.upperFlipper.x - 0.25, TABLE.upperFlipper.y, 0.18, C.amber, 10, 2.8, 0.4);
        shock(TABLE.upperFlipper.x - 0.25, TABLE.upperFlipper.y, C.amber, 0.55);
        pop(TABLE.upperFlipper.x - 0.4, TABLE.upperFlipper.y + 0.3, '#ffd9a0');
        break;
      case 'undoDone': shock(ev.x ?? 0, 3.5, C.green, 0.8); break;
      case 'plunge': spark(laneX, 0.9, 0.1, C.amber, 12, 2.5, 0.4); break;
      case 'drain':
        shake = Math.min(1, shake + 0.3);
        spark(ev.x ?? 0, 0.7, 0.1, C.red, 26, 3.5, 0.7);
        break;
    }
  }

  let viewOff = 0; // pixels at the top of the window kept free for the dot display
  let probeSkip = 4; // seconds the frame-rate probe looks away: after loading, a resize or a change of tier
  function resize() {
    probeSkip = Math.max(probeSkip, 3);
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.clearViewOffset();
    viewOff = -1; // set again for the new window size on the next frame
    camera.updateProjectionMatrix();
    // the display in the head is too small to read in a small window: show the flat copy instead
    const short = h < 640 && w / h >= 1.15;
    document.body.classList.toggle('dmdshort', short);
    document.body.classList.toggle('dmdflat', w / h < 1.15);
  }
  window.addEventListener('resize', resize);
  resize();

  // quality tiers: 0 full, 1 pixel ratio 1.5, 2 pixel ratio 1 and a smaller shadow map, 3 no lens pass and less bloom
  const TIER_KEY = 'shipit.tier';
  let tier = 0;
  try { tier = Math.max(0, Math.min(2, Number(localStorage.getItem(TIER_KEY)) | 0)); } catch {}
  let slow = 0;
  let good = 0;
  let goodNeed = 5; // good windows in a row before the picture steps up again; doubles when a step up did not hold
  let tierCool = 0; // seconds until the tier may change again
  let lastStep = 0; // +1 the last change was a step up, -1 a step down
  let fpsSq = 0;
  let fpsT = 0;
  let fpsN = 0;
  let fpsNow = 60;
  let fpsLast = performance.now();
  const basePR = Math.min(window.devicePixelRatio, PR_MAX);
  function applyTier() {
    const pr = tier === 0 ? basePR : tier === 1 ? Math.min(basePR, 1.5) : Math.min(basePR, 1);
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
    if (tier >= 2 && sun.shadow.mapSize.x !== 1024) {
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    if (tier < 2 && sun.shadow.mapSize.x !== 2048) {
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    lens.enabled = tier < 3;
    resize();
    try { localStorage.setItem(TIER_KEY, String(tier)); } catch {}
  }
  if (tier) applyTier();
  // a tab that was away says nothing about how fast the machine is
  document.addEventListener('visibilitychange', () => { probeSkip = 3; fpsT = fpsN = fpsSq = 0; slow = good = 0; });
  let focusY = 3.4;
  let zoom = 0;
  // The play view is a long lens that fills the window with the table and pans after the ball: lyLow is where it
  // looks while the ball is at the flippers (lockdown bar and apron in the picture), lyHigh while the ball is at the
  // top (the flippers still in the picture). The wide framing takes in the whole table for a multiball or a mode start.
  // Round 3 of the look: the eye is lower and nearer and the lens wider, the way a player stands at the machine. The side rails
  // run away from the eye, the lockdown bar is under the hands and the display in the head sits at the top edge of the picture.
  const CAM = { ey: -15.5, ez: 17, lz: 1.5, fov: 21.2, fovWide: 23.6, lyLow: 3.8, lyHigh: 5.5, lyWide: 5.15 };
  let camX = 0;
  let hero = 1; // 1 = the whole machine with its head, 0 = following the ball
  let heroClass = null;
  let vt = 0; // the picture's own clock
  let frameNo = 0;
  const tmp = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  const warm = new THREE.Color(1, 0.82, 0.55);
  const ballGeo = new THREE.SphereGeometry(TUNE.ballRadius, 40, 24);
  const BALL_VIS = 1.32; // the ball is drawn a little larger than it is, so the eye finds it first
  const ballMat = std(0xffffff, 0.03, 1, { envMapIntensity: 3.2, emissive: 0x3a3f4c });
  const ballMeshes = new Map();
  // a ring of light on the sheet around the ball: the ball itself stays dark, sharp chrome inside it
  const haloMat = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (c) => {
    const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.72, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  }), color: new THREE.Color(0.5, 0.92, 1.0), transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
  const blobTex = canvasTex(64, 64, (c) => {
    const gr = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
  });
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  const tagGeo = new THREE.RingGeometry(TUNE.ballRadius * 1.5, TUNE.ballRadius * 1.85, 28);
  const TAGS = [C.cyan, C.magenta, C.gold, C.green, C.orange].map((col) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.3), transparent: true, opacity: 0.85, depthWrite: false }));
  let ballSeq = 0;
  // a short comet tail behind a fast ball: a ring of ghost sprites, reused
  const GHOSTS = 28;
  const ghosts = Array.from({ length: GHOSTS }, () => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.visible = false;
    scene.add(sp);
    return { sp, t: 1 };
  });
  let ghostNext = 0;

  const look = new THREE.Vector3();
  const was = { signup: false, user: false, prompt: false, finale: false, plan: -1, sorry: 0, list: -1, again: 0, chain: 0, tk: false, tkN: '', rush: false, tens: 0, paid: false, balanced: false, broken: 0, friday: false, fridayLit: false, help: false, helped: 0, paused: false, low: false, max: false, ultra: false, bought: 0, agents: 0, tokens: 100, retry: false, tagLit: false, tagHid: false, reviews: 0, apps: 0 };
  let thump = 0;
  const flipWas = { left: 0, right: 0 };

  // how a running light show changes one lamp: returns [brightness multiplier, mix towards white, hue or -1]
  const SH = [0, 0, -1];
  function showAt(y, i, t) {
    if (!show.name || show.t > show.dur) return null;
    const k = 1 - show.t / show.dur;
    switch (show.name) {
      case 'jackpot': SH[0] = Math.sin(t * 90 + i) > 0 ? 1.8 : 0.4; SH[1] = 0.35 * k; SH[2] = (t * 2 + i * 0.08) % 1; return SH;
      case 'mode': { const d = Math.abs(y - show.t * 9); SH[0] = d < 1.6 ? 2.0 : 0.5; SH[1] = d < 1.6 ? 0.5 : 0; SH[2] = -1; return SH; }
      case 'multiball': SH[0] = 1.8; SH[1] = 0; SH[2] = (t * 0.9 + y * 0.08) % 1; return SH;
      case 'bank': SH[0] = Math.sin(show.t * 40) > 0 ? 1.9 : 0.6; SH[1] = 0.35; SH[2] = 0.12; return SH;
      case 'drain': SH[0] = 0.25 + k * 1.2; SH[1] = 0; SH[2] = 0.98; return SH;
      case 'tilt': SH[0] = Math.random() < 0.12 * k ? 1.5 : 0.06; SH[1] = 0; SH[2] = -1; return SH;
    }
    return null;
  }

  const hudEl = {};
  const hudLast = {};
  function hudSet(id, text, prop = 'textContent') {
    if (hudLast[id + prop] === text) return;
    hudLast[id + prop] = text;
    const e = (hudEl[id] ??= document.getElementById(id));
    if (!e) return;
    if (prop === 'width') e.style.width = text; else e[prop] = text;
  }
  const SHOT_LABEL = { ramp: 'PUBLISH RAMP', center: 'LAUNCH RAMP', orbitL: 'LEFT ORBIT', orbitR: 'RIGHT ORBIT', scoop: 'PROMPT BOX', hammock: 'HAMMOCK' };
  let helpWanted = null; // null = decide for the player, true = folded, false = open
  const toastSay = (text) => {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.remove('on');
    void toast.offsetWidth;
    toast.classList.add('on');
  };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyH' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    // with a ball in play the card stays folded (it would cover the display and the goal): say where it went
    if (S.phase === 'play' && !heroClass && !S.paused) { toastSay('HOW TO VIBE: PAUSE (P) TO READ IT'); return; }
    helpWanted = !document.getElementById('help')?.classList.contains('min');
  });
  // the sound switch says what it did
  window.addEventListener('pin-sound', (e) => {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = e.detail?.muted ? 'SOUND OFF' : 'SOUND ON';
    toast.classList.remove('on');
    void toast.offsetWidth;
    toast.classList.add('on');
  });
  function hud() {
    hudSet('revenue', S.revenue ?? '$0');
    hudSet('mult', S.multMax ? `MAX X${S.multCap}` : `X${S.mult ?? 1}`);
    hudSet('mult', S.multMax ? 'max' : '', 'className');
    hudSet('plan', S.planName ?? 'FREE');
    const cr = Math.max(0, Math.min(100, Math.round(S.credits ?? 100)));
    hudSet('credits-fill', `${cr}%`, 'width');
    hudSet('credits', cr < 25 ? 'bar low' : 'bar', 'className');
    hudSet('credits-n', `${cr}%`);
    const left = S.wizardLeft ?? 0;
    hudSet('finale', S.mode?.wizard ? 'IT DID SOMETHING BIG' : game.wizardReady() ? 'SOMETHING BIG IS READY' : `${left} MORE UNTIL SOMETHING BIG`);
    hudSet('finale', game.wizardReady() ? 'ready' : '', 'className');
    hudSet('visitor', S.userLit ? (S.userBack ? 'KEEP THEM!' : 'VISITOR!') : S.signupLit ? 'LINK CLICKED' : '-');
    hudSet('visitor', S.userLit || S.signupLit ? 'hot' : '', 'className');
    // the running joke as one number that only gets sillier
    const rt = S.ratio || {};
    hudSet('ratio', rt.text ?? (S.apps > 0 ? 'INFINITE' : 'NOT A NUMBER'));
    hudSet('ratio', rt.balanced ? 'ok' : S.users > 0 ? '' : S.apps > 0 ? 'inf' : 'nan', 'className');
    hudSet('rush-fill', `${Math.round(Math.max(0, Math.min(1, rt.rush || 0)) * 100)}%`, 'width');
    hudSet('rush-bar', rt.rush > 0 ? 'bar on' : 'bar', 'className');
    hudSet('revenue', rt.paid ? 'paid' : '', 'className');
    // ONE goal, on a card of its own: what matters most right now (S.guide), and under it, small, whatever else is running
    const tk = S.takeover;
    const live = S.phase === 'play' && !S.paused;
    const gd = live ? S.guide : null;
    const kind = gd ? gd.kind : '';
    hudSet('goal', gd ? `card k-${kind}` : 'card off', 'className');
    hudSet('goal-kind', kind === 'list' ? "NEXT · TODAY'S LAUNCH" : 'NOW');
    hudSet('goal-text', gd ? (kind === 'list' ? gd.hint : gd.text) : '');
    hudSet('goal-hint', gd ? (kind === 'list' ? gd.text : gd.hint) : '');
    hudSet('goal-pay', live && tk ? `X${tk.mult} · WAITING TO BE PAID: ${Math.round(tk.pot).toLocaleString('en-US')} · ${Math.ceil(tk.left)}s` : live && S.rush ? `${S.rush.users > 1 ? `${S.rush.users} USERS AT ONCE` : 'ONE USER, ONLINE, RIGHT NOW'}: SCORE X${S.mult} · ${Math.ceil(Math.min(S.rush.left, S.rush.time))}s` : '');
    hudSet('also-friday', live && S.fridayLit ? 'HOLD BOTH FLIPPERS: SHIP ON FRIDAY' : live && S.friday ? 'IT IS FRIDAY: RAMPS AND ORBITS X2. NO BALL SAVE. NO SAFETY NET.' : '');
    hudSet('also-friday', S.fridayLit ? 'offer' : '', 'className');
    hudSet('also-help', live && S.help?.lit ? `HE OFFERS TO HELP: LEFT INLANE · ${Math.ceil(S.help.left)}s` : '');
    const brk = live && S.broken?.length && kind !== 'broken' ? S.broken : null;
    hudSet('also-broken', brk ? `BROKEN (IT SAYS FIXED): ${brk.map((k) => SHOT_LABEL[k] || k).join(', ')}` : '');
    const rw = live && S.rewrites?.length ? S.rewrites : null;
    let found = 0;
    if (rw) for (let i = 0; i < rw.length; i++) if (rw[i].found) found++;
    hudSet('also-rewrites', rw ? `YESBOT CHANGED ${rw.length} ${rw.length === 1 ? 'RULE' : 'RULES'}. YOU FOUND ${found}.` : '');
    // what an app is worth, as a bar that sags while nobody uses them
    const sat = S.saturation;
    const worth = S.phase === 'attract' || !sat ? 1 : sat.value;
    hudSet('value-fill', `${Math.round(Math.max(0, Math.min(1, worth)) * 100)}%`, 'width');
    hudSet('value-bar', S.phase !== 'attract' && sat?.low ? 'bar low' : 'bar', 'className');
    if (!!S.paused !== was.paused) { was.paused = !!S.paused; document.body.classList.toggle('paused', was.paused); }
    hudSet('quirk', S.phase !== 'attract' && S.quirk?.text ? S.quirk.text : '');
    hudSet('quirk-row', S.phase !== 'attract' && S.quirk?.text ? 'on' : '', 'className');
    const chn = S.chain;
    hudSet('chain-fill', `${chn && chn.left > 0 ? Math.round((chn.left / chn.time) * 100) : 0}%`, 'width');
    hudSet('chain-bar', chn && chn.left > 0 ? (chn.left < 1.5 ? 'bar low' : 'bar on') : 'bar', 'className');
    // the how-to card is for reading before the ball is launched; once a ball is in play it folds to a tab (H brings it back)
    // (a ball in play always folds it: the card would cover the display and the goal. It is there again at the plunger and in a pause.)
    const busy = S.phase === 'play' && !heroClass && !S.paused;
    if (busy && helpWanted === false) helpWanted = null;
    const fold = busy || (helpWanted ?? (S.phase !== 'attract' && (S.ball > 1 || !heroClass)));
    hudSet('help', fold ? 'panel min' : 'panel', 'className');
    // ULTRA MODE: the token meter on the goal card
    const ul = live ? S.ultra : null;
    const tok = ul ? Math.max(0, Math.min(100, Math.ceil(S.tokens))) : 0;
    hudSet('goal-tokens', ul ? (tok < 25 ? 'on low' : 'on') : '', 'className');
    if (ul) {
      hudSet('goal-tokens-fill', `${tok}%`, 'width');
      hudSet('goal-tokens-n', `${tok}%`);
      hudSet('goal-tokens-sub', `${ul.agents} ${ul.agents === 1 ? 'AGENT' : 'AGENTS'} · BURNING ${ul.burn.toFixed(1)}/s${ul.bought ? ` · TOPPED UP ${ul.bought}X` : ''}`);
    }
    // the anti-AI crowd, beside the users
    hudSet('reviews-label', S.phase !== 'attract' && S.reviews ? (S.reviewsLabel || '') : '');
    const tg = live ? S.tag : null;
    hudSet('also-tag', tg?.lit ? `HIDE THE "MADE WITH AI" TAG: RIGHT INLANE · ${Math.ceil(tg.left)}s` : tg && tg.hidden > 0 ? `AI TAG HIDDEN: RAMPS AND ORBITS X2 · ${Math.ceil(tg.hidden)}s · DO NOT GET ZOOMED IN ON` : '');
    hudSet('also-retry', live && S.retry ? `TRY AGAIN, SAME PROMPT: PROMPT BOX · ${Math.ceil(S.retry.left)}s` : '');
    // an app shipped: the big green number jumps
    if ((S.apps || 0) > was.apps && S.phase === 'play') {
      const e = (hudEl.apps ??= document.getElementById('apps'));
      if (e) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
    }
    was.apps = S.apps || 0;
  }

  function render(dt, charge, speaking) {
    const t = S.time;
    vt += dt;
    frameNo++;
    show.t += dt;
    const blink = (hz) => (Math.sin(t * hz * Math.PI * 2) > 0 ? 1 : 0);
    const mode = S.mode;
    const chaos = !!(mode && (mode.chaos || mode.wizard));
    const night = S.overnight > 0;
    const playing = S.phase === 'play';
    const attract = S.phase === 'attract' || S.phase === 'over';
    const lit = S.lit || {};
    const showOn = show.name && show.t < show.dur;
    const tk = playing ? S.takeover : null;
    const rush = playing ? S.rush : null;

    // ----- insert levels from the rules state -----
    for (let i = 0; i < L.lanes.length; i++) L.lanes[i].level = S.lanes[i] ? 1 : i === S.skillLane || lit[`lane${i}`] ? blink(4) : 0.06;
    for (let i = 0; i < L.drops.length; i++) L.drops[i].level = sim.drops[i].down ? 1 : lit.bank ? 0.25 + 0.2 * blink(2) : 0.08;
    const promptOn = playing && (S.promptLit || !!lit.scoop || game.wizardReady());
    L.prompt.level = promptOn ? 0.45 + 0.75 * blink(tk ? 7 : 3) : S.mysteryLit ? 0.5 : 0.06;
    L.mystery.level = S.mysteryLit ? 0.5 + 0.5 * blink(2) : 0.06;
    const rampHot = [S.multiball || !!lit.ramp, !!lit.center];
    L.ramp.level = rampHot[0] ? 0.45 + 0.75 * blink(5) : 0.12;
    L.center.level = rampHot[1] ? 0.45 + 0.75 * blink(5) : 0.12;
    for (let i = 0; i < 3; i++) L.locks[i].level = S.multiball ? blink(6) : i < S.locks ? 1 : 0.06;
    L.orbitL.level = lit.orbitL ? 0.45 + 0.75 * blink(5) : S.comboTimer > 0 ? 0.8 : 0.12;
    L.orbitR.level = lit.orbitR ? 0.45 + 0.75 * blink(5) : S.comboTimer > 0 ? 0.8 : 0.12;
    L.user.level = S.userLit ? 0.3 + 0.9 * blink(6) : S.users > 0 ? 0.45 : 0.06;
    const sleepy = S.bedLit ? 100 : S.sleepy || 0;
    for (let i = 0; i < 5; i++) L.bed[i].level = night ? blink(3 + i) : sleepy > i * 20 ? 1 : 0.06;
    L.hammock.level = S.bedLit ? 0.4 + 0.6 * blink(4) : night ? 1 : 0.06;
    for (let i = 0; i < L.standups.length; i++) L.standups[i].level = S.standups?.[i] ? 1 : 0.1;
    const finale = game.wizardReady();
    for (let i = 0; i < MODES.length; i++) {
      // the finale needs S.wizardAt of them: lit ones count, and when it is ready the whole arc chases
      L.modes[i].level = finale ? (Math.sin(t * 9 - i * 1.05) > 0 ? 1.3 : 0.25) : mode?.id === MODES[i].id ? blink(4) : S.played.has(MODES[i].id) ? 1 : 0.07;
    }
    signupMat.color.setScalar(S.signupLit ? 0.7 + 0.9 * blink(4) : 0.3);
    if (S.signupLit) L.orbitL.level = L.orbitR.level = 0.4 + 0.8 * blink(4);
    if (playing) {
      if (S.signupLit && !was.signup) { popup('SIGN-UP PAGE!', -1.9, 5.6, '#ffd166'); popup('SIGN-UP PAGE!', 1.9, 5.6, '#ffd166'); }
      if (S.userLit && !was.user) popup(S.userBack ? 'KEEP THE USER!' : 'A VISITOR!', userT.x + 0.3, userT.y + 0.5, '#ffe14a');
      if (S.promptLit && !was.prompt) popup('PROMPT BOX IS LIT', TABLE.scoop.x, TABLE.scoop.y + 0.5, '#ffb3fb');
      if (finale && !was.finale) { popup('SOMETHING BIG...', DIAL.x, DIAL.y + 1.3, '#ff9aa9'); kick = Math.max(kick, 0.5); }
      if (S.plan > was.plan && was.plan >= 0) botSays('Plan upgraded! You are welcome!');
      if (S.apology.n > was.sorry) botSays(['Sorry!', 'So sorry!', 'Deeply sorry!', 'I apologise!', 'Sorry again!'][S.apology.n % 5]);
    }
    was.signup = S.signupLit; was.user = S.userLit; was.prompt = S.promptLit; was.finale = finale; was.plan = S.plan ?? 0; was.sorry = S.apology?.n ?? 0;
    L.wizard.level = mode?.wizard ? blink(6) : finale ? 0.5 + 0.9 * blink(3) : 0.06;
    L.save.level = playing && (S.ballSave > 0 || sim.state.postUp) ? (S.ballSave > 0 && S.ballSave < 3 ? blink(5) : 1) : 0.05;
    L.save.base.set(S.postUsed && !(S.ballSave > 0) && !sim.state.postUp ? C.red : C.green);
    if (playing && S.postUsed && !(S.ballSave > 0) && !sim.state.postUp) L.save.level = 0.22;
    L.inL.level = L.inR.level = 0.12;
    L.outL.level = L.outR.level = playing && S.undo ? 0.9 : 0.05;

    const ch = S.chain;
    if (playing && ch && ch.left > 0 && ch.count > 0 && !S.multiball) {
      const hz = ch.left < 1.5 ? 9 : 4;
      for (let i = 0; i < chainIns.length; i++) {
        const key = chainIns[i][0];
        const it = chainIns[i][1];
        if (key === ch.last || key === ch.prev) { if (!lit[key]) it.level = 0.03; } else it.level = Math.max(it.level, 0.45 + 0.55 * (Math.sin((t * hz + i * 0.25) * Math.PI * 2) > 0 ? 1 : 0));
      }
    }
    if (playing) {
      const ll = S.launchList;
      if (ll && ll.done > was.list && was.list >= 0) { popup(ll.done >= ll.total ? 'LAUNCH LIST DONE!' : `LAUNCH LIST ${ll.done}/${ll.total}`, CX, focusY + 1.6, '#9dffbf'); kick = Math.max(kick, 0.3); }
      if ((S.again || 0) > 0 && was.again === 0) { popup('DOUBLE PAY!', CX, 3.2, '#ffd166'); kick = Math.max(kick, 0.4); }
      if (ch && ch.count > was.chain && ch.count >= 2) popup(`CHAIN X${ch.count}`, CX, focusY + 0.9, '#7fe9ff');
    }
    was.list = S.launchList?.done ?? 0; was.again = S.again || 0; was.chain = ch?.count ?? 0;

    // ----- round 4: the double shots of MAKE IT BETTER, broken shots, YESBOT at the wheel, a user online -----
    for (const key in SHOT_INS) {
      const it = SHOT_INS[key];
      it.tint = null;
      if (lit[key] === 'BETTER X2') { it.tint = C.gold; it.level = 0.6 + 0.8 * blink(9); }
    }
    const broken = playing && S.broken ? S.broken : null;
    if (broken) {
      for (let i = 0; i < broken.length; i++) {
        const it = SHOT_INS[broken[i]];
        if (!it) continue;
        // a lamp with a loose wire: nearly dark, a nervous red flicker, a spark now and then
        it.tint = C.red;
        it.level = Math.sin(t * 37 + i * 2) * Math.sin(t * 23.3 + i) > 0.55 ? 0.7 : 0.015;
        if (Math.random() < dt * 1.4) spark(it.x, it.y, 0.08, C.amber, 5, 1.6, 0.35, 5, 1.2);
      }
      if (broken.length > was.broken) { const it = SHOT_INS[broken[broken.length - 1]]; if (it) { popup('BROKEN! (IT SAYS FIXED)', it.x * 0.7, it.y + 0.5, '#ff9aa9'); shock(it.x, it.y, C.red, 0.9); } }
    }
    if (playing && was.broken > 0 && !(broken && broken.length)) popup('OFF AND ON AGAIN: REPAIRED', CX, 6.2, '#9dffbf');
    was.broken = broken ? broken.length : 0;
    if (tk && !was.tk) { popup('YESBOT HAS THE TABLE!', CX, 6.4, '#9af7ff'); botSays('Let me drive!'); }
    if (tk && tk.last && tk.last !== was.tkN) { botSays(`I improved it! X${tk.mult}`); kick = Math.max(kick, 0.35); shock(core.position.x, core.position.y - 0.4, C.cyan, 1.6); }
    if (!tk && was.tk && playing) botSays('All tidy! You are welcome!');
    was.tk = !!tk; was.tkN = tk ? tk.last : '';
    if (rush && !was.rush) { popup(`SCORE X${S.mult}!`, CX, 5.2, '#ffe14a'); kick = Math.max(kick, 0.5); confetti(60); }
    was.rush = !!rush;
    // ----- round 6: ULTRA MODE and its tokens, a second go at a failed mode, the "made with AI" tag, the laptop -----
    {
      const ul = playing ? S.ultra : null;
      if (ul && !was.ultra) popup('GOING ULTRA!', CX, 6.6, '#9dffbf');
      if (ul && was.ultra) {
        if (ul.bought > was.bought) { popup('TOKENS TOPPED UP', TABLE.scoop.x, TABLE.scoop.y + 0.6, '#9dffbf'); shock(TABLE.scoop.x, TABLE.scoop.y, C.green, 1.4); }
        if (ul.agents < was.agents && ul.agents > 0) popup('AGENT LAID OFF', lastLow.x * 0.5, 1.9, '#ff9aa9');
        if (S.tokens < 25 && was.tokens >= 25) { popup('TOKENS LOW!', CX, focusY + 1.4, '#ff6b84'); kick = Math.max(kick, 0.3); }
      }
      if (!ul && was.ultra && playing && was.tokens <= 1.5) { popup('OUT OF TOKENS', CX, focusY + 1.2, '#ff6b84'); kick = Math.max(kick, 0.6); shake = 1; }
      was.ultra = !!ul; was.bought = ul ? ul.bought : 0; was.agents = ul ? ul.agents : 0; was.tokens = ul ? S.tokens : 100;
      const retry = playing ? S.retry : null;
      if (retry && !was.retry) { popup('TRY AGAIN, SAME PROMPT', TABLE.scoop.x, TABLE.scoop.y + 0.6, '#ffd166'); shock(TABLE.scoop.x, TABLE.scoop.y, C.gold, 1.1); }
      was.retry = !!retry;
      const tag = playing ? S.tag : null;
      L.inR.tint = null;
      if (tag?.lit) {
        L.inR.tint = C.magenta;
        L.inR.level = 0.5 + 0.9 * blink(tag.left < 4 ? 9 : 4);
        if (!was.tagLit) { popup('HIDE THE AI TAG?', 1.5, 3.5, '#ffb3fb'); shock(L.inR.x, L.inR.y, C.magenta, 0.9); }
      }
      const hid = !!(tag && tag.hidden > 0);
      if (hid && !was.tagHid) popup('TAG HIDDEN: X2', 1.4, 3.7, '#ffb3fb');
      if (!hid && was.tagHid && playing) popup(tag && tag.hidden <= 0 && S.reviews > was.reviews + 20 ? 'THEY ZOOMED IN ON THE HANDS' : 'THE TAG IS BACK', 1.3, 3.7, '#ff9aa9');
      was.tagLit = !!tag?.lit; was.tagHid = hid; was.reviews = S.reviews || 0;
      for (const key in SHOT_INS) if (lit[key] === 'TAG HIDDEN X2') { const it = SHOT_INS[key]; it.tint = C.magenta; it.level = 0.6 + 0.7 * blink(6); }
    }
    // ----- round 5: SHIP ON FRIDAY, the last real developer's offer, the multiplier's ceiling, what an app is worth -----
    const friday = playing && !!S.friday;
    const friLit = playing && !!S.fridayLit;
    const friHold = friLit ? S.fridayHold || 0 : 0;
    for (let i = 0; i < FRI_N; i++) {
      const m = friSegs[i];
      m.visible = friLit;
      if (friLit) m.material = i < Math.ceil(friHold * FRI_N - 0.001) ? friOn : friOff;
    }
    friOff.color.set(C.orange).multiplyScalar(0.25 + 0.3 * blink(3));
    friGlow.color.set(C.orange);
    friGlow.opacity = friLit ? 0.18 + 0.2 * blink(3) + friHold * 0.4 : 0;
    friCard.visible = friLit;
    if (friLit) {
      const step = Math.ceil(friHold * FRI_N - 0.001);
      if (step !== friStep) { friStep = step; drawFriday(step); }
      friCard.position.z = 0.9 + 0.04 * Math.sin(vt * 5);
    }
    if (friday && !was.friday) {
      popup('SHIPPED ON A FRIDAY!', CX, 6.2, '#ffb46a');
      botSays('What could go wrong?');
      shock(TABLE.scoop.x, TABLE.scoop.y, C.orange, 2.2);
      spark(TABLE.scoop.x, TABLE.scoop.y, 0.2, C.orange, 50, 4.5, 0.9, 3, 3);
      kick = Math.max(kick, 0.7);
    }
    was.friday = friday; was.fridayLit = friLit;
    for (const key in SHOT_INS) if (lit[key] === 'FRIDAY X2') { const it = SHOT_INS[key]; it.tint = C.orange; it.level = 0.7 + 0.7 * blink(6); }
    if (friday) { L.save.level = 0.02; L.outL.level = Math.min(L.outL.level, 0.3); L.outR.level = Math.min(L.outR.level, 0.3); }
    const helping = playing && !!S.help?.lit;
    L.inL.tint = null;
    if (helping) {
      // the urgency grows as his patience runs out
      L.inL.tint = C.white;
      L.inL.level = 0.5 + 0.9 * blink(S.help.left < 4 ? 9 : 4);
      if (!was.help) { popup('HE OFFERS TO HELP', -1.55, 3.5, '#ffffff'); shock(L.inL.x, L.inL.y, C.white, 0.9); }
    } else if (was.help && playing) {
      if ((S.stats?.helped || 0) > was.helped) { popup('HE FIXED SOMETHING. QUIETLY.', -1.3, 3.6, '#b6ffcf'); spark(L.inL.x, L.inL.y, 0.15, C.white, 24, 3, 0.7); }
      else if (S.help.left <= 0) popup('HE SIGHS AND SITS BACK DOWN', -1.3, 3.6, '#c9d2e6');
    }
    was.help = helping; was.helped = S.stats?.helped || 0;
    if (playing && S.multMax && !was.max) { popup(`MAX X${S.multCap}!`, CX, focusY + 1.2, '#ffe14a'); kick = Math.max(kick, 0.4); }
    was.max = !!S.multMax;
    if (playing && S.saturation?.low && !was.low) popup('APPS ARE WORTH LESS NOW', DIAL.x, DIAL.y + 1.1, '#ff9aa9');
    if (playing && was.low && S.saturation && !S.saturation.low && S.saturation.value >= 1) popup('APP VALUE: BACK TO 100%', DIAL.x, DIAL.y + 1.1, '#9dffbf');
    was.low = !!S.saturation?.low;
    if (rush) L.user.level = 0.5 + 0.9 * blink(8);
    const rt = S.ratio;
    if (playing && rt) {
      if (rt.balanced && !was.balanced) popup('APPS PER USER: 1 (BALANCED)', DIAL.x, DIAL.y + 1.0, '#9dffbf');
      if (rt.paid && !was.paid) { popup('REVENUE: $1 !!!', CX, 6.8, '#9dffbf'); confetti(160); kick = 1; }
      // every tenth app gets a small party. The user count is invited.
      const tens = Math.floor(S.apps / 10);
      if (tens > was.tens && S.apps > 0) {
        const lab = game.usersLabel();
        popup(`APP #${tens * 10}! ${S.users ? lab.replace('USERS:', 'USERS: STILL') : 'USERS: STILL 0'}`, CX, focusY + 2.2, '#ffd166');
        confetti(70);
      }
      was.tens = tens;
    } else was.tens = Math.floor((S.apps || 0) / 10);
    was.balanced = !!rt?.balanced; was.paid = !!rt?.paid;
    {
      const ub = S.userBack;
      const n = rush ? Math.max(1, rush.users || 1) : ub ? 1 : 0;
      const who = n ? (ub?.who || 'A REAL PERSON') : '';
      const visiting = playing && S.userLit && !ub;
      const builders = attract ? 3 : 3 + Math.floor((S.apps || 0) / 6);
      const k2 = `${n}|${who}|${visiting}|${builders}`;
      if (k2 !== onlineKey) {
        if (playing && n && onlineKey.startsWith('0|')) popup('THE BUILDERS LEFT', userT.x - 0.2, userT.y + 1.1, '#cfd6e8');
        onlineKey = k2;
        drawOnline(n, who, visiting, builders);
      }
      onlineMat.color.setScalar(n ? 1.1 + 0.5 * blink(3) : visiting ? 0.8 + 0.6 * blink(5) : 0.85);
      const lv = S.level | 0;
      if (lv !== noteKey) { noteKey = lv; drawNote(lv); }
    }
    dimNow += ((S.paused ? 0.28 : S.tilt ? 1 : show.name === 'mode' && showOn ? 0.3 : tk ? 0.6 : chaos ? 0.75 : 1) - dimNow) * Math.min(1, dt * 7);
    wave.t += dt;
    // DO IT AGAIN BUT GOOD is on offer: both flipper buttons on the cabinet ask to be held
    btnMat.emissiveIntensity = S.againLit ? 0.4 + 2.2 * (S.againHold > 0 ? 1 : blink(3)) : friLit ? 0.4 + 1.1 * (friHold > 0 ? 1 : blink(3)) : 0.3;

    for (let i = 0; i < inserts.length; i++) {
      const it = inserts[i];
      let level = it.level;
      const p = pulses.get(it);
      if (p > 0) {
        pulses.set(it, p - dt);
        level = 1.4;
      }
      tmp.copy(it.base);
      if (it.tint !== null) tmp.set(it.tint);
      if (attract) level = 0.12 + 0.9 * (Math.sin(t * 3.2 - it.y * 0.9) > 0.35 ? 1 : 0);
      if ((chaos || night) && Math.sin(t * (night ? 3 : 9) + i * 2.3) > (night ? 0.75 : 0.2)) {
        tmp.setHSL(night ? 0.72 : (t * 0.6 + i * 0.137) % 1, 1, 0.6);
        level = Math.max(level, 0.9);
      }
      const sh = showAt(it.y, i, t);
      let mul = 0.3 + level * 1.5;
      if (sh) {
        mul = Math.max(mul, 0.4) * sh[0];
        if (sh[2] >= 0) tmp.setHSL(sh[2], 1, 0.55);
        tmp.lerp(white, sh[1]);
      }
      if (wave.t < 1.3) {
        // a ring of light that runs out from where the shot was made
        const wd = Math.abs(Math.hypot(it.x - wave.x, it.y - wave.y) - wave.t * 11);
        if (wd < 0.9) { mul = Math.max(mul, 2.4); tmp.lerp(white, 0.5); }
      }
      it.material.color.copy(tmp).multiplyScalar(mul);
      if (it.pool) { it.pool.color.copy(tmp); it.pool.opacity = Math.max(0, Math.min(0.6, (mul - 0.75) * 0.38)); }
    }

    for (let i = 0; i < lamps.length; i++) {
      const r = lamps[i];
      tmp.copy(r.base);
      let mul = S.tilt ? 0.15 : r.k * (night ? 0.45 : 1 + 0.2 * Math.sin(t * 2 + r.y));
      if (chaos) tmp.setHSL((t * 0.5 + i * 0.09) % 1, 1, 0.55);
      if (tk) { tmp.setHSL(0.5 + 0.04 * Math.sin(t * 5 + i), 1, 0.6); mul *= 0.7 + 0.9 * (Math.sin(t * 6 - r.y * 0.7) > 0 ? 1 : 0); }
      else if (rush) { tmp.setHSL(0.14, 1, 0.58); mul *= 1 + 0.6 * blink(4); }
      else if (S.multiball && playing) { tmp.setHSL((t * 0.3 + r.y * 0.06) % 1, 1, 0.58); mul *= 1.3; }
      else if (friday) { tmp.setHSL(0.045 + 0.02 * Math.sin(t * 3 + r.y), 1, 0.55); mul *= 1 + 0.35 * Math.sin(t * 2.2 - r.y * 0.5); }
      if (attract) tmp.setHSL((t * 0.08 + r.y * 0.04) % 1, 0.9, 0.55);
      const sh = showAt(r.y, i, t);
      if (sh) {
        mul *= sh[0];
        if (sh[2] >= 0) tmp.setHSL(sh[2], 1, 0.55);
        tmp.lerp(white, sh[1]);
      }
      r.mat.color.copy(tmp).multiplyScalar(mul);
    }
    // general illumination: warm bulbs with a slight flicker; they dim at night and die on a tilt
    for (let i = 0; i < GI.length; i++) {
      const y = GI[i][1];
      let mul = S.tilt ? 0.05 : (night ? 0.22 : 0.62 + 0.05 * Math.sin(t * 31 + i * 5.1) + 0.04 * Math.sin(t * 7.3 + i)) * (0.25 + 0.75 * dimNow);
      tmp.copy(warm);
      if (tk) tmp.setRGB(0.45, 0.95, 1);
      else if (friday) tmp.setRGB(1, 0.62, 0.32);
      if (night) tmp.setRGB(0.5, 0.55, 1);
      if (attract) mul *= 0.55 + 0.45 * (Math.sin(t * 2.4 - y * 0.7 + (i & 1) * 3.14) > 0 ? 1 : 0.3);
      const sh = showAt(y, i * 2, t);
      if (sh) {
        mul *= Math.min(1.7, sh[0]);
        if (sh[2] >= 0) tmp.setHSL(sh[2], 1, 0.6);
      }
      giCol[i * 3] = tmp.r * mul; giCol[i * 3 + 1] = tmp.g * mul; giCol[i * 3 + 2] = tmp.b * mul;
    }
    giGeo.attributes.color.needsUpdate = true;
    hemi.intensity = (S.tilt ? 0.3 : night ? 0.42 : 0.75) * dimNow;
    sun.intensity = (S.tilt ? 0.5 : night ? 0.6 : 1.25) * (0.2 + 0.8 * dimNow);
    // the rig: colour wash and two sweeping spots
    {
      const k = showOn ? 1 - show.t / show.dur : 0;
      let wo = 0;
      if (showOn && show.name === 'jackpot') { washMat.color.setHSL((t * 1.7) % 1, 1, 0.6); wo = 0.13 * k * (0.4 + 0.6 * blink(11)); }
      else if (showOn && show.name === 'multiball') { washMat.color.setHSL((t * 0.5) % 1, 1, 0.55); wo = 0.16 * Math.min(1, k * 2); }
      else if (showOn && show.name === 'bank') { washMat.color.setRGB(1, 0.8, 0.3); wo = 0.07 * k; }
      else if (showOn && show.name === 'drain') { washMat.color.setRGB(1, 0.1, 0.15); wo = 0.1 * k; }
      else if (tk) { washMat.color.setRGB(0.3, 0.95, 1); wo = 0.04 + 0.03 * Math.sin(t * 5); }
      else if (rush) { washMat.color.setRGB(1, 0.85, 0.2); wo = 0.04 + 0.04 * blink(4); }
      else if (friday) { washMat.color.setRGB(1, 0.36, 0.08); wo = 0.04 + 0.02 * Math.sin(t * 2.2); }
      else if (S.ultra && playing) { const tk2 = Math.max(0, Math.min(1, S.tokens / 100)); washMat.color.setHSL(0.36 * tk2, 1, 0.55); wo = tk2 < 0.25 ? 0.03 + 0.06 * blink(5) : 0.028 + 0.012 * Math.sin(t * 4); }
      else if (S.multiball && playing) { washMat.color.setHSL((t * 0.12) % 1, 1, 0.55); wo = 0.075 + 0.03 * Math.sin(t * 4); }
      washMat.opacity = wo;
      const rig = showOn && (show.name === 'jackpot' || show.name === 'multiball') ? Math.min(1, k * 2.5) : tk ? 0.45 : 0;
      for (let i = 0; i < 2; i++) {
        const sp = spots[i];
        sp.visible = rig > 0.01;
        if (!sp.visible) continue;
        const ph = t * (tk ? 1.3 : 3.4) + i * Math.PI;
        sp.position.x = CX + Math.sin(ph) * 2.2;
        sp.position.y = 6.2 + Math.sin(ph * 0.63 + i) * 4.6;
        sp.material.opacity = 0.34 * rig;
        if (tk) sp.material.color.setRGB(0.4, 0.95, 1); else sp.material.color.setHSL((t * 0.8 + i * 0.5) % 1, 0.8, 0.7);
      }
      renderer.toneMappingExposure = 1.12 + (showOn && show.name === 'jackpot' ? 0.16 * k * blink(9) : 0);
    }

    for (let id = 0; id < ramps.length; id++) {
      const r = ramps[id];
      r.mat.emissiveIntensity = rampHot[id] ? 0.25 + 0.55 * blink(5) : 0.22;
      r.wobble = Math.max(0, r.wobble - dt * 3);
      r.flap.rotation.x = 0.14 + Math.sin(r.wobble * 18) * r.wobble * 0.2;
      let riding = r.wobble > 0 ? 1 : 0;
      for (const b of sim.balls) if (b.held === 'ramp' && (b.rampId ?? 0) === id) riding = 1;
      r.vis += (Math.max(riding, rampHot[id] ? 0.6 : 0) - r.vis) * Math.min(1, dt * (riding ? 10 : 1.6));
    }
    signs[0].color.setScalar(broken && broken.includes('ramp') ? (Math.sin(t * 31) * Math.sin(t * 17.3) > 0.3 ? 0.9 : 0.12) : rampHot[0] ? 0.8 + 0.8 * blink(5) : 1);
    signs[1].color.setScalar(broken && broken.includes('center') ? (Math.sin(t * 29) * Math.sin(t * 19.1) > 0.3 ? 0.9 : 0.12) : rampHot[1] ? 0.8 + 0.8 * blink(5) : 1);
    signs[2].color.setScalar(promptOn ? 0.8 + 0.8 * blink(3) : 1);

    for (let i = 0; i < flashers.length; i++) {
      const f = flashers[i];
      const sh = showAt(f.y, i * 3, t);
      let target = sh ? (sh[0] > 1 ? 1 : 0) : 0;
      if (attract) target = Math.sin(t * 2 + i * 1.6) > 0.9 ? 1 : 0;
      if (i < 2 && slings[i].flash > 0.5) target = 1;
      f.level = Math.max(target, f.level - dt * 6);
      tmp.copy(f.base);
      if (sh && sh[2] >= 0) tmp.setHSL(sh[2], 1, 0.6);
      f.mat.color.copy(tmp).multiplyScalar(0.35 + f.level * 1.5);
      f.light.c.copy(tmp);
      f.light.v = f.level * 1.9;
      f.flare.material.opacity = Math.min(0.85, f.level * 0.85);
      f.flare.material.color.copy(tmp);
      f.flare.scale.setScalar(0.5 + f.level * 1.5);
    }

    for (const b of bumpers) {
      b.flash = Math.max(0, b.flash - dt * 5);
      const hot = !!lit[`bumper${b.id}`];
      tmp.set(hot ? C.green : night ? C.violet : C.red);
      const k = (hot ? 1.0 + 0.6 * blink(3) : 0.8) + b.flash * 2.2;
      b.cap.color.copy(tmp).multiplyScalar(k * 1.05);
      b.top.color.copy(tmp).lerp(white, 0.55).multiplyScalar(0.75 + b.flash * 1.6 + (hot ? 0.3 * blink(3) : 0));
      b.body.color.copy(tmp).multiplyScalar(0.95 + b.flash * 3);
      b.light.c.copy(tmp);
      b.light.v = b.flash * 4;
      b.lamp.color.copy(tmp);
      b.lamp.opacity = (S.tilt ? 0.05 : 0.3 + (hot ? 0.12 * blink(3) : 0)) + b.flash * 0.5;
      const z = 0.27 - b.flash * 0.07;
      b.capMesh.position.z = z + 0.035;
      b.label.position.z = z + 0.075;
      capScrews[b.id * 2].position.z = capScrews[b.id * 2 + 1].position.z = z + 0.076;
      b.ring.position.z = 0.15 - b.flash * 0.09;
    }
    for (const s of slings) {
      s.flash = Math.max(0, s.flash - dt * 6);
      s.band.position.set(s.home.x + s.n[0] * s.flash * 0.09, s.home.y + s.n[1] * s.flash * 0.09, s.home.z);
      s.mat.color.set(C.magenta).lerp(white, 0.35).multiplyScalar(0.75 + s.flash * 1.3);
      s.light.v = s.flash * 3.5;
    }
    // the four real lights go to the four hottest lamps
    for (let k = 0; k < hotLights.length; k++) {
      let best = null;
      for (let i = 0; i < hot.length; i++) { const src = hot[i]; if (src.v > 0.02 && src.used !== frameNo && (!best || src.v > best.v)) best = src; }
      const l = hotLights[k];
      if (best) { best.used = frameNo; l.position.set(best.x, best.y, best.z); l.color.copy(best.c); l.intensity = best.v; l.distance = best.d; } else l.intensity = 0;
    }
    for (let i = 0; i < dropMeshes.length; i++) {
      const dm = dropMeshes[i];
      dm.z += ((sim.drops[i].down ? -0.15 : 0.135) - dm.z) * Math.min(1, dt * 18);
      dm.grp.position.z = dm.z;
    }
    for (let i = 0; i < standups.length; i++) {
      const st = standups[i];
      st.flash = Math.max(0, st.flash - dt * 5);
      st.mat.color.copy(st.base).lerp(white, 0.3).multiplyScalar((S.standups?.[i] ? 1.5 : 0.6) + st.flash * 2);
      st.grp.position.x = st.x - st.nx * st.flash * 0.035;
    }
    userFlash = Math.max(0, userFlash - dt * 2.5);
    userMat.color.set(C.gold).lerp(white, 0.3).multiplyScalar((S.userLit ? 0.7 + 1.3 * blink(6) : 0.55) + userFlash * 2.5);
    postZ += ((sim.state.postUp ? 0 : -0.34) - postZ) * Math.min(1, dt * 14);
    centerPost.position.z = postZ;
    postFlash = Math.max(0, postFlash - dt * 3);
    // green while it can still save, a spent red once it has made its one save of this ball
    postMat.color.set(S.postUsed && !sim.state.postUp ? C.red : C.green).multiplyScalar((sim.state.postUp ? 1.2 + 0.6 * blink(2) : S.postUsed ? 0.45 : 0.3) + postFlash * 2);
    holeRing.material.color.set(S.mysteryLit && !promptOn ? C.gold : C.magenta).multiplyScalar(promptOn || S.mysteryLit ? 0.8 + 1.2 * blink(3) : 0.5);
    for (const sp of spinners) {
      sp.speed *= Math.exp(-dt * 1.6);
      sp.plate.rotation.x += sp.speed * dt;
    }
    let inLane = 0;
    for (const b of sim.balls) if (b.inLane) inLane++;
    gateGroup.visible = inLane === 0;
    plunger.position.y = TABLE.laneFloorY - 0.07 - charge * 0.4;
    startBtn.material.color.set(C.amber).multiplyScalar(attract ? 0.6 + 1.2 * blink(1.5) : 0.5);
    for (const side of ['left', 'right', 'upper']) flipperMeshes[side].rotation.z = sim.flippers[side].angle;

    magnetFlash = Math.max(0, magnetFlash - dt * 2.5);
    let magActive = false;
    for (const b of sim.balls) if (b.held === 'magnet') { magActive = true; break; }
    const magLit = playing && !!lit.magnet;
    magSpinGroup.rotation.z += dt * (magActive ? 14 : magLit ? 2.6 : attract ? 1.1 : 0.45);
    if (magActive) {
      const cy = blink(12);
      magOuterMat.color.set(cy ? C.magenta : C.cyan).multiplyScalar(2.4 + magnetFlash);
      magInnerMat.color.set(cy ? C.cyan : C.magenta).multiplyScalar(2.8 + magnetFlash);
      magGlow.color.set(cy ? C.magenta : C.cyan);
      magGlow.opacity = 0.45 + 0.25 * cy;
    } else if (magLit) {
      const p = 0.75 + 0.85 * blink(4);
      magOuterMat.color.set(C.magenta).multiplyScalar(p + magnetFlash * 1.8);
      magInnerMat.color.set(C.cyan).multiplyScalar(p + magnetFlash * 1.8);
      magGlow.color.set(C.magenta);
      magGlow.opacity = 0.16 + 0.22 * blink(4) + magnetFlash * 0.35;
    } else {
      const idle = S.tilt ? 0.08 : attract ? 0.35 + 0.35 * blink(2) : 0.28;
      magOuterMat.color.set(C.magenta).multiplyScalar(idle + magnetFlash * 1.8);
      magInnerMat.color.set(C.cyan).multiplyScalar(idle + magnetFlash * 1.8);
      magGlow.color.set(C.magenta);
      magGlow.opacity = S.tilt ? 0 : magnetFlash * 0.35;
    }

    // the hammock swings when it is hit, and gently all night
    hammockFlash = Math.max(0, hammockFlash - dt * 1.6);
    swing.rotation.x = Math.sin(t * 9) * hammockFlash * 0.55 + Math.sin(t * 1.4) * (night ? 0.2 : 0.06);
    // IT IS LIVE (ON MY LAPTOP): the screen is bright while a ball keeps it awake and nods off when it is not
    const lap = playing && mode?.id === 'localhost' ? mode : null;
    laptopMat.color.set(lap && !lap.live ? C.red : C.cyan).multiplyScalar(lap ? (lap.live ? 2.2 : 0.25 + 0.5 * blink(2)) : night ? 1.4 + 0.8 * blink(7) : 1.1);
    zzz.material.opacity = S.bedLit || night ? 1 : 0.55;
    zzz.position.z = 1.0 + Math.sin(t * 1.6) * 0.06;
    const zs = 0.5 * (S.bedLit || night ? 1.25 + 0.15 * Math.sin(t * 3) : 1);
    zzz.scale.set(zs, zs, 1);

    // the running joke, three times: dial needle, apron lamps, topper on the head
    needleKick = Math.max(0, needleKick - dt * 1.2);
    needle.rotation.z = Math.PI * (0.975 - Math.min(S.users, 7) * 0.035) + Math.sin(t * 11) * 0.012 - Math.sin(needleKick * 12) * needleKick * 0.5;
    const key = `${S.apps}|${S.users}`;
    if (key !== counterKey) {
      if (playing && counterKey) counterFlash = 1;
      counterKey = key;
      drawCounter(counterCv.getContext('2d'), counterCv.width, counterCv.height, S.apps, S.users);
      counterTex.needsUpdate = true;
    }
    counterFlash = Math.max(0, counterFlash - dt * 3.2);
    counterMat.color.setScalar(1 + counterFlash * 1.6);
    beltBoost = Math.max(0, beltBoost - dt * 0.8);
    beltPhase += dt * (0.35 + beltBoost * 2.5 + (night ? 1.6 : 0) + (attract ? 0.4 : 0));
    for (let i = 0; i < beltApps.length; i++) {
      const u = (beltPhase + i * (BELT_LEN / beltApps.length)) % BELT_LEN;
      const m = beltApps[i];
      const fall = Math.max(0, u - (BELT_LEN - 0.35));
      m.position.x = BELT_X0 + u;
      m.position.z = 1.55 - fall * fall * 6;
      m.rotation.y = fall * 4;
    }

    transMat.color.setScalar(S.tilt ? 0.25 : 0.92 + 0.06 * Math.sin(t * 2.2) + (Math.sin(t * 47) > 0.985 ? -0.12 : 0) + (show.name === 'jackpot' && showOn ? blink(10) * 0.7 : 0) + (show.name === 'multiball' && showOn ? blink(5) * 0.4 : 0) + (tk ? 0.25 * blink(3) : 0));
    if (glassMirror) glassMirror.material.opacity = 0.09 + kick * 0.12 + (showOn && show.name === 'jackpot' ? 0.1 * blink(10) : 0);
    // the glare slides with the head; it steps back while a light show runs, so nothing hides the table then
    glareTex.offset.x = camX * 0.22 + focusY * 0.035;
    glareMat.opacity = S.tilt ? 0.015 : showOn ? 0.02 : night ? 0.035 : 0.062;
    if (dmdTex && (frameNo & 1)) dmdTex.needsUpdate = true;
    for (let i = 0; i < rowMats.length; i++) {
      const rm = rowMats[i];
      // in the attract view they are part of the picture; in play they stand back in the dark
      const back = 0.45 + 0.55 * hero;
      rm.headMat.color.setScalar((0.5 + 0.08 * Math.sin(vt * 1.3 + rm.ph)) * back);
      rm.deckMat.color.setScalar((0.3 + 0.12 * (Math.sin(vt * 2.1 + rm.ph) > 0.2 ? 1 : 0.4)) * back * back);
      rm.faceMat.color.setScalar(0.5 * back);
    }

    // ----- balls, trails -----
    let lowest = null;
    let sumY = 0;
    let free = 0;
    for (const b of sim.balls) {
      let mesh = ballMeshes.get(b);
      if (!mesh) {
        mesh = new THREE.Mesh(ballGeo, ballMat);
        mesh.scale.setScalar(BALL_VIS);
        mesh.castShadow = true;
        const halo = new THREE.Mesh(planeGeo, haloMat);
        halo.renderOrder = 2;
        const blob = new THREE.Mesh(planeGeo, blobMat);
        const tag = new THREE.Mesh(tagGeo, TAGS[ballSeq++ % TAGS.length]);
        tag.renderOrder = 3;
        blob.renderOrder = 1;
        mesh.userData = { halo, blob, tag, frame: 0 };
        scene.add(mesh, halo, blob, tag);
        ballMeshes.set(b, mesh);
        mesh.position.set(b.pos.x, b.pos.y, b.pos.z);
      }
      const ud = mesh.userData;
      const z = b.pos.z + TUNE.ballRadius * BALL_VIS;
      const hidden = b.held === 'scoop';
      if (!b.held || b.held === 'ramp' || b.held === 'undo' || b.held === 'magnet') {
        const dx = b.pos.x - mesh.position.x;
        const dy = b.pos.y - mesh.position.y;
        const d2 = dx * dx + dy * dy;
        // faster than about 5 dm/s: leave a ghost
        if (dt > 0 && d2 > 25 * dt * dt && d2 < 4) {
          const gh = ghosts[ghostNext];
          ghostNext = (ghostNext + 1) % GHOSTS;
          gh.t = 0;
          gh.sp.visible = true;
          gh.sp.position.set(b.pos.x, b.pos.y, z);
          gh.sp.material.color.set(b.held === 'ramp' ? ramps[b.rampId]?.col ?? C.green : b.held === 'magnet' ? C.magenta : b.held ? C.green : chaos || night ? C.gold : C.cyan);
        }
      }
      mesh.position.set(b.pos.x, b.pos.y, z);
      mesh.visible = !hidden;
      const far = camera.position.distanceTo(mesh.position) / 15;
      ud.halo.position.set(b.pos.x, b.pos.y, Math.max(0.011, b.pos.z + 0.011));
      ud.halo.scale.setScalar(TUNE.ballRadius * 4.6 * Math.max(1, far));
      ud.halo.visible = !hidden;
      ud.blob.position.set(b.pos.x + 0.035, b.pos.y - 0.05, 0.0085);
      ud.blob.scale.setScalar(TUNE.ballRadius * (3.3 + b.pos.z * 2.5));
      ud.blob.visible = !hidden && b.pos.z < 1.5;
      ud.tag.position.set(b.pos.x, b.pos.y, Math.max(0.012, b.pos.z + 0.012));
      ud.tag.visible = !hidden && sim.balls.length > 1;
      ud.frame = frameNo;
      if (b.held !== 'scoop') {
        sumY += b.pos.y;
        free++;
        if (!lowest || b.pos.y < lowest.y) lowest = b.pos;
      }
    }
    {
      for (const [b, mesh] of ballMeshes) {
        if (mesh.userData.frame !== frameNo) {
          scene.remove(mesh, mesh.userData.halo, mesh.userData.blob, mesh.userData.tag);
          ballMeshes.delete(b);
        }
      }
    }

    if (lowest) { lastLow.x = lowest.x; lastLow.y = lowest.y; }

    for (let i = 0; i < GHOSTS; i++) {
      const gh = ghosts[i];
      if (gh.t >= 1) continue;
      gh.t += dt * 7;
      if (gh.t >= 1) { gh.sp.visible = false; continue; }
      gh.sp.material.opacity = (1 - gh.t) * 0.5;
      gh.sp.scale.setScalar(0.42 * (1 - gh.t * 0.6));
    }

    // ----- particles -----
    for (let i = 0; i < PN; i++) {
      const p = parts[i];
      if (p.life <= 0) {
        if (pCol[i * 3] || pCol[i * 3 + 1] || pCol[i * 3 + 2]) pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0;
        continue;
      }
      p.life -= dt;
      p.vz -= p.grav * dt;
      pPos[i * 3] += p.vx * dt;
      pPos[i * 3 + 1] += p.vy * dt;
      pPos[i * 3 + 2] = Math.max(0.02, pPos[i * 3 + 2] + p.vz * dt);
      const a = Math.max(0, p.life / p.max);
      pCol[i * 3] = p.r * a;
      pCol[i * 3 + 1] = p.g * a;
      pCol[i * 3 + 2] = p.b * a;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;

    for (const r of rings) {
      if (r.t >= 1) { r.mesh.material.opacity = 0; continue; }
      r.t += dt * 2.6;
      const s = (0.3 + r.t * 1.4) * r.size;
      r.mesh.scale.set(s, s, 1);
      r.mesh.material.opacity = (1 - r.t) * 0.9;
    }
    {
      // a bar of light that runs up the sheet, twice for a jackpot, once when a mode starts
      const runs = show.name === 'jackpot' || show.name === 'multiball' ? 2 : show.name === 'mode' || show.name === 'bank' ? 1 : 0;
      const u = showOn && runs ? (show.t / 0.55) : 99;
      if (u < runs) {
        const ph = u % 1;
        sweep.visible = true;
        sweep.position.y = -1 + ph * (Y1 + 2);
        sweep.material.opacity = 0.3 * Math.sin(ph * Math.PI);
        sweep.material.color.setHSL(show.name === 'bank' ? 0.12 : (0.85 + u * 0.2) % 1, 0.7, 0.7);
      } else sweep.visible = false;
    }
    if (appCard.visible) {
      appT += dt;
      const inn = Math.min(1, appT / 0.18);
      const k2 = 0.6 + 0.4 * inn + Math.sin(inn * Math.PI) * 0.12;
      appCard.scale.set(2.5 * k2, 0.703 * k2, 1);
      appCard.position.z += dt * 0.35;
      appCard.material.opacity = appT > 1.5 ? Math.max(0, 1 - (appT - 1.5) / 0.35) : 1;
      if (appT > 1.85) appCard.visible = false;
    }
    for (const p of popups) {
      if (!p.sprite.visible) continue;
      p.t += dt * 1.1;
      p.sprite.position.z += dt * 0.9;
      p.sprite.position.y += dt * 0.5;
      p.sprite.material.opacity = p.t < 0.6 ? 1 : Math.max(0, 1 - (p.t - 0.6) / 0.4);
      if (p.t >= 1) p.sprite.visible = false;
    }

    // ----- YESBOT -----
    if (lowest) look.set(lowest.x, lowest.y, 0.2); else look.set(0.25 + Math.sin(t) * 2, 4, 0);
    core.lookAt(look);
    core.position.z = 1.05 + Math.sin(t * 1.7) * 0.05;
    core.getObjectByName('ring').rotation.x = t * (tk ? 6 : 1.3);
    core.getObjectByName('ring2').rotation.y = t * (tk ? 4.5 : 0.9);
    const talk = speaking ? 0.6 + 0.4 * Math.abs(Math.sin(t * 17)) * Math.abs(Math.sin(t * 5.3)) + 0.5 : 0;
    coreIris.color.set(S.tilt ? C.red : tk ? C.gold : chaos ? C.magenta : C.cyan).multiplyScalar(1.1 + talk * 2 + (tk ? 0.8 + 0.8 * blink(6) : 0));
    core.scale.setScalar(1.3 * (1 + talk * 0.12) * (tk ? 1.25 + 0.06 * Math.sin(t * 9) : 1));
    if (sayBubble.visible) {
      sayT += dt;
      const inn = Math.min(1, sayT / 0.16);
      const pop = 1 + Math.sin(inn * Math.PI) * 0.22;
      const k2 = (0.55 + 0.45 * inn) * pop;
      sayBubble.scale.set(2.3 * k2, 0.575 * k2, 1);
      // next to YESBOT when it is in the picture, otherwise at the top of what the camera sees
      sayBubble.position.set(core.position.x + 0.95, Math.min(core.position.y - 0.25, focusY + 4.4), core.position.z + 0.75);
      sayBubble.material.opacity = sayT > 1.7 ? Math.max(0, 1 - (sayT - 1.7) / 0.3) : 1;
      if (sayT > 2) sayBubble.visible = false;
    }

    // ----- camera: the whole machine while nothing is in play, otherwise it follows the ball -----
    const multi = free > 1;
    const target = lowest ? (multi ? (lowest.y + sumY / free) / 2 + 1.2 : lowest.y + 1.3) : 3.3;
    const targetY = Math.max(3.3, Math.min(9.4, target));
    // quick to come back down with the ball (the flippers matter), calm on the way up
    focusY += (targetY - focusY) * Math.min(1, dt * (targetY < focusY ? 4.6 : 2.6));
    zoom += ((multi ? 1 : show.name === 'mode' && showOn ? 0.7 : 0) - zoom) * Math.min(1, dt * 2);
    shake = Math.max(0, shake - dt * 4);
    kick = Math.max(0, kick - dt * 1.8);
    const waiting = playing && sim.balls.length > 0 && inLane === sim.balls.length;
    // Start walks you up to the table at once: the ball on the plunger is already played from the player's view
    hero += ((S.phase === 'attract' ? 1 : 0) - hero) * Math.min(1, dt * 2.4);
    const h = hero * hero * (3 - 2 * hero);
    const sx = (Math.random() - 0.5) * shake * 0.07;
    const sy = (Math.random() - 0.5) * shake * 0.07;
    const wide = camera.aspect > 1 ? 1 : 1 + (1 - camera.aspect) * 1.36;
    // a flipper that snaps makes the whole cabinet thump a little
    for (const side of ['left', 'right']) {
      const a = sim.flippers[side].angle;
      if (Math.abs(a - flipWas[side]) > 0.25 && dt > 0) thump = Math.min(1, thump + 0.5);
      flipWas[side] = a;
    }
    thump = Math.max(0, thump - dt * 9);
    // The player's eyes: standing at the lockdown bar, looking down the table through the glass.
    // The look-at point leads the ball up the table; the eye follows only a little, so the bar,
    // the side rails and the apron stay in the picture the way they do at a real machine.
    // The play view: a long lens from above the player's head, so the whole machine is in the picture
    // from the lockdown bar to the display in the head, and the top of the table is drawn nearly as
    // large as the flippers. The eye leans a little after the ball, which gives the parts some parallax.
    const f = (focusY - 3.3) / 6.1; // 0 at the flippers, 1 at the top lanes
    camX += ((lowest ? lowest.x : 0) * 0.3 - camX) * Math.min(1, dt * 1.5);
    const lx = CX + sx + camX * 0.1;
    const fe = f * f * (3 - 2 * f);
    const lyNear = CAM.lyLow + (CAM.lyHigh - CAM.lyLow) * fe;
    const ly = lyNear + (CAM.lyWide - lyNear) * zoom + sy;
    const ex = CX + sx * 0.5 + camX;
    const ey = ly + (CAM.ey - ly) * wide;
    const ez = (CAM.ez - kick * 0.7 - thump * 0.05) * wide;
    const ang = S.phase === 'attract' ? Math.sin(vt * 0.21 + 1.0) * 0.5 : 0;
    const hr = 21.5 * wide;
    camera.position.set(ex + (CX + Math.sin(ang) * hr - ex) * h, ey + (5.4 - Math.cos(ang) * hr - ey) * h, ez + (14.2 * wide - ez) * h);
    camera.lookAt(lx + (CX - lx) * h, ly + (7.0 - ly) * h, CAM.lz + (2.0 - CAM.lz) * h);
    const fovPlay = CAM.fov + (CAM.fovWide - CAM.fov) * zoom - kick * 0.6;
    const fov = fovPlay + (42 - fovPlay) * h;
    // In play the dot display sits big at the top centre of the window. The table is drawn in the space
    // under it (a slightly wider lens, picture moved down), so the display never covers a shot.
    const W = window.innerWidth, H = window.innerHeight;
    const dmdW = Math.max(320, Math.min(0.34 * W, 0.58 * H, 760));
    const off = W / H < 1.15 ? 0 : Math.round((dmdW / 4 + 34) * (1 - h));
    const fovEff = off ? Math.atan(Math.tan(fov * Math.PI / 360) * H / (H - off)) * 360 / Math.PI : fov;
    if (Math.abs(camera.fov - fovEff) > 0.02 || off !== viewOff) {
      camera.fov = fovEff;
      viewOff = off;
      if (off) camera.setViewOffset(W, H, 0, -off / 2, W, H); else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }
    const heroNow = h > 0.5;
    if (heroNow !== heroClass) {
      heroClass = heroNow;
      document.body.classList.toggle('hero', heroNow);
    }
    hud();
    bloom.strength = ((chaos ? 0.58 : 0.45) + kick * 0.2) * (tier >= 3 ? 0.6 : 1);
    lens.uniforms.kick.value = kick + shake * 0.3;
    lens.uniforms.tint.value.setRGB(S.tilt ? 0.18 : 0, 0, night ? 0.035 : 0);
    if (friday) lens.uniforms.tint.value.r += 0.03;
    if (show.name === 'drain' && showOn) lens.uniforms.tint.value.setRGB(0.22 * (1 - show.t / show.dur), 0, 0.02);

    if ((frameNo & 1) === 0 || tier === 0 && frameNo < 4) renderer.shadowMap.needsUpdate = true;
    composer.render();

    // Keep it smooth on weaker machines: measure the real frame rate, step the picture down when it stays slow and
    // back up when it has been fast for a while. A hitch (a shader compiling, a file decoding, another program) is
    // one bad window and changes nothing; a display that simply runs at 48 or 50 Hz is steady, not slow.
    const now = performance.now();
    const fd = now - fpsLast;
    fpsLast = now;
    tierCool = Math.max(0, tierCool - fd / 1000);
    if (probeSkip > 0) { probeSkip -= Math.min(0.25, fd / 1000); fpsT = fpsN = fpsSq = 0; }
    else if (fd > 0 && fd < 250) { fpsT += fd; fpsSq += fd * fd; fpsN++; }
    if (fpsN >= 90) {
      const mean = fpsT / fpsN;
      fpsNow = Math.round(1000 / mean);
      const steady = Math.sqrt(Math.max(0, fpsSq / fpsN - mean * mean)) < mean * 0.12 && fpsNow >= 45;
      const isSlow = fpsNow < (tier < 2 ? 50 : 40) && !steady;
      slow = isSlow ? slow + 1 : 0;
      good = !isSlow && (fpsNow >= 57 || steady) ? good + 1 : 0;
      fpsT = fpsN = fpsSq = 0;
      if (tierCool <= 0) {
        if (slow >= 2 && tier < 3) {
          if (lastStep > 0) goodNeed = Math.min(80, goodNeed * 2); // it did not hold: wait longer before trying again
          tier++; lastStep = -1; slow = good = 0; tierCool = 20; applyTier();
        } else if (good >= goodNeed && tier > 0) { tier--; lastStep = 1; slow = good = 0; tierCool = 20; applyTier(); }
      }
    }
  }

  // everything that stands on the sheet darkens it a little where it touches: one instanced quad each
  {
    const sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.5, depthWrite: false }), grounded.length);
    const m4 = new THREE.Matrix4();
    grounded.forEach(([x, y, size], i) => { m4.makeScale(size, size, 1); m4.setPosition(x + 0.025, y - 0.035, 0.0034); sh.setMatrixAt(i, m4); });
    sh.renderOrder = 1;
    sh.frustumCulled = false;
    scene.add(sh);
  }
  // build every shader now, so nothing compiles in the middle of a ball
  try { renderer.compile(scene, camera); } catch {}

  return { render, onEvent, show: startShow, canvas: renderer.domElement, cam: CAM, get tier() { return tier; }, get fps() { return fpsNow; }, setTier(n) { tier = Math.max(0, Math.min(3, n | 0)); tierCool = 20; slow = good = 0; applyTier(); } };
}
