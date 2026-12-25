/* ==================================================================
   MyLizaSwim : le lieu (salon, bassin, terrasse).
   Le décor et sa lumière viennent de Blender (blender/scene.py, bake.py) ;
   ce fichier les charge et ajoute ce qui vit : l'eau, les reflets, le dauphin,
   le feu, les lanternes, puis le rendu « pellicule » (halo, courbe, vignette).
   Mètres. Le bassin va de z = 0 (plots) à z = -16 ; salon z > 3,5 ; terrasse z < -20.
================================================================== */
import * as THREE from 'three';
import { MeshoptDecoder } from '../../vendor/meshopt_decoder.js';
import * as S from './shaders.js';

const TAU = Math.PI * 2;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
const BASE = 'assets/world/';
const TEX = 'assets/tex/';

export const LEVEL = -0.14;          // surface de l'eau
const PIVOT = {
  enseigne: [0, 3.4, 4.06],
  coach: [5, 0, -7.6], 'premier-cours': [-3.75, 0, -3.3], tarifs: [5, 0, -12.2], avis: [-4.4, 1.87, -20], faq: [4.7, 1.5, -20],
  'nageurs:aquababy': [2.5, 0, 0.75], 'nageurs:enfants': [0, 0, 0.75], 'nageurs:adultes': [-2.5, 0, 0.75],
};
// boîtes de reflets par zone ; tint équilibre la chaleur de la lumière cuite
const ZONES = {
  salon: { c: [0.4, 1.6, 9.6], mn: [-7, 0, 3.6], mx: [7, 3.4, 14], tint: [0.92, 1.0, 1.16], gain: 1.12 },
  hall: { c: [0, 1.5, -7], mn: [-8.6, 0, -20], mx: [8.6, 7.4, 3.4], tint: [1.0, 1.0, 0.86], gain: 1.04 },
  pool: { c: [0, -0.9, -6.5], mn: [-3.75, -1.6, -16], mx: [3.75, 0.2, 0], tint: [1, 1, 1], gain: 1.0 },
  terrasse: { c: [0.6, 1.5, -27.4], mn: [-16, 0, -44], mx: [16, 22, -20], tint: [1, 1, 1], gain: 1.05 },
};
const GRAIN = new Set(['walnut']);
const JOINTS = { limestone: [1.2, 0.8], paving: [1.2, 1.2], travertine: [1.72, 0.86] };

export function createWorld(renderer, { quality = 'high', onProgress = () => {} } = {}) {
  let low = quality === 'low';
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = true;
  const state = { level: LEVEL, underwater: false, open: 0, planar: true };
  const disposables = [];

  /* ---------- petites textures de remplacement (le temps du chargement) ---------- */
  const pixel = (r, g, b, a = 255) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
  const BLACK = pixel(0, 0, 0), FLAT = pixel(128, 128, 255);

  /* ---------- uniformes partagés ---------- */
  const G = {
    uCam: { value: v3() }, uTime: { value: 0 }, uUnder: { value: 0 }, uLevel: { value: LEVEL }, tCaus: { value: BLACK },
    uPlanar: { value: 0 }, uMirror: { value: 0 }, tPlanar: { value: BLACK }, uVPm: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() },
    tGrab: { value: BLACK }, tRip: { value: BLACK }, uFlick: { value: 1 }, uOne: { value: 1 }, uCausK: { value: 0.34 }, uCalm: { value: 1 }, uSpot: { value: new THREE.Vector4(0, 1.6, 6, 40) }, uDusk: { value: v3(1, 1, 1) },
  };
  const zoneU = {};
  Object.entries(ZONES).forEach(([k, z]) => {
    zoneU[k] = {
      tProbe: { value: BLACK }, uProbeS: { value: 1 }, uProbeC: { value: v3(...z.c) }, uBMin: { value: v3(...z.mn) }, uBMax: { value: v3(...z.mx) },
      tLM: { value: BLACK }, uLS: { value: v3(1, 1, 1) }, uVS: { value: 1 },
      uFire: { value: k === 'terrasse' ? v3(-0.9, 0.7, -28.6) : k === 'salon' ? v3(-6, 0.6, 8.7) : v3(0, -500, 0) },
    };
  });

  /* ---------- chargement ---------- */
  const texLoader = new THREE.TextureLoader();
  const aniso = Math.min(low ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  let done = 0, total = 1;
  const track = (p) => { total++; return p.then((r) => { done++; onProgress(done / total); return r; }); };
  const loadTex = (url, { srgb = false, wrap = true, mips = true, a = aniso } = {}) => track(texLoader.loadAsync(url).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = a;
    disposables.push(t);
    return t;
  }));
  const fetchBuf = (url) => track(fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.arrayBuffer(); }));

  /* ---------- matières ---------- */
  const lib = {};      // textures partagées par nom
  function uber(zone, name, m, { kind, joint = false, group = '' }) {
    const defines = {};
    const u = {
      ...G, ...zoneU[zone],
      uColor: { value: lin(m.c) }, uRough: { value: m.r ?? 0.6 }, uMetal: { value: m.m || 0 }, uScale: { value: m.s || 1 }, uEmit: { value: m.e || 0 },
      uSheen: { value: m.sheen ? lin(m.sheen) : v3() }, uNS: { value: name.startsWith('zellige') ? 0.55 : name === 'walnut' ? 0.5 : 0.8 }, uJoint: { value: new THREE.Vector2(...(JOINTS[name] || [1, 1])) },
      uHover: { value: 0 }, uLo: { value: v3(0.1, 0.1, 0.1) }, uHi: { value: v3(0.5, 0.45, 0.4) },
      tMap: { value: BLACK }, tNrm: { value: FLAT },
    };
    if (name === 'flame') u.uFlick = G.uFlick; else if (kind === 'emit') u.uFlick = G.uOne;
    if (kind === 'emit') defines.EMIT = 1;
    if (kind === 'lm') defines.LM = 1;
    if (kind === 'vc' || kind === 'cut') defines.VC = 1;
    if (m.map) { defines.MAP = 1; u.tMap.value = lib[m.map] || BLACK; }
    if (m.n && !m.cut) { defines.NMAP = 1; u.tNrm.value = lib[m.n] || FLAT; }
    if (m.map && (kind === 'emit' || m.cut)) defines.UV = 1;
    if (m.cut) defines.CUT = 1;
    if (m.two) defines.TWO = 1;
    if (GRAIN.has(name)) defines.GRAIN = 1;
    if (joint && JOINTS[name]) defines.JOINT = 1;
    if (kind === 'lm' && (name === 'limestone' || name === 'paving')) defines.FLOOR = 1;
    if (zone === 'pool') defines.POOL = 1;
    if (zone === 'hall' && kind !== 'emit') defines.HALLCAUS = 1;
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.UBER_VS, fragmentShader: S.UBER_FS, defines, uniforms: u,
      side: m.two ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: !!m.cut,
    });
    mat.name = `${zone}:${name}:${kind}${group}`;
    disposables.push(mat);
    return mat;
  }
  // objets animés du site : lumière simple (bas / haut) au lieu d'une lumière cuite
  function prop(zone, color, { rough = 0.4, metal = 0, lo = [0.1, 0.12, 0.3], hi = [0.7, 0.55, 0.42], emit = 0 } = {}) {
    const m = uber(zone, 'prop', { c: color, r: rough, m: metal, e: emit }, { kind: emit ? 'emit' : 'prop' });
    m.uniforms.uLo.value.set(...lo); m.uniforms.uHi.value.set(...hi);
    return m;
  }

  /* ---------- objets cliquables : un groupe par objet, articulé sur son point d'appui ---------- */
  const clickables = [];
  const groups = {};
  function clickable(key) {
    if (groups[key]) return groups[key];
    const root = new THREE.Group(); const p = PIVOT[key];
    if (p) root.position.set(...p);
    scene.add(root);
    const [station, sub] = key.split(':');
    const c = { root, station, sub: sub || null, mats: [], box: new THREE.Box3(), hover: 0 };
    c.setHover = (k) => { c.hover = k; c.mats.forEach((m) => { m.uniforms.uHover.value = k; }); };
    clickables.push(c); groups[key] = c;
    return c;
  }
  Object.keys(PIVOT).forEach(clickable);
  const pickBoxMat = new THREE.MeshBasicMaterial();
  function addPick(c, min, max, pad = 0.08) {     // volume invisible, plus facile à viser que l'objet
    const s = v3().subVectors(max, min).addScalar(pad * 2);
    const b = new THREE.Mesh(new THREE.BoxGeometry(s.x, s.y, s.z), pickBoxMat);
    b.visible = false; b.position.addVectors(min, max).multiplyScalar(0.5).sub(c.root.position);
    c.root.add(b);
  }

  /* ---------- zones cuites ---------- */
  const sign = [];      // l'enseigne de l'accueil : 0 = la promesse sur la poutre, 1 = MYLIZA, 2 = SWIM
  const lightSign = (k) => sign.forEach((m) => { m.u.value = m.e * k[m.part]; });
  const zoneRoot = {};
  Object.keys(ZONES).forEach((z) => { zoneRoot[z] = new THREE.Group(); scene.add(zoneRoot[z]); });
  function buildPart(p, bin, doc) {
    const [io, il] = p.a.i;
    const stream = (k, stride) => { const [o, l] = p.a[k]; const out = new Uint8Array(p.nv * stride); MeshoptDecoder.decodeVertexBuffer(out, p.nv, stride, new Uint8Array(bin, o, l)); return out; };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(stream('p', 8).buffer), 4, true));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(stream('n', 4).buffer), 4, true));
    if (p.a.l) g.setAttribute('uv1', new THREE.BufferAttribute(new Uint16Array(stream('l', 4).buffer), 2, true));
    if (p.a.c) g.setAttribute('color', new THREE.BufferAttribute(stream('c', 4), 4, true));
    if (p.a.u) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(stream('u', 4).buffer), 2, true));
    const wide = p.nv > 65535, ib = new Uint8Array(p.ni * (wide ? 4 : 2));
    MeshoptDecoder.decodeIndexBuffer(ib, p.ni, wide ? 4 : 2, new Uint8Array(bin, io, il));
    g.setIndex(new THREE.BufferAttribute(wide ? new Uint32Array(ib.buffer) : new Uint16Array(ib.buffer), 1));
    const s = v3(...p.size).divideScalar(p.ext);
    g.boundingSphere = new THREE.Sphere(s.clone().multiplyScalar(0.5), s.length() * 0.5);
    g.boundingBox = new THREE.Box3(v3(), s.clone());
    const mat = uber(p.z, p.m, doc.materials[p.m], { kind: p.k, joint: p.k === 'lm' && !p.g, group: p.g });
    const mesh = new THREE.Mesh(g, mat);
    mesh.scale.setScalar(p.ext); mesh.position.set(...p.min); mesh.name = `${p.z}/${p.m}/${p.g}`;
    if (p.g && groups[p.g]) {
      const c = groups[p.g]; mesh.position.sub(c.root.position); c.root.add(mesh); c.mats.push(mat);
      c.box.expandByPoint(v3(...p.min)); c.box.expandByPoint(v3(...p.min).add(v3(...p.size)));
    } else {
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); zoneRoot[p.z].add(mesh);
    }
    if (p.z === 'salon' && p.k === 'emit' && (p.m === 'opal' || (p.m === 'neon' && p.g === 'enseigne'))) sign.push({ u: mat.uniforms.uEmit, e: mat.uniforms.uEmit.value, part: p.m === 'neon' ? 2 : p.g ? 1 : 0 });
    disposables.push(g);
    return mesh;
  }
  async function loadZone(z, doc) {
    const info = doc.zones[z];
    const [bin, lm, probe] = await Promise.all([
      fetchBuf(`${BASE}${z}.bin`),
      loadTex(BASE + info.lm, { wrap: false, mips: false, a: 1 }),
      loadTex(`${BASE}probe_${z}.webp`, { wrap: false, mips: false, a: 1 }),
    ]);
    const Z = ZONES[z], u = zoneU[z];
    u.tLM.value = lm; u.uLS.value.set(...Z.tint).multiplyScalar(info.ls * Z.gain); u.uVS.value = info.vs * Z.gain; u.tProbe.value = probe; u.uProbeS.value = info.ps * Z.gain;
    doc.parts.filter((p) => p.z === z).forEach((p) => buildPart(p, bin, doc));
  }

  /* ---------- ciel de la terrasse ---------- */
  const skyU = { ...G, tMap: { value: BLACK }, uK: { value: 0.8 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.SKY_VS, fragmentShader: S.SKY_FS, uniforms: skyU, side: THREE.BackSide, depthWrite: false }));
  sky.position.set(0, 0, -28); sky.renderOrder = 1; scene.add(sky);

  /* ---------- eau ---------- */
  const RW = low ? 96 : 128, RH = low ? 192 : 256;
  const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
  let ripA = new THREE.WebGLRenderTarget(RW, RH, rtOpts), ripB = new THREE.WebGLRenderTarget(RW, RH, rtOpts);
  const drops = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0));
  const dropQueue = [];
  const waterGeo = new THREE.PlaneGeometry(7.5, 16, low ? 44 : 72, low ? 94 : 154); waterGeo.rotateX(-Math.PI / 2); waterGeo.translate(0, 0, -8);
  const waterU = { ...G, ...zoneU.hall, tWN: { value: FLAT }, tTile: { value: BLACK }, uAmp: { value: 0.085 }, uDol: { value: new THREE.Vector4(0, -1, 0, 0) } };
  const water = new THREE.Mesh(waterGeo, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.WATER_VS, fragmentShader: S.WATER_FS, uniforms: waterU, side: THREE.DoubleSide, transparent: true, depthWrite: true, blending: THREE.NoBlending }));
  water.renderOrder = 10; water.frustumCulled = false; scene.add(water);
  const foamDrops = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)), foamQueue = [];
  function foam(x, z, r = 0.3, power = 0.6) { if (foamQueue.length < 24) foamQueue.push([x, z, Math.max(0.1, r), power]); }
  function ripple(x, z, size = 1, power = 1) { if (dropQueue.length < 24) dropQueue.push([x, z, Math.max(0.09, size * 0.24), power * 0.012]); }

  /* ---------- les trois lanternes de verre (Sensation, Expression, Application) ---------- */
  const lanternGeo = { orb: new THREE.SphereGeometry(0.17, 40, 28), core: new THREE.SphereGeometry(0.060, 20, 14), ring: new THREE.TorusGeometry(0.125, 0.012, 10, 48), base: new THREE.CylinderGeometry(0.115, 0.09, 0.05, 40) };
  Object.values(lanternGeo).forEach((g) => disposables.push(g));
  const floaters = [];
  [['sensation', '#FF9A4E', -2.5, -7.2], ['expression', '#FFE2BC', 0, -7.7], ['application', '#7F8CFF', 2.5, -7.2]].forEach(([sub, col, x, z], i) => {
    PIVOT[`methode:${sub}`] = [x, LEVEL, z];
    const c = clickable(`methode:${sub}`);
    const glass = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, depthWrite: true, blending: THREE.NoBlending, uniforms: { ...G, ...zoneU.hall, uTint: { value: lin(col) }, uHover: { value: 0 } },
      vertexShader: S.SKY_VS.replace('p.xyww', 'p').replace('in vec3 position; out vec3 vW;', 'in vec3 position; in vec3 normal; out vec3 vW; out vec3 vN;').replace('vW = w.xyz;', 'vW = w.xyz; vN = mat3(modelMatrix) * normal;'),
      fragmentShader: `${S.CHUNK}
        uniform sampler2D tGrab, tProbe; uniform vec3 uTint, uBMin, uBMax, uProbeC; uniform float uProbeS, uHover, uMirror; uniform mat4 viewMatrix; in vec3 vW, vN; out vec4 o;
        void main() {
          if (uMirror > .5 && vW.y < .004) discard;
          vec3 N = normalize(vN), tc = uCam - vW; float dist = length(tc); vec3 V = tc / dist; float nv = clamp(dot(N, V), 0., 1.);
          vec2 r = vec2(textureSize(tGrab, 0)), sc = gl_FragCoord.xy / r; vec3 nb = mat3(viewMatrix) * N;
          vec3 bg = uMirror > .5 ? uTint * .2 : textureLod(tGrab, clamp(sc - nb.xy * vec2(r.y / r.x, 1.) * .12 / max(dist * .5, .6), .002, .998), 2.).rgb;
          float F = .04 + .96 * pow(1. - nv, 5.); vec3 env = pano(tProbe, boxProject(vW, reflect(-V, N), uBMin, uBMax, uProbeC), .05, uProbeS);
          vec3 c = bg * mix(vec3(1.), uTint, .55) * .75 + uTint * (.28 + 1.55 * pow(nv, 3.5)) * (1. + uHover * .7);
          c = mix(c, env, F) + uTint * pow(1. - nv, 2.2) * .55;
          if (uCam.y > uLevel && vW.y < uLevel) c = c * exp(-(uLevel - vW.y) * vec3(3., 1.6, .5)) * .8;
          if (uUnder > .5) c = waterFog(c, dist);
          o = vec4(c, 1.);
        }`,
    });
    const orb = new THREE.Mesh(lanternGeo.orb, glass); orb.position.y = 0.075; orb.renderOrder = 18;
    const core = new THREE.Mesh(lanternGeo.core, prop('hall', col, { emit: 9 })); core.position.y = 0.075;
    const brass = prop('hall', '#C9964E', { metal: 1, rough: 0.2, hi: [0.9, 0.7, 0.5], lo: [0.2, 0.25, 0.8] });
    const ring = new THREE.Mesh(lanternGeo.ring, brass); ring.rotation.x = Math.PI / 2; ring.position.y = -0.055;
    const base = new THREE.Mesh(lanternGeo.base, brass); base.position.y = -0.085;
    c.root.add(orb, core, ring, base); c.mats.push(glass, core.material);
    addPick(c, v3(x - 0.2, LEVEL - 0.1, z - 0.2), v3(x + 0.2, LEVEL + 0.28, z + 0.2), 0.1);
    floaters.push({ o: c.root, y: LEVEL, x, z, ph: i * 2.1, drift: 0.10 });
  });
  // la planche du premier cours, qui flotte près de l'échelle
  {
    const sh = new THREE.Shape(); sh.moveTo(-0.2, -0.28); sh.lineTo(0.2, -0.28); sh.lineTo(0.2, 0.1); sh.absarc(0, 0.1, 0.2, 0, Math.PI, false); sh.lineTo(-0.2, -0.28);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 24 }); g.rotateX(-Math.PI / 2); disposables.push(g);
    const kick = new THREE.Mesh(g, prop('hall', '#EFE4D4', { rough: 0.5, hi: [0.75, 0.68, 0.7], lo: [0.25, 0.32, 0.95] }));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.405, 0.004, 0.07), prop('hall', '#D4713D', { rough: 0.5, hi: [0.8, 0.7, 0.65] })); band.position.set(0, 0.039, 0.12);
    const k = new THREE.Group(); k.add(kick, band); k.position.set(-2.6, LEVEL, -4.35); k.rotation.y = 0.7; scene.add(k);
    floaters.push({ o: k, y: LEVEL - 0.002, x: -2.6, z: -4.35, ph: 4, drift: 0.16, yaw: 0.7 });
  }

  /* ---------- l'écran des messages de parents ---------- */
  const FONT = '-apple-system, "SF Pro Display", Inter, system-ui, sans-serif';
  const quotes = [];
  document.querySelectorAll('#avis .quotes figure').forEach((el) => {
    const q = el.querySelector('p, blockquote'), who = el.querySelector('footer, figcaption');
    if (q) quotes.push([q.textContent.replace(/[«»]/g, '').trim(), who ? who.textContent.trim() : '']);
  });
  let quoteIdx = 0;
  const scr = document.createElement('canvas'); scr.width = 1536; scr.height = 512;
  const sg = scr.getContext('2d');
  const scrTex = new THREE.CanvasTexture(scr); scrTex.colorSpace = THREE.SRGBColorSpace; scrTex.anisotropy = aniso;
  let markImg = null;
  function drawScreen() {
    const w = scr.width, h = scr.height; sg.globalAlpha = 1;
    const bg = sg.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#1A2199'); bg.addColorStop(0.6, '#12176B'); bg.addColorStop(1, '#0B0E45');
    sg.fillStyle = bg; sg.fillRect(0, 0, w, h);
    if (markImg) { sg.globalAlpha = 0.16; sg.drawImage(markImg, w - 500, 26, 460, 460); sg.globalAlpha = 1; }
    if (!quotes.length) { scrTex.needsUpdate = true; return; }
    const [text, who] = quotes[quoteIdx % quotes.length];
    sg.textBaseline = 'alphabetic'; sg.fillStyle = '#FFF6EC';
    let size = 100, lines;
    do {
      size -= 4; sg.font = `600 ${size}px "League Spartan", ${FONT}`; lines = [''];
      text.split(' ').forEach((wd) => { const l = lines[lines.length - 1], t = l ? `${l} ${wd}` : wd; if (sg.measureText(t).width > w - 220 && l) lines.push(wd); else lines[lines.length - 1] = t; });
    } while (lines.length > 3 && size > 44);
    const lh = size * 1.04; let y = h / 2 - ((lines.length - 1) * lh) / 2 + size * 0.1;
    lines.forEach((l) => { sg.fillText(l, 96, y); y += lh; });
    sg.fillStyle = '#FFB48A'; sg.font = `500 36px ${FONT}`; sg.fillText(who, 96, y + 4);
    scrTex.needsUpdate = true;
  }
  {
    const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.SCREEN_VS, fragmentShader: S.SCREEN_FS, uniforms: { ...G, tMap: { value: scrTex }, uK: { value: 1.15 } } });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(3.06, 1.02), m); s.position.set(0, 0, 0.082); groups.avis.root.add(s);
  }
  const screenTimer = setInterval(() => { quoteIdx++; drawScreen(); }, 8000);

  /* ---------- feu, lucioles de poussière, bulles, rais ---------- */
  const flamePlane = new THREE.PlaneGeometry(1, 1); flamePlane.translate(0, 0.5, 0); disposables.push(flamePlane);
  function flame(x, y, z, w, h, wide) {
    const m = new THREE.Mesh(flamePlane, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.FLAME_VS, fragmentShader: S.FLAME_FS, uniforms: { ...G, uWide: { value: wide } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.scale.set(w, h, 1); m.renderOrder = 30; m.frustumCulled = false; scene.add(m); return m;
  }
  const flames = [flame(-0.9, 0.36, -28.6, 1.25, 0.95, 1.5), flame(-6.12, 0.36, 8.7, 1.5, 0.55, 2.4)];
  function cloud(n, color, box, size, alpha) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n), a = new Float32Array(n);
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) p[i * 3 + c] = box[c] + Math.random() * (box[c + 3] - box[c]); s[i] = size * (0.5 + Math.random()); a[i] = alpha * (0.35 + Math.random() * 0.65); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('size', new THREE.BufferAttribute(s, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(a, 1));
    const m = new THREE.Points(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.POINTS_VS, fragmentShader: S.POINTS_FS, uniforms: { uPx: pxU, uTime: G.uTime, uColor: { value: v3(...color) } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    m.frustumCulled = false; m.renderOrder = 28; scene.add(m); disposables.push(g);
    return { m, p, a, g, box, seed: Array.from({ length: n }, () => Math.random() * TAU) };
  }
  const pxU = { value: 800 };
  const dust = [cloud(low ? 50 : 110, [1, 0.72, 0.45], [-6, 0.4, -18, 6, 6, 3], 0.018, 0.5), cloud(low ? 24 : 50, [1, 0.74, 0.48], [-5, 0.3, 4.5, 5, 3, 13], 0.012, 0.45)];
  const fireflies = cloud(low ? 18 : 34, [1, 0.62, 0.24], [-9, 0.3, -36, 9, 2.6, -23], 0.030, 1.4);
  const bubbles = cloud(low ? 50 : 110, [0.45, 0.62, 1.2], [-3.4, -1.55, -9.5, 2.5, LEVEL - 0.03, -1], 0.022, 0.9);
  bubbles.m.visible = false;
  const SPN = low ? 170 : 300;      // gouttes en l'air
  const spray = cloud(SPN, [0.75, 0.85, 1.25], [0, -90, 0, 0, -90, 0], 0.040, 0.0);
  const sprayV = new Float32Array(SPN * 3); let sprayI = 0;
  const TRN = low ? 60 : 120;       // bulles qu'il laisse derrière lui
  const trail = cloud(TRN, [0.42, 0.58, 1.15], [0, -90, 0, 0, -90, 0], 0.030, 0.0);
  const trailV = new Float32Array(TRN * 3); let trailI = 0;
  const rays = new THREE.Group(); scene.add(rays); rays.visible = false;
  {
    const g = new THREE.PlaneGeometry(6, 1.6); disposables.push(g);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.RAYS_VS, fragmentShader: S.RAYS_FS, uniforms: { ...G, uK: { value: 0.55 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide }));
      m.position.set(-1.6 + i * 0.35, -0.86, -2.2 - i * 0.95); m.rotation.set(0, 0.35, 0.14); m.renderOrder = 27; rays.add(m);
    }
  }
  // guirlandes de la terrasse
  const bulbs = [];
  {
    const wire = prop('terrasse', '#1A1410', { rough: 0.8, hi: [0.2, 0.15, 0.1], lo: [0.05, 0.04, 0.04] });
    const bulbG = new THREE.SphereGeometry(0.034, 14, 10); disposables.push(bulbG);
    [[-6.4, -22.4, 6.4, -25.0], [6.4, -25.0, -6.4, -28.0], [-6.4, -28.0, 6.4, -31.0], [6.4, -31.0, -6.4, -34.2]].forEach(([x0, z0, x1, z1], k) => {
      const pts = [];
      for (let i = 0; i <= 28; i++) { const q = i / 28, sag = Math.sin(((q * 2) % 1) * Math.PI) * 0.30; pts.push(v3(x0 + (x1 - x0) * q, 2.90 - sag, z0 + (z1 - z0) * q)); }
      const cv = new THREE.CatmullRomCurve3(pts); const t = new THREE.Mesh(new THREE.TubeGeometry(cv, 70, 0.006, 5), wire); scene.add(t); zoneRoot.terrasse.add(t); disposables.push(t.geometry);
      for (let i = 1; i < 16; i++) {
        const b = new THREE.Mesh(bulbG, prop('terrasse', '#FFC27A', { emit: 5 })); b.material.uniforms.uFlick = { value: 1 }; b.position.copy(cv.getPoint(i / 16)); b.position.y -= 0.05; zoneRoot.terrasse.add(b); bulbs.push({ u: b.material.uniforms.uFlick, ph: k * 3 + i * 1.7 });
      }
    });
  }

  /* ---------- dauphins de verre ---------- */
  const swimmers = [];
  function makeDolphin(scale) {
    const v3s = (n) => Array.from({ length: n }, () => v3());
    const swim = { uQ: { value: Array.from({ length: 9 }, () => new THREE.Vector4(0, 0, 0, 1)) }, uP: { value: v3s(9) }, uFin: { value: new THREE.Vector2() }, uTip: { value: 0 } };
    const u = { ...G, ...zoneU.hall, ...swim, uAmb: { value: v3(0.10, 0.12, 0.42) }, uGlassLod: { value: 1.4 } };
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.DOLPHIN_VS, fragmentShader: S.DOLPHIN_FS, uniforms: u, transparent: true, depthWrite: true, blending: THREE.NoBlending });
    const subMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.DOLPHIN_VS, fragmentShader: S.DOLPHIN_SUB_FS, uniforms: u, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }); // l'alpha garde sa trace : l'eau saura où il est
    const shU = { uS: { value: v3s(9) }, uSoft: { value: new THREE.Vector2(0.2, 0.4) } };
    const shMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; out vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: S.SHADOW_FS, uniforms: shU, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
    disposables.push(mat, subMat, shMat);
    const root = new THREE.Group(); root.scale.setScalar(scale); scene.add(root);
    const shG = new THREE.PlaneGeometry(3.2, 3.2); shG.rotateX(-Math.PI / 2); disposables.push(shG);
    const shadow = new THREE.Mesh(shG, shMat); shadow.position.y = -1.57; shadow.renderOrder = 2; scene.add(shadow);
    // volume à viser : plus généreux que le corps, il suit le buste
    const pick = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), pickBoxMat); pick.scale.set(1.08, 0.62, 0.5); pick.visible = false; root.add(pick); disposables.push(pick.geometry);
    const d = { root, scale, swim, mat, subMat, shadow, shU, pick, mesh: null, sub: null, eyes: [], eyeAt: [] }; swimmers.push(d);
    return d;
  }
  const dolphin = makeDolphin(1.5);
  const loadDolphin = fetchBuf('assets/models/dolphin.bin').then((buf) => {
    const dv = new DataView(buf), nv = dv.getUint32(4, true), ni = dv.getUint32(8, true), k = dv.getFloat32(12, true);
    const g = new THREE.BufferGeometry(); let o = 16;
    const i16 = new Int16Array(buf, o, nv * 3); o += nv * 6; const n8 = new Int8Array(buf, o, nv * 4); o += nv * 4;
    const pos = new Float32Array(nv * 3), ao = new Float32Array(nv), nr = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { for (let c = 0; c < 3; c++) { pos[i * 3 + c] = (i16[i * 3 + c] / 32767) * k; nr[i * 3 + c] = n8[i * 4 + c] / 127; } ao[i] = n8[i * 4 + 3] > 0 ? n8[i * 4 + 3] / 127 : 1; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(o, o + ni * 2)), 1)); g.boundingSphere = new THREE.Sphere(v3(), 0.95); disposables.push(g);
    const eyeG = new THREE.SphereGeometry(0.0115, 20, 14); disposables.push(eyeG);
    swimmers.forEach((d) => {
      [d.mat, d.subMat].forEach((m) => { m.defines.AO = 1; m.needsUpdate = true; });
      d.mesh = new THREE.Mesh(g, d.mat); d.mesh.renderOrder = 20; d.mesh.raycast = () => {}; d.root.add(d.mesh);
      d.sub = new THREE.Mesh(g, d.subMat); d.sub.renderOrder = 3; d.sub.raycast = () => {}; d.root.add(d.sub);
      [-1, 1].forEach((s) => { const m = new THREE.Mesh(eyeG, prop('hall', '#05071C', { rough: 0.05, lo: [0.1, 0.1, 0.3], hi: [0.4, 0.4, 0.6] })); m.scale.set(1.2, 0.86, 0.62); m.renderOrder = 21; m.material.transparent = true; m.raycast = () => {}; d.root.add(m); d.eyes.push(m); d.eyeAt.push({ p: v3(EYE[0], EYE[1], EYE[2] * s), yaw: -0.32 * s }); });
    });
  });
  const EYE = [0.3235, -0.0375, 0.0535];

  /* ---------- capture de l'image opaque (réfraction de l'eau et du verre) ---------- */
  let rtMain = null, rtGrab = null, rtPlanar = null, bloom = [];
  const grabber = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; void main() { gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'precision lowp float; out vec4 o; void main() { o = vec4(0.); }', transparent: true, depthWrite: false, depthTest: false }));
  grabber.frustumCulled = false; grabber.renderOrder = 5; scene.add(grabber);
  grabber.onBeforeRender = () => {
    if (renderer.getRenderTarget() !== rtMain) return;
    const gl = renderer.getContext(), a = renderer.properties.get(rtMain), b = renderer.properties.get(rtGrab);
    const src = a.__webglMultisampledFramebuffer || a.__webglFramebuffer;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.__webglFramebuffer);
    gl.blitFramebuffer(0, 0, rtMain.width, rtMain.height, 0, 0, rtMain.width, rtMain.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, src);
    renderer.state.activeTexture(gl.TEXTURE0 + renderer.capabilities.maxTextures - 1);
    renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(rtGrab.texture).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    renderer.state.unbindTexture();
  };

  /* ---------- passes plein écran ---------- */
  const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const fsScene = new THREE.Scene(), fsCam = new THREE.Camera(), fsMesh = new THREE.Mesh(tri); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
  const pass = (frag, uniforms) => { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.QUAD_VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); disposables.push(m); return m; };
  const ripM = pass(S.RIPPLE_FS, { tSrc: { value: null }, uDrop: { value: drops }, uFoam: { value: foamDrops } });
  const downM = pass(S.DOWN_FS, { tSrc: { value: null }, uFirst: { value: 0 } });
  const upM = pass(S.UP_FS, { tSrc: { value: null }, tAdd: { value: null }, uMix: { value: 0.85 } });
  const finalM = pass(S.FINAL_FS, { tSrc: { value: null }, tBloom: { value: null }, uTime: G.uTime, uUnder: G.uUnder, uExpo: { value: 1.0 }, uBloom: { value: 0.16 }, uFade: { value: 1 }, uSoft: { value: 0 }, uAspect: { value: 1 } });
  function draw(m, target) { fsMesh.material = m; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }

  const size = new THREE.Vector2();
  function resize() {
    renderer.getDrawingBufferSize(size); const w = Math.max(2, size.x), h = Math.max(2, size.y);
    [rtMain, rtGrab, rtPlanar, ...bloom.flat()].forEach((t) => t?.dispose());
    const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    rtMain = new THREE.WebGLRenderTarget(w, h, { ...hdr, samples: low ? 2 : 4 });
    rtGrab = new THREE.WebGLRenderTarget(w, h, { ...hdr, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    const ps = low ? 0.42 : 0.6;
    rtPlanar = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w * ps)), Math.max(2, Math.round(h * ps)), { ...hdr, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    bloom = []; let bw = w, bh = h;
    for (let i = 0; i < (low ? 5 : 6); i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); const o = { ...hdr, depthBuffer: false }; bloom.push([new THREE.WebGLRenderTarget(bw, bh, o), new THREE.WebGLRenderTarget(bw, bh, o)]); }
    renderer.initRenderTarget(rtMain); renderer.initRenderTarget(rtGrab); renderer.initRenderTarget(rtPlanar);
    G.tGrab.value = rtGrab.texture; finalM.uniforms.uAspect.value = w / h; pxU.value = h;
  }

  /* ---------- reflet plan : le lieu vu depuis sous le sol ---------- */
  const mirror = new THREE.PerspectiveCamera(); mirror.matrixAutoUpdate = false; mirror.matrixWorldAutoUpdate = false;
  function renderPlanar(camera) {
    const e = camera.matrixWorld.elements, m = mirror.matrixWorld.elements;
    // axe droit inversé : le repère reste direct, l'image est retournée puis relue avec sa propre matrice
    m[0] = -e[0]; m[1] = e[1]; m[2] = -e[2]; m[3] = 0; m[4] = e[4]; m[5] = -e[5]; m[6] = e[6]; m[7] = 0; m[8] = e[8]; m[9] = -e[9]; m[10] = e[10]; m[11] = 0; m[12] = e[12]; m[13] = -e[13]; m[14] = e[14]; m[15] = 1;
    mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
    mirror.projectionMatrix.copy(camera.projectionMatrix); mirror.projectionMatrix.elements[8] *= -1; mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    G.uVPm.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
    const hide = [water, zoneRoot.pool, grabber, rays, bubbles.m, spray.m, trail.m, dolphin.shadow]; if (dolphin.sub) hide.push(dolphin.sub); const was = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    G.uMirror.value = 1; G.uPlanar.value = 0; G.tPlanar.value = BLACK; G.uCam.value.setFromMatrixPosition(mirror.matrixWorld);
    renderer.setRenderTarget(rtPlanar); renderer.render(scene, mirror);
    hide.forEach((o, i) => { o.visible = was[i]; });
    G.uMirror.value = 0; G.uPlanar.value = 1; G.tPlanar.value = rtPlanar.texture;
  }

  /* ---------- mise à jour ---------- */
  const tmp = v3(), fwd = v3();
  let simT = 0, dropT = 2;
  function update(t, dt, camera) {
    G.uTime.value = t; tmp.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(fwd);
    const cy = tmp.y, cz = tmp.z; state.underwater = cy < LEVEL && Math.abs(tmp.x) < 3.75 && cz < 0 && cz > -16; G.uUnder.value = state.underwater ? 1 : 0;
    G.uFlick.value = 1 + (Math.sin(t * 7.3) * 0.5 + Math.sin(t * 11.9 + 1) * 0.3 + Math.sin(t * 3.1) * 0.6) * 0.07;
    // on n'affiche que les pièces utiles à la vue
    const inHall = cz < 3.4 && cz > -20.1;
    zoneRoot.salon.visible = cz > 3.0 || (inHall && fwd.z > -0.2);
    groups.enseigne.root.visible = cz > 4.4 || fwd.z < 0;      // vue du bassin, on la lirait à l'envers
    zoneRoot.terrasse.visible = cz < -20 || (fwd.z < 0.15 && cz < 14); zoneRoot.hall.visible = cz > -20.1 || fwd.z > -0.3; zoneRoot.pool.visible = zoneRoot.hall.visible;
    sky.visible = zoneRoot.terrasse.visible; water.visible = zoneRoot.hall.visible;
    flames[0].visible = zoneRoot.terrasse.visible; flames[1].visible = zoneRoot.salon.visible; fireflies.m.visible = cz < -18; dust[0].m.visible = zoneRoot.hall.visible && !state.underwater; dust[1].m.visible = zoneRoot.salon.visible && cz > 3;
    rays.visible = bubbles.m.visible = state.underwater;
    floaters.forEach((f) => {
      const s = Math.sin(t * 0.7 + f.ph), c = Math.cos(t * 0.53 + f.ph * 1.3);
      f.o.position.set(f.x + c * f.drift, f.y + Math.sin(t * 1.1 + f.ph) * 0.012, f.z + s * f.drift); f.o.rotation.set(s * 0.045, (f.yaw || 0) + c * 0.25, c * 0.045);
    });
    bulbs.forEach((b) => { b.u.value = 0.86 + 0.14 * Math.sin(t * (0.6 + (b.ph % 1) * 0.5) + b.ph) + (Math.sin(t * 0.31 + b.ph * 5) > 0.985 ? -0.3 : 0); });
    const drift = (c, sp, amp, wrap) => {
      if (!c.m.visible) return;
      for (let i = 0; i < c.seed.length; i++) { const s = c.seed[i]; c.p[i * 3] += Math.sin(t * 0.3 + s * 3) * amp * dt; c.p[i * 3 + 1] += (sp * (0.6 + 0.4 * Math.sin(s * 5)) + Math.sin(t * 0.5 + s) * amp * 0.4) * dt; c.p[i * 3 + 2] += Math.cos(t * 0.24 + s * 2) * amp * dt; if (c.p[i * 3 + 1] > c.box[4]) c.p[i * 3 + 1] = wrap; }
      c.g.attributes.position.needsUpdate = true;
    };
    drift(dust[0], 0.03, 0.05, 0.4); drift(dust[1], 0.015, 0.03, 0.3); drift(bubbles, 0.16, 0.03, -1.55);
    if (fireflies.m.visible) { drift(fireflies, 0.02, 0.16, 0.3); for (let i = 0; i < fireflies.seed.length; i++) fireflies.a[i] = Math.pow(Math.max(0, Math.sin(t * 0.7 + fireflies.seed[i] * 4)), 3) * 1.6; fireflies.g.attributes.alpha.needsUpdate = true; }
    let live = false;
    for (let i = 0; i < SPN; i++) if (spray.a[i] > 0) { live = true; sprayV[i * 3 + 1] -= 6.6 * dt; for (let c = 0; c < 3; c++) spray.p[i * 3 + c] += sprayV[i * 3 + c] * dt; spray.a[i] -= dt * 0.9; if (spray.p[i * 3 + 1] < LEVEL) { spray.a[i] = 0; if (i % 9 === 0) ripple(spray.p[i * 3], spray.p[i * 3 + 2], 0.4, 0.3); } }
    if (live || spray.m.visible) { spray.g.attributes.position.needsUpdate = true; spray.g.attributes.alpha.needsUpdate = true; } spray.m.visible = live;
    live = false;
    for (let i = 0; i < TRN; i++) if (trail.a[i] > 0) { live = true; const k = Math.exp(-2.6 * dt); trailV[i * 3] *= k; trailV[i * 3 + 2] *= k; trailV[i * 3 + 1] += (0.42 - trailV[i * 3 + 1]) * (1 - k); for (let c = 0; c < 3; c++) trail.p[i * 3 + c] += trailV[i * 3 + c] * dt; trail.p[i * 3] += Math.sin(t * 5 + i) * 0.05 * dt; trail.a[i] -= dt * 0.34; if (trail.p[i * 3 + 1] > LEVEL - 0.02) trail.a[i] = 0; }
    if (live || trail.m.visible) { trail.g.attributes.position.needsUpdate = true; trail.g.attributes.alpha.needsUpdate = true; } trail.m.visible = live;
    trail.m.renderOrder = state.underwater ? 28 : 4;   // vues d'en haut, elles passent dans l'eau
    swimmers.forEach((d) => { if (d.sub) d.sub.visible = d.shadow.visible = zoneRoot.pool.visible; if (d.sub && state.underwater) d.sub.visible = false; });
    { const p = dolphin.root.position; waterU.uDol.value.set(p.x, Math.min(p.y, LEVEL - 0.05), p.z, dolphin.sub && dolphin.sub.visible ? 1 : 0); }
    // une goutte de temps en temps : l'eau n'est jamais tout à fait immobile
    dropT -= dt; if (dropT < 0) { dropT = 1.6 + Math.random() * 2.6; ripple(-3 + Math.random() * 6, -1 - Math.random() * 13, 0.7, 0.45); }
    if (!water.visible) { dropQueue.length = foamQueue.length = 0; return; }
    simT = Math.min(simT + dt, 0.05);
    while (simT >= 1 / 60) {
      simT -= 1 / 60;
      for (let i = 0; i < 6; i++) { const d = dropQueue.shift(); if (d) drops[i].set(...d); else drops[i].set(0, 0, 1, 0); }
      for (let i = 0; i < 4; i++) { const d = foamQueue.shift(); if (d) foamDrops[i].set(...d); else foamDrops[i].set(0, 0, 1, 0); }
      ripM.uniforms.tSrc.value = ripA.texture; draw(ripM, ripB); [ripA, ripB] = [ripB, ripA];
    }
    G.tRip.value = ripA.texture;
  }
  // une goutte lancée en l'air ; une bulle lâchée sous l'eau
  function drop(x, y, z, vx, vy, vz, a = 0.8) { const i = sprayI; sprayI = (sprayI + 1) % SPN; spray.p.set([x, y, z], i * 3); sprayV.set([vx, vy, vz], i * 3); spray.a[i] = a; }
  function bubble(x, y, z, vx = 0, vy = 0, vz = 0, a = 0.8) { const i = trailI; trailI = (trailI + 1) % TRN; trail.p.set([x, y, z], i * 3); trailV.set([vx, vy, vz], i * 3); trail.a[i] = a; }
  // gerbe : une couronne qui s'ouvre, emportée par l'élan (dx, dz)
  function splash(x, z, n = 30, power = 1, dx = 0, dz = 0) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU, sp = (0.25 + Math.random() * 0.95) * power, up = (0.7 + Math.random() * 1.9) * power, r = 0.08 + Math.random() * 0.14 * power;
      drop(x + Math.cos(a) * r, LEVEL + 0.02, z + Math.sin(a) * r, Math.cos(a) * sp + dx * (0.2 + Math.random() * 0.5), up, Math.sin(a) * sp + dz * (0.2 + Math.random() * 0.5), 0.5 + Math.random() * 0.45);
    }
    ripple(x, z, 1.6 * power, 4.2 * power); ripple(x + 0.1, z - 0.1, 0.9 * power, -2.8 * power);
    foam(x, z, 0.18 + 0.26 * power, 0.75 * power);
  }

  function render(camera) {
    if (!rtMain) resize();
    const planar = state.planar && !state.underwater;
    if (planar) renderPlanar(camera); else { G.uPlanar.value = 0; G.tPlanar.value = BLACK; }
    G.uCam.value.setFromMatrixPosition(camera.matrixWorld); G.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.setRenderTarget(rtMain); renderer.render(scene, camera);
    let src = rtMain.texture;
    bloom.forEach(([a], i) => { downM.uniforms.tSrc.value = src; downM.uniforms.uFirst.value = i === 0 ? 1 : 0; draw(downM, a); src = a.texture; });
    for (let i = bloom.length - 2; i >= 0; i--) { upM.uniforms.tSrc.value = src; upM.uniforms.tAdd.value = bloom[i][0].texture; draw(upM, bloom[i][1]); src = bloom[i][1].texture; }
    finalM.uniforms.tSrc.value = rtMain.texture; finalM.uniforms.tBloom.value = src; draw(finalM, null);
  }

  /* ---------- séquence de chargement ---------- */
  const ready = (async () => {
    renderer.setClearColor(0x050409, 1);
    const names = ['travertine', 'limestone', 'walnut', 'zellige', 'onyx', 'foliage'], nrm = ['travertine-n', 'limestone-n', 'walnut-n', 'zellige-n', 'boucle-n'];
    const doc = await track(fetch(`${BASE}world.json`).then((r) => { if (!r.ok) throw new Error('world.json'); return r.json(); }));
    await Promise.all([
      ...names.map((n) => loadTex(`${TEX}${n}.webp`, { srgb: true, wrap: n !== 'foliage' && n !== 'onyx' }).then((t) => { lib[n] = t; })),
      ...nrm.map((n) => loadTex(`${TEX}${n}.webp`).then((t) => { lib[n] = t; })),
      loadTex(`${TEX}caustics.webp`).then((t) => { G.tCaus.value = t; }),
      loadTex(`${TEX}sky.webp`, { srgb: true, wrap: false }).then((t) => { skyU.tMap.value = t; }),
      loadTex('assets/img/water-normal.webp').then((t) => { waterU.tWN.value = t; }),
    ]);
    waterU.tTile.value = lib.zellige;
    await Promise.all([loadDolphin, ...['salon', 'hall', 'pool', 'terrasse'].map((z) => loadZone(z, doc))]);
    clickables.forEach((c) => { if (!c.box.isEmpty()) addPick(c, c.box.min, c.box.max); });
    const img = new Image(); img.src = 'assets/img/logo-mark.svg';
    await Promise.all([img.decode().then(() => { markImg = img; }).catch(() => {}), document.fonts ? document.fonts.ready : null]);
    drawScreen();
  })();

  const anchors = {
    accueil: v3(0, 0.02, 1.9),
    nageurs: v3(0, 1.3, 0.6), 'nageurs:aquababy': v3(2.5, 0.98, 0.6), 'nageurs:enfants': v3(0, 0.98, 0.6), 'nageurs:adultes': v3(-2.5, 0.98, 0.6),
    methode: v3(0, 0.95, -7.7), 'methode:sensation': v3(-2.5, 0.42, -7.2), 'methode:expression': v3(0, 0.42, -7.7), 'methode:application': v3(2.5, 0.42, -7.2),
    coach: v3(5, 2.6, -7.6), 'premier-cours': v3(-3.62, 1.12, -3.3), tarifs: v3(5, 0.98, -12.2), avis: v3(-4.4, 2.52, -19.86), faq: v3(4.7, 2.3, -19.9),
  };

  // prépare tous les programmes avant la première image, pour éviter les à-coups pendant la visite
  async function compile(camera) {
    if (!rtMain) resize();
    Object.values(zoneRoot).forEach((z) => { z.visible = true; });
    renderer.setRenderTarget(rtMain);
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
  }

  return {
    scene, update, render, resize, ready, compile, clickables, anchors, lightSign, signRoot: groups.enseigne.root, dolphin, splash, ripple, foam, drop, bubble, floaters, state, swimmers, uniforms: { G, final: finalM.uniforms, water: waterU },
    setLowFx: (on) => { state.planar = !on; low = on || low; resize(); },
    stop: () => { clearInterval(screenTimer); [rtMain, rtGrab, rtPlanar, ripA, ripB, ...bloom.flat()].forEach((t) => t?.dispose()); disposables.forEach((d) => d.dispose()); },
  };
}
