import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { LibrarianContext, LibrarianMode, LibrarianRecordSummary } from './types';

const DISMISSED_KEY = 'acuity.librarian.dismissed.v1';

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(value: boolean) {
  try {
    if (value) window.localStorage.setItem(DISMISSED_KEY, '1');
    else window.localStorage.removeItem(DISMISSED_KEY);
  } catch {
    // Ignore storage failures in private browsing.
  }
}

type LibrarianStore = {
  open: boolean;
  expanded: boolean;
  setExpanded: (value: boolean) => void;
  mode: LibrarianMode;
  dismissed: boolean;
  suppressed: boolean;
  context: LibrarianContext;
  pinnedRecord?: LibrarianRecordSummary;
  pendingPrompt?: string;
  openWidget: (opts?: { mode?: LibrarianMode; record?: LibrarianRecordSummary; prompt?: string }) => void;
  closeWidget: () => void;
  dismissPill: () => void;
  restorePill: () => void;
  setMode: (mode: LibrarianMode) => void;
  setContext: (next: LibrarianContext) => void;
  setSuppressed: (value: boolean) => void;
  clearPinnedRecord: () => void;
  consumePendingPrompt: () => string | undefined;
  onSelectRecord?: (id: string) => void;
  registerRecordHandler: (handler?: (id: string) => void) => void;
};

const defaultContext: LibrarianContext = {
  route: 'library-browse',
  url: typeof window !== 'undefined' ? window.location.href : 'https://acuity.institute/library/',
};

const LibrarianReactContext = createContext<LibrarianStore | null>(null);

export function LibrarianProvider({ children }: { children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<LibrarianMode>('chat');
  const [dismissed, setDismissed] = useState<boolean>(() => (typeof window !== 'undefined' ? readDismissed() : false));
  const [suppressed, setSuppressed] = useState(false);
  const [context, setContext] = useState<LibrarianContext>(defaultContext);
  const [pinnedRecord, setPinnedRecord] = useState<LibrarianRecordSummary | undefined>();
  const [pendingPrompt, setPendingPrompt] = useState<string | undefined>();
  const [recordHandler, setRecordHandler] = useState<((id: string) => void) | undefined>();

  // Support URL launch params: ?librarian=open, ?librarian=voice, ?ask=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const launch = params.get('librarian');
    const ask = params.get('ask');
    if (launch === 'open' || launch === 'voice' || ask) {
      setDismissed(false);
      writeDismissed(false);
      setMode(launch === 'voice' ? 'voice' : 'chat');
      setOpen(true);
      if (ask) setPendingPrompt(ask.slice(0, 500));
    }
  }, []);

  const openWidget = useCallback(
    (opts?: { mode?: LibrarianMode; record?: LibrarianRecordSummary; prompt?: string }) => {
      setDismissed(false);
      writeDismissed(false);
      if (opts?.mode) setMode(opts.mode);
      if (opts?.record) {
        setPinnedRecord(opts.record);
        setExpanded(true);
      }
      if (opts?.prompt) setPendingPrompt(opts.prompt);
      setOpen(true);
    },
    [],
  );

  const closeWidget = useCallback(() => setOpen(false), []);

  const dismissPill = useCallback(() => {
    setOpen(false);
    setDismissed(true);
    writeDismissed(true);
  }, []);

  const restorePill = useCallback(() => {
    setDismissed(false);
    writeDismissed(false);
    setOpen(true);
  }, []);

  const clearPinnedRecord = useCallback(() => setPinnedRecord(undefined), []);

  const consumePendingPrompt = useCallback(() => {
    const current = pendingPrompt;
    setPendingPrompt(undefined);
    return current;
  }, [pendingPrompt]);

  const registerRecordHandler = useCallback((handler?: (id: string) => void) => {
    setRecordHandler(() => handler);
  }, []);

  const activeContext = useMemo<LibrarianContext>(() => {
    const effectiveRecord = pinnedRecord ?? context.record;
    return effectiveRecord ? { ...context, record: effectiveRecord } : context;
  }, [context, pinnedRecord]);

  const value = useMemo<LibrarianStore>(
    () => ({
      open,
      expanded,
      setExpanded,
      mode,
      dismissed,
      suppressed,
      context: activeContext,
      pinnedRecord,
      pendingPrompt,
      openWidget,
      closeWidget,
      dismissPill,
      restorePill,
      setMode,
      setContext,
      setSuppressed,
      clearPinnedRecord,
      consumePendingPrompt,
      onSelectRecord: recordHandler,
      registerRecordHandler,
    }),
    [
      open,
      expanded,
      setExpanded,
      mode,
      dismissed,
      suppressed,
      activeContext,
      pinnedRecord,
      pendingPrompt,
      openWidget,
      closeWidget,
      dismissPill,
      restorePill,
      clearPinnedRecord,
      consumePendingPrompt,
      recordHandler,
      registerRecordHandler,
    ],
  );

  return <LibrarianReactContext.Provider value={value}>{children}</LibrarianReactContext.Provider>;
}

export function useLibrarian(): LibrarianStore {
  const ctx = useContext(LibrarianReactContext);
  if (!ctx) throw new Error('useLibrarian must be used within LibrarianProvider');
  return ctx;
}

export function useOptionalLibrarian(): LibrarianStore | null {
  return useContext(LibrarianReactContext);
}

/** Format a concise human-readable label describing the visitor's active view/record. */
export function describeLibrarianContext(ctx: LibrarianContext): string {
  if (ctx.record?.title) return `Discussing · ${ctx.record.title}`;
  if (ctx.route === 'library-timeline') {
    const viewName =
      ctx.view === 'atlas'
        ? 'Atlas of Ages'
        : ctx.view === 'journey'
          ? 'Journey through time'
          : ctx.view === 'covers'
            ? 'Cover timeline'
            : 'Timeline';
    return ctx.period ? `${viewName} · ${ctx.period}` : viewName;
  }
  if (ctx.route === 'library-mcp') return 'Library MCP guide';
  if (ctx.route === 'library-collection' && ctx.collection) return `Collection · ${ctx.collection}`;
  if (ctx.searchQuery) return `Searching · “${ctx.searchQuery}”`;
  if (ctx.collection && ctx.collection !== 'all') return `Browsing · ${ctx.collection}`;
  if (ctx.view === 'saved') return 'Your reading list';
  return 'Open Library';
}

export function starterPromptsFor(ctx: LibrarianContext): string[] {
  if (ctx.record?.title) {
    return [
      'What are the key ideas in this work?',
      'What should I know about this edition before reading?',
      'Which related work should I read next, and why?',
    ];
  }
  if (ctx.route === 'library-timeline' && ctx.view === 'atlas') {
    return [
      ctx.period
        ? `What defines ${ctx.period} in this collection?`
        : 'Trace how Stoic and Taoist ideas overlap in antiquity',
      'Which ancient texts have audio companions?',
      'Recommend a starting point before 500 BCE',
    ];
  }
  if (ctx.route === 'library-timeline') {
    return [
      'Show the earliest dated philosophical works',
      'How did esoteric traditions evolve from 1850 to 1949?',
      'Suggest two contrasting works from different eras',
    ];
  }
  return [
    'Where should I begin with Stoicism or Taoism?',
    'Find a short classic I can listen to as audio',
    'How do different traditions think about stillness?',
  ];
}
