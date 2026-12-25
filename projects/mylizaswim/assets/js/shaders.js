/* MyLizaSwim : shaders du lieu. La lumière est cuite dans Blender ; ici on ajoute les matières,
   les reflets, l'eau, les caustiques, le verre du dauphin et le rendu « pellicule » final. */

export const CHUNK = /* glsl */`
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 uCam;
uniform float uTime, uUnder, uLevel;
uniform sampler2D tCaus;

vec3 sq(vec3 v) { return v * v; }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// deux nappes de caustiques qui glissent l'une sur l'autre, légèrement déformées
float caustics(vec2 p, float lod) {
  float t = uTime;
  p += .035 * vec2(sin(p.y * 5.1 + t * .55), cos(p.x * 4.7 - t * .48));
  float a = textureLod(tCaus, p + t * vec2(.0085, .0052), lod).r;
  float b = textureLod(tCaus, p.yx * .83 + vec2(.37, .11) - t * vec2(.0061, .0079), lod).r;
  return (a + b) * .55 + a * b * 1.6;
}
// panorama de reflets : 1 image nette + 4 images de plus en plus floues, empilées ; valeurs en puissance 3
vec3 panoCell(sampler2D t, vec2 uv, float k) {
  vec2 q;
  if (k < .5) q = vec2(clamp(uv.x, .0008, .9992), 1. - (1. - clamp(uv.y, .002, .998)) * (512. / 640.));
  else q = vec2((k - 1. + clamp(uv.x, .003, .997)) * .25, clamp(uv.y, .006, .994) * (128. / 640.));
  vec3 c = textureLod(t, q, 0.).rgb;
  return c * c * c;
}
vec3 pano(sampler2D t, vec3 d, float rough, float scale) {
  vec2 uv = vec2(.5 + atan(d.x, -d.z) * .15915494, .5 + asin(clamp(d.y, -1., 1.)) * .31830989);
  float k = clamp(rough < .08 ? 0. : .35 + rough * 3.9, 0., 4.), k0 = floor(k);
  return mix(panoCell(t, uv, k0), panoCell(t, uv, min(k0 + 1., 4.)), k - k0) * scale;
}
vec3 boxProject(vec3 W, vec3 R, vec3 mn, vec3 mx, vec3 c) {
  R += vec3(1e-5);
  vec3 a = (mx - W) / R, b = (mn - W) / R, m = max(a, b);
  float d = min(min(m.x, m.y), m.z);
  return d > 0. ? normalize(W + R * d - c) : R;
}
// brume bleue quand la caméra est sous l'eau
vec3 waterFog(vec3 c, float d) {
  vec3 e = exp(-d * vec3(.30, .125, .055));
  return c * e + vec3(.012, .040, .34) * (1. - e.g);
}
`;

export const UBER_VS = /* glsl */`
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uVS, uTime;
in vec4 position;
in vec4 normal;
#ifdef LM
in vec2 uv1; out vec2 vUv1;
#endif
#ifdef VC
in vec4 color; out vec3 vL;
#endif
#ifdef UV
in vec2 uv; out vec2 vUv;
#endif
out vec3 vW; out vec3 vN; flat out float vG;
void main() {
  vec4 w = modelMatrix * vec4(position.xyz, 1.);
#ifdef UV
  vUv = uv;
#ifdef CUT
  // le feuillage respire : les lianes bougent en bas, les tiges en haut
  float k = uv.x > .334 && uv.x < .667 ? 1. - uv.y : uv.y;
  float s = uTime * .55 + w.x * .9 + w.z * .7;
  w.x += (sin(s) + .4 * sin(s * 2.3)) * .016 * k; w.z += cos(s * .8) * .014 * k;
#endif
#endif
  vW = w.xyz; vN = mat3(modelMatrix) * normal.xyz; vG = floor(position.w * 65535. + .5);
#ifdef LM
  vUv1 = uv1;
#endif
#ifdef VC
  vL = color.rgb * color.rgb * uVS;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const UBER_FS = CHUNK + /* glsl */`
uniform vec4 uSpot; uniform vec3 uDusk;
uniform vec3 uColor, uLS, uSheen, uLo, uHi, uBMin, uBMax, uProbeC, uFire;
uniform float uRough, uMetal, uScale, uEmit, uProbeS, uPlanar, uMirror, uHover, uCausK, uFlick, uNS, uCalm;
uniform vec2 uJoint;
uniform sampler2D tProbe;
uniform mat4 uVPm;
#ifdef MAP
uniform sampler2D tMap;
#endif
#ifdef NMAP
uniform sampler2D tNrm;
#endif
#ifdef LM
uniform sampler2D tLM; in vec2 vUv1;
#endif
#ifdef VC
in vec3 vL;
#endif
#ifdef UV
in vec2 vUv;
#endif
#ifdef FLOOR
uniform sampler2D tPlanar;
#endif
in vec3 vW; in vec3 vN; flat in float vG;
out vec4 o;

void main() {
  if (uMirror > .5 && vW.y < .004) discard;
  vec3 N = normalize(vN);
#ifdef TWO
  if (!gl_FrontFacing) N = -N;
#endif
  vec3 toCam = uCam - vW; float dist = length(toCam); vec3 V = toCam / dist;
  vec3 al = uColor;
#ifdef EMIT
  #ifdef MAP
    vec3 tx = texture(tMap, vUv).rgb; al *= tx;
  #endif
  vec3 e = al * uEmit * uFlick * (1. + uHover * .6);
  if (uUnder > .5) e = waterFog(e, dist);
  o = vec4(e, 1.); return;
#else
  // projection cubique : la matière suit les mètres réels, sans dépliage
  vec3 dx = dFdx(vW), dy = dFdy(vW), an = abs(N), T, B; vec2 uv, gx, gy; int ax = an.x > an.y ? (an.x > an.z ? 0 : 2) : (an.y > an.z ? 1 : 2);
  if (ax == 0) { uv = vW.zy; gx = dx.zy; gy = dy.zy; T = vec3(0, 0, 1); B = vec3(0, 1, 0); }
  else if (ax == 1) { uv = vW.xz; gx = dx.xz; gy = dy.xz; T = vec3(1, 0, 0); B = vec3(0, 0, 1); }
  else { uv = vW.xy; gx = dx.xy; gy = dy.xy; T = vec3(1, 0, 0); B = vec3(0, 1, 0); }
  #ifdef GRAIN
  if ((ax == 0 && vG == 2.) || (ax != 0 && vG == 0.)) { uv = uv.yx; gx = gx.yx; gy = gy.yx; vec3 q = T; T = B; B = q; }
  #endif
  float tone = 1., joint = 0.;
  #ifdef JOINT
  {
    vec2 jt = uv / uJoint; jt.x += mod(floor(jt.y), 2.) * .5;
    vec2 cell = floor(jt), f = fract(jt), e = min(f, 1. - f) * uJoint;
    float px = max(length(gx), length(gy)) + 1e-5, h = hash(cell + float(ax) * 17.);
    joint = (1. - smoothstep(.0016, .0016 + px, min(e.x, e.y))) * clamp(.0045 / px, 0., 1.);
    tone = .93 + .13 * fract(h * 9.7);
    uv += vec2(h, fract(h * 7.3)) * uScale;
  }
  #endif
  vec2 q = uv / uScale; gx /= uScale; gy /= uScale;
  #ifdef MAP
    #ifdef UV
      vec4 tx = texture(tMap, vUv);
      #ifdef CUT
        float aa = fwidth(tx.a); float cov = clamp((tx.a - .42) / max(aa, .001) + .5, 0., 1.);
        if (cov < .02) discard;
        o.a = cov;
      #endif
    #else
      vec4 tx = textureGrad(tMap, q, gx, gy);
    #endif
    al *= tx.rgb;
  #endif
  al *= tone * (1. - .42 * joint);
  #ifdef NMAP
  { vec3 nm = textureGrad(tNrm, q, gx, gy).xyz * 2. - 1.; N = normalize(N + (T * nm.x + B * nm.y) * uNS); }
  #endif

  // lumière diffuse
  #ifdef LM
    vec3 L = sq(texture(tLM, vUv1).rgb) * uLS;
  #elif defined(VC)
    vec3 L = vL;
  #else
    vec3 L = mix(uLo, uHi, N.y * .5 + .5);
  #endif
  // le feu fait vivre la lumière autour de lui
  { vec3 f = vW - uFire; L *= 1. + (uFlick - 1.) * exp(-dot(f, f) * .09); }

  // caustiques : nettes dans le bassin, floues et dansantes sur la pierre et la voûte
  #ifdef POOL
    #ifdef LM
    vec2 cp = vW.xz * .30 + N.xz * vW.y * .38 + vec2(vW.y * .11);
    #else
    vec2 cp = vW.xz * .30 + vec2(vW.y * .11);
    #endif
    float under = smoothstep(.02, -.12, vW.y - uLevel);
    float cs = caustics(cp, 1.);
    L *= 1. + under * (cs * 1.9 - .30);
    L += under * cs * vec3(.10, .17, .42) * .55;
  #elif defined(HALLCAUS)
    float away = max(max(abs(vW.x) - 3.75, max(vW.z, -16. - vW.z)), 0.);
    float face = clamp(.35 + dot(N, normalize(vec3(-vW.x, -1.2, -(vW.z + 8.) * .4))), 0., 1.);
    float cw = caustics(vec2(vW.z + vW.x * .8, vW.y + vW.x * .35) * .085, 3.2);
    L += vec3(.16, .26, .85) * cw * face * uCausK * exp(-away * .26) * smoothstep(.0, .5, vW.y) * smoothstep(9., 2.4, vW.y);
  #endif

  // reflets
  float nv = clamp(dot(N, V), 0., 1.), rough = uRough + joint * .3;
  vec3 F0 = mix(vec3(.042), al, uMetal), R = reflect(-V, N);
  vec3 env = pano(tProbe, boxProject(vW, R, uBMin, uBMax, uProbeC), rough, uProbeS);
  float occ = clamp(lum(L) * 2.4 + .22, 0., 1.);
  vec3 F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
  #ifdef FLOOR
  if (uPlanar > .5 && N.y > .8 && vW.y < .06) {
    vec4 c = uVPm * vec4(vW + R * 2.2, 1.); vec2 p = c.xy / c.w * .5 + .5;
    vec2 b = smoothstep(vec2(0.), vec2(.04), p) * smoothstep(vec2(0.), vec2(.04), 1. - p);
    float l = 1.0 + rough * 5.;
    vec2 px = vec2(exp2(l)) / vec2(textureSize(tPlanar, 0)) * .5;
    vec3 pr = (textureLod(tPlanar, p + px, l).rgb + textureLod(tPlanar, p - px, l).rgb + textureLod(tPlanar, p + vec2(px.x, -px.y), l).rgb + textureLod(tPlanar, p + vec2(-px.x, px.y), l).rgb) * .25;
    env = mix(env, pr, b.x * b.y); occ = mix(occ, 1., .8);
    F = F0 + (vec3(.72) - F0) * pow(1. - nv, 4.);
  }
  #endif
  vec3 c = al * (1. - uMetal) * L + env * F * occ;
  c += uSheen * pow(1. - nv, 3.) * lum(L) * .55;
  #ifdef CUT
    c += al * L * .45 * pow(clamp(dot(-V, N) * .5 + .5, 0., 1.), 2.);
  #endif
  c += al * uHover * .22 + uHover * pow(1. - nv, 2.5) * vec3(.9, .55, .3) * .35;
  // régie : la lumière accompagne le visiteur, le reste du lieu passe en pénombre
  { float k = smoothstep(uSpot.w * 2.4, uSpot.w * .55, distance(vW, uSpot.xyz)); c *= mix(uDusk, vec3(1.), k); }
  if (uUnder > .5) c = waterFog(c, dist);
  else c = mix(c, uCalm * vec3(.052, .040, .046), 1. - exp(-max(dist - 4., 0.) * .0075));
  #ifndef CUT
  o.a = 1.;
  #endif
  o.rgb = max(c, 0.);
#endif
}`;

/* ------------------------------------------------------------------ eau */
export const WATER_VS = /* glsl */`
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform sampler2D tRip;
uniform float uLevel;
in vec3 position; out vec3 vW;
void main() {
  vec3 w = position; w.y = uLevel + texture(tRip, vec2(w.x / 7.5 + .5, -w.z / 16.)).r * .85;
  vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
export const WATER_FS = CHUNK + /* glsl */`
uniform sampler2D tRip, tWN, tGrab, tPlanar, tProbe, tTile;
uniform mat4 uVP, uVPm;
uniform vec3 uBMin, uBMax, uProbeC;
uniform float uPlanar, uProbeS, uAmp; uniform vec4 uDol;
in vec3 vW; out vec4 o;
const vec3 PMIN = vec3(-3.75, -1.6, -16.), PMAX = vec3(3.75, 0., 0.);
vec2 toScreen(mat4 m, vec3 p) { vec4 c = m * vec4(p, 1.); return c.xy / c.w * .5 + .5; }
// le bassin recalculé : sert là où l'image n'a rien à offrir (hors champ, sous le bas de l'écran)
vec3 poolColor(vec3 Q) {
  bool fl = Q.y < -1.585; vec2 tu = fl ? Q.xz : (abs(Q.x) > 3.735 ? Q.zy : Q.xy);
  vec3 al = texture(tTile, tu).rgb;
  if (fl) { float l = min(abs(Q.x), abs(abs(Q.x) - 2.5)); al = mix(al, vec3(.56, .53, .89), smoothstep(.128, .112, l) * step(-14.1, Q.z) * step(Q.z, -1.9)); }
  vec3 L = fl ? vec3(.61, .61, 1.16) : vec3(.38, .36, .74);
  return al * L * (.70 + caustics(Q.xz * .30 + Q.y * .11, 1.) * 1.9);
}
float exitBox(vec3 p, vec3 d) { d += vec3(1e-5); vec3 m = max((PMIN - p) / d, (PMAX - p) / d); return min(m.x, min(m.y, m.z)); }
float foam(vec2 p, vec2 ru) {
  float f = texture(tRip, ru).b; if (f < .01) return 0.;
  float n = vnoise(p * 9. + uTime * .25) * .5 + vnoise(p * 23. - uTime * .4) * .32 + vnoise(p * 51.) * .18;
  return smoothstep(.30, .72, f * .62 + n * .62 - .10) * smoothstep(.015, .16, f);
}
void main() {
  vec3 W = vW; vec3 tc = uCam - W; float dist = length(tc); vec3 V = tc / dist; float t = uTime;
  vec2 n1 = texture(tWN, W.xz * .105 + t * vec2(.0052, .0071)).xy * 2. - 1.;
  vec2 n2 = texture(tWN, W.zx * .245 - t * vec2(.0088, .0047)).xy * 2. - 1.;
  vec2 n3 = texture(tWN, W.xz * .61 + t * vec2(-.013, .011)).xy * 2. - 1.;
  vec2 g = (n1 * .62 + n2 * .30 + n3 * .10) * uAmp;
  vec2 ts = 1. / vec2(textureSize(tRip, 0)), ru = vec2(W.x / 7.5 + .5, -W.z / 16.);
  float hx = texture(tRip, ru + vec2(ts.x, 0.)).r - texture(tRip, ru - vec2(ts.x, 0.)).r;
  float hz = texture(tRip, ru - vec2(0., ts.y)).r - texture(tRip, ru + vec2(0., ts.y)).r;
  g += vec2(-hx / (2. * 7.5 * ts.x), -hz / (2. * 16. * ts.y)) * 1.0;
  float far = 1. / (1. + dist * .035); g *= mix(.55, 1., far);
  vec3 N = normalize(vec3(g.x, 1., g.y));
  if (uCam.y > uLevel) {
    float nv = clamp(dot(N, V), .02, 1.), F = .02 + .98 * pow(1. - nv, 5.);
    vec3 R = reflect(-V, N); R.y = abs(R.y) + .02; R = normalize(R);
    vec3 refl = pano(tProbe, boxProject(W, R, uBMin, uBMax, uProbeC), .06, uProbeS);
    if (uPlanar > .5) {
      vec2 p = toScreen(uVPm, W + R * 7.);
      vec2 b = smoothstep(vec2(0.), vec2(.05), p) * smoothstep(vec2(0.), vec2(.05), 1. - p);
      refl = mix(refl, textureLod(tPlanar, p, .5).rgb, b.x * b.y);
    }
    // réfraction : le rayon plié touche le bassin, on relit l'image à cet endroit
    vec3 D = refract(-V, N, .7502); float d = exitBox(W, D); vec3 Q = W + D * d;
    float k = (uLevel - uCam.y) / (Q.y - uCam.y); vec3 S = mix(uCam, Q, k);
    S.xz = clamp(S.xz, vec2(-3.72, -15.97), vec2(3.72, -.03)); S.y = uLevel;
    vec2 sp = toScreen(uVP, S), in2 = smoothstep(vec2(0.), vec2(.07), sp) * smoothstep(vec2(0.), vec2(.07), 1. - sp);
    vec4 bg = texture(tGrab, clamp(sp, .001, .999)); float mk = smoothstep(.10, .55, 1. - bg.a);
    vec3 c = mix(poolColor(Q), bg.rgb, in2.x * in2.y * (1. - mk));
    vec3 e = exp(-d * vec3(.36, .150, .040));
    c = c * e + vec3(.010, .034, .235) * (1. - e.g);
    // le dauphin est plus haut que le fond : on le relit à sa vraie profondeur (il est marqué dans l'alpha)
    if (uDol.w > .5) {
      float dn = min(d, max(uLevel - uDol.y, .04) / max(-D.y, .2)); vec3 q = W + D * dn; q = mix(uCam, q, (uLevel - uCam.y) / (q.y - uCam.y));
      vec2 sn = toScreen(uVP, vec3(clamp(q.x, -3.72, 3.72), uLevel, clamp(q.z, -15.97, -.03))); vec4 nr = texture(tGrab, clamp(sn, .001, .999));
      float mn = smoothstep(.10, .55, 1. - nr.a); vec3 en = exp(-dn * vec3(.36, .150, .040)); c = mix(c, nr.rgb * en + vec3(.010, .034, .235) * (1. - en.g), mn);
    }
    c += vec3(.16, .26, .85) * clamp(texture(tRip, ru).r * 46., -.07, .55);     // la crête des ronds accroche la lumière
    float fm = foam(W.xz, ru); c = mix(c, vec3(.52, .60, .98), fm * .82); F *= 1. - fm * .7;
    // les bords : fine lèvre claire le long de la margelle
    vec2 ed = min(W.xz - PMIN.xz, PMAX.xz - W.xz); float lip = smoothstep(.05, .0, min(ed.x, ed.y));
    o = vec4(mix(c, refl, F) + lip * vec3(.10, .16, .42), 1.);
  } else {
    vec3 M = -N; float nv = clamp(dot(M, V), .0, 1.); vec3 D = refract(-V, M, 1.333);
    float F = 1.; if (dot(D, D) > .01) { float c2 = clamp(D.y, 0., 1.); F = .02 + .98 * pow(1. - c2, 4.); }
    vec3 up = texture(tGrab, clamp(gl_FragCoord.xy / vec2(textureSize(tGrab, 0)) + N.xz * .10, .001, .999)).rgb;
    vec3 R = reflect(-V, M); float d = exitBox(W, R); vec3 tir = waterFog(poolColor(W + R * d), d);
    float sp = pow(clamp(caustics(W.xz * .22, 1.5), 0., 1.), 1.5);
    o = vec4(waterFog(mix(mix(up * 1.1, tir, F), vec3(.50, .62, 1.05), foam(W.xz, ru) * .7) + sp * vec3(.10, .18, .40), dist), 1.);
  }
}`;

/* ------------------------------------------------------------------ ondes : équation des vagues sur une grille */
export const QUAD_VS = /* glsl */`
precision highp float; in vec3 position; out vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
export const RIPPLE_FS = /* glsl */`
precision highp float; precision highp sampler2D;
uniform sampler2D tSrc; uniform vec4 uDrop[6]; uniform vec4 uFoam[4]; in vec2 vUv; out vec4 o;
void main() {
  vec2 s = 1. / vec2(textureSize(tSrc, 0)); vec4 c = texture(tSrc, vUv);
  vec4 nb = (texture(tSrc, vUv + vec2(s.x, 0.)) + texture(tSrc, vUv - vec2(s.x, 0.)) + texture(tSrc, vUv + vec2(0., s.y)) + texture(tSrc, vUv - vec2(0., s.y))) * .25; float a = nb.r;
  float v = (c.g + (a - c.r) * 1.10) * .991, h = (c.r + v) * .9985;
  vec2 m = vec2((vUv.x - .5) * 7.5, -vUv.y * 16.);
  for (int i = 0; i < 6; i++) { float d = length(m - uDrop[i].xy) / uDrop[i].z; h += uDrop[i].w * exp(-d * d * 3.) * (1. - d * d * 1.6); }
  float fo = mix(c.b, nb.b, .20) * .9915 - .0004;     // l'écume s'étale et s'éteint
  for (int i = 0; i < 4; i++) { float d = length(m - uFoam[i].xy) / uFoam[i].z; fo += uFoam[i].w * exp(-d * d * 2.5); }
  o = vec4(clamp(h, -.09, .09), clamp(v, -.06, .06), clamp(fo, 0., 1.4), 1.);
}`;

/* ------------------------------------------------------------------ dauphin de verre */
export const DOLPHIN_VS = /* glsl */`
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
// la colonne : 9 vertèbres du rostre (0) à la caudale (8). La peau suit les deux vertèbres voisines.
uniform vec4 uQ[9]; uniform vec3 uP[9]; uniform vec2 uFin; uniform float uTip;
in vec3 position; in vec3 normal;
#ifdef AO
in float ao; out float vAo;
#endif
out vec3 vW; out vec3 vN; out vec3 vO; out vec3 vNo;
vec3 rot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 p = position, n = normal; float sd = p.z < 0. ? -1. : 1.;
  // pectorales : elles pivotent à l'épaule
  float wf = smoothstep(.0, .085, dot(vec2(abs(p.z) - .078, -.066 - p.y), vec2(.74, .67))) * smoothstep(-.02, .10, p.x) * smoothstep(.34, .28, p.x);
  if (wf > 0.) {
    float a = (sd > 0. ? uFin.y : uFin.x) * wf * -sd, c = cos(a), s = sin(a); vec2 r = p.yz - vec2(-.066, .078 * sd);
    p.yz = vec2(-.066, .078 * sd) + vec2(c * r.x - s * r.y, s * r.x + c * r.y); n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z);
  }
  // caudale : le bout des lobes traîne derrière le mouvement
  float lobe = abs(p.z) / .195; p.y -= uTip * lobe * lobe * smoothstep(-.36, -.46, p.x);
  float f = clamp((.5 - p.x) * 8., 0., 7.9999); int i = int(f); float l = f - float(i), w = l * l * (3. - 2. * l);   // la forme suit une courbe douce, la lumière un pli régulier
  vec4 qa = uQ[i], qb = uQ[i + 1]; vec3 va = vec3(p.x - .5 + float(i) * .125, p.yz), vb = vec3(va.x + .125, p.yz);
  p = mix(uP[i] + rot(qa, va), uP[i + 1] + rot(qb, vb), w); n = normalize(mix(rot(qa, n), rot(qb, n), l));
  vec4 W = modelMatrix * vec4(p, 1.); vW = W.xyz; vN = n; vO = position; vNo = normal;
#ifdef AO
  vAo = ao;
#endif
  gl_Position = projectionMatrix * viewMatrix * W;
}`;
export const DOLPHIN_FS = CHUNK + /* glsl */`
uniform sampler2D tGrab, tProbe; uniform mat4 viewMatrix;
uniform vec3 uBMin, uBMax, uProbeC, uAmb; uniform float uProbeS, uMirror, uGlassLod;
in vec3 vW; in vec3 vN; in vec3 vO; in vec3 vNo;
#ifdef AO
in float vAo;
#endif
out vec4 o;
void main() {
  if (uMirror > .5 && vW.y < .004) discard;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 tc = uCam - vW; float dist = length(tc); vec3 V = tc / dist; float nv = clamp(dot(N, V), 0., 1.);
  float ao = 1.;
#ifdef AO
  ao = vAo;
#endif
  vec2 res = vec2(textureSize(tGrab, 0)), sc = gl_FragCoord.xy / res; vec3 Nv = mat3(viewMatrix) * N;
  float th = pow(nv, .75), bend = clamp(1.9 / dist, .10, .9);
  vec2 off = -Nv.xy * vec2(res.y / res.x, 1.) * (.045 + .16 * th) * bend;
  vec3 r = uMirror > .5 ? uAmb : vec3(textureLod(tGrab, clamp(sc + off, .002, .998), uGlassLod).r, textureLod(tGrab, clamp(sc + off * 1.07, .002, .998), uGlassLod).g, textureLod(tGrab, clamp(sc + off * 1.15, .002, .998), uGlassLod).b);
  // verre bleu Majorelle : dense au cœur, clair sur le ventre et les nageoires
  float belly = smoothstep(.35, -.75, normalize(vNo).y), body = smoothstep(.0, .11, .15 - abs(vO.z) * .4) ;
  float dens = mix(1.25, .42, belly) * mix(.5, 1., body);
  vec3 c = r * exp(-th * dens * vec3(2.0, 1.45, .22)) * 1.05;
  c += mix(vec3(.030, .046, .62), vec3(.17, .22, .74), belly) * (.30 + .42 * th) * ao;
  // la lumière du bassin l'éclaire par en dessous, la chaleur du lieu par au-dessus
  c += vec3(.10, .17, .95) * pow(clamp(-N.y * .5 + .5, 0., 1.), 2.) * .42;
  c += vec3(1., .55, .26) * pow(clamp(N.y, 0., 1.), 3.) * .055;
  float cs = caustics(vW.xz * .62 + vW.y * .2, 1.6) * clamp(N.y * .7 + .45, 0., 1.);
  c += cs * vec3(.22, .32, .85) * .55 * smoothstep(.5, -.1, vW.y - uLevel);
  float F = .035 + .965 * pow(1. - nv, 5.); vec3 R = reflect(-V, N);
  vec3 env = pano(tProbe, boxProject(vW, R, uBMin, uBMax, uProbeC), .05, uProbeS);
  c = mix(c, env, F * .92) + env * .035;
  // deux reflets de lampe, nets, qui glissent sur le dos
  vec3 h1 = normalize(V + normalize(vec3(-.45, .8, .35))), h2 = normalize(V + normalize(vec3(.6, .55, -.5)));
  c += vec3(1., .86, .7) * pow(clamp(dot(N, h1), 0., 1.), 260.) * 2.6 + vec3(.6, .7, 1.) * pow(clamp(dot(N, h2), 0., 1.), 120.) * .9;
  c += vec3(.30, .42, 1.) * pow(1. - nv, 2.6) * .62 * (.55 + .45 * ao);
  c *= mix(.45, 1., ao);
  if (uCam.y > uLevel && vW.y < uLevel) {      // la partie immergée se fond dans l'eau
    float p = (uLevel - vW.y) / max(V.y, .16);
    c = c * exp(-p * vec3(1.5, .75, .2)) * .85 + vec3(.008, .03, .20) * (1. - exp(-p * 1.2));
  }
  if (uUnder > .5) c = waterFog(c, dist);
  o = vec4(max(c, 0.), 1.);
}`;

// le dauphin sous la surface, vu d'en haut : peint avant l'eau, qui le plie et le trouble ensuite
export const DOLPHIN_SUB_FS = CHUNK + /* glsl */`
in vec3 vW; in vec3 vN; in vec3 vO; in vec3 vNo;
#ifdef AO
in float vAo;
#endif
out vec4 o;
void main() {
  if (vW.y > uLevel + .02) discard;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vW); float nv = clamp(dot(N, V), 0., 1.), ao = 1.;
#ifdef AO
  ao = vAo;
#endif
  float belly = smoothstep(.35, -.75, normalize(vNo).y), up = clamp(N.y * .6 + .4, 0., 1.);
  vec3 c = mix(vec3(.035, .075, .78), vec3(.24, .36, 1.35), belly) * (.42 + .62 * up) * mix(.45, 1., ao);
  float cs = caustics(vW.xz * .62 + vW.y * .2, 1.); c += cs * cs * up * vec3(.34, .56, 1.6) * 1.1;
  c += vec3(.20, .42, 1.7) * pow(1. - nv, 2.6) * .75;
  vec3 h = normalize(V + normalize(vec3(-.3, 1., .3))); c += vec3(.8, .85, 1.1) * pow(clamp(dot(N, h), 0., 1.), 60.) * .55;
  o = vec4(c, mix(.88, .99, pow(1. - nv, 1.6)));
}`;
// son ombre au fond : une distance à la colonne, plus floue quand il remonte
export const SHADOW_FS = /* glsl */`
precision highp float; uniform vec3 uS[9]; uniform vec2 uSoft; in vec3 vW; out vec4 o;
void main() {
  float d = 9.;
  for (int i = 0; i < 8; i++) { vec2 a = uS[i].xy, b = uS[i + 1].xy - a, q = vW.xz - a; float h = clamp(dot(q, b) / max(dot(b, b), 1e-5), 0., 1.); d = min(d, length(q - b * h) - mix(uS[i].z, uS[i + 1].z, h)); }
  float s = smoothstep(uSoft.x, -uSoft.x * .6, d) * uSoft.y; o = vec4(mix(vec3(1.), vec3(.10, .13, .34), s), 1.);
}`;

/* ------------------------------------------------------------------ rendu final */
export const DOWN_FS = /* glsl */`
precision highp float; precision highp sampler2D;
uniform sampler2D tSrc; uniform float uFirst; in vec2 vUv; out vec4 o;
vec3 s(vec2 d) { vec3 c = textureLod(tSrc, vUv + d / vec2(textureSize(tSrc, 0)), 0.).rgb; return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .22) : c; }
void main() {
  vec3 c = s(vec2(0.)) * .25 + (s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .125 + (s(vec2(2., 0.)) + s(vec2(-2., 0.)) + s(vec2(0., 2.)) + s(vec2(0., -2.))) * .0625;
  if (uFirst > .5) { float m = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 2.2, m) + .02; }
  o = vec4(min(c, 40.), 1.);
}`;
export const UP_FS = /* glsl */`
precision highp float; precision highp sampler2D;
uniform sampler2D tSrc, tAdd; uniform float uMix; in vec2 vUv; out vec4 o;
void main() {
  vec2 t = 1. / vec2(textureSize(tSrc, 0)); vec3 c = vec3(0.);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture(tSrc, vUv + vec2(i, j) * t).rgb * float((2 - abs(i)) * (2 - abs(j)));
  o = vec4(texture(tAdd, vUv).rgb + c / 16. * uMix, 1.);
}`;
export const FINAL_FS = /* glsl */`
precision highp float; precision highp sampler2D;
uniform sampler2D tSrc, tBloom; uniform float uTime, uUnder, uExpo, uBloom, uFade, uSoft, uAspect;
in vec2 vUv; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 curve(vec3 x) { vec3 a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + .4298 * a + .1191 * x - .00232; }
vec3 agx(vec3 c) {
  const mat3 I = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
  const mat3 O = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);
  c = clamp((log2(max(I * c, 1e-10)) + 12.47393) / 16.5, 0., 1.); c = curve(c);
  c = pow(max(c, 0.), vec3(1.16)); float l = dot(c, vec3(.2126, .7152, .0722)); c = l + (c - l) * 1.20;
  return clamp(O * c, 0., 1.);
}
void main() {
  vec2 uv = vUv, d = uv - .5;
  if (uUnder > .5) uv += vec2(sin(uv.y * 9. + uTime * .7), cos(uv.x * 7. + uTime * .55)) * .0022;
  vec3 c = texture(tSrc, uv).rgb, b = texture(tBloom, uv).rgb;
  // sous une fiche ouverte, le lieu passe doucement au second plan
  c = mix(c, b * .9 + texture(tBloom, uv).rgb * 0., 0.) + b * uBloom;
  float r = length(d * vec2(mix(1., uAspect, .35), 1.)); c *= 1. - smoothstep(.42, 1.05, r) * .55;
  c = agx(c * uExpo * (1. - uSoft * .28));
  c = mix(c, c * vec3(1.03, 1., .97), smoothstep(.3, .9, dot(c, vec3(.33))));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * (.012 + 1. / 255.);
  o = vec4(c * uFade, 1.);
}`;

/* ------------------------------------------------------------------ petits effets */
export const FLAME_VS = /* glsl */`
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 uCam;
in vec3 position; out vec2 vUv;
void main() {   // panneau qui tourne vers la caméra autour de l'axe vertical
  vec3 c = modelMatrix[3].xyz; vec2 d = normalize(uCam.xz - c.xz); vec3 r = vec3(d.y, 0., -d.x);
  float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
  vUv = position.xy + vec2(.5, 0.); vec3 w = c + r * position.x * sx + vec3(0., position.y * sy, 0.) + vec3(d.x, 0., d.y) * .12;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
export const FLAME_FS = CHUNK + /* glsl */`
uniform float uWide; in vec2 vUv; out vec4 o;
void main() {
  vec2 p = vec2((vUv.x - .5) * uWide, vUv.y); float t = uTime * 1.15;
  float n = vnoise(vec2(p.x * 3.2, p.y * 2.4 - t * 1.7)) * .6 + vnoise(vec2(p.x * 7. + 3., p.y * 4.6 - t * 2.9)) * .3 + vnoise(vec2(p.x * 15., p.y * 9. - t * 4.4)) * .12;
  float side = 1. - smoothstep(.55, 1., abs(vUv.x - .5) * 2.), tongues = .42 + .42 * vnoise(vec2(p.x * 2.6 + 7., t * .55));
  float f = smoothstep(.0, .5, n + .42 - p.y / tongues * .78) * side * smoothstep(.0, .06, vUv.y);
  vec3 c = mix(vec3(1., .16, .02), vec3(1., .62, .18), smoothstep(.25, .8, f)) * f * f * 5.2;
  c += vec3(.12, .2, 1.) * smoothstep(.12, .0, vUv.y) * f * .5;
  o = vec4(c, 0.);
}`;
export const POINTS_VS = /* glsl */`
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uPx, uTime;
in vec3 position; in float size; in float alpha; out float vA;
void main() { vec4 v = viewMatrix * modelMatrix * vec4(position, 1.); vA = alpha; gl_Position = projectionMatrix * v; gl_PointSize = clamp(size * uPx / max(-v.z, .2), 1., 64.); }`;
export const POINTS_FS = /* glsl */`
precision highp float; uniform vec3 uColor; in float vA; out vec4 o;
void main() { float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .0, d) * vA; if (a < .004) discard; o = vec4(uColor * a, 0.); }`;
export const RAYS_FS = CHUNK + /* glsl */`
in vec2 vUv; uniform float uK; out vec4 o;
void main() {   // rais de lumière sous l'eau
  float n = vnoise(vec2(vUv.x * 9. + uTime * .10, uTime * .13)) * vnoise(vec2(vUv.x * 21. - uTime * .07, 4. + uTime * .09));
  o = vec4(vec3(.16, .27, .85) * pow(n, 1.6) * smoothstep(0., .8, vUv.y) * smoothstep(1., .82, vUv.y) * smoothstep(0., .38, vUv.x) * smoothstep(1., .62, vUv.x) * uK, 0.);
}`;
export const RAYS_VS = /* glsl */`
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; in vec2 uv; out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`;
export const SKY_FS = CHUNK + /* glsl */`
uniform sampler2D tMap; uniform float uK; in vec3 vW; out vec4 o;
void main() {
  vec3 d = normalize(vW - uCam); float az = atan(d.x, -d.z), el = asin(d.y);
  float u = abs(mod(az / 3.4906585 + .5 + 1., 2.) - 1.), v = clamp((el + .03) / 1.2566371, .015, 1.);
  vec3 c = texture(tMap, vec2(u, v)).rgb * uK;
  c = mix(c, vec3(.020, .018, .022), smoothstep(.01, -.035, el));   // sous l'horizon : la haie, dans l'ombre
  vec2 s = vec2(az, el) * 90.; vec2 i = floor(s); float h = hash(i); vec2 q = fract(s) - .5 - (vec2(hash(i + 3.), hash(i + 7.)) - .5) * .7;
  c += step(.985, h) * smoothstep(.09, .0, length(q)) * smoothstep(.28, .75, el) * (.6 + .4 * sin(uTime * (1. + h * 2.) + h * 40.)) * vec3(.8, .86, 1.) * 1.3;
  o = vec4(c, 1.);
}`;
export const SKY_VS = /* glsl */`
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; out vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 p = projectionMatrix * viewMatrix * w; gl_Position = p.xyww; }`;
export const SCREEN_FS = CHUNK + /* glsl */`
uniform sampler2D tMap; uniform float uK; in vec2 vUv; out vec4 o;
void main() { vec3 c = texture(tMap, vUv).rgb; o = vec4(c * uK, 1.); }`;
export const SCREEN_VS = RAYS_VS;
