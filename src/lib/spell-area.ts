// Conjuros que alcanzan a varios enemigos. Medidas del SRD en casillas de 5 pies.
// Regla de la casa: quien lanza ubica el área para no alcanzar a sus compañeros.

export interface SpellArea {
  /** ball: alrededor del objetivo. self: alrededor de quien lanza. cone, cube y line: salen de quien lanza hacia el objetivo. */
  shape: 'ball' | 'self' | 'cone' | 'cube' | 'line';
  size: number;
  /** Máximo de criaturas, si el conjuro lo limita. */
  max?: number;
  /** Segundo tipo de daño que se suma a los dados principales. */
  plus?: { count: number; sides: number };
}

export const SPELL_AREAS: Record<string, SpellArea> = {
  'acid-splash': { shape: 'ball', size: 1, max: 2 },
  'burning-hands': { shape: 'cone', size: 3 },
  thunderwave: { shape: 'cube', size: 3 },
  shatter: { shape: 'ball', size: 2 },
  moonbeam: { shape: 'ball', size: 1 },
  'call-lightning': { shape: 'ball', size: 1 },
  fireball: { shape: 'ball', size: 4 },
  'lightning-bolt': { shape: 'line', size: 20 },
  'spirit-guardians': { shape: 'self', size: 3 },
  'black-tentacles': { shape: 'ball', size: 2 },
  'ice-storm': { shape: 'ball', size: 4, plus: { count: 4, sides: 6 } },
  cloudkill: { shape: 'ball', size: 4 },
  'cone-of-cold': { shape: 'cone', size: 12 },
  'flame-strike': { shape: 'ball', size: 2, plus: { count: 4, sides: 6 } },
  'insect-plague': { shape: 'ball', size: 4 },
  'chain-lightning': { shape: 'ball', size: 6, max: 4 },
  'circle-of-death': { shape: 'ball', size: 12 },
  'freezing-sphere': { shape: 'ball', size: 12 },
  sunbeam: { shape: 'line', size: 12 },
  'fire-storm': { shape: 'ball', size: 4 },
  'prismatic-spray': { shape: 'cone', size: 12 },
  'incendiary-cloud': { shape: 'ball', size: 4 },
  sunburst: { shape: 'ball', size: 12 },
  'meteor-swarm': { shape: 'ball', size: 8, plus: { count: 20, sides: 6 } },
  weird: { shape: 'ball', size: 6 },
};

/** Hasta dónde llega: true si es a distancia; si no, la cantidad de casillas a las que hay que estar. */
export function spellReach(spell: { slug: string; range: string }): true | number {
  const area = SPELL_AREAS[spell.slug];
  if (area && area.shape !== 'ball') return area.size;
  return /touch|self/i.test(spell.range) ? 1 : true;
}

interface Spot { id: string; pos_x?: number | null; pos_y?: number | null }

/** A quiénes alcanza el conjuro. El objetivo elegido va siempre primero. */
export function spellHits<T extends Spot>(slug: string, from: { x: number; y: number }, target: T, foes: T[]): T[] {
  const area = SPELL_AREAS[slug];
  if (!area || target.pos_x == null || target.pos_y == null) return [target];
  const tx = target.pos_x, ty = target.pos_y;
  const dx = tx - from.x, dy = ty - from.y, len = Math.hypot(dx, dy) || 1;
  const grid = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  const inside = (f: T) => {
    if (f.pos_x == null || f.pos_y == null) return false;
    if (area.shape === 'ball') return grid(f.pos_x, f.pos_y, tx, ty) <= area.size;
    if (grid(f.pos_x, f.pos_y, from.x, from.y) > area.size) return false;
    if (area.shape === 'self') return true;
    const fx = f.pos_x - from.x, fy = f.pos_y - from.y;
    const along = (fx * dx + fy * dy) / len, side = Math.abs(fx * dy - fy * dx) / len;
    if (along <= 0) return false;
    // Un cono es tan ancho como la distancia: a 3 casillas, 3 de ancho.
    return side <= (area.shape === 'cone' ? along / 2 : area.shape === 'cube' ? 1.5 : 0.5);
  };
  const near = (f: T) => grid(f.pos_x ?? 99, f.pos_y ?? 99, tx, ty);
  const others = foes.filter((f) => f.id !== target.id && inside(f)).sort((a, b) => near(a) - near(b));
  return [target, ...others].slice(0, area.max ?? Infinity);
}
