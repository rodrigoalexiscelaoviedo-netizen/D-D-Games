// La partida del modo historia: una sola persona (o varias en el mismo aparato), sin cuenta
// ni internet después de cargar. Se guarda sola en este dispositivo.

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AdventureModule, ModuleOption, ModuleScene } from '../content/modules/types';
import { OPTION_CHECKS, type OptionCheck, SAGA, type ChapterRecord, type Story } from '../content/saga';
import { PREMADE_HEROES, type PremadeHero } from '../content/premade-heroes';
import { buildLayout, type Cell, type Layout } from '../world3d/layout';
import { type Place, placeFor } from '../world3d/places';
import * as R from './rules';

export type Phase = 'intro' | 'scene' | 'chapter-end' | 'epilogue';

export interface Save {
  storyId: string;
  heroes: R.Hero[];
  /** A quién lleva la cámara. */
  leader: string;
  /** Héroes que maneja una persona en combate; el resto juega solo. */
  controlled: string[];
  chapter: number;
  phase: Phase;
  scene: string;
  /** El texto de la escena todavía está en pantalla. */
  narrating: boolean;
  flags: Record<string, boolean>;
  history: ChapterRecord[];
  /** Puntos ya usados: `escena/tipo:n`. */
  used: string[];
  /** Pistas y documentos encontrados, para releer. */
  journal: { title: string; text: string }[];
  combat: R.Combat | null;
  updated: number;
}

/** Historia armada con un solo módulo (creada por la persona o por la IA). */
export const storyFromModule = (m: AdventureModule): Story => ({
  id: m.slug, title: m.title, tagline: m.subtitle, pitch: m.synopsis, cover: m.cover, players: { min: 1, max: 5 }, duration: m.duration,
  themes: [], difficulty: m.level <= 2 ? 'Para empezar' : m.level <= 4 ? 'Media' : 'Exigente', heroes: ['lyra', 'brannoc', 'elowen', 'pip', 'sylva'], chapters: [m],
});

const sceneOf = (m: AdventureModule, key: string): ModuleScene => m.scenes.find((s) => s.key === key) ?? m.scenes[0];
const firstScene = (m: AdventureModule) => [...m.scenes].sort((a, b) => a.order - b.order)[0];

const layouts = new Map<string, { place: Place; layout: Layout }>();
/** Lugar y tablero de una escena; se calculan una vez para que el mundo no se arme de más. */
export function stageFor(m: AdventureModule, scene: ModuleScene) {
  const place = placeFor(m.slug, scene);
  let e = layouts.get(place.id);
  if (!e) { e = { place, layout: buildLayout(place) }; layouts.set(place.id, e); }
  return e;
}

export const optionCheck = (m: AdventureModule, scene: ModuleScene, i: number): OptionCheck | undefined => OPTION_CHECKS[`${m.slug}/${scene.key}/${i}`] ?? scene.options[i]?.check;
export const visibleOptions = (scene: ModuleScene, flags: Record<string, boolean>): { option: ModuleOption; index: number }[] =>
  scene.options.map((option, index) => ({ option, index })).filter(({ option }) => !option.requiresFlag || flags[option.requiresFlag]);

interface StoryState {
  saves: Record<string, Save>;
  /** Aventuras propias guardadas en este aparato. */
  own: Record<string, AdventureModule>;
  start(storyId: string, party: (string | PremadeHero)[], controlled: string[]): void;
  beginChapter(storyId: string): void;
  closeNarration(storyId: string): void;
  choose(storyId: string, option: number): void;
  markUsed(storyId: string, id: string, extra?: { note?: { title: string; text: string }; potions?: number }): void;
  setLeader(storyId: string, id: string): void;
  toggleControl(storyId: string, id: string): void;
  move(storyId: string, to: Cell): void;
  attack(storyId: string, target: string): void;
  ability(storyId: string, target?: string): void;
  dodge(storyId: string): void;
  potion(storyId: string): void;
  endTurn(storyId: string): void;
  deathSave(storyId: string): void;
  autoStep(storyId: string): void;
  finishCombat(storyId: string): void;
  retryCombat(storyId: string): void;
  nextChapter(storyId: string): void;
  remove(storyId: string): void;
  keepOwn(m: AdventureModule): void;
  removeOwn(slug: string): void;
}

export const findStory = (id: string, own: Record<string, AdventureModule>): Story | undefined =>
  id === SAGA.id ? SAGA : own[id] ? storyFromModule(own[id]) : undefined;

const memory = new Map<string, string>();
const storage = createJSONStorage(() => {
  try { localStorage.setItem('dnd_prueba', '1'); localStorage.removeItem('dnd_prueba'); return localStorage; } catch { /* sin almacenamiento */ }
  return { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); }, removeItem: (k: string) => { memory.delete(k); } };
});

export const useStory = create<StoryState>()(persist((set, get) => {
  const moduleAt = (s: Save) => findStory(s.storyId, get().own)!.chapters[s.chapter];
  const update = (id: string, fn: (s: Save, m: AdventureModule) => Partial<Save>) => {
    const s = get().saves[id];
    if (!s || !findStory(id, get().own)) return;
    set({ saves: { ...get().saves, [id]: { ...s, ...fn(s, moduleAt(s)), updated: Date.now() } } });
  };
  /** Entra a una escena: si es un combate, ya deja a todos en su lugar. */
  const enter = (s: Save, m: AdventureModule, key: string): Partial<Save> => {
    const scene = sceneOf(m, key);
    const fight = scene.type === 'combate' && scene.encounter;
    let heroes = s.heroes;
    if (scene.type === 'descanso') heroes = heroes.map((h) => R.levelTo(h, h.level));
    return { scene: scene.key, narrating: true, phase: 'scene', heroes, combat: fight ? R.startCombat(m, scene, stageFor(m, scene).layout, heroes, Math.random, s.flags) : null };
  };
  const combat = (id: string, fn: (c: R.Combat, s: Save, l: Layout) => R.Combat | { combat: R.Combat; heroes: R.Hero[] }) =>
    update(id, (s, m) => {
      if (!s.combat) return {};
      const r = fn(s.combat, s, stageFor(m, sceneOf(m, s.scene)).layout);
      return 'combat' in r ? { combat: r.combat, heroes: r.heroes } : { combat: r };
    });

  return {
    saves: {},
    own: {},
    start: (storyId, party, controlled) => {
      const story = findStory(storyId, get().own);
      if (!story) return;
      const heroes = party.map((p) => (typeof p === 'string' ? PREMADE_HEROES.find((h) => h.id === p) : p)).filter((h) => !!h).map((h) => R.heroFrom(h, story.chapters[0].level));
      if (!heroes.length) return;
      const mine = controlled.filter((c) => heroes.some((h) => h.id === c));
      const save: Save = {
        storyId, heroes, leader: mine[0] ?? heroes[0].id, controlled: mine.length ? mine : [heroes[0].id], chapter: 0, phase: 'intro', scene: firstScene(story.chapters[0]).key,
        narrating: true, flags: {}, history: [], used: [], journal: [], combat: null, updated: Date.now(),
      };
      set({ saves: { ...get().saves, [storyId]: save } });
    },
    beginChapter: (id) => update(id, (s, m) => enter(s, m, firstScene(m).key)),
    closeNarration: (id) => update(id, (s, m) => {
      const scene = sceneOf(m, s.scene);
      if (scene.options.length) return { narrating: false };
      // Escena final: el capítulo queda guardado en la historia.
      return { narrating: false, phase: 'chapter-end', history: [...s.history.filter((h) => h.slug !== m.slug), { slug: m.slug, ending: scene.ending ?? 'neutral', flags: s.flags }] };
    }),
    choose: (id, option) => update(id, (s, m) => {
      const o = sceneOf(m, s.scene).options[option];
      if (!o?.to) return {};
      const flags = o.setsFlag ? { ...s.flags, [o.setsFlag]: true } : s.flags;
      return { flags, ...enter({ ...s, flags }, m, o.to) };
    }),
    markUsed: (id, spot, extra) => update(id, (s) => ({
      used: s.used.includes(`${s.scene}/${spot}`) ? s.used : [...s.used, `${s.scene}/${spot}`],
      journal: extra?.note && !s.journal.some((j) => j.title === extra.note!.title) ? [...s.journal, extra.note] : s.journal,
      heroes: extra?.potions ? s.heroes.map((h) => ({ ...h, potions: h.potions + extra.potions! })) : s.heroes,
    })),
    setLeader: (id, leader) => update(id, () => ({ leader })),
    toggleControl: (id, hero) => update(id, (s) => {
      const on = s.controlled.includes(hero);
      if (on && s.controlled.length === 1) return {};
      return { controlled: on ? s.controlled.filter((c) => c !== hero) : [...s.controlled, hero] };
    }),
    move: (id, to) => combat(id, (c, _s, l) => R.moveTo(c, l, to)),
    // Si el enemigo no está al alcance pero se puede llegar, el héroe se acerca y ataca.
    attack: (id, target) => combat(id, (c, _s, l) => {
      if (c.acted || R.targets(c).some((t) => t.id === target)) return R.attack(c, target);
      const to = R.approach(c, l, target);
      return to ? R.attack(R.moveTo(c, l, to), target) : c;
    }),
    ability: (id, target) => combat(id, (c, s) => R.spendAbility(c, s.heroes, target)),
    dodge: (id) => combat(id, (c) => R.dodge(c)),
    potion: (id) => combat(id, (c, s) => R.drinkPotion(c, s.heroes)),
    endTurn: (id) => combat(id, (c) => R.endTurn(c)),
    deathSave: (id) => combat(id, (c) => { const n = R.deathSave(c); return n.result || R.current(n).hp > 0 ? n : R.endTurn(n); }),
    // Un paso del turno automático por llamada: moverse, golpear, terminar. La pantalla marca el ritmo.
    autoStep: (id) => combat(id, (c, s, l) => {
      if (c.result) return c;
      const f = R.current(c);
      if (R.isDown(f)) return R.endTurn(R.deathSave(c));
      if (c.acted) return R.endTurn(c);
      if (f.side === 'hero') {
        // Los compañeros curan cuando alguien está mal y usan su habilidad si suma.
        const h = s.heroes.find((x) => x.id === f.ref);
        const kind = h && R.kitOf(h.cls).ability.kind;
        const hurt = c.fighters.some((x) => x.side === 'hero' && !x.dead && x.hp < x.hpMax * 0.4);
        if (h && h.uses > 0) {
          if ((kind === 'heal-ally' && hurt) || (kind === 'heal-self' && f.hp < f.hpMax * 0.5)) { const r = R.spendAbility(c, s.heroes); if (r.combat !== c) return r; }
          if ((kind === 'rage' && !f.raging) || (kind === 'smite' && !f.smite && R.targets(c).length) || (kind === 'mark' && !f.marked) || (kind === 'hide' && !f.hidden && R.targets(c).length)) { const r = R.spendAbility(c, s.heroes); if (r.combat !== c) return r; }
        }
      }
      const { combat: moved, targetId } = R.autoMove(c, l);
      if (moved !== c) return moved;
      return targetId ? R.attack(c, targetId) : R.endTurn(c);
    }),
    finishCombat: (id) => update(id, (s, m) => {
      if (!s.combat?.result) return {};
      const won = s.combat.result === 'victory';
      const heroes = R.settle(s.combat, s.heroes).map(R.shortRest);
      const o = sceneOf(m, s.scene).options[won ? 0 : 1] ?? sceneOf(m, s.scene).options[0];
      const flags = o?.setsFlag ? { ...s.flags, [o.setsFlag]: true } : s.flags;
      if (!o?.to) return { combat: null, heroes, narrating: true };
      return { heroes, flags, ...enter({ ...s, heroes, flags }, m, o.to) };
    }),
    retryCombat: (id) => update(id, (s, m) => { const heroes = s.heroes.map((h) => R.levelTo(h, h.level)); return { heroes, ...enter({ ...s, heroes }, m, s.scene), narrating: false }; }),
    nextChapter: (id) => {
      const s = get().saves[id], story = s && findStory(id, get().own);
      if (!story) return;
      const next = s.chapter + 1;
      if (next >= story.chapters.length) { update(id, () => ({ phase: 'epilogue' })); return; }
      const m = story.chapters[next];
      set({ saves: { ...get().saves, [id]: { ...s, chapter: next, phase: 'intro', scene: firstScene(m).key, narrating: true, flags: {}, used: [], combat: null, heroes: s.heroes.map((h) => R.levelTo(h, Math.max(h.level, m.level))), updated: Date.now() } } });
    },
    remove: (id) => { const { [id]: _gone, ...saves } = get().saves; set({ saves }); },
    keepOwn: (m) => set({ own: { ...get().own, [m.slug]: m } }),
    removeOwn: (slug) => { const { [slug]: _m, ...own } = get().own, { [slug]: _s, ...saves } = get().saves; set({ own, saves }); },
  };
}, { name: 'dnd_historia', version: 1, storage, partialize: ({ saves, own }) => ({ saves, own }) }));

export { sceneOf };
