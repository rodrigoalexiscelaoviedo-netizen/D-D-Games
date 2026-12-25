import { describe, expect, it } from 'vitest';
import { problems } from '../pages/EditAdventure';
import { fromRecipe } from './draft';

const fresh = () => fromRecipe({ title: 'P', goal: 'detener', who: '', town: 'plaza', lair: 'mina', foe: 'Lobo', level: 1 });
describe('avisos del editor', () => {
  it('una aventura sana no tiene avisos', () => { expect(problems(fresh())).toEqual([]); });
  it('avisa de caminos rotos al borrar una escena', () => { const m = fresh(); m.scenes = m.scenes.filter((s) => s.key !== 'guarida'); expect(problems(m).some((p) => p.key === 'camino' && /ningún lado/.test(p.text))).toBe(true); });
  it('avisa de vueltas sin final', () => { const m = fresh(); for (const s of m.scenes) s.options = s.options.length ? s.options.map((o) => ({ ...o, to: 'pedido' })) : s.options; expect(problems(m).some((p) => /ningún final/.test(p.text))).toBe(true); });
});
