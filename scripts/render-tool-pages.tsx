import SkillsDocs from '../src/pages/SkillsDocs';
import { renderToString } from 'react-dom/server';
import metadata from '../src/data/pageMetadata.json';
import { StaticRouter } from 'react-router-dom/server.js';
import Navigation from '../src/components/Navigation';
import Footer from '../src/components/Footer';
import GrainOverlay from '../src/components/GrainOverlay';
import HeroSection from '../src/components/HeroSection';
import AgentPage from '../src/pages/AgentPage';
import CodexPage from '../src/pages/CodexPage';
import LibraryPage from '../src/pages/LibraryPage';
import LibraryMcpPage from '../src/pages/LibraryMcpPage';
import SkillsPage from '../src/pages/SkillsPage';
import SearchPage from '../src/pages/SearchPage';
import ToolsIndex from '../src/pages/ToolsIndex';
import WisdomVaultPage from '../src/pages/WisdomVaultPage';
import PathwaysPage from '../src/pages/PathwaysPage';

export const pages = [
  { ...metadata['/skills/docs/'], component: SkillsDocs, standalone: true },
  { ...metadata['/skills/'], component: SkillsPage, standalone: true },
  { ...metadata['/library/mcp/'], component: LibraryMcpPage, standalone: true },
  { ...metadata['/pathways/'], component: PathwaysPage, standalone: true, noindex: true },
  { ...metadata['/tools/'], component: ToolsIndex },
  { ...metadata['/tools/agent/'], component: AgentPage },
  { ...metadata['/tools/codex/'], component: CodexPage },
  { ...metadata['/tools/library/'], component: LibraryPage },
  { ...metadata['/tools/search/'], component: SearchPage },
  { ...metadata['/tools/wisdomvault/'], component: WisdomVaultPage },
];

export function renderPage(page: typeof pages[number]) {
  const Page = page.component;
  if (page.standalone) return renderToString(<StaticRouter location={page.path}><Page /></StaticRouter>);
  return renderToString(<StaticRouter location={page.path}><div className="min-h-screen bg-void text-starlight"><Navigation onWebinarsClick={() => {}} onShortsClick={() => {}} /><Page /><Footer /></div></StaticRouter>);
}

export function renderHomeChrome() {
  return {
    navigation: renderToString(<StaticRouter location="/"><GrainOverlay /><Navigation onWebinarsClick={() => {}} onShortsClick={() => {}} /></StaticRouter>),
    hero: renderToString(<HeroSection />),
  };
}
