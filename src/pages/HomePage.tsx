import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Navigation from '../components/Navigation';
import HeroSection from '../components/HeroSection';
import ManifestoSection from '../components/ManifestoSection';
import LibrarySection from '../components/LibrarySection';
import PillarsGrid from '../components/PillarsGrid';
import LatestUpdates from '../components/LatestUpdates';
import AppsSection from '../components/AppsSection';
import { GoldDivider } from '../components/SectionChrome';
import TrustConstellation from '../components/TrustConstellation';
import FaqSection from '../components/FaqSection';
import Contact from '../components/Contact';
import Footer from '../components/Footer';
import GrainOverlay from '../components/GrainOverlay';
import MediaModal from '../components/MediaModal';
import ShortsModal from '../components/ShortsModal';
import { setFilmOverlayActive } from '../components/filmOverlay';

export default function HomePage() {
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
