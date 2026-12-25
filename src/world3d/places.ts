// Lugares del mundo 3D. Cada escena de una aventura ocurre en uno de estos lugares:
// el mapa (salas, muebles, puertas) es el mismo formato que usa el mapa 2D, y el
// "clima" define luz, niebla y materiales. Las aventuras propias o creadas con IA
// también los usan: si no indican lugar, se deduce del texto.

import type { BattleMapDef, ModuleScene } from '../content/modules/types';
import { campanasValdehierro } from '../content/modules/campanas-valdehierro';
import { caminoAhorcados } from '../content/modules/camino-ahorcados';
import { torreAstronomo } from '../content/modules/torre-astronomo';

export type WallKind = 'brick' | 'rock' | 'wood' | 'plaster';
export type Particles = 'dust' | 'embers' | 'mist' | 'motes' | 'fireflies';

export interface Mood {
  /** Lugar cerrado: hay paredes y techo; solo se camina por las salas. */
  enclosed: boolean;
  wall: WallKind;
  wallHeight: number;
  sky: [top: string, horizon: string];
  fog: string;
  /** Metros a los que la niebla lo cubre todo. */
  fogFar: number;
  sun: { color: string; intensity: number; dir: [number, number, number] };
  ambient: { sky: string; ground: string; intensity: number };
  /** Color de antorchas y fuegos. */
  torch: string;
  /** Antorchas en las paredes (0 a 1). */
  torches: number;
  particles: Particles;
  /** Bosque alrededor (solo al aire libre). */
  forest?: number;
  stars?: boolean;
}

export interface Place { id: string; label: string; map: BattleMapDef; mood: Mood }

const dungeon: Mood = {
  enclosed: true, wall: 'brick', wallHeight: 3.6,
  sky: ['#05060a', '#0b0c12'], fog: '#0d0e13', fogFar: 34,
  sun: { color: '#8fa6d8', intensity: 0.35, dir: [4, 12, 3] },
  ambient: { sky: '#4a5575', ground: '#2a211b', intensity: 0.55 },
  torch: '#ff9a45', torches: 0.6, particles: 'dust',
};
const cave: Mood = { ...dungeon, wall: 'rock', wallHeight: 4.2, fog: '#120e0c', ambient: { sky: '#5b5160', ground: '#33251a', intensity: 0.5 }, torches: 0.35 };
const forge: Mood = { ...cave, wallHeight: 6, fog: '#1d0f08', torch: '#ff9148', ambient: { sky: '#8c7466', ground: '#5a2c16', intensity: 0.85 }, particles: 'embers' };
const tavern: Mood = {
  ...dungeon, wall: 'wood', wallHeight: 3.2, fog: '#1a110a', torch: '#ffb25e', torches: 0.7,
  ambient: { sky: '#8a6a4a', ground: '#3a2415', intensity: 0.7 }, particles: 'dust',
};
const dusk: Mood = {
  enclosed: false, wall: 'plaster', wallHeight: 3.2,
  sky: ['#1a2338', '#c9774a'], fog: '#5d4a4c', fogFar: 62,
  sun: { color: '#ffb57a', intensity: 3.6, dir: [-14, 7, -9] },
  ambient: { sky: '#8a93b8', ground: '#6a5646', intensity: 1.5 },
  torch: '#ffa650', torches: 0, particles: 'motes', forest: 1,
};
const night: Mood = {
  ...dusk, sky: ['#070b18', '#26344f'], fog: '#1b2536', fogFar: 48,
  sun: { color: '#9db8ee', intensity: 2, dir: [9, 14, -7] },
  ambient: { sky: '#6a80b0', ground: '#454845', intensity: 1.6 }, particles: 'fireflies', stars: true,
};
const overcast: Mood = {
  ...dusk, sky: ['#59697a', '#a9b0ae'], fog: '#8d9694', fogFar: 50,
  sun: { color: '#e9ecf0', intensity: 2.6, dir: [8, 14, 6] },
  ambient: { sky: '#aab6c2', ground: '#6b685a', intensity: 1.9 }, particles: 'mist', forest: 0.8,
};
const morning: Mood = {
  ...dusk, sky: ['#5f8fc4', '#f3dcb4'], fog: '#cdbfa6', fogFar: 85,
  sun: { color: '#ffe3b0', intensity: 4.6, dir: [12, 12, 8] },
  ambient: { sky: '#b4cbe6', ground: '#8a7a5c', intensity: 2 }, particles: 'motes', forest: 0.7,
};
const arcane: Mood = {
  ...dungeon, wallHeight: 4.6, fog: '#0a1226', torch: '#6fa4ff', torches: 0.4,
  ambient: { sky: '#4a68b0', ground: '#1f2338', intensity: 0.7 }, particles: 'motes',
};

const mapOf = (mod: { scenes: ModuleScene[] }, key: string): BattleMapDef => {
  const m = mod.scenes.find((s) => s.key === key)?.map;
  if (!m) throw new Error(`Falta el mapa de la escena ${key}`);
  return m;
};

const fundicion = mapOf(campanasValdehierro, 'el-que-tane');
const camara = mapOf(torreAstronomo, 'guardian');

const list: Place[] = [
  {
    id: 'valle', label: 'Camino del valle', mood: dusk,
    map: {
      name: 'Camino a Valdehierro', cols: 22, rows: 16, outside: 'grass',
      areas: [{ id: 'camino', x: 0, y: 7, w: 22, h: 2, floor: 'dirt' }],
      features: [
        { kind: 'house', x: 15, y: 2, w: 4, h: 3 }, { kind: 'house', x: 17, y: 11, w: 4, h: 3 },
        { kind: 'tower', x: 11, y: 1, w: 3, h: 3 }, { kind: 'house', x: 7, y: 1, w: 4, h: 3 },
        { kind: 'rock', x: 5, y: 11 }, { kind: 'rock', x: 9, y: 5 }, { kind: 'tree', x: 3, y: 3 }, { kind: 'tree', x: 5, y: 1 },
        { kind: 'tree', x: 2, y: 12 }, { kind: 'tree', x: 7, y: 13 }, { kind: 'tree', x: 11, y: 12 }, { kind: 'bush', x: 13, y: 10 },
        { kind: 'bush', x: 6, y: 9 }, { kind: 'wagon', x: 12, y: 10, w: 3, h: 2 }, { kind: 'barrel', x: 15, y: 6 }, { kind: 'crate', x: 16, y: 6 },
      ],
    },
  },
  {
    id: 'plaza', label: 'Plaza del pozo', mood: night,
    map: {
      name: 'Plaza de Valdehierro', cols: 20, rows: 16, outside: 'grass',
      areas: [{ id: 'plaza', x: 3, y: 4, w: 14, h: 9, floor: 'stone' }, { id: 'calle', x: 0, y: 7, w: 20, h: 3, floor: 'stone' }],
      features: [
        { kind: 'well', x: 9, y: 8 }, { kind: 'house', x: 3, y: 0, w: 4, h: 4 }, { kind: 'house', x: 13, y: 0, w: 4, h: 4 },
        { kind: 'tower', x: 8, y: 0, w: 4, h: 3 }, { kind: 'house', x: 3, y: 13, w: 4, h: 3 }, { kind: 'house', x: 13, y: 13, w: 4, h: 3 },
        { kind: 'barrel', x: 7, y: 4 }, { kind: 'crate', x: 12, y: 4 }, { kind: 'wagon', x: 13, y: 10, w: 3, h: 2 },
        { kind: 'fire', x: 5, y: 6 }, { kind: 'bush', x: 1, y: 5 }, { kind: 'tree', x: 1, y: 13 }, { kind: 'tree', x: 18, y: 2 },
      ],
    },
  },
  {
    id: 'plaza-dia', label: 'Plaza del pozo', mood: morning,
    map: {
      name: 'Plaza de Valdehierro', cols: 20, rows: 16, outside: 'grass',
      areas: [{ id: 'plaza', x: 3, y: 4, w: 14, h: 9, floor: 'stone' }, { id: 'calle', x: 0, y: 7, w: 20, h: 3, floor: 'stone' }],
      features: [
        { kind: 'well', x: 9, y: 8 }, { kind: 'house', x: 3, y: 0, w: 4, h: 4 }, { kind: 'house', x: 13, y: 0, w: 4, h: 4 },
        { kind: 'tower', x: 8, y: 0, w: 4, h: 3 }, { kind: 'house', x: 3, y: 13, w: 4, h: 3 }, { kind: 'house', x: 13, y: 13, w: 4, h: 3 },
        { kind: 'wagon', x: 12, y: 10, w: 3, h: 2 }, { kind: 'barrel', x: 7, y: 4 }, { kind: 'tree', x: 1, y: 13 }, { kind: 'tree', x: 18, y: 2 },
      ],
    },
  },
  { id: 'capilla', label: 'Capilla', mood: { ...dungeon, wall: 'plaster', wallHeight: 5, torches: 0.4 }, map: mapOf(campanasValdehierro, 'capilla') },
  {
    id: 'forja', label: 'Forja', mood: { ...tavern, wall: 'plaster', torch: '#ff8330', particles: 'embers' },
    map: {
      name: 'La forja de Dunia', cols: 13, rows: 10, outside: 'void',
      areas: [{ id: 'forja', label: 'Forja', x: 1, y: 1, w: 11, h: 8, floor: 'stone' }],
      features: [
        { kind: 'door', x: 1, y: 5 }, { kind: 'fire', x: 9, y: 2 }, { kind: 'anvil', x: 7, y: 4 }, { kind: 'barrel', x: 11, y: 5 },
        { kind: 'barrel', x: 11, y: 6 }, { kind: 'crate', x: 2, y: 1 }, { kind: 'table', x: 4, y: 8, w: 3, h: 1 }, { kind: 'crate', x: 10, y: 8 }, { kind: 'bookshelf', x: 4, y: 1, w: 2, h: 1 },
      ],
    },
  },
  { id: 'taberna', label: 'Taberna', mood: tavern, map: mapOf(campanasValdehierro, 'medianoche') },
  {
    id: 'campanario', label: 'Campanario', mood: { ...dungeon, sun: { color: '#a9c0f0', intensity: 1.2, dir: [5, 10, 2] }, torches: 0.3 },
    map: {
      name: 'Campanario', cols: 10, rows: 10, outside: 'void',
      areas: [{ id: 'torre', label: 'Campanario', x: 1, y: 1, w: 8, h: 8, floor: 'wood' }],
      features: [
        { kind: 'bell', x: 4, y: 4, w: 2, h: 2 }, { kind: 'stairs', x: 1, y: 7, w: 2, h: 1 }, { kind: 'crate', x: 8, y: 1 }, { kind: 'barrel', x: 7, y: 1 },
        { kind: 'table', x: 1, y: 2, w: 1, h: 1 }, { kind: 'rubble', x: 7, y: 7 },
      ],
    },
  },
  { id: 'cripta', label: 'Cripta inundada', mood: { ...dungeon, fog: '#0b1418', ambient: { sky: '#46687a', ground: '#1c2a2c', intensity: 0.55 }, particles: 'mist' }, map: mapOf(campanasValdehierro, 'cripta') },
  { id: 'mina', label: 'Túneles de la mina', mood: cave, map: mapOf(campanasValdehierro, 'tuneles') },
  {
    id: 'celda', label: 'Galería de la mina', mood: cave,
    map: {
      name: 'Galería de prisioneros', cols: 13, rows: 9, outside: 'cave',
      areas: [{ id: 'galeria', x: 1, y: 2, w: 11, h: 5, floor: 'dirt' }, { id: 'nicho', x: 4, y: 1, w: 4, h: 1, floor: 'dirt' }],
      features: [{ kind: 'crate', x: 9, y: 2 }, { kind: 'barrel', x: 10, y: 2 }, { kind: 'chest', x: 8, y: 6 }, { kind: 'fire', x: 6, y: 4 }, { kind: 'rubble', x: 2, y: 2 }, { kind: 'rock', x: 11, y: 6 }],
    },
  },
  {
    id: 'santuario', label: 'Santuario kobold', mood: { ...cave, torches: 0.6 },
    map: {
      name: 'Santuario de Ssnik', cols: 15, rows: 12, outside: 'cave',
      areas: [{ id: 'sala', x: 2, y: 2, w: 11, h: 8, floor: 'cave' }, { id: 'acceso', x: 0, y: 5, w: 2, h: 2, floor: 'dirt' }],
      features: [{ kind: 'altar', x: 11, y: 5, w: 1, h: 2 }, { kind: 'fire', x: 9, y: 3 }, { kind: 'fire', x: 9, y: 8 }, { kind: 'bell', x: 6, y: 2 }, { kind: 'crate', x: 4, y: 2 }, { kind: 'barrel', x: 5, y: 9 }, { kind: 'rock', x: 3, y: 9 }, { kind: 'chest', x: 11, y: 8 }],
    },
  },
  { id: 'fundicion', label: 'La fundición', mood: forge, map: fundicion },
  {
    id: 'camino', label: 'Bifurcación del camino', mood: overcast,
    map: {
      name: 'La bifurcación', cols: 20, rows: 16, outside: 'grass',
      areas: [{ id: 'c1', x: 0, y: 7, w: 12, h: 2, floor: 'dirt' }, { id: 'c2', x: 11, y: 2, w: 9, h: 2, floor: 'dirt' }, { id: 'c3', x: 11, y: 12, w: 9, h: 2, floor: 'dirt' }, { id: 'c4', x: 11, y: 4, w: 2, h: 8, floor: 'dirt' }],
      features: [{ kind: 'rock', x: 14, y: 7 }, { kind: 'wagon', x: 4, y: 5, w: 3, h: 2 }, { kind: 'bush', x: 8, y: 5 }, { kind: 'bush', x: 15, y: 5 }, { kind: 'rock', x: 3, y: 11 }, { kind: 'tree', x: 17, y: 9 }, { kind: 'tree', x: 16, y: 15 }, { kind: 'tree', x: 14, y: 15 }, { kind: 'tree', x: 18, y: 6 }, { kind: 'bush', x: 9, y: 11 }],
    },
  },
  { id: 'paramo', label: 'Páramo', mood: overcast, map: mapOf(caminoAhorcados, 'lobos') },
  {
    id: 'posta', label: 'Posta abandonada', mood: { ...tavern, wall: 'plaster', torches: 0.25, sun: { color: '#8fa6d8', intensity: 0.8, dir: [4, 10, 3] } },
    map: {
      name: 'La posta abandonada', cols: 14, rows: 10, outside: 'void',
      areas: [{ id: 'posta', label: 'Posta', x: 1, y: 1, w: 12, h: 8, floor: 'wood' }],
      features: [{ kind: 'door', x: 1, y: 5 }, { kind: 'fire', x: 7, y: 2 }, { kind: 'bed', x: 11, y: 1, w: 1, h: 2 }, { kind: 'bed', x: 9, y: 1, w: 1, h: 2 }, { kind: 'table', x: 5, y: 6, w: 2, h: 1 }, { kind: 'rubble', x: 2, y: 1 }, { kind: 'crate', x: 11, y: 7 }, { kind: 'barrel', x: 12, y: 7 }],
    },
  },
  {
    id: 'bosque', label: 'Bosque de los Ahorcados', mood: { ...overcast, sky: ['#2f3b42', '#6f7a70'], fog: '#4b5650', fogFar: 34, sun: { color: '#c7d3c8', intensity: 1.1, dir: [6, 14, 4] }, forest: 1.6 },
    map: {
      name: 'Bosque de los Ahorcados', cols: 22, rows: 14, outside: 'grass',
      areas: [{ id: 'sendero', x: 0, y: 6, w: 22, h: 2, floor: 'dirt' }],
      features: [
        { kind: 'tree', x: 3, y: 3 }, { kind: 'tree', x: 6, y: 4 }, { kind: 'tree', x: 10, y: 3 }, { kind: 'tree', x: 14, y: 4 }, { kind: 'tree', x: 18, y: 3 },
        { kind: 'tree', x: 4, y: 10 }, { kind: 'tree', x: 8, y: 9 }, { kind: 'tree', x: 12, y: 10 }, { kind: 'tree', x: 16, y: 9 }, { kind: 'tree', x: 20, y: 10 },
        { kind: 'scarecrow', x: 6, y: 5 }, { kind: 'scarecrow', x: 11, y: 5 }, { kind: 'scarecrow', x: 15, y: 8 }, { kind: 'scarecrow', x: 9, y: 8 },
        { kind: 'bush', x: 2, y: 8 }, { kind: 'bush', x: 13, y: 8 }, { kind: 'rock', x: 17, y: 5 }, { kind: 'bush', x: 19, y: 8 },
      ],
    },
  },
  { id: 'vado', label: 'Vado del río', mood: overcast, map: mapOf(caminoAhorcados, 'vado') },
  { id: 'campamento', label: 'Campamento', mood: { ...night, forest: 1 }, map: mapOf(caminoAhorcados, 'duelo') },
  {
    id: 'ciudad', label: 'Puertas de la ciudad', mood: { ...overcast, forest: 0.4 },
    map: {
      name: 'Fuenteclara', cols: 22, rows: 16, outside: 'grass',
      areas: [{ id: 'calle', x: 0, y: 6, w: 22, h: 4, floor: 'stone' }, { id: 'plaza', x: 10, y: 3, w: 9, h: 10, floor: 'stone' }],
      features: [
        { kind: 'house', x: 5, y: 2, w: 4, h: 4 }, { kind: 'house', x: 5, y: 10, w: 4, h: 4 }, { kind: 'house', x: 10, y: 0, w: 4, h: 3 }, { kind: 'house', x: 15, y: 0, w: 4, h: 3 },
        { kind: 'house', x: 10, y: 13, w: 4, h: 3 }, { kind: 'house', x: 15, y: 13, w: 4, h: 3 }, { kind: 'tower', x: 1, y: 2, w: 3, h: 3 }, { kind: 'tower', x: 1, y: 11, w: 3, h: 3 },
        { kind: 'well', x: 14, y: 5 }, { kind: 'wagon', x: 11, y: 9, w: 3, h: 2 }, { kind: 'barrel', x: 18, y: 4 }, { kind: 'crate', x: 18, y: 11 }, { kind: 'fire', x: 17, y: 5 },
      ],
    },
  },
  {
    id: 'colina', label: 'Al pie de la torre', mood: { ...night, forest: 0.25, sky: ['#060b1e', '#23407a'], fog: '#16233f' },
    map: {
      name: 'Cerro de Oriel', cols: 20, rows: 16, outside: 'grass',
      areas: [{ id: 'senda', x: 0, y: 7, w: 13, h: 2, floor: 'dirt' }],
      features: [{ kind: 'tower', x: 13, y: 5, w: 6, h: 6 }, { kind: 'rock', x: 8, y: 4 }, { kind: 'rock', x: 9, y: 12 }, { kind: 'rubble', x: 12, y: 4 }, { kind: 'rubble', x: 12, y: 11 }, { kind: 'bush', x: 4, y: 11 }, { kind: 'crystal', x: 10, y: 5 }, { kind: 'rock', x: 3, y: 3 }],
    },
  },
  { id: 'vestibulo', label: 'Vestíbulo de la torre', mood: arcane, map: mapOf(torreAstronomo, 'vestibulo') },
  {
    id: 'biblioteca', label: 'Biblioteca', mood: { ...arcane, torch: '#ffb970', torches: 0.6 },
    map: {
      name: 'Biblioteca de las constelaciones', cols: 14, rows: 12, outside: 'void',
      areas: [{ id: 'bib', label: 'Biblioteca', x: 1, y: 1, w: 12, h: 10, floor: 'wood' }],
      features: [
        { kind: 'bookshelf', x: 2, y: 1, w: 2, h: 1 }, { kind: 'bookshelf', x: 5, y: 1, w: 2, h: 1 }, { kind: 'bookshelf', x: 8, y: 1, w: 2, h: 1 }, { kind: 'bookshelf', x: 1, y: 3, w: 1, h: 2 }, { kind: 'bookshelf', x: 1, y: 7, w: 1, h: 2 },
        { kind: 'bookshelf', x: 5, y: 10, w: 2, h: 1 }, { kind: 'bookshelf', x: 8, y: 10, w: 2, h: 1 }, { kind: 'table', x: 6, y: 5, w: 2, h: 1 }, { kind: 'door', x: 12, y: 5 }, { kind: 'telescope', x: 10, y: 2 }, { kind: 'table', x: 9, y: 8, w: 2, h: 1 },
      ],
    },
  },
  { id: 'taller', label: 'Taller de los aprendices', mood: arcane, map: mapOf(torreAstronomo, 'aprendices') },
  {
    id: 'observatorio', label: 'Observatorio en ruinas', mood: { ...arcane, sun: { color: '#a9c4ff', intensity: 1.5, dir: [6, 12, 4] }, stars: true, sky: ['#060b1e', '#2b4f94'], torches: 0.15 },
    map: {
      name: 'Observatorio', cols: 13, rows: 13, outside: 'void',
      areas: [{ id: 'obs', label: 'Observatorio', x: 1, y: 1, w: 11, h: 11, floor: 'tile' }],
      features: [{ kind: 'telescope', x: 6, y: 5, w: 2, h: 2 }, { kind: 'rubble', x: 3, y: 3 }, { kind: 'rubble', x: 9, y: 8 }, { kind: 'rubble', x: 8, y: 2 }, { kind: 'bookshelf', x: 1, y: 8, w: 1, h: 2 }, { kind: 'table', x: 3, y: 10, w: 2, h: 1 }, { kind: 'stairs', x: 10, y: 10, w: 2, h: 2 }],
    },
  },
  {
    id: 'camara', label: 'Cámara de la Lágrima', mood: { ...arcane, wallHeight: 6 },
    map: { ...camara, features: camara.features.map((f) => (f.kind === 'altar' ? { ...f, kind: 'crystal' as const } : f)) },
  },
];

export const PLACES: Record<string, Place> = Object.fromEntries(list.map((p) => [p.id, p]));

/** Lugares que puede elegir quien crea una aventura (y la IA). */
export const PLACE_OPTIONS = list.filter((p) => p.id !== 'plaza-dia').map((p) => ({ id: p.id, label: p.label }));

const BY_SCENE: Record<string, string> = {
  'campanas-valdehierro/llegada': 'valle', 'campanas-valdehierro/plaza': 'plaza', 'campanas-valdehierro/capilla': 'capilla',
  'campanas-valdehierro/forja': 'forja', 'campanas-valdehierro/medianoche': 'taberna', 'campanas-valdehierro/campanario': 'campanario',
  'campanas-valdehierro/bajo-altar': 'cripta', 'campanas-valdehierro/cripta': 'cripta', 'campanas-valdehierro/despertar': 'celda',
  'campanas-valdehierro/tuneles': 'mina', 'campanas-valdehierro/santuario': 'santuario', 'campanas-valdehierro/campana-huesos': 'fundicion',
  'campanas-valdehierro/el-que-tane': 'fundicion', 'campanas-valdehierro/silencio': 'forja', 'campanas-valdehierro/campanas-callan': 'plaza-dia',
  'camino-ahorcados/encargo': 'taberna', 'camino-ahorcados/ruta': 'camino', 'camino-ahorcados/lobos': 'paramo', 'camino-ahorcados/posta': 'posta',
  'camino-ahorcados/bosque': 'bosque', 'camino-ahorcados/vado': 'vado', 'camino-ahorcados/interrogatorio': 'vado', 'camino-ahorcados/prisioneros': 'campamento',
  'camino-ahorcados/campamento': 'campamento', 'camino-ahorcados/duelo': 'campamento', 'camino-ahorcados/pacto': 'campamento', 'camino-ahorcados/puertas': 'ciudad',
  'camino-ahorcados/medicina-perdida': 'bosque', 'camino-ahorcados/fuenteclara': 'ciudad', 'camino-ahorcados/nuevo-comienzo': 'ciudad',
  'torre-astronomo/estrella': 'colina', 'torre-astronomo/pie-torre': 'colina', 'torre-astronomo/vestibulo': 'vestibulo', 'torre-astronomo/biblioteca': 'biblioteca',
  'torre-astronomo/aprendices': 'taller', 'torre-astronomo/observatorio': 'observatorio', 'torre-astronomo/camara': 'camara', 'torre-astronomo/guardian': 'camara',
  'torre-astronomo/codicia': 'camara', 'torre-astronomo/ver-sin-ojos': 'camara', 'torre-astronomo/torre-apaga': 'colina', 'torre-astronomo/polvo': 'colina',
};

// Orden: de lo más específico a lo más general. Gana la primera que aparece.
const HINTS: [RegExp, string][] = [
  [/cripta|tumba|catacumba|mausoleo|sepulcro/i, 'cripta'], [/fundici|lava|volc|horno/i, 'fundicion'], [/capilla|templo|iglesia|santuario sagrado|catedral/i, 'capilla'],
  [/campanario/i, 'campanario'], [/forja|herrer/i, 'forja'], [/biblioteca|archivo|scriptorium/i, 'biblioteca'], [/observatorio|astr[oó]n/i, 'observatorio'],
  [/taller|laboratorio/i, 'taller'], [/mazmorra|celda|prisi[oó]n|calabozo/i, 'celda'], [/mina|t[uú]nel|cueva|caverna|gruta/i, 'mina'], [/taberna|posada|mes[oó]n|cocina/i, 'taberna'],
  [/campamento|hoguera|tienda de campa/i, 'campamento'], [/r[ií]o|vado|puente|orilla|pantano/i, 'vado'], [/bosque|arboleda|selva/i, 'bosque'],
  [/p[aá]ramo|llanura|pradera|desierto/i, 'paramo'], [/plaza|mercado|aldea|pueblo/i, 'plaza'], [/ciudad|puerto|muralla|puertas/i, 'ciudad'], [/torre|castillo|palacio|sal[oó]n/i, 'vestibulo'],
  [/camino|sendero|ruta|viaje|encrucijada/i, 'camino'], [/colina|cerro|monta/i, 'colina'],
];

/** Lugar de una escena: el definido, el de la tabla de la saga, o el que sugiere su texto. */
export function placeFor(moduleSlug: string | undefined, scene: Pick<ModuleScene, 'key' | 'title' | 'readAloud' | 'type'> & { place?: string }): Place {
  if (scene.place && PLACES[scene.place]) return PLACES[scene.place];
  const known = BY_SCENE[`${moduleSlug}/${scene.key}`];
  if (known) return PLACES[known];
  const hit = HINTS.find(([re]) => re.test(scene.title)) ?? HINTS.find(([re]) => re.test(scene.readAloud));
  return PLACES[hit?.[1] ?? (scene.type === 'combate' ? 'mina' : 'camino')];
}
