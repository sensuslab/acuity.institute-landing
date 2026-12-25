/**
 * Standalone lightweight launcher for pre-rendered static /library/<slug>/ and hub pages.
 * Renders the branded floating pill (and binds any "Ask me about this record" button)
 * without loading React until the visitor interacts.
 */
import './librarian.css';

const DISMISSED_KEY = 'acuity.librarian.dismissed.v1';

function readRecordMeta(): { id: string; title: string; author?: string; shortDescription?: string } | undefined {
  const host = document.querySelector<HTMLElement>('[data-librarian-record]');
  if (host) {
    try {
      const parsed = JSON.parse(host.dataset.librarianRecord || '{}');
      if (parsed?.id && parsed?.title) return parsed;
    } catch {
      // ignore invalid metadata
    }
  }
  const match = /^\/library\/([a-z0-9-]+)\/?$/.exec(window.location.pathname);
  if (!match || ['timeline', 'mcp', 'collections', 'books'].includes(match[1])) return undefined;
  const heading = document.querySelector('article h1, main h1');
  if (!heading?.textContent?.trim()) return undefined;
  return { id: match[1], title: heading.textContent.trim() };
}

function launchInLibrary(recordId?: string, ask?: string, voice = false) {
  const target = new URL('/library/', window.location.origin);
  if (recordId) target.searchParams.set('book', recordId);
  target.searchParams.set('librarian', voice ? 'voice' : 'open');
  if (ask) target.searchParams.set('ask', ask);
  window.location.href = target.toString();
}

function mountStaticLauncher() {
  if (typeof document === 'undefined') return;
  const record = readRecordMeta();

  // Wire any static "Ask me about this record" button on the page.
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-librarian-ask]')) {
    btn.hidden = false;
    btn.addEventListener('click', () => {
      launchInLibrary(record?.id, record ? `Tell me about ${record.title} and where it fits in the Library.` : undefined);
    });
  }

  let dismissed = false;
  try { dismissed = window.localStorage.getItem(DISMISSED_KEY) === '1'; } catch { /* ignore */ }
  if (dismissed) return;

  const pill = document.createElement('div');
  pill.className = 'librarian-launcher';
  pill.setAttribute('role', 'region');
  pill.setAttribute('aria-label', 'Digital Librarian');

  const mainBtn = document.createElement('button');
  mainBtn.type = 'button';
  mainBtn.className = 'librarian-launcher-main';
  mainBtn.innerHTML = `<span class="librarian-launcher-glyph" aria-hidden="true">✧</span><span>${record ? 'Ask about this text' : 'Ask the Librarian'}</span>`;
  mainBtn.addEventListener('click', () => launchInLibrary(record?.id));

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'librarian-launcher-dismiss';
  dismissBtn.setAttribute('aria-label', 'Hide Digital Librarian');
  dismissBtn.title = 'Hide Digital Librarian';
  dismissBtn.textContent = '×';
  dismissBtn.addEventListener('click', () => {
    try { window.localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* ignore */ }
    pill.remove();
  });

  pill.append(mainBtn, dismissBtn);
  document.body.append(pill);
}

mountStaticLauncher();
