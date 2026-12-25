// Geometría de juego de un lugar: qué casillas existen, cuáles se pueden pisar,
// dónde van los puntos de interés y cómo se llega. Funciones puras (sin Three.js).

import type { BattleMapDef, FeatureKind, FloorKind, MapFeature, ModuleScene } from '../content/modules/types';
import type { Place } from './places';

/** Lado de una casilla en metros (5 pies). */
export const CELL = 1.5;

export interface Cell { x: number; y: number }
export interface Vec2 { x: number; z: number }

export interface Layout {
  cols: number;
  rows: number;
  enclosed: boolean;
  /** Tipo de suelo por casilla; null = no existe (pared o vacío). */
  floor: (FloorKind | null)[];
  blocked: boolean[];
  spawn: Cell;
  /** Hacia dónde mira el grupo al llegar (radianes). */
  facing: number;
}

/** Elementos que no bloquean el paso. */
const PASSABLE: ReadonlySet<FeatureKind> = new Set(['door', 'stairs', 'web', 'rubble', 'scarecrow', 'bush']);

export const idx = (l: Pick<Layout, 'cols'>, c: Cell) => c.y * l.cols + c.x;
export const inside = (l: Pick<Layout, 'cols' | 'rows'>, c: Cell) => c.x >= 0 && c.y >= 0 && c.x < l.cols && c.y < l.rows;
export const walkable = (l: Layout, c: Cell) => inside(l, c) && l.floor[idx(l, c)] !== null && !l.blocked[idx(l, c)];
export const toWorld = (c: Cell): Vec2 => ({ x: (c.x + 0.5) * CELL, z: (c.y + 0.5) * CELL });
export const toCell = (v: Vec2): Cell => ({ x: Math.floor(v.x / CELL), y: Math.floor(v.z / CELL) });
export const cellDistance = (a: Cell, b: Cell) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const covers = (f: MapFeature, x: number, y: number) => x >= f.x && x < f.x + (f.w ?? 1) && y >= f.y && y < f.y + (f.h ?? 1);

export function buildLayout(place: Place): Layout {
  const map: BattleMapDef = place.map;
  const { cols, rows } = map;
  const enclosed = place.mood.enclosed;
  const floor: Layout['floor'] = Array(cols * rows).fill(null);
  const blocked: boolean[] = Array(cols * rows).fill(false);
  const open = !enclosed && map.outside !== 'void' ? (map.outside as FloorKind) : null;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    floor[i] = open;
    for (const a of map.areas) if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) floor[i] = a.floor ?? 'stone';
    blocked[i] = map.features.some((f) => !PASSABLE.has(f.kind) && covers(f, x, y));
  }
  const l: Layout = { cols, rows, enclosed, floor, blocked, spawn: { x: 0, y: 0 }, facing: 0 };

  // Entrada: junto a una puerta o escalera si hay; si no, el borde izquierdo.
  const target = { x: cols / 2, y: rows / 2 };
  const entries = map.features.filter((f) => f.kind === 'door' || f.kind === 'stairs');
  // Una puerta entre dos salas no es la entrada del lugar.
  const go = (e: MapFeature, dx: number, dy: number) => walkable(l, { x: e.x + dx, y: e.y + dy });
  const between = (e: MapFeature) => (go(e, 1, 0) && go(e, -1, 0) && !(go(e, 0, 1) && go(e, 0, -1))) || (go(e, 0, 1) && go(e, 0, -1) && !(go(e, 1, 0) && go(e, -1, 0)));
  const outer = entries.filter((e) => !between(e));
  if (outer.length) entries.splice(0, entries.length, ...outer);
  const score = (c: Cell) => (entries.length ? Math.min(...entries.map((e, i) => cellDistance(c, { x: e.x, y: e.y }) + i * 0.4)) : c.x) + Math.abs(c.y - rows / 2) * 0.1;
  let best = Infinity;
  const main = largestRegion(l);
  for (const c of main) { const s = score(c); if (s < best) { best = s; l.spawn = c; } }
  // En un interior se empieza ya adentro, con lugar detrás para el grupo y la cámara.
  if (enclosed) {
    const door = l.spawn, tx = target.x - door.x, ty = target.y - door.y, td = Math.hypot(tx, ty) || 1;
    const room = (c: Cell) => { let n = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (walkable(l, { x: c.x + x, y: c.y + y })) n++; return n; };
    let top = -Infinity;
    for (const c of main) {
      const along = ((c.x - door.x) * tx + (c.y - door.y) * ty) / td;
      if (cellDistance(c, door) > 4 || along > td * 0.6) continue;
      const s = room(c) * 0.9 + Math.min(along, 2) - Math.abs((c.x - door.x) * ty - (c.y - door.y) * tx) / td * 0.4;
      if (s > top) { top = s; l.spawn = c; }
    }
  }
  l.facing = Math.atan2(target.x - l.spawn.x, target.y - l.spawn.y);
  return l;
}

const DIRS: Cell[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }, { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }];

const step = (l: Layout, c: Cell, d: Cell, free: (c: Cell) => boolean): Cell | null => {
  const n = { x: c.x + d.x, y: c.y + d.y };
  if (!walkable(l, n) || !free(n)) return null;
  // En diagonal no se atraviesan esquinas.
  if (d.x && d.y && (!walkable(l, { x: c.x + d.x, y: c.y }) || !walkable(l, { x: c.x, y: c.y + d.y }))) return null;
  return n;
};

/** Zona conectada más grande: donde se juega. */
export function largestRegion(l: Layout): Cell[] {
  const seen = new Set<number>();
  let best: Cell[] = [];
  for (let y = 0; y < l.rows; y++) for (let x = 0; x < l.cols; x++) {
    const start = { x, y };
    if (!walkable(l, start) || seen.has(idx(l, start))) continue;
    const region = [start];
    seen.add(idx(l, start));
    for (let i = 0; i < region.length; i++) for (const d of DIRS) {
      const n = step(l, region[i], d, () => true);
      if (n && !seen.has(idx(l, n))) { seen.add(idx(l, n)); region.push(n); }
    }
    if (region.length > best.length) best = region;
  }
  return best;
}

/** Casillas alcanzables con su costo (movimiento en casillas, diagonal = 1). */
export function reachable(l: Layout, from: Cell, max: number, occupied: Cell[] = []): Map<number, number> {
  const taken = new Set(occupied.map((c) => idx(l, c)));
  const cost = new Map<number, number>([[idx(l, from), 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    const k = cost.get(idx(l, c))!;
    if (k >= max) continue;
    for (const d of DIRS) {
      const n = step(l, c, d, (q) => !taken.has(idx(l, q)));
      if (n && !cost.has(idx(l, n))) { cost.set(idx(l, n), k + 1); queue.push(n); }
    }
  }
  return cost;
}

/** Camino más corto (sin incluir la casilla inicial); vacío si no hay. */
export function findPath(l: Layout, from: Cell, to: Cell, occupied: Cell[] = []): Cell[] {
  const taken = new Set(occupied.map((c) => idx(l, c)));
  const prev = new Map<number, Cell | null>([[idx(l, from), null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (c.x === to.x && c.y === to.y) {
      const path: Cell[] = [];
      for (let p: Cell | null | undefined = c; p && !(p.x === from.x && p.y === from.y); p = prev.get(idx(l, p))) path.push(p);
      return path.reverse();
    }
    for (const d of DIRS) {
      const n = step(l, c, d, (q) => !taken.has(idx(l, q)) || (q.x === to.x && q.y === to.y));
      if (n && !prev.has(idx(l, n))) { prev.set(idx(l, n), c); queue.push(n); }
    }
  }
  return [];
}

/** Casilla libre más cercana a la pedida. */
export function nearestFree(l: Layout, want: Cell, taken: Cell[], region = largestRegion(l)): Cell {
  let best = l.spawn;
  let bd = Infinity;
  for (const c of region) {
    if (taken.some((t) => t.x === c.x && t.y === c.y)) continue;
    const d = Math.hypot(c.x - want.x, c.y - want.y);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

export type HotspotKind = 'npc' | 'check' | 'handout' | 'treasure' | 'exit';
export interface Hotspot { id: string; kind: HotspotKind; index: number; cell: Cell; label: string }

/** Reparte personajes, pistas, documentos, tesoros y salidas por el lugar, siempre igual para la misma escena. */
export function placeHotspots(l: Layout, scene: Pick<ModuleScene, 'npcs' | 'checks' | 'handouts' | 'treasure' | 'type' | 'options'>, exits: { index: number; label: string }[]): Hotspot[] {
  const region = largestRegion(l);
  const taken: Cell[] = [l.spawn];
  const out: Hotspot[] = [];
  const far = (c: Cell) => cellDistance(c, l.spawn);
  const maxFar = Math.max(1, ...region.map(far));
  const add = (kind: HotspotKind, index: number, label: string, score: (c: Cell) => number) => {
    let best: Cell | null = null;
    let bs = -Infinity;
    for (const c of region) {
      const gap = Math.min(...taken.map((t) => cellDistance(t, c)));
      if (gap < 2) continue;
      const s = score(c) + Math.min(gap, 4) * 0.35;
      if (s > bs) { bs = s; best = c; }
    }
    const cell = best ?? nearestFree(l, l.spawn, taken, region);
    taken.push(cell);
    out.push({ id: `${kind}:${index}`, kind, index, cell, label });
  };
  const edge = (c: Cell) => DIRS.slice(0, 4).filter((d) => !walkable(l, { x: c.x + d.x, y: c.y + d.y })).length;
  // Lo que hay para hacer queda delante de quien llega, no a su espalda.
  const ahead = (c: Cell) => { const x = c.x - l.spawn.x, y = c.y - l.spawn.y, d = Math.hypot(x, y) || 1; return ((x * Math.sin(l.facing) + y * Math.cos(l.facing)) / d) * 1.6; };
  const at = (ratio: number) => (c: Cell) => -Math.abs(far(c) / maxFar - ratio) * 6 + ahead(c);

  exits.forEach((e, i) => {
    const angle = exits.length > 1 ? (i / (exits.length - 1)) * (l.rows - 1) : l.rows / 2;
    add('exit', e.index, e.label, (c) => (far(c) / maxFar) * 5 + Math.min(edge(c), 1) * 1.2 - Math.abs(c.y - angle) * 0.35);
  });
  (scene.npcs ?? []).forEach((n, i) => add('npc', i, n.name, at(0.42)));
  if (scene.type !== 'combate') {
    (scene.checks ?? []).forEach((c, i) => add('check', i, c.skill, (q) => at(0.3 + (i % 3) * 0.2)(q) + edge(q) * 0.5));
    (scene.handouts ?? []).forEach((h, i) => add('handout', i, h.title, (q) => at(0.55)(q) + edge(q) * 0.6));
    if (scene.treasure?.length) add('treasure', 0, 'Tesoro', (q) => at(0.7)(q) + edge(q) * 0.8);
  }
  return out;
}

/** Dónde se paran al llegar los que acompañan: casillas libres detrás de quien guía. */
export function partyCells(l: Layout, n: number): Cell[] {
  const out: Cell[] = [l.spawn], region = largestRegion(l), bx = -Math.sin(l.facing), by = -Math.cos(l.facing);
  while (out.length < n) {
    let best: Cell | null = null, bs = Infinity;
    for (const c of region) {
      if (out.some((o) => o.x === c.x && o.y === c.y)) continue;
      const x = c.x - l.spawn.x, y = c.y - l.spawn.y, s = Math.hypot(x, y) - ((x * bx + y * by) / (Math.hypot(x, y) || 1)) * 0.9;
      if (s < bs) { bs = s; best = c; }
    }
    out.push(best ?? l.spawn);
  }
  return out;
}
