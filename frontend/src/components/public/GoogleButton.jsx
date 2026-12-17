import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/index.js';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'your-google-client-id-here';

const GoogleMark = () => (
  <svg
    className="auth-google-icon"
    viewBox="0 0 24 24"
    width="16"
    height="16"
    aria-hidden="true"
  >
    <path
      fill="#4285F4"
      d="M21.8 12.23c0-.72-.06-1.41-.18-2.07H12v3.92h5.5c-.24 1.27-.95 2.34-2.02 3.06v2.54h3.27c1.91-1.76 3.05-4.36 3.05-7.45Z"
    />
    <path
      fill="#34A853"
      d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.27-2.54c-.91.61-2.08.98-3.49.98-2.68 0-4.95-1.81-5.76-4.25H2.86v2.62A10 10 0 0 0 12 22Z"
    />
    <path
      fill="#FBBC05"
      d="M6.24 13.72A6.01 6.01 0 0 1 5.93 12c0-.6.11-1.18.31-1.72V7.66H2.86A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.34l3.18-2.62Z"
    />
    <path
      fill="#EA4335"
      d="M12 6.03c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.98 14.75 2 12 2a10 10 0 0 0-9.14 5.66l3.38 2.62c.81-2.44 3.08-4.25 5.76-4.25Z"
    />
  </svg>
);

const GoogleButton = ({ signUp, onCredential }) => {
  const holder = useRef(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [status, setStatus] = useState('loading'); // loading | ready | unavailable

  useEffect(() => {
    let timer;
    let tries = 0;
    const check = () => {
      if (window.google?.accounts?.id) {
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (response) => callback.current(response.credential),
          auto_select: false,
        });
        setStatus('ready');
      } else if (tries++ < 25) {
        timer = setTimeout(check, 200);
      } else {
        setStatus('unavailable');
      }
    };
    check();
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const el = holder.current;
    if (status !== 'ready' || !el) return undefined;
    const render = () => {
      el.innerHTML = '';
      try {
        window.google.accounts.id.renderButton(el, {
          theme: 'filled_black',
          size: 'large',
          shape: 'rectangular',
          width: Math.min(Math.max(el.offsetWidth, 200), 400),
          text: signUp ? 'signup_with' : 'signin_with',
        });
      } catch {
        setStatus('unavailable');
      }
    };
    render();
    window.addEventListener('resize', render);
    return () => window.removeEventListener('resize', render);
  }, [status, signUp]);

  if (status === 'unavailable') {
    return (
      <Button variant="outline" block disabled>
        Google sign-in is unavailable
      </Button>
    );
  }

  return (
    <div className="auth-google" aria-busy={status === 'loading'}>
      <div className="auth-google-custom" aria-hidden="true">
        <GoogleMark />
        <span>{signUp ? 'Sign up with Google' : 'Sign in with Google'}</span>
      </div>
      <div className="auth-google-overlay" ref={holder} />
    </div>
  );
};

export default GoogleButton;