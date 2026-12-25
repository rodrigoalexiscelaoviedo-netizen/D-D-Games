import React from 'react';
import type { ReactNode } from 'react';

interface Props { children: ReactNode }
interface State { error?: Error }

/** Al publicar una versión nueva, las pantallas viejas ya no se pueden descargar: alcanza con recargar. */
const isStale = (e: Error) => /dynamically imported module|module script failed|ChunkLoad/i.test(e.message);
const KEY = 'dnd_recarga';

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Error de la app:', error);
    try {
      // Una sola vez por minuto, para no entrar en un ciclo si falta internet.
      if (isStale(error) && Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) > 60_000) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
      }
    } catch { /* sin almacenamiento */ }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main role="alert" style={{ display: 'grid', justifyItems: 'center', alignContent: 'center', gap: 18, minHeight: '100dvh', padding: 24, textAlign: 'center', background: 'var(--bg-base)', color: 'var(--ink)', font: '400 18px/1.5 var(--font-body)' }}>
        <h1 style={{ margin: 0, font: '600 30px var(--font-title)', color: 'var(--gold-bright)' }}>Esto no se pudo abrir</h1>
        <p style={{ margin: 0, maxWidth: '44ch' }}>{isStale(error) ? 'Puede que se haya cortado internet. Revisá la conexión y recargá.' : 'Algo falló de nuestro lado. Tu partida está guardada: recargá para seguir.'}</p>
        <button onClick={() => window.location.reload()} style={{ minHeight: 50, padding: '0 26px', border: 0, borderRadius: 5, background: 'var(--gold)', color: '#1a120a', font: '400 19px var(--font-body)', cursor: 'pointer' }}>Recargar</button>
        <details style={{ color: 'var(--ink-muted)', fontSize: 15 }}><summary style={{ cursor: 'pointer' }}>Detalles técnicos</summary><code>{error.message}</code></details>
      </main>
    );
  }
}
