// Partida en línea vista en 3D: cada persona camina con su personaje desde su aparato y ve a las demás.
// Lo que se decide sigue guardándose en la base; las posiciones viajan por un canal en vivo y no se guardan.

import { portraitOf } from '../../lib/avatar-styles';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useNavigate } from 'react-router-dom';
import { DIALOGUES, genericDialogue, type Dialogue } from '../../content/saga';
import type { AdventureModule, ModuleScene } from '../../content/modules/types';
import type { Scene, SceneOption } from '../../lib/adventure-types';
import { audioManager } from '../../lib/audio';
import { supabase } from '../../lib/supabase';
import * as R from '../../story/rules';
import { Narration, RollPanel, VERB, type RollRequest } from '../../story/StoryScreen';
import { CameraPicker, Panel, Prose, ViewMenu } from '../../story/StoryParts';
import '../../story/story.css';
import { characterLook, npcLook } from '../../world3d/actors';
import { partyCells, placeHotspots } from '../../world3d/layout';
import { placeForScene, sceneForWorld } from '../../world3d/online-scene';
import { isTouch } from '../../world3d/settings';
import type { ActorView, Stage } from '../../world3d/stage';
import { visualFlags } from './SceneVisuals';

const View3D = lazy(() => import('../../world3d/View3D'));

const DIRECTOR = 'director';
const LOOK_DIRECTOR = { body: 'm', outfit: 'ranger', hood: true, cloth: '#3a2a4a', skin: '#c99b7c', cape: '#1d1428', weapon: 'staff' } as const;
/** Si no llega nada de alguien en este tiempo, su personaje vuelve a seguir al grupo. */
const AWAY = 9000;

interface Props {
  playthroughId: string;
  campaignId: string;
  userId?: string;
  scene: Scene;
  options: SceneOption[];
  module?: AdventureModule;
  moduleScene?: ModuleScene;
  flags: Record<string, boolean>;
  isDM: boolean;
  loading: boolean;
  /** Aviso de la partida (por ejemplo, un combate que no se pudo iniciar). */
  notice: string | null;
  onNotice: () => void;
  /** El director elige; un jugador propone. */
  onSelect: (optionId: string) => Promise<void>;
  votes: (optionId: string) => number;
  proposed?: string;
  /** Deja anotado para toda la mesa algo que se descubrió. */
  onDiscover: (flag: string) => Promise<void>;
  onCombat?: () => Promise<void>;
  onClose: () => void;
}

type Open =
  | { kind: 'talk'; id: string; name: string; role: string; d: Dialogue; said: string; asked: number[] }
  | ({ kind: 'roll' } & RollRequest)
  | { kind: 'read'; title: string; text: string; signature?: string }
  | { kind: 'options' } | { kind: 'help' } | null;

type Row = { id: string; character_name: string; race: string | null; character_class: string | null; level: number | null; str: number | null; dex: number | null; con: number | null; int: number | null; wis: number | null; cha: number | null; armor_class: number | null; hp_current: number | null; hp_max: number | null; portrait_url: string | null };

const toHero = (c: Row): R.Hero => ({
  id: c.id, name: c.character_name, cls: c.character_class ?? 'Guerrero', race: c.race ?? 'Humano', portrait: portraitOf(c) ?? '', level: c.level ?? 1,
  str: c.str ?? 10, dex: c.dex ?? 10, con: c.con ?? 10, int: c.int ?? 10, wis: c.wis ?? 10, cha: c.cha ?? 10, ac: c.armor_class ?? 10, hp: c.hp_current ?? 1, hpMax: c.hp_max ?? 1, uses: 0, potions: 0,
});

export default function OnlineWorld({ playthroughId, campaignId, userId, scene, options, module, moduleScene, flags, isDM, loading, notice, onNotice, onSelect, votes, proposed, onDiscover, onCombat, onClose }: Props) {
  const navigate = useNavigate();
  const s = useMemo(() => sceneForWorld(scene, moduleScene), [scene, moduleScene]);
  const { place, layout } = useMemo(() => placeForScene(module, s), [module, s]);
  const stage = useRef<Stage | null>(null);
  const [heroes, setHeroes] = useState<R.Hero[] | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const [owned, setOwned] = useState<string[]>([]);
  const [online, setOnline] = useState<string[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const [near, setNear] = useState<string | null>(null);
  const [read, setRead] = useState<string | null>(null);
  const [feed, setFeed] = useState<{ n: number; text: string }[]>([]);
  const [tried, setTried] = useState<string[]>([]);
  const [fight, setFight] = useState<string | null>(null);
  const fighting = scene.scene_type === 'combate';
  const narrating = read !== scene.id && !!s.readAloud;

  useEffect(() => { setOpen(null); setNear(null); setFight(null); }, [scene.id]);

  // Quién juega con quién. Se vuelve a leer en cada escena: la vida cambia después de cada pelea.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ data: people }, { data: chars }] = await Promise.all([
        supabase.from('playthrough_participants').select('user_id, character_id').eq('playthrough_id', playthroughId),
        supabase.from('characters').select('id, character_name, race, character_class, level, str, dex, con, int, wis, cha, armor_class, hp_current, hp_max, portrait_url').eq('campaign_id', campaignId),
      ]);
      if (!alive) return;
      setHeroes(((chars ?? []) as Row[]).map(toHero));
      setOwned((people ?? []).map((p) => p.character_id).filter((x): x is string => !!x));
      setMine((people ?? []).find((p) => p.user_id === userId)?.character_id ?? null);
    })();
    return () => { alive = false; };
  }, [playthroughId, campaignId, userId, scene.id]);

  const me = mine && heroes?.some((h) => h.id === mine) ? mine : null;
  const myName = heroes?.find((h) => h.id === me)?.name ?? (isDM ? 'El director' : 'Alguien');

  // ── Canal en vivo ──────────────────────────────────────────────────────────────────────
  const channel = useRef<RealtimeChannel | null>(null);
  const seen = useRef(new Map<string, number>());
  const place3D = useRef(scene.id); place3D.current = scene.id;
  const count = useRef(0);
  const say = useCallback((text: string) => {
    const n = ++count.current;
    setFeed((f) => [...f.slice(-3), { n, text }]);
    setTimeout(() => setFeed((f) => f.filter((x) => x.n !== n)), 9000);
  }, []);
  const tell = useCallback((text: string) => { say(text); void channel.current?.send({ type: 'broadcast', event: 'dice', payload: { text } }); }, [say]);
  useEffect(() => {
    const ch = supabase.channel(`mundo:${playthroughId}`, { config: { broadcast: { self: false } } });
    channel.current = ch;
    ch.on('broadcast', { event: 'pos' }, ({ payload }) => {
      const { id, x, z, scene: where } = payload as { id?: unknown; x?: unknown; z?: unknown; scene?: unknown };
      if (typeof id !== 'string' || typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x + z) || where !== place3D.current) return;
      if (!seen.current.has(id)) setOnline((o) => (o.includes(id) ? o : [...o, id]));
      seen.current.set(id, Date.now());
      stage.current?.remote(id, x, z);
    }).on('broadcast', { event: 'dice' }, ({ payload }) => {
      const t = (payload as { text?: unknown }).text;
      if (typeof t === 'string') say(t.slice(0, 200));
    }).subscribe();
    const away = setInterval(() => {
      const gone = [...seen.current].filter(([, t]) => Date.now() - t > AWAY).map(([id]) => id);
      if (gone.length) { gone.forEach((id) => seen.current.delete(id)); setOnline((o) => o.filter((id) => !gone.includes(id))); }
    }, 2000);
    return () => { clearInterval(away); channel.current = null; void supabase.removeChannel(ch); };
  }, [playthroughId, say]);
  useEffect(() => {
    if (!me) return;
    let last = { x: 0, z: 0, t: 0 };
    const id = setInterval(() => {
      const p = stage.current?.where(), now = Date.now();
      if (!p || (Math.hypot(p.x - last.x, p.z - last.z) < 0.05 && now - last.t < 2500)) return;
      last = { ...p, t: now };
      void channel.current?.send({ type: 'broadcast', event: 'pos', payload: { id: me, x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, scene: place3D.current } });
    }, 180);
    return () => clearInterval(id);
  }, [me]);

  // ── Combate de la escena: aparece para todos cuando el director lo empieza ──────────────
  useEffect(() => {
    if (!fighting) return;
    let alive = true;
    const look = async () => {
      const { data } = await supabase.from('combats').select('id, status').eq('playthrough_id', playthroughId).eq('scene_id', scene.id).order('created_at', { ascending: false }).limit(1);
      const c = data?.[0];
      if (alive) setFight(c && !['finished', 'defeat', 'cancelled'].includes(c.status ?? '') ? c.id : null);
    };
    void look();
    const id = setInterval(look, 2500);
    return () => { alive = false; clearInterval(id); };
  }, [fighting, playthroughId, scene.id]);

  // ── Lo que hay en el lugar ─────────────────────────────────────────────────────────────
  const spots = useMemo(() => placeHotspots(layout, s, fighting ? [] : options.map((o, index) => ({ index, label: o.player_label }))).map((h) => ({
    ...h,
    label: h.kind === 'check' ? VERB[s.checks![h.index].skill] ?? 'Investigar' : h.label,
    done: h.kind === 'check' ? !!(flags[visualFlags.check(s.order, h.index, 'ok')] || flags[visualFlags.check(s.order, h.index, 'fail')] || tried.includes(`${scene.id}/${h.id}`)) : false,
  })), [layout, s, scene.id, fighting, options, flags, tried]);

  const interact = (id: string) => {
    // Si el guardado tarda o falla, la prueba igual queda hecha en este aparato.
    const h = spots.find((x) => x.id === id);
    if (!h || h.done || loading || !heroes) return;
    if (h.kind === 'exit') setOpen({ kind: 'options' });
    else if (h.kind === 'npc') {
      const p = s.npcs![h.index], d = p.dialogue ?? DIALOGUES[p.name] ?? genericDialogue(p.role, p.voice);
      setOpen({ kind: 'talk', id, name: p.name, role: p.role, d, said: d.greeting, asked: [] });
    } else if (h.kind === 'check') {
      const k = s.checks![h.index];
      setOpen({
        kind: 'roll', title: h.label, skill: k.skill, dc: k.dc, outcome: (r) => (r.ok ? k.success : k.failure),
        done: (r) => {
          setOpen(null);
          tell(`${r.hero} hizo una prueba de ${k.skill}: sacó ${r.total}. ${r.ok ? 'Lo logró.' : 'No alcanzó.'}`);
          setTried((t) => [...t, `${scene.id}/${h.id}`]);
          void onDiscover(visualFlags.check(s.order, h.index, r.ok ? 'ok' : 'fail'));
        },
      });
    } else if (h.kind === 'handout') {
      const t = s.handouts![h.index];
      setOpen({ kind: 'read', title: t.title, text: t.text, signature: t.signature });
      if (!flags[visualFlags.handout(t.id)]) { tell(`${myName} encontró: ${t.title}.`); void onDiscover(visualFlags.handout(t.id)); }
    } else {
      setOpen({ kind: 'read', title: 'Encontraron algo', text: s.treasure!.join('\n\n') });
      tell(`${myName} encontró un tesoro.`);
    }
  };

  const talking = open?.kind === 'talk' ? open.id : null;
  useEffect(() => { if (stage.current) stage.current.photo = talking ? { id: talking, dist: 1.75, angle: 0.36, height: 0.92, drop: innerWidth < innerHeight ? 0.42 : 0.3, fov: innerWidth < innerHeight ? 58 : 40 } : null; }, [talking]);

  const actors = useMemo<ActorView[]>(() => {
    if (!heroes) return [];
    const party = [...heroes].sort((a, b) => Number(b.id === me) - Number(a.id === me));
    const cells = partyCells(layout, party.length + (me ? 0 : 1));
    return [
      ...(me ? [] : [{ id: DIRECTOR, name: isDM ? 'Director' : 'Visitante', look: LOOK_DIRECTOR, side: 'hero' as const, cell: cells[0] }]),
      ...party.map((h, i): ActorView => ({ id: h.id, name: h.name, look: characterLook({ name: h.name, class: h.cls, race: h.race }), side: 'hero', cell: cells[me ? i : i + 1], player: h.id !== me && online.includes(h.id) })),
      ...(s.npcs ?? []).map((n, i): ActorView => ({ id: `npc:${i}`, name: n.name, look: npcLook(n.name, n.role), side: 'npc', cell: spots.find((x) => x.id === `npc:${i}`)?.cell ?? layout.spawn, pose: 'idle' })),
    ];
  }, [heroes, me, isDM, layout, s, spots, online]);

  const paused = narrating || !!open || !!notice || loading;
  const spot = spots.find((x) => x.id === near);
  const roller = heroes?.filter((h) => (me ? h.id === me : true)) ?? [];
  const hud = (
    <>
      <header className="st-top">
        <div className="st-where"><span>{isDM ? 'Dirigís esta partida' : `Jugás con ${myName}`}</span><strong>{s.title}</strong></div>
        <div className="st-tools"><CameraPicker /><ViewMenu onHelp={() => setOpen({ kind: 'help' })} onExit={onClose} exitLabel="Salir del mundo 3D" /></div>
      </header>
      {!paused && !!heroes?.length && (
        <ul className="st-party" aria-label="El grupo">
          {heroes.map((h) => <li key={h.id} title={h.name}><button disabled>
            {h.portrait ? <img src={h.portrait} alt={h.name} style={online.includes(h.id) || h.id === me ? undefined : { opacity: 0.55 }} /> : <span>{h.name.slice(0, 2)}</span>}
            <i><b style={{ width: `${Math.max(0, Math.min(100, (h.hp / h.hpMax) * 100))}%` }} /></i><span>{h.id === me ? 'Vos' : online.includes(h.id) ? 'Conectado' : owned.includes(h.id) ? 'Ausente' : 'Acompaña'}</span>
          </button></li>)}
        </ul>
      )}
      {feed.length > 0 && !narrating && <ul className="st-feed" aria-live="polite">{feed.map((f) => <li key={f.n}>{f.text}</li>)}</ul>}
      {notice ? (
        <Panel title="No se pudo" onClose={onNotice}><p>{notice}</p><button className="st-btn is-main" autoFocus onClick={onNotice}>Entendido</button></Panel>
      ) : narrating ? (
        <Narration key={scene.id} title={s.title} text={s.readAloud} last={fighting ? 'Prepararse' : 'Explorar'} onDone={() => setRead(scene.id)} />
      ) : open?.kind === 'help' ? (
        <Panel title="Cómo se juega" onClose={() => setOpen(null)}>
          <ul className="st-help">
            <li><b>Caminar:</b> {isTouch() ? 'usá la palanca, o tocá un lugar del suelo.' : <><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, o clic en el suelo.</>}</li>
            <li><b>Usar:</b> acercate a una marca de color. Dorado: personas. Celeste: algo para investigar. Verde: por dónde seguir.</li>
            <li><b>El grupo:</b> quienes están conectados se mueven solos. Lo que uno descubre lo ven todos.</li>
          </ul>
          <button className="st-btn is-main" onClick={() => setOpen(null)}>Entendido</button>
        </Panel>
      ) : open?.kind === 'talk' ? (
        <Panel title={open.name} sub={open.role} onClose={() => setOpen(null)} wide>
          <Prose text={open.said} key={open.said} />
          <div className="st-choices">
            {open.d.topics.map((t, i) => <button key={t.ask} className={open.asked.includes(i) ? 'is-seen' : ''} onClick={() => setOpen({ ...open, said: t.answer, asked: [...open.asked, i] })}>{t.ask}</button>)}
            <button onClick={() => setOpen(null)}>Despedirse</button>
          </div>
        </Panel>
      ) : open?.kind === 'roll' && roller.length ? (
        <RollPanel key={open.title} open={open} heroes={roller} onClose={() => setOpen(null)} />
      ) : open?.kind === 'read' ? (
        <Panel title={open.title} onClose={() => setOpen(null)} paper>
          <Prose text={open.text} />{open.signature && <p className="st-sign">{open.signature}</p>}
          <button className="st-btn is-main" autoFocus onClick={() => setOpen(null)}>Guardar</button>
        </Panel>
      ) : open?.kind === 'options' ? (
        <Panel title="¿Qué hacemos?" sub={isDM ? 'Lo que elijas lleva a todo el grupo' : 'Proponé un camino. El director decide cuándo seguir.'} onClose={() => setOpen(null)} wide>
          <div className="st-choices">{options.map((o) => <button key={o.id} disabled={loading} onClick={() => { setOpen(null); tell(isDM ? `Siguen por: ${o.player_label}` : `${myName} propone: ${o.player_label}`); void onSelect(o.id); }}>{o.player_label}{votes(o.id) > 0 && <small className="st-votes">{proposed === o.id && !isDM ? 'Tu propuesta' : votes(o.id) === 1 ? '1 propuesta' : `${votes(o.id)} propuestas`}</small>}</button>)}</div>
        </Panel>
      ) : fighting ? (
        <footer className="st-explore">
          {fight ? <button className="st-btn is-attack" onClick={() => navigate(`/campaign/${campaignId}/combat/${fight}`)}>Entrar al combate</button>
            : isDM && onCombat ? <button className="st-btn is-attack" disabled={loading} onClick={() => void onCombat()}>Empezar el combate</button>
              : <p className="st-wait">El director está por empezar la pelea.</p>}
        </footer>
      ) : (
        <footer className="st-explore">
          {spot && !spot.done && <button className="st-btn is-main st-use" onClick={() => interact(spot.id)}>{!isTouch() && <kbd>E</kbd>}{spot.kind === 'npc' ? `Hablar con ${spot.label}` : spot.kind === 'handout' ? `Leer: ${spot.label}` : spot.kind === 'treasure' ? 'Revisar el tesoro' : spot.label}</button>}
          <button className="st-btn" onClick={() => setOpen({ kind: 'options' })}>¿Qué hacemos?</button>
        </footer>
      )}
    </>
  );

  useEffect(() => { document.body.style.overflow = 'hidden'; audioManager.playAmbient(s.ambient ?? (place.mood.enclosed ? 'dungeon' : 'forest')); return () => { document.body.style.overflow = ''; }; }, [s, place]);

  return (
    <div className={`st-play ${paused ? 'is-paused' : ''}`}>
      <Suspense fallback={<div className="w3-loading"><strong>{place.label}</strong><p>Preparando el lugar…</p></div>}>
        {heroes && (
          <View3D place={place} layout={layout} sceneId={`mesa/${scene.id}`} stageRef={stage} joystick={!paused} onNear={setNear} onInteract={interact}
            view={{ actors, focus: me ?? DIRECTOR, explore: true, hotspots: spots, reach: [], targets: [], frozen: paused }}>{hud}</View3D>
        )}
      </Suspense>
    </div>
  );
}
