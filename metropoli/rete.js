// Metropoli: partite online (Supabase, solo chiamate semplici)
'use strict';
const Rete = (() => {
  const URL = (self.METROPOLI_API || 'https://eqnrzboulnzkjuyhqsvu.supabase.co') + '/rest/v1';
  const KEY = 'sb_publishable_yTidV9j2WvfIA-VWrFVJQA_xUnfWX4_';
  const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };

  async function leggi(code, soloVersione) {
    const r = await fetch(`${URL}/metropoli_stanze?code=eq.${encodeURIComponent(code)}&select=${soloVersione ? 'version' : 'version,state'}`, { headers: H, cache: 'no-store' });
    if (!r.ok) throw new Error('rete ' + r.status);
    const d = await r.json();
    return d[0] || null;
  }
  async function crea(code, state) {
    const r = await fetch(`${URL}/metropoli_stanze`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ code, state, version: 1 }) });
    return r.ok;
  }
  async function salva(code, version, state) {
    const r = await fetch(`${URL}/rpc/metropoli_salva`, { method: 'POST', headers: H, body: JSON.stringify({ p_code: code, p_version: version, p_state: state }) });
    if (!r.ok) throw new Error('rete ' + r.status);
    return await r.json(); // nuova versione oppure null se qualcuno è arrivato prima
  }
  return { leggi, crea, salva };
})();
