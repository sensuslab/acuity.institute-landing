import { useEffect } from 'react';
import { ArrowLeft, Download, Hexagon } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  claudeMarketplaceAdd,
  codexMarketplaceAdd,
  download,
  extensions,
  marketplace,
  release,
  skillCommand,
} from '../data/extensions';
import CopyButton from '../components/PromptCopyButton';
import '../components/library.css';
import './libraryMcp.css';
import './skills.css';

function Command({ text }: { text: string }) {
  return (
    <div className="skill-server">
      <code>{text}</code>
      <CopyButton text={text} label="Copy" />
    </div>
  );
}

export default function SkillsDocs() {
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <div className="library-shell mcp-page skills">
      <header className="library-nav">
        <Link className="library-brand" to="/">
          <Hexagon size={22} strokeWidth={1.2} />
          <span>
            ACUITY <small>INSTITUTE</small>
          </span>
        </Link>
        <Link className="library-home" to="/skills/">
          <ArrowLeft size={15} /> Extensions
        </Link>
      </header>
      <main id="main" className="skills-docs">
        <div className="library-eyebrow">ACUITY INSTITUTE · DOCUMENTATION</div>
        <h1>Installation guide</h1>
        <p>
          Choose one installation method. A skill supplies instructions and references. A plugin packages the
          skill with any built-in connections. Live tools require an assistant that supports remote MCP
          servers over Streamable HTTP.
        </p>
        <nav aria-label="Jump to an extension">
          {extensions.map(
            ({ skill, name }) =>
              skill && (
                <a key={name} href={'#' + skill.id}>
                  {name}
                </a>
              ),
          )}
        </nav>
        <h2>Standalone skills</h2>
        <p>
          Download the ZIP for your extension below. Extract it and place its complete folder, including
          SKILL.md and references, in your assistant’s skills directory. Alternatively, install Node.js with
          npm and run the extension’s npx command in a terminal. Review the installation destination before
          confirming. Configure any needed servers separately.
        </p>
        <h2 id="marketplace">Add the marketplace to Codex or Claude Code</h2>
        <p>
          Use a version with plugin support. Add the GitHub repository once and look for{' '}
          <code>acuity-skills</code> in your app’s marketplace list.
        </p>
        <p>For Codex, use the Plugins menu or run this command in your terminal.</p>
        <Command text={codexMarketplaceAdd} />
        <p>For Claude Code, enter this command inside an interactive Claude Code session.</p>
        <Command text={claudeMarketplaceAdd} />
        <p>
          Choose the corresponding install command below. Restart your session after installation. If a server
          is already bundled and enabled, skip manual configuration.
        </p>
        {extensions.map(
          ({ skill, name, icon: Icon, color }) =>
            skill && (
              <section key={skill.id} id={skill.id}>
                <div className="library-eyebrow">
                  <Icon color={color} /> VERSION {skill.version}
                </div>
                <h2>{name}</h2>
                <div className="skill-links">
                  <a href={download(skill.id)} download>
                    <Download size={15} /> Standalone ZIP
                  </a>
                  <a href={marketplace + '/tree/' + release + '/skills/' + skill.id}>
                    Source and references ↗
                  </a>
                </div>
                <h3>Standalone</h3>
                <p>Try once. This prints instructions for your assistant without installing the skill.</p>
                <Command text={skillCommand('use', skill.id)} />
                <p>Install for future use. Choose the destination when prompted.</p>
                <Command text={skillCommand('add', skill.id)} />
                <h3>Codex plugin</h3>
                <Command text={'codex plugin add ' + skill.plugin + '@acuity-skills'} />
                <h3>Claude Code plugin</h3>
                <Command text={'/plugin install ' + skill.plugin + '@acuity-skills'} />
                {skill.servers.map((server) => (
                  <div key={server.url}>
                    <h3>{server.optional ? 'Optional live server' : 'MCP server'}</h3>
                    <p>
                      {server.name} · {server.auth} · Streamable HTTP
                    </p>
                    <Command text={server.url} />
                  </div>
                ))}
                <h3>Check your setup</h3>
                <p>{skill.check}</p>
                <a href="#main">Back to installation methods ↑</a>
              </section>
            ),
        )}
        <p>
          Downloads match{' '}
          <a href={marketplace + '/tree/' + release}>marketplace revision {release.slice(0, 7)}</a>. Online
          installs follow the latest marketplace version.
        </p>
      </main>
    </div>
  );
}
