/* ==================================================================
   MyLizaSwim — le dauphin
   Un nageur, pas une animation en boucle : il a une vitesse, un élan,
   un rayon de virage. Sous l'eau il pousse avec la caudale puis se
   laisse glisser ; en l'air, seule la pesanteur décide.

   corps    9 vertèbres. Le buste décide, l'arrière suit le chemin déjà
            parcouru : le dos se courbe dans les virages, s'arque dans
            les sauts, et l'onde de nage court jusqu'à la caudale.
   conduite nager vers un point, longer une ligne d'élan, sauter,
            plonger, se poser, se dresser hors de l'eau.
   humeur   une suite d'envies, choisies selon ce que le visiteur voit.
================================================================== */
import * as THREE from 'three';

const TAU = Math.PI * 2, N = 9, REF = 3, DL = 0.125;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * k * (k * (k * 6 - 15) + 10);
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const wrap = (a) => ((a % TAU) + TAU + Math.PI) % TAU - Math.PI;
const rnd = (a, b) => a + Math.random() * (b - a);

const POOL = { x: 3.05, z0: -15.1, z1: -0.9, deep: -1.12 };          // là où le buste peut aller
const BEAT = [-0.10, -0.06, 0, 0.02, 0.12, 0.30, 0.58, 0.92, 1.2];     // amplitude de l'onde, vertèbre par vertèbre
const GIRTH = [0.02, 0.055, 0.092, 0.10, 0.09, 0.065, 0.04, 0.028, 0.095];
const G_AIR = 6.4;                                                     // un peu moins que la vraie : le saut prend son temps
const LEAP_PITCH = 0.94, LEAP_V = 3.25;

export function createSwimmer(d, env) {
  const { level } = env, SC = d.scale, DM = DL * SC;
  const pos = new THREE.Vector3(0, level - 0.17, -4), vel = new THREE.Vector3();
  const ny = new Float64Array(N), np = new Float64Array(N), nr = new Float64Array(N);
  const s = {
    mode: 'rest', time: 0, yaw: 0, pitch: 0.1, roll: 0, spin: 0, u: 0, wy: 0, wp: 0, phase: 0, amp: 0.05, om: 2.4, hy: 0, hp: 0, gy: 0, gp: 0, k0: 1.3, fl: 0, fr: 0,
    leap: null, lastLeap: -99, lastBlow: 0, t: 0, twirl: null, kick: 0, wake: 0, leaps: 0, tries: 0,
  };
  let plan = [], wp = null, home = { x: 0, z: -4, under: false }, view = null, side = 1, exhale = 3, wet = 0, ring = 0;
  const anchor = { x: 0, z: -4 };
  const q = Array.from({ length: N }, () => new THREE.Quaternion()), fw = Array.from({ length: N }, () => new THREE.Vector3());
  const node = Array.from({ length: N }, () => new THREE.Vector3());   // vertèbres, en mètres
  const above = new Array(N).fill(false);
  const e = new THREE.Euler(0, 0, 0, 'YZX'), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), pr = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

  /* ---------- ce que voit le visiteur ---------- */
  function seen(x, y, z, pad = 0) {
    if (!view || !view.cam) return 1;
    pr.set(x, y, z).applyMatrix4(view.cam.matrixWorldInverse); const far = -pr.z;
    if (far < 0.9) return 0;
    pr.applyMatrix4(view.cam.projectionMatrix);
    return Math.abs(pr.x) < 0.88 - pad && pr.y < 0.86 && pr.y > view.low(pr.x) ? 1 / (1 + Math.max(0, far - 3.5) * 0.22) : 0;
  }
  const inside = (x, z, m = 0) => Math.abs(x) < POOL.x - m && z > POOL.z0 + m && z < POOL.z1 - m;
  // les lanternes et la planche flottent : on ne saute pas dessus
  function clear(x0, z0, x1, z1, r) {
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
    return env.floaters.every((f) => { const k = clamp(((f.x - x0) * dx + (f.z - z0) * dz) / l2, 0, 1); return Math.hypot(f.x - x0 - dx * k, f.z - z0 - dz * k) > r; });
  }
  function spot(y0, y1, near = 1.5, far = 6) {
    let best = null, bs = -1e9;
    for (let i = 0; i < 30; i++) {
      const x = rnd(-POOL.x + 0.25, POOL.x - 0.25), z = rnd(POOL.z0 + 0.3, POOL.z1 - 0.3), y = rnd(y0, y1), l = Math.hypot(x - pos.x, z - pos.z);
      let sc = seen(x, y, z) * 3 + Math.random() - Math.max(0, near - l) * 1.6 - Math.max(0, l - far) * 0.5;
      if (home.under) { const c = view && view.cam ? Math.hypot(x - view.cam.position.x, z - view.cam.position.z) : 3; sc -= Math.max(0, 2.1 - c) * 6 + Math.max(0, c - 4.2) * 1.5; }
      if (y > level - 0.4 && !clear(x, z, x, z, 0.75)) sc -= 3;
      if (sc > bs) { bs = sc; best = { x, y, z }; }
    }
    return best;
  }
  const waterInView = () => { let k = 0; for (let i = 0; i < 90; i++) if (seen(rnd(-3.1, 3.1), level, rnd(-15.2, -0.8))) k++; return k / 90; };
  // une ligne d'élan : assez de place pour prendre de la vitesse, sauter et replonger
  const camGap = (x0, z0, x1, z1) => {
    if (!view || !view.cam) return 9; const p = view.cam.position, dx = x1 - x0, dz = z1 - z0, k = clamp(((p.x - x0) * dx + (p.z - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(p.x - x0 - dx * k, p.z - z0 - dz * k);
  };
  function findLeap(quick) {
    let best = null, bs = -1e9; const range = (LEAP_V * LEAP_V * Math.sin(2 * LEAP_PITCH)) / G_AIR + 0.5, run = quick ? 2.0 : 2.7;
    for (let i = 0; i < (quick ? 60 : 240); i++) {
      const a = quick ? s.yaw + rnd(-0.9, 0.9) : Math.random() * TAU, cx = Math.cos(a), cz = -Math.sin(a);
      let ex, ez;
      if (quick) { const r = rnd(2.0, 2.7); ex = pos.x + cx * r; ez = pos.z + cz * r; } else { ex = rnd(-POOL.x, POOL.x); ez = rnd(POOL.z0, POOL.z1); }
      const lx = ex + cx * range, lz = ez + cz * range, ax = ex - cx * run, az = ez - cz * run;
      if (!inside(ex, ez) || !inside(lx, lz, 0.25) || !inside(lx + cx * 0.7, lz + cz * 0.7) || (!quick && !inside(ax, az)) || !clear(ex - cx * 0.4, ez - cz * 0.4, lx, lz, 0.55)) continue;
      const v = seen((ex + lx) / 2, level + 0.45, (ez + lz) / 2, 0.12) * (seen(ex, level, ez) || seen(lx, level, lz) ? 1 : 0); if (!v || camGap(ex, ez, lx, lz) < 1.9) continue;
      let lat = 0; if (view && view.cam) { const m = view.cam.matrixWorldInverse.elements; lat = Math.abs(cx * m[0] + cz * m[8]); }
      const sc = v * 2.4 + lat * 1.3 - Math.abs(wrap(a - s.yaw)) * (quick ? 0.7 : 0.25) - Math.hypot(ax - pos.x, az - pos.z) * (quick ? 0 : 0.22) + Math.random() * 0.4;
      if (sc > bs) { bs = sc; best = { a, cx, cz, ex, ez, ax, az, range }; }
    }
    return best;
  }

  /* ---------- les envies ---------- */
  function compose() {
    const v = view || {};
    if (v.still) { plan = [{ k: 'rest', for: 1e9 }]; return; }
    if (home.under) {
      // tout près du visiteur : il passe, revient, s'arrête pour le regarder
      plan = [{ k: 'swim', p: spot(-1.0, -0.55, 1.1, 2.4), u: 0.95 }];
      if (Math.random() < 0.5) plan.push({ k: 'twirl' });
      if (Math.random() < 0.35) plan.push({ k: 'swim', p: spot(-0.95, -0.55, 1.1, 2.2), u: 0.9 });
      plan.push(Math.random() < 0.5 ? { k: 'visit' } : { k: 'home', u: 0.8 }, { k: 'rest', for: rnd(4, 6.5) });
      return;
    }
    const share = waterInView(), calm = v.calm || share < 0.015;
    if (calm) { plan = [{ k: 'swim', p: spot(-0.9, -0.55), u: 0.8 }, { k: 'swim', p: spot(level - 0.16, level - 0.14), u: 0.7 }, { k: 'home', u: 0.8 }, { k: 'rest', for: rnd(4, 7) }]; return; }
    if (share < 0.24) {      // peu d'eau à l'image : il reste par là, au ralenti
      plan = [{ k: 'swim', p: spot(-0.8, -0.55, 1, 2.4), u: 1 }, { k: 'swim', p: spot(level - 0.17, level - 0.13, 0.8, 2.2), u: 0.9 }];
      if (s.t - s.lastLeap > 12) plan.push({ k: 'leap', spin: 0 });
      plan.push({ k: 'home', u: 0.9 }, Math.random() < 0.4 ? { k: 'hop' } : { k: 'rest', for: rnd(4, 6) }); return;
    }
    plan = [{ k: 'swim', p: spot(-0.85, -0.6, 2), u: 1.35 }];
    if (Math.random() < 0.6) plan.push({ k: 'swim', p: spot(level - 0.17, level - 0.13, 1.6), u: 1.15 });   // il affleure, souffle, replonge
    if (Math.random() < 0.3) plan.push({ k: 'twirl' });
    if (s.t - s.lastLeap > 10) plan.push({ k: 'leap', spin: Math.random() < 0.25 ? 1 : 0 });
    plan.push({ k: 'swim', p: spot(-0.8, -0.5, 1.8), u: 1.2 }, { k: 'home', u: 1.2 });
    plan.push(Math.random() < 0.4 ? { k: 'hop' } : { k: 'rest', for: rnd(2.4, 4.2) });
  }
  function next() {
    if (!plan.length) compose();
    const a = plan.shift(); s.time = 0; wp = null; s.leap = null;
    if (a.k === 'swim') { s.mode = 'swim'; wp = { ...a.p, u: a.u, r: a.r || 0.5 }; }
    else if (a.k === 'home') { s.mode = 'swim'; wp = { x: home.x, z: home.z, y: home.under ? -0.72 : level - 0.3, u: a.u, r: 0.55 }; }
    else if (a.k === 'visit') {       // il vient voir de près, puis fait demi-tour
      s.mode = 'swim'; const c = view && view.cam; if (!c) { next(); return; }
      c.getWorldDirection(va); wp = { x: clamp(c.position.x + va.x * 2.2, -2.9, 2.9), y: c.position.y - 0.12, z: clamp(c.position.z + va.z * 2.2, POOL.z0, POOL.z1), u: 0.9, r: 0.45 };
    } else if (a.k === 'twirl') { s.twirl = { t: 0, dir: Math.random() < 0.5 ? -1 : 1 }; next(); }
    else if (a.k === 'leap') {
      let L = findLeap(a.now);
      if (!L && a.now) L = findLeap(false);
      if (!L) { if (a.now && !s.twirl) s.twirl = { t: 0, dir: 1 }; next(); return; }
      L.spin = a.spin || 0; L.now = a.now; L.go = a.now ? 2.7 : 1.7; s.leap = L; s.mode = 'line';
      const far = Math.hypot(L.ax - pos.x, L.az - pos.z);
      L.stage = ((L.ex - pos.x) * L.cx + (L.ez - pos.z) * L.cz) > 1.7 && Math.abs(wrap(L.a - s.yaw)) < 1 ? 1 : (far < 0.5 ? 1 : 0);
      if (a.now && !L.stage && !s.twirl) s.twirl = { t: 0, dir: 1 };      // l'élan sera long : il vrille tout de suite, on sait qu'il a senti la main
    } else {      // il se pose là où son élan le mène, sans reculer vers sa place
      s.mode = a.k === 'hop' ? 'hop' : 'rest'; s.hold = a.for; side = facing();
      const far = Math.hypot(home.x - pos.x, home.z - pos.z) > 0.6; anchor.x = far ? clamp(pos.x + vel.x * 0.4, -POOL.x, POOL.x) : home.x; anchor.z = far ? clamp(pos.z + vel.z * 0.4, POOL.z0, POOL.z1) : home.z;
    }
  }
  const yawTo = (p) => Math.atan2(-(p.z - pos.z), p.x - pos.x);
  const toCam = () => (view && view.cam ? yawTo(view.cam.position) : s.yaw);
  const facing = () => (wrap(s.yaw - toCam()) < 0 ? -1 : 1);           // il se présente de trois quarts, du côté le plus proche

  /* ---------- la conduite ---------- */
  const ctl = { yaw: 0, pitch: 0, u: 0, wmax: 2, pk: 3, pmax: 2.4 };
  function headTo(x, y, z, u, precise) {
    let dx = x - pos.x, dz = z - pos.z; const l = Math.hypot(dx, dz) || 1e-3; dx /= l; dz /= l;
    // les parois repoussent avant le contact
    const f = 0.35 + 0.35 * s.u, ax = pos.x + Math.cos(s.yaw) * f, az = pos.z - Math.sin(s.yaw) * f, m = 0.55;
    const px = Math.max(0, Math.abs(ax) - (POOL.x - m)) / m, pz = az > POOL.z1 - m ? (az - POOL.z1 + m) / m : az < POOL.z0 + m ? (az - POOL.z0 - m) / m : 0;
    const kw = precise ? 0.25 : 1.5; dx -= Math.sign(ax) * px * kw; dz -= pz * kw;
    if (home.under && view && view.cam) { const cx = pos.x - view.cam.position.x, cz = pos.z - view.cam.position.z, c = Math.hypot(cx, cz) || 1; if (c < 1.9) { dx += (cx / c) * (1.9 - c) * 4; dz += (cz / c) * (1.9 - c) * 4; } }
    ctl.yaw = Math.atan2(-dz, dx);
    const off = Math.abs(wrap(ctl.yaw - s.yaw));
    ctl.u = u * (off > 1 && !precise ? 0.72 : 1);
    ctl.pitch = clamp(Math.atan2(y - pos.y, Math.max(l, 0.85)), -0.62, 0.5);
    ctl.wmax = clamp(s.u / 0.62, 1.15, 2.7); ctl.pk = 3; ctl.pmax = 2.2;
    return l;
  }
  function drive(h) {
    s.time += h;
    const calm = view && (view.calm || view.still);
    if (s.mode === 'swim') {
      const l = headTo(wp.x, wp.y, wp.z, wp.u * (calm ? 0.75 : 1));
      const off = Math.abs(wrap(ctl.yaw - s.yaw));
      if (l < wp.r || (l < 1.1 && off > 1.1 && s.time > 0.6) || s.time > 11) next();
    } else if (s.mode === 'line') {
      const L = s.leap, k = (pos.x - L.ex) * L.cx + (pos.z - L.ez) * L.cz, lat = (pos.x - L.ex) * -L.cz + (pos.z - L.ez) * L.cx;
      if (s.time > 12 || (calm && !L.now)) { next(); return; }
      if (L.stage === 0 && s.time > 5) L.stage = 1;
      if (L.stage === 0) {     // il prend du champ et arrive déjà dans l'axe
        const r = Math.hypot(L.ax - pos.x, L.az - pos.z), b = clamp(r * 0.6 - 0.2, 0, 1.7);
        headTo(clamp(L.ax - L.cx * b, -POOL.x, POOL.x), -0.8, clamp(L.az - L.cz * b, POOL.z0, POOL.z1), L.go);
        const off = Math.abs(wrap(L.a - s.yaw)); if ((r < 0.7 && off < 1) || (k > -3.6 && k < -2 && Math.abs(lat) < 0.45 && off < 0.6)) L.stage = 1;
      }
      else {
        const c = Math.min(k + 1.25, 3); headTo(L.ex + L.cx * c, k > -1.7 ? -0.98 : -0.92, L.ez + L.cz * c, LEAP_V, true); ctl.wmax = 3;
        // il s'élance dès que, d'ici et dans cet axe, le saut est possible
        if (k > -2.3 && s.u > 2.5 && pos.y < level - 0.42 && Math.abs(s.wy) < 1.1 && landing(L)) { L.a = s.yaw; s.mode = 'rise'; s.time = 0; s.tries = 0; }
        else if (k > 0.2 || s.time > 7) {
          const M = s.tries++ < 2 && findLeap(false); if (!M) { s.tries = 0; next(); return; }
          M.spin = L.spin; M.now = L.now; M.go = 2.2; M.stage = 0; s.leap = M; s.time = 0; if (M.now && !s.twirl) s.twirl = { t: 0, dir: 1 };      // appel manqué : une vrille au passage, il ne laisse pas la main sans réponse
        }
      }
    } else if (s.mode === 'rise') {
      const L = s.leap; ctl.yaw = L.a; ctl.pitch = LEAP_PITCH; ctl.u = LEAP_V; ctl.wmax = 2; ctl.pk = 9; ctl.pmax = 4.2;
      if (pos.y > level - 0.04) takeOff(); else if (s.time > 1.6) next();
    } else if (s.mode === 'dive') {
      headTo(pos.x + Math.cos(s.yaw) * 1.5, -0.9, pos.z - Math.sin(s.yaw) * 1.5, 1.7, true); ctl.pk = 4.5; ctl.pmax = 3.6;
      if (s.time > 0.75) next();
    } else if (s.mode === 'rest') {
      if (s.time > s.hold || (s.hold < 1e6 && s.time > 1.2 && plan[0] && plan[0].urgent)) next();
    } else if (s.mode === 'hop') { if (s.time > 3.3) { plan.unshift({ k: 'swim', p: spot(-0.85, -0.65, 1.8), u: 1.1 }); next(); } }
  }
  function landing(L) {
    const cx = Math.cos(s.yaw), cz = -Math.sin(s.yaw), ex = pos.x + cx * 1.25, ez = pos.z + cz * 1.25, lx = ex + cx * L.range, lz = ez + cz * L.range;
    return inside(lx, lz, 0.1) && inside(lx + cx * 0.6, lz + cz * 0.6) && clear(ex - cx * 0.4, ez - cz * 0.4, lx, lz, 0.55) && camGap(ex, ez, lx, lz) > 1.7 && seen((ex + lx) / 2, level + 0.4, (ez + lz) / 2) > 0;
  }
  function takeOff() {
    s.mode = 'air'; s.time = 0; s.lastLeap = s.t; s.leaps++;
    const v = clamp(s.u, 2.7, 3.5), c = Math.cos(Math.max(s.pitch, 0.6));
    vel.set(Math.cos(s.yaw) * c * v, Math.sin(Math.max(s.pitch, 0.6)) * v, -Math.sin(s.yaw) * c * v);
    s.fly = (2 * vel.y) / G_AIR;
  }

  /* ---------- le corps dans l'eau et dans l'air ---------- */
  const go = (a, b, k, h) => a + (b - a) * (1 - Math.exp(-k * h));
  function step(h) {
    s.t += h; drive(h);
    const m = s.mode; let amp, om, k0 = 1.3, gyaw = 0, gpit = 0;
    if (m === 'air') {
      vel.y -= G_AIR * h; pos.addScaledVector(vel, h);
      const vh = Math.hypot(vel.x, vel.z); s.wp = (Math.atan2(vel.y, vh) - 0.05 - s.pitch) * 8; s.pitch += s.wp * h; s.wy = go(s.wy, 0, 3, h); s.yaw += s.wy * h; s.u = vh;
      s.roll = go(s.roll, 0, 4, h); if (s.leap && s.leap.spin) s.spin = TAU * ease(clamp(s.time / (s.fly * 0.96), 0, 1));
      amp = 0.09; om = 5; k0 = 7;
      if (pos.y < level - 0.03 && vel.y < 0) { s.mode = 'dive'; s.time = 0; s.spin = 0; s.u = vel.length() * 0.9; wet = 0.9; }
    } else if (m === 'rest' || m === 'hop') {
      const cam = toCam(), up = m === 'hop' ? smooth(0.15, 0.9, s.time) * smooth(3.3, 2.65, s.time) : 0;
      const bob = Math.sin(s.t * 1.45) * 0.022, y = (home.under ? -0.72 : level - 0.165) + bob + up * 0.27 + (m === 'hop' ? Math.sin(s.time * 5.2) * 0.02 * up : 0);
      s.u = go(s.u, 0, 2.1, h);
      vel.x = go(vel.x, clamp((anchor.x - pos.x) * 1.1, -0.4, 0.4), 2.4, h); vel.z = go(vel.z, clamp((anchor.z - pos.z) * 1.1, -0.4, 0.4), 2.4, h); vel.y = go(vel.y, clamp((y - pos.y) * 3.4, -0.7, 0.8), 6, h);
      pos.addScaledVector(vel, h);
      const off = wrap(cam + side * mix(0.85, 0.42, up) - s.yaw);
      s.wy = go(s.wy, clamp(off * 1.5, -1.1, 1.1), 3, h); s.yaw += s.wy * h;
      s.wp = go(s.wp, clamp((mix(0.10 + Math.sin(s.t * 1.45 + 0.7) * 0.03, 1.08, up) - s.pitch) * 3.2, -2.2, 2.2), 7, h); s.pitch += s.wp * h;
      s.roll = go(s.roll, Math.sin(s.t * 0.8) * 0.05 - s.wy * 0.12, 3, h);
      gyaw = clamp(wrap((view && view.gaze ? yawTo(view.gaze) : cam) - s.yaw), -0.62, 0.62) * (1 - up * 0.5); gpit = mix(0.20, -0.42 + Math.sin(s.time * 6.4) * 0.17 * smooth(1, 1.3, s.time), up);
      amp = mix(0.05, 0.20, up); om = mix(2.3, 8.5, up); k0 = mix(1.8, 5, up);
    } else {
      const off = wrap(ctl.yaw - s.yaw);
      s.wy = go(s.wy, clamp(off * 2.5, -ctl.wmax, ctl.wmax), 5, h); s.yaw += s.wy * h;
      s.wp = go(s.wp, clamp((ctl.pitch - s.pitch) * ctl.pk, -ctl.pmax, ctl.pmax), 9, h); s.pitch += s.wp * h;
      // trois battements, une glisse : c'est là qu'est l'élégance
      const fast = smooth(1.7, 2.6, ctl.u), stroke = Math.max(fast, smooth(-0.35, 0.25, Math.sin(s.t * 1.05)));
      const goal = ctl.u * mix(0.84, 1.08, stroke); s.u += clamp(goal - s.u, -1.6 * h, (fast > 0.5 ? 4.6 : 1.5) * h);
      const c = Math.cos(s.pitch), k = m === 'dive' ? 9 : 6.5;
      vel.x = go(vel.x, Math.cos(s.yaw) * c * s.u, k, h); vel.z = go(vel.z, -Math.sin(s.yaw) * c * s.u, k, h); vel.y = go(vel.y, Math.sin(s.pitch) * s.u, k + 2, h);
      if (m !== 'rise' && pos.y > level - 0.12) vel.y -= (pos.y - level + 0.12) * 26 * h + Math.max(0, vel.y) * 4 * h;   // il ne vole pas : son poids le retient
      pos.addScaledVector(vel, h);
      s.roll = go(s.roll, clamp(-s.wy * (0.16 + 0.17 * s.u), -0.85, 0.85), 3.6, h);
      gyaw = clamp(s.wy * 0.2, -0.36, 0.36); gpit = clamp(s.wp * 0.08, -0.2, 0.2);
      const push = clamp((goal - s.u) * 0.5, 0, 1);
      amp = mix(0.045, 0.13 + 0.055 * s.u + 0.12 * push, stroke); om = TAU * clamp(0.42 + 0.60 * s.u, 0.5, 2.5);
    }
    // le bassin a des bords : il freine avant, il ne cogne pas
    if (m !== 'air') { vel.x = clamp(vel.x, -5 * (pos.x + 3.2), 5 * (3.2 - pos.x)); vel.z = clamp(vel.z, -5 * (pos.z + 15.35), 5 * (-0.65 - pos.z)); vel.y = Math.max(vel.y, -7 * (pos.y - POOL.deep + 0.05)); }
    pos.x = clamp(pos.x, -3.2, 3.2); pos.z = clamp(pos.z, -15.35, -0.65); if (pos.y < POOL.deep - 0.05) { pos.y = POOL.deep - 0.05; vel.y = Math.max(vel.y, 0); s.pitch = go(s.pitch, 0.1, 8, h); }
    if (s.twirl) { s.twirl.t += h / 1.9; if (m === 'air' || m === 'rise') s.twirl = null; else if (s.twirl.t >= 1) { s.twirl = null; s.spin = 0; } else s.spin = s.twirl.dir * TAU * ease(s.twirl.t); }
    if (s.kick > 0) { s.kick -= h; amp = Math.max(amp, 0.32); om = 15; }
    s.amp = go(s.amp, amp, 5, h); s.om = go(s.om, om, 5, h); s.phase += s.om * h;
    s.gy = go(s.gy, gyaw, 5, h); s.gp = go(s.gp, gpit, 6, h); s.hy = go(s.hy, s.gy, 5.5, h); s.hp = go(s.hp, s.gp, 7, h);   // deux temps : le regard part et arrive en douceur
    s.k0 = go(s.k0, k0, 7, h);
    // la colonne : chaque vertèbre reprend l'orientation de celle qui la précède, au rythme de l'avance
    const kk = 1 - Math.exp(-(Math.max(s.u, vel.length() * 0.8) / DM + s.k0) * h);
    ny[REF] = s.yaw; np[REF] = s.pitch; nr[REF] = s.roll + s.spin;
    const wound = Math.abs(nr[REF + 1] - nr[REF]) > 4 ? nr[REF] - nr[REF + 1] : 0;
    const kr = 1 - Math.exp(-15 * h);
    for (let i = REF + 1; i < N; i++) {
      ny[i] = clamp(ny[i] + (ny[i - 1] - ny[i]) * kk, ny[i - 1] - 0.25, ny[i - 1] + 0.25);
      np[i] = clamp(np[i] + (np[i - 1] - np[i]) * kk, np[i - 1] - 0.21, np[i - 1] + 0.21);
      nr[i] += Math.round(wound / TAU) * TAU; nr[i] += (nr[i - 1] - nr[i]) * kr;
    }
    for (let i = REF - 1; i >= 0; i--) { const k = (REF - i) / REF; ny[i] = s.yaw + s.hy * k; np[i] = s.pitch + s.hp * k; nr[i] = nr[REF]; }
    // nageoires : elles godillent au repos, se plaquent en vitesse, s'ouvrent en l'air et au freinage
    const hover = m === 'rest' || m === 'hop', w = hover ? Math.sin(s.t * 2.3) * 0.30 : 0, base = m === 'air' ? 0.42 : hover ? 0.12 : mix(0.16, -0.16, smooth(0.6, 2.4, s.u));
    s.fl = go(s.fl, base + w - s.roll * 0.35, 6, h); s.fr = go(s.fr, base - w * 0.8 + s.roll * 0.35, 6, h);
  }

  /* ---------- pose : des angles à la peau ---------- */
  function pose() {
    for (let i = 0; i < N; i++) {
      e.set(nr[i], ny[i], np[i]); q[i].setFromEuler(e); qa.setFromAxisAngle(Z, s.amp * BEAT[i] * Math.sin(s.phase - i * 0.52)); q[i].multiply(qa);
      fw[i].set(1, 0, 0).applyQuaternion(q[i]);
    }
    const P = d.swim.uP.value, Q = d.swim.uQ.value; P[REF].set(0, 0, 0);
    for (let i = REF - 1; i >= 0; i--) P[i].copy(fw[i]).add(fw[i + 1]).normalize().multiplyScalar(DL).add(P[i + 1]);
    for (let i = REF + 1; i < N; i++) P[i].copy(fw[i]).add(fw[i - 1]).normalize().multiplyScalar(-DL).add(P[i - 1]);
    for (let i = 0; i < N; i++) {
      Q[i].set(q[i].x, q[i].y, q[i].z, q[i].w); if (i && Q[i].dot(Q[i - 1]) < 0) Q[i].multiplyScalar(-1);
      node[i].copy(P[i]).multiplyScalar(SC).add(pos); d.shU.uS.value[i].set(node[i].x, node[i].z, GIRTH[i] * SC);
    }
    d.swim.uFin.value.set(s.fl, s.fr); d.swim.uTip.value = 0.052 * (s.amp / 0.25) * Math.cos(s.phase - 4.4);
    d.root.position.copy(pos); d.pick.quaternion.copy(q[REF]);
    d.shadow.position.x = pos.x; d.shadow.position.z = pos.z; const h = pos.y + 1.59; d.shU.uSoft.value.set(0.05 + 0.10 * h, clamp(1.02 - 0.24 * h, 0.12, 0.85));
    d.eyes.forEach((m, k) => {      // les yeux sont posés sur la peau
      const E = d.eyeAt[k], f = (0.5 - E.p.x) * 8, i = Math.floor(f); let w = f - i; w = w * w * (3 - 2 * w);
      va.set(E.p.x - 0.5 + i * DL, E.p.y, E.p.z); vb.copy(va); vb.x += DL; va.applyQuaternion(q[i]).add(P[i]); vb.applyQuaternion(q[i + 1]).add(P[i + 1]);
      m.position.lerpVectors(va, vb, w); m.quaternion.copy(q[i]).slerp(q[i + 1], w).multiply(qb.setFromAxisAngle(Y, E.yaw));
    });
  }

  /* ---------- ce que l'eau en garde ---------- */
  function water(h) {
    const loud = view && !view.calm && !view.still, sp = vel.length();
    for (const i of [0, REF, 6, 8]) {      // le rostre, le buste, le pédoncule, la caudale traversent la surface l'un après l'autre
      const up = node[i].y > level; if (up === above[i]) continue; above[i] = up;
      const { x, z } = node[i], v = Math.abs(vel.y);
      if (s.mode === 'air' || s.mode === 'dive' || s.mode === 'rise') {
        const f = clamp(v / 2.6, 0.2, 1);
        if (up) env.splash(x, z, i === REF ? 26 : 9, (i === REF ? 0.72 : 0.42) * f, vel.x * 0.35, vel.z * 0.35);
        else env.splash(x, z, i === REF ? 46 : i === 8 ? 24 : 14, (i === REF ? 1.05 : i === 8 ? 0.8 : 0.55) * f, vel.x * 0.45, vel.z * 0.45);
        if (i === REF && loud) env.sound.splash(up ? 0.5 : 1);
        if (!up) for (let k = 0; k < (i === REF ? 26 : 8); k++) env.bubble(x + rnd(-0.16, 0.16), level - rnd(0.05, 0.3), z + rnd(-0.16, 0.16), vel.x * rnd(0.1, 0.5), vel.y * rnd(0.1, 0.55), vel.z * rnd(0.1, 0.5), rnd(0.5, 1));
      } else if (sp > 0.35 || s.mode === 'hop') { env.ripple(x, z, 0.8, 0.7 * Math.min(1, 0.4 + sp * 0.4)); if (i === 8 && sp > 0.8) env.foam(x, z, 0.14, 0.22); }
    }
    if (s.mode === 'air') {               // l'eau ruisselle du corps
      for (let k = 0; k < 2; k++) if (Math.random() < 55 * h) { const n = node[[3, 5, 7, 8][Math.floor(Math.random() * 4)]]; env.drop(n.x + rnd(-0.05, 0.05), n.y - 0.05, n.z + rnd(-0.05, 0.05), vel.x * 0.75 + rnd(-0.2, 0.2), vel.y * 0.6, vel.z * 0.75 + rnd(-0.2, 0.2), rnd(0.35, 0.7)); }
      return;
    }
    // le sillage : la dorsale et le dos ouvrent la surface
    const near = smooth(-0.62, -0.22, pos.y);
    s.wake += sp * h;
    if (near > 0 && s.wake > 0.17) { s.wake = 0; va.set(-0.02, 0.2, 0).applyQuaternion(q[4]).multiplyScalar(SC).add(node[4]); env.ripple(va.x, va.z, 0.6, near * clamp(sp * 0.75, 0.1, 1.4)); if (sp > 1.0 && pos.y > level - 0.3) env.foam(va.x, va.z, 0.10, 0.10 * sp); }
    // posé ou dressé, il fait naître des ronds autour de lui
    ring -= h; if (ring < 0 && (s.mode === 'rest' || s.mode === 'hop') && !home.under) { ring = s.mode === 'hop' ? 0.42 : 1.35; const n = node[s.mode === 'hop' ? 4 : 2]; env.ripple(n.x, n.z, 1.1, s.mode === 'hop' ? 1.7 : 0.9); }
    // il respire par l'évent, dès que la tête sort
    va.set(0.02, 0.10, 0).applyQuaternion(q[1]).multiplyScalar(SC).add(node[1]); s.lastBlow += h;
    if (s.lastBlow > 6.5 && va.y > level + 0.05 && s.mode !== 'rise') {
      s.lastBlow = rnd(-2, 1);
      for (let k = 0; k < 16; k++) env.drop(va.x, va.y + 0.02, va.z, vel.x * 0.5 + rnd(-0.22, 0.22), rnd(0.9, 1.75), vel.z * 0.5 + rnd(-0.22, 0.22), rnd(0.16, 0.36));
      if (loud) env.sound.blow();
    }
    // sous l'eau : un chapelet de bulles de temps en temps, et la traîne d'écume après un plongeon
    if (wet > 0) { wet -= h; for (let k = 0; k < 2; k++) if (Math.random() < 48 * h * wet) { const n = node[Math.floor(rnd(2, 8.9))]; if (n.y < level - 0.05) env.bubble(n.x + rnd(-0.06, 0.06), n.y + 0.05, n.z + rnd(-0.06, 0.06), vel.x * 0.25, 0, vel.z * 0.25, rnd(0.4, 0.9)); } }
    exhale -= h; if (exhale < 0 && va.y < level - 0.12) { exhale = rnd(3.5, 7); for (let k = 0; k < 6; k++) env.bubble(va.x + rnd(-0.02, 0.02), va.y + k * 0.03, va.z + rnd(-0.02, 0.02), vel.x * 0.3, 0.2, vel.z * 0.3, rnd(0.5, 1)); }
  }

  const busy = () => s.mode === 'air' || s.mode === 'rise' || s.mode === 'dive';
  function set(list) { plan = list; if (!busy()) next(); }
  return {
    pos, state: s, node,
    // posé d'emblée, sans trajet (arrivée sur le site, mouvements réduits)
    place(to) {
      home = to; pos.set(to.x, to.under ? -0.8 : level - 0.165, to.z); vel.set(0, 0, 0); s.u = to.under ? 0.8 : 0; s.wy = s.wp = s.spin = 0; s.twirl = null;
      s.yaw = toCam() + 0.85; s.pitch = 0.1; ny.fill(s.yaw); np.fill(s.pitch); nr.fill(0); for (let i = 0; i < N; i++) above[i] = i < 4 && !to.under;
      plan = to.under ? [] : [{ k: 'rest', for: 2.2 }]; next(); pose(); for (let i = 0; i < N; i++) above[i] = node[i].y > level;
    },
    // une autre étape : il s'y rend, et salue souvent d'un saut
    travel(to) {
      home = to; const far = Math.hypot(to.x - pos.x, to.z - pos.z);
      if (to.under) { set([{ k: 'swim', p: { x: to.x, y: -0.75, z: to.z }, u: clamp(1.2 + far * 0.25, 1.4, 2.9), r: 0.8 }]); return; }
      const go = [{ k: 'swim', p: { x: to.x, y: -0.72, z: to.z }, u: clamp(1.3 + far * 0.3, 1.5, 3.0), r: 0.9 }];
      if (s.t - s.lastLeap > 5 && Math.random() < 0.7) go.push({ k: 'leap', spin: 0 });
      set([...go, { k: 'home', u: 1.3 }, { k: 'rest', for: rnd(2.6, 4) }]);
    },
    // on le touche : un coup de caudale tout de suite, puis la vrille
    leap(spin = 1) {
      if (busy()) return;
      s.kick = 0.35; if (pos.y > level - 0.35) env.splash(node[7].x, node[7].z, 14, 0.5);
      set([{ k: 'leap', spin, now: true }, { k: 'home', u: 1.4 }, { k: 'hop' }]);
    },
    // on touche l'eau : curieux, il vient voir
    call(x, z) {
      if (busy() || s.mode === 'line' || home.under) return false;
      const p = { x: clamp(x, -2.8, 2.8), z: clamp(z, POOL.z0 + 0.3, POOL.z1 - 0.3) };
      home = { ...home, x: p.x, z: p.z }; set([{ k: 'swim', p: { ...p, y: level - 0.35 }, u: 1.7, r: 0.6 }, { k: 'hop' }]); return true;
    },
    look(v) { view = v; },
    update(t, dt, v) {
      view = v; const n = Math.max(1, Math.ceil(dt * 60 - 0.01)), h = dt / n;
      for (let i = 0; i < n; i++) step(h);
      pose(); water(dt);
    },
  };
}
