import { friendlyError } from '../../lib/auth-errors';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Step } from '../Shared/Step';

export const CampaignWizard = () => {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState({
    name: '',
    system: 'dnd5e',
    playstyle: 'balanced',
    tone: 'heroic',
  });

  const handleFinish = async () => {
    setError('');
    if (!data.name.trim()) {
      setError('Ponele un nombre a la campaña');
      return;
    }
    setSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('No hay sesión activa');

      const { data: campaign, error: dbError } = await supabase
        .from('campaigns')
        .insert({
          user_id: userData.user.id,
          name: data.name.trim(),
          system: data.system,
          playstyle: data.playstyle,
          tone: data.tone,
          status: 'active',
        })
        .select()
        .single();

      if (dbError) throw dbError;
      navigate(`/campaign/${campaign.id}`);
    } catch (err) {
      setError(friendlyError(err, 'No se pudo crear la campaña'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="wizard-container">
      <form className="wizard-main" onSubmit={(e) => { e.preventDefault(); void handleFinish(); }}>
        <Step title="Crear una campaña vacía">
          <p>Es el lugar donde tu grupo guarda sus personajes, aventuras y notas. Si es tu primera vez, es más fácil elegir una historia lista en el inicio.</p>
          <label className="field-label" htmlFor="cw-name">Nombre de la campaña</label>
          <input id="cw-name" type="text" placeholder="Por ejemplo: Los jueves de dragones" value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} className="input-field" />
          <label className="field-label" htmlFor="cw-style">¿Qué les gusta más?</label>
          <select id="cw-style" value={data.playstyle} onChange={(e) => setData({ ...data, playstyle: e.target.value })} className="input-field">
            <option value="balanced">Un poco de todo (recomendado)</option>
            <option value="tactical">Más combate</option>
            <option value="narrative">Más historia y personajes</option>
          </select>
          <label className="field-label" htmlFor="cw-tone">¿Qué clima tiene?</label>
          <select id="cw-tone" value={data.tone} onChange={(e) => setData({ ...data, tone: e.target.value })} className="input-field">
            <option value="heroic">Heroico</option>
            <option value="dark">Oscuro</option>
            <option value="comedic">Cómico</option>
          </select>
        </Step>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="wizard-buttons">
          <button type="button" onClick={() => navigate('/')} disabled={saving} className="btn-secondary">Cancelar</button>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Creando…' : 'Crear la campaña'}</button>
        </div>
      </form>
    </div>
  );
};
