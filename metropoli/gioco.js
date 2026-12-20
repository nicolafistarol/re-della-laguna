// Metropoli: schermate e comandi
'use strict';
{
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = ['#ff6a1f', '#2f6bff', '#f2b705', '#e0298a'];
const SLOT = [[0, -40], [-66, 0], [66, 0], [0, 40]];
const centro = k => { const i = Math.floor(k / 3), j = k % 3; return [500 + 167.5 * (j - i), 98 + 89.5 * (i + j)]; };
const ORDINE = [0, 1, 2, 3]; // dietro, sinistra, destra, davanti

let mioId; try { mioId = localStorage.getItem('metropoli-id'); } catch (e) {}
if (!mioId) { mioId = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('metropoli-id', mioId); } catch (e) {} }

let S = null, ver = 0, code = '', locale = false, sel = -1;
let visto = { battaglia: 0, costruito: 0, anno: 0 }, ultimoCambio = Date.now(), occupato = false, timerBot = null, regoleViste = false;

const io = () => S ? S.giocatori.findIndex(g => g.id === mioId) : -1;
const mioTurno = () => S && S.fase === 'gioco' && S.turno === io();

function avviso(t) { const a = $('avviso'); a.textContent = t; a.classList.add('su'); clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('su'), 2600); }
function mostra(id) { document.querySelectorAll('.schermo').forEach(s => s.classList.toggle('attivo', s.id === id)); }

// ---------- azioni ----------
async function agisci(fn) {
  if (!S || occupato) return;
  if (locale) { const e = fn(S); if (e) avviso(e); disegna(); return; }
  occupato = true;
  try {
    const copia = structuredClone(S);
    const e = fn(copia);
    if (e) { avviso(e); return; }
    const v = await Rete.salva(code, ver, copia);
    if (v == null) { avviso('Qualcun altro ha appena giocato: riprova.'); await aggiorna(true); return; }
    S = copia; ver = v; ultimoCambio = Date.now(); disegna();
  } catch (err) { avviso('Connessione persa. Riprovo...'); }
  finally { occupato = false; }
}

async function aggiorna(forza) {
  if (locale || !code) return;
  try {
    if (!forza) { const r = await Rete.leggi(code, true); if (!r || r.version === ver) return; }
    const r = await Rete.leggi(code, false);
    if (!r) return;
    if (r.version !== ver) { S = r.state; ver = r.version; ultimoCambio = Date.now(); disegna(); }
  } catch (e) {}
}
setInterval(() => { if (!occupato) aggiorna(false); }, 1000);

function codiceNuovo() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => a[Math.floor(Math.random() * a.length)]).join(''); }
function nome() { const n = $('nome').value.trim(); try { localStorage.setItem('metropoli-nome', n); } catch (e) {} return n || 'Giocatore'; }
try { $('nome').value = localStorage.getItem('metropoli-nome') || ''; } catch (e) {}
const qs = new URLSearchParams(location.search).get('c'); if (qs) $('codice').value = qs.toUpperCase();

$('bCrea').onclick = async () => {
  $('homeErr').textContent = '';
  const n = nome();
  for (let t = 0; t < 4; t++) {
    const c = codiceNuovo(), s = M.nuovaStanza(c);
    M.aggiungi(s, { id: mioId, nome: n });
    try { if (await Rete.crea(c, s)) { code = c; S = s; ver = 1; locale = false; history.replaceState(null, '', '?c=' + c); disegna(); return; } }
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
      if (s.giocatori.some(g => g.id === mioId) || s.fase !== 'attesa') { S = s; ver = r.version; history.replaceState(null, '', '?c=' + c); disegna(); return; }
      if (s.giocatori.length >= 4) { $('homeErr').textContent = 'La partita è piena.'; return; }
      M.aggiungi(s, { id: mioId, nome: n });
      const v = await Rete.salva(c, r.version, s);
      if (v != null) { S = s; ver = v; history.replaceState(null, '', '?c=' + c); disegna(); return; }
    }
    $('homeErr').textContent = 'Troppa gente sta entrando insieme. Riprova.';
  } catch (e) { $('homeErr').textContent = 'Non riesco a collegarmi. Controlla internet e riprova.'; }
};
$('codice').addEventListener('keydown', e => { if (e.key === 'Enter') $('bEntra').click(); });

$('bSolo').onclick = () => {
  locale = true; code = '';
  S = M.nuovaStanza('SOLO');
  M.aggiungi(S, { id: mioId, nome: nome() });
  ['Marco', 'Giulia', 'Sara'].forEach((n, i) => M.aggiungi(S, { id: 'bot' + i, nome: n, bot: true }));
  M.inizia(S); disegna();
};

$('bCopia').onclick = async () => {
  const link = location.origin + location.pathname + '?c=' + code;
  try { await navigator.clipboard.writeText(link); avviso('Link copiato. Mandalo agli amici!'); } catch (e) { avviso(link); }
};
$('bBot').onclick = () => agisci(s => { const n = ['Marco', 'Giulia', 'Sara', 'Luca'].find(x => !s.giocatori.some(g => g.nome === x)) || 'Computer'; return M.aggiungi(s, { id: 'bot' + Math.random().toString(36).slice(2, 7), nome: n, bot: true }) ? null : 'La partita è piena.'; });
$('bInizia').onclick = () => agisci(s => M.inizia(s) ? null : 'Servono almeno 2 giocatori. Aggiungi un computer o aspetta un amico.');
$('bFine').onclick = () => { if (S && S.passo === 'rinforzi') { agisci(s => M.mettiTutte(s, io())); return; } sel = -1; agisci(s => M.fineTurno(s, io())); };
$('bRegole').onclick = regole;

// ---------- disegno ----------
function disegna() {
  if (!S) { mostra('home'); return; }
  if (S.fase === 'attesa') return disegnaSala();
  mostra('gioco');
  disegnaMappa(); disegnaLato();
  if (!regoleViste && S.anno === 1 && io() >= 0) { regoleViste = true; try { if (!localStorage.getItem('metropoli-regole')) { localStorage.setItem('metropoli-regole', '1'); regole(); } } catch (e) { regole(); } }
  else eventi();
  programmaBot();
}

function disegnaSala() {
  mostra('sala');
  $('salaCodice').textContent = code;
  const host = S.giocatori[0] && S.giocatori[0].id === mioId;
  $('salaLista').innerHTML = S.giocatori.map((g, p) => `<li><span class="dot" style="background:${COL[p]}"></span>${esc(g.nome)}${g.bot ? ' (computer)' : ''}${g.id === mioId ? ' (tu)' : ''}</li>`).join('') +
    Array.from({ length: 4 - S.giocatori.length }, () => '<li style="opacity:.5">Posto libero</li>').join('');
  $('salaHost').hidden = !host; $('salaAttesa').hidden = host;
  $('bBot').disabled = S.giocatori.length >= 4;
}

function disegnaMappa() {
  const me = io();
  const sprite = [], tags = [];
  S.quartieri.forEach((q, k) => {
    const [cx, cy] = centro(k);
    ORDINE.forEach(n => {
      const t = q.slot[n]; if (!t) return;
      const [dx, dy] = SLOT[n];
      const nuovo = S.costruito && S.costruito.k === k && S.costruito.n === n && S.costruito.id > visto.costruito;
      const col = q.own >= 0 ? M.COLORI[S.giocatori[q.own].col].id : 'arancio';
      sprite.push({ y: cy + dy, h: `<img class="edificio${nuovo ? ' nuovo' : ''}" src="img/${t}-${col}.webp" alt="" style="left:${(cx + dx) / 10}%;top:${(cy + dy + 36) / 5.63}%">` });
    });
    if (q.own >= 0) {
      const p = q.own, g = S.giocatori[p];
      tags.push(`<div class="etichetta" style="left:${cx / 10}%;top:${(cy + 66) / 5.63}%"><span class="sq" style="background:${COL[g.col]}">${q.sq}</span>${q.ab} ab.</div>`);
    } else {
      tags.push(`<div class="etichetta libero" style="left:${cx / 10}%;top:${cy / 5.63}%"><span class="sq" style="background:#7a8391">${q.sq}</span>Libero · ${M.PREZZO_TERRENO} €</div>`);
    }
  });
  sprite.sort((a, b) => a.y - b.y);
  $('strato').innerHTML = sprite.map(s => s.h).join('');
  $('etichette').innerHTML = tags.join('');
  const bers = sel >= 0 && S.quartieri[sel].own === me && S.quartieri[sel].sq >= 2 ? M.vicini(sel).filter(v => S.quartieri[v].own !== me) : [];
  $('zone').innerHTML = S.quartieri.map((q, k) => {
    const [cx, cy] = centro(k);
    const pts = `${cx},${cy - 80} ${cx + 130},${cy} ${cx},${cy + 80} ${cx - 130},${cy}`;
    const c = q.own >= 0 ? COL[S.giocatori[q.own].col] : 'transparent';
    let cl = 'zona';
    if (k === sel) cl += ' sel'; else if (bers.includes(k) && mioTurno() && S.passo === 'azioni') cl += ' bersaglio';
    return `<polygon class="${cl}" data-k="${k}" points="${pts}" style="${k === sel || cl.includes('bersaglio') ? '' : `stroke:${c};stroke-width:3`}"><title>Quartiere ${k + 1}</title></polygon>`;
  }).join('');
}

$('zone').addEventListener('click', e => {
  const t = e.target.closest('[data-k]'); if (!t || !S) return;
  const k = +t.dataset.k, me = io();
  if (mioTurno() && S.passo === 'rinforzi') {
    if (S.quartieri[k].own === me) { agisci(s => M.metti(s, me, k)); return; }
    avviso('Prima metti le squadre nei tuoi quartieri.'); return;
  }
  if (mioTurno() && sel >= 0 && S.quartieri[sel].own === me && S.quartieri[k].own !== me && M.vicini(sel).includes(k) && S.quartieri[sel].sq >= 2) {
    const da = sel; agisci(s => M.attacca(s, me, da, k)); return;
  }
  sel = sel === k ? -1 : k; disegna();
});

function disegnaLato() {
  const me = io(), g = S.giocatori[me], ora = S.giocatori[S.turno];
  $('pAnno').innerHTML = `Anno <b>${S.anno}</b> di ${M.ANNI}`;
  if (g) {
    $('pSoldi').innerHTML = `<b>${g.soldi.toLocaleString('it-IT')} €</b>`;
    $('pAb').innerHTML = `<b>${M.abitantiDi(S, me)}</b> abitanti`;
    $('pSq').innerHTML = `<b>${M.squadreDi(S, me)}</b> squadre`;
  } else { $('pSoldi').textContent = 'Stai guardando'; $('pAb').textContent = ''; $('pSq').textContent = ''; }
  $('pCodice').textContent = locale ? 'Partita da solo' : 'Codice ' + code;

  const t = $('turno');
  if (S.fase === 'fine') {
    const v = S.giocatori[S.vincitore];
    t.className = 'turno mio'; t.innerHTML = `<h3>Vince ${esc(v.nome)}!</h3><p>${M.abitantiDi(S, S.vincitore)} abitanti nei suoi quartieri.</p>`;
  } else if (mioTurno()) {
    t.className = 'turno mio';
    t.innerHTML = S.passo === 'rinforzi'
      ? `<h3>Tocca a te!</h3><ol><li><b>Metti ${S.rinforzi} squadre</b>: clicca i tuoi quartieri.</li><li>Poi costruisci, compra o attacca.</li></ol>`
      : `<h3>Tocca a te!</h3><ol><li>Clicca un tuo quartiere per costruire o attaccare.</li><li>Clicca un terreno libero vicino per comprarlo.</li><li>Quando hai finito: <b>Fine turno</b>.</li></ol>`;
  } else {
    t.className = 'turno'; t.innerHTML = `<h3>Tocca a ${esc(ora.nome)}</h3><p>${ora.bot ? 'Il computer sta pensando...' : 'Aspetta la sua mossa.'}</p>`;
  }

  $('giocatori').innerHTML = S.giocatori.map((x, p) => `<div class="gioc${p === S.turno && S.fase === 'gioco' ? ' ora' : ''}${x.fuori ? ' fuori' : ''}"><span class="dot" style="background:${COL[x.col]}"></span><div><b>${esc(x.nome)}</b>${p === me ? ' (tu)' : ''}<small>${M.mie(S, p).length} quartieri · ${M.squadreDi(S, p)} squadre · ${x.soldi} € · tasse ${M.TASSE[x.tasse].nome.toLowerCase()}</small></div><div class="num">${M.abitantiDi(S, p)}<small>abitanti</small></div></div>`).join('');

  disegnaPannello();

  const tz = $('tasse');
  if (g && S.fase === 'gioco') {
    const can = mioTurno();
    tz.innerHTML = `<b>Le tue tasse</b> <span style="color:var(--soft)">(per ogni abitante, ogni anno)</span><div class="scelte">${M.TASSE.map((x, i) => `<button data-t="${i}" class="${g.tasse === i ? 'on' : ''}" ${can ? '' : 'disabled'}>${x.nome}<br>${x.euro} €</button>`).join('')}</div><p>${M.TASSE[g.tasse].testo}.</p>`;
    tz.hidden = false;
  } else tz.hidden = true;
  $('bFine').hidden = !mioTurno();
  $('bFine').textContent = S.passo === 'rinforzi' ? 'Metti le squadre in automatico' : 'Fine turno';
  $('diario').innerHTML = S.log.map(l => `<div>${esc(l)}</div>`).join('');
}
$('tasse').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) agisci(s => M.cambiaTasse(s, io(), +b.dataset.t)); });

function disegnaPannello() {
  const P = $('pannello'), me = io();
  if (sel < 0) { P.innerHTML = '<p>Clicca un quartiere sulla mappa per vedere cosa puoi fare.</p>'; return; }
  const q = S.quartieri[sel], mio = q.own === me, g = S.giocatori[me];
  const chi = q.own >= 0 ? S.giocatori[q.own].nome : 'nessuno';
  let h = `<h4>Quartiere ${sel + 1}</h4><p>Padrone: <b>${esc(chi)}</b> · ${q.sq} squadre · ${q.ab} abitanti su ${M.posti(q)} posti</p>`;
  h += `<div class="slot-griglia">${q.slot.map(t => `<div class="slot">${t ? M.EDIFICI[t].nome : 'Spazio libero'}</div>`).join('')}</div>`;
  const azioni = mioTurno() && S.passo === 'azioni';
  if (mio && azioni) {
    const libero = q.slot.indexOf(null);
    if (libero >= 0) {
      h += `<b>Costruisci</b><div class="costr">${Object.entries(M.EDIFICI).map(([id, e]) => `<button data-c="${id}" ${g.soldi < e.costo ? 'disabled' : ''}><img src="img/${id}-${M.COLORI[g.col].id}.webp" alt=""><span>${e.nome}<small>${e.testo}</small></span><b>${e.costo} €</b></button>`).join('')}</div>`;
    } else h += '<p>Il quartiere è pieno.</p>';
    const bers = M.vicini(sel).filter(v => S.quartieri[v].own !== me);
    if (bers.length) {
      h += q.sq >= 2
        ? `<b>Attacca un vicino</b> <span style="color:var(--soft)">(o cliccalo sulla mappa)</span><div class="attacchi">${bers.map(v => { const d = S.quartieri[v]; const n = d.own >= 0 ? S.giocatori[d.own].nome : 'terreno libero'; return `<button data-a="${v}">Attacca ${esc(n)} (quartiere ${v + 1}, ${d.sq} squadre)</button>`; }).join('')}</div>`
        : '<p>Per attaccare servono almeno 2 squadre qui.</p>';
    }
  } else if (q.own === -1 && azioni) {
    const vicino = M.vicini(sel).some(v => S.quartieri[v].own === me);
    h += vicino ? `<button class="primario" id="bCompra" ${g.soldi < M.PREZZO_TERRENO ? 'disabled' : ''}>Compra questo terreno: ${M.PREZZO_TERRENO} €</button><p>Oppure prendilo con le squadre: costa meno soldi ma rischi.</p>` : '<p>Puoi comprarlo solo se è vicino a un tuo quartiere.</p>';
  } else if (q.own >= 0 && !mio && azioni) {
    const da = M.vicini(sel).filter(v => S.quartieri[v].own === me && S.quartieri[v].sq >= 2);
    h += da.length ? `<b>Attacca da</b><div class="attacchi">${da.map(v => `<button data-da="${v}">Quartiere ${v + 1} (${S.quartieri[v].sq} squadre)</button>`).join('')}</div>` : '<p>Non hai quartieri vicini con almeno 2 squadre.</p>';
  }
  P.innerHTML = h;
}
$('pannello').addEventListener('click', e => {
  const me = io(), b = e.target.closest('button'); if (!b || sel < 0) return;
  const k = sel;
  if (b.dataset.c) { const n = S.quartieri[k].slot.indexOf(null); agisci(s => M.costruisci(s, me, k, n, b.dataset.c)); }
  else if (b.dataset.a) agisci(s => M.attacca(s, me, k, +b.dataset.a));
  else if (b.dataset.da) agisci(s => M.attacca(s, me, +b.dataset.da, k));
  else if (b.id === 'bCompra') agisci(s => M.compra(s, me, k));
});

// ---------- finestre ----------
function finestra(html, chiudiDopo) {
  $('finestra').innerHTML = html + '<button class="primario" id="bChiudi">Ok</button>';
  $('velo').hidden = false;
  $('bChiudi').onclick = chiudi; $('bChiudi').focus();
  clearTimeout(finestra._t); if (chiudiDopo) finestra._t = setTimeout(chiudi, chiudiDopo);
}
function chiudi() { $('velo').hidden = true; clearTimeout(finestra._t); eventi(); }
$('velo').addEventListener('click', e => { if (e.target === $('velo')) chiudi(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('velo').hidden) chiudi(); });

function regole() {
  finestra(`<h2>Come si gioca</h2><ol>
  <li><b>Metti le squadre.</b> A inizio turno ricevi squadre: più abitanti hai, più ne ricevi.</li>
  <li><b>Costruisci.</b> Case e palazzi danno posti per gli abitanti. Hotel e negozi danno soldi. I parchi tengono la gente contenta.</li>
  <li><b>Incassi.</b> A fine anno ogni abitante ti paga le tasse che hai scelto.</li>
  <li><b>Attacca.</b> Scegli un tuo quartiere con almeno 2 squadre e clicca un vicino. Si tirano i dadi: se vinci, il quartiere è tuo con tutti gli edifici.</li>
  <li><b>La gente si sposta.</b> Tasse alte o guerra: un pezzo degli abitanti scappa dai vicini. Così loro crescono e tu cali.</li></ol>
  <p>Dopo 10 anni vince chi ha più abitanti.</p>`);
}

function eventi() {
  if (!$('velo').hidden) return;
  const b = S.battaglia;
  if (b && b.id > visto.battaglia) {
    visto.battaglia = b.id;
    if (visto.anno === 0) { visto.anno = S.anno; return; }
    const ga = S.giocatori[b.att], nd = b.dif >= 0 ? S.giocatori[b.dif].nome : 'Terreno libero', cd = b.dif >= 0 ? COL[S.giocatori[b.dif].col] : '#7a8391';
    const d = (arr, c) => arr.map(x => `<div class="dado" style="background:${c}">${x}</div>`).join('');
    finestra(`<h2>${b.vinto ? 'Quartiere conquistato!' : 'Attacco respinto'}</h2>
      <p><b>${esc(ga.nome)}</b> attacca <b>${esc(nd)}</b>. Primo lancio:</p>
      <div class="dadi">${d(b.dadiA, COL[ga.col])}<span style="margin:0 8px">contro</span>${d(b.dadiD, cd)}</div>
      <p>${esc(ga.nome)} perde ${b.persoA} squadre, ${esc(nd)} ne perde ${b.persoD}.</p>`, 3500);
    return;
  }
  if (S.costruito) visto.costruito = S.costruito.id;
  if (visto.anno && S.anno !== visto.anno && S.fase === 'gioco') { visto.anno = S.anno; avviso(`Inizia l'anno ${S.anno}. Sono arrivati gli affitti.`); }
  if (!visto.anno) visto.anno = S.anno;
  if (S.fase === 'fine' && !visto.fine) { visto.fine = 1; const v = S.giocatori[S.vincitore]; finestra(`<h2>Vince ${esc(v.nome)}!</h2><p>${M.abitantiDi(S, S.vincitore)} abitanti nei suoi quartieri.</p><p>Per una nuova partita ricarica la pagina.</p>`); }
}

// ---------- computer ----------
function programmaBot() {
  clearTimeout(timerBot);
  if (!S || S.fase !== 'gioco' || !S.giocatori[S.turno].bot) return;
  const host = locale || (S.giocatori.find(g => !g.bot) || {}).id === mioId;
  const attesa = host ? 1400 : Math.max(1500, 9000 - (Date.now() - ultimoCambio));
  timerBot = setTimeout(() => { if (S.fase === 'gioco' && S.giocatori[S.turno].bot && $('velo').hidden) agisci(s => { M.turnoComputer(s); return null; }); else programmaBot(); }, attesa);
}

disegna();
}
