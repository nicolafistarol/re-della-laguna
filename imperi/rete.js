// Imperi: partite online (Supabase, chiamate semplici)
const URL = (self.IMPERI_API || 'https://eqnrzboulnzkjuyhqsvu.supabase.co') + '/rest/v1';
const KEY = 'sb_publishable_yTidV9j2WvfIA-VWrFVJQA_xUnfWX4_';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };

export async function leggi(code, soloVersione = false) {
  const r = await fetch(`${URL}/imperi_stanze?code=eq.${encodeURIComponent(code)}&select=${soloVersione ? 'version' : 'version,state'}`, { headers: H, cache: 'no-store' });
  if (!r.ok) throw new Error('rete ' + r.status);
  const d = await r.json();
  return d[0] || null;
}
export async function crea(code, state) {
  const r = await fetch(`${URL}/imperi_stanze`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ code, state, version: 1 }) });
  return r.ok;
}
// salva tutto solo se nessuno ha scritto nel frattempo: nuova versione oppure null
export async function salva(code, version, state) {
  const r = await fetch(`${URL}/rpc/imperi_salva`, { method: 'POST', headers: H, body: JSON.stringify({ p_code: code, p_version: version, p_state: state }) });
  if (!r.ok) throw new Error('rete ' + r.status);
  return await r.json();
}
// ogni giocatore scrive solo i suoi ordini del turno
export async function ordini(code, turno, pid, ord) {
  const r = await fetch(`${URL}/rpc/imperi_ordini`, { method: 'POST', headers: H, body: JSON.stringify({ p_code: code, p_turno: turno, p_pid: pid, p_ordini: ord }) });
  if (!r.ok) throw new Error('rete ' + r.status);
  return await r.json();
}
