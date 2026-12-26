export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

const PROMPT_SEEN_KEY = 'acuity.library.pwaPrompt.v1';

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) return true;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return nav.standalone === true;
  } catch {
    return false;
  }
}

export function shouldShowInstallPrompt(): boolean {
  if (typeof window === 'undefined') return false;
  if (isStandalonePwa()) return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('install') === '1') return true;
  if (window.location.hash === '#library-guide') return false;
  if (['book', 'q', 'format', 'overview', 'audio', 'librarian', 'ask'].some(key => params.has(key))) return false;
  try {
    return window.localStorage.getItem(PROMPT_SEEN_KEY) !== 'dismissed';
  } catch {
    return false;
  }
}

export function markInstallPromptDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROMPT_SEEN_KEY, 'dismissed');
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

export function librarySwScope(): string {
  if (typeof window === 'undefined') return '/library/';
  return window.location.hostname.toLowerCase() === 'library.acuity.institute' ? '/' : '/library/';
}

export async function registerLibraryServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  try {
    return await navigator.serviceWorker.register('/library/sw.js', { scope: librarySwScope() });
  } catch {
    return undefined;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
