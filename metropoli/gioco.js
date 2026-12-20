// Metropoli: schermate, carte e animazioni
'use strict';
{
const GEO = {"ratio":1.7528,"q":[{"c":[50.02,13.44],"p":[[50.0,5.252],[58.41,13.445],[50.04,21.709],[41.63,13.48]]},{"c":[62.371,25.27],"p":[[62.365,17.017],[70.755,25.245],[62.365,33.543],[53.895,25.28]]},{"c":[74.852,37.213],"p":[[74.81,28.922],[83.34,37.255],[74.89,45.588],[66.36,37.185]]},{"c":[87.486,49.352],"p":[[87.335,40.896],[96.085,49.44],[87.575,57.913],[78.865,49.3]]},{"c":[37.638,25.263],"p":[[37.695,17.017],[46.065,25.28],[37.595,33.543],[29.205,25.315]]},{"c":[50.012,37.154],"p":[[50.0,28.852],[58.45,37.15],[50.02,45.518],[41.55,37.22]]},{"c":[62.487,49.208],"p":[[62.465,40.826],[70.955,49.23],[62.425,57.633],[53.975,49.16]]},{"c":[75.058,61.442],"p":[[74.97,52.941],[83.66,61.485],[75.15,69.958],[66.48,61.345]]},{"c":[25.152,37.202],"p":[[25.25,28.922],[33.64,37.185],[25.07,45.518],[16.66,37.255]]},{"c":[37.543,49.193],"p":[[37.635,40.826],[46.025,49.195],[37.555,57.633],[29.005,49.23]]},{"c":[50.007,61.299],"p":[[50.02,52.871],[58.49,61.31],[49.98,69.748],[41.47,61.345]]},{"c":[62.578,73.603],"p":[[62.545,65.056],[71.195,73.669],[62.585,82.143],[54.015,73.564]]},{"c":[12.533,49.329],"p":[[12.705,40.896],[21.095,49.23],[12.425,57.773],[3.955,49.44]]},{"c":[24.948,61.411],"p":[[25.03,52.941],[33.52,61.345],[24.89,69.958],[16.38,61.52]]},{"c":[37.445,73.583],"p":[[37.495,65.056],[46.065,73.529],[37.415,82.143],[28.845,73.669]]},{"c":[50.015,85.897],"p":[[50.02,77.311],[58.65,85.924],[50.02,94.538],[41.43,85.924]]}]};
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = M.COLORI.map(c => c.hex);
const VH = 1000 / GEO.ratio;
const pt = p => [p[0] * 10, p[1] * VH / 100];
const euro = n => n.toLocaleString('it-IT') + ' €';
const wait = ms => new Promise(r => setTimeout(r, ms));
const imgCarta = (id, col) => { const c = M.CARTE[id]; const nome = c.img === 'cantiere' ? 'cantiere' : `${c.img}-${M.COLORI[col].id}`; return `img/${nome}.webp`; };

let mioId; try { mioId = localStorage.getItem('metropoli-id'); } catch (e) {}
if (!mioId) { mioId = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('metropoli-id', mioId); } catch (e) {} }

let S = null, ver = 0, code = '', locale = false;
let cartaSel = -1, ultimoEv = -1, coda = [], animando = false, occupato = false, timerBot = null, ultimoCambio = Date.now();
let soldiMostrati = null, nuovi = new Set();

const io = () => S ? S.giocatori.findIndex(g => g.id === mioId) : -1;
const mioTurno = () => S && S.fase === 'gioco' && S.turno === io();

function avviso(t) { const a = $('avviso'); a.textContent = t; a.classList.add('su'); clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('su'), 2800); }
function mostra(id) { document.querySelectorAll('.schermo').forEach(s => s.classList.toggle('attivo', s.id === id)); }

// ---------- rete ----------
async function agisci(fn) {
  if (!S || occupato) return;
  if (locale) { const e = fn(S); if (e) { avviso(e); return; } ricevuto(); return; }
  occupato = true;
  try {
    const copia = structuredClone(S);
    const e = fn(copia);
    if (e) { avviso(e); return; }
    const v = await Rete.salva(code, ver, copia);
    if (v == null) { avviso('Qualcun altro ha appena giocato: riprova.'); await aggiorna(true); return; }
    S = copia; ver = v; ricevuto();
  } catch (err) { avviso('Connessione persa. Riprovo...'); }
  finally { occupato = false; }
}
async function aggiorna(forza) {
  if (locale || !code) return;
  try {
    if (!forza) { const r = await Rete.leggi(code, true); if (!r || r.version === ver) return; }
    const r = await Rete.leggi(code, false);
    if (r && r.version !== ver) { S = r.state; ver = r.version; ricevuto(); }
  } catch (e) {}
}
setInterval(() => { if (!occupato) aggiorna(false); }, 1000);

function ricevuto() {
  ultimoCambio = Date.now();
  if (S.fase === 'attesa') { disegna(); return; }
  if (ultimoEv < 0) ultimoEv = S.nev; // prima volta: niente animazioni vecchie
  const nuoviEv = S.ev.filter(e => e.id > ultimoEv);
  ultimoEv = S.nev;
  nuovi = new Set(nuoviEv.filter(e => e.t === 'edificio').map(e => e.k + ':' + e.n));
  if (!mioTurno()) cartaSel = -1;
  disegna();
  coda.push(...nuoviEv);
  anima();
}

// ---------- home e sala ----------
function codiceNuovo() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => a[Math.floor(Math.random() * a.length)]).join(''); }
function nome() { const n = $('nome').value.trim(); try { localStorage.setItem('metropoli-nome', n); } catch (e) {} return n || 'Giocatore'; }
try { $('nome').value = localStorage.getItem('metropoli-nome') || ''; } catch (e) {}
const qs = new URLSearchParams(location.search).get('c'); if (qs) $('codice').value = qs.toUpperCase();

$('bSolo').onclick = () => {
  locale = true; code = '';
  S = M.nuovaStanza('SOLO');
  M.aggiungi(S, { id: mioId, nome: nome() });
  ['Marco', 'Giulia', 'Sara'].forEach((n, i) => M.aggiungi(S, { id: 'bot' + i, nome: n, bot: true }));
  M.inizia(S); ricevuto();
};
$('bCrea').onclick = async () => {
  $('homeErr').textContent = '';
  const n = nome();
  for (let t = 0; t < 4; t++) {
    const c = codiceNuovo(), s = M.nuovaStanza(c);
    M.aggiungi(s, { id: mioId, nome: n });
    try { if (await Rete.crea(c, s)) { code = c; S = s; ver = 1; locale = false; history.replaceState(null, '', '?c=' + c); ricevuto(); return; } }
    catch (e) { $('homeErr').textContent = 'Non riesco a collegarmi. Controlla internet e riprova.'; return; }
  }
  $('homeErr').textContent = 'Non riesco a creare la partita. Riprova.';
};
$('bEntra').onclick = async () => {
  $('homeErr').textContent = '';
  const c = $('codice').value.trim().toUpperCase();
  if (c.length < 4) { $('homeErr').textContent = 'Scrivi il codice che ti hanno dato.'; return; }
  const n = nome();
  try {
    for (let t = 0; t < 5; t++) {
      const r = await Rete.leggi(c, false);
      if (!r) { $('homeErr').textContent = 'Nessuna partita con questo codice.'; return; }
      code = c; locale = false;
      const s = r.state;
      if (s.giocatori.some(g => g.id === mioId) || s.fase !== 'attesa') { S = s; ver = r.version; history.replaceState(null, '', '?c=' + c); ricevuto(); return; }
      if (s.giocatori.length >= 4) { $('homeErr').textContent = 'La partita è piena.'; return; }
      M.aggiungi(s, { id: mioId, nome: n });
      const v = await Rete.salva(c, r.version, s);
      if (v != null) { S = s; ver = v; history.replaceState(null, '', '?c=' + c); ricevuto(); return; }
    }
    $('homeErr').textContent = 'Troppa gente sta entrando insieme. Riprova.';
  } catch (e) { $('homeErr').textContent = 'Non riesco a collegarmi. Controlla internet e riprova.'; }
};
$('codice').addEventListener('keydown', e => { if (e.key === 'Enter') $('bEntra').click(); });
$('bCopia').onclick = async () => {
  const link = location.origin + location.pathname + '?c=' + code;
  try { await navigator.clipboard.writeText(link); avviso('Link copiato. Mandalo agli amici!'); } catch (e) { avviso(link); }
};
$('bBot').onclick = () => agisci(s => { const n = ['Marco', 'Giulia', 'Sara', 'Luca'].find(x => !s.giocatori.some(g => g.nome === x)) || 'Computer'; return M.aggiungi(s, { id: 'bot' + Math.random().toString(36).slice(2, 7), nome: n, bot: true }) ? null : 'La partita è piena.'; });
$('bInizia').onclick = () => agisci(s => M.inizia(s) ? null : 'Servono almeno 2 giocatori. Aggiungi un computer o aspetta un amico.');
$('bPasso').onclick = () => { cartaSel = -1; agisci(s => M.passa(s, io(), false)); };
$('bRegole').onclick = regole;
$('bAudio').onclick = () => Suoni.cambia(); Suoni.aggiornaBottone();

function disegnaSala() {
  mostra('sala');
  $('salaCodice').textContent = code;
  const host = S.giocatori[0] && S.giocatori[0].id === mioId;
  $('salaLista').innerHTML = S.giocatori.map((g, p) => `<li><span class="dot" style="background:${COL[p]}"></span>${esc(g.nome)}${g.bot ? ' (computer)' : ''}${g.id === mioId ? ' (tu)' : ''}</li>`).join('') +
    Array.from({ length: 4 - S.giocatori.length }, () => '<li style="opacity:.5">Posto libero</li>').join('');
  $('salaHost').hidden = !host; $('salaAttesa').hidden = host;
  $('bBot').disabled = S.giocatori.length >= 4;
}

// ---------- disegno ----------
function disegna() {
  if (!S) { mostra('home'); return; }
  if (S.fase === 'attesa') return disegnaSala();
  mostra('gioco');
  disegnaMappa(); disegnaLato();
  programmaBot();
}

function bersagliOra() {
  if (!mioTurno() || cartaSel < 0) return null;
  const id = S.giocatori[io()].mano[cartaSel];
  return id ? M.bersagli(S, io(), id) : null;
}

function disegnaMappa() {
  const sprite = [], tags = [];
  const bs = bersagliOra();
  S.quartieri.forEach((q, k) => {
    const g = GEO.q[k], c = g.c, [t, r, b, l] = g.p;
    const vert = [t, l, r, b];
    const halfH = b[1] - c[1];
    q.slot.forEach((tipo, n) => {
      if (!tipo) return;
      const v = vert[n], qx = (v[0] + c[0]) / 2, qy = (v[1] + c[1]) / 2;
      const col = q.own >= 0 ? M.COLORI[S.giocatori[q.own].col].id : 'arancio';
      sprite.push({ y: qy, h: `<img class="edificio${nuovi.has(k + ':' + n) ? ' nuovo' : ''}" src="img/${tipo}-${col}.webp" alt="" style="left:${qx}%;top:${qy + halfH * 0.42}%">` });
    });
    if (q.own >= 0) {
      const gg = S.giocatori[q.own];
      tags.push(`<div class="etichetta" style="left:${c[0]}%;top:${b[1] - halfH * 0.18}%;border-color:${COL[gg.col]}">${q.ab} abitanti</div>`);
    } else tags.push(`<div class="etichetta libera" style="left:${c[0]}%;top:${c[1]}%">Libero</div>`);
  });
  sprite.sort((a, b) => a.y - b.y);
  $('strato').innerHTML = sprite.map(s => s.h).join('');
  $('etichette').innerHTML = tags.join('');
  const z = $('zone');
  z.setAttribute('viewBox', `0 0 1000 ${VH}`);
  z.innerHTML = S.quartieri.map((q, k) => {
    const pts = GEO.q[k].p.map(p => pt(p).join(',')).join(' ');
    let cl = 'zona', st = '';
    if (q.own >= 0) { const h = COL[S.giocatori[q.own].col]; st = `fill:${h}24;stroke:${h};stroke-width:4`; } else cl += ' libera';
    if (bs) { if (bs.includes(k)) { cl += ' bersaglio'; st = ''; } else cl += ' spenta'; }
    return `<polygon class="${cl}" data-k="${k}" points="${pts}" style="${st}"></polygon>`;
  }).join('');
}

$('zone').addEventListener('click', e => {
  const t = e.target.closest('[data-k]'); if (!t || !S) return;
  const k = +t.dataset.k, bs = bersagliOra();
  if (bs) {
    if (bs.includes(k)) { const i = cartaSel; cartaSel = -1; agisci(s => M.gioca(s, io(), i, k)); }
    else avviso('Lì questa carta non si gioca: clicca un quartiere illuminato.');
    return;
  }
  const q = S.quartieri[k];
  const chi = q.own >= 0 ? S.giocatori[q.own].nome : 'nessuno';
  avviso(q.own >= 0 ? `Quartiere di ${chi}: ${q.ab} abitanti su ${M.posti(q)} posti.` : 'Terreno libero: si prende con la carta Compra terreno.');
});

function guida() {
  const me = io(), g = S.giocatori[me];
  if (!mioTurno()) return null;
  if (cartaSel >= 0) {
    const id = g.mano[cartaSel], bs = M.bersagli(S, me, id);
    return { t: `Hai scelto: ${M.CARTE[id].nome}`, p: bs[0] === -1 ? 'Carta giocata.' : 'Ora clicca sulla mappa un quartiere illuminato. Per cambiare carta, clicca di nuovo la carta.' };
  }
  if (S.giro === 1) return { t: 'Tocca a te!', p: 'Scegli UNA carta qui sotto, poi clicca sulla mappa dove giocarla. Prova con la Casa: arriva subito gente nel tuo quartiere.', guida: true };
  if (S.giro === 2) return { t: 'Tocca a te!', p: 'A ogni turno incassi gli affitti: 2 € per abitante, più hotel e negozi. Ora prova a prendere un terreno libero con Compra terreno, o attacca un vicino.', guida: true };
  return { t: 'Tocca a te!', p: 'Gioca una carta, oppure Passo per tenerle. Vince chi ha più abitanti alla fine.' };
}

function disegnaLato() {
  const me = io(), g = S.giocatori[me];
  $('pGiro').textContent = `Giro ${S.giro} di ${M.GIRI}`;
  $('pGiroBar').style.width = (S.giro / M.GIRI * 100) + '%';
  $('pCodice').textContent = locale ? 'Partita contro il computer' : 'Codice ' + code;
  if (g) {
    if (soldiMostrati == null) soldiMostrati = g.soldi;
    contaSoldi(g.soldi);
    $('abit').textContent = M.abitantiDi(S, me);
    $('rendita').textContent = `Al prossimo turno incassi +${euro(M.renditaDi(S, me))}`;
  }
  $('cassa').hidden = !g;
  const t = $('turno');
  if (S.fase === 'fine') {
    const v = S.giocatori[S.vincitore];
    t.className = 'turno mio'; t.innerHTML = `<h3>Vince ${esc(v.nome)}!</h3><p>${M.abitantiDi(S, S.vincitore)} abitanti. Ricarica la pagina per una nuova partita.</p>`;
  } else if (mioTurno()) {
    if (!disegna.mio) { disegna.mio = 1; Suoni.suona('turno'); }
    const gd = guida();
    t.className = 'turno ' + (gd.guida ? 'guida' : 'mio'); t.innerHTML = `<h3>${esc(gd.t)}</h3><p>${esc(gd.p)}</p>`;
  } else {
    disegna.mio = 0;
    const ora = S.giocatori[S.turno];
    t.className = 'turno'; t.innerHTML = `<h3>Tocca a ${esc(ora.nome)}</h3><p>${ora.bot ? 'Il computer sceglie una carta...' : 'Aspetta la sua mossa.'}</p>`;
  }
  // mano
  if (g) {
    const mia = mioTurno();
    const consiglio = mia && cartaSel < 0 && S.giro === 1 ? g.mano.indexOf('casa') : -1;
    $('mano').innerHTML = g.mano.length ? g.mano.map((id, i) => {
      const c = M.CARTE[id], no = M.perche(S, me, id);
      return `<button class="carta${i === cartaSel ? ' scelta' : ''}${no ? ' no' : ''}${i === consiglio ? ' consiglio' : ''}" data-i="${i}" ${mia ? '' : 'tabindex="-1"'}>
        <span class="figura"><img src="${imgCarta(id, g.col)}" alt=""></span>
        <span><b>${c.nome}</b><small>${c.testo}</small>${no ? `<em>${no}</em>` : ''}</span>
        <span class="costo${c.costo ? '' : ' zero'}">${c.costo ? euro(c.costo) : 'gratis'}</span></button>`;
    }).join('') : '<div class="vuota">Nessuna carta in mano.</div>';
  } else $('mano').innerHTML = '';
  $('bPasso').hidden = !mioTurno();
  $('giocatori').innerHTML = S.giocatori.map((x, p) => `<div class="gioc${p === S.turno && S.fase === 'gioco' ? ' ora' : ''}${x.fuori ? ' fuori' : ''}"><span class="dot" style="background:${COL[x.col]}"></span><div><b>${esc(x.nome)}</b>${p === me ? ' (tu)' : ''}<small>${M.mie(S, p).length} quartieri · ${euro(x.soldi)} · ${x.mano.length} carte</small></div><div class="num">${M.abitantiDi(S, p)}<small><br>abitanti</small></div></div>`).join('');
  $('diario').innerHTML = S.log.map(l => `<div>${esc(l)}</div>`).join('');
}

$('mano').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b || !mioTurno()) return;
  const i = +b.dataset.i, me = io(), id = S.giocatori[me].mano[i];
  const no = M.perche(S, me, id); if (no) { avviso(no + '.'); return; }
  Suoni.suona('carta');
  if (cartaSel === i) { cartaSel = -1; disegna(); return; }
  const bs = M.bersagli(S, me, id);
  if (bs[0] === -1) { cartaSel = -1; agisci(s => M.gioca(s, me, i, -1)); return; }
  cartaSel = i; disegna();
});

let tween = null;
function contaSoldi(fine) {
  const el = $('soldi'), da = soldiMostrati;
  soldiMostrati = fine;
  if (da === fine) { el.textContent = euro(fine); return; }
  cancelAnimationFrame(tween);
  const t0 = performance.now();
  const passo = now => { const x = Math.min(1, (now - t0) / 900); el.textContent = euro(Math.round(da + (fine - da) * (1 - (1 - x) ** 3))); if (x < 1) tween = requestAnimationFrame(passo); };
  tween = requestAnimationFrame(passo);
}

// ---------- animazioni ----------
function centroK(k) { return GEO.q[k].c; }
function vola(k, testo, meno) {
  const c = centroK(k), d = document.createElement('div');
  d.className = 'volo' + (meno ? ' meno' : ''); d.textContent = testo;
  d.style.left = c[0] + '%'; d.style.top = c[1] + '%';
  $('volanti').appendChild(d); setTimeout(() => d.remove(), 2300);
}
function volaSoldi(d) {
  const s = document.createElement('span');
  s.textContent = (d > 0 ? '+' : '') + euro(d); s.style.color = d > 0 ? '#7cf0a8' : '#ff9d92';
  $('voloSoldi').appendChild(s); setTimeout(() => s.remove(), 2100);
}
async function omini(da, a, n) {
  if (a < 0) { vola(da, `-${n} abitanti`, true); return; }
  const A = centroK(da), B = centroK(a), dots = [];
  for (let i = 0; i < Math.min(6, Math.max(2, Math.round(n / 4))); i++) {
    const o = document.createElement('div'); o.className = 'omino';
    o.style.left = (A[0] + (Math.random() - .5) * 4) + '%'; o.style.top = (A[1] + (Math.random() - .5) * 3) + '%';
    $('volanti').appendChild(o); dots.push(o);
  }
  vola(da, `-${n} abitanti`, true);
  await wait(60);
  dots.forEach((o, i) => { o.style.transitionDelay = (i * 90) + 'ms'; o.style.left = (B[0] + (Math.random() - .5) * 4) + '%'; o.style.top = (B[1] + (Math.random() - .5) * 3) + '%'; });
  await wait(1300);
  vola(a, `+${n} abitanti`);
  setTimeout(() => dots.forEach(o => o.remove()), 700);
}
function mostraGiocata(e) {
  const g = S.giocatori[e.p], c = M.CARTE[e.c], el = $('giocata');
  el.innerHTML = `<img src="${imgCarta(e.c, g.col)}" alt=""><div><h3><span class="dot" style="display:inline-block;background:${COL[g.col]};margin-right:8px"></span>${esc(g.nome)} gioca: ${c.nome}</h3><p>${c.testo}</p></div>`;
  el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
}
async function dadi(e) {
  const ga = S.giocatori[e.p], gd = S.giocatori[e.dif];
  const d = (arr, c) => arr.map(x => `<div class="dado" style="background:${c}">${x}</div>`).join('');
  finestra(`<h2>${e.vinto ? esc(ga.nome) + ' conquista il quartiere!' : esc(gd.nome) + ' si difende!'}</h2>
    <p><b>${esc(ga.nome)}</b> attacca: 2 dadi + ${e.bonusA} (quartieri suoi vicini)</p>
    <div class="dadi">${d(e.da, COL[ga.col])}<span class="tot">= ${e.da[0] + e.da[1] + e.bonusA}</span></div>
    <p><b>${esc(gd.nome)}</b> difende: 2 dadi + ${e.bonusD} (edifici nel quartiere)</p>
    <div class="dadi">${d(e.dd, COL[gd.col])}<span class="tot">= ${e.dd[0] + e.dd[1] + e.bonusD}</span></div>
    <p>${e.vinto ? 'Il quartiere passa a ' + esc(ga.nome) + ' con tutti gli edifici.' : esc(ga.nome) + ' paga i danni.'} In pareggio vince chi difende.</p>`, 3200);
  await new Promise(r => { const t = setInterval(() => { if ($('velo').hidden) { clearInterval(t); r(); } }, 150); });
}
async function anima() {
  if (animando) return;
  animando = true;
  const me = io();
  while (coda.length) {
    const e = coda.shift();
    if (e.t === 'carta') Suoni.suona('gioca');
    if (e.t === 'carta' && e.p !== me) { mostraGiocata(e); await wait(1700); $('giocata').hidden = true; }
    else if (e.t === 'soldi') { if (e.p === me) { volaSoldi(e.d); Suoni.suona(e.d >= 0 ? 'soldi' : 'perdi'); } }
    else if (e.t === 'edificio') { Suoni.suona('costruisci'); vola(e.k, e.ab ? `+${e.ab} abitanti` : 'Nuovo edificio!'); await wait(500); }
    else if (e.t === 'trasloco') { Suoni.suona('trasloco'); await omini(e.da, e.a, e.n); }
    else if (e.t === 'dadi') { Suoni.suona('dadi'); setTimeout(() => Suoni.suona((e.p === me ? e.vinto : e.dif === me ? !e.vinto : true) ? 'vinci' : 'sconfitta'), 500); await dadi(e); }
  }
  animando = false;
  programmaBot();
  if (S.fase === 'fine' && !anima.fine) { anima.fine = 1; Suoni.suona('fine'); const v = S.giocatori[S.vincitore]; finestra(`<h2>Vince ${esc(v.nome)}!</h2><p>${M.abitantiDi(S, S.vincitore)} abitanti nei suoi quartieri.</p><p>${S.giocatori.map((x, p) => esc(x.nome) + ': ' + M.abitantiDi(S, p)).join(' · ')}</p>`); }
}

// ---------- finestre ----------
function finestra(html, chiudiDopo) {
  $('finestra').innerHTML = html + '<button class="primario" id="bChiudi">Ok</button>';
  $('velo').hidden = false;
  $('bChiudi').onclick = chiudi; $('bChiudi').focus();
  clearTimeout(finestra._t); if (chiudiDopo) finestra._t = setTimeout(chiudi, chiudiDopo);
}
function chiudi() { $('velo').hidden = true; clearTimeout(finestra._t); }
$('velo').addEventListener('click', e => { if (e.target === $('velo')) chiudi(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('velo').hidden) chiudi(); else if (cartaSel >= 0) { cartaSel = -1; disegna(); } } });
function regole() {
  finestra(`<h2>Come si gioca</h2><ol>
  <li><b>Hai fino a 3 carte.</b> All'inizio del tuo turno peschi fino ad averne 3.</li>
  <li><b>Giochi UNA carta</b> e la metti dove vuoi sulla mappa (i posti giusti si illuminano). Oppure premi <b>Passo</b> e tieni le carte.</li>
  <li><b>Incassi a ogni turno:</b> 2 € per ogni abitante, più hotel e negozi.</li>
  <li><b>Prendi quartieri</b> con Compra terreno (se è libero) o con Attacca (se è di un rivale: si tirano i dadi).</li>
  <li><b>Ruba la gente</b> con la Festa in piazza.</li></ol>
  <p>Dopo 12 giri vince chi ha più abitanti.</p>`);
}

// ---------- computer ----------
function programmaBot() {
  clearTimeout(timerBot);
  if (!S || S.fase !== 'gioco' || !S.giocatori[S.turno].bot) return;
  const host = locale || (S.giocatori.find(g => !g.bot) || {}).id === mioId;
  const attesa = host ? 900 : Math.max(1500, 12000 - (Date.now() - ultimoCambio));
  timerBot = setTimeout(() => {
    if (animando || !$('velo').hidden) { programmaBot(); return; }
    if (S.fase === 'gioco' && S.giocatori[S.turno].bot) agisci(s => { M.turnoComputer(s); return null; });
  }, attesa);
}

disegna();
}
