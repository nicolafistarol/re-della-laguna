// Metropoli: tabellone a 8, dadi, compra, costruisci, truppe, attacchi
'use strict';
{
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = M.COLORI.map(c => c.hex);
const euro = n => (n * 1000).toLocaleString('it-IT') + ' €';
const mila = n => n >= 1000 ? (n / 1000).toLocaleString('it-IT', { maximumFractionDigits: 2 }) + ' mln' : n + ' mila';
const wait = ms => new Promise(r => setTimeout(r, ms));
const colId = p => M.COLORI[S.giocatori[p].col].id;
const W = 1480, H = 900;

// ---------- geometria: un 8 sdraiato, caselle a distanza uguale ----------
const POS = (() => {
  const a = 680, b = 1050, N = 4000, pts = [], len = [0];
  for (let i = 0; i <= N; i++) { const t = Math.PI / 2 + 2 * Math.PI * i / N, s = Math.sin(t), c = Math.cos(t), d = 1 + s * s; pts.push([W / 2 + a * c / d, H / 2 + b * s * c / d]); }
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = len[len.length - 1], out = []; let j = 0;
  for (let k = 0; k < M.L; k++) { const L = T * k / M.L; while (len[j + 1] < L) j++; out.push(pts[j]); }
  POS_STRADA = pts.filter((_, i) => i % 20 === 0);
  return out;
})();
var POS_STRADA;

let mioId; try { mioId = localStorage.getItem('metropoli-id'); } catch (e) {}
if (!mioId) { mioId = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('metropoli-id', mioId); } catch (e) {} }

let S = null, ver = 0, code = '', locale = false;
let ultimoEv = -1, coda = [], animando = false, occupato = false, timerBot = null, ultimoCambio = Date.now();
let modo = null, selDa = -1, selTr = -1, nTruppe = 2, posMostrata = [], imperoMostrato = null, ultimoAttacco = null;

const io = () => S ? S.giocatori.findIndex(g => g.id === mioId) : -1;
const mioTurno = () => S && S.fase === 'gioco' && S.turno === io();

function avviso(t) { const a = $('avviso'); a.textContent = t; a.classList.add('su'); clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('su'), 3200); }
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
  const primo = ultimoEv < 0;
  if (primo) ultimoEv = S.nev;
  const nuovi = S.ev.filter(e => e.id > ultimoEv);
  ultimoEv = S.nev;
  // le pedine si spostano solo con l'animazione dei dadi
  S.giocatori.forEach((g, p) => { if (posMostrata[p] == null || primo || !nuovi.some(e => e.t === 'dado' && e.p === p) && !coda.some(e => e.t === 'dado' && e.p === p)) posMostrata[p] = g.pos; });
  if (!mioTurno()) { modo = null; selDa = -1; selTr = -1; }
  disegna();
  coda.push(...nuovi);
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
      if (!s.caselle) { $('homeErr').textContent = 'Questa partita è della versione vecchia. Creane una nuova.'; return; }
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

// ---------- scala del tabellone ----------
function adatta() {
  const a = $('area'), f = Math.min(a.clientWidth / W, a.clientHeight / H);
  $('tav').style.transform = `translate(-50%,-50%) scale(${f})`;
}
addEventListener('resize', adatta);

// strada sotto le caselle
{
  const d = 'M' + POS_STRADA.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L') + ' Z';
  $('strada').setAttribute('viewBox', `0 0 ${W} ${H}`);
  $('strada').innerHTML = `<path d="${d}" class="asfalto"/><path d="${d}" class="riga"/>`;
}

// ---------- disegno ----------
function disegna() {
  if (!S) { mostra('home'); return; }
  if (S.fase === 'attesa') return disegnaSala();
  mostra('gioco'); adatta();
  disegnaCaselle(); disegnaPedine(); disegnaLato();
  programmaBot();
}

// quali caselle si possono cliccare adesso
function validi() {
  if (!mioTurno() || !modo) return null;
  const me = io();
  if (modo === 'costruisci') return M.TERRENI.filter(k => !M.puoCostruire(S, me, k));
  if (modo === 'truppe') return M.mie(S, me).filter(k => S.caselle[k].tr < M.MAX_TRUPPE);
  if (modo === 'attaccaDa') return M.mie(S, me).filter(k => S.caselle[k].tr >= 2 && M.VICINI[k].some(a => !M.puoAttaccare(S, me, k, a)));
  if (modo === 'attaccaA') return M.VICINI[selDa].filter(a => !M.puoAttaccare(S, me, selDa, a));
  return null;
}

function disegnaCaselle() {
  const ok = validi();
  $('caselle').innerHTML = M.CASELLE.map((c, k) => {
    if (k === 20) return '';
    const [x, y] = POS[k], st = S.caselle[k];
    const pos = `left:${x}px;top:${y}px`;
    let cl = 'cas';
    if (ok) cl += ok.includes(k) ? ' ok' : ' spenta';
    if (k === selDa || k === selTr) cl += ' scelta';
    if (c.tipo === 'partenza') return `<div class="${cl} partenza" data-k="${k}" style="${pos}"><b>PARTENZA</b><small>+${M.STIPENDIO} mila<br>ogni passaggio</small></div>`;
    if (c.tipo === 'caserma') return `<div class="${cl} caserma" data-k="${k}" style="${pos}"><span class="icona">⚔️</span><b>CASERMA</b><small>+2 truppe gratis</small></div>`;
    const q = M.QUARTIERI[c.q], o = st.own;
    let img = '', sotto = `${mila(c.prezzo)}`;
    if (o >= 0) {
      const id = colId(o);
      img = st.liv ? `<img src="img/${['', 'casa', 'palazzo', 'hotel'][st.liv]}-${id}.webp" alt="">` : `<img class="band" src="img/bandiera-${id}.webp" alt="">`;
      sotto = `affitto ${mila(M.affitto(S, k))}`;
      cl += ' presa';
    } else img = '<img class="libero" src="img/cantiere.webp" alt="">';
    const compl = M.completo(S, k);
    return `<div class="${cl}${compl ? ' completo' : ''}" data-k="${k}" style="${pos};--q:${q[1]};${o >= 0 ? '--o:' + COL[S.giocatori[o].col] : ''}">
      ${img}
      <div class="nome">${esc(c.nome)}</div><div class="prezzo">${sotto}</div>
      ${st.tr ? `<div class="truppe">⚔ ${st.tr}</div>` : ''}${compl ? '<div class="corona">★</div>' : ''}</div>`;
  }).join('');
}
function disegnaPedine() {
  $('pedine').innerHTML = S.giocatori.map((g, p) => {
    if (g.fuori) return '';
    const k = posMostrata[p] ?? g.pos, [x, y] = POS[k];
    const off = (k % 20 === 0 ? [[-62, 0], [62, 0], [0, -62], [0, 62]] : [[-24, -24], [24, -24], [-24, 24], [24, 24]])[p];
    return `<div class="pedina${p === S.turno ? ' ora' : ''}" id="ped${p}" style="left:${x + off[0]}px;top:${y + off[1]}px;background:${COL[g.col]}">${esc(g.nome[0].toUpperCase())}</div>`;
  }).join('');
}

function guida() {
  const me = io(), g = S.giocatori[me];
  if (S.fase === 'fine') { const v = S.giocatori[S.vincitore]; return { t: `Vince ${v.nome}!`, p: S.perche === 'meta' ? 'Il suo impero vale più di un milione.' : S.perche === 'ultimo' ? 'Tutti gli altri sono in bancarotta.' : 'Finito il tempo: il suo impero vale di più.' }; }
  if (!mioTurno()) { const ora = S.giocatori[S.turno]; return { t: `Tocca a ${ora.nome}`, p: ora.bot ? 'Il computer sta giocando...' : 'Aspetta la sua mossa.' }; }
  const primo = S.giro === 1, c = M.CASELLE[g.pos];
  if (S.step === 'dado') return { t: 'Tocca a te!', p: primo ? 'Premi "Tira i dadi". La tua pedina avanza sulla strada.' : 'Tira i dadi per muoverti.', guida: primo };
  if (S.step === 'compra') return { t: `Sei su ${c.nome}`, p: `È libera. Comprala: chi ci passa sopra ti paga l'affitto.` + (primo ? ' Più vie dello stesso colore hai, meglio è.' : ''), guida: primo };
  if (modo === 'costruisci') return { t: 'Costruisci', p: 'Clicca una tua casella illuminata. Terreno → Casa → Palazzo → Hotel. Ogni piano fa salire l\'affitto.' };
  if (modo === 'truppe') return { t: 'Arruola truppe', p: selTr < 0 ? 'Clicca la tua casella dove mettere le truppe. Le truppe difendono e servono per attaccare.' : 'Scegli quante truppe e conferma.' };
  if (modo === 'attaccaDa') return { t: 'Attacca', p: 'Clicca la tua casella da cui partire (servono almeno 2 truppe).' };
  if (modo === 'attaccaA') return { t: 'Attacca', p: 'Ora clicca la casella del rivale da prendere (è illuminata).' };
  if (primo) return { t: 'Ora puoi fare altro', p: 'Costruisci per far salire l\'affitto, arruola truppe per difenderti e attaccare. Quando hai finito, premi "Fine turno".', guida: true };
  return { t: 'Le tue mosse', p: 'Costruisci, arruola o attacca. Poi "Fine turno".' };
}

function disegnaLato() {
  const me = io(), g = S.giocatori[me];
  $('pGiro').textContent = `Giro ${S.giro}`;
  $('pCodice').textContent = locale ? 'Partita contro il computer' : 'Codice ' + code;
  if (g) {
    const v = M.valore(S, me);
    contaImpero(v);
    $('soldi').textContent = euro(g.soldi);
    $('metaBar').style.width = Math.min(100, v / M.META * 100) + '%';
    $('metaTxt').textContent = v >= M.META ? 'Un milione!' : `Ti mancano ${euro(M.META - v)} per vincere`;
  }
  $('cassa').hidden = !g;
  const gd = guida(), t = $('turno');
  t.className = 'turno' + (gd.guida ? ' guida' : mioTurno() ? ' mio' : '');
  t.innerHTML = `<h3>${esc(gd.t)}</h3><p>${esc(gd.p)}</p>`;
  $('dadi').innerHTML = `<div class="dado">${S.dadi[0]}</div><div class="dado">${S.dadi[1]}</div>`;
  // bottoni
  let b = '';
  if (mioTurno() && !animando) {
    if (S.step === 'dado') b = `<button class="primario grande pulsa" data-a="tira">🎲 Tira i dadi</button>`;
    else if (S.step === 'compra') { const c = M.CASELLE[g.pos], ce = g.soldi >= c.prezzo;
      b = `<div class="offerta" style="--q:${M.QUARTIERI[c.q][1]}"><div class="banda">${esc(M.QUARTIERI[c.q][0])}</div><b>${esc(c.nome)}</b><span>Prezzo ${euro(c.prezzo)} · affitto ${euro(M.affitto(S, g.pos))}</span></div>
        <div class="due"><button class="primario${S.giro === 1 ? ' pulsa' : ''}" data-a="compra" ${ce ? '' : 'disabled'}>Compra</button><button data-a="nocompra">No grazie</button></div>${ce ? '' : '<small class="no">Non hai abbastanza soldi.</small>'}`; }
    else if (modo === 'truppe' && selTr >= 0) {
      const max = Math.max(1, Math.min(M.MAX_TRUPPE - S.caselle[selTr].tr, Math.floor(g.soldi / M.PREZZO_TRUPPA)));
      nTruppe = Math.min(Math.max(1, nTruppe), max);
      b = `<div class="conta"><button data-a="meno" aria-label="Meno truppe">−</button><b>${nTruppe} truppe</b><button data-a="piu" aria-label="Più truppe">+</button></div>
        <div class="due"><button class="primario" data-a="arruola">Arruola per ${euro(nTruppe * M.PREZZO_TRUPPA)}</button><button data-a="annulla">Annulla</button></div>`;
    } else if (modo) b = `<button class="grande" data-a="annulla">Annulla</button>`;
    else b = `<div class="tre">
      <button data-a="costruisci" ${S.costruito ? 'disabled title="Una costruzione per turno"' : ''}>🏗️ Costruisci</button>
      <button data-a="truppe">⚔️ Truppe <small>${mila(M.PREZZO_TRUPPA)} l'una</small></button>
      <button data-a="attacca">🎯 Attacca</button></div>
      <button class="primario grande" data-a="fine">Fine turno</button>`;
  }
  $('azioni').innerHTML = b;
  $('giocatori').innerHTML = '<h4>Imperi</h4>' + S.giocatori.map((x, p) => `<div class="gioc${p === S.turno && S.fase === 'gioco' ? ' ora' : ''}${x.fuori ? ' fuori' : ''}"><span class="dot" style="background:${COL[x.col]}"></span><div><b>${esc(x.nome)}</b>${p === me ? ' (tu)' : ''}<small>${x.fuori ? 'in bancarotta' : `${M.mie(S, p).length} vie · ${M.truppeDi(S, p)} truppe · cassa ${mila(x.soldi)}`}</small></div><div class="num">${mila(M.valore(S, p))}</div></div>`).join('');
  $('diario').innerHTML = '<h4>Cosa succede</h4>' + S.log.slice(0, 7).map(l => `<div>${esc(l)}</div>`).join('');
}
let tween;
function contaImpero(fine) {
  const el = $('impero'), da = imperoMostrato ?? fine;
  imperoMostrato = fine;
  if (da === fine) { el.textContent = euro(fine); return; }
  cancelAnimationFrame(tween);
  const t0 = performance.now();
  const passo = now => { const x = Math.min(1, (now - t0) / 900); el.textContent = euro(Math.round(da + (fine - da) * (1 - (1 - x) ** 3))); if (x < 1) tween = requestAnimationFrame(passo); };
  tween = requestAnimationFrame(passo);
}

// ---------- clic ----------
$('azioni').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled || !mioTurno()) return;
  const a = b.dataset.a, me = io();
  if (a === 'tira') agisci(s => M.tira(s, me));
  else if (a === 'compra') agisci(s => M.compra(s, me, true));
  else if (a === 'nocompra') agisci(s => M.compra(s, me, false));
  else if (a === 'fine') { modo = null; agisci(s => M.fineTurno(s, me)); }
  else if (a === 'annulla') { modo = null; selDa = -1; selTr = -1; disegna(); }
  else if (a === 'costruisci') { modo = 'costruisci'; if (!validi().length) { modo = null; avviso(M.mie(S, me).length ? 'Non hai abbastanza soldi per costruire.' : 'Prima compra una casella.'); } disegna(); }
  else if (a === 'truppe') { modo = 'truppe'; selTr = -1; if (!validi().length) { modo = null; avviso('Prima compra una casella dove mettere le truppe.'); } disegna(); }
  else if (a === 'attacca') { modo = 'attaccaDa'; selDa = -1; if (!validi().length) { modo = null; avviso('Per attaccare serve una tua casella con almeno 2 truppe vicina a una casella di un rivale.'); } disegna(); }
  else if (a === 'piu') { nTruppe++; disegna(); }
  else if (a === 'meno') { nTruppe--; disegna(); }
  else if (a === 'arruola') { const k = selTr, n = nTruppe; modo = null; selTr = -1; agisci(s => M.arruola(s, me, k, n)); }
});
$('caselle').addEventListener('click', e => {
  const t = e.target.closest('[data-k]'); if (!t || !S) return;
  const k = +t.dataset.k, ok = validi(), me = io();
  if (ok) {
    if (!ok.includes(k)) { avviso('Clicca una casella illuminata, oppure Annulla.'); return; }
    if (modo === 'costruisci') { modo = null; agisci(s => M.costruisci(s, me, k)); }
    else if (modo === 'truppe') { selTr = k; nTruppe = 2; disegna(); }
    else if (modo === 'attaccaDa') { selDa = k; modo = 'attaccaA'; disegna(); }
    else if (modo === 'attaccaA') { const da = selDa; modo = null; selDa = -1; ultimoAttacco = { da, a: k }; agisci(s => M.attacca(s, me, da, k)); }
    return;
  }
  info(k);
});
function info(k) {
  const c = M.CASELLE[k], st = S.caselle[k];
  if (c.tipo === 'partenza') return finestra(`<h2>Partenza</h2><p>Sta al centro dell'8: ci passi due volte a ogni giro. Ogni volta prendi ${euro(M.STIPENDIO)}.</p>`);
  if (c.tipo === 'caserma') return finestra(`<h2>Caserma</h2><p>Se ti fermi qui ricevi 2 truppe gratis sulla tua casella più esposta.</p>`);
  const q = M.QUARTIERI[c.q], o = st.own;
  const righe = [0, 1, 2, 3].map(l => `<tr${l === st.liv && o >= 0 ? ' class="ora"' : ''}><td>${M.EDIFICI[l]}</td><td>${l ? euro(M.costoEdificio(k, l)) : euro(c.prezzo)}</td><td>${euro(Math.round(c.prezzo * 0.15 * [1, 4, 10, 25][l]))}</td></tr>`).join('');
  finestra(`<h2>${esc(c.nome)}</h2><p class="q" style="--q:${q[1]}">Quartiere ${esc(q[0])} (3 vie)</p>
    <p>${o >= 0 ? `Di <b>${esc(S.giocatori[o].nome)}</b> · ${M.EDIFICI[st.liv]} · ${st.tr} truppe` : 'Libera: la compri se ci finisci sopra.'}</p>
    <table class="tab"><tr><th></th><th>Costa</th><th>Affitto</th></tr>${righe}</table>
    <p class="sotto">Se hai tutte e 3 le vie del quartiere, l'affitto raddoppia (★).</p>`);
}

// ---------- animazioni ----------
function vola(k, testo, meno) {
  const [x, y] = POS[k], d = document.createElement('div');
  d.className = 'volo' + (meno ? ' meno' : ''); d.textContent = testo;
  d.style.left = x + 'px'; d.style.top = (y - 40) + 'px';
  $('volanti').appendChild(d); setTimeout(() => d.remove(), 2300);
}
function volaSoldi(d) {
  const s = document.createElement('span');
  s.textContent = (d > 0 ? '+' : '') + euro(d); s.style.color = d > 0 ? '#7cf0a8' : '#ff9d92';
  $('voloSoldi').appendChild(s); setTimeout(() => s.remove(), 2100);
}
async function muovi(e) {
  $('dadi').classList.add('gira'); Suoni.suona('dadi');
  await wait(550);
  $('dadi').classList.remove('gira');
  $('dadi').innerHTML = `<div class="dado">${e.d[0]}</div><div class="dado">${e.d[1]}</div>`;
  const passi = e.d[0] + e.d[1];
  for (let i = 1; i <= passi; i++) {
    posMostrata[e.p] = (e.da + i) % M.L;
    const el = $('ped' + e.p);
    if (el) { const [x, y] = POS[posMostrata[e.p]], off = (posMostrata[e.p] % 20 === 0 ? [[-62, 0], [62, 0], [0, -62], [0, 62]] : [[-24, -24], [24, -24], [-24, 24], [24, 24]])[e.p]; el.style.left = x + off[0] + 'px'; el.style.top = y + off[1] + 'px'; el.classList.remove('salta'); void el.offsetWidth; el.classList.add('salta'); }
    Suoni.suona('passo');
    await wait(170);
  }
  posMostrata[e.p] = e.a;
}
async function dadiAttacco(e) {
  const ga = S.giocatori[e.p], gd = S.giocatori[e.dif], me = io();
  const d = (arr, c) => arr.map(x => `<div class="dado" style="background:${c};color:#fff">${x}</div>`).join('');
  const ancora = e.p === me && mioTurno() && !e.conq && !M.puoAttaccare(S, me, e.da, e.a);
  Suoni.suona('dadi');
  setTimeout(() => Suoni.suona((e.p === me ? e.conq : e.dif === me ? !e.conq : e.conq) ? 'vinci' : 'sconfitta'), 450);
  finestra(`<h2>${e.conq ? esc(ga.nome) + ' conquista ' + esc(M.CASELLE[e.a].nome) + '!' : 'Battaglia su ' + esc(M.CASELLE[e.a].nome)}</h2>
    <p><b>${esc(ga.nome)}</b> attacca da ${esc(M.CASELLE[e.da].nome)}</p><div class="dadi">${d(e.dA, COL[ga.col])}</div>
    <p><b>${esc(gd.nome)}</b> difende</p><div class="dadi">${d(e.dD, COL[gd.col])}</div>
    <p>Si confrontano i dadi più alti. In pareggio vince chi difende.<br>${esc(ga.nome)} perde <b>${e.persiA}</b> truppe, ${esc(gd.nome)} perde <b>${e.persiD}</b>.</p>
    ${e.conq ? `<p class="bene">La casella passa a ${esc(ga.nome)}${['', ' con la sua Casa', ' con il suo Palazzo', ' con il suo Hotel'][S.caselle[e.a].liv]}!</p>` : ''}`,
    ancora ? 0 : 3400, ancora ? `<button class="primario" id="bAncora">Attacca ancora</button>` : '');
  if (ancora) $('bAncora').onclick = () => { chiudi(); const { da, a } = e; agisci(s => M.attacca(s, me, da, a)); };
  await new Promise(r => { const t = setInterval(() => { if ($('velo').hidden) { clearInterval(t); r(); } }, 150); });
}
async function anima() {
  if (animando) return;
  animando = true; disegnaLato();
  const me = io();
  while (coda.length) {
    const e = coda.shift();
    if (e.t === 'dado') { await muovi(e); }
    else if (e.t === 'soldi') { if (e.p === me) { volaSoldi(e.d); if (e.mot === 'Partenza') Suoni.suona('soldi'); } if (e.mot === 'Partenza') vola(S.giocatori[e.p].pos, '+' + euro(e.d)); }
    else if (e.t === 'affitto') { vola(e.k, `${S.giocatori[e.p].nome} paga ${euro(e.n)}`, e.p === me); Suoni.suona(e.p === me ? 'perdi' : e.a === me ? 'soldi' : 'click'); if (e.p === me) volaSoldi(-e.n); if (e.a === me) volaSoldi(e.n); await wait(1100); }
    else if (e.t === 'compra') { Suoni.suona('gioca'); vola(e.k, `${S.giocatori[e.p].nome} compra!`); pop(e.k); await wait(500); }
    else if (e.t === 'costruisci') { Suoni.suona('costruisci'); vola(e.k, M.EDIFICI[e.liv] + '!'); pop(e.k); await wait(600); }
    else if (e.t === 'truppe') { Suoni.suona('trasloco'); vola(e.k, `+${e.n} truppe`); pop(e.k); await wait(450); }
    else if (e.t === 'attacco') await dadiAttacco(e);
    else if (e.t === 'fuori') { Suoni.suona('sconfitta'); finestra(`<h2>${esc(S.giocatori[e.p].nome)} è in bancarotta!</h2><p>Non poteva pagare: esce dal gioco.</p>`, 3000); await new Promise(r => { const t = setInterval(() => { if ($('velo').hidden) { clearInterval(t); r(); } }, 150); }); }
  }
  S.giocatori.forEach((g, p) => posMostrata[p] = g.pos);
  animando = false;
  disegnaPedine(); disegnaLato();
  if (mioTurno() && S.step === 'dado' && !anima.mio) { anima.mio = 1; Suoni.suona('turno'); }
  if (!mioTurno()) anima.mio = 0;
  programmaBot();
  if (S.fase === 'fine' && !anima.fine) {
    anima.fine = 1; Suoni.suona('fine');
    const v = S.giocatori[S.vincitore], gd = guida();
    finestra(`<h2>${esc(gd.t)}</h2><p>${esc(gd.p)}</p><p>${S.giocatori.map((x, p) => esc(x.nome) + ': ' + euro(M.valore(S, p))).join('<br>')}</p>`, 0, '<button id="bNuova" class="primario">Nuova partita</button>');
    $('bNuova').onclick = () => { location.href = location.pathname; };
  }
}
function pop(k) { const el = document.querySelector(`.cas[data-k="${k}"]`); if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } }

// ---------- finestre ----------
function finestra(html, chiudiDopo, extra = '') {
  $('finestra').innerHTML = html + `<div class="due">${extra}<button ${extra ? '' : 'class="primario"'} id="bChiudi">${extra.includes('bAncora') ? 'Basta' : extra ? 'Chiudi' : 'Ok'}</button></div>`;
  $('velo').hidden = false;
  $('bChiudi').onclick = chiudi; ($('bAncora') || $('bChiudi')).focus();
  clearTimeout(finestra._t); if (chiudiDopo) finestra._t = setTimeout(chiudi, chiudiDopo);
}
function chiudi() { $('velo').hidden = true; clearTimeout(finestra._t); }
$('velo').addEventListener('click', e => { if (e.target === $('velo')) chiudi(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('velo').hidden) chiudi(); else if (modo) { modo = null; selDa = -1; selTr = -1; disegna(); } } });
function regole() {
  finestra(`<h2>Come si gioca</h2><ol>
  <li><b>Tira i dadi</b> e avanza sulla strada a forma di 8. Ogni volta che passi dalla Partenza, al centro, prendi ${euro(M.STIPENDIO)}.</li>
  <li><b>Compra</b> le vie libere dove ti fermi. Chi passa sulle tue vie ti paga l'affitto.</li>
  <li><b>Costruisci</b> (una volta per turno): Casa, Palazzo, Hotel. Più alto, più affitto. Tutte e 3 le vie di un colore = affitto doppio ★.</li>
  <li><b>Truppe</b>: costano ${euro(M.PREZZO_TRUPPA)} l'una e stanno sulle tue vie. Con 2 o più truppe puoi <b>attaccare</b> una via vicina di un rivale: si tirano i dadi come a Risiko. Se vinci, la via è tua con tutti gli edifici.</li>
  <li><b>Vinci</b> quando il tuo impero (soldi + vie + edifici + truppe) vale 1.000.000 €. Chi non può pagare va in bancarotta.</li></ol>`);
}

// ---------- computer ----------
function programmaBot() {
  clearTimeout(timerBot);
  if (!S || S.fase !== 'gioco' || !S.giocatori[S.turno].bot) return;
  const host = locale || (S.giocatori.find(g => !g.bot) || {}).id === mioId;
  const attesa = host ? 800 : Math.max(1500, 12000 - (Date.now() - ultimoCambio));
  timerBot = setTimeout(() => {
    if (animando || !$('velo').hidden || occupato) { programmaBot(); return; }
    if (S.fase === 'gioco' && S.giocatori[S.turno].bot) agisci(s => { M.mossaComputer(s); return null; });
  }, attesa);
}

disegna();
}
