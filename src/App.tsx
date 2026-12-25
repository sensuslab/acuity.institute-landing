import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import RouteMetadata from './components/RouteMetadata';
import { setFilmOverlayActive } from './components/filmOverlay';
import './pages/pathways.css';

const HomePage = lazy(() => import('./pages/HomePage'));
const LibraryPage = lazy(() => import('./components/LibraryPage'));
const FeedbackPage = lazy(() => import('./pages/FeedbackPage'));
const SkillsDocs = lazy(() => import('./pages/SkillsDocs'));
const SkillsPage = lazy(() => import('./pages/SkillsPage'));
const LibraryMcpPage = lazy(() => import('./pages/LibraryMcpPage'));
const LibraryTimelinePage = lazy(() => import('./pages/LibraryTimelinePage'));
const LibrarianWidget = lazy(() => import('./components/librarian/LibrarianWidget'));
import { LibrarianProvider } from './components/librarian/LibrarianContext';
const Navigation = lazy(() => import('./components/Navigation'));
const Footer = lazy(() => import('./components/Footer'));
const GrainOverlay = lazy(() => import('./components/GrainOverlay'));
const MediaModal = lazy(() => import('./components/MediaModal'));
const ShortsModal = lazy(() => import('./components/ShortsModal'));
const ToolsIndex = lazy(() => import('./pages/ToolsIndex'));
const AgentPage = lazy(() => import('./pages/AgentPage'));
const CodexPage = lazy(() => import('./pages/CodexPage'));
const LibraryToolsPage = lazy(() => import('./pages/LibraryPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const WisdomVaultPage = lazy(() => import('./pages/WisdomVaultPage'));
const PathwaysPage = lazy(() => import('./pages/PathwaysPage'));

function ToolsShell({ children }: { children: ReactNode }) {
  const [mediaOpen, setMediaOpen] = useState(false);
  const [shortsOpen, setShortsOpen] = useState(false);
  useEffect(() => {
    setFilmOverlayActive(mediaOpen || shortsOpen);
    return () => setFilmOverlayActive(false);
  }, [mediaOpen, shortsOpen]);
  return (
    <Suspense fallback={<main id="main" className="min-h-screen bg-void p-12 text-starlight">Loading…</main>}>
      <div className="min-h-screen bg-void text-starlight">
        <GrainOverlay />
        <Navigation onWebinarsClick={() => setMediaOpen(true)} onShortsClick={() => setShortsOpen(true)} />
        {children}
        <Footer />
        <MediaModal open={mediaOpen} onClose={() => setMediaOpen(false)} />
        <ShortsModal open={shortsOpen} onClose={() => setShortsOpen(false)} />
      </div>
    </Suspense>
  );
}

function RoutePosition() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
      else window.scrollTo({ top: 0, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);
  return null;
}

function LibraryEntry() {
  return (
    <LibrarianProvider>
      <Suspense fallback={<main id="main" className="min-h-screen bg-[#09090f] p-12 text-starlight">Opening the Acuity Library…</main>}><LibraryPage /></Suspense>
      <Suspense fallback={null}><LibrarianWidget /></Suspense>
    </LibrarianProvider>
  );
}

export default function App() {
  const libraryHost = window.location.hostname.toLowerCase() === 'library.acuity.institute';
  return (
    <>
      <RouteMetadata />
      <RoutePosition />
      <Routes>
        <Route path="/" element={libraryHost ? <LibraryEntry /> : <Suspense fallback={<main id="main" className="min-h-screen bg-void p-12 text-starlight">Loading Acuity Institute…</main>}><HomePage /></Suspense>} />
        <Route path="/skills/docs" element={
          <Suspense fallback={<main id="main" className="min-h-screen bg-void p-12 text-starlight">Opening installation guide…</main>}>
            <SkillsDocs />
          </Suspense>
        } />
        <Route path="/skills" element={
          <Suspense fallback={<main id="main" className="min-h-screen bg-void p-12 text-starlight">Opening extensions…</main>}>
            <SkillsPage />
          </Suspense>
        } />
        <Route path="/library" element={<LibraryEntry />} />
        <Route path="/library/mcp" element={
          <LibrarianProvider>
            <Suspense fallback={<main id="main" className="min-h-screen bg-[#09090f] p-12 text-starlight">Opening the Library connection guide…</main>}>
              <LibraryMcpPage />
            </Suspense>
            <Suspense fallback={null}><LibrarianWidget /></Suspense>
          </LibrarianProvider>
        } />
        <Route path="/library/timeline" element={
          <LibrarianProvider>
            <Suspense fallback={<main id="main" className="min-h-screen bg-[#09090f] p-12 text-starlight">Opening the Library Timeline…</main>}>
              <LibraryTimelinePage />
            </Suspense>
            <Suspense fallback={null}><LibrarianWidget /></Suspense>
          </LibrarianProvider>
        } />
        <Route path="/feedback" element={
          <Suspense fallback={<main id="main" className="min-h-screen bg-[#09090f] p-12 text-starlight">Opening feedback…</main>}>
            <FeedbackPage />
          </Suspense>
        } />
        <Route path="/pathways" element={
          <Suspense fallback={<main id="main" className="min-h-screen bg-void p-12 text-starlight">Opening Acuity Pathways…</main>}>
            <PathwaysPage />
          </Suspense>
        } />
        <Route path="/tools" element={<ToolsShell><ToolsIndex /></ToolsShell>} />
        <Route path="/tools/agent" element={<ToolsShell><AgentPage /></ToolsShell>} />
        <Route path="/tools/codex" element={<ToolsShell><CodexPage /></ToolsShell>} />
        <Route path="/tools/library" element={<ToolsShell><LibraryToolsPage /></ToolsShell>} />
        <Route path="/tools/search" element={<ToolsShell><SearchPage /></ToolsShell>} />
        <Route path="/tools/wisdomvault" element={<ToolsShell><WisdomVaultPage /></ToolsShell>} />
      </Routes>
    </>
  );
}
