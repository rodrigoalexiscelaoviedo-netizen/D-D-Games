const NETWORK = /failed to fetch|networkerror|load failed|fetch failed|network request/i;
const textOf = (err: unknown): string => (err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err ?? ''));

/** ¿Falló porque no se llega al servidor? */
export const isOffline = (err: unknown): boolean => NETWORK.test(textOf(err));

/** Mensaje para mostrar en cualquier pantalla online: claro si se cortó la conexión o la sesión. */
export function friendlyError(err: unknown, fallback: string): string {
  const m = textOf(err);
  if (NETWORK.test(m)) return 'No pudimos conectar con el servidor. Revisá tu internet y probá de nuevo en unos minutos.';
  if (/jwt|not authenticated/i.test(m)) return 'Se venció tu sesión. Volvé a entrar.';
  if (/row-level security|permission denied/i.test(m)) return 'No tenés permiso para hacer eso en esta mesa.';
  return m || fallback;
}

/** Explica en criollo por qué no se pudo entrar o crear la cuenta. */
export function authError(err: unknown, fallback: string): string {
  const m = textOf(err).toLowerCase();
  if (NETWORK.test(m)) return 'No pudimos conectar con el servidor. Revisá tu internet y probá de nuevo en unos minutos. Mientras tanto podés jugar sin cuenta.';
  if (/invalid login credentials/.test(m)) return 'El email o la contraseña no coinciden.';
  if (/email not confirmed/.test(m)) return 'Falta confirmar tu email: buscá el mensaje que te mandamos y tocá el enlace.';
  if (/already registered|already been registered/.test(m)) return 'Ya hay una cuenta con ese email. Probá entrar.';
  if (/rate limit|too many|security purposes/.test(m)) return 'Demasiados intentos seguidos. Esperá unos minutos y probá otra vez.';
  if (/validate email|invalid.*email|email.*invalid/.test(m)) return 'Ese email no parece válido.';
  if (/weak|password/.test(m)) return 'Esa contraseña no sirve: usá una más larga o menos común.';
  return fallback;
}
