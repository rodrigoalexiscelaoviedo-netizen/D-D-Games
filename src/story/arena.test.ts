import { describe, expect, it } from 'vitest';
import { ARENA_H, ARENA_W, arenaFor } from '../world3d/arena';
import { buildLayout, idx, walkable } from '../world3d/layout';
import { PLACES } from '../world3d/places';

describe('tablero en línea dentro del lugar 3D', () => {
  for (const p of Object.values(PLACES)) it(`${p.id}: hay lugar para pelear`, () => {
    const l = buildLayout(p), a = arenaFor(l);
    let free = 0;
    for (let y = 0; y < ARENA_H; y++) for (let x = 0; x < ARENA_W; x++) {
      const c = { x: a.origin.x + x, y: a.origin.y + y };
      if (walkable(l, c)) { free++; expect(a.toPlace(x, y)).toEqual(c); expect(a.toBoard(c)).toEqual({ x, y }); }
      expect(walkable(l, a.toPlace(x, y))).toBe(true);
    }
    expect(free, `libres ${free}/48`).toBeGreaterThanOrEqual(34);
    // Los dos bandos empiezan en columnas opuestas y nadie pisa a nadie.
    const taken: { x: number; y: number }[] = [];
    for (const x of [0, 7]) for (let y = 0; y < 6; y++) { const c = a.toPlace(x, y, taken); expect(taken.some((t) => idx(l, t) === idx(l, c))).toBe(false); taken.push(c); }
  });
});
