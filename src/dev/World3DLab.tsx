// Banco de pruebas visual (solo en desarrollo): /dev/3d?place=taberna&who=heroes&cam=third&q=high
import { useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import View3D from '../world3d/View3D';
import { PLACES } from '../world3d/places';
import { buildLayout, largestRegion, nearestFree } from '../world3d/layout';
import { HERO_LOOKS, NPC_LOOKS, monsterLook } from '../world3d/actors';
import type { ActorView, Stage } from '../world3d/stage';
import { useViewSettings, type CameraMode } from '../world3d/settings';
import type { Quality } from '../world3d/assets';

const MONSTERS = ['Kobold', 'Rata gigante', 'Necrófago', 'Lobo', 'Bandido', 'Armadura animada', 'Esqueleto', 'Gárgola'];

export function World3DLab() {
  const [q] = useSearchParams();
  const place = PLACES[q.get('place') ?? 'taberna'] ?? PLACES.taberna;
  const layout = useMemo(() => buildLayout(place), [place]);
  const stage = useRef<Stage | null>(null);
  useMemo(() => useViewSettings.setState({ camera: (q.get('cam') as CameraMode) ?? 'third', quality: (q.get('q') as Quality) ?? 'high', qualityFixed: true }), [q]);
  const actors = useMemo(() => {
    const who = q.get('who') ?? 'heroes', region = largestRegion(layout), taken = [layout.spawn];
    const list = who === 'heroes' ? Object.entries(HERO_LOOKS) : who === 'npcs' ? Object.entries(NPC_LOOKS) : MONSTERS.map((m) => [m, monsterLook(m)] as const);
    const dx = Math.sin(layout.facing), dz = Math.cos(layout.facing);
    const line = list.map(([name, look], i): ActorView => {
      const o = i - (list.length - 1) / 2, cell = nearestFree(layout, { x: Math.round(layout.spawn.x + dx * 4 + dz * o), y: Math.round(layout.spawn.y + dz * 4 - dx * o) }, taken, region);
      taken.push(cell);
      return { id: `x${name}`, name, look, cell, side: 'npc', pose: who === 'monsters' ? 'combat' : 'idle', facing: layout.facing + Math.PI };
    });
    return [{ id: 'yo', name: 'Lyra', look: HERO_LOOKS[q.get('me') ?? 'lyra'], cell: layout.spawn, side: 'hero' } as ActorView, ...(who === 'none' ? [] : line)];
  }, [q, layout]);
  return (
    <div style={{ height: '100dvh' }}>
      <View3D place={place} layout={layout} sceneId={place.id} joystick stageRef={{ get current() { return stage.current; }, set current(s) { stage.current = s; (window as unknown as { stage: Stage | null }).stage = s; } }}
        view={{ actors, focus: 'yo', explore: true, hotspots: [], reach: [], targets: [] }} />
    </div>
  );
}
