// /unirse/:playthroughId — entra a la mesa desde el enlace que mandó quien dirige.

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { friendlyError, isOffline } from '../lib/auth-errors';
import { supabase } from '../lib/supabase';
import './home.css';

export const JoinTable = () => {
  const { playthroughId = '' } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data, error: e } = await supabase.rpc('join_playthrough', { p_playthrough_id: playthroughId });
      if (!alive) return;
      if (!e && data) { navigate(`/campaign/${data}/play/${playthroughId}/lobby`, { replace: true }); return; }
      setError(isOffline(e) ? friendlyError(e, '') : /completa/.test(e?.message ?? '') ? 'Esta mesa ya está completa.' : /no existe|terminó|uuid/.test(e?.message ?? '') ? 'Esta partida ya terminó, o el enlace está incompleto. Pedile a quien dirige que te lo mande de nuevo.' : 'No pudimos sumarte a la mesa. Pedile a quien dirige que te invite con tu email.');
    })();
    return () => { alive = false; };
  }, [playthroughId, navigate]);

  return (
    <div className="hm">
      <main className="sw">
        {error ? <><h1>No pudiste entrar</h1><p role="alert">{error}</p><Link className="hm-btn is-main" to="/">Ir al inicio</Link></> : <p role="status">Entrando a la mesa…</p>}
      </main>
    </div>
  );
};
