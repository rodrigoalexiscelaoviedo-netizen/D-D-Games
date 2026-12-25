import { expect, it } from 'vitest';
import { authError, friendlyError } from './auth-errors';

it('traduce los errores de acceso', () => {
  expect(authError(new TypeError('Failed to fetch'), 'x')).toContain('sin cuenta');
  expect(authError(new Error('Invalid login credentials'), 'x')).toContain('no coinciden');
  expect(authError(new Error('User already registered'), 'x')).toContain('Ya hay una cuenta');
  expect(authError(new Error('raro'), 'No se pudo entrar.')).toBe('No se pudo entrar.');
});

it('en las pantallas online explica la falta de conexión y deja los mensajes propios', () => {
  expect(friendlyError({ message: 'TypeError: Failed to fetch' }, 'x')).toContain('No pudimos conectar');
  expect(friendlyError(new Error('No se pudo leer quién juega.'), 'x')).toBe('No se pudo leer quién juega.');
  expect(friendlyError(null, 'Algo falló.')).toBe('Algo falló.');
});
