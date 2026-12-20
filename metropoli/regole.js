// Metropoli: regole (Monopoly + Risiko). Solo conti, niente disegno.
// Soldi in migliaia di euro: 300 = 300.000 €.
'use strict';
const M = (() => {
  const L = 40, META = 1000, GIRI_MAX = 30, STIPENDIO = 40, PREZZO_TRUPPA = 10, MAX_TRUPPE = 12;
  const COLORI = [
    { id: 'arancio', hex: '#ff6a1f' }, { id: 'blu', hex: '#2f6bff' },
    { id: 'giallo', hex: '#f2b705' }, { id: 'viola', hex: '#b42adf' },
  ];
  // 12 quartieri da 3 caselle, prezzi che salgono lungo il percorso
  const QUARTIERI = [
    ['Borgo Vecchio', '#8d6e63'], ['Mercato', '#43a047'], ['Stazione', '#546e7a'],
    ['Porto', '#0097a7'], ['Collina', '#7cb342'], ['Università', '#5e35b1'],
    ['Fiera', '#e53935'], ['Lungofiume', '#1e88e5'], ['Teatro', '#d81b60'],
    ['Centro', '#fb8c00'], ['Grattacieli', '#3949ab'], ['Riviera d\'Oro', '#c9a227'],
  ];
  const NOMI = [
    'Vicolo Stretto', 'Via dei Mulini', 'Piazza Pozzo', 'Via del Pane', 'Corso Frutta', 'Piazza Erbe',
    'Viale Binari', 'Via Treno', 'Piazza Orologio', 'Molo Nord', 'Via Gru', 'Calata Pesci',
    'Via Vigne', 'Belvedere', 'Viale Ulivi', 'Via Libri', 'Piazza Studenti', 'Viale Scienze',
    'Via Giostre', 'Padiglione A', 'Piazza Expo', 'Lungofiume Est', 'Ponte Vecchio', 'Riva Verde',
    'Via Sipario', 'Piazza Opera', 'Corso Attori', 'Via Banche', 'Corso Grande', 'Piazza Duomo',
    'Torre Nord', 'Viale Vetro', 'Torre Sud', 'Viale Palme', 'Passeggiata', 'Villa sul Mare',
  ];
  const EDIFICI = ['Terreno', 'Casa', 'Palazzo', 'Hotel'];
  const MOLT = [1, 4, 10, 25];

  // Il percorso a 8: pos 0 e 20 sono la stessa casella (Partenza, al centro). 10 e 30 sono caserme.
  const CASELLE = [];
  { let n = 0;
    for (let k = 0; k < L; k++) {
      if (k === 0 || k === 20) CASELLE.push({ tipo: 'partenza', nome: 'Partenza' });
      else if (k === 10 || k === 30) CASELLE.push({ tipo: 'caserma', nome: 'Caserma' });
      else { const q = Math.floor(n / 3); CASELLE.push({ tipo: 'terreno', nome: NOMI[n], q, prezzo: 60 + q * 10 + (n % 3 === 2 ? 5 : 0) }); n++; }
    }
  }
  const TERRENI = CASELLE.map((c, k) => k).filter(k => CASELLE[k].tipo === 'terreno');
  const DEL_Q = q => TERRENI.filter(k => CASELLE[k].q === q);
  // vicini per gli attacchi: avanti e indietro sul percorso, più l'incrocio al centro
  const VICINI = CASELLE.map((_, k) => {
    const v = new Set([(k + 1) % L, (k + L - 1) % L]);
    if ([1, 19, 21, 39].includes(k)) [1, 19, 21, 39].forEach(x => v.add(x));
    v.delete(k);
    return [...v].filter(x => CASELLE[x].tipo === 'terreno');
  });
  const costoEdificio = (k, liv) => Math.round(CASELLE[k].prezzo * [0, 0.5, 0.8, 1.2][liv]);

  const dado = () => 1 + Math.floor(Math.random() * 6);
  const mie = (s, p) => TERRENI.filter(k => s.caselle[k].own === p);
  const completo = (s, k) => { const c = CASELLE[k]; if (c.tipo !== 'terreno') return false; const o = s.caselle[k].own; return o >= 0 && DEL_Q(c.q).every(x => s.caselle[x].own === o); };
  const affitto = (s, k) => { const c = CASELLE[k], st = s.caselle[k]; return Math.round(c.prezzo * 0.15 * MOLT[st.liv] * (completo(s, k) ? 2 : 1)); };
  const truppeDi = (s, p) => mie(s, p).reduce((t, k) => t + s.caselle[k].tr, 0);
  const valore = (s, p) => s.giocatori[p].soldi + mie(s, p).reduce((t, k) => { let v = CASELLE[k].prezzo; for (let l = 1; l <= s.caselle[k].liv; l++) v += costoEdificio(k, l); return t + v + s.caselle[k].tr * PREZZO_TRUPPA; }, 0);
  const vivi = s => s.giocatori.map((g, p) => p).filter(p => !s.giocatori[p].fuori);

  function nuovaStanza(code) {
    return { code, fase: 'attesa', giro: 1, turno: 0, step: 'dado', dadi: [1, 1], costruito: false, giocatori: [], caselle: CASELLE.map(() => ({ own: -1, liv: 0, tr: 0 })), log: [], ev: [], nev: 0, vincitore: null };
  }
  function aggiungi(s, g) {
    if (s.fase !== 'attesa' || s.giocatori.length >= 4 || s.giocatori.some(x => x.id === g.id)) return false;
    s.giocatori.push({ id: g.id, nome: g.nome, bot: !!g.bot, col: s.giocatori.length, soldi: 300, pos: 0, fuori: false });
    return true;
  }
  function log(s, t) { s.log.unshift(t); s.log.length = Math.min(s.log.length, 30); }
  function ev(s, e) { e.id = ++s.nev; s.ev.push(e); if (s.ev.length > 40) s.ev.shift(); }
  function soldi(s, p, d, mot) { s.giocatori[p].soldi += d; ev(s, { t: 'soldi', p, d, mot }); }

  function inizia(s) {
    if (s.giocatori.length < 2 || s.fase !== 'attesa') return false;
    s.fase = 'gioco'; s.turno = 0; s.giro = 1; s.step = 'dado';
    log(s, 'La partita comincia! Arriva per primo a 1.000.000 €.');
    return true;
  }

  // ---- il turno: dado -> (compra) -> azioni -> fine ----
  function tira(s, p) {
    if (s.fase !== 'gioco' || s.turno !== p || s.step !== 'dado') return 'Non è il momento di tirare.';
    const g = s.giocatori[p], d = [dado(), dado()], passi = d[0] + d[1], da = g.pos;
    s.dadi = d; g.pos = (da + passi) % L;
    ev(s, { t: 'dado', p, d, da, a: g.pos });
    // passa (o finisce) sulla Partenza: 0 e 20
    let pass = 0; for (let i = 1; i <= passi; i++) if ((da + i) % 20 === 0) pass++;
    if (pass) { soldi(s, p, STIPENDIO * pass, 'Partenza'); log(s, `${g.nome} passa dalla Partenza: +${STIPENDIO * pass}.000 €`); }
    arriva(s, p);
    return null;
  }
  function arriva(s, p) {
    const g = s.giocatori[p], k = g.pos, c = CASELLE[k], st = s.caselle[k];
    s.step = 'azioni';
    if (c.tipo === 'caserma') {
      const t = mie(s, p);
      if (t.length) { const dove = frontiera(s, p)[0] ?? t[0]; s.caselle[dove].tr = Math.min(MAX_TRUPPE, s.caselle[dove].tr + 2); ev(s, { t: 'truppe', p, k: dove, n: 2 }); log(s, `${g.nome} è in Caserma: 2 truppe gratis su ${CASELLE[dove].nome}`); }
      else log(s, `${g.nome} è in Caserma, ma non ha caselle dove mettere le truppe.`);
    } else if (c.tipo === 'terreno') {
      if (st.own < 0) s.step = 'compra';
      else if (st.own !== p && !s.giocatori[st.own].fuori) paga(s, p, st.own, affitto(s, k), k);
    }
    controlla(s);
  }
  function paga(s, p, a, n, k) {
    const g = s.giocatori[p];
    log(s, `${g.nome} paga ${n}.000 € di affitto a ${s.giocatori[a].nome}`);
    ev(s, { t: 'affitto', p, a, k, n });
    g.soldi -= n; s.giocatori[a].soldi += n;
    if (g.soldi < 0) liquida(s, p, a);
  }
  // vende edifici a metà prezzo, poi caselle; se non basta, bancarotta
  function liquida(s, p, a) {
    const g = s.giocatori[p];
    while (g.soldi < 0) {
      const t = mie(s, p).filter(k => s.caselle[k].liv > 0).sort((x, y) => costoEdificio(y, s.caselle[y].liv) - costoEdificio(x, s.caselle[x].liv))[0];
      if (t == null) break;
      g.soldi += Math.round(costoEdificio(t, s.caselle[t].liv) / 2); s.caselle[t].liv--;
      ev(s, { t: 'vendi', p, k: t });
    }
    while (g.soldi < 0) {
      const t = mie(s, p).sort((x, y) => CASELLE[x].prezzo - CASELLE[y].prezzo)[0];
      if (t == null) break;
      g.soldi += Math.round(CASELLE[t].prezzo / 2); s.caselle[t] = { own: -1, liv: 0, tr: 0 };
      ev(s, { t: 'vendi', p, k: t, tutto: true });
    }
    if (g.soldi < 0) {
      s.giocatori[a].soldi += g.soldi; g.soldi = 0; g.fuori = true;
      ev(s, { t: 'fuori', p }); log(s, `${g.nome} è in BANCAROTTA ed esce dal gioco!`);
    } else log(s, `${g.nome} ha dovuto vendere per pagare.`);
  }
  function compra(s, p, si) {
    if (s.turno !== p || s.step !== 'compra') return 'Non puoi comprare adesso.';
    const g = s.giocatori[p], k = g.pos, c = CASELLE[k];
    if (si) {
      if (g.soldi < c.prezzo) return 'Non hai abbastanza soldi.';
      soldi(s, p, -c.prezzo, 'compra'); s.caselle[k].own = p;
      ev(s, { t: 'compra', p, k });
      log(s, `${g.nome} compra ${c.nome} per ${c.prezzo}.000 €` + (completo(s, k) ? ` e completa il quartiere ${QUARTIERI[c.q][0]}!` : ''));
    }
    s.step = 'azioni';
    controlla(s);
    return null;
  }
  function puoCostruire(s, p, k) {
    const c = CASELLE[k], st = s.caselle[k];
    if (s.turno !== p || s.step !== 'azioni') return 'Prima tira i dadi.';
    if (s.costruito) return 'Puoi costruire una volta per turno.';
    if (c.tipo !== 'terreno' || st.own !== p) return 'Puoi costruire solo sulle tue caselle.';
    if (st.liv >= 3) return 'Qui c\'è già un hotel.';
    if (s.giocatori[p].soldi < costoEdificio(k, st.liv + 1)) return 'Non hai abbastanza soldi.';
    return null;
  }
  function costruisci(s, p, k) {
    const no = puoCostruire(s, p, k); if (no) return no;
    const st = s.caselle[k], n = costoEdificio(k, st.liv + 1);
    soldi(s, p, -n, 'costruisci'); st.liv++; s.costruito = true;
    ev(s, { t: 'costruisci', p, k, liv: st.liv });
    log(s, `${s.giocatori[p].nome} costruisce ${EDIFICI[st.liv] === 'Casa' ? 'una Casa' : 'un ' + EDIFICI[st.liv]} su ${CASELLE[k].nome}`);
    return null;
  }
  function arruola(s, p, k, n) {
    if (s.turno !== p || s.step !== 'azioni') return 'Prima tira i dadi.';
    const st = s.caselle[k];
    if (CASELLE[k].tipo !== 'terreno' || st.own !== p) return 'Metti le truppe su una tua casella.';
    n = Math.min(n, MAX_TRUPPE - st.tr);
    if (n <= 0) return `Massimo ${MAX_TRUPPE} truppe per casella.`;
    if (s.giocatori[p].soldi < n * PREZZO_TRUPPA) return 'Non hai abbastanza soldi.';
    soldi(s, p, -n * PREZZO_TRUPPA, 'truppe'); st.tr += n;
    ev(s, { t: 'truppe', p, k, n });
    log(s, `${s.giocatori[p].nome} arruola ${n} truppe su ${CASELLE[k].nome}`);
    return null;
  }
  function puoAttaccare(s, p, da, a) {
    if (s.turno !== p || s.step !== 'azioni') return 'Prima tira i dadi.';
    const sd = s.caselle[da];
    if (CASELLE[da].tipo !== 'terreno' || sd.own !== p) return 'Attacchi partendo da una tua casella.';
    if (sd.tr < 2) return 'Servono almeno 2 truppe per attaccare (1 resta a casa).';
    if (a == null) return null;
    const sa = s.caselle[a];
    if (!VICINI[da].includes(a)) return 'Puoi attaccare solo una casella vicina.';
    if (sa.own < 0 || sa.own === p) return 'Puoi attaccare solo le caselle dei rivali.';
    return null;
  }
  function attacca(s, p, da, a) {
    const no = puoAttaccare(s, p, da, a); if (no) return no;
    const sd = s.caselle[da], sa = s.caselle[a], dif = sa.own;
    const nA = Math.min(3, sd.tr - 1), nD = Math.max(1, Math.min(2, sa.tr));
    const dA = Array.from({ length: nA }, dado).sort((x, y) => y - x), dD = Array.from({ length: nD }, dado).sort((x, y) => y - x);
    let persiA = 0, persiD = 0;
    for (let i = 0; i < Math.min(nA, nD); i++) { if (dA[i] > dD[i]) persiD++; else persiA++; }
    sd.tr -= persiA;
    const conq = persiD > 0 && sa.tr - persiD <= 0;
    sa.tr = Math.max(0, sa.tr - persiD);
    if (conq) {
      const sposta = Math.min(nA, sd.tr - 1) || 0;
      const eraCompleto = completo(s, a);
      sa.own = p; sa.tr = Math.max(0, sposta); sd.tr -= Math.max(0, sposta);
      log(s, `${s.giocatori[p].nome} CONQUISTA ${CASELLE[a].nome} di ${s.giocatori[dif].nome}` + (sa.liv ? ` con ${['', 'la sua Casa', 'il suo Palazzo', 'il suo Hotel'][sa.liv]}!` : '!') + (eraCompleto ? ' Il quartiere non è più completo.' : ''));
    } else log(s, `${s.giocatori[p].nome} attacca ${CASELLE[a].nome}: perde ${persiA}, il rivale perde ${persiD}`);
    ev(s, { t: 'attacco', p, dif, da, a, dA, dD, persiA, persiD, conq });
    controlla(s);
    return null;
  }
  function fineTurno(s, p) {
    if (s.fase !== 'gioco' || s.turno !== p) return 'Non è il tuo turno.';
    if (s.step === 'dado') return 'Prima tira i dadi.';
    if (s.step === 'compra') compra(s, p, false);
    if (s.fase !== 'gioco') return null;
    prossimo(s);
    return null;
  }
  function prossimo(s) {
    const n = s.giocatori.length;
    let t = s.turno;
    do { t = (t + 1) % n; if (t === 0) s.giro++; } while (s.giocatori[t].fuori);
    s.turno = t; s.step = 'dado'; s.costruito = false;
    if (s.giro > GIRI_MAX) fine(s, 'tempo');
  }
  function controlla(s) {
    if (s.fase !== 'gioco') return;
    const v = vivi(s);
    const ricco = v.find(p => valore(s, p) >= META);
    if (ricco != null) return fine(s, 'meta', ricco);
    if (v.length === 1) return fine(s, 'ultimo', v[0]);
    if (s.giocatori[s.turno].fuori) prossimo(s);
  }
  function fine(s, perche, p) {
    if (p == null) p = vivi(s).sort((a, b) => valore(s, b) - valore(s, a))[0];
    s.fase = 'fine'; s.vincitore = p; s.perche = perche;
    log(s, `${s.giocatori[p].nome} VINCE la partita!`);
  }

  // ---- computer ----
  function frontiera(s, p) {
    // tue caselle che confinano con rivali, le più scoperte prima
    return mie(s, p).filter(k => VICINI[k].some(x => s.caselle[x].own >= 0 && s.caselle[x].own !== p))
      .sort((a, b) => s.caselle[a].tr - s.caselle[b].tr);
  }
  // fa UNA mossa del computer; ritorna false quando ha finito il turno
  function mossaComputer(s) {
    const p = s.turno, g = s.giocatori[p];
    if (s.fase !== 'gioco') return false;
    if (s.step === 'dado') { tira(s, p); return true; }
    if (s.step === 'compra') {
      const c = CASELLE[g.pos], q = DEL_Q(c.q), mieQ = q.filter(x => s.caselle[x].own === p).length;
      compra(s, p, g.soldi >= c.prezzo && (g.soldi - c.prezzo >= 40 || mieQ === 2));
      return true;
    }
    s.botMosse = (s.botMosse || 0) + 1;
    if (s.botMosse > 12) { s.botMosse = 0; fineTurno(s, p); return false; }
    // 1. attacca se conviene
    let best = null;
    for (const k of mie(s, p)) {
      const t = s.caselle[k].tr; if (t < 3) continue;
      for (const a of VICINI[k]) {
        const sa = s.caselle[a]; if (sa.own < 0 || sa.own === p) continue;
        const vant = t - 1 - sa.tr;
        const premio = CASELLE[a].prezzo + sa.liv * 60 + (DEL_Q(CASELLE[a].q).filter(x => s.caselle[x].own === p).length === 2 ? 150 : 0);
        if (vant >= 1 && (!best || premio + vant * 10 > best.v)) best = { k, a, v: premio + vant * 10 };
      }
    }
    if (best) { attacca(s, p, best.k, best.a); return true; }
    // 2. costruisci dove rende di più
    if (!s.costruito) {
      const c = mie(s, p).filter(k => !puoCostruire(s, p, k)).map(k => ({ k, n: costoEdificio(k, s.caselle[k].liv + 1), r: Math.round(CASELLE[k].prezzo * 0.15 * (MOLT[s.caselle[k].liv + 1] - MOLT[s.caselle[k].liv]) * (completo(s, k) ? 2 : 1)) }))
        .filter(x => g.soldi - x.n >= 70).sort((a, b) => b.r / b.n - a.r / a.n)[0];
      if (c) { costruisci(s, p, c.k); return true; }
    }
    // 3. truppe sul confine scoperto, o per preparare un attacco
    const f = frontiera(s, p);
    if (f.length && g.soldi >= 120) {
      const k = f[0], st = s.caselle[k];
      const minacce = Math.max(0, ...VICINI[k].filter(x => s.caselle[x].own >= 0 && s.caselle[x].own !== p).map(x => s.caselle[x].tr));
      if (st.tr < Math.min(MAX_TRUPPE, minacce + 2)) { arruola(s, p, k, Math.min(3, Math.floor((g.soldi - 90) / PREZZO_TRUPPA))); return true; }
      // prepara un attacco dalla casella più forte
      const forte = f.slice().sort((a, b) => s.caselle[b].tr - s.caselle[a].tr)[0];
      if (g.soldi >= 160 && s.caselle[forte].tr < MAX_TRUPPE) { arruola(s, p, forte, 3); return true; }
    }
    s.botMosse = 0; fineTurno(s, p); return false;
  }

  return { L, META, GIRI_MAX, STIPENDIO, PREZZO_TRUPPA, MAX_TRUPPE, COLORI, QUARTIERI, CASELLE, TERRENI, VICINI, EDIFICI, DEL_Q,
    costoEdificio, mie, completo, affitto, truppeDi, valore, vivi, nuovaStanza, aggiungi, inizia, tira, compra, puoCostruire, costruisci, arruola, puoAttaccare, attacca, fineTurno, mossaComputer };
})();
if (typeof module !== 'undefined') module.exports = M;
