import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { parseDying } from '../../lib/combat-engine';
import type { Scene } from '../../lib/adventure-types';
import { findModuleByOrigin } from '../../content/modules';
import { characterLook, monsterLook } from '../../world3d/actors';
import { arenaFor } from '../../world3d/arena';
import { type Cell, idx, walkable } from '../../world3d/layout';
import { placeForScene, sceneForWorld } from '../../world3d/online-scene';
import { PLACES } from '../../world3d/places';
import type { ActorView, FxEvent } from '../../world3d/stage';
import View3D from '../../world3d/View3D';
import { CameraPicker } from '../../story/StoryParts';
import '../../story/story.css';

export interface Fighter3D {
  id: string;
  name: string;
  is_player: boolean;
  character_id?: string | null;
  hp_current: number;
  hp_max: number;
  pos_x?: number | null;
  pos_y?: number | null;
  status?: string | null;
  has_fled?: boolean | null;
}

interface Props {
  playthroughId?: string | null;
  sceneId?: string | null;
  fighters: Fighter3D[];
  /** Clase y raza de cada personaje, para dibujarlo. */
  people: Record<string, { cls: string | null; race: string | null }>;
  currentId?: string;
  /** Personaje de quien mira: la cámara lo sigue siempre. El director sigue al héroe que juega. */
  viewerId?: string;
  /** Última tirada hecha en este aparato: sirve para mostrar los golpes que fallan. */
  roll?: { actorName: string; targetName: string; hit: boolean } | null;
  canMove: (x: number, y: number) => boolean;
  targets: string[];
  onMove: (x: number, y: number) => void;
  onTarget: (id: string) => void;
}

/** El combate en línea visto en 3D: mismo tablero de 8 × 6, dentro del lugar de la escena. */
export default function CombatWorld({ playthroughId, sceneId, fighters, people, currentId, viewerId, roll, canMove, targets, onMove, onTarget }: Props) {
  const [spot, setSpot] = useState<ReturnType<typeof placeForScene> | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ data: scene }, { data: pt }] = await Promise.all([
        sceneId ? supabase.from('scenes').select('*').eq('id', sceneId).maybeSingle() : Promise.resolve({ data: null }),
        playthroughId ? supabase.from('playthroughs').select('adventure_id').eq('id', playthroughId).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const { data: adv } = pt?.adventure_id ? await supabase.from('adventures').select('origin').eq('id', pt.adventure_id).maybeSingle() : { data: null };
      if (!alive) return;
      const mod = findModuleByOrigin(adv?.origin);
      const s = scene as Scene | null;
      setSpot(s ? placeForScene(mod, sceneForWorld(s, mod?.scenes.find((x) => x.order === s.scene_order))) : placeForScene(undefined, { key: '', title: PLACES.mina.label, readAloud: '', type: 'combate', place: 'mina' } as never));
    })();
    return () => { alive = false; };
  }, [playthroughId, sceneId]);

  const arena = useMemo(() => (spot ? arenaFor(spot.layout) : null), [spot]);

  // Los golpes salen de comparar la vida antes y después: así se ven igual en todos los aparatos.
  const [events, setEvents] = useState<FxEvent[]>([]);
  const n = useRef(0);
  const before = useRef<{ hp: Map<string, number>; actor?: string } | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = { hp: new Map(fighters.map((f) => [f.id, f.hp_current])), actor: currentId };
    if (!prev) return;
    const fresh: FxEvent[] = [];
    for (const f of fighters) {
      const was = prev.hp.get(f.id);
      if (was == null || was === f.hp_current) continue;
      const amount = Math.abs(was - f.hp_current), actor = prev.actor ?? f.id;
      if (f.hp_current > was) fresh.push({ n: ++n.current, kind: 'heal', actor, target: f.id, amount });
      else if (actor !== f.id) fresh.push({ n: ++n.current, kind: 'attack', actor, target: f.id, hit: true, amount });
    }
    if (fresh.length) setEvents((e) => [...e.slice(-20), ...fresh]);
  }, [fighters, currentId]);
  const list = useRef(fighters); list.current = fighters;
  useEffect(() => {
    if (!roll || roll.hit) return;
    const actor = list.current.find((f) => roll.actorName === f.name || roll.actorName.startsWith(`${f.name} ·`)), target = list.current.find((f) => f.name === roll.targetName);
    if (actor && target) setEvents((e) => [...e.slice(-20), { n: ++n.current, kind: 'attack', actor: actor.id, target: target.id, hit: false }]);
  }, [roll]);

  // En el turno de un enemigo la cámara se queda con el último héroe que jugó, no con el enemigo.
  const [hero, setHero] = useState('');
  const now = fighters.find((f) => f.id === currentId);
  const next = now?.is_player ? now.id : fighters.some((f) => f.id === hero) ? hero : fighters.find((f) => f.is_player && f.hp_current > 0)?.id ?? fighters[0]?.id ?? '';
  if (next !== hero) setHero(next);

  const { actors, taken } = useMemo(() => {
    const busy: Cell[] = [];
    if (!arena) return { actors: [] as ActorView[], taken: busy };
    const standing = (f: Fighter3D) => f.hp_current > 0 || parseDying(f.status).dying;
    // Primero quienes siguen en pie, para que ocupen su casilla exacta.
    const shown = [...fighters].filter((f) => !f.has_fled).sort((a, b) => Number(standing(b)) - Number(standing(a)));
    const out = shown.map((f): ActorView => {
      const cell = arena.toPlace(f.pos_x ?? (f.is_player ? 0 : 7), f.pos_y ?? 0, standing(f) ? busy : []);
      if (standing(f)) busy.push(cell);
      const who = f.character_id ? people[f.character_id] : undefined;
      return {
        id: f.id, name: f.name, cell, side: f.is_player ? 'hero' : 'enemy', hp: Math.max(0, f.hp_current), hpMax: f.hp_max || 1,
        look: f.is_player ? characterLook({ name: f.name, class: who?.cls, race: who?.race }) : monsterLook(f.name.replace(/\s+\d+$/, '')),
        pose: f.status === 'dead' || (!f.is_player && f.hp_current <= 0) ? 'dead' : f.hp_current <= 0 ? 'down' : 'combat',
      };
    });
    return { actors: out, taken: busy };
  }, [arena, fighters, people]);

  if (!spot || !arena) return <div className="cs-world cs-world-wait" role="status">Preparando el campo de batalla…</div>;
  const reach: Cell[] = [];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) {
    const c = { x: arena.origin.x + x, y: arena.origin.y + y };
    if (canMove(x, y) && walkable(spot.layout, c) && !taken.some((t) => idx(spot.layout, t) === idx(spot.layout, c))) reach.push(c);
  }
  return (
    <div className="cs-world">
      <View3D place={spot.place} layout={spot.layout} sceneId={`combate/${spot.place.id}`} events={events}
        view={{ actors, focus: viewerId ?? hero, explore: false, hotspots: [], reach, targets, active: currentId }}
        onCell={(c) => { const b = arena.toBoard(c); if (b && canMove(b.x, b.y)) onMove(b.x, b.y); }}
        onActor={(id) => { if (targets.includes(id)) onTarget(id); }}>
        <div className="cs-world-tools"><CameraPicker /></div>
      </View3D>
    </div>
  );
}
