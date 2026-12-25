// Pantalla de juego del modo historia: el mundo 3D y encima la narración, las charlas,
// las pruebas con dados y el combate guiado.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { chapterIntro, DIALOGUES, genericDialogue, sagaEpilogue, SAGA, type Dialogue } from '../content/saga';
import { HERO_LOOKS, characterLook, monsterLook, npcLook } from '../world3d/actors';
import { partyCells, placeHotspots, type Cell } from '../world3d/layout';
import type { ActorView, Stage } from '../world3d/stage';
import { isTouch, supports3D } from '../world3d/settings';
import { audioManager } from '../lib/audio';
import { monsterPortrait } from '../lib/creature-images';
import * as R from './rules';
import { findStory, optionCheck, type Save, sceneOf, stageFor, useStory, visibleOptions } from './store';
import { CameraPicker, D20, Panel, Prose, ViewMenu } from './StoryParts';
import './story.css';

const View3D = lazy(() => import('../world3d/View3D'));

export const VERB: Record<string, string> = {
  Percepción: 'Mirar con atención', Investigación: 'Investigar', Religión: 'Examinar los símbolos', Arcanos: 'Estudiar la magia', 'C. Arcano': 'Estudiar la magia', Historia: 'Recordar la historia', Sigilo: 'Moverse en silencio',
  Atletismo: 'Hacer fuerza', Acrobacias: 'Hacer equilibrio', Supervivencia: 'Seguir el rastro', Medicina: 'Revisar el cuerpo', Naturaleza: 'Estudiar el terreno', Perspicacia: 'Leer sus intenciones', Persuasión: 'Convencer', Engaño: 'Engañar', Intimidación: 'Imponerse', 'Juego de Manos': 'Usar las manos',
};

/** Una prueba con dado que espera a que alguien la tire. */
export interface RollRequest { title: string; skill: string; dc: number; text?: string; done: (r: R.CheckResult) => void; outcome?: (r: R.CheckResult) => string }

type Open =
  | { kind: 'talk'; id: string; name: string; role: string; d: Dialogue; said: string; asked: number[] }
  | ({ kind: 'roll' } & RollRequest)
  | { kind: 'read'; title: string; text: string; signature?: string }
  | { kind: 'options' } | { kind: 'journal' } | { kind: 'help' } | null;

export function StoryScreen() {
  const { storyId = SAGA.id } = useParams();
  const navigate = useNavigate();
  const own = useStory((s) => s.own);
  const save = useStory((s) => s.saves[storyId]);
  const story = useMemo(() => findStory(storyId, own), [storyId, own]);
  useEffect(() => { if (!story || !save) navigate('/historia', { replace: true }); }, [story, save, navigate]);
  if (!story || !save) return null;

  const mod = story.chapters[save.chapter];
  const numeral = ['I', 'II', 'III', 'IV', 'V', 'VI'][save.chapter] ?? String(save.chapter + 1);
  if (save.phase === 'intro') {
    const intro = story.id === SAGA.id ? chapterIntro(save.chapter, save.history) : { title: story.title, text: story.pitch };
    return (
      <Interlude image={mod.cover} eyebrow={story.chapters.length > 1 ? `Capítulo ${numeral} · ${mod.title}` : 'Tu aventura'} title={intro.title} text={intro.text} onExit={() => navigate('/')}>
        <button className="st-btn is-main" autoFocus onClick={() => useStory.getState().beginChapter(storyId)}>Entrar en la historia</button>
      </Interlude>
    );
  }
  if (save.phase === 'chapter-end') {
    const end = save.history[save.history.length - 1]?.ending, more = save.chapter + 1 < story.chapters.length;
    return (
      <Interlude image={mod.cover} eyebrow={`Fin del capítulo ${numeral}`} title={mod.title} onExit={() => navigate('/')}
        text={`${end === 'victory' ? 'Lo lograron.' : end === 'defeat' ? 'No salió como esperaban, y aun así la historia sigue.' : 'Lo lograron, y no fue gratis.'} ${more ? 'La partida quedó guardada: pueden parar acá y seguir otro día. Lo que decidieron se va a recordar en el próximo capítulo.' : 'Las consecuencias de sus decisiones ya están en marcha.'}`}>
        <button className="st-btn is-main" autoFocus onClick={() => useStory.getState().nextChapter(storyId)}>{more ? `Seguir con ${story.chapters[save.chapter + 1].title}` : 'Ver el final'}</button>
        <button className="st-btn" onClick={() => navigate('/')}>Guardar y salir</button>
      </Interlude>
    );
  }
  if (save.phase === 'epilogue') {
    const e = story.id === SAGA.id ? sagaEpilogue(save.history) : { title: 'Fin', text: `Así termina ${story.title}.` };
    return (
      <Interlude image={story.chapters[story.chapters.length - 1].cover} eyebrow={story.title} title={e.title} text={e.text} onExit={() => navigate('/')}>
        <button className="st-btn is-main" onClick={() => navigate('/')}>Volver al inicio</button>
      </Interlude>
    );
  }
  return <Play key={`${storyId}/${save.chapter}`} save={save} storyId={storyId} chapterLabel={story.chapters.length > 1 ? `Capítulo ${numeral}` : story.title} />;
}

function Interlude({ image, eyebrow, title, text, children, onExit }: { image?: string; eyebrow: string; title: string; text: string; children: React.ReactNode; onExit(): void }) {
  return (
    <main className="st-interlude">
      {image && <img src={image} alt="" />}
      <div className="st-interlude-text">
        <p className="st-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <Prose text={text} />
        <div className="st-row">{children}</div>
      </div>
      <button className="st-exit" onClick={onExit}>Salir</button>
    </main>
  );
}

function Play({ save, storyId, chapterLabel }: { save: Save; storyId: string; chapterLabel: string }) {
  const navigate = useNavigate();
  const act = useStory.getState();
  const story = findStory(storyId, act.own)!;
  const mod = story.chapters[save.chapter], scene = sceneOf(mod, save.scene);
  const { place, layout } = stageFor(mod, scene);
  const [open, setOpen] = useState<Open>(null);
  const [near, setNear] = useState<string | null>(null);
  const [seenHelp, setSeenHelp] = useState(() => { try { return localStorage.getItem('dnd_ayuda_3d') === '1'; } catch { return true; } });
  const stage = useRef<Stage | null>(null);
  const c = save.combat;
  const fighting = !!c;
  const flat = !supports3D();

  useEffect(() => { setOpen(null); setNear(null); }, [scene.key]);
  useEffect(() => { audioManager.playAmbient(scene.ambient ?? (place.mood.enclosed ? 'dungeon' : 'forest')); }, [scene.key, scene.ambient, place]);
  useEffect(() => () => audioManager.stopAmbient(), []);

  // ── Exploración ────────────────────────────────────────────────────────────────────────
  const exits = useMemo(() => visibleOptions(scene, save.flags), [scene, save.flags]);
  const spots = useMemo(() => (fighting ? [] : placeHotspots(layout, scene, exits.map(({ option, index }) => ({ index, label: option.label })))
    .map((h) => ({ ...h, label: h.kind === 'check' ? VERB[scene.checks![h.index].skill] ?? 'Investigar' : h.label, done: save.used.includes(`${scene.key}/${h.id}`) && h.kind !== 'npc' }))), [fighting, layout, scene, exits, save.used]);
  const finds = spots.filter((s) => s.kind !== 'exit' && s.kind !== 'npc');

  const roll = useCallback((o: RollRequest) => setOpen({ kind: 'roll', ...o }), []);
  const take = useCallback((index: number) => {
    const check = optionCheck(mod, scene, index);
    if (!check) { act.choose(storyId, index); return; }
    roll({
      title: scene.options[index].label, skill: check.skill, dc: check.dc, text: 'Esto puede salir mal. Un dado decide.',
      outcome: (r) => (r.ok ? 'Sale bien.' : check.failText), done: (r) => act.choose(storyId, r.ok ? index : check.fallback),
    });
  }, [mod, scene, act, storyId, roll]);

  const interact = useCallback((id: string) => {
    const h = spots.find((s) => s.id === id);
    if (!h || h.done) return;
    if (h.kind === 'exit') take(h.index);
    else if (h.kind === 'npc') {
      const n = scene.npcs![h.index], d = n.dialogue ?? DIALOGUES[n.name] ?? genericDialogue(n.role, n.voice);
      setOpen({ kind: 'talk', id, name: n.name, role: n.role, d, said: d.greeting, asked: [] });
    } else if (h.kind === 'check') {
      const k = scene.checks![h.index];
      roll({
        title: h.label, skill: k.skill, dc: k.dc, outcome: (r) => (r.ok ? k.success : k.failure),
        done: (r) => { act.markUsed(storyId, id, r.ok ? { note: { title: h.label, text: k.success } } : undefined); setOpen(null); },
      });
    } else if (h.kind === 'handout') {
      const t = scene.handouts![h.index];
      act.markUsed(storyId, id, { note: { title: t.title, text: t.text } });
      setOpen({ kind: 'read', title: t.title, text: t.text, signature: t.signature });
    } else {
      const text = scene.treasure!.join('\n\n');
      act.markUsed(storyId, id, { note: { title: `Hallazgo: ${scene.title}`, text }, potions: 1 });
      setOpen({ kind: 'read', title: 'Encontraron algo', text: `${text}\n\nAdemás, cada uno se guarda una poción de curación.` });
    }
  }, [spots, scene, take, roll, act, storyId]);

  // Primer plano de quien habla.
  const talking = open?.kind === 'talk' ? open.id : null;
  useEffect(() => { if (stage.current) stage.current.photo = talking ? { id: talking, dist: 1.75, angle: 0.36, height: 0.92, drop: innerWidth < innerHeight ? 0.42 : 0.3, fov: innerWidth < innerHeight ? 58 : 40 } : null; }, [talking]);

  // ── Combate ────────────────────────────────────────────────────────────────────────────
  const turn = c ? R.current(c) : null;
  const mine = !!turn && turn.side === 'hero' && save.controlled.includes(turn.ref) && !c!.result;
  const manual = mine && turn!.hp > 0;
  const paused = save.narrating || !!open;
  const sceneId = `${mod.slug}/${place.id}/${c ? scene.key : 'explora-' + scene.key}`;
  // Nadie juega su turno mientras el lugar todavía se está cargando.
  const [world, setWorld] = useState('');
  const waiting = !flat && world !== sceneId;
  useEffect(() => {
    if (!c || c.result || paused || waiting || manual || (mine && turn && R.isDown(turn))) return;
    const t = setTimeout(() => act.autoStep(storyId), c.acted ? 950 : 780);
    return () => clearTimeout(t);
  }, [c, paused, waiting, manual, mine, turn, act, storyId]);
  const lastSound = useRef(-1);
  useEffect(() => {
    const e = c?.log[c.log.length - 1];
    if (!e || e.n === lastSound.current) return;
    lastSound.current = e.n;
    if (e.kind === 'attack') { audioManager.playEffect('dice'); const t = setTimeout(() => audioManager.playEffect(e.crit ? 'crit' : e.hit ? 'hit' : 'miss'), 450); return () => clearTimeout(t); }
    if (e.kind === 'heal') audioManager.playEffect('heal');
  }, [c]);

  const reach = useMemo<Cell[]>(() => (manual && c!.move > 0 && !paused ? [...R.canReach(c!, layout)].filter(([, k]) => k > 0).map(([i]) => ({ x: i % layout.cols, y: Math.floor(i / layout.cols) })) : []), [manual, c, layout, paused]);
  // Primero quienes ya están al alcance; después, a quienes se puede llegar caminando este turno.
  const near3 = useMemo(() => (manual && !c!.acted && !paused ? R.targets(c!).map((f) => f.id) : []), [manual, c, paused]);
  const targets = useMemo(() => (manual && !c!.acted && !paused ? [...near3, ...c!.fighters.filter((f) => f.side === 'enemy' && !near3.includes(f.id) && R.approach(c!, layout, f.id)).map((f) => f.id)] : []), [manual, c, paused, near3, layout]);

  const lookOf = (h: R.Hero) => HERO_LOOKS[h.id] ?? characterLook({ name: h.name, class: h.cls, race: h.race });
  const actors = useMemo<ActorView[]>(() => {
    if (c) {
      return c.fighters.filter((f) => !f.fled).map((f) => ({
        id: f.id, name: f.name, cell: f.cell, side: f.side, hp: f.hp, hpMax: f.hpMax, look: f.side === 'hero' ? lookOf(save.heroes.find((h) => h.id === f.ref)!) : monsterLook(f.ref),
        pose: f.dead ? 'dead' as const : f.hp <= 0 ? 'down' as const : 'combat' as const,
      }));
    }
    const party = [...save.heroes].sort((a, b) => Number(b.id === save.leader) - Number(a.id === save.leader));
    const cells = partyCells(layout, party.length);
    return [
      ...party.map((h, i): ActorView => ({ id: h.id, name: h.name, look: lookOf(h), side: 'hero', cell: cells[i] })),
      ...(scene.npcs ?? []).map((n, i): ActorView => ({ id: `npc:${i}`, name: n.name, look: npcLook(n.name, n.role), side: 'npc', cell: spots.find((s) => s.id === `npc:${i}`)?.cell ?? layout.spawn, pose: 'idle' })),
    ];
  }, [c, save.heroes, save.leader, scene, spots, layout]);

  const focus = c ? (turn && turn.side === 'hero' && save.controlled.includes(turn.ref) ? turn.id : save.leader) : save.leader;
  const view = { actors, focus, explore: !c, hotspots: spots, reach, targets, active: turn?.id, frozen: paused };
  const act2 = {
    cell: (cell: Cell) => { if (manual && !paused) act.move(storyId, cell); },
    actor: (id: string) => { if (manual && targets.includes(id)) act.attack(storyId, id); },
  };
  const dismissHelp = () => { setSeenHelp(true); setOpen(null); try { localStorage.setItem('dnd_ayuda_3d', '1'); } catch { /* sin almacenamiento */ } };
  const spot = spots.find((s) => s.id === near);
  const showHelp = !save.narrating && !c && (!seenHelp || open?.kind === 'help');

  const hud = (
    <>
      <header className="st-top">
        <div className={`st-where ${c ? 'is-fight' : ''}`}><span>{chapterLabel}</span><strong>{scene.title}</strong></div>
        <div className="st-tools">
          <CameraPicker />
          <ViewMenu onHelp={() => setOpen({ kind: 'help' })} onJournal={() => setOpen({ kind: 'journal' })} notes={save.journal.length} onExit={() => navigate('/')} />
        </div>
      </header>

      {c && <Initiative c={c} heroes={save.heroes} />}
      {!c && !paused && <Party save={save} onPick={(id) => act.setLeader(storyId, id)} />}

      {save.narrating ? (
        <Narration key={scene.key} title={scene.title} image={flat ? scene.image : undefined} text={scene.readAloud} last={c ? '¡A combatir!' : scene.options.length ? 'Explorar' : 'Cerrar el capítulo'} onDone={() => act.closeNarration(storyId)} />
      ) : showHelp ? (
        <Panel title="Cómo se juega" onClose={dismissHelp}>
          <ul className="st-help">
            {isTouch()
              ? <><li><b>Caminar:</b> usá la palanca de abajo a la izquierda, o tocá un lugar del suelo.</li><li><b>Mirar:</b> arrastrá el dedo por la pantalla. Con dos dedos acercás o alejás.</li></>
              : <><li><b>Caminar:</b> <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, o hacé clic en el suelo. Con <kbd>Shift</kbd> corrés.</li><li><b>Mirar:</b> arrastrá con el mouse. La rueda acerca y aleja.</li></>}
            <li><b>Usar:</b> acercate a una marca de color {isTouch() ? 'y tocá el botón que aparece' : <>y apretá <kbd>E</kbd></>}. Dorado: personas. Celeste: algo para investigar. Verde: por dónde seguir.</li>
            <li><b>Cámara:</b> arriba a la derecha elegís primera persona, tercera persona o vista de tablero.</li>
          </ul>
          <button className="st-btn is-main" onClick={dismissHelp}>Entendido</button>
        </Panel>
      ) : open?.kind === 'talk' ? (
        <Panel title={open.name} sub={open.role} onClose={() => setOpen(null)} wide>
          <Prose text={open.said} key={open.said} />
          <div className="st-choices">
            {open.d.topics.map((t, i) => <button key={t.ask} className={open.asked.includes(i) ? 'is-seen' : ''} onClick={() => { setOpen({ ...open, said: t.answer, asked: [...open.asked, i] }); act.markUsed(storyId, `charla:${open.name}:${i}`, { note: { title: `${open.name}: ${t.ask}`, text: t.answer } }); }}>{t.ask}</button>)}
            <button onClick={() => setOpen(null)}>Despedirse</button>
          </div>
        </Panel>
      ) : open?.kind === 'roll' ? (
        <RollPanel key={open.title} open={open} heroes={save.heroes} onClose={() => setOpen(null)} />
      ) : open?.kind === 'read' ? (
        <Panel title={open.title} onClose={() => setOpen(null)} paper>
          <Prose text={open.text} />{open.signature && <p className="st-sign">{open.signature}</p>}
          <button className="st-btn is-main" autoFocus onClick={() => setOpen(null)}>Guardar en el diario</button>
        </Panel>
      ) : open?.kind === 'journal' ? (
        <Panel title="Diario" sub="Todo lo que descubrieron" onClose={() => setOpen(null)} wide>
          {save.journal.length ? <div className="st-journal">{[...save.journal].reverse().map((j) => <details key={j.title}><summary>{j.title}</summary><Prose text={j.text} /></details>)}</div> : <p>Todavía no hay nada anotado. Hablá con la gente e investigá las marcas celestes.</p>}
        </Panel>
      ) : open?.kind === 'options' ? (
        <Panel title="¿Qué hacemos?" sub="Elijan entre todos" onClose={() => setOpen(null)} wide>
          <div className="st-choices">{exits.map(({ option, index }) => { const k = optionCheck(mod, scene, index); return <button key={index} onClick={() => take(index)}>{option.label}{k && <small>Se decide con un dado de {k.skill}</small>}</button>; })}</div>
          {finds.some((f) => !f.done) && <p className="st-note">Todavía queda algo por descubrir acá.</p>}
        </Panel>
      ) : c?.result ? (
        <Panel title={c.result === 'victory' ? '¡Victoria!' : 'El grupo cayó'}>
          <p>{c.result === 'victory' ? 'Recuperan el aliento: vuelve la mitad de la vida perdida y las habilidades.' : 'Perder no termina la partida: la historia sigue por otro camino. También pueden volver a intentarlo.'}</p>
          <div className="st-row">
            <button className="st-btn is-main" autoFocus onClick={() => act.finishCombat(storyId)}>Seguir la historia</button>
            {c.result === 'defeat' && <button className="st-btn" onClick={() => act.retryCombat(storyId)}>Repetir el combate</button>}
          </div>
        </Panel>
      ) : c ? (
        <CombatBar c={c} save={save} storyId={storyId} manual={manual} reach={reach.length} targets={targets} near={near3} />
      ) : (
        <footer className="st-explore">
          {spot && <button className={`st-btn is-main st-use is-${spot.kind}`} onClick={() => interact(spot.id)}>{!isTouch() && <kbd>E</kbd>}{spot.kind === 'npc' ? `Hablar con ${spot.label}` : spot.kind === 'handout' ? `Leer: ${spot.label}` : spot.kind === 'treasure' ? 'Revisar el tesoro' : spot.label}</button>}
          <button className="st-btn" onClick={() => setOpen({ kind: 'options' })}>¿Qué hacemos?{finds.length > 0 && <small>{finds.filter((f) => f.done).length} de {finds.length} descubiertos</small>}</button>
        </footer>
      )}
    </>
  );

  return (
    <div className={`st-play ${paused ? 'is-paused' : ''}`}>
      <Suspense fallback={<div className="w3-loading"><strong>{place.label}</strong><p>Preparando el lugar…</p></div>}>
        {flat ? <div className="st-flat">{hud}</div> : (
          <View3D place={place} layout={layout} sceneId={sceneId} onWorld={setWorld} view={view} events={c?.log} joystick={!c && !paused} stageRef={stage} onNear={setNear} onInteract={interact} onCell={act2.cell} onActor={act2.actor}>{hud}</View3D>
        )}
      </Suspense>
    </div>
  );
}

/** Tramos de una a tres frases: se leen de un vistazo y dejan ver el lugar. */
export function inPieces(text: string, max = 250): string[] {
  const out: string[] = [];
  for (const p of text.split(/\n\n+/).filter(Boolean)) {
    let cur = '';
    for (const f of p.match(/[^.!?…]+[.!?…]+["»”]?\s*|[^.!?…]+$/g) ?? [p]) {
      if (cur && (cur + f).length > max) { out.push(cur.trim()); cur = ''; }
      cur += f;
    }
    if (cur.trim()) { if (cur.length < 60 && out.length && (out[out.length - 1] + cur).length < max * 1.3) out[out.length - 1] += ' ' + cur.trim(); else out.push(cur.trim()); }
  }
  return out;
}

/** La narración se lee de a un párrafo, para que se pueda leer en voz alta entre todos. */
export function Narration({ title, image, text, last, onDone }: { title: string; image?: string; text: string; last: string; onDone(): void }) {
  const parts = useMemo(() => inPieces(text), [text]);
  const [i, setI] = useState(0);
  const [voice, setVoice] = useState(false);
  const can = typeof speechSynthesis !== 'undefined';
  useEffect(() => {
    if (!voice || !can) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(parts[i]); u.lang = 'es'; u.rate = 0.96;
    const v = speechSynthesis.getVoices().filter((x) => x.lang.startsWith('es')); u.voice = v.find((x) => /AR|MX|US/.test(x.lang)) ?? v[0] ?? null;
    speechSynthesis.speak(u);
    return () => speechSynthesis.cancel();
  }, [voice, i, parts, can]);
  return (
    <section className="st-narration" aria-live="polite">
      {image && i === 0 && <img src={image} alt="" />}
      <div>
        <h2>{title}</h2>
        <p key={i}>{parts[i]}</p>
        <div className="st-row">
          <button className="st-btn is-main" autoFocus onClick={() => (i < parts.length - 1 ? setI(i + 1) : onDone())}>{i < parts.length - 1 ? 'Seguir leyendo' : last}</button>
          {can && <button className="st-btn" aria-pressed={voice} onClick={() => setVoice(!voice)}>{voice ? 'Silenciar' : 'Escuchar'}</button>}
          {parts.length > 1 && <span className="st-count">{i + 1} de {parts.length}</span>}
        </div>
      </div>
    </section>
  );
}

export function RollPanel({ open, heroes, onClose }: { open: RollRequest; heroes: R.Hero[]; onClose(): void }) {
  const [r, setR] = useState<R.CheckResult | null>(null);
  const [settled, setSettled] = useState(false);
  const best = useMemo(() => heroes.reduce((a, b) => (R.skillBonus(b, open.skill) > R.skillBonus(a, open.skill) ? b : a)), [heroes, open.skill]);
  const bonus = R.skillBonus(best, open.skill), need = Math.max(1, open.dc - bonus);
  const go = () => { setR(R.rollCheck(heroes, open.skill, open.dc)); audioManager.playEffect('dice'); setTimeout(() => setSettled(true), 1150); };
  return (
    <Panel title={open.title} sub={`Prueba de ${open.skill}`} onClose={r ? undefined : onClose}>
      {!settled && open.text && <p>{open.text}</p>}
      <div className="st-roll">
        <D20 value={r?.d20 ?? null} rolling={!!r && !settled} ok={settled ? r!.ok : undefined} />
        {settled ? <p><strong>{r!.d20} {bonus >= 0 ? '+' : '−'} {Math.abs(bonus)} = {r!.total}</strong><br />Hacía falta {open.dc} o más. {r!.ok ? '¡Lo logra!' : 'No alcanza.'}</p>
          : <p><strong>{best.name}</strong> es quien mejor lo hace: suma {bonus >= 0 ? '+' : '−'}{Math.abs(bonus)}.<br />Necesita sacar {need > 20 ? '20' : need} o más en el dado de 20 caras.</p>}
      </div>
      {settled ? <><Prose text={open.outcome?.(r!) ?? ''} /><button className="st-btn is-main" autoFocus onClick={() => open.done(r!)}>Continuar</button></>
        : <button className="st-btn is-main" autoFocus disabled={!!r} onClick={go}>Tirar el dado</button>}
    </Panel>
  );
}

function Party({ save, onPick }: { save: Save; onPick(id: string): void }) {
  return (
    <ul className="st-party" aria-label="Tu grupo">
      {save.heroes.map((h) => (
        <li key={h.id}><button aria-pressed={h.id === save.leader} title={`Guiar con ${h.name}`} onClick={() => onPick(h.id)}>
          <img src={h.portrait} alt={h.name} /><i><b style={{ width: `${(h.hp / h.hpMax) * 100}%` }} /></i><span>{h.hp}/{h.hpMax}</span>
        </button></li>
      ))}
    </ul>
  );
}

function Initiative({ c, heroes }: { c: R.Combat; heroes: R.Hero[] }) {
  return (
    <ol className="st-init" aria-label={`Orden de turnos, ronda ${c.round}`}>
      {c.fighters.map((f, i) => {
        if (f.dead || f.fled) return null;
        const h = heroes.find((x) => x.id === f.ref);
        return <li key={f.id} className={`is-${f.side} ${i === c.turn ? 'is-now' : ''}`} aria-current={i === c.turn || undefined}>{h ? <img src={h.portrait} alt="" /> : <img src={monsterPortrait(f.ref)} alt="" />}<em>{h ? f.name.split(' ')[0] : f.name}</em></li>;
      })}
    </ol>
  );
}

function CombatBar({ c, save, storyId, manual, reach, targets, near }: { c: R.Combat; save: Save; storyId: string; manual: boolean; reach: number; targets: string[]; near: string[] }) {
  const act = useStory.getState();
  const [log, setLog] = useState(false);
  const f = R.current(c), h = save.heroes.find((x) => x.id === f.ref), last = c.log[c.log.length - 1];
  const down = R.isDown(f) && save.controlled.includes(f.ref);
  if (!manual && !down) return <footer className="st-combat"><p className="st-last" aria-live="polite">{last?.text}</p><p className="st-turn">Turno de <strong>{f.name}</strong></p></footer>;
  if (down) return (
    <footer className="st-combat"><p className="st-last">{f.name} está en el suelo. Con 10 o más resiste; con tres resultados malos, queda fuera de este combate.</p>
      <button className="st-btn is-main" onClick={() => act.deathSave(storyId)}>Tirar por su vida</button></footer>
  );
  const kit = R.kitOf(h!.cls), foes = targets.map((t) => c.fighters.find((x) => x.id === t)!);
  const free = !['missile', 'heal-ally'].includes(kit.ability.kind) || h!.cls === 'Bardo';
  const hint = !c.acted
    ? near.length ? 'Tenés un enemigo a tu alcance: elegí a quién atacar.' : foes.length ? 'Elegí a quién atacar: te acercás y golpeás en el mismo turno.' : reach ? 'Ningún enemigo a tu alcance. Tocá una casilla celeste para acercarte.' : 'No podés moverte ni atacar: defendete o terminá el turno.'
    : reach ? 'Ya actuaste. Todavía podés moverte, o terminar el turno.' : 'Listo: terminá el turno.';
  return (
    <footer className="st-combat">
      <div className="st-hint"><img src={h!.portrait} alt="" /><p><strong>{f.name}</strong> · {hint}<br /><small>{last?.text}</small></p><button className="st-logbtn" onClick={() => setLog(!log)} aria-expanded={log}>Registro</button></div>
      {log && <ol className="st-log">{[...c.log].reverse().slice(0, 14).map((e) => <li key={e.n}>{e.text}{e.kind === 'attack' && e.d20 != null && <small> Dado {e.d20} + {e.bonus} = {e.d20 + (e.bonus ?? 0)}, contra defensa {e.ac}.</small>}</li>)}</ol>}
      <div className="st-actions">
        {foes.map((t) => <button key={t.id} className="st-btn is-attack" onClick={() => act.attack(storyId, t.id)}>Atacar a {t.name}<small>{!near.includes(t.id) && 'Te acercás · '}{R.hitChance(f, t)} % de acertar · 1d{f.die}{f.dmg ? `+${f.dmg}` : ''} de daño</small></button>)}
        <button className="st-btn" disabled={h!.uses <= 0 || (!free && c.acted)} title={kit.ability.text} onClick={() => act.ability(storyId, foes[0]?.id)}>{kit.ability.name}<small>{h!.uses > 0 ? `Quedan ${h!.uses}` : 'Sin usos'}</small></button>
        <button className="st-btn" disabled={c.acted || h!.potions <= 0 || f.hp >= f.hpMax} onClick={() => act.potion(storyId)}>Poción<small>Cura 2d4+2 · quedan {h!.potions}</small></button>
        <button className="st-btn" disabled={c.acted} onClick={() => act.dodge(storyId)}>Defenderse<small>Cuesta más acertarte</small></button>
        <button className={`st-btn ${c.acted ? 'is-main' : ''}`} onClick={() => act.endTurn(storyId)}>Terminar turno<small>{c.move} {c.move === 1 ? 'casilla' : 'casillas'} de movimiento</small></button>
      </div>
      <p className="st-tip">{kit.ability.name}: {kit.ability.text}</p>
    </footer>
  );
}
