// Metropoli: regole del gioco a carte (solo conti, niente disegno)
'use strict';
const M = (() => {
  const N = 4, NQ = N * N, GIRI = 12, MANO = 3;
  const COLORI = [
    { id: 'arancio', hex: '#ff6a1f' }, { id: 'blu', hex: '#2f6bff' },
    { id: 'giallo', hex: '#f2b705' }, { id: 'viola', hex: '#e0298a' },
  ];
  const PARTENZE = [0, 15, 3, 12];
  const EDIFICI = {
    casa: { nome: 'Casa', posti: 20, arrivo: 10, rendita: 0 },
    palazzo: { nome: 'Palazzo', posti: 50, arrivo: 25, rendita: 0 },
    hotel: { nome: 'Hotel', posti: 0, arrivo: 0, rendita: 100 },
    negozio: { nome: 'Negozio', posti: 0, arrivo: 0, rendita: 60 },
    parco: { nome: 'Parco', posti: 10, arrivo: 10, rendita: 0 },
  };
  // Le carte. peso = quante volte esce nel mazzo.
  const CARTE = {
    compra: { nome: 'Compra terreno', costo: 200, peso: 5, img: 'cantiere', testo: 'Prendi un terreno libero vicino a te.', bersaglio: 'libero vicino a te' },
    casa: { nome: 'Casa', costo: 100, peso: 5, img: 'casa', testo: 'Arrivano subito 10 abitanti. Posto per 20.', bersaglio: 'tuo quartiere con spazio' },
    palazzo: { nome: 'Palazzo', costo: 250, peso: 3, img: 'palazzo', testo: 'Arrivano subito 25 abitanti. Posto per 50.', bersaglio: 'tuo quartiere con spazio' },
    hotel: { nome: 'Hotel', costo: 300, peso: 3, img: 'hotel', testo: 'Ti dà 100 € a ogni tuo turno.', bersaglio: 'tuo quartiere con spazio' },
    negozio: { nome: 'Negozio', costo: 180, peso: 3, img: 'negozio', testo: 'Ti dà 60 € a ogni tuo turno.', bersaglio: 'tuo quartiere con spazio' },
    parco: { nome: 'Parco', costo: 120, peso: 2, img: 'parco', testo: 'Arrivano 10 abitanti. I rivali non possono rubarli con le feste.', bersaglio: 'tuo quartiere con spazio' },
    attacca: { nome: 'Attacca', costo: 0, peso: 4, img: 'bandiera', testo: 'Tiri i dadi contro un rivale vicino. Se vinci, il quartiere è tuo con tutti gli edifici.', bersaglio: 'quartiere rivale vicino' },
    festa: { nome: 'Festa in piazza', costo: 80, peso: 3, img: 'parco', testo: '20 abitanti di un rivale vicino traslocano da te.', bersaglio: 'quartiere rivale vicino' },
    tasse: { nome: 'Tassa speciale', costo: 0, peso: 2, img: 'negozio', testo: 'Incassi 5 € per ogni tuo abitante. Ma 1 abitante su 5 scappa dai vicini.', bersaglio: 'nessuno' },
  };
  const COSTRUZIONI = ['casa', 'palazzo', 'hotel', 'negozio', 'parco'];

  const vicini = k => { const i = Math.floor(k / N), j = k % N, v = []; if (i > 0) v.push(k - N); if (i < N - 1) v.push(k + N); if (j > 0) v.push(k - 1); if (j < N - 1) v.push(k + 1); return v; };
  const dado = () => 1 + Math.floor(Math.random() * 6);
  const posti = q => q.slot.reduce((s, t) => s + (t ? EDIFICI[t].posti : 0), 0);
  const mie = (s, p) => s.quartieri.map((_, k) => k).filter(k => s.quartieri[k].own === p);
  const abitantiDi = (s, p) => mie(s, p).reduce((t, k) => t + s.quartieri[k].ab, 0);
  const renditaDi = (s, p) => mie(s, p).reduce((t, k) => t + s.quartieri[k].ab * 2 + s.quartieri[k].slot.reduce((a, x) => a + (x ? EDIFICI[x].rendita : 0), 0), 0);

  function nuovaStanza(code) {
    return { code, fase: 'attesa', giro: 1, turno: 0, giocatori: [], quartieri: Array.from({ length: NQ }, () => ({ own: -1, ab: 0, slot: [null, null, null, null] })), log: [], ev: [], nev: 0, vincitore: null, guida: {} };
  }
  function aggiungi(s, g) {
    if (s.fase !== 'attesa' || s.giocatori.length >= 4) return false;
    s.giocatori.push({ id: g.id, nome: (g.nome || 'Giocatore').slice(0, 14), bot: !!g.bot, col: s.giocatori.length, soldi: 500, mano: [], fuori: false });
    return true;
  }
  function scrivi(s, t) { s.log.unshift(t); s.log = s.log.slice(0, 14); }
  function evento(s, e) { e.id = ++s.nev; s.ev.push(e); s.ev = s.ev.slice(-12); }

  function pesca() {
    const tot = Object.values(CARTE).reduce((a, c) => a + c.peso, 0);
    let r = Math.random() * tot;
    for (const [id, c] of Object.entries(CARTE)) { r -= c.peso; if (r < 0) return id; }
    return 'casa';
  }

  function inizia(s) {
    if (s.giocatori.length < 2) return false;
    s.giocatori.forEach((g, p) => {
      const q = s.quartieri[PARTENZE[p]];
      q.own = p; q.ab = 10; q.slot = ['casa', null, null, null];
      g.mano = ['casa', 'compra', 'attacca'].slice(0, 2).concat([pesca()]);
    });
    s.fase = 'gioco'; s.giro = 1; s.turno = 0;
    scrivi(s, 'La città è pronta. Giro 1.');
    iniziaTurno(s, true);
    return true;
  }

  function iniziaTurno(s, primo) {
    const p = s.turno, g = s.giocatori[p];
    // la gente cresce e arrivano i soldi
    mie(s, p).forEach(k => { const q = s.quartieri[k]; q.ab = Math.min(posti(q), q.ab + 3); });
    const r = primo && p === 0 ? 0 : renditaDi(s, p);
    if (r) { g.soldi += r; evento(s, { t: 'soldi', p, d: r, perche: 'Affitti e negozi' }); }
    while (g.mano.length < MANO) g.mano.push(pesca());
  }

  // Dove si può giocare una carta: elenco di quartieri (o [-1] se non serve un bersaglio)
  function bersagli(s, p, id) {
    const Q = s.quartieri, m = mie(s, p);
    if (id === 'compra') return Q.map((_, k) => k).filter(k => Q[k].own === -1 && vicini(k).some(v => Q[v].own === p));
    if (COSTRUZIONI.includes(id)) return m.filter(k => Q[k].slot.includes(null));
    if (id === 'attacca') return Q.map((_, k) => k).filter(k => Q[k].own >= 0 && Q[k].own !== p && vicini(k).some(v => Q[v].own === p));
    if (id === 'festa') return Q.map((_, k) => k).filter(k => Q[k].own >= 0 && Q[k].own !== p && Q[k].ab > 0 && !Q[k].slot.includes('parco') && vicini(k).some(v => Q[v].own === p && posti(Q[v]) > Q[v].ab));
    if (id === 'tasse') return abitantiDi(s, p) > 0 ? [-1] : [];
    return [];
  }
  function perche(s, p, id) {
    const c = CARTE[id], g = s.giocatori[p];
    if (g.soldi < c.costo) return `Ti mancano ${c.costo - g.soldi} €`;
    if (!bersagli(s, p, id).length) return id === 'compra' ? 'Nessun terreno libero vicino' : COSTRUZIONI.includes(id) ? 'I tuoi quartieri sono pieni' : id === 'tasse' ? 'Non hai abitanti' : id === 'festa' ? 'Nessun rivale vicino da cui rubare gente' : 'Nessun rivale vicino';
    return null;
  }

  function gioca(s, p, i, k) {
    if (s.fase !== 'gioco' || s.turno !== p) return 'Non è il tuo turno.';
    const g = s.giocatori[p], id = g.mano[i];
    if (!id) return 'Carta non trovata.';
    const no = perche(s, p, id); if (no) return no + '.';
    const bs = bersagli(s, p, id);
    if (bs[0] !== -1 && !bs.includes(k)) return 'Lì questa carta non si può giocare.';
    const c = CARTE[id], Q = s.quartieri;
    g.soldi -= c.costo;
    if (c.costo) evento(s, { t: 'soldi', p, d: -c.costo, perche: c.nome });
    g.mano.splice(i, 1);
    evento(s, { t: 'carta', p, c: id, k });
    if (id === 'compra') {
      Q[k].own = p; Q[k].ab = 0;
      scrivi(s, `${g.nome} compra un terreno.`);
    } else if (COSTRUZIONI.includes(id)) {
      const n = Q[k].slot.indexOf(null), e = EDIFICI[id];
      Q[k].slot[n] = id; Q[k].ab = Math.min(posti(Q[k]), Q[k].ab + e.arrivo);
      evento(s, { t: 'edificio', k, n, ab: e.arrivo });
      scrivi(s, `${g.nome} costruisce ${e.nome.toLowerCase()}.`);
    } else if (id === 'attacca') {
      const dif = Q[k].own, D = s.giocatori[dif];
      const bonusA = vicini(k).filter(v => Q[v].own === p).length;
      const bonusD = Q[k].slot.filter(Boolean).length;
      const da = [dado(), dado()], dd = [dado(), dado()];
      const tA = da[0] + da[1] + bonusA, tD = dd[0] + dd[1] + bonusD;
      const vinto = tA > tD;
      if (vinto) { Q[k].own = p; Q[k].ab = Math.floor(Q[k].ab * 0.8); scrivi(s, `${g.nome} conquista un quartiere di ${D.nome}!`); }
      else { const multa = Math.min(100, g.soldi); g.soldi -= multa; D.soldi += multa; if (multa) evento(s, { t: 'soldi', p, d: -multa, perche: 'Danni da pagare' }); scrivi(s, `${g.nome} attacca ${D.nome} ma perde e paga ${multa} €.`); }
      evento(s, { t: 'dadi', p, dif, k, da, dd, bonusA, bonusD, vinto });
      controllaFuori(s);
    } else if (id === 'festa') {
      const dove = vicini(k).filter(v => Q[v].own === p && posti(Q[v]) > Q[v].ab).sort((a, b) => (posti(Q[b]) - Q[b].ab) - (posti(Q[a]) - Q[a].ab))[0];
      const n = Math.min(20, Q[k].ab, posti(Q[dove]) - Q[dove].ab);
      Q[k].ab -= n; Q[dove].ab += n;
      evento(s, { t: 'trasloco', da: k, a: dove, n });
      scrivi(s, `Festa da ${g.nome}: ${n} abitanti di ${s.giocatori[Q[k].own].nome} traslocano.`);
    } else if (id === 'tasse') {
      const inc = abitantiDi(s, p) * 5;
      g.soldi += inc; evento(s, { t: 'soldi', p, d: inc, perche: 'Tassa speciale' });
      mie(s, p).forEach(k2 => {
        const q = Q[k2], via = Math.ceil(q.ab / 5); if (!via) return;
        q.ab -= via;
        const meta = vicini(k2).find(v => Q[v].own >= 0 && Q[v].own !== p && posti(Q[v]) > Q[v].ab);
        if (meta != null) { const n = Math.min(via, posti(Q[meta]) - Q[meta].ab); Q[meta].ab += n; evento(s, { t: 'trasloco', da: k2, a: meta, n }); }
        else evento(s, { t: 'trasloco', da: k2, a: -1, n: via });
      });
      scrivi(s, `${g.nome} mette una tassa speciale: +${inc} €, ma la gente scappa.`);
    }
    if (s.fase === 'gioco') passa(s, p, true);
    return null;
  }

  function passa(s, p, giocato) {
    if (s.turno !== p || s.fase !== 'gioco') return 'Non è il tuo turno.';
    if (!giocato) scrivi(s, `${s.giocatori[p].nome} passa e tiene le carte.`);
    let n = s.turno;
    do { n = (n + 1) % s.giocatori.length; if (n === 0) { if (s.giro >= GIRI) { fine(s); return null; } s.giro++; } } while (s.giocatori[n].fuori);
    s.turno = n;
    iniziaTurno(s, false);
    return null;
  }

  function controllaFuori(s) {
    s.giocatori.forEach((g, p) => { if (!g.fuori && !mie(s, p).length) { g.fuori = true; scrivi(s, `${g.nome} ha perso tutti i quartieri.`); } });
    if (s.giocatori.filter(g => !g.fuori).length === 1) fine(s);
  }
  function fine(s) {
    s.fase = 'fine';
    let best = -1;
    s.giocatori.forEach((g, p) => { const v = g.fuori ? -1 : abitantiDi(s, p) * 100000 + g.soldi; if (v > best) { best = v; s.vincitore = p; } });
    scrivi(s, `Fine! Vince ${s.giocatori[s.vincitore].nome}.`);
  }

  // Il computer: sceglie la carta migliore o passa
  function turnoComputer(s) {
    const p = s.turno, g = s.giocatori[p], Q = s.quartieri;
    if (s.fase !== 'gioco' || !g.bot) return;
    let best = null, bv = 0;
    g.mano.forEach((id, i) => {
      if (perche(s, p, id)) return;
      bersagli(s, p, id).forEach(k => {
        let v = 0;
        if (id === 'attacca') { const bA = vicini(k).filter(x => Q[x].own === p).length, bD = Q[k].slot.filter(Boolean).length; v = 4 + (bA - bD) * 2 + Q[k].ab / 15 + Math.random() * 2; }
        else if (id === 'compra') v = 6 + Math.random();
        else if (id === 'casa' || id === 'palazzo' || id === 'parco') v = 5 + EDIFICI[id].arrivo / 8 + Math.random();
        else if (id === 'hotel' || id === 'negozio') v = 4 + (GIRI - s.giro) / 3 + Math.random();
        else if (id === 'festa') v = 5 + Math.min(20, Q[k].ab) / 5;
        else if (id === 'tasse') v = abitantiDi(s, p) > 60 && g.soldi < 200 ? 6 : 1;
        if (v > bv) { bv = v; best = [i, k]; }
      });
    });
    if (best && bv > 3) gioca(s, p, best[0], best[1]); else passa(s, p, false);
  }

  return { N, NQ, GIRI, COLORI, EDIFICI, CARTE, vicini, posti, mie, abitantiDi, renditaDi, nuovaStanza, aggiungi, inizia, bersagli, perche, gioca, passa, turnoComputer };
})();
if (typeof module !== 'undefined') module.exports = M;
