// Suoni fatti col codice (gratis) + musica di sottofondo.
const Suoni = (() => {
  let ctx = null, acceso = localStorage.getItem('metropoli_audio') !== 'no';
  const musica = new Audio('audio/musica.mp3'); musica.loop = true; musica.volume = 0.3; musica.preload = 'none';
  function c() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  function nota(f, t0, dur, tipo = 'sine', vol = 0.15, f2) {
    const a = c(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
    o.type = tipo; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function rumore(t0, dur, vol = 0.12, freq = 2500) {
    const a = c(), n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
    s.connect(f).connect(g).connect(a.destination); s.start(a.currentTime + t0);
  }
  const suoni = {
    click: () => nota(900, 0, 0.06, 'triangle', 0.08, 600),
    passo: () => nota(520 + Math.random() * 120, 0, 0.05, 'sine', 0.05),
    carta: () => { rumore(0, 0.12, 0.15, 4000); nota(500, 0.02, 0.1, 'triangle', 0.06, 800); },
    gioca: () => { rumore(0, 0.08, 0.12, 3000); nota(660, 0, 0.12, 'triangle', 0.1); nota(990, 0.08, 0.16, 'triangle', 0.1); },
    soldi: () => { nota(1320, 0, 0.12, 'square', 0.05); nota(1760, 0.07, 0.25, 'square', 0.05); },
    perdi: () => { nota(400, 0, 0.18, 'sawtooth', 0.05, 250); },
    costruisci: () => { nota(120, 0, 0.18, 'sine', 0.3, 60); rumore(0, 0.15, 0.2, 800); nota(880, 0.12, 0.15, 'triangle', 0.07); },
    dadi: () => { for (let i = 0; i < 7; i++) rumore(i * 0.06, 0.05, 0.25, 1800 + Math.random() * 1500); },
    vinci: () => [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.1, 0.3, 'triangle', 0.12)),
    sconfitta: () => [392, 330, 262].forEach((f, i) => nota(f, i * 0.14, 0.3, 'triangle', 0.1)),
    turno: () => { nota(880, 0, 0.25, 'sine', 0.12); nota(1320, 0.12, 0.35, 'sine', 0.1); },
    trasloco: () => { for (let i = 0; i < 4; i++) nota(600 + i * 80, i * 0.07, 0.08, 'triangle', 0.05); },
    fine: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.13, 0.35, 'triangle', 0.12)),
  };
  function suona(n) { if (!acceso || !suoni[n]) return; try { suoni[n](); } catch (e) {} }
  function avviaMusica() { if (acceso && musica.paused) musica.play().catch(() => {}); }
  function aggiornaBottone() { const b = document.getElementById('bAudio'); if (b) { b.textContent = acceso ? '🔊 Audio' : '🔇 Audio'; b.setAttribute('aria-pressed', acceso); } }
  function cambia() { acceso = !acceso; localStorage.setItem('metropoli_audio', acceso ? 'si' : 'no'); if (acceso) { avviaMusica(); suona('click'); } else musica.pause(); aggiornaBottone(); }
  document.addEventListener('pointerdown', e => {
    avviaMusica();
    const b = e.target.closest('button'); if (b && b.id !== 'bAudio') suona('click');
  }, true);
  document.addEventListener('DOMContentLoaded', aggiornaBottone);
  return { suona, cambia, aggiornaBottone };
})();
