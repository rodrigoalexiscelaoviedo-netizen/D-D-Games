import { describe, expect, it } from 'vitest';
import { MODULES, validateModule } from '../content/modules';
import { PREMADE_HEROES } from '../content/premade-heroes';
import { DIALOGUES, OPTION_CHECKS, SAGA, chapterIntro, sagaEpilogue, type ChapterRecord } from '../content/saga';
import { PLACES, placeFor } from '../world3d/places';
import { buildLayout, cellDistance, findPath, idx, largestRegion, placeHotspots, walkable } from '../world3d/layout';
import * as R from './rules';

const seeded = (s: number): R.Rng => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };

describe('lugares', () => {
  it('cada escena de la saga tiene lugar propio y transitable', () => {
    for (const m of MODULES) for (const s of m.scenes) {
      const place = placeFor(m.slug, s);
      const l = buildLayout(place);
      expect(walkable(l, l.spawn), `${m.slug}/${s.key}`).toBe(true);
      expect(largestRegion(l).length, `${m.slug}/${s.key}`).toBeGreaterThan(24);
      const spots = placeHotspots(l, s, s.options.map((o, index) => ({ index, label: o.label })));
      const cells = spots.map((h) => idx(l, h.cell));
      expect(new Set(cells).size, `puntos encimados en ${s.key}`).toBe(cells.length);
      for (const h of spots) expect(findPath(l, l.spawn, h.cell).length, `${s.key} ${h.id}`).toBeGreaterThan(0);
    }
  });
  it('un texto sin lugar definido encuentra uno razonable', () => {
    expect(placeFor(undefined, { key: 'x', title: 'La cueva del oso', readAloud: '', type: 'combate' }).id).toBe('mina');
    expect(placeFor(undefined, { key: 'x', title: 'Zzz', readAloud: 'zzz', type: 'decision' }).id).toBe('camino');
  });
  it('los lugares con paredes no dejan salir', () => {
    const l = buildLayout(PLACES.vestibulo);
    expect(walkable(l, { x: 0, y: 0 })).toBe(false);
  });
});

describe('saga', () => {
  it('los módulos están completos', () => { for (const m of MODULES) expect(validateModule(m)).toEqual([]); });
  it('las pruebas apuntan a opciones que existen', () => {
    for (const [key, c] of Object.entries(OPTION_CHECKS)) {
      const [slug, scene, i] = key.split('/');
      const s = MODULES.find((m) => m.slug === slug)?.scenes.find((x) => x.key === scene);
      expect(s?.options[+i], key).toBeTruthy();
      expect(s?.options[c.fallback]?.requiresFlag, key).toBeUndefined();
    }
  });
  it('todos los personajes de la saga tienen conversación', () => {
    for (const m of MODULES) for (const s of m.scenes) for (const n of s.npcs ?? []) expect(DIALOGUES[n.name], n.name).toBeTruthy();
  });
  it('los interludios recuerdan lo decidido', () => {
    const h: ChapterRecord[] = [{ slug: 'campanas-valdehierro', ending: 'victory', flags: { aliados_kobold: true } }, { slug: 'camino-ahorcados', ending: 'victory', flags: { pacto_rhoswen: true } }, { slug: 'torre-astronomo', ending: 'victory', flags: {} }];
    expect(chapterIntro(1, h).text).toContain('Ssnik');
    expect(chapterIntro(2, h).text).toContain('Rhoswen');
    expect(sagaEpilogue(h).text).toContain('Bran');
    expect(sagaEpilogue([]).text.length).toBeGreaterThan(50);
  });
  it('los héroes recomendados existen', () => { for (const id of SAGA.heroes) expect(PREMADE_HEROES.some((p) => p.id === id)).toBe(true); });
});

describe('combate', () => {
  const setup = (seed: number, ids: string[], mi: number, key: string, level: number) => {
    const m = MODULES[mi];
    const s = m.scenes.find((x) => x.key === key)!;
    const l = buildLayout(placeFor(m.slug, s));
    const rng = seeded(seed);
    const heroes = ids.map((id) => R.heroFrom(PREMADE_HEROES.find((p) => p.id === id)!, level));
    return { l, rng, heroes, c: R.startCombat(m, s, l, heroes, rng) };
  };
  it('nadie comparte casilla y los enemigos no empiezan pegados', () => {
    const { c, l } = setup(1, ['lyra', 'brannoc', 'elowen'], 0, 'tuneles', 1);
    const cells = c.fighters.map((f) => idx(l, f.cell));
    expect(new Set(cells).size).toBe(cells.length);
    for (const e of c.fighters.filter((f) => f.side === 'enemy')) for (const h of c.fighters.filter((f) => f.side === 'hero')) expect(cellDistance(e.cell, h.cell)).toBeGreaterThan(1);
  });
  it('el movimiento gasta casillas y no se puede exceder', () => {
    let { c, l } = setup(3, ['lyra'], 0, 'tuneles', 1);
    while (R.current(c).side !== 'hero') c = R.endTurn(c);
    const reach = [...R.canReach(c, l)].filter(([, k]) => k === 3)[0];
    const to = { x: reach[0] % l.cols, y: Math.floor(reach[0] / l.cols) };
    const moved = R.moveTo(c, l, to);
    expect(moved.move).toBe(3);
    expect(R.moveTo({ ...c, move: 1 }, l, to)).toEqual({ ...c, move: 1 });
  });
  it('un solo ataque por turno', () => {
    const { c } = setup(5, ['sylva'], 0, 'tuneles', 1);
    const me = c.fighters.findIndex((f) => f.side === 'hero');
    const t = c.fighters.find((f) => f.side === 'enemy')!;
    const once = R.attack({ ...c, turn: me }, t.id, seeded(9));
    expect(once.acted).toBe(true);
    expect(R.attack(once, t.id, seeded(9))).toBe(once);
  });
  const play = (seed: number, ids: string[], mi: number, key: string, level: number) => {
    let { c, l, rng, heroes } = setup(seed, ids, mi, key, level);
    for (let i = 0; i < 400 && !c.result; i++) {
      const f = R.current(c);
      if (R.isDown(f)) c = R.deathSave(c, rng);
      else {
        if (f.side === 'hero') ({ combat: c, heroes } = R.spendAbility(c, heroes, undefined, rng));
        const r = R.autoMove(c, l); c = r.combat;
        if (r.targetId) c = R.attack(c, r.targetId, rng);
      }
      c = R.endTurn(c);
    }
    return c.result;
  };
  it('todos los combates de la saga terminan y son ganables con tres héroes', () => {
    const fights: [number, string, number][] = [[0, 'medianoche', 1], [0, 'cripta', 1], [0, 'tuneles', 1], [0, 'el-que-tane', 1], [1, 'lobos', 2], [1, 'vado', 2], [1, 'duelo', 2], [2, 'vestibulo', 3], [2, 'aprendices', 3], [2, 'guardian', 3]];
    const rates: string[] = [];
    for (const [mi, key, lv] of fights) {
      let won = 0;
      for (let s = 1; s <= 40; s++) { const r = play(s * 7919, ['lyra', 'brannoc', 'elowen'], mi, key, lv); expect(r, key).not.toBeNull(); if (r === 'victory') won++; }
      rates.push(`${key} ${Math.round((won / 40) * 100)}%`);
      expect(won / 40, key).toBeGreaterThan(0.6);
    }
    console.log('victorias en automático:', rates.join(' · '));
  });
});

describe('Moverse entre aliados', () => {
  it('el primero en actuar nunca arranca trabado', () => {
    for (const mod of MODULES) for (const s of mod.scenes.filter((x) => x.encounter)) {
      const l = buildLayout(placeFor(mod.slug, s)), heroes = PREMADE_HEROES.slice(0, 4).map((h) => R.heroFrom(h));
      const c = R.startCombat(mod, s, l, heroes, () => 0.5);
      c.fighters.forEach((f, turn) => { if (f.side === 'hero') expect(R.canReach({ ...c, turn }, l).size, `${s.title}: ${f.name}`).toBeGreaterThan(4); });
    }
  });
});
