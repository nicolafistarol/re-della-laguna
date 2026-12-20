// Imperi: le regole (nessuna grafica qui, gira anche senza browser)
import { STATI, CAPITALI_PER, vicini, sonoVicini } from './mappa.js';

export const COLORI = ['#e8452c', '#2f7fe0', '#f2b81c', '#9b4ddb', '#25b37a'];
export const NOMI_COLORI = ['Rosso', 'Blu', 'Oro', 'Viola', 'Verde'];
export const EDIFICI = {
  casa:     { nome: 'Casa',     costo: 4,  testo: '+1 soldato gratis ogni turno' },
  negozio:  { nome: 'Negozio',  costo: 5,  testo: '+2 soldi ogni turno' },
  hotel:    { nome: 'Hotel',    costo: 10, testo: '+5 soldi ogni turno, ma 0 se qui si combatte' },
  fortezza: { nome: 'Fortezza', costo: 6,  testo: '+2 di difesa a questo stato' },
};
export const COSTO_SOLDATO = 3;
export const LOTTI = 6;
export const STATI_PER_VINCERE = 10;
export const TURNI = 15;
export const DURATA = 60; // secondi per turno
export const SOLDI_INIZIO = 12;
export const NEUTRALI = 2; // soldati negli stati di nessuno

export function nuovaPartita(giocatori, opz = {}) {
  const stati = STATI.map(() => ({ o: -1, s: NEUTRALI, l: Array(LOTTI).fill(null), cap: false }));
  giocatori.forEach((g, i) => {
    const k = CAPITALI_PER[giocatori.length][i];
    stati[k].o = i; stati[k].s = 4; stati[k].cap = true;
    stati[k].l[0] = 'negozio';
  });
  return {
    v: 1, fase: 'gioco', turno: 1, maxTurni: opz.maxTurni || TURNI, durata: opz.durata || DURATA,
    inizio: Date.now(),
    giocatori: giocatori.map((g, i) => ({ id: g.id, nome: g.nome, bot: !!g.bot, col: i, fuori: false })),
    soldi: giocatori.map(() => SOLDI_INIZIO),
    stati, ordini: {}, eventi: [], vincitore: null, classifica: null,
  };
}

export function forzaDifesa(st) {
  return st.s + 2 * st.l.filter(x => x === 'fortezza').length;
}

export function statiDi(p, stato) { return stato.stati.reduce((n, st) => n + (st.o === p ? 1 : 0), 0); }

export function rendita(p, stato, guerra = new Set()) {
  let soldi = 0, soldati = 0;
  stato.stati.forEach((st, k) => {
    if (st.o !== p) return;
    soldi += 1;
    if (st.cap) soldi += 3;
    for (const e of st.l) {
      if (e === 'negozio') soldi += 2;
      if (e === 'hotel' && !guerra.has(k)) soldi += 5;
      if (e === 'casa') soldati += 1;
    }
  });
  return { soldi, soldati };
}

export function valore(p, stato) {
  let v = stato.soldi[p];
  stato.stati.forEach(st => {
    if (st.o !== p) return;
    v += st.s * COSTO_SOLDATO + 3;
    for (const e of st.l) if (e) v += EDIFICI[e].costo;
    if (st.cap) v += 10;
  });
  return v;
}

// ordini vuoti: c = costruzioni [stato, lotto, tipo], k = soldati comprati [stato, n], m = mosse [da, a, n]
export function ordiniVuoti() { return { c: [], k: [], m: [], ok: false }; }

// applica (in prova) gli ordini di un giocatore e dice quanto resta: usato dall'interfaccia
export function anteprima(stato, p, ord) {
  let soldi = stato.soldi[p];
  const soldati = stato.stati.map(st => st.s);
  const lotti = stato.stati.map(st => st.l.slice());
  const validi = { c: [], k: [], m: [], ok: !!ord.ok };
  for (const [k, l, t] of ord.c || []) {
    const st = stato.stati[k];
    if (!st || st.o !== p || !EDIFICI[t] || l < 0 || l >= LOTTI || lotti[k][l]) continue;
    if (soldi < EDIFICI[t].costo) continue;
    soldi -= EDIFICI[t].costo; lotti[k][l] = t; validi.c.push([k, l, t]);
  }
  for (const [k, n0] of ord.k || []) {
    const st = stato.stati[k];
    const n = Math.min(Math.floor(n0), Math.floor(soldi / COSTO_SOLDATO));
    if (!st || st.o !== p || n <= 0) continue;
    soldi -= n * COSTO_SOLDATO; soldati[k] += n; validi.k.push([k, n]);
  }
  const usati = stato.stati.map(() => 0);
  for (const [a, b, n0] of ord.m || []) {
    const st = stato.stati[a];
    if (!st || st.o !== p || a === b || !sonoVicini(a, b)) continue;
    const n = Math.min(Math.floor(n0), soldati[a] - usati[a]);
    if (n <= 0) continue;
    usati[a] += n; validi.m.push([a, b, n]);
  }
  return { soldi, soldati, lotti, usati, validi };
}

// ---------- il cuore: tutti gli ordini si risolvono insieme ----------
export function risolvi(stato0, rng = Math.random) {
  const stato = JSON.parse(JSON.stringify(stato0));
  const G = stato.giocatori;
  const eventi = [];
  // ordini dei computer
  G.forEach((g, p) => { if (g.bot && !g.fuori) stato.ordini[g.id] = ordiniBot(stato, p, rng); });

  // 1. costruzioni e acquisti
  const mosse = [];
  G.forEach((g, p) => {
    if (g.fuori) return;
    const ord = stato.ordini[g.id] || ordiniVuoti();
    const a = anteprima(stato, p, ord);
    stato.soldi[p] = a.soldi;
    for (const [k, l, t] of a.validi.c) { stato.stati[k].l[l] = t; eventi.push({ t: 'costruito', p, st: k, lotto: l, tipo: t }); }
    for (const [k, n] of a.validi.k) { stato.stati[k].s += n; eventi.push({ t: 'arruolati', p, st: k, n }); }
    for (const [da, a2, n] of a.validi.m) mosse.push({ p, da, a: a2, n });
  });

  // 2. i soldati partono
  for (const m of mosse) stato.stati[m.da].s -= m.n;
  const guerra = new Set();

  // 3. scontri a metà strada (A attacca B mentre B attacca A)
  for (let i = 0; i < mosse.length; i++) for (let j = i + 1; j < mosse.length; j++) {
    const x = mosse[i], y = mosse[j];
    if (x.n <= 0 || y.n <= 0 || x.p === y.p) continue;
    if (x.da === y.a && x.a === y.da) {
      const nx = x.n, ny = y.n;
      let vince;
      if (nx > ny) { x.n = nx - ny; y.n = 0; vince = x.p; }
      else if (ny > nx) { y.n = ny - nx; x.n = 0; vince = y.p; }
      else { x.n = 0; y.n = 0; vince = -1; }
      eventi.push({ t: 'scontro', a: { p: x.p, da: x.da, n: nx }, b: { p: y.p, da: y.da, n: ny }, vince, resta: Math.max(x.n, y.n) });
      guerra.add(x.da); guerra.add(y.da);
    }
  }

  // 4. marce: rinforzi amici e attacchi
  const perMeta = new Map();
  for (const m of mosse) {
    if (m.n <= 0) continue;
    eventi.push({ t: 'marcia', p: m.p, da: m.da, a: m.a, n: m.n });
    if (!perMeta.has(m.a)) perMeta.set(m.a, []);
    perMeta.get(m.a).push(m);
  }
  // prima i rinforzi verso stati propri
  for (const [k, lista] of perMeta) {
    const st = stato.stati[k];
    for (const m of lista) if (m.p === st.o) { st.s += m.n; m.n = 0; }
  }
  // poi le battaglie, stato per stato (ordine fisso)
  const mete = [...perMeta.keys()].sort((a, b) => a - b);
  for (const k of mete) {
    const st = stato.stati[k];
    // eserciti nemici raggruppati per giocatore, dal più forte
    const per = new Map();
    for (const m of perMeta.get(k)) if (m.n > 0) per.set(m.p, (per.get(m.p) || 0) + m.n);
    const attaccanti = [...per.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [p, n] of attaccanti) {
      if (p === st.o) { st.s += n; continue; } // lo stato è diventato suo nel frattempo
      const fort = st.l.filter(x => x === 'fortezza').length;
      const difesa = st.s + 2 * fort;
      const prima = st.o;
      guerra.add(k);
      if (n > difesa) {
        st.o = p; st.s = n - difesa;
        eventi.push({ t: 'battaglia', st: k, att: p, n, def: prima, difesa, vince: 'att', resta: st.s });
      } else {
        const persi = Math.max(0, n - 2 * fort);
        st.s = Math.max(0, st.s - persi);
        eventi.push({ t: 'battaglia', st: k, att: p, n, def: prima, difesa, vince: 'def', resta: st.s });
      }
    }
  }

  // 5. eliminati
  G.forEach((g, p) => {
    if (!g.fuori && statiDi(p, stato) === 0) { g.fuori = true; eventi.push({ t: 'eliminato', p }); }
  });

  // 6. fine partita?
  const vivi = G.map((g, p) => p).filter(p => !G[p].fuori);
  const conquistatore = vivi.find(p => statiDi(p, stato) >= STATI_PER_VINCERE);
  if (conquistatore !== undefined) chiudi(stato, conquistatore, 'conquista', eventi);
  else if (vivi.length === 1) chiudi(stato, vivi[0], 'ultimo', eventi);
  else if (stato.turno >= stato.maxTurni) {
    const ord = vivi.slice().sort((a, b) => valore(b, stato) - valore(a, stato));
    chiudi(stato, ord[0], 'ricchezza', eventi);
  } else {
    // 7. nuovo turno: incassi
    stato.turno += 1;
    G.forEach((g, p) => {
      if (g.fuori) return;
      const r = rendita(p, stato, guerra);
      stato.soldi[p] += r.soldi;
      stato.stati.forEach(st => {
        if (st.o !== p) return;
        st.s += st.l.filter(x => x === 'casa').length;
      });
      eventi.push({ t: 'incasso', p, soldi: r.soldi, soldati: r.soldati });
    });
  }
  stato.eventi = eventi;
  stato.guerra = [...guerra];
  stato.ordini = {};
  stato.inizio = Date.now();
  stato.risolto = (stato.risolto || 0) + 1;
  return stato;
}

function chiudi(stato, p, come, eventi) {
  stato.fase = 'fine';
  stato.vincitore = p;
  stato.come = come;
  stato.classifica = stato.giocatori.map((g, i) => ({ p: i, stati: statiDi(i, stato), valore: valore(i, stato) }))
    .sort((a, b) => b.stati - a.stati || b.valore - a.valore);
  eventi.push({ t: 'fine', p, come });
}

// ---------- il computer ----------
export function ordiniBot(stato, p, rng = Math.random) {
  const ord = ordiniVuoti();
  let soldi = stato.soldi[p];
  const miei = stato.stati.map((st, k) => k).filter(k => stato.stati[k].o === p);
  const soldati = stato.stati.map(st => st.s);
  const minaccia = k => vicini(k).reduce((m, v) => {
    const s = stato.stati[v];
    return s.o >= 0 && s.o !== p ? Math.max(m, s.s) : m;
  }, 0);
  const confine = k => vicini(k).some(v => stato.stati[v].o !== p);

  // 1. economia: un edificio per stato al massimo, prima i negozi, hotel negli stati tranquilli
  const ordine = miei.slice().sort(() => rng() - 0.5);
  for (const k of ordine) {
    const st = stato.stati[k];
    const libero = st.l.indexOf(null);
    if (libero < 0) continue;
    const pericolo = minaccia(k);
    let tipo;
    if (pericolo >= soldati[k] + 2 && st.cap && !st.l.includes('fortezza')) tipo = 'fortezza';
    else if (!confine(k) && soldi >= 14) tipo = 'hotel';
    else if (st.l.filter(x => x === 'negozio').length < 2) tipo = 'negozio';
    else if (st.l.filter(x => x === 'casa').length < 2) tipo = 'casa';
    else tipo = soldi >= 14 ? 'hotel' : 'casa';
    if (soldi - EDIFICI[tipo].costo < (stato.turno > 2 ? 6 : 3)) continue;
    soldi -= EDIFICI[tipo].costo;
    ord.c.push([k, libero, tipo]);
    if (rng() < 0.5) break;
  }

  // 2. soldati: dove c'è un bersaglio o un pericolo
  const fronte = miei.filter(confine).sort((a, b) => minaccia(b) - minaccia(a) || soldati[b] - soldati[a]);
  let n = Math.floor(soldi / COSTO_SOLDATO);
  let i = 0;
  while (n > 0 && fronte.length) {
    const k = fronte[i % fronte.length];
    const quanti = Math.min(n, 1 + Math.floor(rng() * 2));
    ord.k.push([k, quanti]); soldati[k] += quanti; n -= quanti; soldi -= quanti * COSTO_SOLDATO;
    i++;
  }

  // 3. attacchi: bersagli più deboli
  for (const k of miei) {
    let disp = soldati[k];
    const pericolo = minaccia(k);
    const bers = vicini(k).filter(v => stato.stati[v].o !== p)
      .map(v => ({ v, d: forzaDifesa(stato.stati[v]) + (stato.stati[v].o >= 0 ? 1 : 0) }))
      .sort((a, b) => a.d - b.d);
    for (const b of bers) {
      const serve = b.d + 1;
      const resto = disp - serve;
      if (resto < 0) break;
      // non lascio la capitale scoperta se c'è pericolo
      if (stato.stati[k].cap && resto < Math.min(pericolo, 3)) break;
      ord.m.push([k, b.v, serve + (resto > 2 && rng() < 0.5 ? 1 : 0)]);
      disp -= ord.m[ord.m.length - 1][2];
    }
  }
  // 4. sposto soldati inutili dall'interno verso il confine
  for (const k of miei) {
    if (confine(k) || soldati[k] < 2) continue;
    const v = vicini(k).find(v => stato.stati[v].o === p);
    if (v !== undefined) ord.m.push([k, v, soldati[k] - 1]);
  }
  ord.ok = true;
  return ord;
}
