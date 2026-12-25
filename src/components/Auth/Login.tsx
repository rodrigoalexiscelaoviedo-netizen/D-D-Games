import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { authError } from '../../lib/auth-errors';
import { backTo } from '../../lib/back-to';

export const Login = () => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      await auth.login(email, password);
      navigate(backTo(search), { replace: true });
    } catch (err) {
      setError(authError(err, 'No se pudo entrar. Revisá el email y la contraseña.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h1>D&D VTT</h1>
        <p className="subtitle">Tu campaña, lista para jugar</p>

        <form onSubmit={handleSubmit}>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input-field"
            disabled={isLoading}
          />
          <input
            type="password"
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input-field"
            disabled={isLoading}
          />
          {error && <p className="error-text">{error}</p>}
          <button type="submit" className="btn-primary" disabled={isLoading}>
            {isLoading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        <p className="text-center">
          ¿Sin cuenta?{' '}
          <Link to={`/signup${search}`} className="link">Registrate</Link>
        </p>
        <p className="text-center"><Link to="/" className="link">Jugar sin cuenta</Link></p>
      </div>
    </div>
  );
};
