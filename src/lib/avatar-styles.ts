// Aspecto de los personajes: retratos hechos con los mismos modelos del mundo 3D.
export const AVATAR_STYLES = [
  { id: 'style-1', name: 'Guerrero', image: '/heroes/lyra.jpg' },
  { id: 'style-2', name: 'Mago', image: '/heroes/elowen.jpg' },
  { id: 'style-3', name: 'Clérigo', image: '/heroes/brannoc.jpg' },
  { id: 'style-4', name: 'Pícaro', image: '/heroes/pip.jpg' },
  { id: 'style-5', name: 'Brujo', image: '/heroes/brujo.jpg' },
  { id: 'style-6', name: 'Bárbaro', image: '/heroes/grumm.jpg' },
  { id: 'style-7', name: 'Paladín', image: '/heroes/aldric.jpg' },
  { id: 'style-8', name: 'Artificiero', image: '/heroes/artificiero.jpg' },
  { id: 'style-9', name: 'Bardo', image: '/heroes/tilo.jpg' },
  { id: 'style-10', name: 'Explorador', image: '/heroes/sylva.jpg' },
  { id: 'style-11', name: 'Monje', image: '/heroes/monje.jpg' },
  { id: 'style-12', name: 'Hechicero', image: '/heroes/hechicero.jpg' },
  { id: 'style-13', name: 'Druida', image: '/heroes/druida.jpg' },
];

interface Portrayed { portrait_url?: string | null; appearance?: string | null; character_class?: string | null }

/** Retrato de un personaje: el propio, el aspecto elegido o el de su clase. Null si no hay ninguno. */
export const portraitOf = (c?: Portrayed | null): string | null =>
  c?.portrait_url ||
  AVATAR_STYLES.find((s) => s.id === c?.appearance)?.image ||
  AVATAR_STYLES.find((s) => s.name === c?.character_class)?.image ||
  null;
