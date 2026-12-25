// Crear una aventura: con IA a partir de una idea, contestando unas preguntas, o desde cero.

import { friendlyError } from '../lib/auth-errors';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { FOES, fromRecipe, GOALS, toModule, type Draft, type Recipe } from '../story/draft';
import { useStory } from '../story/store';
import { PLACE_OPTIONS } from '../world3d/places';
import './home.css';
import './create.css';

type Way = 'ia' | 'preguntas' | 'cero';
const TONES = ['Heroico', 'Misterio', 'Terror suave', 'Humor', 'Cuento de hadas', 'Intriga'];
const IDEAS = ['Un faro que se enciende solo y atrae barcos que no existen', 'Un pueblo donde nadie recuerda qué pasó ayer', 'Un dragón viejo que quiere devolver lo que robó'];
const ERRORS: Record<string, string> = {
  'sin-clave': 'La IA todavía no está activada en este sitio. Mientras tanto podés usar «Contestando preguntas», que no la necesita.',
  'clave-invalida': 'Google rechazó la clave de la IA. Hay que revisarla en la configuración del sitio.',
  'sin-cuenta': 'Tu sesión venció. Volvé a entrar y probá de nuevo.',
  'idea-corta': 'Contá un poco más de la idea: con una frase alcanza.',
  cupo: 'Se terminó el uso gratis de la IA por ahora. Probá en un rato o mañana, o armala contestando preguntas.',
};
const FAILED = 'La IA no contestó. Probá de nuevo en un minuto. Tu idea sigue escrita.';

const blank = (level: number) => toModule({
  title: 'Mi aventura', subtitle: 'Una aventura propia', synopsis: 'Contá acá de qué se trata, en una o dos frases.',
  scenes: [
    { key: 'comienzo', type: 'decision', title: 'El comienzo', place: 'plaza', readAloud: 'Describí lo que ven, oyen y huelen al llegar.', dmText: 'Lo que solo sabe quien dirige.', options: [{ label: 'Aceptar la misión', to: 'peligro' }, { label: 'Buscar otro camino', to: 'final' }], ending: 'none' },
    { key: 'peligro', type: 'combate', title: 'El peligro', place: 'bosque', foe: 'lobo', foeCount: 2, readAloud: 'Algo se mueve entre los árboles.', dmText: 'Los lobos defienden su territorio.', options: [{ label: 'Los vencen', to: 'final' }, { label: 'Tienen que huir', to: 'final' }], ending: 'none' },
    { key: 'final', type: 'narracion', title: 'El final', place: 'valle', readAloud: 'Contá cómo termina la historia.', dmText: 'El cierre.', options: [], ending: 'victory' },
  ],
}, level);

export const CreateAdventure = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const keepOwn = useStory((s) => s.keepOwn);
  const [way, setWay] = useState<Way>('ia');
  const [idea, setIdea] = useState('');
  const [tone, setTone] = useState(TONES[0]);
  const [size, setSize] = useState(8);
  const [level, setLevel] = useState(1);
  const [recipe, setRecipe] = useState<Recipe>({ title: '', goal: 'rescatar', who: '', town: 'plaza', lair: 'cripta', foe: 'Goblin', level: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const withAI = async () => {
    if (!user) { navigate(`/entrar?volver=${encodeURIComponent('/crear')}`); return; }
    setBusy(true); setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/generate-adventure', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ idea, tone, scenes: size, level }),
      }).catch(() => null);
      const body = (await r?.json().catch(() => null)) as { draft?: Draft; error?: string } | null;
      if (!r?.ok || !body?.draft) { setError(ERRORS[body?.error ?? ''] ?? FAILED); return; }
      const m = toModule(body.draft, level);
      keepOwn(m); navigate(`/crear/${m.slug}`);
    } catch (e) { setError(friendlyError(e, FAILED)); } finally { setBusy(false); }
  };
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (way === 'ia') { void withAI(); return; }
    const m = way === 'cero' ? blank(level) : fromRecipe({ ...recipe, level });
    keepOwn(m); navigate(`/crear/${m.slug}`);
  };
  const levels = <label className="sw-field">Nivel de los héroes<select value={level} onChange={(e) => setLevel(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 1 ? '1, para empezar' : n}</option>)}</select></label>;

  return (
    <div className="hm">
      <main className="sw cr">
        <header className="cr-head">
          <Link className="hm-text" to="/">Volver</Link>
          <h1>Crear una aventura</h1>
          <p className="hm-sub">Te queda lista para jugar en 3D, y después podés cambiar cada escena.</p>
        </header>
        <form id="crear" onSubmit={go}>
          <fieldset className="sw-modes" disabled={busy}>
            <legend className="cr-legend">¿Cómo la querés armar?</legend>
            {([['ia', 'Con IA, desde una idea', 'Escribís una frase y la IA inventa la historia, los personajes y los combates. Es gratis.'], ['preguntas', 'Contestando preguntas', 'Elegís el problema, el lugar y el enemigo. Sale al instante y sin cuenta.'], ['cero', 'Desde cero', 'Tres escenas de ejemplo para escribir todo vos.']] as const).map(([id, title, text]) => (
              <label key={id}><input type="radio" name="forma" checked={way === id} onChange={() => { setWay(id); setError(''); }} /><strong>{title}</strong><span>{text}</span></label>
            ))}
          </fieldset>

          <fieldset className="cr-fields" disabled={busy}>
            {way === 'ia' && <>
              <label className="sw-field cr-wide">Tu idea<textarea required minLength={8} maxLength={600} rows={4} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Ejemplo: los relojes de la ciudad empezaron a andar para atrás" /></label>
              <p className="cr-wide cr-ideas">O probá con una de estas: {IDEAS.map((i) => <button type="button" key={i} className="hm-text" onClick={() => setIdea(i)}>{i}</button>)}</p>
              <label className="sw-field">Tono<select value={tone} onChange={(e) => setTone(e.target.value)}>{TONES.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="sw-field">Duración<select value={size} onChange={(e) => setSize(Number(e.target.value))}><option value={6}>Corta, una sesión</option><option value={8}>Media, una o dos sesiones</option><option value={12}>Larga, dos o tres sesiones</option></select></label>
              {levels}
              <p className="cr-wide hm-sub">Usa el plan gratuito de Gemini, de Google. Google puede usar lo que escribas para mejorar sus productos: no pongas datos personales.</p>
            </>}
            {way === 'preguntas' && <>
              <label className="sw-field">¿Qué hay que hacer?<select value={recipe.goal} onChange={(e) => setRecipe({ ...recipe, goal: e.target.value as Recipe['goal'] })}>{Object.entries(GOALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="sw-field">{{ rescatar: '¿A quién?', recuperar: '¿Qué robaron?', detener: '¿Qué ritual?' }[recipe.goal]}<input maxLength={60} value={recipe.who} onChange={(e) => setRecipe({ ...recipe, who: e.target.value })} placeholder={{ rescatar: 'la hija del molinero', recuperar: 'la campana de plata', detener: 'el rito de la luna negra' }[recipe.goal]} /></label>
              <label className="sw-field">¿Dónde empieza?<select value={recipe.town} onChange={(e) => setRecipe({ ...recipe, town: e.target.value })}>{PLACE_OPTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
              <label className="sw-field">¿Dónde está el peligro?<select value={recipe.lair} onChange={(e) => setRecipe({ ...recipe, lair: e.target.value })}>{PLACE_OPTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
              <label className="sw-field">¿Quién ataca en el camino?<select value={recipe.foe} onChange={(e) => setRecipe({ ...recipe, foe: e.target.value })}>{FOES.map((f) => <option key={f.name}>{f.name}</option>)}</select></label>
              {levels}
              <label className="sw-field cr-wide">Título (opcional)<input maxLength={80} value={recipe.title} onChange={(e) => setRecipe({ ...recipe, title: e.target.value })} /></label>
            </>}
            {way === 'cero' && levels}
          </fieldset>
        </form>
      </main>
      <div className="sw-bar">
        <p className={error ? 'sw-error' : ''} role={error ? 'alert' : 'status'}>{error || (busy ? 'Escribiendo la historia. Suele tardar alrededor de un minuto.' : '')}</p>
        <button className="hm-btn is-main" form="crear" disabled={busy}>{busy ? 'Creando…' : way === 'ia' ? (user ? 'Crear con IA' : 'Entrar para usar la IA') : 'Crear la aventura'}</button>
      </div>
    </div>
  );
};
