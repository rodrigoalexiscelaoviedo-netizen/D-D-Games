import { useEffect, useRef, useState } from 'react';
import { type CameraMode, useViewSettings } from '../world3d/settings';
import type { Quality } from '../world3d/assets';
import { audioManager } from '../lib/audio';

const CAMERAS: { id: CameraMode; label: string; short: string }[] = [{ id: 'first', label: 'Primera persona', short: '1ª' }, { id: 'third', label: 'Tercera persona', short: '3ª' }, { id: 'tactical', label: 'Vista de tablero', short: 'Tablero' }];

export function CameraPicker() {
  const { camera, setCamera } = useViewSettings();
  return (
    <div className="st-seg" role="group" aria-label="Cámara">
      {CAMERAS.map((c) => <button key={c.id} aria-pressed={camera === c.id} aria-label={c.label} title={c.label} onClick={() => setCamera(c.id)}>{c.short}</button>)}
    </div>
  );
}

const canFull = () => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
/** Pantalla completa y, en el teléfono, apaisado si el sistema lo permite. */
export async function goFullscreen() {
  try {
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> }).lock?.('landscape');
  } catch { /* el navegador no lo permite */ }
}

export function ViewMenu({ onHelp, onJournal, notes, onExit, exitLabel = 'Guardar y salir' }: { exitLabel?: string; onHelp?(): void; onJournal?(): void; notes?: number; onExit?(): void }) {
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(audioManager.isEnabled());
  const root = useRef<HTMLDivElement>(null);
  const { quality, setQuality, sensitivity, setSensitivity } = useViewSettings();
  useEffect(() => audioManager.subscribe(setSound), []);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('pointerdown', out); addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [open]);
  const run = (fn?: () => void) => () => { setOpen(false); fn?.(); };
  return (
    <div className="st-menu" ref={root}>
      <button className="st-menubtn" aria-expanded={open} onClick={() => setOpen(!open)}>Menú</button>
      {open && (
        <div className="st-menupop">
          {onJournal && <button onClick={run(onJournal)}>Diario{notes ? ` (${notes})` : ''}</button>}
          {onHelp && <button onClick={run(onHelp)}>Cómo se juega</button>}
          <button onClick={() => audioManager.setEnabled(!sound)}>{sound ? 'Apagar sonido' : 'Encender sonido'}</button>
          {canFull() && <button onClick={run(() => void goFullscreen())}>Pantalla completa</button>}
          <label>Gráficos<select value={quality} onChange={(e) => setQuality(e.target.value as Quality)}><option value="low">Livianos</option><option value="medium">Medios</option><option value="high">Altos</option></select></label>
          <label>Velocidad al mirar<input type="range" min="0.4" max="2" step="0.1" value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))} /></label>
          {onExit && <button onClick={run(onExit)}>{exitLabel}</button>}
        </div>
      )}
    </div>
  );
}

export function Panel({ title, sub, onClose, wide, paper, children }: { title: string; sub?: string; onClose?(): void; wide?: boolean; paper?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (!ref.current?.contains(document.activeElement)) ref.current?.focus(); }, []);
  return (
    <section ref={ref} tabIndex={-1} role="dialog" aria-label={title} className={`st-panel ${wide ? 'is-wide' : ''} ${paper ? 'is-paper' : ''}`} onKeyDown={(e) => { if (e.key === 'Escape') onClose?.(); }}>
      <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{onClose && <button className="st-x" aria-label="Cerrar" onClick={onClose}>×</button>}</header>
      <div className="st-body">{children}</div>
    </section>
  );
}

export const Prose = ({ text }: { text: string }) => <div className="st-prose">{text.split(/\n\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</div>;

/** Dado de 20 caras que gira y se detiene en el resultado. */
export function D20({ value, rolling, ok }: { value: number | null; rolling: boolean; ok?: boolean }) {
  const [face, setFace] = useState(20);
  useEffect(() => {
    if (!rolling) { if (value) setFace(value); return; }
    const t = setInterval(() => setFace(1 + Math.floor(Math.random() * 20)), 75);
    return () => clearInterval(t);
  }, [rolling, value]);
  return (
    <svg className={`st-d20 ${rolling ? 'is-rolling' : ''} ${ok === true ? 'is-ok' : ok === false ? 'is-bad' : ''}`} viewBox="0 0 120 132" role="img" aria-label={rolling || !value ? 'Dado de 20 caras' : `Salió ${value}`}>
      <g strokeLinejoin="round" strokeWidth="1.5">
        <path className="f1" d="M60 4 112 34 88 88 32 88 8 34Z" /><path className="f2" d="M60 4 88 88H32Z" transform="translate(0 0)" />
        <path className="f3" d="M8 34 32 88 8 96Z" /><path className="f3" d="M112 34 88 88 112 96Z" /><path className="f4" d="M32 88H88L60 128Z" /><path className="f5" d="M8 96 32 88 60 128Z" /><path className="f5" d="M112 96 88 88 60 128Z" />
      </g>
      <text x="60" y="74" textAnchor="middle">{face}</text>
    </svg>
  );
}
