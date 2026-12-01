import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/index.js';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'your-google-client-id-here';

/**
 * Google Identity Services button. Google draws it, so only the options it
 * offers can be styled. `signUp` switches the wording.
 */
const GoogleButton = ({ signUp, onCredential }) => {
  const holder = useRef(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [status, setStatus] = useState('loading'); // loading | ready | unavailable

  // The script tag in index.html loads asynchronously.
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
          logo_alignment: 'center',
          width: Math.min(Math.max(el.offsetWidth, 200), 400), // Google caps at 400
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
  return <div className="auth-google" ref={holder} aria-busy={status === 'loading'} />;
};

export default GoogleButton;
