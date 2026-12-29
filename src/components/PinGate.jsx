import { useEffect, useRef, useState } from 'react';

const SESSION_KEY = 'shalimar-pin-auth';
const INACTIVITY_MS = 5 * 60 * 1000;

export default function PinGate({ children }) {
  const configuredPin = String(import.meta.env.VITE_APP_PIN || '').trim();
  const [authorized, setAuthorized] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const timerRef = useRef(null);

  useEffect(() => {
    const storedAt = Number(sessionStorage.getItem(SESSION_KEY));
    if (storedAt && Date.now() - storedAt < INACTIVITY_MS) {
      setAuthorized(true);
      resetTimer();
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(event => window.addEventListener(event, resetTimer));

    return () => {
      clearTimeout(timerRef.current);
      events.forEach(event => window.removeEventListener(event, resetTimer));
    };
  }, []);

  function resetTimer() {
    clearTimeout(timerRef.current);
    if (sessionStorage.getItem(SESSION_KEY)) {
      sessionStorage.setItem(SESSION_KEY, String(Date.now()));
      timerRef.current = setTimeout(logOut, INACTIVITY_MS);
    }
  }

  function logOut() {
    sessionStorage.removeItem(SESSION_KEY);
    setAuthorized(false);
    setPin('');
  }

  function submit(event) {
    event.preventDefault();
    if (!configuredPin) {
      setError('App PIN is not configured. Set VITE_APP_PIN in Vercel.');
      return;
    }
    if (pin === configuredPin) {
      sessionStorage.setItem(SESSION_KEY, String(Date.now()));
      setAuthorized(true);
      setError('');
      resetTimer();
      return;
    }
    setError('Incorrect PIN');
  }

  if (authorized) {
    return typeof children === 'function' ? children({ lock: logOut }) : children;
  }

  return (
    <div className="pin-screen">
      <form className="pin-card" onSubmit={submit}>
        <img src="/logopng.png" alt="Shalimar Lodge" className="pin-logo" />
        <h1>Shalimar Lodge</h1>
        <input
          className="pin-input"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          value={pin}
          onChange={event => setPin(event.target.value)}
          placeholder="Enter PIN"
          autoFocus
        />
        {error && <div className="pin-error">{error}</div>}
        <button className="btn btn-primary pin-submit" type="submit">
          Unlock
        </button>
      </form>
    </div>
  );
}
