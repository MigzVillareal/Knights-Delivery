import { useState } from 'react';
import './AdminPage.css';

const ADMIN_SESSION_KEY = 'knights_admin_session';

export function getStoredAdminSession() {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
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
  const [error, setError] = useState('');

  function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim().toLowerCase();
    if (cleanUser !== 'admin1' || password !== 'admin1') {
      setError('Invalid admin credentials. Only authorized admin accounts can sign in.');
      return;
    }

    onLoginSuccess({
      username: 'admin1',
      role: 'Admin',
      loggedInAt: new Date().toISOString(),
    });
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
            <label>Admin Username</label>
            <div className="inputwrap">
              <span className="lead"><i className="fa-solid fa-user-shield" /></span>
              <input
                type="text"
                className="input has-lead"
                placeholder="Enter admin username"
                value={username}
                onChange={e => { setUsername(e.target.value); setError(''); }}
                autoComplete="username"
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

          <button type="submit" className="btn btn-primary" style={{ marginTop: 18 }}>
            <i className="fa-solid fa-right-to-bracket" /> Sign In to Admin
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
