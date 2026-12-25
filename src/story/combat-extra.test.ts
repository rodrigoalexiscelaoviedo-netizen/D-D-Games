import { describe, expect, it } from 'vitest';
import { SAGA } from '../content/saga';
import { PREMADE_HEROES } from '../content/premade-heroes';
import { monsterPortrait } from '../lib/creature-images';
import * as R from './rules';
import { stageFor } from './store';

const images = Object.keys(import.meta.glob('/public/{monsters,npcs,bestiario}/*.jpg'));

const fight = (monster: string, ids: string[]) => {
  const m = SAGA.chapters.find((c) => c.scenes.some((s) => s.encounter?.monster === monster))!;
  const scene = m.scenes.find((s) => s.encounter?.monster === monster)!;
  const l = stageFor(m, scene).layout;
  const heroes = ids.map((id) => R.heroFrom(PREMADE_HEROES.find((h) => h.id === id)!, m.level));
  return { l, heroes, c: R.startCombat(m, scene, l, heroes, () => 0.5) };
};
const turnOf = (c: R.Combat, id: string): R.Combat => ({ ...c, turn: c.fighters.findIndex((f) => f.id === id), move: R.SPEED, acted: false });

describe('acercarse, rendirse y retratos', () => {
  it('approach deja al héroe al alcance, y no ofrece a quien queda lejos', () => {
    const { c, l } = fight('Kobold', ['lyra']);
    const t = turnOf(c, 'lyra');
    for (const e of t.fighters.filter((f) => f.side === 'enemy')) {
      for (const move of [0, 2, 6, 30]) {
        const to = R.approach({ ...t, move }, l, e.id);
        if (move === 0) expect(to).toBeNull();
        if (move === 30) expect(to).not.toBeNull();
        if (to) expect(R.targets(R.moveTo({ ...t, move }, l, to)).map((f) => f.id)).toContain(e.id);
      }
    }
  });

  it('Rhoswen también se rinde si la baja un hechizo', () => {
    const { c, heroes } = fight('Capitán bandido', ['elowen']);
    const foe = c.fighters.find((f) => f.ref === 'Capitán bandido')!;
    const t = turnOf({ ...c, fighters: c.fighters.map((f) => (f.id === foe.id ? { ...f, hp: 20 } : f)) }, 'elowen');
    const after = R.spendAbility(t, heroes, foe.id, () => 0.5).combat.fighters.find((f) => f.id === foe.id)!;
    expect(after.fled).toBe(true);
    expect(after.dead).toBeFalsy();
  });

  it('cada enemigo de la saga tiene su retrato', () => {
    for (const m of SAGA.chapters) for (const x of m.monsters) expect(images).toContain(`/public${monsterPortrait(x.name)}`);
  });
});
