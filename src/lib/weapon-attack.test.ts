import { afterEach, describe, expect, it, vi } from 'vitest';
import { attacksPerAction, weaponSwing, type Attacker, type WeaponTarget } from './weapon-attack';

// Cada número es la cara que sale: [cara, lados del dado].
const rolls = (...faces: [number, number][]) => {
  const m = vi.spyOn(Math, 'random');
  faces.forEach(([v, s]) => m.mockReturnValueOnce((v - 0.5) / s));
  return m;
};
afterEach(() => vi.restoreAllMocks());

const hero = (x: Partial<Attacker> = {}): Attacker => ({ attackBonus: 5, dice: { count: 1, sides: 8 }, damageBonus: 3, level: 5, ...x });
const foe = (x: Partial<WeaponTarget> = {}): WeaponTarget => ({ ac: 15, hp: 20, hpMax: 20, dodging: false, ...x });

describe('golpe con arma', () => {
  it('golpes por turno según clase y nivel', () => {
    expect([4, 5, 11, 20].map((l) => attacksPerAction('Guerrero', l))).toEqual([1, 2, 3, 4]);
    expect(['Bárbaro', 'Paladín', 'Explorador', 'Monje'].map((c) => attacksPerAction(c, 5))).toEqual([2, 2, 2, 2]);
    expect(attacksPerAction('Pícaro', 20)).toBe(1);
    expect(attacksPerAction(null, 20)).toBe(1);
  });
  it('daño normal, crítico y armas de dos dados', () => {
    rolls([10, 20], [6, 8]); expect(weaponSwing(hero(), foe(), { round: 2 }).result.damage).toBe(9);
    rolls([20, 20], [6, 8], [2, 8]); expect(weaponSwing(hero(), foe(), { round: 2 }).result.damage).toBe(11);
    rolls([10, 20], [1, 6], [4, 6], [5, 6]); expect(weaponSwing(hero({ dice: { count: 2, sides: 6 } }), foe(), { round: 2 }).result.damage).toBe(12);
  });
  it('Campeón: crítico con 19, y con 18 desde nivel 15', () => {
    const crit = (subclass: string | null, level: number, d20: number) => { rolls([d20, 20], [1, 8], [1, 8]); const r = weaponSwing(hero({ subclass, level }), foe(), { round: 2 }).result.critical; vi.restoreAllMocks(); return r; };
    expect([crit('Campeón', 5, 19), crit('Campeón', 5, 18), crit('Campeón', 15, 18), crit(null, 15, 19)]).toEqual([true, false, true, false]);
  });
  it('Asesino: ventaja solo en la primera ronda, y la esquiva la anula', () => {
    const d20 = (round: number, dodging: boolean) => { rolls([3, 20], [15, 20], [1, 8]); const r = weaponSwing(hero({ subclass: 'Asesino' }), foe({ dodging }), { round }).result.d20; vi.restoreAllMocks(); return r; };
    expect([d20(1, false), d20(2, false), d20(1, true), d20(2, true)]).toEqual([15, 3, 3, 3]);
  });
  it('Devoción suma Carisma al ataque', () => {
    rolls([5, 20], [1, 8]); expect(weaponSwing(hero({ subclass: 'Juramento de Devoción', charisma: 16 }), foe(), { round: 2 }).result.total).toBe(13);
  });
  it('Cazador: solo contra heridos y una vez por turno', () => {
    const hit = (t: Partial<WeaponTarget>, spent = false) => { rolls([15, 20], [1, 8], [7, 8]); const r = weaponSwing(hero({ subclass: 'Cazador' }), foe(t), { round: 2, spent: { prey: spent } }).result.damage; vi.restoreAllMocks(); return r; };
    expect([hit({}), hit({ hp: 5 }), hit({ hp: 5 }, true)]).toEqual([4, 11, 4]);
  });
  it('Golpe divino desde nivel 8, dos dados desde 14', () => {
    const hit = (level: number) => { rolls([15, 20], [1, 8], [5, 8], [5, 8]); const r = weaponSwing(hero({ subclass: 'Dominio de la Guerra', level }), foe(), { round: 2 }).result.damage; vi.restoreAllMocks(); return r; };
    expect([hit(7), hit(8), hit(14)]).toEqual([4, 9, 14]);
  });
  it('Maniobra: suma si acierta y avisa si falla', () => {
    rolls([15, 20], [1, 8], [6, 8]); expect(weaponSwing(hero(), foe(), { round: 2, maneuver: true }).result.damage).toBe(10);
    rolls([2, 20]); const miss = weaponSwing(hero(), foe(), { round: 2, maneuver: true });
    expect(miss.result.damage).toBe(0); expect(miss.notes).toContain('no acertó');
  });
});
