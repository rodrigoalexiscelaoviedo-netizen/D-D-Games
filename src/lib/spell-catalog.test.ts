import { expect, it } from 'vitest';
import { SPELL_CATALOG, canUpcast, fitsInTurn, isMassHeal, rescaleSlots, scaledSpellProfile } from './spell-catalog';

const get = (slug: string) => SPELL_CATALOG.find((s) => s.slug === slug)!;
const dice = (slug: string, slot: number, level = 1) => { const p = scaledSpellProfile(get(slug), slot, level); return `${p.count}d${p.sides}`; };

it('los trucos crecen a nivel 5, 11 y 17', () => {
  expect([1, 4, 5, 11, 17].map((l) => dice('fire-bolt', 0, l))).toEqual(['1d10', '1d10', '2d10', '3d10', '4d10']);
});

it('un espacio más alto suma los dados del manual', () => {
  expect(dice('fireball', 3, 5)).toBe('8d6');
  expect(dice('fireball', 5, 9)).toBe('10d6');
  expect(dice('cure-wounds', 3, 5)).toBe('3d8');
  expect(dice('disintegrate', 7, 13)).toBe('13d6');
  expect([2, 3, 4, 5, 6].map((n) => dice('spiritual-weapon', n))).toEqual(['1d8', '1d8', '2d8', '2d8', '3d8']);
  expect(dice('burning-hands', 1, 20)).toBe('3d6');
});

it('solo ofrece más fuerza cuando sirve', () => {
  expect(canUpcast(get('fireball'))).toBe(true);
  expect(canUpcast(get('fire-bolt'))).toBe(false);
  expect(canUpcast(get('shield'))).toBe(false);
});

it('reconoce qué cura, a cuántos, y qué no entra en un turno', () => {
  expect(['cure-wounds', 'healing-word', 'color-spray', 'false-life'].map((s) => scaledSpellProfile(get(s), 1, 1).mode)).toEqual(['heal', 'heal', 'narrative', 'narrative']);
  expect([isMassHeal(get('mass-healing-word')), isMassHeal(get('cure-wounds'))]).toEqual([true, false]);
  expect([fitsInTurn(get('prayer-of-healing')), fitsInTurn(get('healing-word'))]).toEqual([false, true]);
});

it('el Brujo no recupera espacios gastados al subir de nivel', () => {
  expect(rescaleSlots({ '1': 0 }, 'Brujo', 2, 3)).toEqual({ '2': 0, max1: 0 });
  expect(rescaleSlots({ '5': 1 }, 'Brujo', 10, 11)).toEqual({ '5': 2, max1: 0 });
  expect(rescaleSlots({ '1': 1 }, 'Mago', 2, 3)).toEqual({ '1': 2, '2': 2, max1: 4 });
});
