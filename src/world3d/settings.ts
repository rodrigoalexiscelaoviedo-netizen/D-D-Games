// Preferencias de la vista 3D: se recuerdan en este dispositivo.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Quality } from './assets';

export type CameraMode = 'first' | 'third' | 'tactical';

export const isTouch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Punto de partida según el dispositivo; después se ajusta solo si la imagen va lenta. */
const guessQuality = (): Quality => {
  if (typeof navigator === 'undefined') return 'medium';
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (isTouch()) return memory >= 6 && navigator.hardwareConcurrency >= 6 ? 'medium' : 'low';
  return navigator.hardwareConcurrency >= 8 ? 'high' : 'medium';
};

interface ViewSettings {
  camera: CameraMode;
  quality: Quality;
  /** La persona la eligió: no se cambia sola. */
  qualityFixed: boolean;
  sensitivity: number;
  setCamera(c: CameraMode): void;
  setQuality(q: Quality, fixed?: boolean): void;
  setSensitivity(n: number): void;
}

export const useViewSettings = create<ViewSettings>()(persist((set) => ({
  camera: 'third',
  quality: guessQuality(),
  qualityFixed: false,
  sensitivity: 1,
  setCamera: (camera) => set({ camera }),
  setQuality: (quality, fixed = true) => set({ quality, qualityFixed: fixed }),
  setSensitivity: (sensitivity) => set({ sensitivity }),
}), { name: 'dnd_vista_3d' }));

/** ¿El navegador puede dibujar en 3D? */
export const supports3D = (() => {
  let ok: boolean | null = null;
  return () => {
    if (ok === null) { try { ok = !!document.createElement('canvas').getContext('webgl2'); } catch { ok = false; } }
    return ok;
  };
})();
