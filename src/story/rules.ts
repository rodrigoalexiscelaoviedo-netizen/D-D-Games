// Reglas del modo historia (5e simplificada, SRD 5.1). Funciones puras: reciben el estado
// y devuelven uno nuevo. El azar entra por parámetro para poder probarlas.

import type { AdventureModule, ModuleScene } from '../content/modules/types';
import type { PremadeHero } from '../content/premade-heroes';
import { abilityMod, attackAbilityFor } from '../lib/combat-engine';
import { type Cell, type Layout, cellDistance, findPath, largestRegion, nearestFree, reachable, idx } from '../world3d/layout';

export type Rng = () => number;
const die = (rng: Rng, sides: number) => Math.floor(rng() * sides) + 1;
const dice = (rng: Rng, n: number, sides: number) => Array.from({ length: n }, () => die(rng, sides)).reduce((a, b) => a + b, 0);

export type AbilityKind = 'heal-self' | 'heal-ally' | 'missile' | 'hide' | 'rage' | 'smite' | 'mark';
export interface Kit {
  weapon: string;
  /** Caras del dado de daño. */
  die: number;
  /** Alcance en casillas (1 = cuerpo a cuerpo). */
  range: number;
  hitDie: number;
  ability: { kind: AbilityKind; name: string; uses: number; text: string };
  skills: string[];
}

export const KITS: Record<string, Kit> = {
  Guerrero: { weapon: 'Espada larga', die: 8, range: 1, hitDie: 10, skills: ['Atletismo', 'Intimidación', 'Percepción'], ability: { kind: 'heal-self', name: 'Tomar aliento', uses: 1, text: 'Recuperás 1d10 + tu nivel de vida. No gasta tu ataque.' } },
  Mago: { weapon: 'Descarga de fuego', die: 10, range: 16, hitDie: 6, skills: ['Arcanos', 'Investigación', 'Historia'], ability: { kind: 'missile', name: 'Proyectil mágico', uses: 2, text: 'Tres dardos que nunca fallan: 3d4 + 3 de daño.' } },
  Clérigo: { weapon: 'Maza', die: 6, range: 1, hitDie: 8, skills: ['Medicina', 'Religión', 'Perspicacia'], ability: { kind: 'heal-ally', name: 'Curar heridas', uses: 2, text: 'Cura 1d8 + Sabiduría a quien esté peor del grupo.' } },
  Pícaro: { weapon: 'Daga', die: 6, range: 1, hitDie: 8, skills: ['Sigilo', 'Juego de Manos', 'Percepción', 'Acrobacias'], ability: { kind: 'hide', name: 'Desde las sombras', uses: 3, text: 'Tu próximo ataque tiene ventaja y suma 1d6. No gasta tu ataque.' } },
  Bárbaro: { weapon: 'Hacha pesada', die: 12, range: 1, hitDie: 12, skills: ['Atletismo', 'Supervivencia', 'Intimidación'], ability: { kind: 'rage', name: 'Furia', uses: 1, text: 'Hasta el final del combate: +2 de daño y recibís la mitad. No gasta tu ataque.' } },
  Paladín: { weapon: 'Espada larga', die: 8, range: 1, hitDie: 10, skills: ['Persuasión', 'Religión', 'Atletismo'], ability: { kind: 'smite', name: 'Castigo divino', uses: 2, text: 'Tu próximo golpe que acierte suma 2d8 de daño radiante. No gasta tu ataque.' } },
  Explorador: { weapon: 'Arco largo', die: 8, range: 16, hitDie: 10, skills: ['Supervivencia', 'Percepción', 'Sigilo'], ability: { kind: 'mark', name: 'Marca del cazador', uses: 2, text: 'Marcás a un enemigo: tus golpes le hacen 1d6 más. No gasta tu ataque.' } },
  Bardo: { weapon: 'Estoque', die: 8, range: 1, hitDie: 8, skills: ['Persuasión', 'Engaño', 'Interpretación', 'Perspicacia'], ability: { kind: 'heal-ally', name: 'Palabra de curación', uses: 2, text: 'Cura 1d4 + Carisma a quien esté peor. No gasta tu ataque.' } },
};
export const kitOf = (cls: string): Kit => KITS[cls] ?? KITS.Guerrero;
/** Habilidades que no gastan la acción del turno. */
const FREE_ABILITIES: ReadonlySet<AbilityKind> = new Set(['heal-self', 'hide', 'rage', 'smite', 'mark']);

export interface Hero {
  id: string;
  name: string;
  cls: string;
  race: string;
  portrait: string;
  level: number;
  str: number; dex: number; con: number; int: number; wis: number; cha: number;
  ac: number;
  hp: number;
  hpMax: number;
  uses: number;
  potions: number;
}

export function heroFrom(p: PremadeHero, level = 1): Hero {
  const h: Hero = { id: p.id, name: p.name, cls: p.class, race: p.race, portrait: p.portrait, level: 1, str: p.str, dex: p.dex, con: p.con, int: p.int, wis: p.wis, cha: p.cha, ac: p.armor_class, hp: p.hp, hpMax: p.hp, uses: kitOf(p.class).ability.uses, potions: 1 };
  return levelTo(h, level);
}

/** Sube al nivel indicado (valor fijo del dado de golpe + CON) y recupera todo. */
export function levelTo(h: Hero, level: number): Hero {
  const kit = kitOf(h.cls);
  const gain = Math.max(0, level - h.level) * Math.max(1, kit.hitDie / 2 + 1 + abilityMod(h.con));
  const hpMax = h.hpMax + gain;
  return { ...h, level: Math.max(level, h.level), hpMax, hp: hpMax, uses: kit.ability.uses + (level >= 3 ? 1 : 0) };
}

/** Pausa entre escenas de combate: vuelve la mitad de la vida perdida y las habilidades. */
export const shortRest = (h: Hero): Hero => ({ ...h, hp: Math.min(h.hpMax, h.hp + Math.ceil((h.hpMax - h.hp) / 2)), uses: Math.max(h.uses, kitOf(h.cls).ability.uses) });

const PROF = 2;
const SKILL_ABILITY: Record<string, 'str' | 'dex' | 'int' | 'wis' | 'cha'> = {
  Atletismo: 'str', Acrobacias: 'dex', Sigilo: 'dex', 'Juego de Manos': 'dex', Arcanos: 'int', 'C. Arcano': 'int', Historia: 'int', Investigación: 'int', Naturaleza: 'int', Religión: 'int',
  Medicina: 'wis', Percepción: 'wis', Perspicacia: 'wis', Supervivencia: 'wis', 'Trato con Animales': 'wis', Engaño: 'cha', Interpretación: 'cha', Intimidación: 'cha', Persuasión: 'cha', Fuerza: 'str', Destreza: 'dex',
};
export const skillBonus = (h: Hero, skill: string) => abilityMod(h[SKILL_ABILITY[skill] ?? 'wis']) + (kitOf(h.cls).skills.includes(skill) ? PROF : 0);

export interface CheckResult { hero: string; skill: string; d20: number; bonus: number; total: number; dc: number; ok: boolean }
/** Prueba de habilidad: la hace quien mejor se le da de los que siguen en pie. */
export function rollCheck(heroes: Hero[], skill: string, dc: number, rng: Rng = Math.random): CheckResult {
  const able = heroes.filter((h) => h.hp > 0);
  const best = (able.length ? able : heroes).reduce((a, b) => (skillBonus(b, skill) > skillBonus(a, skill) ? b : a));
  const d20 = die(rng, 20);
  const bonus = skillBonus(best, skill);
  return { hero: best.name, skill, d20, bonus, total: d20 + bonus, dc, ok: d20 + bonus >= dc };
}

export interface Fighter {
  id: string;
  name: string;
  side: 'hero' | 'enemy';
  /** Héroe del grupo o nombre del monstruo. */
  ref: string;
  hp: number;
  hpMax: number;
  ac: number;
  atk: number;
  die: number;
  dmg: number;
  range: number;
  init: number;
  cell: Cell;
  dodging?: boolean;
  hidden?: boolean;
  raging?: boolean;
  smite?: boolean;
  marked?: string;
  saves?: { ok: number; bad: number };
  dead?: boolean;
  fled?: boolean;
  /** Suma ataque furtivo cuando un aliado está junto al objetivo. */
  rogue?: boolean;
}

export interface CombatEvent {
  n: number;
  kind: 'attack' | 'heal' | 'buff' | 'move' | 'save' | 'info';
  actor: string;
  target?: string;
  hit?: boolean;
  crit?: boolean;
  amount?: number;
  d20?: number;
  bonus?: number;
  ac?: number;
  text: string;
}

export interface Combat {
  fighters: Fighter[];
  turn: number;
  round: number;
  /** Casillas que quedan por mover. */
  move: number;
  acted: boolean;
  log: CombatEvent[];
  result: 'victory' | 'defeat' | null;
}

export const SPEED = 6;
const alive = (f: Fighter) => f.hp > 0 && !f.dead && !f.fled;
export const isDown = (f: Fighter) => f.side === 'hero' && f.hp <= 0 && !f.dead;
export const current = (c: Combat) => c.fighters[c.turn];
const push = (c: Combat, e: Omit<CombatEvent, 'n'>): Combat => ({ ...c, log: [...c.log, { ...e, n: c.log.length }] });
const patch = (c: Combat, id: string, p: Partial<Fighter>): Combat => ({ ...c, fighters: c.fighters.map((f) => (f.id === id ? { ...f, ...p } : f)) });
const signed = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);

export function startCombat(mod: Pick<AdventureModule, 'monsters'>, scene: ModuleScene, layout: Layout, heroes: Hero[], rng: Rng = Math.random, flags: Record<string, boolean> = {}): Combat {
  const enc = scene.encounter;
  const monster = mod.monsters.find((m) => m.name === enc?.monster);
  if (!enc || !monster) throw new Error(`La escena "${scene.title}" no tiene enemigos definidos`);
  const region = largestRegion(layout);
  const taken: Cell[] = [];
  const take = (want: Cell) => { const c = nearestFree(layout, want, taken, region); taken.push(c); return c; };

  const marks = (scene.map?.dmMarkers ?? []).filter((m) => m.kind === 'enemy');
  // El grupo entra hasta donde hay lugar para desplegarse, sin pegarse a los enemigos.
  const room = (c: Cell) => region.filter((o) => cellDistance(o, c) <= 1).length;
  const base = region.filter((c) => cellDistance(c, layout.spawn) <= 3 && marks.every((m) => cellDistance(m, c) >= 4))
    .reduce((a, b) => (room(b) - cellDistance(b, layout.spawn) * 0.6 > room(a) - cellDistance(a, layout.spawn) * 0.6 ? b : a), layout.spawn);
  const party = heroes.map((h): Fighter => {
    const kit = kitOf(h.cls);
    const mod_ = abilityMod(h[attackAbilityFor(h.cls)]);
    return {
      id: h.id, name: h.name, side: 'hero', ref: h.id, hp: Math.max(1, h.hp), hpMax: h.hpMax, ac: h.ac, atk: mod_ + PROF, die: kit.die,
      dmg: h.cls === 'Mago' ? 0 : mod_, range: kit.range, init: die(rng, 20) + abilityMod(h.dex), cell: take(base), rogue: h.cls === 'Pícaro',
    };
  });
  const maxD = Math.max(...region.map((c) => cellDistance(c, base)));
  const farCells = region.filter((c) => { const d = cellDistance(c, base); return d >= Math.min(maxD - 1, 7) && d <= 10; });
  // Grupos chicos se enfrentan a menos enemigos, para que la dificultad sea pareja.
  const count = Math.max(1, Math.min(enc.count, enc.count <= 2 ? enc.count : Math.ceil(enc.count * Math.min(1, (heroes.length + 0.5) / 4))));
  const weak = flags.acertijo_resuelto || flags.aliados_kobold;
  const enemies = Array.from({ length: count }, (_, i): Fighter => {
    const want = marks[i] ?? farCells[Math.floor(((i + 0.5) / count) * farCells.length)] ?? region[region.length - 1];
    let cell = { x: want.x, y: want.y };
    // Nunca pegados al grupo en el primer turno.
    if (cellDistance(cell, base) < 4 && farCells.length) cell = farCells[(i * 7) % farCells.length];
    return {
      id: `e${i}`, name: count > 1 ? `${monster.name} ${i + 1}` : monster.name, side: 'enemy', ref: monster.name, hp: monster.hp, hpMax: monster.hp,
      ac: monster.armor_class, atk: monster.attack_bonus - (weak && count === 1 ? 2 : 0), die: monster.damage_dice, dmg: Math.max(1, abilityMod(monster.dexterity)), range: 1,
      init: die(rng, 20) + abilityMod(monster.dexterity), cell: take(cell),
    };
  });
  const fighters = [...party, ...enemies].sort((a, b) => b.init - a.init);
  const c: Combat = { fighters, turn: 0, round: 1, move: SPEED, acted: false, log: [], result: null };
  return push(c, { kind: 'info', actor: fighters[0].id, text: `Empieza el combate. Primero actúa ${fighters[0].name}.` });
}

const occupied = (c: Combat, except?: string) => c.fighters.filter((f) => f.id !== except && !f.dead && !f.fled && (f.hp > 0 || f.side === 'hero')).map((f) => f.cell);
/** Se puede pasar entre aliados, pero no terminar en su casilla. */
export const canReach = (c: Combat, l: Layout) => {
  const f = current(c), full = occupied(c, f.id);
  const foes = c.fighters.filter((o) => o.side !== f.side && !o.dead && !o.fled && o.hp > 0).map((o) => o.cell);
  const out = reachable(l, f.cell, alive(f) ? c.move : 0, foes);
  for (const o of full) out.delete(idx(l, o));
  return out;
};
export const inRange = (a: Fighter, b: Fighter) => cellDistance(a.cell, b.cell) <= a.range;
export const targets = (c: Combat) => { const f = current(c); return c.fighters.filter((t) => t.side !== f.side && alive(t) && inRange(f, t)); };
/** Probabilidad de acertar, de 5 a 95 %. */
export function hitChance(a: Fighter, t: Fighter): number {
  const p = Math.min(0.95, Math.max(0.05, (21 - (t.ac - a.atk)) / 20));
  const adv = !!a.hidden, dis = !!t.dodging;
  return Math.round((adv === dis ? p : adv ? 1 - (1 - p) ** 2 : p * p) * 100);
}

export function moveTo(c: Combat, l: Layout, to: Cell): Combat {
  const f = current(c);
  const cost = canReach(c, l).get(idx(l, to));
  if (cost == null || cost === 0) return c;
  return { ...patch(c, f.id, { cell: to }), move: c.move - cost };
}

function finish(c: Combat): Combat {
  if (c.result) return c;
  if (!c.fighters.some((f) => f.side === 'enemy' && alive(f))) return push({ ...c, result: 'victory' }, { kind: 'info', actor: '', text: '¡Victoria! No queda ningún enemigo en pie.' });
  if (!c.fighters.some((f) => f.side === 'hero' && alive(f))) return push({ ...c, result: 'defeat' }, { kind: 'info', actor: '', text: 'Todo el grupo ha caído…' });
  return c;
}

function damage(c: Combat, targetId: string, amount: number, crit = false): Combat {
  const t = c.fighters.find((f) => f.id === targetId)!;
  const real = t.raging ? Math.floor(amount / 2) : amount;
  if (isDown(t)) {
    const bad = (t.saves?.bad ?? 0) + (crit ? 2 : 1);
    return patch(c, t.id, { saves: { ok: t.saves?.ok ?? 0, bad }, dead: bad >= 3 });
  }
  const hp = Math.max(0, t.hp - real);
  return patch(c, t.id, { hp, ...(hp === 0 ? (t.side === 'hero' ? { saves: { ok: 0, bad: 0 }, raging: false } : { dead: true }) : {}) });
}

/** Rhoswen pelea con honor: se rinde cuando ya no puede ganar. */
function surrender(c: Combat, id: string): Combat {
  const t = c.fighters.find((f) => f.id === id);
  if (t?.ref !== 'Capitán bandido' || t.dead || t.fled || t.hp > 15) return c;
  return push(patch(c, id, { fled: true }), { kind: 'info', actor: id, text: `${t.name} suelta las armas y se rinde.` });
}

/** Casilla más cercana desde la que se llega a ese enemigo en este turno, o null si queda lejos. */
export function approach(c: Combat, l: Layout, targetId: string): Cell | null {
  const a = current(c), t = c.fighters.find((f) => f.id === targetId);
  if (!t || !alive(a) || !alive(t)) return null;
  let best: Cell | null = null, least = Infinity;
  for (const [i, cost] of canReach(c, l)) {
    const cell = { x: i % l.cols, y: Math.floor(i / l.cols) };
    if (cost < least && cellDistance(cell, t.cell) <= a.range) { best = cell; least = cost; }
  }
  return best;
}

export function attack(c: Combat, targetId: string, rng: Rng = Math.random): Combat {
  const a = current(c);
  const t = c.fighters.find((f) => f.id === targetId);
  if (!t || c.acted || c.result || !alive(a) || !inRange(a, t)) return c;
  const adv = !!a.hidden, dis = !!t.dodging;
  const r1 = die(rng, 20), r2 = die(rng, 20);
  const d20 = adv === dis ? r1 : adv ? Math.max(r1, r2) : Math.min(r1, r2);
  const crit = d20 === 20;
  const hit = crit || (d20 !== 1 && d20 + a.atk >= t.ac);
  let next: Combat = { ...c, acted: true };
  let amount = 0;
  const extra: string[] = [];
  if (hit) {
    const k = crit ? 2 : 1;
    amount = dice(rng, k, a.die) + a.dmg;
    if (a.raging) amount += 2;
    const ally = c.fighters.some((f) => f.side === a.side && f.id !== a.id && alive(f) && cellDistance(f.cell, t.cell) <= 1);
    const rogue = a.rogue || a.ref === 'pip';
    if (a.hidden || (rogue && ally)) { amount += dice(rng, k, 6); extra.push('ataque furtivo'); }
    if (a.smite) { amount += dice(rng, 2 * k, 8); extra.push('castigo divino'); }
    if (a.marked === t.id) { amount += dice(rng, k, 6); extra.push('marca del cazador'); }
    amount = Math.max(1, amount);
    next = damage(next, t.id, amount, crit);
  }
  next = patch(next, a.id, { hidden: false, ...(hit ? { smite: false } : {}) });
  const after = next.fighters.find((f) => f.id === t.id)!;
  const dealt = t.raging ? Math.floor(amount / 2) : amount;
  const tail = after.dead ? ` ${t.name} cae.` : after.hp === 0 && t.hp > 0 ? ` ¡${t.name} cae al suelo!` : '';
  next = push(next, {
    kind: 'attack', actor: a.id, target: t.id, hit, crit, amount: hit ? dealt : 0, d20, bonus: a.atk, ac: t.ac,
    text: hit
      ? `${a.name} ${crit ? 'acierta un golpe crítico' : 'golpea'} a ${t.name}: ${dealt} de daño${extra.length ? ` (${extra.join(', ')})` : ''}.${tail}`
      : `${a.name} ataca a ${t.name} y falla (${d20} ${signed(a.atk)} contra ${t.ac}).`,
  });
  return finish(surrender(next, t.id));
}

export function spendAbility(c: Combat, heroes: Hero[], targetId?: string, rng: Rng = Math.random): { combat: Combat; heroes: Hero[] } {
  const a = current(c);
  const h = heroes.find((x) => x.id === a.ref);
  const same = { combat: c, heroes };
  if (!h || a.side !== 'hero' || h.uses <= 0 || !alive(a) || c.result) return same;
  const ab = kitOf(h.cls).ability;
  const free = FREE_ABILITIES.has(ab.kind) || h.cls === 'Bardo';
  if (!free && c.acted) return same;
  const spent = heroes.map((x) => (x.id === h.id ? { ...x, uses: x.uses - 1 } : x));
  const base = free ? c : { ...c, acted: true };
  const done = (combat: Combat) => ({ combat: finish(combat), heroes: spent });
  const heal = (t: Fighter, amount: number, text: string) => {
    const hp = Math.min(t.hpMax, t.hp + amount);
    return push(patch(base, t.id, { hp, saves: undefined }), { kind: 'heal', actor: a.id, target: t.id, amount: hp - t.hp, text: `${text} ${hp - t.hp} de vida.` });
  };
  switch (ab.kind) {
    case 'heal-self':
      if (a.hp >= a.hpMax) return same;
      return done(heal(a, die(rng, 10) + h.level, `${a.name} toma aliento y recupera`));
    case 'heal-ally': {
      const hurt = c.fighters.filter((f) => f.side === 'hero' && !f.dead && f.hp < f.hpMax).sort((x, y) => x.hp / x.hpMax - y.hp / y.hpMax)[0];
      if (!hurt) return same;
      return done(heal(hurt, Math.max(1, die(rng, h.cls === 'Bardo' ? 4 : 8) + abilityMod(h.cls === 'Bardo' ? h.cha : h.wis)), `${a.name} cura a ${hurt.id === a.id ? 'sí mismo' : hurt.name}: recupera`));
    }
    case 'missile': {
      const t = c.fighters.find((f) => f.id === targetId && f.side === 'enemy' && alive(f)) ?? c.fighters.find((f) => f.side === 'enemy' && alive(f));
      if (!t) return same;
      const amount = dice(rng, 3, 4) + 3;
      const hit = damage(base, t.id, amount);
      return done(surrender(push(hit, { kind: 'attack', actor: a.id, target: t.id, hit: true, amount, text: `Tres dardos de luz de ${a.name} golpean a ${t.name}: ${amount} de daño.${t.hp <= amount ? ` ${t.name} cae.` : ''}` }), t.id));
    }
    case 'mark': {
      const t = c.fighters.find((f) => f.id === targetId && alive(f)) ?? c.fighters.find((f) => f.side === 'enemy' && alive(f));
      if (!t) return same;
      return done(push(patch(base, a.id, { marked: t.id }), { kind: 'buff', actor: a.id, target: t.id, text: `${a.name} marca a ${t.name} como presa.` }));
    }
    default: {
      const flag = ab.kind === 'hide' ? { hidden: true } : ab.kind === 'rage' ? { raging: true } : { smite: true };
      if ((a.hidden && ab.kind === 'hide') || (a.raging && ab.kind === 'rage') || (a.smite && ab.kind === 'smite')) return same;
      const text = ab.kind === 'hide' ? `${a.name} se funde con las sombras.` : ab.kind === 'rage' ? `${a.name} ruge y entra en furia.` : `El arma de ${a.name} se llena de luz.`;
      return done(push(patch(base, a.id, flag), { kind: 'buff', actor: a.id, text }));
    }
  }
}

export function dodge(c: Combat): Combat {
  const a = current(c);
  if (c.acted || !alive(a)) return c;
  return push({ ...patch(c, a.id, { dodging: true }), acted: true }, { kind: 'buff', actor: a.id, text: `${a.name} se defiende: es más difícil acertarle hasta su próximo turno.` });
}

export function drinkPotion(c: Combat, heroes: Hero[], rng: Rng = Math.random): { combat: Combat; heroes: Hero[] } {
  const a = current(c);
  const h = heroes.find((x) => x.id === a.ref);
  if (!h || h.potions <= 0 || c.acted || a.hp >= a.hpMax || !alive(a)) return { combat: c, heroes };
  const hp = Math.min(a.hpMax, a.hp + dice(rng, 2, 4) + 2);
  return {
    combat: push({ ...patch(c, a.id, { hp }), acted: true }, { kind: 'heal', actor: a.id, target: a.id, amount: hp - a.hp, text: `${a.name} bebe una poción y recupera ${hp - a.hp} de vida.` }),
    heroes: heroes.map((x) => (x.id === h.id ? { ...x, potions: x.potions - 1 } : x)),
  };
}

export function endTurn(c: Combat): Combat {
  if (c.result) return c;
  let turn = c.turn;
  let round = c.round;
  for (let i = 0; i < c.fighters.length; i++) {
    turn = (turn + 1) % c.fighters.length;
    if (turn === 0) round += 1;
    const f = c.fighters[turn];
    if (!f.dead && !f.fled && !(isDown(f) && (f.saves?.ok ?? 0) >= 3)) break;
  }
  return patch({ ...c, turn, round, move: SPEED, acted: false }, c.fighters[turn].id, { dodging: false });
}

/** Tirada contra la muerte de quien está caído (5e). */
export function deathSave(c: Combat, rng: Rng = Math.random): Combat {
  const a = current(c);
  if (!isDown(a)) return c;
  const d20 = die(rng, 20);
  const s = { ok: a.saves?.ok ?? 0, bad: a.saves?.bad ?? 0 };
  if (d20 === 20) return push(patch(c, a.id, { hp: 1, saves: undefined }), { kind: 'save', actor: a.id, d20, text: `¡20! ${a.name} abre los ojos y se levanta con 1 de vida.` });
  if (d20 >= 10) s.ok += 1; else s.bad += d20 === 1 ? 2 : 1;
  const dead = s.bad >= 3;
  const text = dead ? `${a.name} saca ${d20}. Su luz se apaga.` : s.ok >= 3 ? `${a.name} saca ${d20} y queda estable.` : `${a.name} resiste: saca ${d20} (${s.ok} a favor, ${s.bad} en contra).`;
  return finish(push(patch(c, a.id, { saves: s, dead }), { kind: 'save', actor: a.id, d20, text }));
}

/** Turno automático (enemigos y compañeros): se acerca por el camino libre y ataca. */
export function autoMove(c: Combat, l: Layout): { combat: Combat; targetId: string | null } {
  const a = current(c);
  if (!alive(a)) return { combat: c, targetId: null };
  const foes = c.fighters.filter((f) => f.side !== a.side && alive(f));
  if (!foes.length) return { combat: c, targetId: null };
  // Los enemigos van a por quien tienen más cerca; los compañeros rematan al más débil a su alcance.
  const near = [...foes].sort((x, y) => cellDistance(a.cell, x.cell) - cellDistance(a.cell, y.cell) || x.hp - y.hp);
  const reachNow = near.filter((f) => inRange(a, f)).sort((x, y) => x.hp - y.hp);
  if (reachNow.length) return { combat: c, targetId: (a.side === 'hero' ? reachNow[0] : near[0]).id };
  const cost = canReach(c, l);
  const occ = occupied(c, a.id);
  for (const t of near) {
    const path = findPath(l, a.cell, t.cell, occ);
    if (!path.length) continue;
    let dest: Cell | null = null;
    for (const p of path) { if (cost.has(idx(l, p))) dest = p; if (dest && cellDistance(dest, t.cell) <= a.range) break; }
    if (!dest) continue;
    const moved = moveTo(c, l, dest);
    return { combat: moved, targetId: cellDistance(dest, t.cell) <= a.range ? t.id : null };
  }
  return { combat: c, targetId: null };
}

/** Pasa la vida del combate a los héroes. Quien cayó pero no murió queda con 1. */
export function settle(c: Combat, heroes: Hero[]): Hero[] {
  return heroes.map((h) => { const f = c.fighters.find((x) => x.ref === h.id); return f ? { ...h, hp: Math.max(1, f.hp) } : h; });
}
