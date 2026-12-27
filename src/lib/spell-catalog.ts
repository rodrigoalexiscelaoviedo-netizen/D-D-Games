// Catálogo de conjuros SRD 5.1 (CC-BY-4.0, vía Open5e).
// Nombres de clase traducidos al español; las descripciones se mantienen en inglés.

import spellsJson from '../content/spells/srd-spells.json';

export interface CatalogSpell {
  slug: string;
  name: string;
  level: number; // 0 = truco
  school: string;
  castingTime: string;
  range: string;
  components: string;
  material: string | null;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  /** Clases que pueden preparar/lanzar este conjuro, en español. */
  classes: string[];
  desc: string;
  higherLevel: string | null;
}

/** Equivalencia de nombres de clase (inglés en el SRD → español en la app). */
export const CLASS_ES: Record<string, string> = {
  Bard: 'Bardo',
  Cleric: 'Clérigo',
  Druid: 'Druida',
  Paladin: 'Paladín',
  Ranger: 'Explorador',
  Sorcerer: 'Hechicero',
  Warlock: 'Brujo',
  Wizard: 'Mago',
  Artificer: 'Artificiero',
};

const toCatalogSpell = (raw: (typeof spellsJson)[number]): CatalogSpell => ({
  slug: raw.slug,
  name: raw.name,
  level: raw.level,
  school: raw.school,
  castingTime: raw.castingTime,
  range: raw.range,
  components: raw.components,
  material: raw.material ?? null,
  duration: raw.duration,
  concentration: raw.concentration,
  ritual: raw.ritual,
  classes: raw.classes.map((c) => CLASS_ES[c]).filter((c): c is string => Boolean(c)),
  desc: raw.desc,
  higherLevel: raw.higherLevel || null,
});

export const SPELL_CATALOG: CatalogSpell[] = spellsJson.map(toCatalogSpell);

/** Conjuros que puede aprender o preparar una clase (en español), por nivel. */
export function spellsForClass(className: string, maxLevel = 9): CatalogSpell[] {
  return SPELL_CATALOG.filter((s) => s.classes.includes(className) && s.level <= maxLevel);
}

/**
 * Espacios de conjuro de un lanzador completo (Mago, Clérigo, Hechicero, Bardo, Druida).
 * Índice 0 = nivel de conjuro 1. Valores 5e para niveles de personaje 1–20.
 */
const FULL_CASTER_SLOTS: number[][] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** Clases que tienen espacios de conjuro completos (en español, como se guardan en la ficha). */
export const FULL_CASTER_CLASSES = new Set(['Mago', 'Clérigo', 'Hechicero', 'Bardo', 'Druida']);

/**
 * Al subir de nivel, los espacios máximos crecen y los ya gastados se mantienen gastados.
 * `max1` guarda el máximo de nivel 1 (lo usa el combate para mostrar cuántos quedan).
 */
export function rescaleSlots(
  current: Record<string, number> | null | undefined,
  characterClass: string,
  fromLevel: number,
  toLevel: number,
  subclass?: string | null,
): Record<string, number> {
  const oldMax = slotsFor(characterClass, fromLevel, subclass);
  const newMax = slotsFor(characterClass, toLevel, subclass);
  const out: Record<string, number> = {};
  if (characterClass === 'Brujo') {
    // Magia de pacto: todos los espacios cambian de nivel juntos, así que lo gastado se cuenta en total.
    const [[oldKey, oldCount]] = Object.entries(oldMax);
    const [[key, count]] = Object.entries(newMax);
    const used = Math.max(0, oldCount - (current?.[oldKey] ?? oldCount));
    return { [key]: Math.max(0, count - used), max1: newMax['1'] ?? 0 };
  }
  for (const key of Object.keys(newMax)) {
    const oldCount = oldMax[key] ?? 0;
    const cur = current?.[key];
    const used = Math.max(0, oldCount - (typeof cur === 'number' ? cur : oldCount));
    out[key] = Math.max(0, newMax[key] - used);
  }
  out['max1'] = newMax['1'] ?? 0;
  return out;
}

/** Espacios de conjuro máximos por nivel de conjuro (1–9) para un lanzador completo. */
export function fullCasterSlots(characterLevel: number): Record<string, number> {
  const lvl = Math.min(20, Math.max(1, Math.floor(characterLevel)));
  const row = FULL_CASTER_SLOTS[lvl - 1];
  const out: Record<string, number> = {};
  row.forEach((count, i) => {
    out[String(i + 1)] = count;
  });
  return out;
}

export type SpellCombatMode = 'attack' | 'heal' | 'save' | 'narrative';

export type SaveAbility = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export interface SpellCombatProfile {
  /**
   * attack: tirada de ataque y daño. heal: cura a alguien del grupo.
   * save: el objetivo tira salvación contra la CD del lanzador; daño completo si falla.
   * narrative: sin cálculo automático.
   */
  mode: SpellCombatMode;
  /** Cantidad de dados de la primera expresión de dados de la descripción. */
  count: number;
  /** Caras del dado (la primera expresión de dados, por ejemplo 1d8 → 8). */
  sides: number;
  /** Alcance a distancia (no solo "Touch" o "Self"). */
  ranged: boolean;
  /** Atributo de la tirada de salvación (solo en mode 'save'). */
  save?: SaveAbility;
  /** Si acertar la salvación reduce el daño a la mitad (solo en mode 'save'). */
  half?: boolean;
}

const SAVE_ABILITY: Record<string, SaveAbility> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

/**
 * Interpreta un conjuro para el combate usando su descripción en inglés del SRD.
 * Es una aproximación: solo toma la primera expresión de dados y no maneja efectos fuera
 * del daño (esos quedan como 'narrative'). Los niveles superiores los suma scaledSpellProfile.
 */
export function spellCombatProfile(spell: CatalogSpell): SpellCombatProfile {
  const m = /(\d+)d(\d+)/i.exec(spell.desc);
  const count = m ? Number(m[1]) : 0;
  const sides = m ? Number(m[2]) : 0;
  const ranged = !/touch|self/i.test(spell.range);
  const hasDice = Boolean(m);
  const usesSave = /saving throw/i.test(spell.desc);

  if (hasDice && /spell attack/i.test(spell.desc) && /damage/i.test(spell.desc)) {
    return { mode: 'attack', count, sides, ranged };
  }
  if (hasDice && !usesSave && !/damage/i.test(spell.desc) && /regains?\b[^.]*hit points/i.test(spell.desc)) {
    return { mode: 'heal', count, sides, ranged };
  }
  if (hasDice && usesSave && /damage/i.test(spell.desc)) {
    const ab = /(strength|dexterity|constitution|intelligence|wisdom|charisma) saving throw/i.exec(spell.desc);
    const save = ab ? SAVE_ABILITY[ab[1].toLowerCase()] : undefined;
    if (save) {
      const half = /half as much damage/i.test(spell.desc);
      return { mode: 'save', count, sides, ranged, save, half };
    }
  }
  return { mode: 'narrative', count, sides, ranged };
}

/** Cura a varios a la vez ("up to six creatures"). */
export const isMassHeal = (spell: CatalogSpell): boolean => spellCombatProfile(spell).mode === 'heal' && /up to six creatures/i.test(spell.desc);

/** Se puede lanzar en un turno; los que tardan minutos u horas quedan para fuera del combate. */
export const fitsInTurn = (spell: CatalogSpell): boolean => !/minute|hour/i.test(spell.castingTime);

/** Dados que se suman por cada tramo de espacio superior ("1d6 for each slot level above", "for every two slot levels"). */
function upcastStep(spell: CatalogSpell, sides: number): { dice: number; every: number } | null {
  const text = spell.higherLevel ?? '';
  const m = /(\d+)d(\d+)[^.]*? for (each|every two)\b[^.]*\blevels?\b/i.exec(text);
  if (spell.level < 1 || !m || Number(m[2]) !== sides) return null;
  return { dice: Number(m[1]), every: /two/i.test(m[3]) ? 2 : 1 };
}

/** Si conviene gastar un espacio de nivel más alto: el conjuro hace más daño o cura más. */
export function canUpcast(spell: CatalogSpell): boolean {
  const p = spellCombatProfile(spell);
  return p.mode !== 'narrative' && upcastStep(spell, p.sides) !== null;
}

/**
 * Perfil con los dados que corresponden de verdad: los trucos crecen con el nivel del
 * personaje (5, 11 y 17) y los demás conjuros con el nivel del espacio gastado.
 */
export function scaledSpellProfile(spell: CatalogSpell, slotLevel: number, characterLevel: number): SpellCombatProfile {
  const p = spellCombatProfile(spell);
  if (p.mode === 'narrative') return p;
  if (spell.level === 0) {
    // Eldritch Blast crece en rayos, no en dados: se suman en una sola tirada (aproximación, mismo daño medio).
    if (spell.slug !== 'eldritch-blast' && !/damage increases by \d+d\d+ when you reach/i.test(spell.higherLevel ?? '')) return p;
    const tier = characterLevel >= 17 ? 4 : characterLevel >= 11 ? 3 : characterLevel >= 5 ? 2 : 1;
    return { ...p, count: p.count * tier };
  }
  const step = upcastStep(spell, p.sides);
  if (!step || slotLevel <= spell.level) return p;
  return { ...p, count: p.count + step.dice * Math.floor((slotLevel - spell.level) / step.every) };
}

/**
 * Lanzadores a medias (Paladín, Explorador): espacios por nivel de personaje (índice 0 = nivel 1).
 */
const HALF_CASTER_SLOTS: number[][] = [
  [],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];

/** Artificiero (5e): lanza desde el nivel 1 con la tabla de lanzador a medias, con un espacio extra al principio. */
const ARTIFICER_SLOTS: number[][] = [
  [2],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];

/** Brujo (magia de pacto): cantidad de espacios y su nivel. Todos los espacios son del mismo nivel. */
const PACT: { count: number; level: number }[] = [
  { count: 1, level: 1 }, { count: 2, level: 1 }, { count: 2, level: 2 }, { count: 2, level: 2 },
  { count: 2, level: 3 }, { count: 2, level: 3 }, { count: 2, level: 4 }, { count: 2, level: 4 },
  { count: 2, level: 5 }, { count: 2, level: 5 }, { count: 3, level: 5 }, { count: 3, level: 5 },
  { count: 3, level: 5 }, { count: 3, level: 5 }, { count: 3, level: 5 }, { count: 3, level: 5 },
  { count: 4, level: 5 }, { count: 4, level: 5 }, { count: 4, level: 5 }, { count: 4, level: 5 },
];

/** Clases que usan espacios de conjuro (cualquier tipo de lanzador). */
export const SLOT_CASTER_CLASSES = new Set([
  'Mago', 'Clérigo', 'Hechicero', 'Bardo', 'Druida', 'Paladín', 'Explorador', 'Artificiero', 'Brujo',
]);

/** Espacios de conjuro máximos de una clase en un nivel, con el formato de la ficha ({ '1': 2, ... }). */
export function slotsFor(characterClass: string, characterLevel: number, subclass?: string | null): Record<string, number> {
  const lvl = Math.min(20, Math.max(1, Math.floor(characterLevel)));
  if (FULL_CASTER_CLASSES.has(characterClass)) return fullCasterSlots(lvl);
  if (characterClass === 'Guerrero' && subclass === 'Caballero místico') return thirdCasterSlots(lvl);
  const row =
    characterClass === 'Paladín' || characterClass === 'Explorador'
      ? HALF_CASTER_SLOTS[lvl - 1]
      : characterClass === 'Artificiero'
        ? ARTIFICER_SLOTS[lvl - 1]
        : null;
  if (row) {
    const out: Record<string, number> = {};
    row.forEach((count, i) => {
      out[String(i + 1)] = count;
    });
    return out;
  }
  if (characterClass === 'Brujo') {
    const pact = PACT[lvl - 1];
    return { [String(pact.level)]: pact.count };
  }
  return {};
}

/**
 * Caballero místico (Guerrero, 5e): lanzador de tercer nivel. Espacios por nivel de personaje (índice 0 = nivel 1).
 */
const THIRD_CASTER_SLOTS: number[][] = [
  [], [], [2], [3], [3], [3],
  [4, 2], [4, 2], [4, 2],
  [4, 3], [4, 3], [4, 3],
  [4, 3, 2], [4, 3, 2], [4, 3, 2],
  [4, 3, 3], [4, 3, 3], [4, 3, 3],
  [4, 3, 3, 1], [4, 3, 3, 1],
];

/** Subclase que lanza conjuros siendo Guerrero. */
export const KNIGHT_SUBCLASS = 'Caballero místico';

/** ¿La clase (con su subclase) usa espacios de conjuro? */
export function hasSpellSlots(characterClass: string | null | undefined, subclass?: string | null): boolean {
  const cls = characterClass ?? '';
  return SLOT_CASTER_CLASSES.has(cls) || (cls === 'Guerrero' && subclass === KNIGHT_SUBCLASS);
}

/** Espacios de un tercer lanzador (Caballero místico) en un nivel de personaje. */
export function thirdCasterSlots(characterLevel: number): Record<string, number> {
  const lvl = Math.min(20, Math.max(1, Math.floor(characterLevel)));
  const row = THIRD_CASTER_SLOTS[lvl - 1] ?? [];
  const out: Record<string, number> = {};
  row.forEach((count, i) => {
    out[String(i + 1)] = count;
  });
  return out;
}

/** Nivel máximo de conjuro que puede lanzar el Caballero místico en un nivel de personaje. */
export function knightMaxSpellLevel(characterLevel: number): number {
  const keys = Object.keys(thirdCasterSlots(characterLevel)).map(Number);
  return keys.length ? Math.max(...keys) : 0;
}
