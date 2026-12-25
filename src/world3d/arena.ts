// Une el tablero de 8 × 6 de los combates en línea con el lugar en 3D de la escena.

import { type Cell, type Layout, idx, largestRegion, nearestFree, walkable } from './layout';

export const ARENA_W = 8;
export const ARENA_H = 6;

export interface Arena {
  /** Casilla del lugar donde cae la esquina del tablero. */
  origin: Cell;
  /** Del tablero al lugar. Si la casilla está ocupada por un mueble o una pared, usa la libre más cercana. */
  toPlace(x: number, y: number, taken?: Cell[]): Cell;
  /** Del lugar al tablero; null si quedó afuera. */
  toBoard(c: Cell): Cell | null;
}

/** La zona de 8 × 6 más despejada del lugar, lo más centrada posible. */
export function arenaFor(l: Layout): Arena {
  const region = largestRegion(l), open = new Set(region.map((c) => idx(l, c)));
  let origin: Cell = { x: 0, y: 0 }, best = -Infinity;
  for (let oy = Math.min(0, l.rows - ARENA_H); oy <= Math.max(0, l.rows - ARENA_H); oy++) for (let ox = Math.min(0, l.cols - ARENA_W); ox <= Math.max(0, l.cols - ARENA_W); ox++) {
    let free = 0;
    for (let y = 0; y < ARENA_H; y++) for (let x = 0; x < ARENA_W; x++) {
      const c = { x: ox + x, y: oy + y };
      if (walkable(l, c) && open.has(idx(l, c))) free++;
    }
    const off = Math.hypot(ox + ARENA_W / 2 - l.cols / 2, oy + ARENA_H / 2 - l.rows / 2);
    if (free - off * 0.35 > best) { best = free - off * 0.35; origin = { x: ox, y: oy }; }
  }
  return {
    origin,
    toPlace: (x, y, taken = []) => {
      const c = { x: origin.x + x, y: origin.y + y };
      const busy = taken.some((t) => t.x === c.x && t.y === c.y);
      return walkable(l, c) && open.has(idx(l, c)) && !busy ? c : nearestFree(l, c, taken, region);
    },
    toBoard: (c) => {
      const x = c.x - origin.x, y = c.y - origin.y;
      return x >= 0 && y >= 0 && x < ARENA_W && y < ARENA_H ? { x, y } : null;
    },
  };
}
