import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { BeforeInstallPromptEvent } from '../lib/libraryPwa';
import './libraryInstallPrompt.css';

type LibraryInstallPromptProps = {
  open: boolean;
  onDismiss: () => void;
  nativePrompt?: BeforeInstallPromptEvent | null;
  onNativeInstall?: () => void;
};

function IosShareIcon() {
  return (
    <span className="library-pwa-share-badge" aria-label="Share">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3v12" />
        <path d="M7.5 7.5 12 3l4.5 4.5" />
        <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      </svg>
    </span>
  );
}

export default function LibraryInstallPrompt({
  open,
  onDismiss,
  nativePrompt,
  onNativeInstall,
}: LibraryInstallPromptProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      className="library-pwa-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <section
        className={`library-pwa-modal${nativePrompt ? ' no-pointer' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-pwa-title"
        aria-describedby="library-pwa-instructions"
      >
        <header className="library-pwa-header">
          <em className="library-pwa-eyebrow">Install Acuity.Library</em>
          <button
            ref={closeButtonRef}
            type="button"
            className="library-pwa-close"
            onClick={onDismiss}
            aria-label="Close install prompt"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <picture className="library-pwa-spotlight">
          <source srcSet="/library/pwa/library-icon-spotlight.webp" type="image/webp" />
          <img
            src="/library/pwa/library-icon-spotlight.jpg"
            alt="Acuity Library icon highlighted on an iPhone home screen"
            width={1024}
            height={576}
            decoding="async"
          />
        </picture>

        <div className="library-pwa-body">
          <h2 id="library-pwa-title">Add to Home for Best Experience</h2>
          <p id="library-pwa-instructions">
            Tap the Share icon <IosShareIcon /> in the bottom navigation bar and select &ldquo;Add to Home Screen&rdquo;.
          </p>
        </div>

        <div className="library-pwa-actions">
          {nativePrompt && onNativeInstall && (
            <button
              type="button"
              className="library-pwa-install-btn"
              onClick={onNativeInstall}
            >
              Install Acuity.Library
            </button>
          )}
          <button
            type="button"
            className="library-pwa-dismiss"
            onClick={onDismiss}
          >
            Got it
          </button>
        </div>
      </section>
    </div>
  );
}
