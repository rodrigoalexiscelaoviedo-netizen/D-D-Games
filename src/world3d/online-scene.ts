// Une las escenas guardadas en la base (partidas en línea) con los lugares en 3D.

import type { Scene } from '../lib/adventure-types';
import type { AdventureModule, ModuleScene } from '../content/modules/types';
import { type Layout, buildLayout } from './layout';
import { type Place, placeFor } from './places';

const layouts = new Map<string, Layout>();

/** Una escena escrita por el director no tiene pistas ni personajes, pero sí un lugar que se deduce de su texto. */
export function sceneForWorld(scene: Scene, moduleScene?: ModuleScene): ModuleScene {
  return moduleScene ?? ({ key: scene.id, order: scene.scene_order, type: scene.scene_type, title: scene.title || `Escena ${scene.scene_order}`, readAloud: scene.player_text ?? '', dmText: '', options: [] } as unknown as ModuleScene);
}

export function placeForScene(module: AdventureModule | undefined, scene: ModuleScene): { place: Place; layout: Layout } {
  const place = placeFor(module?.slug, scene);
  let layout = layouts.get(place.id);
  if (!layout) { layout = buildLayout(place); layouts.set(place.id, layout); }
  return { place, layout };
}
