/** Página a la que vuelve después de entrar; solo rutas de esta misma app. */
export const backTo = (search: string) => {
  const v = new URLSearchParams(search).get('volver') ?? '/';
  return /^\/(?![\\/])/.test(v) ? v : '/';
};
