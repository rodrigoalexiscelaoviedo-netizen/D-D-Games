// /dev/mesa — la partida en línea con una base de datos de mentira (guardada en este navegador).
// Sirve para probar la mesa y el combate sin cuentas. ?como=dm|jugador&escena=N&nueva=1
// Las políticas de la base se imitan: un jugador no puede modificar la partida.

import { useState } from 'react';
import { MemoryRouter, Route, Routes, UNSAFE_LocationContext, UNSAFE_RouteContext } from 'react-router-dom';
import { PREMADE_HEROES } from '../content/premade-heroes';
import { MODULES } from '../content/modules';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../store/authStore';
import { PlaythroughScreen } from '../components/Adventure/PlaythroughScreen';
import { CharacterForm } from '../components/Character/CharacterForm';
import { CharacterList } from '../components/Character/CharacterList';
import { NPCGallery } from '../components/Campaign/NPCGallery';
import { CampaignHome } from '../components/Campaign/CampaignHome';
import { CampaignWizard } from '../components/Campaign/CampaignWizard';
import { CombatScreen } from '../components/Combat/CombatScreen';

type Row = Record<string, unknown>;
type Db = Record<string, Row[]>;
const KEY = 'dev_mesa';
const load = (): Db => JSON.parse(localStorage.getItem(KEY) ?? '{}');
const store = (d: Db) => localStorage.setItem(KEY, JSON.stringify(d));

function seed(slug: string, sceneOrder: number) {
  const mod = MODULES.find((m) => m.slug === slug) ?? MODULES[0];
  const id = new Map(mod.scenes.map((s) => [s.key, `s-${s.order}`]));
  const heroes = PREMADE_HEROES.slice(0, 3);
  store({
    campaigns: [{ id: 'c1', name: 'Mesa de prueba', user_id: 'u-dm', system: 'dnd5e', playstyle: 'balanced', tone: 'heroic' }],
    adventures: [{ id: 'a1', title: mod.title, origin: `module:${mod.slug}` }],
    scenes: mod.scenes.map((s) => ({ id: id.get(s.key), adventure_id: 'a1', scene_order: s.order, scene_type: s.type, title: s.title, dm_text: s.dmText, player_text: s.readAloud, encounter: s.encounter ? { bestiary_name: s.encounter.monster, count: s.encounter.count, note: s.encounter.note } : null })),
    scene_options: mod.scenes.flatMap((s) => s.options.map((o, i) => ({ id: `o-${s.order}-${i + 1}`, scene_id: id.get(s.key), option_order: i + 1, player_label: o.label, leads_to_scene_id: id.get((o as { to: string }).to) ?? null, sets_flag: (o as { setsFlag?: string }).setsFlag ?? null, requires_flag: (o as { requiresFlag?: string }).requiresFlag ?? null }))),
    playthroughs: [{ id: 'p1', campaign_id: 'c1', adventure_id: 'a1', user_id: 'u-dm', status: 'active', flags: {}, current_scene_id: `s-${sceneOrder}` }],
    playthrough_participants: [{ id: 'pp1', playthrough_id: 'p1', user_id: 'u-dm', role: 'dm', character_id: null, confirmed: true }, { id: 'pp2', playthrough_id: 'p1', user_id: 'u-1', role: 'player', character_id: heroes[0].id, confirmed: true }, { id: 'pp3', playthrough_id: 'p1', user_id: 'u-2', role: 'player', character_id: heroes[1].id, confirmed: true }],
    characters: heroes.map((h, i) => ({ id: h.id, campaign_id: 'c1', character_name: h.name, race: h.race, character_class: h.class, subclass: null, level: 1, xp: 0, str: h.str, dex: h.dex, con: h.con, int: h.int, wis: h.wis, cha: h.cha, armor_class: h.armor_class, hp_current: h.hp, hp_max: h.hp, proficiency_bonus: 2, portrait_url: h.portrait, player_user_id: ['u-1', 'u-2'][i] ?? 'u-dm', inventory: [], spells: [], spell_slots: {} })),
    bestiary: mod.monsters.map((m, i) => ({ ...m, id: `m-${i}` })),
    combats: [], combat_participants: [], playthrough_log: [],
  });
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });

function answer(url: URL, method: string, headers: Headers, body: string | null, me: string): Response {
  const db = load(), path = url.pathname.replace(/^.*\/rest\/v1\//, '');
  if (path.startsWith('rpc/')) {
    const a = JSON.parse(body || '{}');
    if (path === 'rpc/discover_in_playthrough') { const p = db.playthroughs[0]; p.flags = { ...(p.flags as object), [a.p_flag]: true }; store(db); return json(p.flags); }
    if (path === 'rpc/combat_advance') {
      const c = db.combats.find((x) => x.id === a.p_combat_id)!;
      if (c.turn_index !== a.p_expected_turn) return json({ message: 'El turno ya cambió.' }, 400);
      Object.assign(c, { turn_index: a.p_new_turn, round: a.p_new_round, log: a.p_log }); store(db); return json(null);
    }
    return json({ message: 'no existe' }, 404);
  }
  const table = (db[path] ??= []);
  let rows = table;
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)) continue;
    if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    else if (v.startsWith('neq.')) rows = rows.filter((r) => String(r[k]) !== v.slice(4));
    else if (v.startsWith('ilike.')) { const q = v.slice(6).replace(/[%*]/g, '').toLowerCase(); rows = rows.filter((r) => String(r[k]).toLowerCase().includes(q)); }
    else if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')); rows = rows.filter((r) => set.includes(String(r[k]))); }
  }
  if (method === 'POST') {
    const list = [JSON.parse(body!)].flat().map((r: Row) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...(path === 'combats' ? { turn_index: 0, round: 1, status: 'active' } : {}), ...r }));
    table.push(...list); rows = list; store(db);
  } else if (method === 'PATCH') {
    if (path === 'playthroughs' && me !== 'u-dm') rows = [];
    rows.forEach((r) => Object.assign(r, JSON.parse(body!))); store(db);
  } else if (method === 'DELETE') { db[path] = table.filter((r) => !rows.includes(r)); store(db); }
  const order = url.searchParams.get('order');
  if (order) { const [k, dir] = order.split('.'); rows = [...rows].sort((a, b) => ((a[k] as number) > (b[k] as number) ? 1 : (a[k] as number) < (b[k] as number) ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
  const total = rows.length, limit = url.searchParams.get('limit');
  if (limit) rows = rows.slice(0, Number(limit));
  const range = { 'content-range': `0-${Math.max(0, rows.length - 1)}/${total}` };
  if (headers.get('accept')?.includes('vnd.pgrst.object')) return rows.length === 1 ? json(rows[0], 200, range) : json({ code: 'PGRST116', message: 'sin filas', details: `${rows.length} rows` }, 406);
  return method === 'HEAD' ? new Response(null, { headers: range }) : json(rows, 200, range);
}

let ready = false;
function install(me: string) {
  if (ready) return;
  ready = true;
  const real = window.fetch.bind(window);
  const fake: typeof fetch = async (input, init) => {
    const req = new Request(input, init), url = new URL(req.url);
    if (!url.pathname.includes('/rest/v1/')) return real(input, init);
    return answer(url, req.method, req.headers, ['POST', 'PATCH'].includes(req.method) ? await req.text() : null, me);
  };
  // El cliente guarda su propia referencia a fetch: se reemplaza ahí, no en toda la página.
  (supabase as unknown as { rest: { fetch: typeof fetch } }).rest.fetch = fake;
  const user = { id: me, email: `${me}@prueba.test` };
  supabase.auth.getSession = (async () => ({ data: { session: { user } }, error: null })) as unknown as typeof supabase.auth.getSession;
  supabase.auth.onAuthStateChange = (() => ({ data: { subscription: { unsubscribe() {} } } })) as unknown as typeof supabase.auth.onAuthStateChange;
  // El canal en vivo, entre pestañas de este navegador.
  supabase.channel = ((name: string) => {
    const bc = new BroadcastChannel(name), subs: { event: string; fn: (m: { payload: unknown }) => void }[] = [];
    bc.onmessage = (e) => subs.filter((x) => x.event === e.data.event).forEach((x) => x.fn({ payload: e.data.payload }));
    const ch = { on: (_t: string, f: { event: string }, fn: (m: { payload: unknown }) => void) => { subs.push({ event: f.event, fn }); return ch; }, subscribe: () => ch, send: async (m: unknown) => { bc.postMessage(m); return 'ok'; }, close: () => bc.close() };
    return ch;
  }) as unknown as typeof supabase.channel;
  supabase.removeChannel = (async (ch: unknown) => { (ch as { close(): void }).close(); return 'ok'; }) as unknown as typeof supabase.removeChannel;
  useAuthStore.setState({ user, loading: false });
  Object.assign(window, { supabase, mesa: { load, store } });
}

export const MockTable = () => {
  const [start] = useState(() => {
    const q = new URLSearchParams(location.search), me = { dm: 'u-dm', otro: 'u-2' }[q.get('como') ?? ''] ?? 'u-1';
    if (q.get('nueva') || !localStorage.getItem(KEY)) seed(q.get('modulo') ?? 'campanas-valdehierro', Number(q.get('escena') ?? 1));
    install(me);
    const c = load().combats.at(-1);
    const page = { ficha: 'characters/new', personajes: 'characters', npcs: 'npcs', campana: '', nueva: 'nueva' }[q.get('ver') ?? ''];
    if (page != null) return `/campaign/c1/${page}`;
    return q.get('ver') === 'combate' && c ? `/campaign/c1/combat/${c.id}` : '/campaign/c1/play/p1';
  });
  return (
    <UNSAFE_LocationContext.Provider value={null as never}><UNSAFE_RouteContext.Provider value={{ outlet: null, matches: [], isDataRoute: false }}>
      <MemoryRouter initialEntries={[start]}>
        <Routes>
          <Route path="/campaign/:campaignId/play/:playthroughId" element={<PlaythroughScreen />} />
          <Route path="/campaign/:campaignId/combat/:combatId" element={<CombatScreen />} />
          <Route path="/campaign/:campaignId/characters" element={<CharacterList />} />
          <Route path="/campaign/:campaignId/characters/new" element={<CharacterForm />} />
          <Route path="/campaign/:campaignId" element={<CampaignHome />} />
          <Route path="/campaign/:campaignId/nueva" element={<CampaignWizard />} />
          <Route path="/campaign/:campaignId/npcs" element={<NPCGallery />} />
          <Route path="*" element={<p style={{ padding: 40 }}>Fuera de la mesa de prueba.</p>} />
        </Routes>
      </MemoryRouter>
    </UNSAFE_RouteContext.Provider></UNSAFE_LocationContext.Provider>
  );
};
