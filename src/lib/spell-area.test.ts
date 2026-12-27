import { expect, it } from 'vitest';
import { SPELL_AREAS, spellHits, spellReach } from './spell-area';
import { SPELL_CATALOG, spellCombatProfile } from './spell-catalog';

const at = (id: string, pos_x: number, pos_y: number) => ({ id, pos_x, pos_y });
const me = { x: 0, y: 2 };
const ids = (slug: string, target: ReturnType<typeof at>, foes: ReturnType<typeof at>[]) => spellHits(slug, me, target, [target, ...foes]).map((f) => f.id);

it('cada área corresponde a un conjuro con salvación y daño', () => {
  for (const slug of Object.keys(SPELL_AREAS)) {
    const spell = SPELL_CATALOG.find((s) => s.slug === slug);
    expect(spell && spellCombatProfile(spell).mode, slug).toBe('save');
  }
});

it('bola de fuego: 4 casillas alrededor del objetivo', () => {
  expect(ids('fireball', at('a', 3, 2), [at('b', 7, 5), at('c', 3, 3)])).toEqual(['a', 'c', 'b']);
  expect(ids('fireball', at('a', 2, 2), [at('b', 7, 2)])).toEqual(['a']);
});

it('cono: solo hacia adelante y hasta su largo', () => {
  expect(ids('burning-hands', at('a', 2, 2), [at('ancho', 3, 4), at('borde', 3, 3), at('lejos', 4, 2), at('costado', 0, 3)])).toEqual(['a', 'borde']);
});

it('línea, límite de criaturas y conjuros de un solo objetivo', () => {
  expect(ids('lightning-bolt', at('a', 2, 2), [at('b', 7, 2), at('c', 4, 3)])).toEqual(['a', 'b']);
  expect(ids('acid-splash', at('a', 2, 2), [at('b', 3, 2), at('c', 2, 3)])).toHaveLength(2);
  expect(ids('sacred-flame', at('a', 2, 2), [at('b', 3, 2)])).toEqual(['a']);
});

it('alcance: a distancia, de toque o el largo del cono', () => {
  const reach = (slug: string) => spellReach(SPELL_CATALOG.find((s) => s.slug === slug)!);
  expect(['fireball', 'burning-hands', 'cure-wounds', 'healing-word'].map(reach)).toEqual([true, 3, 1, true]);
});
