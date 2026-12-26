import { useCallback, useEffect, useRef, useState } from 'react';

type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
};

declare global {
  interface Window { turnstile?: TurnstileApi }
}

export const TURNSTILE_SITE_KEY =
  (import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined) || '0x4AAAAAAGtJoTKOzFqMQpiz';

export const HUMAN_CHECK_FAILED = 'We couldn’t confirm you’re human. Please try again.';
export const HUMAN_CHECK_PENDING = 'Please complete the human check first.';

let loader: Promise<void> | null = null;

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!loader) {
    loader = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loader = null;
        script.remove();
        reject(new Error('Human check unavailable'));
      };
      document.head.appendChild(script);
    });
  }
  return loader;
}

/**
 * Explicitly rendered, single-use human check. Call reset() after every
 * request so the next attempt receives a fresh token.
 */
export function useTurnstile(action: string, active = true) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!active) return undefined;
    setFailed(false);
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile || widgetId.current) return;
        widgetId.current = window.turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          ...(action === 'librarian_voice' ? { size: 'flexible' } : {}),
          theme: 'dark',
          'response-field': false,
          callback: (value: string) => { if (cancelled) return; setToken(value); setFailed(false); },
          'expired-callback': () => { if (!cancelled) setToken(''); },
          'timeout-callback': () => { if (!cancelled) { setToken(''); setFailed(true); } },
          'error-callback': () => { if (cancelled) return; setToken(''); setFailed(true); },
        });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
      setToken('');
    };
  }, [action, active, attempt]);

  const reset = useCallback(() => {
    setToken('');
    setFailed(false);
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    else setAttempt(value => value + 1);
  }, []);

  return { containerRef, token, failed, reset };
}
