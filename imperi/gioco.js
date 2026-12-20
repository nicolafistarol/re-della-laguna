// Imperi: il regista della partita (menu, turno, online, animazioni)
import { Mondo } from './mondo3d.js';
import { STATI, vicini, viaMare } from './mappa.js';
import * as R from './regole.js';
import * as Rete from './rete.js';
import { suono, sblocca, cambiaAudio, audioAttivo } from './suoni.js';

const $ = id => document.getElementById(id);
const ICO = { casa: '🏠', negozio: '🏪', hotel: '🏨', fortezza: '🏰' };
const pid = localStorage.getItem('imperi_id') || ('p' + Math.random().toString(36).slice(2, 10));
localStorage.setItem('imperi_id', pid);

const G = {
  modo: null, codice: null, versione: 0, io: -1,
  stato: null, ord: R.ordiniVuoti(), sel: -1, menuLotto: -1,
  fase: 'menu', inizioLocale: 0, nBot: 3, animando: false, risolvendo: false, invioTimer: null,
};
let mondo;

// ---------------- avvio ----------------
async function avvio() {
  mondo = new Mondo($('mondo'));
  mondo.giro = true;
  mondo.vista.dist = 330;
  await mondo.caricaModelli(p => { $('caricaBarra').style.width = Math.round(p * 100) + '%'; });
  // per il menu: un mondo già vivo, con qualche città costruita
  const vetrina = R.nuovaPartita([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
  [[1, ['negozio', 'hotel', 'casa']], [12, ['hotel', 'negozio', 'fortezza', 'casa']], [4, ['casa', 'negozio']], [17, ['hotel', 'hotel', 'negozio', 'casa', 'fortezza']]]
    .forEach(([k, l]) => l.forEach((t, i) => vetrina.stati[k].l[i] = t));
  mondo.aggiorna(vetrina, -1);
  $('carica').classList.add('via');
  setTimeout(() => $('carica').remove(), 700);
  menu();
  const c = new URLSearchParams(location.search).get('p');
  if (c) $('codice').value = c.toUpperCase();
}

function mostra(id) {
  ['home', 'sala'].forEach(x => $(x).classList.toggle('nascosto', x !== id));
  const inGioco = id === 'gioco';
  ['barra', 'fondo', 'zoom'].forEach(x => $(x).classList.toggle('nascosto', !inGioco));
  if (!inGioco) $('scheda').classList.add('nascosto');
}

function menu() {
  G.fase = 'menu'; G.modo = null;
  mondo.giro = true; mondo.togliFrecce(); mondo.evidenzia(-1, []);
  mondo.volaPunto(-10, 0, 330);
  mostra('home');
  $('nome').value = localStorage.getItem('imperi_nome') || '';
}

function nomeMio() {
  const n = $('nome').value.trim().slice(0, 14);
  if (!n) { $('homeErr').textContent = 'Scrivi il tuo nome.'; $('nome').focus(); return null; }
  localStorage.setItem('imperi_nome', n);
  $('homeErr').textContent = '';
  return n;
}

document.querySelectorAll('.chip-n').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.chip-n').forEach(x => x.classList.remove('attivo'));
  b.classList.add('attivo'); G.nBot = +b.dataset.n; suono.click();
}));

$('bSolo').addEventListener('click', () => {
  sblocca();
  const n = nomeMio(); if (!n) return;
  const nomiBot = ['Barone', 'Contessa', 'Generale', 'Magnate'];
  const giocatori = [{ id: pid, nome: n }, ...Array.from({ length: G.nBot }, (_, i) => ({ id: 'bot' + i, nome: nomiBot[i], bot: true }))];
  G.modo = 'solo';
  iniziaPartita(R.nuovaPartita(giocatori));
});

// ---------------- online: sala ----------------
function codiceNuovo() { const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => L[Math.floor(Math.random() * L.length)]).join(''); }

$('bCrea').addEventListener('click', async () => {
  sblocca();
  const n = nomeMio(); if (!n) return;
  $('homeErr').textContent = 'Creo la partita…';
  for (let i = 0; i < 4; i++) {
    const code = codiceNuovo();
    const st = { fase: 'sala', host: pid, giocatori: [{ id: pid, nome: n }] };
    try { if (await Rete.crea(code, st)) { G.modo = 'online'; G.codice = code; $('homeErr').textContent = ''; return entraSala(); } }
    catch (e) { break; }
  }
  $('homeErr').textContent = 'Non riesco a creare la partita. Controlla internet e riprova.';
});

$('bEntra').addEventListener('click', async () => {
  sblocca();
  const n = nomeMio(); if (!n) return;
  const code = $('codice').value.trim().toUpperCase();
  if (code.length < 4) { $('homeErr').textContent = 'Scrivi il codice che ti hanno mandato.'; return; }
  try {
    for (let i = 0; i < 5; i++) {
      const r = await Rete.leggi(code);
      if (!r) { $('homeErr').textContent = 'Nessuna partita con questo codice.'; return; }
      const st = r.state;
      if (st.giocatori.some(g => g.id === pid)) { G.modo = 'online'; G.codice = code; return st.fase === 'sala' ? entraSala() : riprendi(r); }
      if (st.fase !== 'sala') { $('homeErr').textContent = 'La partita è già cominciata.'; return; }
      if (st.giocatori.length >= 5) { $('homeErr').textContent = 'La partita è piena (5 giocatori).'; return; }
      st.giocatori.push({ id: pid, nome: n });
      if (await Rete.salva(code, r.version, st)) { G.modo = 'online'; G.codice = code; return entraSala(); }
    }
    $('homeErr').textContent = 'Troppa gente sta entrando insieme, riprova.';
  } catch (e) { $('homeErr').textContent = 'Problema di connessione, riprova.'; }
});

let salaTimer = null;
function entraSala() {
  mostra('sala');
  $('salaCodice').textContent = G.codice;
  history.replaceState(null, '', '?p=' + G.codice);
  const giro = async () => {
    if (G.fase !== 'sala') return;
    try {
      const r = await Rete.leggi(G.codice);
      if (!r) return;
      G.versione = r.version;
      if (r.state.fase === 'gioco') { clearInterval(salaTimer); return riprendi(r); }
      disegnaSala(r.state);
    } catch (e) { $('salaErr').textContent = 'Connessione lenta…'; }
  };
  G.fase = 'sala';
  giro(); clearInterval(salaTimer); salaTimer = setInterval(giro, 1500);
}
function disegnaSala(st) {
  $('salaErr').textContent = '';
  const host = st.host === pid;
  $('salaLista').innerHTML = st.giocatori.map((g, i) => `<li><span class="pallino" style="--c:${R.COLORI[i]}"></span>${esc(g.nome)}${g.bot ? ' <span class="sotto">(computer)</span>' : ''}${g.id === st.host ? ' <span class="sotto">· crea la partita</span>' : ''}${g.id === pid ? ' <b>(tu)</b>' : ''}</li>`).join('');
  $('salaHost').classList.toggle('nascosto', !host);
  $('salaAttesa').classList.toggle('nascosto', host);
  $('bInizia').disabled = st.giocatori.length < 2;
  $('bInizia').textContent = st.giocatori.length < 2 ? 'Serve almeno un altro giocatore' : `Inizia la partita (${st.giocatori.length} giocatori)`;
  $('bBot').disabled = st.giocatori.length >= 5;
}
async function cambiaSala(f) {
  for (let i = 0; i < 4; i++) {
    const r = await Rete.leggi(G.codice);
    const st = r.state; if (st.fase !== 'sala') return;
    f(st);
    if (await Rete.salva(G.codice, r.version, st)) { disegnaSala(st); return true; }
  }
}
$('bBot').addEventListener('click', () => cambiaSala(st => {
  const nomi = ['Barone', 'Contessa', 'Generale', 'Magnate'];
  if (st.giocatori.length < 5) st.giocatori.push({ id: 'bot' + st.giocatori.length, nome: nomi[st.giocatori.filter(g => g.bot).length % 4], bot: true });
}));
$('bInizia').addEventListener('click', async () => {
  $('bInizia').disabled = true;
  for (let i = 0; i < 4; i++) {
    const r = await Rete.leggi(G.codice);
    if (r.state.fase !== 'sala') return;
    const nuova = R.nuovaPartita(r.state.giocatori);
    nuova.host = r.state.host;
    if (await Rete.salva(G.codice, r.version, nuova)) return;
  }
  $('bInizia').disabled = false;
});
$('bCopia').addEventListener('click', async () => {
  const link = location.origin + location.pathname + '?p=' + G.codice;
  try { await navigator.clipboard.writeText(link); $('bCopia').textContent = 'Copiato! Mandalo agli amici'; } catch (e) { $('bCopia').textContent = link; }
});

function riprendi(r) {
  G.versione = r.version;
  clearInterval(salaTimer);
  iniziaPartita(r.state);
}

// ---------------- partita ----------------
let rete = null;
function iniziaPartita(stato) {
  G.stato = stato;
  G.io = stato.giocatori.findIndex(g => g.id === pid);
  mostra('gioco');
  mondo.giro = false;
  mondo.aggiorna(stato, G.io);
  const cap = stato.stati.findIndex(st => st.cap && st.o === G.io);
  if (cap >= 0) mondo.volaA(cap, 150);
  annuncia('La partita comincia', 'Prendi gli stati grigi prima degli altri');
  suono.gong();
  if (G.modo === 'online') { clearInterval(rete); rete = setInterval(ascolta, 1200); }
  setTimeout(() => nuovoTurno(), 1500);
}

function nuovoTurno() {
  const st = G.stato;
  if (st.fase === 'fine') return mostraFine();
  G.fase = 'piano';
  G.ord = R.ordiniVuoti();
  // se nel frattempo ho già mandato ordini per questo turno, li riprendo
  const gia = st.ordini && st.ordini[pid];
  if (gia) G.ord = JSON.parse(JSON.stringify(gia));
  G.inizioLocale = Date.now();
  G.sel = -1; G.menuLotto = -1;
  $('bPronto').disabled = false;
  aggiornaTutto();
  if (G.io < 0 || st.giocatori[G.io].fuori) {
    $('suggerimento').textContent = 'Sei fuori dalla partita: guarda come finisce.';
    $('bPronto').disabled = true;
  }
}

// cosa vedo io: lo stato vero + i miei ordini in prova
function prova() { return R.anteprima(G.stato, G.io, G.ord); }

function aggiornaTutto() {
  const st = G.stato, a = G.io >= 0 ? prova() : null;
  // mappa
  const vista = JSON.parse(JSON.stringify(st));
  if (a) vista.stati.forEach((s, k) => { if (s.o === G.io) { s.l = a.lotti[k]; s.s = a.soldati[k] - a.usati[k]; } });
  vista.stati.forEach((s, k) => {
    const S = mondo.stati3d[k];
    const prima = S ? S.tipi.slice() : [];
    mondo.aggiornaStato(k, s, vista, true);
    if (S && prima.some((t, i) => t !== s.l[i] && s.l[i])) suono.costruisci();
  });
  mondo.disegnaSoldati(vista);
  if (a) mondo.mostraOrdini(a.validi.m.map(([x, y, n]) => ({ a: x, b: y, n, colore: R.COLORI[G.io] })));
  // barra
  $('pTurno').textContent = `Turno ${st.turno}/${st.maxTurni}`;
  if (a) {
    $('pSoldi').textContent = a.soldi;
    $('pRendita').textContent = '+' + R.rendita(G.io, st).soldi;
    $('pStati').textContent = R.statiDi(G.io, st);
  }
  $('giocatori').innerHTML = st.giocatori.map((g, i) => {
    const pronto = g.bot || (st.ordini && st.ordini[g.id] && st.ordini[g.id].ok) || (i === G.io && G.ord.ok);
    return `<div class="gio${g.fuori ? ' fuori' : ''}" title="${esc(g.nome)}"><span class="pallino" style="--c:${R.COLORI[i]}"></span>${esc(g.nome)}${i === G.io ? ' (tu)' : ''} · ${R.statiDi(i, st)}${G.fase === 'piano' && pronto && !g.fuori ? ' <span class="ok">✓</span>' : ''}</div>`;
  }).join('');
  $('bPronto').classList.toggle('fatto', G.ord.ok);
  $('bPronto').textContent = G.ord.ok ? 'Aspetto gli altri…' : 'Pronto ✓';
  suggerisci();
  disegnaScheda();
  evidenzia();
}

function evidenzia() {
  if (G.sel < 0 || G.fase !== 'piano') return mondo.evidenzia(G.sel, []);
  const mio = G.stato.stati[G.sel].o === G.io;
  mondo.evidenzia(G.sel, mio ? vicini(G.sel) : []);
}

function suggerisci() {
  const s = $('suggerimento');
  if (G.fase !== 'piano') return;
  const a = prova();
  if (G.sel >= 0 && G.stato.stati[G.sel].o === G.io) {
    const liberi = a.soldati[G.sel] - a.usati[G.sel];
    s.innerHTML = liberi > 0 ? `Clicca uno stato <b>illuminato</b> per mandarci ${liberi} soldati` : 'Qui non hai soldati liberi: comprane nella scheda a destra';
  } else if (G.stato.turno === 1 && !a.validi.m.length) s.innerHTML = 'Clicca la tua capitale <b>★</b> per costruire e attaccare';
  else s.innerHTML = 'Clicca un tuo stato. Quando hai finito premi <b>Pronto</b>';
}

// ---------------- scheda dello stato ----------------
function disegnaScheda() {
  const el = $('scheda');
  if (G.sel < 0 || G.fase === 'menu') { el.classList.add('nascosto'); return; }
  el.classList.remove('nascosto');
  const st = G.stato, k = G.sel, s = st.stati[k];
  const mio = s.o === G.io && G.fase === 'piano';
  const a = prova();
  const chi = s.o >= 0 ? `<span class="pallino" style="--c:${R.COLORI[s.o]}"></span>${esc(st.giocatori[s.o].nome)}${s.o === G.io ? ' (tu)' : ''}` : '<span class="pallino" style="--c:#cfc7b6"></span>Di nessuno';
  const fort = s.l.filter(x => x === 'fortezza').length;
  const lotti = mio ? a.lotti[k] : s.l;
  let rendita = 1 + (s.cap ? 3 : 0); lotti.forEach(e => { if (e === 'negozio') rendita += 2; if (e === 'hotel') rendita += 5; });
  const soldatiOra = mio ? a.soldati[k] - a.usati[k] : s.s;
  let h = `<h3>${esc(STATI[k].nome)}</h3><div class="chi">${chi}${s.cap ? ' · ★ capitale' : ''}</div>
    <div class="numeri"><div><b>${soldatiOra}</b><small>soldati</small></div><div><b>${soldatiOra + 2 * lotti.filter(x => x === 'fortezza').length}</b><small>difesa</small></div><div><b>+${rendita}</b><small>soldi a turno</small></div></div>`;
  h += `<h4>La città</h4><div class="lotti">`;
  lotti.forEach((t, i) => {
    const nuovo = mio && t && !s.l[i];
    if (t) h += `<${nuovo ? 'button' : 'div'} class="lotto pieno${nuovo ? ' nuovo' : ''}" data-annulla="${i}" ${nuovo ? 'title="Clicca per annullare"' : ''}><span class="ico">${ICO[t]}</span>${R.EDIFICI[t].nome}${nuovo ? '<small>annulla</small>' : ''}</${nuovo ? 'button' : 'div'}>`;
    else if (mio) h += `<button class="lotto" data-lotto="${i}"><span class="ico">＋</span>Costruisci</button>`;
    else h += `<div class="lotto">vuoto</div>`;
  });
  h += `</div>`;
  if (mio && G.menuLotto >= 0) {
    h += `<div class="menu-ed">` + Object.entries(R.EDIFICI).map(([t, e]) =>
      `<button data-costruisci="${t}" ${a.soldi < e.costo ? 'disabled' : ''}><b><span>${ICO[t]} ${e.nome}</span><span>${e.costo}</span></b>${e.testo}</button>`).join('') + `</div>`;
  }
  if (mio) {
    const comprati = (G.ord.k.find(x => x[0] === k) || [0, 0])[1];
    h += `<h4>Compra soldati · 3 soldi l'uno</h4><div class="contatore"><button data-compra="-1" ${comprati <= 0 ? 'disabled' : ''}>−</button><b>${comprati}</b><button data-compra="1" ${a.soldi < R.COSTO_SOLDATO ? 'disabled' : ''}>+</button><small>nuovi qui</small></div>`;
    const mosse = a.validi.m.filter(m => m[0] === k);
    h += `<h4>Ordini da qui</h4>`;
    if (!mosse.length) h += `<p class="nota">Clicca uno stato vicino <b>illuminato</b> per attaccarlo o mandare rinforzi.</p>`;
    mosse.forEach(([x, y, n]) => {
      const nemico = st.stati[y].o !== G.io;
      const dif = R.forzaDifesa(st.stati[y]);
      const esito = nemico ? (n > dif ? '<span style="color:var(--verde)">ora vinceresti</span>' : '<span style="color:var(--rosso)">non basta</span>') : 'rinforzo';
      h += `<div class="mossa"><span>${nemico ? '⚔' : '➜'} ${esc(STATI[y].nome)}${viaMare(x, y) ? ' (via mare)' : ''}<br><small class="sotto">${nemico ? `difesa vista ${dif} · ` : ''}${esito}</small></span><span class="spazio"></span><button data-mossa="${y}" data-d="-1">−</button><b>${n}</b><button data-mossa="${y}" data-d="1">+</button><button data-togli="${y}" title="Annulla">×</button></div>`;
    });
  } else if (G.fase === 'piano') {
    const miei = vicini(k).filter(v => st.stati[v].o === G.io);
    h += `<p class="nota">${miei.length ? `Per attaccarlo clicca prima un tuo stato vicino (${miei.map(v => esc(STATI[v].nome)).join(', ')}), poi questo.` : 'Non confina con i tuoi stati.'}${fort ? ` Ha ${fort} fortezza: +${2 * fort} di difesa.` : ''}</p>`;
  }
  el.innerHTML = h;
}

$('scheda').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || G.fase !== 'piano') return;
  const k = G.sel;
  if (b.dataset.lotto !== undefined) { G.menuLotto = G.menuLotto === +b.dataset.lotto ? -1 : +b.dataset.lotto; suono.click(); return disegnaScheda(); }
  if (b.dataset.costruisci) { G.ord.c.push([k, G.menuLotto, b.dataset.costruisci]); G.menuLotto = -1; return cambiato(); }
  if (b.dataset.annulla !== undefined) { const i = +b.dataset.annulla; G.ord.c = G.ord.c.filter(c => !(c[0] === k && c[1] === i)); suono.click(); return cambiato(); }
  if (b.dataset.compra) {
    const d = +b.dataset.compra;
    let r = G.ord.k.find(x => x[0] === k); if (!r) { r = [k, 0]; G.ord.k.push(r); }
    r[1] = Math.max(0, r[1] + d); if (!r[1]) G.ord.k = G.ord.k.filter(x => x !== r);
    suono.arruola(); return cambiato();
  }
  if (b.dataset.mossa) {
    const y = +b.dataset.mossa, d = +b.dataset.d;
    const m = G.ord.m.find(x => x[0] === k && x[1] === y);
    const a = prova();
    if (m) { m[2] = Math.max(1, Math.min(m[2] + d, a.soldati[k] - a.usati[k] + m[2])); }
    suono.click(); return cambiato();
  }
  if (b.dataset.togli) { const y = +b.dataset.togli; G.ord.m = G.ord.m.filter(x => !(x[0] === k && x[1] === y)); suono.click(); return cambiato(); }
});

function cambiato() {
  G.ord.ok = false;
  // tengo solo gli ordini che si possono fare davvero
  const a = prova();
  G.ord.c = a.validi.c; G.ord.k = a.validi.k.map(x => x.slice()); G.ord.m = a.validi.m.map(x => x.slice());
  aggiornaTutto();
  inviaPresto();
}

// ---------------- click sulla mappa ----------------
function clickMappa(k) {
  if (G.fase !== 'piano') return;
  if (k < 0) { G.sel = -1; G.menuLotto = -1; aggiornaTutto(); return; }
  const st = G.stato;
  if (G.fase === 'piano' && G.sel >= 0 && st.stati[G.sel].o === G.io && k !== G.sel && vicini(G.sel).includes(k)) {
    // ordine: tutti i soldati liberi verso k
    const a = prova();
    const esistente = G.ord.m.find(m => m[0] === G.sel && m[1] === k);
    const liberi = a.soldati[G.sel] - a.usati[G.sel] + (esistente ? esistente[2] : 0);
    if (liberi <= 0) { notizia('Non hai soldati liberi in ' + STATI[G.sel].nome + '. Comprali nella scheda.', '#ff5a4e'); return; }
    if (esistente) esistente[2] = liberi; else G.ord.m.push([G.sel, k, liberi]);
    suono.ordine();
    return cambiato();
  }
  G.sel = k; G.menuLotto = -1;
  suono.scegli();
  aggiornaTutto();
}

$('bPronto').addEventListener('click', () => {
  if (G.fase !== 'piano') return;
  G.ord.ok = !G.ord.ok;
  suono.pronto();
  aggiornaTutto();
  if (G.modo === 'solo') { if (G.ord.ok) fineTurnoSolo(); }
  else inviaOra();
});

// ---------------- orologio ----------------
setInterval(() => {
  $('orologio').style.visibility = G.fase === 'piano' ? 'visible' : 'hidden';
  if (G.fase !== 'piano' || !G.stato) return;
  const resto = Math.max(0, G.stato.durata - (Date.now() - G.inizioLocale) / 1000);
  const n = Math.ceil(resto);
  if ($('oNum').textContent !== String(n)) {
    $('oNum').textContent = n;
    if (n <= 10 && n > 0) suono.tic();
  }
  $('oGiro').style.strokeDashoffset = 106.8 * (1 - resto / G.stato.durata);
  $('orologio').classList.toggle('urgente', resto <= 10);
  if (resto <= 0) {
    if (G.modo === 'solo') fineTurnoSolo();
    else forseRisolvi(true);
  } else if (G.modo === 'online') forseRisolvi(false);
}, 250);

// ---------------- risoluzione ----------------
async function fineTurnoSolo() {
  if (G.fase !== 'piano') return;
  G.fase = 'attesa';
  const st = JSON.parse(JSON.stringify(G.stato));
  st.ordini[pid] = G.ord;
  const nuovo = R.risolvi(st);
  await mostraRisoluzione(G.stato, nuovo);
  G.stato = nuovo;
  nuovoTurno();
}

function inviaPresto() { if (G.modo !== 'online') return; clearTimeout(G.invioTimer); G.invioTimer = setTimeout(inviaOra, 500); }
async function inviaOra() {
  clearTimeout(G.invioTimer);
  if (G.modo !== 'online' || G.fase !== 'piano') return;
  try { await Rete.ordini(G.codice, G.stato.turno, pid, G.ord); } catch (e) { notizia('Connessione lenta, riprovo…', '#ff5a4e'); G.invioTimer = setTimeout(inviaOra, 1500); }
}

async function forseRisolvi(scaduto) {
  const st = G.stato;
  if (G.risolvendo || G.fase !== 'piano' && G.fase !== 'attesa') return;
  const io = st.host === pid;
  const umani = st.giocatori.filter(g => !g.bot && !g.fuori);
  const tuttiPronti = umani.every(g => (g.id === pid ? G.ord.ok : st.ordini && st.ordini[g.id] && st.ordini[g.id].ok));
  const passato = (Date.now() - G.inizioLocale) / 1000 - st.durata;
  // di solito risolve chi ha creato la partita; se sparisce, lo fa un altro dopo 8 secondi
  const tocca = (io && (tuttiPronti || scaduto)) || passato > 8;
  if (!tocca) return;
  G.risolvendo = true;
  try {
    for (let i = 0; i < 4; i++) {
      const r = await Rete.leggi(G.codice);
      if (!r || r.state.turno !== st.turno || r.state.fase !== 'gioco' || r.state.risolto !== st.risolto) break;
      const s = r.state; s.ordini = s.ordini || {};
      if (G.io >= 0) s.ordini[pid] = G.ord;
      const nuovo = R.risolvi(s);
      const v = await Rete.salva(G.codice, r.version, nuovo);
      if (v) break;
      await new Promise(ok => setTimeout(ok, 300));
    }
  } catch (e) { /* riprova al prossimo giro */ }
  G.risolvendo = false;
}

// controllo la partita online
async function ascolta() {
  if (G.modo !== 'online' || G.animando) return;
  try {
    const v = await Rete.leggi(G.codice, true);
    if (!v || v.version === G.versione) return;
    const r = await Rete.leggi(G.codice);
    G.versione = r.version;
    const nuovo = r.state;
    if ((nuovo.risolto || 0) > (G.stato.risolto || 0)) {
      G.animando = true; G.fase = 'attesa';
      await mostraRisoluzione(G.stato, nuovo);
      G.stato = nuovo; G.animando = false;
      nuovoTurno();
    } else {
      G.stato.ordini = nuovo.ordini || {};
      if (G.fase === 'piano') aggiornaTutto();
    }
  } catch (e) { /* rete lenta */ }
}

// ---------------- il film della risoluzione ----------------
const pausa = s => mondo.attendi(s);
async function mostraRisoluzione(prima, dopo) {
  G.fase = 'film'; G.sel = -1; G.menuLotto = -1;
  $('scheda').classList.add('nascosto');
  $('bPronto').disabled = true;
  $('suggerimento').textContent = 'Tutti hanno dato gli ordini. Ecco cosa succede…';
  mondo.evidenzia(-1, []);
  mondo.togliFrecce();
  const ev = dopo.eventi || [];
  const lavoro = JSON.parse(JSON.stringify(prima));

  // 1. edifici nuovi e soldati comprati
  const costruiti = ev.filter(e => e.t === 'costruito');
  for (const e of costruiti) lavoro.stati[e.st].l[e.lotto] = e.tipo;
  for (const e of ev.filter(e => e.t === 'arruolati')) lavoro.stati[e.st].s += e.n;
  // soldati che partono
  const scontri = ev.filter(e => e.t === 'scontro');
  const marce = ev.filter(e => e.t === 'marcia');
  const partenze = [];
  for (const s of scontri) { partenze.push({ p: s.a.p, da: s.a.da, a: s.b.da, n: s.a.n }); partenze.push({ p: s.b.p, da: s.b.da, a: s.a.da, n: s.b.n }); }
  for (const m of marce) if (!partenze.some(x => x.p === m.p && x.da === m.da && x.a === m.a)) partenze.push(m);
  for (const m of partenze) lavoro.stati[m.da].s -= m.n;
  lavoro.stati.forEach((s, k) => mondo.aggiornaStato(k, s, lavoro, true));
  mondo.disegnaSoldati(lavoro);
  if (costruiti.some(e => e.p !== G.io)) suono.costruisci();

  if (partenze.length) {
    annuncia('All\'attacco!');
    // tutte le frecce insieme
    const frecce = partenze.map(m => mondo.creaFreccia(m.da, m.a, R.COLORI[m.p], m.n, { spessa: true }));
    // se mi attaccano, guardo lì
    const contro = ev.find(e => e.t === 'battaglia' && e.def === G.io && e.def >= 0) || ev.find(e => e.t === 'battaglia' && e.att === G.io);
    if (contro) mondo.volaA(contro.st, 150);
    suono.marcia();
    await pausa(0.5);
    await mondo.marcia(frecce.map((f, i) => ({ curva: f.curva, n: partenze[i].n, colore: R.COLORI[partenze[i].p] })), 1.9);
    // scontri a metà strada
    for (const s of scontri) {
      const f = frecce.find(f => f.a === s.a.da && f.b === s.b.da);
      if (f) mondo.esplosione(f.mid, '#ffb347', 1);
      suono.battaglia();
      notizia(`Scontro in mezzo: ${nomeG(dopo, s.a.p)} ${s.a.n} contro ${nomeG(dopo, s.b.p)} ${s.b.n}`, s.vince >= 0 ? R.COLORI[s.vince] : '#fff');
      await pausa(0.7);
    }
    frecce.forEach(f => mondo.togliFreccia(f));
    // le battaglie, una dopo l'altra
    const batt = ev.filter(e => e.t === 'battaglia');
    const veloce = batt.length > 7 ? 0.55 : 1;
    for (const b of batt) {
      const pos = mondo.centro(b.st); pos.y += 3;
      mondo.esplosione(pos, '#ff9a3c', 1.2);
      suono.battaglia();
      const pop = scoppio(b.st, `<b style="color:${R.COLORI[b.att]}">${b.n}</b> ⚔ <b style="color:${b.def >= 0 ? R.COLORI[b.def] : '#cfc7b6'}">${b.difesa}</b>`);
      await pausa(0.75 * veloce);
      if (b.vince === 'att') {
        lavoro.stati[b.st].o = b.att; lavoro.stati[b.st].s = b.resta;
        mondo.aggiornaStato(b.st, lavoro.stati[b.st], lavoro, true);
        mondo.anello(mondo.centro(b.st), R.COLORI[b.att]);
        pop.innerHTML = `<b style="color:${R.COLORI[b.att]}">Conquistato!</b>`;
        if (b.att === G.io) suono.conquista(); else if (b.def === G.io) suono.perso(); else suono.conquista();
        notizia(`${nomeG(dopo, b.att)} prende ${STATI[b.st].nome}${b.def >= 0 ? ' da ' + nomeG(dopo, b.def) : ''}`, R.COLORI[b.att]);
      } else {
        lavoro.stati[b.st].s = b.resta;
        mondo.aggiornaStato(b.st, lavoro.stati[b.st], lavoro);
        pop.innerHTML = `<b>Difeso!</b>`;
        suono.difesa();
        if (b.def >= 0) notizia(`${STATI[b.st].nome} resiste: ${nomeG(dopo, b.att)} respinto`, b.def >= 0 ? R.COLORI[b.def] : '#fff');
      }
      mondo.disegnaSoldati(lavoro);
      await pausa(0.55 * veloce);
      pop.remove();
    }
  }
  // stato finale e incassi
  mondo.aggiorna(dopo, G.io);
  for (const e of ev.filter(e => e.t === 'eliminato')) notizia(`${nomeG(dopo, e.p)} è fuori dalla partita`, R.COLORI[e.p]);
  const mio = ev.find(e => e.t === 'incasso' && e.p === G.io);
  if (mio) {
    const cap = dopo.stati.findIndex(s => s.cap && s.o === G.io);
    const dove = cap >= 0 ? cap : dopo.stati.findIndex(s => s.o === G.io);
    if (dove >= 0) mondo.monete(dove, `+${mio.soldi} soldi`);
    suono.soldi();
  }
  if (dopo.fase !== 'fine') {
    await pausa(0.6);
    annuncia(`Turno ${dopo.turno}`, dopo.turno === dopo.maxTurni ? 'Ultimo turno!' : '');
    suono.gong();
  }
}

// ---------------- fine ----------------
function mostraFine() {
  const st = G.stato;
  G.fase = 'fine';
  clearInterval(rete);
  const vinto = st.vincitore === G.io;
  if (vinto) suono.vittoria(); else suono.perso();
  $('fineTitolo').textContent = vinto ? 'Hai conquistato il mondo!' : `Vince ${st.giocatori[st.vincitore].nome}`;
  $('fineTesto').textContent = st.come === 'conquista' ? 'Ha preso 10 stati su 20.' : st.come === 'ultimo' ? 'È rimasto l\'unico impero.' : 'Dopo 15 turni ha l\'impero che vale di più.';
  $('fineLista').innerHTML = st.classifica.map(c => `<li><span class="pallino" style="--c:${R.COLORI[c.p]};display:inline-block"></span> ${esc(st.giocatori[c.p].nome)} <span>· ${c.stati} stati · impero da ${c.valore}</span></li>`).join('');
  $('bRivincita').classList.toggle('nascosto', G.modo !== 'solo');
  $('fine').classList.remove('nascosto');
  const cap = st.stati.findIndex(s => s.o === st.vincitore);
  if (cap >= 0) mondo.volaA(cap, 200);
}
$('bRivincita').addEventListener('click', () => { $('fine').classList.add('nascosto'); $('bSolo').click(); });
$('bMenu').addEventListener('click', () => { $('fine').classList.add('nascosto'); history.replaceState(null, '', location.pathname); menu(); });

// ---------------- piccole cose ----------------
function nomeG(st, p) { return p >= 0 ? st.giocatori[p].nome : 'Nessuno'; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function notizia(testo, colore = '#f2c14e') {
  const d = document.createElement('div'); d.className = 'notizia'; d.textContent = testo; d.style.setProperty('--c', colore);
  $('notizie').prepend(d);
  while ($('notizie').children.length > 5) $('notizie').lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
function annuncia(titolo, sotto = '') {
  const a = $('annuncio');
  a.innerHTML = esc(titolo) + (sotto ? `<small>${esc(sotto)}</small>` : '');
  a.classList.remove('nascosto'); a.style.animation = 'none'; void a.offsetWidth; a.style.animation = '';
  clearTimeout(annuncia.t); annuncia.t = setTimeout(() => a.classList.add('nascosto'), 1900);
}
function scoppio(k, html) {
  const d = document.createElement('div'); d.className = 'scoppio'; d.innerHTML = html;
  mondo.strato.appendChild(d);
  const p = mondo.centro(k); p.y += 20;
  const seg = () => { if (!d.isConnected) return; mondo.proietta(p, d); requestAnimationFrame(seg); }; seg();
  return d;
}

$('bAudio').textContent = audioAttivo() ? '🔊' : '🔇';
$('bAudio').addEventListener('click', () => { $('bAudio').textContent = cambiaAudio() ? '🔊' : '🔇'; });
const apriRegole = () => { $('regole').classList.remove('nascosto'); suono.click(); };
$('bRegole').addEventListener('click', apriRegole);
$('bRegoleHome').addEventListener('click', apriRegole);
$('bChiudiRegole').addEventListener('click', () => $('regole').classList.add('nascosto'));
$('zPiu').addEventListener('click', () => mondo.zoom(0.75));
$('zMeno').addEventListener('click', () => mondo.zoom(1.33));
$('zCasa').addEventListener('click', () => { const c = G.stato && G.stato.stati.findIndex(s => s.cap && s.o === G.io); if (c >= 0) mondo.volaA(c, 110); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('regole').classList.add('nascosto'); if (G.fase === 'piano') { G.sel = -1; aggiornaTutto(); } } });
document.addEventListener('pointerdown', () => sblocca(), { once: true });

avvio().then(() => {
  mondo.onClick = k => clickMappa(k);
}).catch(e => { $('caricaTesto').textContent = 'Errore nel caricamento: ' + e.message; console.error(e); });

// per le prove automatiche
window.IMPERI = { G, R, get mondo() { return mondo; } };
