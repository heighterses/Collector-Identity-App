import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import AuthLayout from './AuthLayout.jsx';
import GoogleButton from './GoogleButton.jsx';
import { Button, Field } from '../ui/index.js';

// Sign-up copy is from the frame. Sign-in and password reset have no frame
// and are derived from it.
const COPY = {
  signup: {
    kicker: 'Begin your identity',
    title: <>Begin Your <br />Identity.</>,
    lead: 'OSCILL starts with an artwork-not a questionnaire. Create an account, then bring one work that stays with you.',
    submit: 'Create account',
    busy: 'Creating account…',
  },
  login: {
    kicker: 'Sign in',
    title: <>Welcome <br />Back.</>,
    lead: 'Sign in to return to your archive, your reflections and the identity taking shape around them.',
    submit: 'Log in',
    busy: 'Signing in…',
  },
  forgot: {
    kicker: 'Password reset',
    title: <>Reset Your <br />Password.</>,
    lead: 'Enter your email address and we will send you a link to choose a new password.',
    submit: 'Send reset link',
    busy: 'Sending…',
  },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AuthScreen = ({ mode, onModeChange, onAuthSuccess }) => {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sent, setSent] = useState(false);

  const copy = COPY[mode] || COPY.signup;
  const isSignUp = mode === 'signup';
  const isForgot = mode === 'forgot';

  // Clear per-screen state when the mode changes (including via Back).
  useEffect(() => {
    setError('');
    setShowPassword(false);
    setSent(false);
    setForm((f) => ({ ...f, password: '' }));
    if (mode !== 'login') setNotice('');
  }, [mode]);

  const change = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const switchTo = (next) => { setNotice(''); onModeChange(next); };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const email = form.email.trim();

    if (isForgot) {
      if (!EMAIL_PATTERN.test(email)) { setError('Please enter a valid email address'); return; }
    } else if (!email || !form.password.trim()) {
      setError('Email and password are required');
      return;
    }
    if (isSignUp && !form.name.trim()) { setError('Name is required for signup'); return; }

    setLoading(true);
    try {
      if (isForgot) {
        // The same message shows whether or not the account exists.
        await auth.forgotPassword(email).catch(() => {});
        setSent(true);
      } else if (isSignUp) {
        const response = await auth.signup({ email, password: form.password, name: form.name.trim() });
        onModeChange('login');
        setNotice(response.message);
      } else {
        await onAuthSuccess(await auth.login({ email, password: form.password }));
      }
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const google = async (credential) => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await onAuthSuccess(await auth.googleSignIn(credential));
    } catch (err) {
      setError(err.message || 'Google Sign-In failed');
    } finally {
      setLoading(false);
    }
  };

  if (isForgot && sent) {
    return (
      <AuthLayout
        kicker={copy.kicker}
        title={<>Check Your <br />Email.</>}
        lead="If an account exists for that email, a password reset link has been sent."
      >
        <div className="auth-actions">
          <Button onClick={() => switchTo('login')}>Back to log in</Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout kicker={copy.kicker} title={copy.title} lead={copy.lead}>
      {notice && <p className="auth-notice" role="status">{notice}</p>}

      <form className="auth-form" onSubmit={submit}>
        {isSignUp && (
          <Field title="Name" name="name" value={form.name} onChange={change} autoComplete="name" placeholder="Your name" required />
        )}
        <Field title="Email" name="email" type="email" value={form.email} onChange={change} autoComplete="email" placeholder="you@example.com" required />
        {!isForgot && (
          <Field
            title="Password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            value={form.password}
            onChange={change}
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            placeholder={isSignUp ? 'At least 8 characters' : 'Your password'}
            minLength={isSignUp ? 8 : undefined}
            required
            trailing={(
              <button
                type="button"
                className="auth-link"
                onClick={() => setShowPassword((s) => !s)}
                aria-pressed={showPassword}
                aria-label="Show password"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            )}
          />
        )}
        {mode === 'login' && (
          <button type="button" className="auth-link auth-forgot" onClick={() => switchTo('forgot')}>
            Forgot your password?
          </button>
        )}

        {error && <p className="auth-error" role="alert">{error}</p>}

        <div className="auth-actions">
          <Button type="submit" disabled={loading}>{loading ? copy.busy : copy.submit}</Button>

          {isForgot ? (
            <Button variant="outline" onClick={() => switchTo('login')}>Back to log in</Button>
          ) : (
            <>
              <p className="auth-switch auth-desktop">
                {isSignUp ? 'Already have an account?' : 'New to OSCILL?'}{' '}
                <button type="button" className="auth-link auth-link--inline" onClick={() => switchTo(isSignUp ? 'login' : 'signup')}>
                  {isSignUp ? 'Log in' : 'Create an account'}
                </button>
              </p>
              <Button variant="outline" className="auth-phone" onClick={() => switchTo(isSignUp ? 'login' : 'signup')}>
                {isSignUp ? 'Login' : 'Create account'}
              </Button>
            </>
          )}
        </div>
      </form>

      {!isForgot && (
        <div className="auth-alt">
          <span className="auth-or">or</span>
          <GoogleButton signUp={isSignUp} onCredential={google} />
        </div>
      )}

      <p className="auth-tagline auth-desktop">Art → Reflection → Identity, in progress</p>
    </AuthLayout>
  );
};

export default AuthScreen;
