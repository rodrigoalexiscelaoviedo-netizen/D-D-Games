// Editor de una aventura propia. Se guarda solo, en este aparato.

import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { validateModule } from '../content/modules';
import type { AdventureModule, ModuleScene } from '../content/modules/types';
import { fairCount, FOES, reachableFrom } from '../story/draft';
import { useStory } from '../story/store';
import { PLACE_OPTIONS } from '../world3d/places';
import './home.css';
import './create.css';

const TYPES: [ModuleScene['type'], string][] = [['narracion', 'Relato'], ['decision', 'Decisión'], ['tirada', 'Prueba con dado'], ['combate', 'Combate'], ['descanso', 'Descanso']];
const SKILLS = ['Percepción', 'Investigación', 'Persuasión', 'Engaño', 'Intimidación', 'Perspicacia', 'Sigilo', 'Atletismo', 'Acrobacias', 'Arcanos', 'Historia', 'Religión', 'Naturaleza', 'Supervivencia', 'Medicina', 'Juego de Manos'];
const at = <T,>(list: T[] | undefined, i: number, patch: Partial<T>): T[] => (list ?? []).map((x, k) => (k === i ? { ...x, ...patch } : x));
const without = <T,>(list: T[] | undefined, i: number): T[] => (list ?? []).filter((_, k) => k !== i);

/** Problemas en palabras simples, con la escena a la que hay que ir. */
export function problems(m: AdventureModule): { key?: string; text: string }[] {
  const out: { key?: string; text: string }[] = [], keys = new Set(m.scenes.map((s) => s.key)), seen = reachableFrom(m.scenes);
  for (const s of m.scenes) {
    if (s.options.some((o) => !o.to || !keys.has(o.to))) out.push({ key: s.key, text: `«${s.title}»: hay un camino que no lleva a ningún lado.` });
    if (s.type === 'combate' && (!s.encounter || s.options.length !== 2)) out.push({ key: s.key, text: `«${s.title}»: al combate le falta el enemigo, o qué pasa al ganar y al perder.` });
    if (!seen.has(s.key)) out.push({ key: s.key, text: `«${s.title}»: ninguna escena lleva hasta acá.` });
    else { const r = reachableFrom(m.scenes, s.key); if (!m.scenes.some((x) => r.has(x.key) && !x.options.length)) out.push({ key: s.key, text: `«${s.title}»: desde acá no se llega a ningún final.` }); }
  }
  if (!out.length) out.push(...validateModule(m).map((text) => ({ text })));
  return out;
}

export const EditAdventure = () => {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { own, saves, keepOwn } = useStory();
  const m = own[slug];
  const [key, setKey] = useState('');
  const issues = useMemo(() => (m ? problems(m) : []), [m]);
  if (!m) return <Navigate to="/crear" replace />;
  const scene = m.scenes.find((s) => s.key === key) ?? m.scenes[0], index = m.scenes.indexOf(scene), fight = scene.type === 'combate';
  const edit = (patch: Partial<AdventureModule>) => keepOwn({ ...m, ...patch });
  const change = (patch: Partial<ModuleScene>) => edit({ scenes: at(m.scenes, index, patch) });
  const setType = (type: ModuleScene['type']) => {
    if (type !== 'combate') { change({ type, encounter: undefined }); return; }
    const foe = FOES[0], first = scene.options[0], to = m.scenes[index + 1]?.key ?? m.scenes[0].key;
    keepOwn({ ...m, monsters: m.monsters.some((x) => x.name === foe.name) ? m.monsters : [...m.monsters, foe], scenes: at(m.scenes, index, { type, ending: undefined, encounter: { monster: foe.name, count: 1 }, checks: [], options: [{ label: 'Ganan el combate', to: first?.to ?? to }, { label: 'Los vencen, pero la historia sigue', to: scene.options[1]?.to ?? to }] }) });
  };
  const setFoe = (name: string) => {
    const known = m.monsters.find((x) => x.name === name) ?? FOES.find((x) => x.name === name)!;
    keepOwn({ ...m, monsters: m.monsters.includes(known) ? m.monsters : [...m.monsters, known], scenes: at(m.scenes, index, { encounter: { monster: name, count: scene.encounter?.count ?? 1 } }) });
  };
  const add = () => {
    let n = m.scenes.length + 1; while (m.scenes.some((s) => s.key === `escena-${n}`)) n++;
    const fresh: ModuleScene = { key: `escena-${n}`, order: 0, type: 'narracion', title: 'Escena nueva', place: scene.place, readAloud: 'Describí lo que pasa.', dmText: 'Notas para quien dirige.', options: [{ label: 'Seguir adelante', to: m.scenes[Math.min(index + 1, m.scenes.length - 1)].key }] };
    const scenes = [...m.scenes.slice(0, index + 1), fresh, ...m.scenes.slice(index + 1)].map((s, i) => ({ ...s, order: i + 1 }));
    edit({ scenes }); setKey(fresh.key);
  };
  const drop = () => {
    if (!confirm(`¿Borrar la escena «${scene.title}»? No se puede deshacer.`)) return;
    edit({ scenes: without(m.scenes, index).map((s, i) => ({ ...s, order: i + 1 })) }); setKey('');
  };
  const foe = scene.encounter && m.monsters.find((x) => x.name === scene.encounter!.monster), hard = foe && scene.encounter!.count > fairCount(foe, m.level, 6);

  return (
    <div className="hm">
      <main className="sw cr">
        <header className="cr-head">
          <Link className="hm-text" to="/">Volver</Link>
          <h1>{m.title || 'Sin título'}</h1>
          <p className="hm-sub">Los cambios se guardan solos en este aparato.</p>
        </header>
        <section className="cr-fields" aria-label="Datos de la aventura">
          <label className="sw-field">Título<input maxLength={90} value={m.title} onChange={(e) => edit({ title: e.target.value })} /></label>
          <label className="sw-field">Nivel de los héroes<select value={m.level} onChange={(e) => edit({ level: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label className="sw-field cr-wide">De qué se trata<textarea rows={3} maxLength={700} value={m.synopsis} onChange={(e) => edit({ synopsis: e.target.value })} /></label>
        </section>

        <div className="cr-desk">
          <nav aria-label="Escenas">
            <h2>Escenas</h2>
            <ol>{m.scenes.map((s) => <li key={s.key}><button aria-current={s === scene || undefined} onClick={() => setKey(s.key)}><strong>{s.title || 'Sin título'}</strong><span>{TYPES.find(([t]) => t === s.type)?.[1]}{!s.options.length && ', final'}{issues.some((i) => i.key === s.key) && ', para revisar'}</span></button></li>)}</ol>
            <button className="hm-btn" onClick={add}>Agregar escena</button>
          </nav>

          <section key={scene.key} className="cr-scene" aria-label={`Escena: ${scene.title}`}>
            <div className="cr-fields">
              <label className="sw-field cr-wide">Título de la escena<input maxLength={90} value={scene.title} onChange={(e) => change({ title: e.target.value })} /></label>
              <label className="sw-field">Qué tipo de escena es<select value={scene.type} onChange={(e) => setType(e.target.value as ModuleScene['type'])}>{TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select></label>
              <label className="sw-field">Lugar en 3D<select value={scene.place ?? ''} onChange={(e) => change({ place: e.target.value || undefined })}><option value="">Elegir según el texto</option>{PLACE_OPTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
              <label className="sw-field cr-wide">Lo que se lee en voz alta<textarea rows={7} value={scene.readAloud} onChange={(e) => change({ readAloud: e.target.value })} /></label>
              <label className="sw-field cr-wide">Solo para quien dirige<textarea rows={3} value={scene.dmText} onChange={(e) => change({ dmText: e.target.value })} /></label>
            </div>

            {fight && (
              <div className="cr-fields">
                <label className="sw-field">Enemigo<select value={scene.encounter?.monster ?? ''} onChange={(e) => setFoe(e.target.value)}>{[...new Set([...m.monsters, ...FOES].map((f) => f.name))].map((n) => <option key={n}>{n}</option>)}</select></label>
                <label className="sw-field">Cuántos<input type="number" min={1} max={8} value={scene.encounter?.count ?? 1} onChange={(e) => change({ encounter: { ...scene.encounter!, count: Math.min(8, Math.max(1, Number(e.target.value) || 1)) } })} /></label>
                {hard && <p className="cr-wide cr-warn">Es un combate muy difícil para cuatro héroes de nivel {m.level}. Con {fairCount(foe, m.level, 6)} queda parejo.</p>}
              </div>
            )}

            <h3>{fight ? 'Qué pasa después' : 'Caminos'}</h3>
            {!scene.options.length && <p className="hm-sub">Sin caminos, esta escena es un final.</p>}
            {scene.options.map((o, i) => (
              <div className="cr-row" key={i}>
                <label className="sw-field">{fight ? (i ? 'Si pierden' : 'Si ganan') : 'Lo que eligen'}<input maxLength={140} value={o.label} onChange={(e) => change({ options: at(scene.options, i, { label: e.target.value }) })} /></label>
                <label className="sw-field">Lleva a<select value={o.to ?? ''} onChange={(e) => change({ options: at(scene.options, i, { to: e.target.value }) })}>{!m.scenes.some((s) => s.key === o.to) && <option value={o.to ?? ''}>Elegí una escena</option>}{m.scenes.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</select></label>
                {!fight && <button className="hm-text" onClick={() => change({ options: without(scene.options, i).map(({ check: _c, ...x }) => x) })}>Quitar</button>}
              </div>
            ))}
            {!fight && scene.options.length < 4 && <button className="hm-btn" onClick={() => change({ ending: undefined, options: [...scene.options, { label: 'Seguir adelante', to: m.scenes[Math.min(index + 1, m.scenes.length - 1)].key }] })}>Agregar camino</button>}
            {!fight && !scene.options.length && <label className="sw-field cr-half">Cómo termina<select value={scene.ending ?? 'neutral'} onChange={(e) => change({ ending: e.target.value as ModuleScene['ending'] })}><option value="victory">Bien</option><option value="neutral">Agridulce</option><option value="defeat">Mal</option></select></label>}

            {!fight && <>
              <h3>Personajes para hablar</h3>
              {scene.npcs?.map((n, i) => (
                <div className="cr-block" key={i}>
                  <div className="cr-fields">
                    <label className="sw-field">Nombre<input maxLength={50} value={n.name} onChange={(e) => change({ npcs: at(scene.npcs, i, { name: e.target.value }) })} /></label>
                    <label className="sw-field">Quién es<input maxLength={80} value={n.role} onChange={(e) => change({ npcs: at(scene.npcs, i, { role: e.target.value }) })} /></label>
                    <label className="sw-field cr-wide">Cómo saluda<input value={n.dialogue?.greeting ?? ''} onChange={(e) => change({ npcs: at(scene.npcs, i, { dialogue: { topics: n.dialogue?.topics ?? [], greeting: e.target.value } }) })} /></label>
                    {n.dialogue?.topics.map((t, k) => [
                      <label className="sw-field" key={`p${k}`}>Pregunta<input value={t.ask} onChange={(e) => change({ npcs: at(scene.npcs, i, { dialogue: { ...n.dialogue!, topics: at(n.dialogue!.topics, k, { ask: e.target.value }) } }) })} /></label>,
                      <label className="sw-field" key={`r${k}`}>Respuesta<textarea rows={2} value={t.answer} onChange={(e) => change({ npcs: at(scene.npcs, i, { dialogue: { ...n.dialogue!, topics: at(n.dialogue!.topics, k, { answer: e.target.value }) } }) })} /></label>,
                    ])}
                  </div>
                  <div className="hm-actions">
                    {(n.dialogue?.topics.length ?? 0) < 4 && <button className="hm-text" onClick={() => change({ npcs: at(scene.npcs, i, { dialogue: { greeting: n.dialogue?.greeting ?? '', topics: [...(n.dialogue?.topics ?? []), { ask: '¿Qué sabés de esto?', answer: '"Menos de lo que me gustaría."' }] } }) })}>Agregar pregunta</button>}
                    <button className="hm-text" onClick={() => change({ npcs: without(scene.npcs, i) })}>Quitar personaje</button>
                  </div>
                </div>
              ))}
              {(scene.npcs?.length ?? 0) < 3 && <button className="hm-btn" onClick={() => change({ npcs: [...(scene.npcs ?? []), { name: 'Alguien nuevo', role: 'Vecino', voice: 'Tranquila.', dialogue: { greeting: '"Buenas. ¿Buscan a alguien?"', topics: [{ ask: '¿Qué pasó acá?', answer: '"Todavía estamos tratando de entenderlo."' }] } }] })}>Agregar personaje</button>}

              <h3>Cosas para investigar</h3>
              {scene.checks?.map((c, i) => (
                <div className="cr-block" key={i}>
                  <div className="cr-fields">
                    <label className="sw-field">Habilidad<select value={c.skill} onChange={(e) => change({ checks: at(scene.checks, i, { skill: e.target.value }) })}>{[...new Set([...SKILLS, c.skill])].map((s) => <option key={s}>{s}</option>)}</select></label>
                    <label className="sw-field">Dificultad<select value={c.dc} onChange={(e) => change({ checks: at(scene.checks, i, { dc: Number(e.target.value) }) })}>{[...new Set([10, 12, 13, 15, 18, c.dc])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d}{({ 10: ', fácil', 13: ', normal', 15: ', difícil', 18: ', muy difícil' } as Record<number, string>)[d]}</option>)}</select></label>
                    <label className="sw-field">Si sale bien<textarea rows={3} value={c.success} onChange={(e) => change({ checks: at(scene.checks, i, { success: e.target.value }) })} /></label>
                    <label className="sw-field">Si sale mal<textarea rows={3} value={c.failure} onChange={(e) => change({ checks: at(scene.checks, i, { failure: e.target.value }) })} /></label>
                  </div>
                  <button className="hm-text" onClick={() => change({ checks: without(scene.checks, i) })}>Quitar</button>
                </div>
              ))}
              {(scene.checks?.length ?? 0) < 3 && <button className="hm-btn" onClick={() => change({ checks: [...(scene.checks ?? []), { skill: 'Percepción', dc: 12, success: 'Encuentran una pista.', failure: 'No ven nada raro, pero algo no cierra.' }] })}>Agregar algo para investigar</button>}
            </>}
            {m.scenes.length > 2 && index > 0 && <button className="hm-text cr-drop" onClick={drop}>Borrar esta escena</button>}
          </section>
        </div>
      </main>
      <div className="sw-bar">
        {issues.length ? <button className="hm-text cr-issue" onClick={() => { setKey(issues[0].key ?? ''); window.scrollTo({ top: 300 }); }}>{issues[0].text}{issues.length > 1 && ` Y ${issues.length - 1} más.`}</button> : <p>{m.scenes.length} escenas, lista para jugar.</p>}
        <button className="hm-btn is-main" disabled={issues.length > 0} onClick={() => navigate(saves[slug] ? `/historia/${slug}` : `/jugar/${slug}`)}>{saves[slug] ? 'Seguir jugando' : 'Jugar'}</button>
      </div>
    </div>
  );
};
