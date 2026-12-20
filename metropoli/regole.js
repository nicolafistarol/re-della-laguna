// Metropoli: regole del gioco (nessun disegno qui, solo conti)
'use strict';
const M = (() => {
  const COLORI = [
    { id: 'arancio', nome: 'Arancio', hex: '#ff6a1f' },
    { id: 'blu', nome: 'Blu', hex: '#2f6bff' },
    { id: 'giallo', nome: 'Giallo', hex: '#f2b705' },
    { id: 'viola', nome: 'Fucsia', hex: '#e0298a' },
  ];
  const EDIFICI = {
    casa: { nome: 'Casa', costo: 100, posti: 20, rendita: 0, testo: '+20 posti per abitanti' },
    palazzo: { nome: 'Palazzo', costo: 250, posti: 50, rendita: 0, testo: '+50 posti per abitanti' },
    hotel: { nome: 'Hotel', costo: 350, posti: 0, rendita: 150, testo: '+150 € ogni anno dai turisti' },
    negozio: { nome: 'Negozio', costo: 200, posti: 0, rendita: 0, perAb: 1, testo: '+1 € ogni anno per ogni abitante del quartiere' },
    parco: { nome: 'Parco', costo: 150, posti: 0, rendita: 0, testo: 'Qui la gente non scappa e arriva più in fretta' },
  };
  const TASSE = [
    { nome: 'Basse', euro: 2, testo: 'La gente arriva da te' },
    { nome: 'Giuste', euro: 4, testo: 'Nessun effetto' },
    { nome: 'Alte', euro: 6, testo: 'Un quarto degli abitanti scappa' },
  ];
  const PREZZO_TERRENO = 250;
  const ANNI = 10;
  const PARTENZE = [0, 8, 2, 6];

  const vicini = k => {
    const i = Math.floor(k / 3), j = k % 3, v = [];
    if (i > 0) v.push(k - 3); if (i < 2) v.push(k + 3);
    if (j > 0) v.push(k - 1); if (j < 2) v.push(k + 1);
    return v;
  };
  const dado = () => 1 + Math.floor(Math.random() * 6);
  const posti = q => q.slot.reduce((s, t) => s + (t ? EDIFICI[t].posti : 0), 0);
  const haParco = q => q.slot.includes('parco');

  function nuovaStanza(code) {
    return {
      code, fase: 'attesa', anno: 1, turno: 0, passo: 'rinforzi', rinforzi: 0,
      giocatori: [], quartieri: Array.from({ length: 9 }, () => ({ own: -1, sq: 2, ab: 0, slot: [null, null, null, null] })),
      log: [], battaglia: null, costruito: null, vincitore: null, eventi: 0,
    };
  }

  function aggiungi(s, g) {
    if (s.fase !== 'attesa' || s.giocatori.length >= 4) return false;
    const c = s.giocatori.length;
    s.giocatori.push({ id: g.id, nome: (g.nome || 'Giocatore').slice(0, 14), bot: !!g.bot, col: c, soldi: 600, tasse: 1, fuori: false });
    return true;
  }

  function inizia(s) {
    if (s.giocatori.length < 2) return false;
    s.giocatori.forEach((g, p) => {
      const q = s.quartieri[PARTENZE[p]];
      q.own = p; q.sq = 3; q.ab = 20; q.slot = ['casa', null, null, null];
    });
    s.fase = 'gioco'; s.anno = 1; s.turno = 0;
    scrivi(s, 'La città è pronta. Anno 1.');
    iniziaTurno(s);
    return true;
  }

  function scrivi(s, t) { s.log.unshift(t); s.log = s.log.slice(0, 12); }
  const mie = (s, p) => s.quartieri.map((q, k) => k).filter(k => s.quartieri[k].own === p);
  const abitantiDi = (s, p) => mie(s, p).reduce((t, k) => t + s.quartieri[k].ab, 0);
  const squadreDi = (s, p) => mie(s, p).reduce((t, k) => t + s.quartieri[k].sq, 0);

  function rinforziPer(s, p) { return Math.max(2, 1 + Math.floor(abitantiDi(s, p) / 40)); }

  function iniziaTurno(s) {
    const p = s.turno;
    s.passo = 'rinforzi';
    s.rinforzi = rinforziPer(s, p);
  }

  function metti(s, p, k) {
    if (s.turno !== p || s.passo !== 'rinforzi') return 'Non è il momento.';
    if (s.quartieri[k].own !== p) return 'Puoi mettere squadre solo nei tuoi quartieri.';
    s.quartieri[k].sq++; s.rinforzi--;
    if (s.rinforzi <= 0) s.passo = 'azioni';
    return null;
  }

  function mettiTutte(s, p) {
    if (s.turno !== p || s.passo !== 'rinforzi') return 'Non è il momento.';
    const m = mie(s, p);
    const conf = m.filter(k => vicini(k).some(v => s.quartieri[v].own !== p));
    const dove = conf.length ? conf : m;
    let i = 0;
    while (s.rinforzi > 0) { s.quartieri[dove[i % dove.length]].sq++; s.rinforzi--; i++; }
    s.passo = 'azioni';
    return null;
  }

  function costruisci(s, p, k, n, tipo) {
    const g = s.giocatori[p], q = s.quartieri[k], e = EDIFICI[tipo];
    if (s.turno !== p || s.passo !== 'azioni') return 'Prima metti tutte le squadre.';
    if (!e) return 'Edificio sconosciuto.';
    if (q.own !== p) return 'Puoi costruire solo nei tuoi quartieri.';
    if (q.slot[n]) return 'Qui c\'è già un edificio.';
    if (g.soldi < e.costo) return 'Non hai abbastanza soldi.';
    g.soldi -= e.costo; q.slot[n] = tipo;
    s.costruito = { k, n, id: ++s.eventi };
    scrivi(s, `${g.nome} costruisce ${e.nome.toLowerCase()} (${e.costo} €).`);
    return null;
  }

  function compra(s, p, k) {
    const g = s.giocatori[p], q = s.quartieri[k];
    if (s.turno !== p || s.passo !== 'azioni') return 'Prima metti tutte le squadre.';
    if (q.own !== -1) return 'Questo quartiere ha già un padrone: puoi solo attaccarlo.';
    if (!vicini(k).some(v => s.quartieri[v].own === p)) return 'Puoi comprare solo terreni vicini ai tuoi quartieri.';
    if (g.soldi < PREZZO_TERRENO) return `Servono ${PREZZO_TERRENO} €.`;
    g.soldi -= PREZZO_TERRENO; q.own = p; q.sq = 1;
    scrivi(s, `${g.nome} compra un terreno per ${PREZZO_TERRENO} €.`);
    return null;
  }

  function attacca(s, p, da, a) {
    const A = s.quartieri[da], D = s.quartieri[a];
    if (s.turno !== p || s.passo !== 'azioni') return 'Prima metti tutte le squadre.';
    if (A.own !== p) return 'Devi attaccare da un tuo quartiere.';
    if (D.own === p) return 'È già tuo.';
    if (!vicini(da).includes(a)) return 'Puoi attaccare solo un quartiere vicino.';
    if (A.sq < 2) return 'Servono almeno 2 squadre: una resta sempre a casa.';
    const difensore = D.own;
    const primo = { att: [], dif: [] };
    let persoA = 0, persoD = 0, giri = 0;
    while (A.sq > 1 && D.sq > 0) {
      const da3 = Array.from({ length: Math.min(3, A.sq - 1) }, dado).sort((x, y) => y - x);
      const dd2 = Array.from({ length: Math.min(2, D.sq) }, dado).sort((x, y) => y - x);
      if (giri === 0) { primo.att = da3; primo.dif = dd2; }
      for (let i = 0; i < Math.min(da3.length, dd2.length); i++) {
        if (da3[i] > dd2[i]) { D.sq--; persoD++; } else { A.sq--; persoA++; }
      }
      giri++;
    }
    const vinto = D.sq === 0;
    const g = s.giocatori[p];
    const nomeD = difensore === -1 ? 'un terreno libero' : s.giocatori[difensore].nome;
    if (vinto) {
      D.own = p; D.sq = A.sq - 1; A.sq = 1;
      D.ab = Math.floor(D.ab * 0.9);
      scrivi(s, `${g.nome} conquista il quartiere di ${nomeD}!`);
    } else {
      scrivi(s, `${g.nome} attacca ${nomeD} ma viene respinto.`);
    }
    A.guerra = true; D.guerra = true;
    s.battaglia = { id: ++s.eventi, da, a, att: p, dif: difensore, dadiA: primo.att, dadiD: primo.dif, persoA, persoD, vinto };
    controllaFuori(s);
    return null;
  }

  function cambiaTasse(s, p, t) {
    if (s.turno !== p) return 'Non è il tuo turno.';
    s.giocatori[p].tasse = Math.max(0, Math.min(2, t));
    return null;
  }

  function controllaFuori(s) {
    s.giocatori.forEach((g, p) => { if (!g.fuori && mie(s, p).length === 0) { g.fuori = true; scrivi(s, `${g.nome} ha perso tutti i quartieri.`); } });
    const vivi = s.giocatori.filter(g => !g.fuori);
    if (vivi.length === 1) finePartita(s);
  }

  function fineTurno(s, p) {
    if (s.turno !== p) return 'Non è il tuo turno.';
    if (s.passo === 'rinforzi') mettiTutte(s, p);
    if (s.fase !== 'gioco') return null;
    let n = s.turno, giro = false;
    do { n = (n + 1) % s.giocatori.length; if (n === 0) giro = true; } while (s.giocatori[n].fuori);
    if (giro || n <= s.turno) { fineAnno(s); if (s.fase !== 'gioco') return null; }
    s.turno = n;
    iniziaTurno(s);
    return null;
  }

  function fineAnno(s) {
    const Q = s.quartieri;
    // 1. soldi
    s.giocatori.forEach((g, p) => {
      if (g.fuori) return;
      let entrate = 0;
      mie(s, p).forEach(k => {
        const q = Q[k];
        entrate += q.ab * TASSE[g.tasse].euro;
        q.slot.forEach(t => { if (!t) return; const e = EDIFICI[t]; entrate += e.rendita + (e.perAb ? e.perAb * q.ab : 0); });
      });
      g.soldi += entrate;
    });
    // 2. la gente si sposta
    const mosse = [];
    Q.forEach((q, k) => {
      if (q.own < 0 || q.ab <= 0) return;
      const t = s.giocatori[q.own].tasse;
      let via = 0;
      if (!haParco(q)) {
        if (t === 2) via += Math.ceil(q.ab * 0.25);
        if (q.guerra) via += Math.ceil(q.ab * 0.1);
      }
      via = Math.min(via, q.ab);
      if (via > 0) mosse.push({ k, via });
    });
    let spostati = {};
    mosse.forEach(({ k, via }) => {
      const da = Q[k];
      const mete = vicini(k).filter(v => Q[v].own >= 0 && Q[v].own !== da.own)
        .sort((x, y) => s.giocatori[Q[x].own].tasse - s.giocatori[Q[y].own].tasse || (posti(Q[y]) - Q[y].ab) - (posti(Q[x]) - Q[x].ab));
      da.ab -= via;
      let resto = via;
      for (const v of mete) {
        const spazio = posti(Q[v]) - Q[v].ab;
        const n = Math.min(spazio, resto);
        if (n > 0) { Q[v].ab += n; resto -= n; spostati[Q[v].own] = (spostati[Q[v].own] || 0) + n; }
        if (!resto) break;
      }
      const chi = s.giocatori[da.own].nome;
      scrivi(s, `${via} abitanti lasciano un quartiere di ${chi}${via - resto > 0 ? ' e traslocano dai vicini' : ''}.`);
    });
    // 3. nuovi arrivi
    Q.forEach(q => {
      if (q.own < 0) return;
      const t = s.giocatori[q.own].tasse;
      const arrivo = (t === 0 ? 15 : t === 1 ? 8 : 0) + (haParco(q) ? 6 : 0);
      q.ab = Math.min(posti(q), q.ab + arrivo);
      if (q.ab > posti(q)) q.ab = posti(q);
      q.guerra = false;
    });
    if (s.anno >= ANNI) { finePartita(s); return; }
    s.anno++;
    scrivi(s, `Inizia l'anno ${s.anno}. Arrivano gli affitti.`);
  }

  function finePartita(s) {
    s.fase = 'fine';
    let best = -1, v = null;
    s.giocatori.forEach((g, p) => { const a = g.fuori ? -1 : abitantiDi(s, p) * 10000 + g.soldi; if (a > best) { best = a; v = p; } });
    s.vincitore = v;
    scrivi(s, `Fine! Vince ${s.giocatori[v].nome} con ${abitantiDi(s, v)} abitanti.`);
  }

  // Il computer gioca il suo turno intero
  function turnoComputer(s) {
    const p = s.turno, g = s.giocatori[p];
    if (s.fase !== 'gioco' || !g.bot) return;
    const Q = s.quartieri;
    // rinforzi: sul confine più minacciato
    while (s.passo === 'rinforzi') {
      const m = mie(s, p);
      let best = m[0], bv = -99;
      m.forEach(k => {
        const nem = vicini(k).filter(v => Q[v].own !== p);
        if (!nem.length) return;
        const v = Math.max(...nem.map(v => Q[v].sq)) - Q[k].sq + Math.random();
        if (v > bv) { bv = v; best = k; }
      });
      metti(s, p, best);
    }
    // attacchi buoni
    for (let giro = 0; giro < 4 && s.fase === 'gioco'; giro++) {
      let mossa = null, mv = 1.5;
      mie(s, p).forEach(k => vicini(k).forEach(v => {
        if (Q[v].own === p) return;
        const val = Q[k].sq - Q[v].sq - (Q[v].own === -1 ? 0.5 : 0) + Q[v].ab / 60;
        if (Q[k].sq >= 3 && val > mv) { mv = val; mossa = [k, v]; }
      }));
      if (!mossa) break;
      attacca(s, p, mossa[0], mossa[1]);
    }
    if (s.fase !== 'gioco') return;
    // compra terreni liberi
    mie(s, p).forEach(k => vicini(k).forEach(v => { if (Q[v].own === -1 && g.soldi >= PREZZO_TERRENO + 150) compra(s, p, v); }));
    // costruisci
    for (let n = 0; n < 3; n++) {
      const libero = [];
      mie(s, p).forEach(k => Q[k].slot.forEach((t, i) => { if (!t) libero.push([k, i]); }));
      if (!libero.length) break;
      const [k, i] = libero[Math.floor(Math.random() * libero.length)];
      const pieno = Q[k].ab >= posti(Q[k]) - 5;
      const tipo = pieno ? (g.soldi >= 250 ? 'palazzo' : 'casa') : (g.soldi >= 350 && Math.random() < 0.4 ? 'hotel' : Q[k].ab > 40 && Math.random() < 0.3 ? 'negozio' : Math.random() < 0.2 ? 'parco' : 'casa');
      if (g.soldi < EDIFICI[tipo].costo + 50) break;
      costruisci(s, p, k, i, tipo);
    }
    // tasse
    g.tasse = abitantiDi(s, p) > 150 && Math.random() < 0.3 ? 2 : 1;
    fineTurno(s, p);
  }

  return { COLORI, EDIFICI, TASSE, PREZZO_TERRENO, ANNI, vicini, posti, nuovaStanza, aggiungi, inizia, metti, mettiTutte, costruisci, compra, attacca, cambiaTasse, fineTurno, turnoComputer, mie, abitantiDi, squadreDi, rinforziPer };
})();
if (typeof module !== 'undefined') module.exports = M;
