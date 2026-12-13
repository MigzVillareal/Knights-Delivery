import { useState } from 'react';
import { login as apiLogin } from '../../api/auth.js';
import { fetchOperationsSummary } from '../../api/operations.js';
import { setStoredToken, clearStoredToken } from '../../api/client.js';
import './AdminPage.css';

const ADMIN_SESSION_KEY = 'knights_admin_session';

export function getStoredAdminSession() {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.username === 'admin1') {
      localStorage.removeItem(ADMIN_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredAdminSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(ADMIN_SESSION_KEY);
    } else {
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export default function AdminLoginPage({ onLoginSuccess, onBackToApp }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const email = username.trim();
    if (!email || !password) {
      setError('Please enter your admin email and password.');
      return;
    }

    setLoading(true);
    try {
      clearStoredToken();
      const result = await apiLogin({ email, password });
      if (!result?.access_token || result.access_token === 'dev-token') {
        throw new Error('Authentication service is not configured in this environment.');
      }
      setStoredToken(result.access_token);
      try {
        await fetchOperationsSummary();
      } catch (authzErr) {
        clearStoredToken();
        if (authzErr?.status === 403) {
          throw new Error('Access denied. Only admin accounts can sign in here.');
        }
        throw new Error('Unable to verify admin access. Please try again.');
      }
      onLoginSuccess({
        username: result?.user?.email || email,
        role: 'Operations Admin',
        loggedInAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err?.message && !/supabase/i.test(err.message)
        ? err.message
        : 'Invalid admin credentials. Please check your email and password.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-login-shell">
      <div className="admin-login-card">
        <div className="admin-login-brand">
          <div className="admin-login-badge">
            <i className="fa-solid fa-shield-halved" />
          </div>
          <div>
            <h1>Knights Admin</h1>
          </div>
        </div>

        {error && (
          <div className="admin-error-box">
            <i className="fa-solid fa-triangle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>Admin Email</label>
            <div className="inputwrap">
              <span className="lead"><i className="fa-solid fa-user-shield" /></span>
              <input
                type="email"
                className="input has-lead"
                placeholder="Enter admin email"
                value={username}
                onChange={e => { setUsername(e.target.value); setError(''); }}
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div className="field">
            <label>Password</label>
            <div className="inputwrap">
              <span className="lead"><i className="fa-solid fa-lock" /></span>
              <input
                type={showPass ? 'text' : 'password'}
                className="input has-lead"
                placeholder="Enter password"
                value={password}
                onChange={e => { setPassword(e.target.value); setError(''); }}
                autoComplete="current-password"
                style={{ paddingRight: 42 }}
                required
              />
              <button
                type="button"
                onClick={() => setShowPass(s => !s)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  cursor: 'pointer',
                  fontSize: 15,
                }}
              >
                <i className={`fa-solid ${showPass ? 'fa-eye-slash' : 'fa-eye'}`} />
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ marginTop: 18 }} disabled={loading}>
            <i className="fa-solid fa-right-to-bracket" /> {loading ? 'Signing In...' : 'Sign In to Admin'}
          </button>
        </form>

        <div style={{ marginTop: 18, textAlign: 'center' }}>
          <button
            type="button"
            onClick={onBackToApp}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--muted)',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <i className="fa-solid fa-arrow-left" style={{ marginRight: 6 }} />
            Return to Knights Delivery
          </button>
        </div>
      </div>
    </div>
  );
}
