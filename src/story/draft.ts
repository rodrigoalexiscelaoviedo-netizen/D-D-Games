// Convierte un borrador (de la IA o del armador sin IA) en una aventura jugable:
// repara enlaces, completa enemigos y garantiza que siempre se pueda llegar a un final.

import type { AdventureModule, ModuleMonster, ModuleOption, ModuleScene } from '../content/modules/types';
import { validateModule } from '../content/modules';
import { PLACE_OPTIONS } from '../world3d/places';

const foe = (name: string, hp: number, armor_class: number, dexterity: number, damage_dice: number, attack_bonus: number, challenge_rating: number, xp_value: number, description: string): ModuleMonster =>
  ({ name, hp, armor_class, dexterity, damage_dice, attack_bonus, challenge_rating, xp_value, description, portrait_seed: name.toLowerCase().replace(/ /g, '-') });
export const FOES: ModuleMonster[] = [
  foe('Lobo', 11, 13, 15, 8, 4, 0.25, 50, 'Caza en manada.'), foe('Rata gigante', 7, 12, 15, 4, 4, 0.125, 25, 'Una rata del tamaño de un perro.'),
  foe('Kobold', 5, 12, 15, 4, 4, 0.125, 25, 'Reptil pequeño y astuto. Ataca en grupo.'), foe('Goblin', 7, 15, 14, 6, 4, 0.25, 50, 'Pequeño, rápido y tramposo.'),
  foe('Bandido', 11, 12, 12, 6, 3, 0.125, 25, 'Asalta a quien pasa.'), foe('Cultista', 9, 12, 12, 6, 3, 0.125, 25, 'Haría cualquier cosa por su culto.'),
  foe('Esqueleto', 13, 13, 14, 6, 4, 0.25, 50, 'Huesos que siguen una orden vieja.'), foe('Necrófago', 22, 12, 15, 8, 4, 1, 200, 'Muerto viviente hambriento.'),
  foe('Orco', 15, 13, 12, 10, 5, 0.5, 100, 'Fuerte y directo.'), foe('Armadura animada', 33, 18, 11, 6, 4, 1, 200, 'Una armadura vacía movida por magia.'),
  foe('Gárgola', 52, 15, 11, 6, 4, 2, 450, 'Piedra que despierta.'), foe('Ogro', 59, 11, 8, 10, 6, 2, 450, 'Enorme y siempre con hambre.'),
];

export interface Draft {
  title?: string; subtitle?: string; synopsis?: string;
  scenes?: {
    key?: string; type?: string; title?: string; place?: string; readAloud?: string; dmText?: string; foe?: string; foeName?: string; foeCount?: number;
    npcs?: { name?: string; role?: string; voice?: string; greeting?: string; topics?: { ask?: string; answer?: string }[] }[];
    checks?: { skill?: string; dc?: number; success?: string; failure?: string }[]; documents?: { title?: string; text?: string }[]; treasure?: string[];
    options?: { label?: string; to?: string; skill?: string; dc?: number; failText?: string }[]; ending?: string;
  }[];
}

const TYPES = ['narracion', 'decision', 'tirada', 'combate', 'descanso'];
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (s: string) => plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'aventura';
const text = (v: unknown, max = 4000) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/\\n/g, '\n').replace(/([^\n])\n([^\n])/g, '$1\n\n$2').trim().slice(0, max) : '');
const dcOf = (n: unknown) => Math.min(18, Math.max(8, Math.round(Number(n)) || 12));

/** Cuántos enemigos aguanta un grupo de cuatro según el nivel: un combate difícil, no imposible. */
export const fairCount = (m: ModuleMonster, level: number, want: number) => Math.min(6, Math.max(1, Math.min(want, Math.floor((20 + level * 22) / (m.hp * (0.55 + m.damage_dice * 0.05))) || 1)));

export function toModule(draft: Draft, level: number): AdventureModule {
  const raw = (draft.scenes ?? []).filter((s) => s && (s.title || s.readAloud));
  if (raw.length < 3) throw new Error('El borrador llegó incompleto. Probá de nuevo.');
  const title = text(draft.title, 90) || 'Aventura sin nombre';
  const used = new Set<string>(), rename = new Map<string, string>();
  const keys = raw.map((s, i) => { let k = slugify(s.key || s.title || `escena-${i + 1}`); while (used.has(k)) k += '-b'; used.add(k); if (s.key && !rename.has(s.key)) rename.set(s.key, k); return k; });
  const monsters = new Map<string, ModuleMonster>();
  const isEnd = (i: number) => ['victory', 'neutral', 'defeat'].includes(raw[i].ending ?? '') && !(raw[i].options?.length);

  const scenes = raw.map((s, i): ModuleScene => {
    let type = (TYPES.includes(s.type ?? '') ? s.type : 'narracion') as ModuleScene['type'];
    const base = type === 'combate' ? FOES.find((f) => plain(f.name) === plain(s.foe ?? '')) ?? FOES.find((f) => plain(s.foe ?? s.foeName ?? '').includes(plain(f.name))) ?? FOES[4] : undefined;
    const next = keys[Math.min(i + 1, keys.length - 1)];
    let options: ModuleOption[] = (s.options ?? []).filter((o) => o?.label).map((o) => ({ label: text(o.label, 140), to: rename.get(o.to ?? '') ?? (used.has(slugify(o.to ?? '')) ? slugify(o.to!) : next), ...(o.skill && text(o.failText) ? { check: { skill: text(o.skill, 30), dc: dcOf(o.dc), fallback: -1, failText: text(o.failText, 400) } } : {}) }));
    if (isEnd(i)) options = [];
    if (base) {
      // Victoria y derrota, sin dados de por medio.
      options = options.slice(0, 2).map(({ label, to }) => ({ label, to }));
      while (options.length < 2) options.push({ label: options.length ? 'Los vencen, pero la historia sigue' : 'Ganan el combate', to: next });
    } else if (options.length === 0 && !isEnd(i) && i < raw.length - 1) options = [{ label: 'Seguir adelante', to: next }];
    options.forEach((o) => { if (o.check) { const f = options.findIndex((x) => x !== o && !x.check && x.to !== o.to); if (f < 0) delete o.check; else o.check.fallback = f; } });
    if (!base && type === 'combate') type = 'narracion';
    let encounter: ModuleScene['encounter'];
    if (base) {
      // El tipo de enemigo queda en el nombre: así se dibuja como corresponde.
      const own = text(s.foeName, 40), name = own && plain(own) !== plain(base.name) ? (plain(own).includes(plain(base.name).split(' ')[0]) ? own : `${own} (${base.name.toLowerCase()})`) : base.name;
      monsters.set(name, { ...base, name });
      encounter = { monster: name, count: fairCount(base, level, Math.round(Number(s.foeCount)) || 1) };
    }
    return {
      key: keys[i], order: i + 1, type, title: text(s.title, 90) || `Escena ${i + 1}`, place: PLACE_OPTIONS.some((p) => p.id === s.place) ? s.place : undefined,
      readAloud: text(s.readAloud) || text(s.title), dmText: text(s.dmText) || 'Sin notas.', encounter, options,
      npcs: (s.npcs ?? []).filter((n) => n?.name).slice(0, 3).map((n) => ({ name: text(n.name, 50), role: text(n.role, 80), voice: text(n.voice, 200), dialogue: { greeting: text(n.greeting, 600) || `${text(n.name, 50)} los mira en silencio.`, topics: (n.topics ?? []).filter((t) => t?.ask && t.answer).slice(0, 4).map((t) => ({ ask: text(t.ask, 120), answer: text(t.answer, 900) })) } })),
      checks: type === 'combate' ? [] : (s.checks ?? []).filter((c) => c?.skill && c.success).slice(0, 3).map((c) => ({ skill: text(c.skill, 30), dc: dcOf(c.dc), success: text(c.success, 900), failure: text(c.failure, 900) || 'No encuentran nada fuera de lo común.' })),
      handouts: (s.documents ?? []).filter((d) => d?.title && d.text).slice(0, 2).map((d, k) => ({ id: `${keys[i]}-${k}`, title: text(d.title, 80), kind: 'letter' as const, text: text(d.text, 1500) })),
      treasure: (s.treasure ?? []).map((t) => text(t, 200)).filter(Boolean).slice(0, 4),
      ...(options.length === 0 ? { ending: (isEnd(i) ? s.ending : 'neutral') as ModuleScene['ending'] } : {}),
    };
  });

  repair(scenes);
  const mod: AdventureModule = {
    slug: `${slugify(title)}-${Date.now().toString(36)}`, title, subtitle: text(draft.subtitle, 120) || 'Una aventura propia', level, players: '1 a 5', duration: scenes.length > 9 ? '2 o 3 sesiones' : '1 o 2 sesiones',
    synopsis: text(draft.synopsis, 700) || scenes[0].readAloud.slice(0, 300), accent: '#c9a24b', monsters: [...monsters.values()], scenes,
  };
  const errors = validateModule(mod);
  if (errors.length) throw new Error(`El borrador tiene un problema: ${errors[0]}`);
  return mod;
}

const graph = (scenes: ModuleScene[]) => new Map(scenes.map((s) => [s.key, s]));
export function reachableFrom(scenes: ModuleScene[], start = scenes[0]?.key): Set<string> {
  const by = graph(scenes), seen = new Set<string>(), stack = start ? [start] : [];
  while (stack.length) { const k = stack.pop()!; if (seen.has(k)) continue; seen.add(k); by.get(k)?.options.forEach((o) => o.to && stack.push(o.to)); }
  return seen;
}

/** Suma un final si falta y corta los laberintos sin salida; saca lo que nadie puede alcanzar. */
export function repair(scenes: ModuleScene[]) {
  if (!scenes.some((s) => !s.options.length)) scenes.push({ key: 'final', order: scenes.length + 1, type: 'narracion', title: 'El final del camino', readAloud: 'Lo peor quedó atrás. Lo que hicieron acá se va a contar por mucho tiempo.', dmText: 'Repasen juntos lo que pasó.', options: [], ending: 'victory' });
  const end = scenes.find((s) => !s.options.length && s.ending === 'victory') ?? scenes.find((s) => !s.options.length)!;
  const canEnd = (k: string) => { const r = reachableFrom(scenes, k); return scenes.some((s) => r.has(s.key) && !s.options.length); };
  for (const s of scenes) {
    if (!s.options.length || canEnd(s.key)) continue;
    if (s.type === 'combate') s.options[0].to = end.key; else s.options.push({ label: 'Terminar lo que vinieron a hacer', to: end.key });
  }
  const seen = reachableFrom(scenes);
  for (let i = scenes.length - 1; i >= 0; i--) if (!seen.has(scenes[i].key)) scenes.splice(i, 1);
  scenes.forEach((s, i) => { s.order = i + 1; });
}

// ── Armador sin IA ──────────────────────────────────────────────────────────────────────
export const GOALS = { rescatar: 'Rescatar a alguien', recuperar: 'Recuperar algo robado', detener: 'Detener un ritual' } as const;
export interface Recipe { title: string; goal: keyof typeof GOALS; who: string; town: string; lair: string; foe: string; level: number }

export function fromRecipe(r: Recipe): AdventureModule {
  const who = r.who.trim() || { rescatar: 'la hija del molinero', recuperar: 'la campana de plata', detener: 'el rito de la luna negra' }[r.goal];
  const need = { rescatar: `Desapareció ${who}`, recuperar: `Robaron ${who}`, detener: `Alguien prepara ${who}` }[r.goal];
  const done = { rescatar: `${who[0].toUpperCase()}${who.slice(1)} vuelve a casa`, recuperar: `${who[0].toUpperCase()}${who.slice(1)} vuelve a su lugar`, detener: `Se apaga ${who}` }[r.goal];
  const lairName = PLACE_OPTIONS.find((p) => p.id === r.lair)?.label.toLowerCase() ?? 'la guarida', foeName = r.foe.toLowerCase();
  return toModule({
    title: r.title.trim() || need, subtitle: GOALS[r.goal], synopsis: `${need}. Las huellas terminan donde nadie quiere ir (${lairName}), y alguien del pueblo sabe más de lo que dice.`,
    scenes: [
      { key: 'pedido', type: 'decision', title: 'Un pedido de ayuda', place: r.town, ending: 'none', dmText: 'Tomasa no cuenta todo: el aviso anónimo que recibió hace tres días le daba vergüenza. Si le preguntan con paciencia, lo muestra.',
        readAloud: `La gente habla en voz baja y se calla cuando ustedes pasan. En una puerta alguien clavó una cinta roja, la señal de que en esa casa falta algo.\n\nUna mujer con las manos manchadas de harina les corta el paso. "${need}", dice. "Fue hace dos noches. Nadie quiere ir a buscar. Ustedes tienen cara de no saber todavía por qué."`,
        npcs: [{ name: 'Tomasa Ferrer', role: 'Panadera', voice: 'Rápida y práctica.', greeting: '"Pregunten lo que quieran, pero caminando. Cada hora cuenta."', topics: [{ ask: '¿Qué pasó esa noche?', answer: '"Los perros no ladraron. Ni uno. O conocían a quien vino, o le tenían demasiado miedo."' }, { ask: '¿Quién podría haber sido?', answer: `"Dicen que de noche se ven luces en un lugar que todos evitamos: ${lairName}. Y que Oriol, el del camino, vende silencio más caro que verduras."` }] }],
        checks: [{ skill: 'Percepción', dc: 11, success: 'Bajo el barro seco hay huellas de a pares: alguien cargaba peso y otra persona iba adelante, sin dudar del camino. Alguien los guió.', failure: 'Hay demasiadas pisadas encima. Solo está claro que salieron hacia el camino.' }],
        options: [{ label: 'Seguir las huellas por el camino', to: 'camino' }, { label: 'Encarar a Oriol antes de salir', to: 'oriol' }] },
      { key: 'oriol', type: 'decision', title: 'El que vende silencio', place: 'taberna', ending: 'none', dmText: 'Oriol guió a los culpables por una deuda. Está arrepentido y ayuda si ve una salida.',
        readAloud: 'Oriol está en la mesa del fondo, con la espalda contra la pared y un plato que no tocó. Cuando los ve, mira primero la puerta y después sus manos.\n\nTiene barro del camino en las botas. Todavía está húmedo.',
        npcs: [{ name: 'Oriol Mata', role: 'Vendedor con deudas', voice: 'Habla mirando el plato.', greeting: '"No sé nada. Y si supiera, tampoco."', topics: [{ ask: '¿De dónde salió ese barro?', answer: '"Me dijeron que solo era mostrar el camino. Que nadie iba a salir lastimado." Se tapa la cara. "Hay una entrada que no vigilan."' }, { ask: '¿A quién le debés plata?', answer: '"A gente que no manda cartas. Manda visitas."' }] }],
        options: [{ label: 'Convencerlo de que los lleve por la entrada sin vigilar', to: 'guarida', skill: 'Persuasión', dc: 12, failText: 'Oriol se levanta de golpe y la silla cae. "Vayan por el camino, como todos." Y se va.' }, { label: 'Dejarlo y salir al camino', to: 'camino' }] },
      { key: 'camino', type: 'combate', title: 'No están solos', place: 'camino', foe: r.foe, foeCount: 3, ending: 'none', dmText: 'Son los que cuidan el paso. Uno lleva una llave atada al cuello.',
        readAloud: `El camino se angosta entre piedras altas. Los pájaros dejan de cantar todos a la vez.\n\nAlgo se mueve a la izquierda. Y algo más, atrás. El primer ${foeName} sale al paso sin apuro, como quien ya hizo esto muchas veces.`,
        options: [{ label: 'Encuentran la llave y siguen hasta la guarida', to: 'guarida' }, { label: 'Despiertan maniatados, ya adentro', to: 'celda' }] },
      { key: 'celda', type: 'tirada', title: 'Del lado equivocado de la puerta', place: 'celda', ending: 'none', dmText: 'La guardia es floja: creen que ya ganaron.', readAloud: 'Huele a humedad y a sebo. Les sacaron poco: tenían apuro, o no los creyeron peligrosos.\n\nAlguien talló rayas en la pared, de a cinco. Las últimas son recientes.',
        checks: [{ skill: 'Investigación', dc: 11, success: 'Detrás de las rayas hay una piedra floja, y detrás un clavo largo. La cerradura cede.', failure: 'La puerta está vieja: con paciencia, las bisagras se vencen igual.' }], options: [{ label: 'Salir en silencio hacia el corazón de la guarida', to: 'guarida' }] },
      { key: 'guarida', type: 'decision', title: 'La guarida', place: r.lair, ending: 'none', dmText: `Acá está lo que buscan (${who}). Quien manda se llama Vera Lanza y no disfruta de esto: paga una deuda más vieja que ella.`,
        readAloud: `Las huellas terminan acá: ${lairName}. Hay velas nuevas sobre cera de muchos años: esto no empezó hace dos noches.\n\nUna mujer de pelo gris los espera de pie, sola, con las palmas a la vista. "Llegaron antes de lo que pensaba", dice. "Todavía podemos hablar."`,
        npcs: [{ name: 'Vera Lanza', role: 'Jefa de la banda', voice: 'Serena, cansada.', greeting: '"No les voy a decir que tengo razón. Les voy a decir por qué."', topics: [{ ask: '¿Por qué lo hiciste?', answer: '"El pueblo le prometió algo a lo que duerme acá abajo. Hace cien años que nadie cumple. Yo solo vine a pagar."' }, { ask: '¿Qué duerme acá abajo?', answer: '"Un guardián. Mientras esté dormido, no hay problema. No griten."' }] }],
        checks: [{ skill: 'Historia', dc: 13, success: 'Los signos de la pared son un contrato, no una maldición. Y tiene una cláusula de salida: se rompe si las dos partes lo dicen en voz alta.', failure: 'Son signos muy viejos. Alguien los repasó con tinta hace poco.' }], documents: [{ title: 'Aviso sin firma', text: 'Tomasa:\n\nCumplan lo que firmaron sus abuelos o lo voy a cobrar yo. No quiero lastimar a nadie. Tienen tres días.' }],
        options: [{ label: 'Proponerle romper el contrato entre todos', to: 'acuerdo', skill: 'Persuasión', dc: 13, failText: 'Vera casi dice que sí. Pero la voz de ustedes retumba de más, y abajo algo contesta.' }, { label: 'Tomar lo que vinieron a buscar por la fuerza', to: 'guardian' }] },
      { key: 'guardian', type: 'combate', title: 'Lo que dormía abajo', place: r.lair, foe: r.level >= 3 ? 'gárgola' : 'armadura animada', foeName: 'Guardián de piedra (gárgola)', foeCount: 1, ending: 'none', dmText: 'El guardián no odia a nadie: hace cumplir el contrato.', readAloud: 'El suelo tiembla una vez, como un corazón. El polvo se levanta y no vuelve a caer.\n\nLa figura del rincón nunca fue una estatua. Gira la cabeza hacia ustedes, y sus ojos se encienden.', options: [{ label: 'El guardián se deshace en polvo', to: 'final-bueno' }, { label: 'Tienen que huir', to: 'final-malo' }] },
      { key: 'acuerdo', type: 'narracion', title: 'Palabras viejas', place: r.lair, ending: 'none', dmText: 'Dejen que cada persona diga una frase del final del contrato.', readAloud: 'Vera lee primero. La voz le tiembla en la última línea. Después leen ustedes.\n\nLas velas se inclinan todas juntas, como si alguien soltara el aire después de cien años. Abajo, algo se acomoda y vuelve a dormirse. Esta vez, del todo.', treasure: ['Un anillo de plata que Vera deja sobre la mesa (50 monedas de oro)'], options: [{ label: 'Volver al pueblo', to: 'final-bueno' }] },
      { key: 'final-bueno', type: 'narracion', title: 'La cinta roja', place: r.town, options: [], ending: 'victory', dmText: 'Cierre feliz. Pregunten a cada persona qué hace su personaje esa noche.', readAloud: `${done}. Tomasa no dice nada: saca la cinta de la puerta y se la guarda en el bolsillo.\n\nEsa noche hay pan para todos. Y por primera vez en mucho tiempo, los perros ladran tranquilos.` },
      { key: 'final-malo', type: 'narracion', title: 'Lo que queda pendiente', place: 'colina', options: [], ending: 'defeat', dmText: 'Una derrota que deja una puerta abierta a otra aventura.', readAloud: 'Desde la colina se ve la luz, allá abajo. No se apaga en toda la noche.\n\nNo lograron lo que vinieron a hacer. Pero ahora saben qué hay ahí, y saben su nombre. Van a volver.' },
    ],
  }, r.level);
}
