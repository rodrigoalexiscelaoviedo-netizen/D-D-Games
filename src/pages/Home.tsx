import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SAGA } from '../content/saga';
import { PREMADE_HEROES } from '../content/premade-heroes';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { findStory, sceneOf, useStory } from '../story/store';
import './home.css';

interface Table { id: string; campaignId: string; name: string; role: string }

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

export const Home = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { saves, own, remove, removeOwn } = useStory();
  const [tables, setTables] = useState<Table[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!user) { setTables([]); setCampaigns([]); return; }
    let live = true;
    void (async () => {
      const [mine, parts] = await Promise.all([
        supabase.from('campaigns').select('id, name').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('playthrough_participants').select('playthrough_id, role').eq('user_id', user.id),
      ]);
      if (!live) return;
      setError(!!mine.error || !!parts.error);
      setCampaigns(mine.data ?? []);
      if (!parts.data?.length) return;
      const { data: pts } = await supabase.from('playthroughs').select('id, campaign_id, adventure_id, status').in('id', parts.data.map((p) => p.playthrough_id)).eq('status', 'active');
      const [camps, advs] = await Promise.all([
        supabase.from('campaigns').select('id, name').in('id', (pts ?? []).map((p) => p.campaign_id)),
        supabase.from('adventures').select('id, title').in('id', (pts ?? []).map((p) => p.adventure_id)),
      ]);
      if (!live) return;
      const camp = new Map((camps.data ?? []).map((c) => [c.id, c.name])), adv = new Map((advs.data ?? []).map((a) => [a.id, a.title]));
      const role = new Map(parts.data.map((p) => [p.playthrough_id, p.role]));
      setTables((pts ?? []).map((p) => ({ id: p.id, campaignId: p.campaign_id, name: [camp.get(p.campaign_id), adv.get(p.adventure_id)].filter(Boolean).join(': ') || 'Partida', role: role.get(p.id) ?? 'player' })));
    })();
    return () => { live = false; };
  }, [user]);

  const saga = saves[SAGA.id];
  const where = saga && (saga.phase === 'epilogue' ? 'Terminada' : `Capítulo ${ROMAN[saga.chapter]}, ${sceneOf(SAGA.chapters[saga.chapter], saga.scene).title}`);
  const others = Object.values(own);

  return (
    <div className="hm">
      <header className="hm-top">
        <Link className="hm-brand" to="/">D&amp;D VTT</Link>
        <nav aria-label="Principal">
          <Link to="/manual">Reglas</Link>
          <Link to="/crear">Crear aventura</Link>
          {user ? <><Link to="/bestiary">Bestiario</Link><button onClick={() => void logout()}>Salir</button></> : <Link to="/entrar">Entrar</Link>}
        </nav>
      </header>

      <section className="hm-hero">
        <img src={SAGA.cover} alt="" fetchPriority="high" />
        <div>
          <h1>{SAGA.title}</h1>
          <p>{SAGA.pitch}</p>
          <div className="hm-actions">
            {saga && <button className="hm-btn is-main" onClick={() => navigate(`/historia/${SAGA.id}`)}>Continuar<small>{where}</small></button>}
            <button className={`hm-btn ${saga ? '' : 'is-main'}`} onClick={() => navigate(`/jugar/${SAGA.id}`)}>{saga ? 'Empezar de nuevo' : 'Jugar'}{!saga && <small>Sin cuenta y sin saber las reglas</small>}</button>
          </div>
          <p className="hm-facts">De {SAGA.players.min} a {SAGA.players.max} jugadores. {SAGA.duration}. Se guarda al terminar cada capítulo.</p>
        </div>
      </section>

      <main className="hm-main">
        {(tables.length > 0 || campaigns.length > 0 || error) && (
          <section aria-labelledby="hm-online">
            <h2 id="hm-online">Tus mesas online</h2>
            {error && <p role="alert">No pudimos cargar todas tus mesas. Recargá la página para volver a intentar.</p>}
            <ul className="hm-list">
              {tables.map((t) => <li key={t.id}><Link to={`/campaign/${t.campaignId}/play/${t.id}/lobby`}><strong>{t.name}</strong><span>{t.role === 'dm' ? 'Dirigís vos' : 'Jugás'}</span><em>Entrar</em></Link></li>)}
              {campaigns.filter((c) => !tables.some((t) => t.campaignId === c.id)).map((c) => <li key={c.id}><Link to={`/campaign/${c.id}`}><strong>{c.name}</strong><span>Sin partida en curso</span><em>Abrir</em></Link></li>)}
            </ul>
          </section>
        )}

        <section aria-labelledby="hm-chapters">
          <h2 id="hm-chapters">Una historia, tres capítulos</h2>
          <p className="hm-sub">Lo que deciden en uno se recuerda en el siguiente. Cada capítulo alcanza para una o dos noches de juego.</p>
          <ol className="hm-chapters">
            {SAGA.chapters.map((c, i) => {
              const done = saga?.history.some((h) => h.slug === c.slug);
              return (
                <li key={c.slug} className={saga && !done && i > saga.chapter ? 'is-later' : ''}>
                  <img src={c.cover} alt="" loading="lazy" />
                  <h3><span>{ROMAN[i]}</span>{c.title}</h3>
                  <p>{c.synopsis.split(/(?<=[.!?])\s/).slice(0, 2).join(' ')}</p>
                  {saga && <small>{done ? 'Completado' : i === saga.chapter ? 'En curso' : 'Más adelante'}</small>}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="hm-how" aria-labelledby="hm-how">
          <div>
            <h2 id="hm-how">¿Nunca jugaste a D&amp;D?</h2>
            <p>Es una historia que se arma entre todos. Cada persona es un personaje, y la historia les pregunta qué hacen.</p>
            <p>Cuando algo puede salir mal, se tira un dado de 20 caras: cuanto más alto, mejor. El juego hace las cuentas y te muestra por qué salió bien o mal.</p>
            <p>Caminás por los lugares en primera o tercera persona, hablás con la gente, buscás pistas y peleás por turnos. Desde la compu o el teléfono.</p>
            <Link className="hm-text" to="/manual">Leer las reglas completas</Link>
          </div>
          <ul>{PREMADE_HEROES.filter((h) => SAGA.heroes.includes(h.id)).map((h) => <li key={h.id}><img src={h.portrait} alt="" loading="lazy" /><strong>{h.name.split(' ')[0]}</strong><span>{h.role}</span></li>)}</ul>
        </section>

        <section aria-labelledby="hm-own">
          <h2 id="hm-own">Tus propias aventuras</h2>
          {others.length > 0 && (
            <ul className="hm-list">
              {others.map((m) => {
                const s = saves[m.slug], story = findStory(m.slug, own);
                return (
                  <li key={m.slug} className="hm-own">
                    <Link to={s ? `/historia/${m.slug}` : `/jugar/${m.slug}`}><strong>{m.title}</strong><span>{story?.duration}</span><em>{s ? 'Continuar' : 'Jugar'}</em></Link>
                    <Link to={`/crear/${m.slug}`}>Editar</Link>
                    <button onClick={() => { if (confirm(`¿Borrar "${m.title}" y su partida guardada? No se puede deshacer.`)) removeOwn(m.slug); }}>Borrar</button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="hm-sub">Contá una idea en una frase y la inteligencia artificial arma los lugares, personajes, decisiones y combates. Después podés cambiar lo que quieras.</p>
          <Link className="hm-btn" to="/crear">Crear una aventura</Link>
        </section>

        <section className="hm-foot">
          {saga && <button className="hm-text" onClick={() => { if (confirm('¿Borrar la partida guardada de El hierro del cielo? No se puede deshacer.')) remove(SAGA.id); }}>Borrar mi partida guardada</button>}
          {user && <Link className="hm-text" to="/campaign/new">Crear una campaña vacía</Link>}
          {user && <Link className="hm-text" to="/admin">Administración</Link>}
        </section>
      </main>
    </div>
  );
};
