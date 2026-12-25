import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import './admin-dashboard.css';

export const AdminDashboard = () => {
  const navigate = useNavigate();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adventures, setAdventures] = useState<any[]>([]);
  const [creatures, setCreatures] = useState<number>(0);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    checkAdmin();
    loadStats();
  }, []);

  // Solo entra quien está en la tabla app_admins (sql/006_app_admins.sql).
  // Si la función no existe o falla, se deniega el acceso.
  const checkAdmin = async () => {
    try {
      const { data, error } = await supabase.rpc('is_app_admin');
      setIsAdmin(!error && data === true);
    } catch {
      setIsAdmin(false);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const { count: creatureCount } = await supabase
        .from('creatures')
        .select('*', { count: 'exact', head: true });

      const { data: advs, error } = await supabase.from('adventures').select('*').order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      setAdventures(advs ?? []);
      setCreatures(creatureCount || 0);
    } catch (error) {
      console.error('Error loading stats:', error);
      setNotice({ kind: 'error', text: 'No pudimos cargar los números. Probá recargar la página.' });
    }
  };

  const handleClearAdventures = async () => {
    if (!window.confirm('¿Borrar las aventuras? Esto no se puede deshacer.')) return;

    try {
      await supabase.from('scenes').delete().neq('id', 'null');
      await supabase.from('adventures').delete().neq('id', 'null');
      setNotice({ kind: 'ok', text: 'Listo: las aventuras que podías borrar ya no están.' });
      loadStats();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error desconocido';
      setNotice({ kind: 'error', text: `No se pudieron borrar. ${msg}` });
    }
  };

  if (loading) return <div className="ad-state" role="status"><p>Revisando tu acceso…</p></div>;

  if (!isAdmin) {
    return (
      <div className="ad-state">
        <p>No tenés acceso a este panel.</p>
        <button className="ad-btn ad-btn-ghost" onClick={() => navigate('/dashboard')}>
          Volver al inicio
        </button>
      </div>
    );
  }

  return (
    <div className="ad">
      <header className="ad-top">
        <button className="ad-back" onClick={() => navigate('/dashboard')}>← Volver al inicio</button>
        <p className="ad-eyebrow">Herramientas internas</p>
        <h1>Panel de administración</h1>
        <p className="ad-lede">Desde acá mirás cuántos datos hay cargados.</p>
      </header>

      <main className="ad-main">
        {notice && (
          <div className={`ad-notice ad-notice-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
            <p>{notice.text}</p>
            <button className="ad-btn ad-btn-ghost" onClick={() => setNotice(null)}>Entendido</button>
          </div>
        )}

        <section className="ad-stats" aria-label="Números">
          <div className="ad-stat">
            <span className="ad-stat-label">Aventuras</span>
            <span className="ad-stat-value">{adventures.length}</span>
            <span className="ad-stat-hint">Las 50 más nuevas que podés ver</span>
          </div>
          <div className="ad-stat">
            <span className="ad-stat-label">Criaturas</span>
            <span className="ad-stat-value">{creatures}</span>
            <span className="ad-stat-hint">Importadas de Open5e</span>
          </div>
        </section>

        <section className="ad-card" aria-labelledby="ad-gen-title">
          <h2 id="ad-gen-title">Crear aventuras nuevas</h2>
          <p className="ad-hint">La creación con IA está en una pantalla propia, abierta a cualquiera que tenga cuenta.</p>
          <div className="ad-row"><button className="ad-btn ad-btn-primary" onClick={() => navigate('/crear')}>Crear una aventura</button></div>
        </section>

        <section className="ad-card" aria-labelledby="ad-list-title">
          <h2 id="ad-list-title">Últimas aventuras</h2>
          {adventures.length === 0 ? (
            <p className="ad-empty">Todavía no hay aventuras.</p>
          ) : (
            <ul className="ad-list">
              {adventures.map((adv) => (
                <li key={adv.id} className="ad-item">
                  <h3>{adv.title}</h3>
                  <p className="ad-meta">
                    Nivel {adv.suggested_level} · {adv.scene_count} escenas · {adv.duration}
                  </p>
                  {adv.synopsis && <p className="ad-synopsis">{adv.synopsis}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ad-card ad-danger" aria-labelledby="ad-danger-title">
          <h2 id="ad-danger-title">Zona de peligro</h2>
          <p className="ad-hint">
            Esto borra las aventuras que tenés permiso de borrar. No se puede deshacer.
          </p>
          <button className="ad-btn ad-btn-danger" onClick={handleClearAdventures}>
            Borrar aventuras
          </button>
        </section>
      </main>
    </div>
  );
};
