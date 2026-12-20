// Imperi: il mondo in 3D (three.js)
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { LARGO, ALTO, STATI, CONTINENTI, MARE, costruisci, datiWarp, WARP_AMP, terraIn, statoIn, rumore, viaMare } from './mappa.js';
import { COLORI, LOTTI } from './regole.js';

const NEUTRO = new THREE.Color('#d9d2c3');
const v3 = new THREE.Vector3();

// posizioni dei 6 lotti attorno al centro della città
const POS_LOTTI = Array.from({ length: LOTTI }, (_, i) => {
  const a = i / LOTTI * Math.PI * 2 + Math.PI / 6;
  return [Math.cos(a) * 8.6, Math.sin(a) * 8.6];
});
const SCALA = { casa: 4.2, negozio: 4.4, hotel: 5.2, fortezza: 5.0, palazzo: 8.4 };

export class Mondo {
  constructor(contenitore) {
    this.box = contenitore;
    this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    contenitore.appendChild(this.r.domElement);

    this.scena = new THREE.Scene();
    this.scena.background = new THREE.Color('#9cc7e6');
    this.scena.fog = new THREE.Fog('#a9d0ea', 380, 900);
    this.cam = new THREE.PerspectiveCamera(34, 1, 1, 2000);
    this.vista = { x: -10, z: 0, dist: 300, yaw: 0, voluto: null };

    const emi = new THREE.HemisphereLight('#dbeeff', '#5b5040', 1.25);
    this.scena.add(emi);
    this.sole = new THREE.DirectionalLight('#fff3dd', 2.6);
    this.sole.castShadow = true;
    this.sole.shadow.mapSize.set(2048, 2048);
    const sc = this.sole.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 400;
    this.sole.shadow.bias = -0.0005; this.sole.shadow.normalBias = 0.4;
    this.scena.add(this.sole, this.sole.target);

    this.tempo = 0;
    this.uniformi = { uTempo: { value: 0 } };
    this.stati3d = [];
    this.frecce = [];
    this.particelle = [];
    this.animazioni = [];
    this.etichette = [];
    this.selez = -1; this.bersagli = []; this.sopra = -1;
    this.onClick = () => {}; this.onSopra = () => {};

    costruisci();
    this.creaAcqua();
    this.creaTerreno();
    this.creaRotte();
    this.creaAlberi();
    this.creaEtichette();
    this.controlli();
    this.ridimensiona();
    window.addEventListener('resize', () => this.ridimensiona());
    this.orologio = new THREE.Clock();
    const ciclo = () => { requestAnimationFrame(ciclo); this.frame(); };
    ciclo();
  }

  async caricaModelli(progresso = () => {}) {
    const L = new GLTFLoader();
    const nomi = ['casa', 'negozio', 'hotel', 'fortezza', 'palazzo', 'soldato'];
    this.modelli = {};
    let fatti = 0;
    await Promise.all(nomi.map(n => new Promise((ok, ko) => L.load(`modelli/${n}.glb?v=${window.IMPERI_V || 1}`, g => {
      const o = g.scene;
      o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.material.map) m.material.map.anisotropy = 4; } });
      this.modelli[n] = o;
      progresso(++fatti / nomi.length); ok();
    }, undefined, ko))));
    // soldatini: una mesh sola, colorata per giocatore
    let mesh = null; this.modelli.soldato.traverse(m => { if (m.isMesh && !mesh) mesh = m; });
    const geo = mesh.geometry.clone();
    mesh.updateWorldMatrix(true, false); geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    const bb = geo.boundingBox; geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    const h = bb.max.y - bb.min.y; geo.scale(3.1 / h, 3.1 / h, 3.1 / h);
    geo.rotateY(Math.PI);
    const mat = mesh.material.clone(); mat.color.set('#ffffff');
    this.geoSoldato = geo; this.matSoldato = mat;
    this.soldatini = new THREE.InstancedMesh(geo, mat, 400);
    this.soldatini.castShadow = true; this.soldatini.count = 0;
    this.soldatini.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.soldatini.frustumCulled = false;
    this.scena.add(this.soldatini);
    this.marciatori = new THREE.InstancedMesh(geo, mat, 600);
    this.marciatori.castShadow = true; this.marciatori.count = 0; this.marciatori.frustumCulled = false;
    this.marciatori.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scena.add(this.marciatori);
    this.creaCitta();
  }

  // ---------------- terreno ----------------
  altezza(x, z) {
    const t = terraIn(x, z);
    if (t <= 0) return Math.max(-6, t * 14) - 0.6;
    const k = Math.min(1, t / 0.35);
    const s = this.statoPiuVicino(x, z);
    const clima = CONTINENTI[STATI[s].c].clima;
    const monti = clima === 'freddo' ? 15 : clima === 'deserto' ? 7 : 9;
    let h = 0.5 + k * (rumore(x * 0.045 + 5, z * 0.045 + 9, 5) - 0.32) * monti * 1.6 + k * 1.2;
    h = Math.max(0.5, h);
    // la città è in piano
    const d = Math.hypot(x - STATI[s].x, z - STATI[s].z);
    const piano = 1.4;
    const f = THREE.MathUtils.smoothstep(d, 11, 19);
    return piano + (h - piano) * f;
  }
  statoPiuVicino(x, z) {
    let b = 0, bd = 1e9;
    for (let k = 0; k < STATI.length; k++) { const d = (x - STATI[k].x) ** 2 + (z - STATI[k].z) ** 2; if (d < bd) { bd = d; b = k; } }
    return b;
  }

  creaTerreno() {
    const SX = 240, SZ = 150;
    const geo = new THREE.PlaneGeometry(LARGO, ALTO, SX, SZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const tinte = {
      verde:     ['#7da14a', '#5c8a3a', '#9aa86a'],
      freddo:    ['#7d9a6a', '#57775a', '#a3a89a'],
      deserto:   ['#d9b77a', '#c99c5c', '#e3c995'],
      tropicale: ['#55a23e', '#3e8a35', '#7cb04f'],
    };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = this.altezza(x, z);
      pos.setY(i, h);
      const t = terraIn(x, z);
      const s = this.statoPiuVicino(x, z);
      const clima = CONTINENTI[STATI[s].c].clima;
      const [a, b, d] = tinte[clima];
      if (t <= 0) c.set('#c9b48a').lerp(new THREE.Color('#2f5a6a'), Math.min(1, -t * 3));
      else if (t < 0.05) c.set('#e6d3a3');
      else {
        const n = rumore(x * 0.12 + 40, z * 0.12 + 40, 3);
        c.set(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp((n - 0.4) * 3, 0, 1));
        if (h > 6) c.lerp(new THREE.Color('#8a8276'), THREE.MathUtils.clamp((h - 6) / 3, 0, 1));
        if (clima === 'freddo' && h > 9) c.lerp(new THREE.Color('#f4f6f8'), THREE.MathUtils.clamp((h - 9) / 2, 0, 1));
        if (clima !== 'freddo' && h > 11) c.lerp(new THREE.Color('#eef0f2'), THREE.MathUtils.clamp((h - 11) / 2, 0, 0.8));
        c.lerp(new THREE.Color(d), Math.max(0, 0.06 - t) * 6);
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();

    // dati per disegnare i confini sulla scheda video
    const w = datiWarp();
    const tex = new THREE.DataTexture(w.dati, w.nx, w.nz, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    this.pal = Array.from({ length: 20 }, () => new THREE.Vector4(0.85, 0.82, 0.76, 0));
    this.fx = Array.from({ length: 20 }, () => new THREE.Vector3(0, 0, 0));
    const semi = STATI.map(s => new THREE.Vector2(s.x, s.z));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    const U = this.uniformi;
    Object.assign(U, { uWarp: { value: tex }, uSemi: { value: semi }, uPal: { value: this.pal }, uFx: { value: this.fx } });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMondo;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondo = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vMondo;
uniform sampler2D uWarp; uniform vec2 uSemi[20]; uniform vec4 uPal[20]; uniform vec3 uFx[20]; uniform float uTempo;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 uv = (vMondo.xz + vec2(${LARGO / 2}.0, ${ALTO / 2}.0)) / vec2(${LARGO}.0, ${ALTO}.0);
  vec2 wp = (texture2D(uWarp, uv * vec2(${(LARGO / 2) / (LARGO / 2 + 1)}, ${(ALTO / 2) / (ALTO / 2 + 1)}) + 0.5 / vec2(${LARGO / 2 + 1}.0, ${ALTO / 2 + 1}.0)).rg - 0.5) * ${WARP_AMP}.0;
  vec2 p = vMondo.xz + wp;
  float d1 = 1e9; float d2 = 1e9; int id = 0;
  for (int k = 0; k < 20; k++) {
    float d = distance(p, uSemi[k]);
    if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) { d2 = d; }
  }
  vec4 pal = vec4(0.0); vec3 fx = vec3(0.0);
  for (int k = 0; k < 20; k++) { if (k == id) { pal = uPal[k]; fx = uFx[k]; } }
  float terra = smoothstep(0.35, 0.9, vMondo.y);
  float bordo = 1.0 - smoothstep(0.0, 0.9 + fwidth(d2 - d1) * 1.5, (d2 - d1));
  float tinta = pal.a * 0.46 + fx.x * 0.25 + fx.y * (0.18 + 0.12 * sin(uTempo * 5.0)) + fx.z * 0.12;
  diffuseColor.rgb = mix(diffuseColor.rgb, pal.rgb, tinta * terra);
  vec3 cb = mix(vec3(1.0, 0.98, 0.92), pal.rgb * 0.75, pal.a);
  diffuseColor.rgb = mix(diffuseColor.rgb, cb, bordo * terra * 0.85);
  diffuseColor.rgb += fx.x * terra * 0.06;
}`);
    };
    this.terreno = new THREE.Mesh(geo, mat);
    this.terreno.receiveShadow = true;
    this.scena.add(this.terreno);
  }

  creaAcqua() {
    // dati della costa per l'acqua bassa
    const g = costruisci();
    const dati = new Uint8Array(g.nx * g.nz * 4);
    for (let i = 0; i < g.nx * g.nz; i++) {
      const v = THREE.MathUtils.clamp((g.terra[i] + 0.6) / 1.2, 0, 1) * 255;
      dati[i * 4] = v; dati[i * 4 + 1] = v; dati[i * 4 + 2] = v; dati[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(dati, g.nx, g.nz, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const U = this.uniformi;
    U.uCosta = { value: tex };
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uSole: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, fogColor: { value: new THREE.Color('#a9d0ea') }, fogNear: { value: 380 }, fogFar: { value: 900 } },
      fog: true,
      vertexShader: `
varying vec3 vP; varying float vFog;
#include <fog_pars_vertex>
void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
      fragmentShader: `
uniform sampler2D uCosta; uniform float uTempo; uniform vec3 uSole;
varying vec3 vP;
#include <fog_pars_fragment>
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec2 uv = (vP.xz + vec2(${LARGO / 2}.0, ${ALTO / 2}.0)) / vec2(${LARGO}.0, ${ALTO}.0);
  float t = -1.0;
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) t = texture2D(uCosta, uv).r * 1.2 - 0.6;
  float lontano = smoothstep(0.0, 0.12, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  t = mix(-0.6, t, lontano);
  float basso = smoothstep(-0.45, 0.0, t);
  vec3 profondo = vec3(0.05, 0.27, 0.45);
  vec3 medio = vec3(0.09, 0.45, 0.62);
  vec3 bassa = vec3(0.30, 0.74, 0.76);
  vec3 c = mix(profondo, medio, smoothstep(-0.6, -0.2, t));
  c = mix(c, bassa, basso * basso);
  vec2 q = vP.xz * 0.18;
  float onde = n(q + vec2(uTempo * 0.35, uTempo * 0.2)) * 0.5 + n(q * 2.3 - vec2(uTempo * 0.3, -uTempo * 0.25)) * 0.5;
  vec3 nn = normalize(vec3((onde - 0.5) * 0.35, 1.0, (n(q * 1.7 + uTempo * 0.3) - 0.5) * 0.35));
  vec3 vista = normalize(cameraPosition - vP);
  vec3 r = reflect(-uSole, nn);
  float spec = pow(max(dot(r, vista), 0.0), 60.0) * 0.9;
  float fres = pow(1.0 - max(vista.y, 0.0), 3.0) * 0.35;
  c += vec3(1.0, 0.97, 0.9) * spec + vec3(0.75, 0.88, 1.0) * fres;
  float schiuma = smoothstep(-0.06, -0.01, t) * (0.55 + 0.45 * sin(uTempo * 2.0 + vP.x * 0.4 + vP.z * 0.3));
  c = mix(c, vec3(0.95, 0.98, 1.0), schiuma * 0.7);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    });
    const acqua = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1400, 1, 1), mat);
    acqua.rotation.x = -Math.PI / 2; acqua.position.y = 0;
    this.scena.add(acqua);
    this.acqua = acqua;
  }

  creaRotte() {
    // linee tratteggiate per i passaggi via mare
    const mat = new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 2.2, gapSize: 1.6, transparent: true, opacity: 0.75 });
    for (const [a, b] of MARE) {
      const A = STATI[a], B = STATI[b];
      const p0 = this.puntoCosta(a, b), p1 = this.puntoCosta(b, a);
      const curva = new THREE.QuadraticBezierCurve3(new THREE.Vector3(p0.x, 0.4, p0.z), new THREE.Vector3((p0.x + p1.x) / 2, 0.4, (p0.z + p1.z) / 2), new THREE.Vector3(p1.x, 0.4, p1.z));
      const geo = new THREE.BufferGeometry().setFromPoints(curva.getPoints(40));
      const linea = new THREE.Line(geo, mat); linea.computeLineDistances();
      this.scena.add(linea);
    }
  }
  puntoCosta(a, b) {
    // l'ultimo punto di terra dello stato a, andando verso b
    const A = STATI[a], B = STATI[b];
    let last = { x: A.x, z: A.z };
    for (let t = 0; t <= 1; t += 0.01) {
      const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
      if (terraIn(x, z) > 0 && statoIn(x, z) === a) last = { x, z }; else if (t > 0.1) break;
    }
    return last;
  }

  creaAlberi() {
    const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const pini = [], tondi = [], palme = [];
    for (let i = 0; i < 14000 && (pini.length + tondi.length + palme.length) < 5200; i++) {
      const x = (rnd() - 0.5) * LARGO, z = (rnd() - 0.5) * ALTO;
      const t = terraIn(x, z);
      if (t < 0.1) continue;
      const s = this.statoPiuVicino(x, z);
      if (Math.hypot(x - STATI[s].x, z - STATI[s].z) < 17) continue;
      const h = this.altezza(x, z);
      if (h > 10) continue;
      const clima = CONTINENTI[STATI[s].c].clima;
      const bosco = rumore(x * 0.07 + 300, z * 0.07 + 100, 3);
      if (bosco < (clima === 'deserto' ? 0.62 : 0.47)) continue;
      const item = { x, z, y: h, s: 0.8 + rnd() * 0.7, r: rnd() * 6.28 };
      if (clima === 'freddo' || h > 6) pini.push(item);
      else if (clima === 'tropicale' || clima === 'deserto') (rnd() < 0.6 ? palme : tondi).push(item);
      else (rnd() < 0.3 ? pini : tondi).push(item);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const fai = (geo, mat, lista) => {
      const im = new THREE.InstancedMesh(geo, mat, lista.length);
      lista.forEach((a, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.r); sc.setScalar(a.s); p.set(a.x, a.y - 0.1, a.z); m.compose(p, q, sc); im.setMatrixAt(i, m); });
      im.castShadow = true; im.receiveShadow = true;
      this.scena.add(im);
    };
    const unisci = (parti) => {
      // unisce geometrie colorate in una sola
      const geos = parti.map(([g, colore]) => {
        const gg = g.toNonIndexed(); const n = gg.attributes.position.count;
        const cc = new Float32Array(n * 3); const c = new THREE.Color(colore);
        for (let i = 0; i < n; i++) { const v = 0.85 + Math.random() * 0.3; cc[i * 3] = c.r * v; cc[i * 3 + 1] = c.g * v; cc[i * 3 + 2] = c.b * v; }
        gg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); return gg;
      });
      const tot = geos.reduce((s, g) => s + g.attributes.position.count, 0);
      const P = new Float32Array(tot * 3), C = new Float32Array(tot * 3); let o = 0;
      for (const g of geos) { P.set(g.attributes.position.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
      out.computeVertexNormals(); return out;
    };
    const tronco = new THREE.CylinderGeometry(0.16, 0.24, 1.4, 6).translate(0, 0.7, 0);
    const pino = unisci([[tronco, '#6b4a2f'], [new THREE.ConeGeometry(1.1, 2.2, 7).translate(0, 2.1, 0), '#2f5e3a'], [new THREE.ConeGeometry(0.85, 1.8, 7).translate(0, 3.0, 0), '#376b42'], [new THREE.ConeGeometry(0.55, 1.3, 7).translate(0, 3.8, 0), '#3f7748']]);
    const tondo = unisci([[tronco, '#6b4a2f'], [new THREE.IcosahedronGeometry(1.2, 1).translate(0, 2.3, 0), '#4f8a3a'], [new THREE.IcosahedronGeometry(0.8, 1).translate(0.6, 2.9, 0.2), '#5d9842'], [new THREE.IcosahedronGeometry(0.75, 1).translate(-0.5, 2.7, -0.4), '#47803a']]);
    const foglia = (a) => new THREE.ConeGeometry(0.35, 2.0, 4).rotateZ(Math.PI / 2.4).translate(0.9, 3.1, 0).rotateY(a);
    const palma = unisci([[new THREE.CylinderGeometry(0.12, 0.2, 3.2, 6).translate(0, 1.6, 0).rotateZ(0.12), '#8a6a45'], ...[0, 1.25, 2.5, 3.75, 5].map(a => [foglia(a), '#4c9a3c'])]);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    fai(pino, mat, pini); fai(tondo, mat, tondi); fai(palma, mat, palme);
  }

  // ---------------- città ----------------
  creaCitta() {
    for (let k = 0; k < STATI.length; k++) {
      const s = STATI[k];
      const g = new THREE.Group();
      g.position.set(s.x, 1.4, s.z);
      this.scena.add(g);
      // piazza, strade e lotti
      const pietra = new THREE.MeshStandardMaterial({ color: '#c9bfac', roughness: 0.95 });
      const piazza = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40), pietra);
      piazza.rotation.x = -Math.PI / 2; piazza.position.y = 0.05; piazza.receiveShadow = true; g.add(piazza);
      const strada = new THREE.MeshStandardMaterial({ color: '#a39a88', roughness: 0.95 });
      for (let i = 0; i < LOTTI; i++) {
        const [x, z] = POS_LOTTI[i];
        const r = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 5.2), strada);
        r.rotation.x = -Math.PI / 2; r.rotation.z = Math.atan2(x, z);
        r.position.set(x * 0.55, 0.045, z * 0.55); r.receiveShadow = true; g.add(r);
      }
      const lotti = POS_LOTTI.map(([x, z]) => {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshStandardMaterial({ color: '#8f9c6a', roughness: 1, transparent: true, opacity: 0.55 }));
        l.rotation.x = -Math.PI / 2; l.position.set(x, 0.07, z); l.rotation.z = Math.atan2(x, z); l.receiveShadow = true;
        g.add(l); return l;
      });
      // bandiera
      const bg = new THREE.Group(); g.add(bg);
      const asta = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 8), new THREE.MeshStandardMaterial({ color: '#e8e4da', metalness: 0.6, roughness: 0.3 }));
      asta.position.set(0, 4.5, 0); asta.castShadow = true; bg.add(asta);
      const pomo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), new THREE.MeshStandardMaterial({ color: '#e8c35a', metalness: 0.8, roughness: 0.25 }));
      pomo.position.y = 9.1; bg.add(pomo);
      const bandiera = this.creaBandiera(); bandiera.position.set(0, 7.9, 0); bg.add(bandiera);
      this.stati3d.push({ g, lotti, edifici: Array(LOTTI).fill(null), tipi: Array(LOTTI).fill(null), palazzo: null, bandiera, bg, base: 1.4 });
    }
  }
  creaBandiera() {
    const geo = new THREE.PlaneGeometry(3.4, 2.1, 12, 6); geo.translate(1.7, 0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTempo: this.uniformi.uTempo, uColore: { value: NEUTRO.clone() }, uFase: { value: Math.random() * 6 } },
      side: THREE.DoubleSide,
      vertexShader: `uniform float uTempo; uniform float uFase; varying vec2 vUv; varying float vOmbra;
        void main(){ vUv = uv; vec3 p = position; float w = sin(p.x * 1.6 - uTempo * 4.0 + uFase) * 0.28 * (p.x / 3.4);
        p.z += w; p.y += sin(p.x * 1.1 - uTempo * 3.0 + uFase) * 0.08 * p.x; vOmbra = 0.8 + w * 0.7;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec3 uColore; varying vec2 vUv; varying float vOmbra;
        void main(){ vec3 c = uColore * vOmbra; float bordo = step(vUv.x, 0.04); c = mix(c, vec3(1.0), bordo * 0.6);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat); m.castShadow = true;
    return m;
  }
  creaEdificio(tipo) {
    const o = this.modelli[tipo].clone(true);
    const bb = new THREE.Box3().setFromObject(o);
    const larg = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    const s = SCALA[tipo] / larg;
    const g = new THREE.Group();
    o.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    g.add(o); g.scale.setScalar(s);
    return g;
  }

  // ---------------- etichette ----------------
  creaEtichette() {
    this.strato = document.createElement('div');
    this.strato.className = 'etichette';
    this.box.appendChild(this.strato);
    STATI.forEach((s, k) => {
      const d = document.createElement('div');
      d.className = 'eti';
      d.innerHTML = `<span class="eti-nome">${s.nome}</span><span class="eti-num">1</span>`;
      this.strato.appendChild(d);
      this.etichette.push({ el: d, num: d.querySelector('.eti-num'), nome: d.querySelector('.eti-nome'), k });
    });
  }

  // ---------------- stato del gioco → scena ----------------
  aggiorna(stato, io, ordini = null) {
    this.ultimo = stato;
    stato.stati.forEach((st, k) => this.aggiornaStato(k, st, stato));
    this.disegnaSoldati(stato, ordini);
  }
  coloreDi(p) { return p >= 0 ? new THREE.Color(COLORI[p]) : NEUTRO.clone(); }
  aggiornaStato(k, st, stato, conAnim = false) {
    const S = this.stati3d[k];
    if (!S) return;
    const c = this.coloreDi(st.o);
    this.pal[k].set(c.r, c.g, c.b, st.o >= 0 ? 1 : 0);
    S.bandiera.material.uniforms.uColore.value.copy(c);
    const e = this.etichette[k];
    e.num.textContent = st.s;
    e.el.style.setProperty('--c', st.o >= 0 ? COLORI[st.o] : '#8b8574');
    e.el.classList.toggle('neutro', st.o < 0);
    e.el.classList.toggle('capitale', !!st.cap);
    // edifici
    if (st.cap && !S.palazzo && this.modelli) {
      S.palazzo = this.creaEdificio('palazzo'); S.palazzo.position.set(0, 0, 0); S.palazzo.rotation.y = 0; S.g.add(S.palazzo);
      S.bg.position.set(10.5, 0, 0);
    }
    for (let i = 0; i < LOTTI; i++) {
      const t = st.l[i];
      if (S.tipi[i] === t) continue;
      if (S.edifici[i]) { S.g.remove(S.edifici[i]); S.edifici[i] = null; }
      S.tipi[i] = t;
      if (t && this.modelli) {
        const ed = this.creaEdificio(t);
        const [x, z] = POS_LOTTI[i];
        ed.position.set(x, 0.05, z);
        ed.rotation.y = Math.atan2(-x, -z);
        S.g.add(ed); S.edifici[i] = ed;
        if (conAnim) this.animaComparsa(ed);
      }
      S.lotti[i].visible = !t;
    }
  }

  disegnaSoldati(stato, ordini = null) {
    if (!this.soldatini) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    let n = 0;
    stato.stati.forEach((st, k) => {
      const s = STATI[k];
      const quanti = Math.min(st.s, 12);
      const c = this.coloreDi(st.o);
      for (let i = 0; i < quanti; i++) {
        const fila = Math.floor(i / 4), col = i % 4;
        const px = s.x - 3 + col * 2, pz = s.z + 12.5 + fila * 2;
        p.set(px, Math.max(1.45, this.altezza(px, pz)), pz);
        q.setFromAxisAngle(v3.set(0, 1, 0), 0);
        m.compose(p, q, sc);
        this.soldatini.setMatrixAt(n, m); this.soldatini.setColorAt(n, c); n++;
      }
    });
    this.soldatini.count = n;
    this.soldatini.instanceMatrix.needsUpdate = true;
    if (this.soldatini.instanceColor) this.soldatini.instanceColor.needsUpdate = true;
  }

  // evidenzia lo stato scelto e i vicini che si possono attaccare
  evidenzia(sel, bersagli = []) {
    this.selez = sel; this.bersagli = bersagli;
    this.fx.forEach((f, k) => { f.x = k === sel ? 1 : 0; f.y = bersagli.includes(k) ? 1 : 0; f.z = k === this.sopra ? 1 : 0; });
    this.stati3d.forEach((S, k) => S.lotti.forEach(l => { l.material.color.set(k === sel ? '#f3d27a' : '#8f9c6a'); l.material.opacity = k === sel ? 0.9 : 0.55; }));
  }

  // ---------------- frecce ----------------
  centro(k) { const s = STATI[k]; return new THREE.Vector3(s.x, 1.4, s.z); }
  curva(a, b) {
    const A = this.centro(a), B = this.centro(b);
    const d = A.distanceTo(B);
    const M = A.clone().lerp(B, 0.5); M.y = 6 + d * 0.22;
    const dir = B.clone().sub(A).normalize();
    A.addScaledVector(dir, 5.5); B.addScaledVector(dir, -6.5); A.y = B.y = 4;
    return new THREE.QuadraticBezierCurve3(A, M, B);
  }
  creaFreccia(a, b, colore, n, opz = {}) {
    const curva = this.curva(a, b);
    const geo = new THREE.TubeGeometry(curva, 48, opz.spessa ? 0.75 : 0.55, 10, false);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTempo: this.uniformi.uTempo, uColore: { value: new THREE.Color(colore) }, uVis: { value: 1 } },
      transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTempo; uniform vec3 uColore; uniform float uVis; varying vec2 vUv;
        void main(){ float s = step(0.45, fract(vUv.x * 9.0 - uTempo * 1.6)); vec3 c = mix(uColore, vec3(1.0), s * 0.35);
        float a = smoothstep(0.0, 0.05, vUv.x) * uVis * 0.92; if (vUv.x > uVis) discard; gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
        }`,
    });
    const tubo = new THREE.Mesh(geo, mat);
    const punta = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 14), new THREE.MeshStandardMaterial({ color: colore, emissive: colore, emissiveIntensity: 0.35, transparent: true }));
    const fine = curva.getPoint(1), dir = curva.getTangent(1);
    punta.position.copy(fine).addScaledVector(dir, 1.2);
    punta.quaternion.setFromUnitVectors(v3.set(0, 1, 0), dir.clone().normalize());
    const g = new THREE.Group(); g.add(tubo, punta);
    this.scena.add(g);
    const eti = document.createElement('div'); eti.className = 'eti-freccia'; eti.textContent = n; eti.style.setProperty('--c', colore);
    this.strato.appendChild(eti);
    const f = { g, tubo, punta, eti, curva, mid: curva.getPoint(0.5), a, b };
    this.frecce.push(f);
    return f;
  }
  togliFreccia(f) {
    this.scena.remove(f.g); f.tubo.geometry.dispose(); f.eti.remove();
    this.frecce = this.frecce.filter(x => x !== f);
  }
  togliFrecce() { [...this.frecce].forEach(f => this.togliFreccia(f)); }
  mostraOrdini(lista) {
    // lista: [{a, b, n, colore}]
    this.togliFrecce();
    for (const o of lista) this.creaFreccia(o.a, o.b, o.colore, o.n);
  }

  // ---------------- effetti ----------------
  texFumo() {
    if (this._fumo) return this._fumo;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d'); const gr = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    this._fumo = new THREE.CanvasTexture(cv); return this._fumo;
  }
  esplosione(pos, colore = '#ffb347', forza = 1) {
    const tex = this.texFumo();
    for (let i = 0; i < 14 * forza; i++) {
      const fuoco = i < 5 * forza;
      const m = new THREE.SpriteMaterial({ map: tex, color: fuoco ? colore : '#8c8780', transparent: true, depthWrite: false, opacity: 0.95, blending: fuoco ? THREE.AdditiveBlending : THREE.NormalBlending });
      const sp = new THREE.Sprite(m);
      sp.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4));
      const s = (fuoco ? 3 : 4) + Math.random() * 3; sp.scale.setScalar(s);
      this.scena.add(sp);
      this.particelle.push({ sp, v: new THREE.Vector3((Math.random() - 0.5) * 7, 4 + Math.random() * 7, (Math.random() - 0.5) * 7), vita: 0, durata: fuoco ? 0.6 : 1.4 + Math.random(), s, cresce: fuoco ? 1.5 : 2.6 });
    }
    // lampo
    const luce = new THREE.PointLight(colore, 60 * forza, 40, 2);
    luce.position.copy(pos).add(new THREE.Vector3(0, 4, 0));
    this.scena.add(luce);
    this.anima(0.5, t => { luce.intensity = 60 * forza * (1 - t); }, () => this.scena.remove(luce));
    this.scossa = Math.max(this.scossa || 0, 0.6 * forza);
  }
  anello(pos, colore) {
    const m = new THREE.Mesh(new THREE.RingGeometry(1, 1.8, 48), new THREE.MeshBasicMaterial({ color: colore, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.copy(pos); m.position.y += 0.6;
    this.scena.add(m);
    this.anima(1.4, t => { const s = 1 + t * 16; m.scale.set(s, s, s); m.material.opacity = 1 - t; }, () => { this.scena.remove(m); m.geometry.dispose(); });
  }
  monete(k, testo, colore = '#ffd54a') {
    const d = document.createElement('div'); d.className = 'galleggia'; d.textContent = testo; d.style.color = colore;
    this.strato.appendChild(d);
    const p = this.centro(k); p.y += 12;
    this.anima(1.8, t => { const q = p.clone(); q.y += t * 8; this.proietta(q, d, 0); d.style.opacity = t < 0.75 ? 1 : (1 - t) * 4; }, () => d.remove());
  }
  animaComparsa(obj) {
    const s0 = obj.scale.x;
    obj.scale.setScalar(0.001);
    this.anima(0.7, t => { const e = 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); obj.scale.setScalar(Math.max(0.001, s0 * e)); });
    const p = new THREE.Vector3(); obj.getWorldPosition(p);
    const tex = this.texFumo();
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#d8cfbf', transparent: true, depthWrite: false, opacity: 0.8 }));
      sp.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 4, 0.5, (Math.random() - 0.5) * 4));
      this.scena.add(sp);
      this.particelle.push({ sp, v: new THREE.Vector3((Math.random() - 0.5) * 4, 1.5, (Math.random() - 0.5) * 4), vita: 0, durata: 1.1, s: 2.5, cresce: 2 });
    }
  }
  anima(durata, passo, fine) { this.animazioni.push({ t: 0, durata, passo, fine }); }
  attendi(s) { return new Promise(ok => this.anima(s, () => {}, ok)); }

  // soldatini che marciano lungo le frecce
  marcia(lista, durata = 1.8) {
    // lista: [{curva, n, colore}]
    return new Promise(ok => {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
      const gruppi = lista.map(x => ({ ...x, c: new THREE.Color(x.colore), quanti: Math.min(6, Math.max(1, x.n)) }));
      this.anima(durata, t => {
        let i = 0;
        for (const gr of gruppi) {
          for (let j = 0; j < gr.quanti; j++) {
            const tt = THREE.MathUtils.clamp(t * 1.15 - j * 0.035, 0, 1);
            const p = gr.curva.getPoint(tt);
            const dir = gr.curva.getTangent(tt);
            const lato = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
            p.addScaledVector(lato, ((j % 3) - 1) * 1.1);
            p.y += Math.abs(Math.sin(tt * 40 + j)) * 0.35 - 1.2;
            q.setFromAxisAngle(v3.set(0, 1, 0), Math.atan2(dir.x, dir.z));
            m.compose(p, q, sc);
            this.marciatori.setMatrixAt(i, m); this.marciatori.setColorAt(i, gr.c); i++;
          }
        }
        this.marciatori.count = i;
        this.marciatori.instanceMatrix.needsUpdate = true;
        if (this.marciatori.instanceColor) this.marciatori.instanceColor.needsUpdate = true;
      }, () => { this.marciatori.count = 0; ok(); });
    });
  }

  // ---------------- telecamera ----------------
  controlli() {
    const el = this.r.domElement;
    let giu = null, mosso = false, bottone = 0;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { giu = { x: e.clientX, y: e.clientY, vx: this.vista.x, vz: this.vista.z, yaw: this.vista.yaw }; mosso = false; bottone = e.button; el.setPointerCapture(e.pointerId); this.vista.voluto = null; });
    el.addEventListener('pointermove', e => {
      if (giu) {
        const dx = e.clientX - giu.x, dy = e.clientY - giu.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) mosso = true;
        if (!mosso) return;
        if (bottone === 2) { this.vista.yaw = giu.yaw - dx * 0.005; return; }
        const k = this.vista.dist / el.clientHeight * 1.25;
        const c = Math.cos(this.vista.yaw), s = Math.sin(this.vista.yaw);
        this.vista.x = giu.vx - (dx * c + dy * s) * k;
        this.vista.z = giu.vz - (-dx * s + dy * c) * k;
        this.limita();
        el.style.cursor = 'grabbing';
      } else {
        const k = this.scegli(e);
        if (k !== this.sopra) { this.sopra = k; this.evidenzia(this.selez, this.bersagli); this.onSopra(k); }
        el.style.cursor = k >= 0 ? 'pointer' : 'grab';
      }
    });
    el.addEventListener('pointerup', e => {
      if (giu && !mosso && bottone === 0) this.onClick(this.scegli(e), e);
      giu = null; el.style.cursor = 'grab';
    });
    el.addEventListener('wheel', e => {
      e.preventDefault();
      this.vista.voluto = null;
      const trackpad = !e.ctrlKey && (e.deltaX !== 0 || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 30);
      if (trackpad) {
        const k = this.vista.dist / el.clientHeight * 1.1;
        const c = Math.cos(this.vista.yaw), s = Math.sin(this.vista.yaw);
        this.vista.x += (e.deltaX * c + e.deltaY * s) * k;
        this.vista.z += (-e.deltaX * s + e.deltaY * c) * k;
      } else {
        const f = Math.exp((e.ctrlKey ? e.deltaY * 0.012 : e.deltaY * 0.0016));
        // zoom verso il punto sotto il mouse
        const p = this.puntoSuTerra(e);
        const d0 = this.vista.dist;
        this.vista.dist = THREE.MathUtils.clamp(d0 * f, 45, 420);
        if (p) { const r = 1 - this.vista.dist / d0; this.vista.x += (p.x - this.vista.x) * r; this.vista.z += (p.z - this.vista.z) * r; }
      }
      this.limita();
    }, { passive: false });
    window.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      const k = this.vista.dist * 0.08;
      if (e.key === 'ArrowLeft' || e.key === 'a') this.vista.x -= k;
      if (e.key === 'ArrowRight' || e.key === 'd') this.vista.x += k;
      if (e.key === 'ArrowUp' || e.key === 'w') this.vista.z -= k;
      if (e.key === 'ArrowDown' || e.key === 's') this.vista.z += k;
      if (e.key === '+' || e.key === '=') this.zoom(0.8);
      if (e.key === '-') this.zoom(1.25);
      this.limita();
    });
  }
  zoom(f) { this.vista.voluto = null; this.vista.dist = THREE.MathUtils.clamp(this.vista.dist * f, 45, 420); }
  limita() { this.vista.x = THREE.MathUtils.clamp(this.vista.x, -LARGO / 2 + 20, LARGO / 2 - 20); this.vista.z = THREE.MathUtils.clamp(this.vista.z, -ALTO / 2 + 10, ALTO / 2 - 10); }
  volaA(k, dist = 95) { const s = STATI[k]; this.vista.voluto = { x: s.x, z: s.z + 4, dist }; }
  volaPunto(x, z, dist) { this.vista.voluto = { x, z, dist }; }
  puntoSuTerra(e) {
    const r = this.r.domElement.getBoundingClientRect();
    const m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(m, this.cam);
    const hit = ray.intersectObject(this.terreno, false)[0];
    if (hit) return hit.point;
    const t = -ray.ray.origin.y / ray.ray.direction.y;
    return t > 0 ? ray.ray.origin.clone().addScaledVector(ray.ray.direction, t) : null;
  }
  scegli(e) {
    const p = this.puntoSuTerra(e);
    if (!p) return -1;
    // vicino a una città conta sempre
    for (let k = 0; k < STATI.length; k++) if (Math.hypot(p.x - STATI[k].x, p.z - STATI[k].z) < 13) return k;
    return statoIn(p.x, p.z);
  }
  ridimensiona() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    this.r.setSize(w, h, false);
    this.r.domElement.style.width = w + 'px'; this.r.domElement.style.height = h + 'px';
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  proietta(p, el, alzata = 0) {
    v3.copy(p); v3.y += alzata; v3.project(this.cam);
    const w = this.box.clientWidth, h = this.box.clientHeight;
    const vis = v3.z < 1 && v3.x > -1.2 && v3.x < 1.2 && v3.y > -1.2 && v3.y < 1.2;
    el.style.display = vis ? '' : 'none';
    if (vis) el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * w}px, ${(-v3.y * 0.5 + 0.5) * h}px) translate(-50%, -50%)`;
  }

  frame() {
    const dt = Math.min(0.05, this.orologio.getDelta());
    this.tempo += dt; this.uniformi.uTempo.value = this.tempo;
    const V = this.vista;
    if (V.voluto) {
      const k = 1 - Math.pow(0.03, dt);
      V.x += (V.voluto.x - V.x) * k; V.z += (V.voluto.z - V.z) * k; V.dist += (V.voluto.dist - V.dist) * k;
      if (Math.abs(V.voluto.dist - V.dist) < 0.5 && Math.hypot(V.voluto.x - V.x, V.voluto.z - V.z) < 0.5) V.voluto = null;
    }
    if (this.giro) V.yaw += dt * 0.04;
    const zoomK = THREE.MathUtils.clamp((V.dist - 45) / (420 - 45), 0, 1);
    const incl = THREE.MathUtils.lerp(0.62, 1.08, zoomK);
    const cx = V.x + Math.sin(V.yaw) * Math.cos(incl) * V.dist;
    const cz = V.z + Math.cos(V.yaw) * Math.cos(incl) * V.dist;
    const cy = Math.sin(incl) * V.dist;
    this.cam.position.set(cx, cy, cz);
    if (this.scossa > 0) { this.cam.position.x += (Math.random() - 0.5) * this.scossa * 2; this.cam.position.y += (Math.random() - 0.5) * this.scossa * 2; this.scossa -= dt * 1.5; }
    this.cam.lookAt(V.x, 0, V.z);
    // ombre che seguono la vista
    const ombraR = THREE.MathUtils.clamp(V.dist * 0.45, 40, 150);
    const sc = this.sole.shadow.camera;
    if (sc.right !== ombraR) { sc.left = -ombraR; sc.right = ombraR; sc.top = ombraR; sc.bottom = -ombraR; sc.updateProjectionMatrix(); }
    this.sole.position.set(V.x + 90, 160, V.z + 60); this.sole.target.position.set(V.x, 0, V.z);
    this.scena.fog.near = V.dist * 1.2; this.scena.fog.far = V.dist * 3.2 + 200;

    // animazioni
    for (const a of [...this.animazioni]) {
      a.t += dt; const t = Math.min(1, a.t / a.durata);
      a.passo(t);
      if (t >= 1) { this.animazioni.splice(this.animazioni.indexOf(a), 1); a.fine && a.fine(); }
    }
    for (const p of [...this.particelle]) {
      p.vita += dt; const t = p.vita / p.durata;
      if (t >= 1) { this.scena.remove(p.sp); p.sp.material.dispose(); this.particelle.splice(this.particelle.indexOf(p), 1); continue; }
      p.sp.position.addScaledVector(p.v, dt); p.v.multiplyScalar(0.94);
      p.sp.scale.setScalar(p.s * (1 + t * p.cresce)); p.sp.material.opacity = (1 - t) * 0.9;
    }
    // etichette
    const vicino = V.dist < 200;
    for (const e of this.etichette) {
      const p = this.centro(e.k);
      this.proietta(p, e.el, 13);
      e.el.classList.toggle('piccola', !vicino);
      e.el.classList.toggle('sel', e.k === this.selez);
      e.el.classList.toggle('bers', this.bersagli.includes(e.k));
    }
    for (const f of this.frecce) this.proietta(f.mid, f.eti, 2.5);
    this.r.render(this.scena, this.cam);
  }
}
