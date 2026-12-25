// Mapa del combate (sql/015). Cuadrícula de 8 × 6. Distancia en casillas, diagonal = 1 (como en 5e).
export const BOARD_W = 8;
export const BOARD_H = 6;
export const MOVE_SPEED = 6; // casillas por turno
export const MELEE_REACH = 1; // cuerpo a cuerpo: estar al lado

export type Pos = { id?: string; pos_x?: number | null; pos_y?: number | null };
export type Piece = Pos & { hp_current?: number; status?: string | null };

export const distance = (a: Pos, b: Pos): number =>
  a.pos_x == null || a.pos_y == null || b.pos_x == null || b.pos_y == null
    ? 99
    : Math.max(Math.abs(a.pos_x - b.pos_x), Math.abs(a.pos_y - b.pos_y));

export const occupiedAt = (list: Piece[], x: number, y: number, exceptId?: string) =>
  list.some((p) => p.id !== exceptId && p.pos_x === x && p.pos_y === y && ((p.hp_current ?? 0) > 0 || /^dying:/.test(p.status ?? '')));

const inBoard = (x: number, y: number) => x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H;

// Da hasta MOVE_SPEED pasos hacia el objetivo, sin pisar a nadie, hasta quedar al alcance.
export const stepToward = (from: Pos & { id: string }, to: Pos, all: Piece[]): { x: number; y: number } => {
  let x = from.pos_x ?? 0;
  let y = from.pos_y ?? 0;
  for (let s = 0; s < MOVE_SPEED && distance({ pos_x: x, pos_y: y }, to) > MELEE_REACH; s++) {
    const dx = Math.sign((to.pos_x ?? 0) - x);
    const dy = Math.sign((to.pos_y ?? 0) - y);
    const options: Array<[number, number]> = [[x + dx, y + dy], [x + dx, y], [x, y + dy]];
    const next = options.find(([cx, cy]) =>
      (cx !== x || cy !== y) && inBoard(cx, cy) && !occupiedAt(all, cx, cy, from.id) && !(cx === to.pos_x && cy === to.pos_y));
    if (!next) break;
    [x, y] = next;
  }
  return { x, y };
};

/**
 * A quién ataca un enemigo: a alguien que ya tiene al lado; si no, a alguien a quien llega este turno;
 * si no, va hacia el más cercano. Prefiere a los que siguen de pie. Entre iguales, al azar.
 */
export function chooseTarget<T extends Piece>(me: Pos & { id: string }, foes: T[], all: Piece[]): T | undefined {
  const standing = foes.filter((f) => (f.hp_current ?? 0) > 0);
  const pool = standing.length ? standing : foes;
  const pick = (list: T[]) => list[Math.floor(Math.random() * list.length)];
  const beside = pool.filter((f) => distance(me, f) <= MELEE_REACH);
  if (beside.length) return pick(beside);
  const near = pool.filter((f) => { const to = stepToward(me, f, all); return distance({ pos_x: to.x, pos_y: to.y }, f) <= MELEE_REACH; });
  if (near.length) return pick(near);
  const min = Math.min(...pool.map((f) => distance(me, f)));
  return pick(pool.filter((f) => distance(me, f) === min));
}
