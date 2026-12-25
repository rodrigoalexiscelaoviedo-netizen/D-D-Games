import { expect, it } from 'vitest';
import { chooseTarget, distance, stepToward } from './board';

const at = (id: string, pos_x: number, pos_y: number, hp_current = 10, status: string | null = null) => ({ id, pos_x, pos_y, hp_current, status });
const many = (f: () => string | undefined) => new Set(Array.from({ length: 60 }, f));

it('el enemigo ataca a quien tiene al lado en vez de irse lejos', () => {
  const me = at('k', 7, 1), a = at('lyra', 6, 1), b = at('elowen', 0, 1);
  expect(many(() => chooseTarget(me, [a, b], [me, a, b])?.id)).toEqual(new Set(['lyra']));
});

it('entre los que alcanza elige al azar, y si no llega va al más cercano', () => {
  const me = at('k', 7, 0), near = at('a', 4, 0), near2 = at('b', 4, 3), far = at('c', 0, 5);
  expect(many(() => chooseTarget(me, [near, near2], [me, near, near2])?.id)).toEqual(new Set(['a', 'b']));
  const wall = [at('w1', 6, 0), at('w2', 6, 1), at('w3', 7, 1)];
  expect(chooseTarget(me, [far, near], [me, far, near, ...wall])?.id).toBe('a');
});

it('prefiere a los que siguen de pie, y no falla sin nadie', () => {
  const me = at('k', 5, 0), down = at('a', 6, 0, 0, 'dying:0:0'), up = at('b', 0, 0);
  expect(chooseTarget(me, [down, up], [me, down, up])?.id).toBe('b');
  expect(chooseTarget(me, [down], [me, down])?.id).toBe('a');
  expect(chooseTarget(me, [], [me])).toBeUndefined();
});

it('acercarse frena al lado del objetivo', () => {
  const me = at('k', 7, 0), foe = at('a', 3, 0), to = stepToward(me, foe, [me, foe]);
  expect(distance({ pos_x: to.x, pos_y: to.y }, foe)).toBe(1);
});
