import { useEffect, useState } from 'react';
import { auth } from '../api.js';
import AuthLayout from '../components/public/AuthLayout.jsx';
import { Button, Field, OscillLoader, PublicHeader } from '../components/ui/index.js';

// Leaves the reset link and opens the signed-out area on the given screen.
const leaveTo = (publicView) => {
  window.history.replaceState(publicView ? { publicView } : {}, '', '/');
  window.location.reload();
};

const ResetPasswordPage = ({ onNavigateToLogin }) => {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token'));
  const [status, setStatus] = useState('checking'); // checking | ready | invalid | done
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const goToLogin = onNavigateToLogin || (() => leaveTo('login'));

  useEffect(() => {
    if (!token) {
      setError('Invalid reset link');
      setStatus('invalid');
      return;
    }
    auth.validateResetToken(token)
      .then((response) => setStatus(response.valid ? 'ready' : 'invalid'))
      .catch(() => {
        setError('Unable to validate reset link.');
        setStatus('invalid');
      });
  }, [token]);

  useEffect(() => {
    if (status !== 'done') return undefined;
    const timer = setTimeout(goToLogin, 3000);
    return () => clearTimeout(timer);
  }, [status]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!password || !confirmPassword) { setError('Please fill in all fields'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters long'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match'); return; }

    setLoading(true);
    try {
      await auth.resetPassword(token, password);
      setStatus('done');
    } catch (err) {
      setError(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  const screens = {
    checking: {
      title: 'One Moment.',
      lead: 'Validating reset link…',
      body: (
        <div className="os-page-loader">
          <OscillLoader size="md" label="Validating reset link" />
        </div>
      ),
    },
    invalid: {
      title: <>Link <br />Expired.</>,
      lead: error || 'This password reset link has expired or is invalid.',
      body: (
        <div className="auth-actions">
          <Button onClick={goToLogin}>Back to log in</Button>
        </div>
      ),
    },
    done: {
      title: <>Password <br />Reset.</>,
      lead: 'Your password has been reset. You will be taken to the log in screen.',
      body: (
        <div className="auth-actions">
          <Button onClick={goToLogin}>Go to log in</Button>
        </div>
      ),
    },
    ready: {
      title: <>Choose a <br />New Password.</>,
      lead: 'Enter your new password below.',
      body: (
        <form className="auth-form" onSubmit={submit}>
          <Field title="New password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
          <Field title="Confirm password" type="password" autoComplete="new-password" placeholder="Repeat the new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <div className="auth-actions">
            <Button type="submit" disabled={loading}>{loading ? 'Resetting…' : 'Reset password'}</Button>
            <Button variant="outline" onClick={goToLogin}>Back to log in</Button>
          </div>
        </form>
      ),
    },
  };
  const screen = screens[status];

  return (
    <div className="lp">
      <PublicHeader
        mobileText="menu"
        onSignIn={goToLogin}
        onBegin={() => leaveTo('signup')}
        onHome={() => leaveTo()}
      />
      <AuthLayout kicker="Password reset" title={screen.title} lead={screen.lead}>
        {screen.body}
      </AuthLayout>
    </div>
  );
};

export default ResetPasswordPage;
