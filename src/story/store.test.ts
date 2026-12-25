import { beforeEach, describe, expect, it } from 'vitest';
import { SAGA, chapterIntro, sagaEpilogue } from '../content/saga';
import { cellDistance } from '../world3d/layout';
import { targets } from './rules';
import { findStory, sceneOf, useStory, visibleOptions } from './store';

const id = SAGA.id;
const S = () => useStory.getState();
const save = () => S().saves[id];

/** Juega sola la saga entera, eligiendo siempre con el criterio dado. */
function playAll(pick: (n: number) => number) {
  S().start(id, ['lyra', 'brannoc', 'elowen', 'pip'], ['lyra']);
  const visited = new Set<string>();
  for (let guard = 0; guard < 20000; guard++) {
    const s = save();
    if (s.phase === 'epilogue') return visited;
    if (s.phase === 'intro') { S().beginChapter(id); continue; }
    if (s.phase === 'chapter-end') { S().nextChapter(id); continue; }
    const m = SAGA.chapters[s.chapter], scene = sceneOf(m, s.scene);
    visited.add(`${m.slug}/${scene.key}`);
    if (s.narrating) { S().closeNarration(id); continue; }
    if (s.combat) { if (s.combat.result) S().finishCombat(id); else S().autoStep(id); continue; }
    const o = visibleOptions(scene, s.flags);
    expect(o.length, `${scene.key} sin salida`).toBeGreaterThan(0);
    S().choose(id, o[pick(o.length)].index);
  }
  throw new Error(`La partida no termina: ${save().scene}`);
}

describe('modo historia', () => {
  beforeEach(() => S().remove(id));

  it('la saga completa se puede jugar de principio a fin por caminos distintos', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 14; i++) {
      playAll(i === 0 ? () => 0 : (n) => Math.floor(Math.random() * n)).forEach((v) => seen.add(v));
      expect(save().history).toHaveLength(3);
      expect(sagaEpilogue(save().history).text.length).toBeGreaterThan(100);
      expect(chapterIntro(2, save().history).text).toContain('piedra negra');
    }
    expect(seen.size).toBeGreaterThan(20);
  });

  it('los héroes suben de nivel entre capítulos y llegan con toda la vida', () => {
    S().start(id, ['lyra'], ['lyra']);
    const before = save().heroes[0].hpMax;
    S().nextChapter(id);
    expect(save().chapter).toBe(1);
    expect(save().heroes[0].level).toBe(SAGA.chapters[1].level);
    expect(save().heroes[0].hpMax).toBeGreaterThanOrEqual(before);
    expect(save().heroes[0].hp).toBe(save().heroes[0].hpMax);
  });

  it('un punto usado se anota una sola vez y guarda la pista', () => {
    S().start(id, ['pip'], ['pip']);
    S().beginChapter(id);
    S().markUsed(id, 'handout:0', { note: { title: 'Carta', text: '…' } });
    S().markUsed(id, 'handout:0', { note: { title: 'Carta', text: '…' } });
    expect(save().used).toHaveLength(1);
    expect(save().journal).toHaveLength(1);
  });

  it('siempre queda al menos un héroe manejado por una persona', () => {
    S().start(id, ['pip', 'lyra'], ['pip']);
    S().toggleControl(id, 'pip');
    expect(save().controlled).toEqual(['pip']);
    S().toggleControl(id, 'lyra'); S().toggleControl(id, 'pip');
    expect(save().controlled).toEqual(['lyra']);
  });

  it('una aventura propia se juega igual que la saga', () => {
    S().keepOwn({ ...SAGA.chapters[1], slug: 'propia' });
    expect(findStory('propia', S().own)?.chapters).toHaveLength(1);
    S().start('propia', ['lyra', 'sylva'], ['lyra']);
    S().beginChapter('propia');
    expect(S().saves.propia.phase).toBe('scene');
    S().removeOwn('propia');
    expect(S().saves.propia).toBeUndefined();
  });

  it('en combate nadie golpea fuera de su alcance', () => {
    S().start(id, ['lyra'], ['lyra']);
    S().beginChapter(id);
    S().closeNarration(id); S().choose(id, 0);
    S().closeNarration(id); S().choose(id, 2);
    const c = save().combat!;
    expect(c).toBeTruthy();
    // Turno de Lyra contra cada enemigo, con mucho y con ningún movimiento disponible.
    for (const foe of c.fighters.filter((x) => x.side === 'enemy')) for (const move of [0, 6, 30]) {
      const turn = c.fighters.findIndex((x) => x.id === 'lyra'), start = { ...c, turn, move, acted: false, result: null };
      const ready = targets(start).some((x) => x.id === foe.id);
      useStory.setState({ saves: { ...S().saves, [id]: { ...save(), combat: start } } });
      S().attack(id, foe.id);
      const after = save().combat!, lyra = after.fighters[turn];
      if (after.acted) expect(cellDistance(lyra.cell, foe.cell)).toBeLessThanOrEqual(lyra.range);
      else expect(lyra.cell).toEqual(start.fighters[turn].cell);
      if (move === 0) expect(after.acted).toBe(ready);
      if (move === 30) expect(after.acted).toBe(true);
    }
  });
});
