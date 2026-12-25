// Elegir cómo se juega y con qué héroes. Llega todo recomendado: se puede empezar con un clic.

import { friendlyError } from '../lib/auth-errors';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { PREMADE_HEROES, type PremadeHero } from '../content/premade-heroes';
import { useAuth } from '../hooks/useAuth';
import { validateModule } from '../content/modules';
import { findStory, useStory } from '../story/store';
import { createTable } from '../story/online';
import './home.css';

type Mode = 'solo' | 'juntos' | 'online';
const RACES = ['Humano', 'Elfo', 'Enano', 'Mediano', 'Semielfo', 'Semiorco', 'Gnomo', 'Tiefling', 'Dracónido'];

export const StartGame = () => {
  const { storyId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { own, saves, start } = useStory();
  const story = useMemo(() => findStory(storyId, own), [storyId, own]);
  const [mode, setMode] = useState<Mode>('solo');
  const [custom, setCustom] = useState<PremadeHero[]>([]);
  const [party, setParty] = useState<string[]>(() => story?.heroes.slice(0, 4) ?? []);
  const [mine, setMine] = useState<string[]>(() => story?.heroes.slice(0, 1) ?? []);
  const [form, setForm] = useState<{ name: string; cls: string; race: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!story) return <Navigate to="/" replace />;
  // Una aventura propia a medio escribir se termina antes de jugarla.
  if (own[storyId] && validateModule(own[storyId]).length) return <Navigate to={`/crear/${storyId}`} replace />;

  const heroes = [...custom, ...[...PREMADE_HEROES].sort((a, b) => Number(story.heroes.includes(b.id)) - Number(story.heroes.includes(a.id)))];
  const max = 5;
  const toggle = (id: string) => {
    setError('');
    if (party.includes(id)) { setParty(party.filter((p) => p !== id)); setMine(mine.filter((p) => p !== id)); }
    else if (party.length >= max) setError(`El grupo es de hasta ${max}. Sacá a alguien para sumar a otra persona.`);
    else { setParty([...party, id]); if (!mine.length) setMine([id]); }
  };
  const control = (id: string) => setMine(mode === 'solo' ? [id] : mine.includes(id) ? mine.filter((m) => m !== id) : [...mine, id]);
  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form?.name.trim()) return;
    const base = PREMADE_HEROES.find((h) => h.class === form.cls)!;
    const hero: PremadeHero = { ...base, id: `propio-${Date.now()}`, name: form.name.trim(), race: form.race, blurb: 'Tu personaje.' };
    setCustom([hero, ...custom]); setForm(null);
    setParty(party.length >= max ? [hero.id, ...party.slice(0, max - 1)] : [hero.id, ...party]);
    setMine(mode === 'solo' ? [hero.id] : [hero.id, ...mine]);
  };
  const go = async () => {
    const chosen = party.map((id) => heroes.find((h) => h.id === id)!).filter(Boolean);
    if (!chosen.length) { setError('Elegí al menos un héroe.'); return; }
    if (mode === 'online') {
      if (!user) { navigate(`/entrar?volver=${encodeURIComponent(`/jugar/${storyId}`)}`); return; }
      setBusy(true); setError('');
      try { const t = await createTable(story, chosen, user.id); navigate(`/campaign/${t.campaignId}/play/${t.playthroughId}/lobby`); } catch (e) { setError(friendlyError(e, 'No se pudo crear la mesa.')); setBusy(false); }
      return;
    }
    if (!mine.length) { setError('Marcá al menos un héroe para manejar vos.'); return; }
    if (saves[storyId] && !confirm('Ya hay una partida guardada de esta aventura. ¿Empezar de nuevo y reemplazarla?')) return;
    start(storyId, chosen, mine);
    navigate(`/historia/${storyId}`);
  };

  return (
    <div className="hm">
      <main className="sw">
        <header className="sw-head">
          <div>
            <Link className="hm-text" to="/">Volver</Link>
            <h1>{story.title}</h1>
            <p>{story.pitch}</p>
          </div>
          {story.cover && <img src={story.cover} alt="" />}
        </header>

        <section aria-labelledby="sw-mode">
          <h2 id="sw-mode">¿Cómo van a jugar?</h2>
          <fieldset className="sw-modes" aria-labelledby="sw-mode">
            {([['solo', 'Yo solo', 'Manejás un héroe. Los demás del grupo te acompañan y pelean por su cuenta.'], ['juntos', 'Juntos, en este aparato', 'Se pasan la compu o el teléfono. En los combates cada uno juega su turno.'], ['online', 'Cada uno en su aparato', 'Una persona dirige la historia y las demás entran con un enlace. Hace falta cuenta.']] as const).map(([id, title, text]) => (
              <label key={id}><input type="radio" name="modo" checked={mode === id} onChange={() => { setMode(id); setMine(id === 'solo' ? party.slice(0, 1) : party.slice(0, 2)); }} /><strong>{title}</strong><span>{text}</span></label>
            ))}
          </fieldset>
        </section>

        <section aria-labelledby="sw-heroes">
          <h2 id="sw-heroes">El grupo</h2>
          <p className="hm-sub">Ya está armado un grupo equilibrado para esta historia. Tocá a un héroe para sumarlo o sacarlo.</p>
          <ul className="sw-heroes">
            {heroes.map((h) => {
              const on = party.includes(h.id);
              return (
                <li key={h.id} className={on ? 'is-in' : ''}>
                  <button className="sw-pick" aria-pressed={on} onClick={() => toggle(h.id)}>
                    <img src={h.portrait} alt="" />
                    <strong>{h.name}</strong><em>{h.race}, {h.class.toLowerCase()}</em><span>{h.role}.</span>
                  </button>
                  <footer>
                    <small>{on ? 'En el grupo' : 'Fuera del grupo'}. {h.ease} de jugar.</small>
                    {on && mode !== 'online' && <label className="sw-check"><input type={mode === 'solo' ? 'radio' : 'checkbox'} name="mio" checked={mine.includes(h.id)} onChange={() => control(h.id)} />{mode === 'solo' ? 'Soy yo' : 'Lo maneja una persona'}</label>}
                  </footer>
                </li>
              );
            })}
          </ul>
          {form ? (
            <form className="sw-form" onSubmit={create}>
              <label className="sw-field">Nombre<input autoFocus required maxLength={30} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label className="sw-field">Clase<select value={form.cls} onChange={(e) => setForm({ ...form, cls: e.target.value })}>{PREMADE_HEROES.map((h) => <option key={h.class}>{h.class}</option>)}</select></label>
              <label className="sw-field">Raza<select value={form.race} onChange={(e) => setForm({ ...form, race: e.target.value })}>{RACES.map((r) => <option key={r}>{r}</option>)}</select></label>
              <button className="hm-btn is-main">Sumar</button>
              <p className="hm-sub" style={{ gridColumn: '1 / -1' }}>{PREMADE_HEROES.find((h) => h.class === form.cls)?.role}. Los números de la ficha se completan solos.</p>
            </form>
          ) : <button className="hm-btn" onClick={() => setForm({ name: '', cls: 'Guerrero', race: 'Humano' })}>Crear mi propio personaje</button>}
        </section>
      </main>
      <div className="sw-bar">
        <p className={error ? 'sw-error' : ''} role={error ? 'alert' : undefined}>{error || (mode === 'online' ? `${party.length} héroes para repartir` : `Grupo de ${party.length}`)}</p>
        <button className="hm-btn is-main" disabled={busy} onClick={() => void go()}>{busy ? 'Preparando la mesa…' : mode === 'online' ? (user ? 'Crear la mesa' : 'Entrar para crear la mesa') : 'Empezar la aventura'}</button>
      </div>
    </div>
  );
};
