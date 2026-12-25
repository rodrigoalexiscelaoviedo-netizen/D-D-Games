/** Explica en criollo por qué no se pudo entrar o crear la cuenta. */
export function authError(err: unknown, fallback: string): string {
  const m = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  if (/failed to fetch|networkerror|load failed|fetch failed|network request/.test(m)) return 'No pudimos conectar con el servidor. Revisá tu internet y probá de nuevo en unos minutos. Mientras tanto podés jugar sin cuenta.';
  if (/invalid login credentials/.test(m)) return 'El email o la contraseña no coinciden.';
  if (/email not confirmed/.test(m)) return 'Falta confirmar tu email: buscá el mensaje que te mandamos y tocá el enlace.';
  if (/already registered|already been registered/.test(m)) return 'Ya hay una cuenta con ese email. Probá entrar.';
  if (/rate limit|too many|security purposes/.test(m)) return 'Demasiados intentos seguidos. Esperá unos minutos y probá otra vez.';
  if (/validate email|invalid.*email|email.*invalid/.test(m)) return 'Ese email no parece válido.';
  if (/weak|password/.test(m)) return 'Esa contraseña no sirve: usá una más larga o menos común.';
  return fallback;
}
