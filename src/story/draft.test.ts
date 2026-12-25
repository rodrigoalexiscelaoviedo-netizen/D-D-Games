import { describe, expect, it } from 'vitest';
import { FOES as API_FOES, PLACES, SKILLS } from '../../api/generate-adventure';
import { validateModule } from '../content/modules';
import { PLACE_OPTIONS } from '../world3d/places';
import { FOES, fromRecipe, GOALS, reachableFrom, toModule, type Draft } from './draft';
import { sceneOf, useStory, visibleOptions } from './store';
import { skillBonus, heroFrom } from './rules';
import { PREMADE_HEROES } from '../content/premade-heroes';

const ends = (m: ReturnType<typeof toModule>) => m.scenes.every((s) => { const r = reachableFrom(m.scenes, s.key); return m.scenes.some((x) => r.has(x.key) && !x.options.length); });

describe('aventuras creadas', () => {
  it('el servidor y la app hablan de los mismos lugares, enemigos y habilidades', () => {
    expect([...PLACES].sort()).toEqual(PLACE_OPTIONS.map((p) => p.id).sort());
    expect(FOES.map((f) => f.name.toLowerCase()).sort()).toEqual([...API_FOES].sort());
    const h = heroFrom(PREMADE_HEROES[0], 1);
    SKILLS.forEach((s) => expect(skillBonus(h, s)).not.toBeNaN());
  });

  it('el armador sin IA da aventuras válidas y jugables con cualquier combinación', () => {
    for (const goal of Object.keys(GOALS) as (keyof typeof GOALS)[]) for (const lair of ['cripta', 'mina', 'biblioteca', 'bosque']) for (const level of [1, 4]) {
      const m = fromRecipe({ title: '', goal, who: '', town: 'plaza', lair, foe: 'Goblin', level });
      expect(validateModule(m)).toEqual([]);
      expect(ends(m)).toBe(true);
    }
  });

  it('se juega de principio a fin', () => {
    const m = fromRecipe({ title: 'Prueba', goal: 'rescatar', who: 'Inés', town: 'plaza', lair: 'cripta', foe: 'Lobo', level: 1 }), S = useStory.getState;
    S().keepOwn(m);
    for (let run = 0; run < 6; run++) {
      S().start(m.slug, ['lyra', 'brannoc', 'elowen', 'pip'], ['lyra']); S().beginChapter(m.slug);
      let guard = 0;
      while (S().saves[m.slug].phase === 'scene' && guard++ < 5000) {
        const s = S().saves[m.slug];
        if (s.narrating) S().closeNarration(m.slug); else if (s.combat) { if (s.combat.result) S().finishCombat(m.slug); else S().autoStep(m.slug); } else { const o = visibleOptions(sceneOf(m, s.scene), s.flags); S().choose(m.slug, o[Math.floor(Math.random() * o.length)].index); }
      }
      expect(S().saves[m.slug].phase).toBe('chapter-end');
    }
  });

  it('repara un borrador roto: enlaces inventados, vueltas sin salida y combates mal armados', () => {
    const d: Draft = { title: 'Rota', scenes: [
      { key: 'a', type: 'decision', title: 'A', readAloud: 'Uno.\nDos.', place: 'marte', options: [{ label: 'Ir', to: 'no-existe', skill: 'Sigilo', dc: 99, failText: 'No.' }, { label: 'Volver', to: 'a' }] },
      { key: 'b', type: 'combate', title: 'B', readAloud: 'Pelea', foe: 'dragón', foeCount: 40, options: [{ label: 'Ganan', to: 'c' }] },
      { key: 'c', type: 'xx', title: 'C', readAloud: 'Vuelta', options: [{ label: 'Otra vez', to: 'b' }] },
      { key: 'c', type: 'narracion', title: 'Isla', readAloud: 'Nadie llega', options: [{ label: 'x', to: 'c' }] },
    ] };
    const m = toModule(d, 1);
    expect(validateModule(m)).toEqual([]);
    expect(ends(m)).toBe(true);
    expect(m.scenes[0].place).toBeUndefined();
    expect(m.scenes[0].options[0].check?.dc).toBe(18);
    expect(m.scenes.find((s) => s.type === 'combate')!.encounter!.count).toBeLessThanOrEqual(6);
    expect(reachableFrom(m.scenes).size).toBe(m.scenes.length);
  });

  it('rechaza un borrador vacío con un mensaje claro', () => { expect(() => toModule({}, 1)).toThrow(/incompleto/); });
});
