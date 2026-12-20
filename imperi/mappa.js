// Imperi: il mondo (uguale per tutti i giocatori, niente casualità)
export const LARGO = 480, ALTO = 300;          // misure del mondo
export const PASSO = 1;                          // una cella = 1 unità

export const CONTINENTI = [
  { nome: 'Nordia',  clima: 'freddo' },
  { nome: 'Ponente', clima: 'verde' },
  { nome: 'Centro',  clima: 'verde' },
  { nome: 'Levante', clima: 'deserto' },
  { nome: 'Meridia', clima: 'tropicale' },
];

// x, z, continente
export const STATI = [
  { nome: 'Borealia',    x: -175, z: -98,  c: 0 },
  { nome: 'Fiordia',     x: -128, z: -112, c: 0 },
  { nome: 'Gelandia',    x: -160, z: -55,  c: 0 },
  { nome: 'Ventosa',     x: -110, z: -68,  c: 0 },
  { nome: 'Valverde',    x: -178, z: 40,   c: 1 },
  { nome: 'Baia Rossa',  x: -150, z: 95,   c: 1 },
  { nome: 'Costalunga',  x: -128, z: 35,   c: 1 },
  { nome: 'Pianadoro',   x: -105, z: 82,   c: 1 },
  { nome: 'Capitalia',   x: -12,  z: -40,  c: 2 },
  { nome: 'Montalto',    x: 35,   z: -58,  c: 2 },
  { nome: 'Fontenova',   x: -22,  z: 8,    c: 2 },
  { nome: 'Ferrovia',    x: 28,   z: -6,   c: 2 },
  { nome: 'Sabbiadoro',  x: 122,  z: -102, c: 3 },
  { nome: 'Petrolia',    x: 170,  z: -85,  c: 3 },
  { nome: 'Altopiano',   x: 128,  z: -55,  c: 3 },
  { nome: 'Miraggio',    x: 180,  z: -36,  c: 3 },
  { nome: 'Palmeria',    x: 70,   z: 75,   c: 4 },
  { nome: 'Tropicana',   x: 112,  z: 100,  c: 4 },
  { nome: 'Vulcania',    x: 158,  z: 72,   c: 4 },
  { nome: 'Corallia',    x: 112,  z: 52,   c: 4 },
];

// collegamenti via mare (come le linee tratteggiate del Risiko)
export const MARE = [[2, 4], [3, 8], [6, 10], [9, 12], [11, 19], [10, 16], [15, 18], [7, 16]];

// le capitali di partenza: dipendono da quanti giocatori ci sono (posti lontani e giusti)
export const CAPITALI_PER = {
  2: [5, 12],
  3: [5, 12, 17],
  4: [1, 12, 4, 17],
  5: [1, 13, 4, 17, 10],
};

// rumore semplice e deterministico
function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function liscio(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function rumore(x, y, ott = 4) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < ott; i++) { s += amp * liscio(x * f, y * f); amp *= 0.5; f *= 2.03; }
  return s; // 0..1 circa
}

const R_STATO = 31;
let cache = null;

// campo di deformazione dei confini (salvato a 8 bit: lo usa anche la scheda video, così i confini coincidono)
export const WARP_PASSO = 2, WARP_AMP = 44;
const WNX = LARGO / WARP_PASSO + 1, WNZ = ALTO / WARP_PASSO + 1;
let warp = null;
function preparaWarp() {
  if (warp) return warp;
  warp = new Uint8Array(WNX * WNZ * 4);
  for (let j = 0; j < WNZ; j++) for (let i = 0; i < WNX; i++) {
    const x = -LARGO / 2 + i * WARP_PASSO, z = -ALTO / 2 + j * WARP_PASSO;
    const o = (j * WNX + i) * 4;
    warp[o] = Math.round(rumore(x * 0.03 + 11, z * 0.03 + 3) * 255);
    warp[o + 1] = Math.round(rumore(x * 0.03 + 71, z * 0.03 + 19) * 255);
    warp[o + 2] = 0; warp[o + 3] = 255;
  }
  return warp;
}
export function datiWarp() { return { dati: preparaWarp(), nx: WNX, nz: WNZ }; }
export function warpIn(x, z) {
  const w = preparaWarp();
  let fi = (x + LARGO / 2) / WARP_PASSO, fj = (z + ALTO / 2) / WARP_PASSO;
  fi = Math.max(0, Math.min(WNX - 1.001, fi)); fj = Math.max(0, Math.min(WNZ - 1.001, fj));
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
  const g = (ii, jj, c) => w[(jj * WNX + ii) * 4 + c] / 255;
  const b = c => (g(i, j, c) * (1 - u) + g(i + 1, j, c) * u) * (1 - v) + (g(i, j + 1, c) * (1 - u) + g(i + 1, j + 1, c) * u) * v;
  return [(b(0) - 0.5) * WARP_AMP, (b(1) - 0.5) * WARP_AMP];
}
function piuVicino(px, pz) {
  let best = 0, bd = 1e9;
  for (let k = 0; k < STATI.length; k++) {
    const d = (px - STATI[k].x) ** 2 + (pz - STATI[k].z) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

// griglia: per ogni cella l'indice dello stato (o 255 = mare) e quanto è terra
export function costruisci() {
  if (cache) return cache;
  const nx = LARGO / PASSO, nz = ALTO / PASSO;
  const id = new Uint8Array(nx * nz).fill(255);
  const terra = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = -LARGO / 2 + (i + 0.5) * PASSO, z = -ALTO / 2 + (j + 0.5) * PASSO;
      const [dx, dz] = warpIn(x, z);
      const px = x + dx, pz = z + dz;
      const best = piuVicino(px, pz);
      let somma = 0;
      for (let k = 0; k < STATI.length; k++) {
        const s = STATI[k];
        if (s.c !== STATI[best].c) continue;
        const d2 = (px - s.x) ** 2 + (pz - s.z) ** 2;
        somma += Math.exp(-d2 / (2 * 22 * 22));
      }
      const valore = somma - 0.42 + (rumore(x * 0.06, z * 0.06) - 0.5) * 0.55 + (rumore(x * 0.2, z * 0.2) - 0.5) * 0.12;
      const idx = j * nx + i;
      terra[idx] = valore;
      if (valore > 0) id[idx] = best;
    }
  }
  const vicini = STATI.map(() => new Set());
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = id[j * nx + i], b = id[j * nx + i + 1], c = id[(j + 1) * nx + i];
    if (a !== 255 && b !== 255 && a !== b) { vicini[a].add(b); vicini[b].add(a); }
    if (a !== 255 && c !== 255 && a !== c) { vicini[a].add(c); vicini[c].add(a); }
  }
  for (const [a, b] of MARE) { vicini[a].add(b); vicini[b].add(a); }
  cache = { nx, nz, id, terra, vicini: vicini.map(s => [...s].sort((a, b) => a - b)) };
  return cache;
}
// quanto è terra in un punto qualsiasi (interpolato)
export function terraIn(x, z) {
  const g = costruisci();
  let fi = (x + LARGO / 2) / PASSO - 0.5, fj = (z + ALTO / 2) / PASSO - 0.5;
  fi = Math.max(0, Math.min(g.nx - 1.001, fi)); fj = Math.max(0, Math.min(g.nz - 1.001, fj));
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
  const t = (ii, jj) => g.terra[jj * g.nx + ii];
  return (t(i, j) * (1 - u) + t(i + 1, j) * u) * (1 - v) + (t(i, j + 1) * (1 - u) + t(i + 1, j + 1) * u) * v;
}
export function statoVicinoA(x, z) { const [dx, dz] = warpIn(x, z); return piuVicino(x + dx, z + dz); }

export function vicini(k) { return costruisci().vicini[k]; }
export function sonoVicini(a, b) { return costruisci().vicini[a].includes(b); }
export function viaMare(a, b) { return MARE.some(([x, y]) => (x === a && y === b) || (x === b && y === a)); }
export function statoIn(x, z) {
  if (terraIn(x, z) <= 0) return -1;
  return statoVicinoA(x, z);
}
