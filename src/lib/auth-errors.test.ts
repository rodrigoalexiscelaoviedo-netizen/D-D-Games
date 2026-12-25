import { expect, it } from 'vitest';
import { authError } from './auth-errors';

it('traduce los errores de acceso', () => {
  expect(authError(new TypeError('Failed to fetch'), 'x')).toContain('sin cuenta');
  expect(authError(new Error('Invalid login credentials'), 'x')).toContain('no coinciden');
  expect(authError(new Error('User already registered'), 'x')).toContain('Ya hay una cuenta');
  expect(authError(new Error('raro'), 'No se pudo entrar.')).toBe('No se pudo entrar.');
});
