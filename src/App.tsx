import { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
const LibraryPage = lazy(() => import('./components/LibraryPage'));
const FeedbackPage = lazy(() => import('./pages/FeedbackPage'));
const LibraryTimelinePage = lazy(() => import('./pages/LibraryTimelinePage'));
import Navigation from './components/Navigation';
import HeroSection from './components/HeroSection';
import ManifestoSection from './components/ManifestoSection';
import LibrarySection from './components/LibrarySection';
import PillarsGrid from './components/PillarsGrid';
import LatestUpdates from './components/LatestUpdates';
import AppsSection from './components/AppsSection';
import { GoldDivider } from './components/SectionChrome';
import TrustConstellation from './components/TrustConstellation';
import FaqSection from './components/FaqSection';
import Contact from './components/Contact';
import Footer from './components/Footer';
import GrainOverlay from './components/GrainOverlay';
import MediaModal from './components/MediaModal';
import ShortsModal from './components/ShortsModal';
import ToolsIndex from './pages/ToolsIndex';
import AgentPage from './pages/AgentPage';
import CodexPage from './pages/CodexPage';
import LibraryToolsPage from './pages/LibraryPage';
import SearchPage from './pages/SearchPage';
import WisdomVaultPage from './pages/WisdomVaultPage';
import RouteMetadata from './components/RouteMetadata';
import { setFilmOverlayActive } from './components/filmOverlay';

function HomePage() {
  const { search } = useLocation();
  const requestedMedia = new URLSearchParams(search).get('media');
  const [mediaOpen, setMediaOpen] = useState(requestedMedia === 'webinars');
  const [shortsOpen, setShortsOpen] = useState(requestedMedia === 'shorts');

  useEffect(() => {
    setFilmOverlayActive(mediaOpen || shortsOpen);
    return () => setFilmOverlayActive(false);
  }, [mediaOpen, shortsOpen]);

  useEffect(() => {
    if (requestedMedia === 'webinars') setMediaOpen(true);
    if (requestedMedia === 'shorts') setShortsOpen(true);
  }, [requestedMedia]);

  return (
    <div className="min-h-screen bg-void text-starlight">
      <GrainOverlay />
      <Navigation
        onWebinarsClick={() => setMediaOpen(true)}
        onShortsClick={() => setShortsOpen(true)}
      />
      <main id="main" tabIndex={-1}>
        <HeroSection />
        <ManifestoSection />
        <GoldDivider />
        <LibrarySection />
        <GoldDivider />
        <PillarsGrid />
        <GoldDivider />
        <AppsSection />
        <GoldDivider />
        <LatestUpdates />
        <TrustConstellation />
        <FaqSection />
        <Contact />
      </main>
      <Footer />
      <MediaModal open={mediaOpen} onClose={() => setMediaOpen(false)} />
      <ShortsModal open={shortsOpen} onClose={() => setShortsOpen(false)} />
    </div>
  );
}

function ToolsShell({ children }: { children: React.ReactNode }) {
  const [mediaOpen, setMediaOpen] = useState(false);
  const [shortsOpen, setShortsOpen] = useState(false);
  useEffect(() => {
    setFilmOverlayActive(mediaOpen || shortsOpen);
    return () => setFilmOverlayActive(false);
  }, [mediaOpen, shortsOpen]);
  return (
    <div className="min-h-screen bg-void text-starlight">
      <GrainOverlay />
      <Navigation onWebinarsClick={() => setMediaOpen(true)} onShortsClick={() => setShortsOpen(true)} />
      {children}
      <Footer />
      <MediaModal open={mediaOpen} onClose={() => setMediaOpen(false)} />
      <ShortsModal open={shortsOpen} onClose={() => setShortsOpen(false)} />
    </div>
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
  return <Suspense fallback={<main id="main" className="p-12 text-starlight">Opening the Acuity Library…</main>}><LibraryPage /></Suspense>;
}

export default function App() {
  const libraryHost = window.location.hostname.toLowerCase() === 'library.acuity.institute';
  return (
    <>
    <RouteMetadata />
    <RoutePosition />
    <Routes>
      <Route path="/" element={libraryHost ? <LibraryEntry /> : <HomePage />} />
      <Route path="/library" element={<LibraryEntry />} />
      <Route path="/library/timeline" element={
        <Suspense fallback={<main id="main" className="p-12 text-starlight">Opening the Library Timeline…</main>}>
          <LibraryTimelinePage />
        </Suspense>
      } />
      <Route path="/feedback" element={
        <Suspense fallback={<main id="main" className="p-12 text-starlight">Opening feedback…</main>}>
          <FeedbackPage />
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

