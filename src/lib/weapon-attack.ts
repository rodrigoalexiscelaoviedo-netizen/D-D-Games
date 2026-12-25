// Un golpe con arma, con lo que suma cada subclase. Sin base de datos ni pantalla, para poder probarlo.
import { abilityMod, resolveAttack, roll, type RollMode, type RollResult } from './combat-engine';

/** Dado de superioridad del Maestro de batalla. */
export const superiorityDieFor = (level: number): number => (level >= 18 ? 12 : level >= 10 ? 10 : 8);

/** Cuántas veces golpea al usar la acción de Atacar (5e, "Ataque adicional"). */
export function attacksPerAction(className: string | null | undefined, level: number): number {
  if (className === 'Guerrero') return level >= 20 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  return level >= 5 && ['Bárbaro', 'Paladín', 'Explorador', 'Monje'].includes(className ?? '') ? 2 : 1;
}

export interface Attacker {
  attackBonus: number;
  dice: { count: number; sides: number };
  /** Modificador de Fuerza o Destreza que se suma al daño. */
  damageBonus: number;
  level: number;
  subclass?: string | null;
  charisma?: number;
}

export interface WeaponTarget { ac: number; hp: number; hpMax: number; dodging: boolean }

export interface SwingOptions {
  round: number;
  /** Suma el dado de superioridad (Maestro de batalla). */
  maneuver?: boolean;
  /** Ventajas de "una vez por turno" ya gastadas en un golpe anterior. */
  spent?: { prey?: boolean; divine?: boolean };
}

export interface Swing { result: RollResult; notes: string; prey: boolean; divine: boolean }

const rollMany = (n: number, sides: number) => { let t = 0; for (let i = 0; i < n; i++) t += roll(sides); return t; };

export function weaponSwing(a: Attacker, t: WeaponTarget, o: SwingOptions): Swing {
  // Asesino (Pícaro): en la primera ronda ataca con ventaja (aproximación: no sabemos quién actuó antes).
  const edge = a.subclass === 'Asesino' && o.round === 1;
  const mode: RollMode = t.dodging === edge ? 'normal' : edge ? 'advantage' : 'disadvantage';
  // Juramento de Devoción (Paladín): el arma sagrada suma Carisma al ataque (siempre activa).
  const devotion = a.subclass === 'Juramento de Devoción' ? Math.max(1, abilityMod(a.charisma ?? 10)) : 0;
  // Campeón (Guerrero): crítico con 19 o 20; desde nivel 15, con 18.
  const crit = a.subclass === 'Campeón' ? (a.level >= 15 ? 18 : 19) : 20;
  const result = resolveAttack(a.attackBonus + devotion, t.ac, a.dice.sides, a.damageBonus, mode, crit);
  const times = result.critical ? 2 : 1;
  // Armas de varios dados: se tiran todos (en crítico, el doble) y se suma el modificador.
  if (result.hit && a.dice.count > 1) result.damage = Math.max(1, rollMany(a.dice.count * times, a.dice.sides) + a.damageBonus);

  let notes = '';
  // Presa del cazador (Explorador): +1d8 a quien ya está herido, una vez por turno.
  const prey = result.hit && a.subclass === 'Cazador' && t.hp < t.hpMax && !o.spent?.prey;
  if (prey) { const x = rollMany(times, 8); result.damage += x; notes += ` Presa del cazador: +${x} de daño.`; }
  // Golpe divino (Dominio de la Guerra, nivel 8), una vez por turno.
  const divine = result.hit && a.subclass === 'Dominio de la Guerra' && a.level >= 8 && !o.spent?.divine;
  if (divine) { const x = rollMany((a.level >= 14 ? 2 : 1) * times, 8); result.damage += x; notes += ` Golpe divino: +${x} de daño radiante.`; }
  // El dado de maniobra se gasta acierte o no; solo suma daño si acierta.
  if (o.maneuver) {
    const die = superiorityDieFor(a.level);
    if (result.hit) { const x = rollMany(times, die); result.damage += x; notes += ` Golpe de maniobra: +${x} de daño (d${die}).`; }
    else notes += ' Golpe de maniobra: gastó un dado, pero no acertó.';
  }
  return { result, notes, prey, divine };
}
