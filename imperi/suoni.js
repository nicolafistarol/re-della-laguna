// Imperi: suoni fatti col codice + musica in giro continuo, senza buchi
let ctx = null, master = null, musGain = null, fxGain = null, musica = null, bufMusica = null;
let attivo = localStorage.getItem('imperi_audio') !== '0';

function avvia() {
  if (ctx) return ctx;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = attivo ? 1 : 0; master.connect(ctx.destination);
  musGain = ctx.createGain(); musGain.gain.value = 0.32; musGain.connect(master);
  fxGain = ctx.createGain(); fxGain.gain.value = 0.7; fxGain.connect(master);
  return ctx;
}

export function sblocca() {
  avvia();
  if (ctx.state === 'suspended') ctx.resume();
  if (!musica) caricaMusica();
}

async function caricaMusica() {
  musica = 'carico';
  try {
    const r = await fetch('audio/musica.mp3?v=' + (window.IMPERI_V || 1));
    const ab = await r.arrayBuffer();
    bufMusica = await ctx.decodeAudioData(ab);
    // salto i campioni muti che il formato mp3 aggiunge all'inizio e alla fine
    const d = bufMusica.getChannelData(0);
    let a = 0; while (a < d.length && Math.abs(d[a]) < 1e-4) a++;
    let b = d.length - 1; while (b > a && Math.abs(d[b]) < 1e-4) b--;
    const src = ctx.createBufferSource();
    src.buffer = bufMusica; src.loop = true;
    src.loopStart = a / bufMusica.sampleRate; src.loopEnd = (b + 1) / bufMusica.sampleRate;
    src.connect(musGain); src.start(0, src.loopStart);
    musica = src;
  } catch (e) { musica = null; }
}

export function audioAttivo() { return attivo; }
export function cambiaAudio() {
  attivo = !attivo; localStorage.setItem('imperi_audio', attivo ? '1' : '0');
  avvia(); master.gain.setTargetAtTime(attivo ? 1 : 0, ctx.currentTime, 0.05);
  if (attivo) sblocca();
  return attivo;
}

function tono(freq, durata, { tipo = 'sine', vol = 0.3, attacco = 0.005, quando = 0, verso = null, filtro = null } = {}) {
  if (!ctx || !attivo) return;
  const t = ctx.currentTime + quando;
  const o = ctx.createOscillator(); o.type = tipo; o.frequency.setValueAtTime(freq, t);
  if (verso) o.frequency.exponentialRampToValueAtTime(verso, t + durata);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attacco); g.gain.exponentialRampToValueAtTime(0.0008, t + durata);
  let nodo = o;
  if (filtro) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filtro; o.connect(f); nodo = f; }
  nodo.connect(g); g.connect(fxGain); o.start(t); o.stop(t + durata + 0.05);
}
function rumore(durata, { vol = 0.4, quando = 0, filtro = 1200, tipo = 'lowpass', verso = null } = {}) {
  if (!ctx || !attivo) return;
  const t = ctx.currentTime + quando;
  const n = Math.floor(ctx.sampleRate * durata);
  const b = ctx.createBuffer(1, n, ctx.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = ctx.createBufferSource(); s.buffer = b;
  const f = ctx.createBiquadFilter(); f.type = tipo; f.frequency.setValueAtTime(filtro, t);
  if (verso) f.frequency.exponentialRampToValueAtTime(verso, t + durata);
  const g = ctx.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(fxGain); s.start(t);
}

export const suono = {
  click() { tono(660, 0.07, { tipo: 'triangle', vol: 0.12 }); },
  scegli() { tono(520, 0.09, { tipo: 'triangle', vol: 0.15 }); tono(780, 0.12, { tipo: 'triangle', vol: 0.1, quando: 0.05 }); },
  ordine() { tono(300, 0.15, { tipo: 'sawtooth', vol: 0.08, verso: 600, filtro: 1800 }); rumore(0.2, { vol: 0.12, filtro: 3000, tipo: 'bandpass' }); },
  costruisci() { rumore(0.25, { vol: 0.35, filtro: 500 }); tono(120, 0.25, { vol: 0.3, verso: 60 }); tono(1046, 0.25, { tipo: 'triangle', vol: 0.12, quando: 0.12 }); tono(1568, 0.35, { tipo: 'triangle', vol: 0.1, quando: 0.2 }); },
  soldi() { [1318, 1760, 2093].forEach((f, i) => tono(f, 0.18, { tipo: 'square', vol: 0.05, quando: i * 0.06, filtro: 4000 })); },
  arruola() { tono(220, 0.12, { tipo: 'square', vol: 0.06, filtro: 900 }); tono(330, 0.12, { tipo: 'square', vol: 0.06, quando: 0.1, filtro: 900 }); },
  marcia() {
    for (let i = 0; i < 8; i++) { rumore(0.12, { vol: 0.28, quando: i * 0.2, filtro: i % 2 ? 300 : 180 }); tono(90, 0.12, { vol: 0.25, quando: i * 0.2, verso: 50 }); }
    rumore(1.6, { vol: 0.08, filtro: 6000, tipo: 'bandpass', verso: 2000 });
  },
  battaglia() {
    rumore(1.1, { vol: 0.8, filtro: 900, verso: 80 }); tono(70, 0.9, { vol: 0.5, verso: 30 });
    for (let i = 0; i < 5; i++) rumore(0.08, { vol: 0.25, quando: 0.15 + Math.random() * 0.6, filtro: 3500, tipo: 'bandpass' });
  },
  conquista() {
    const acc = [[392, 494, 587], [523, 659, 784]];
    acc.forEach((a, j) => a.forEach(f => tono(f, j ? 0.9 : 0.28, { tipo: 'sawtooth', vol: 0.07, quando: j * 0.26, filtro: 2400, attacco: 0.02 })));
    tono(130, 1, { tipo: 'triangle', vol: 0.25, quando: 0.26 });
  },
  difesa() { tono(880, 0.5, { tipo: 'triangle', vol: 0.15 }); tono(1320, 0.6, { tipo: 'sine', vol: 0.1, quando: 0.02 }); rumore(0.15, { vol: 0.2, filtro: 5000, tipo: 'highpass' }); },
  perso() { [392, 349, 311, 262].forEach((f, i) => tono(f, 0.4, { tipo: 'sawtooth', vol: 0.06, quando: i * 0.18, filtro: 1500 })); },
  tic() { tono(1200, 0.04, { tipo: 'square', vol: 0.05, filtro: 3000 }); },
  gong() { tono(110, 2.2, { vol: 0.3 }); tono(220, 1.6, { vol: 0.12 }); tono(331, 1.2, { vol: 0.08 }); },
  pronto() { tono(587, 0.1, { tipo: 'triangle', vol: 0.15 }); tono(880, 0.2, { tipo: 'triangle', vol: 0.15, quando: 0.08 }); },
  vittoria() { [523, 659, 784, 1046].forEach((f, i) => tono(f, 0.6, { tipo: 'sawtooth', vol: 0.08, quando: i * 0.15, filtro: 3000 })); tono(130, 2, { tipo: 'triangle', vol: 0.3, quando: 0.45 }); },
};
