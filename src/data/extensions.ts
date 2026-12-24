import {
  BookOpen,
  Compass,
  Flower2,
  AudioLines,
  ScrollText,
  Orbit,
  Layers,
  type LucideIcon,
} from 'lucide-react';

const marketplaceRepository = 'ethanjamesfarrell/acuity-skills';
export const marketplace = `https://github.com/${marketplaceRepository}`;
export const codexMarketplaceAdd = `codex plugin marketplace add "${marketplace}"`;
export const claudeMarketplaceAdd = `/plugin marketplace add ${marketplaceRepository}`;

const raw = `https://raw.githubusercontent.com/${marketplaceRepository}/main`;
const target = `Use the tools actually available in my target app, not a temporary sandbox. Check for an existing setup from this source first. Reuse it; don’t overwrite unrelated settings. If a step needs my approval or interaction, give me the exact action. Never ask for secrets in chat.`;
const register = `Codex CLI: ${codexMarketplaceAdd}
Claude Code CLI: claude plugin marketplace add ${marketplaceRepository}
Inside Claude Code instead: ${claudeMarketplaceAdd}`;

export const marketplacePrompt = `Register acuity-skills for my user account in this app from ${marketplace}. This is a GitHub source, not a public store listing. Let me choose plugins later; don’t install them or sign me in yet.

${target}

Use only the matching command or the app’s native GitHub marketplace import:
${register}
Verify the source and available plugins in the app’s marketplace list (codex plugin marketplace list or claude plugin marketplace list). If remote registration fails and local sources are supported, clone the repo to a persistent location and register that folder instead.

If registration isn’t supported or fails, let me browse here instead. List skills with npx -y skills add ${marketplaceRepository} --list or read ${raw}/README.md and ${marketplace}/tree/main/skills. If blocked, ask me to upload the README. Summarize the available skills and ask which one I want. After I choose, install only that complete skills/<name>/ folder with npx skills add ${marketplaceRepository} --skill <name> or native file import. If limited to chat, read skills/<name>/SKILL.md and its references from GitHub or my upload. Clearly distinguish browsing, chat-only use and verified registration.`;

export const release = 'dc134923401abf041c85938a81ffc5e1fd0df8bf';
const library = { name: 'acuity-library', url: 'https://library-mcp.acuity.institute/mcp', auth: 'Public', probe: 'get_library_stats' };
const texts = { name: 'sacred-texts', url: 'https://texts.acuity.institute/mcp', auth: 'Acuity.Auth', probe: 'list_traditions' };
const harmony = {
  name: 'lumenharmony',
  url: 'https://lumenharmony-production.up.railway.app/mcp',
  auth: 'Acuity.Auth',
  probe: 'get_medbuilder_options',
};
const sky = {
  name: 'myaeon',
  url: 'https://myaeon.acuity.institute/agent/mcp',
  auth: 'Acuity.Auth or API key',
  probe: 'get_sky for a specific date',
  optional: true,
};

export type Extension = {
  name: string;
  icon: LucideIcon;
  color: string;
  category: 'Study' | 'Practice' | 'Coming soon';
  description: string;
  examples: [string, string][];
  access: string;
  skill?: {
    purpose: string;
    guidance: string;
    features: [string, string][];
    limits: string;
    id: string;
    plugin: string;
    version: string;
    check: string;
    servers: (typeof library & { optional?: boolean })[];
  };
};

export const extensions: Extension[] = [
  {
    name: 'Library Librarian',
    icon: BookOpen,
    color: '#e6c389',
    category: 'Study',
    description:
      'Find a book you can read for free, compare translations or follow a passage back to its edition.',
    examples: [
      [
        'Where should I start with Stoicism?',
        'Try the first section of the Enchiridion by Epictetus. It asks which parts of life are up to us.',
      ],
      [
        'I have ten minutes. What could I read?',
        'Try chapter 8 of the Tao Te Ching. Notice how water becomes a way of thinking about kindness.',
      ],
      [
        'What should I look for in a translation?',
        'Compare the opening lines side by side. Which words change? Check the name of each translator before you quote.',
      ],
    ],
    access: 'Free · No account needed',
    skill: {
      id: 'library-librarian',
      purpose:
        'The Open Library puts the book in your hands. Follow a recommendation back to the exact edition, see who translated it and decide whether it suits you.',
      guidance: 'Give me an edition link and credit the translator. Quote only passages you can check.',
      features: [
        [
          'Find the right edition',
          'Start with a title, a subject, a recent addition or a name you almost remember. Compare translators and see which edition has readable text or a download.',
        ],
        [
          'Check a quotation',
          'Look up a line in an indexed book (including EPUB-only and PDF-only editions), read the sentences around it and keep a reference you can find again.',
        ],
        [
          'Choose how to read',
          'Ask for an ebook, audiobook, explainer video or visual overview. Where presentation decks are available, you can go straight to a particular slide.',
        ],
        [
          'Plan a short introduction',
          'Pair an accessible overview with a passage from the book and a contrasting reading that fits your available time.',
        ],
      ],
      limits:
        'The public collection is free. Some entries have only a book description. The Librarian can link to those editions but cannot quote unseen pages.',

      plugin: 'acuity-library-librarian',
      version: '0.3.0',
      servers: [library],
      check:
        'Call get_library_stats, then request a short attributed passage from Epictetus with a link to its edition.',
    },
  },
  {
    name: 'Acuity Sacred Texts',
    icon: ScrollText,
    color: '#bfa5ed',
    category: 'Study',
    description:
      'Trace a remembered line, read the verses around it and see how different translators understood it.',
    examples: [
      [
        'Where does the Dhammapada talk about anger?',
        'Look at verses 3–5. The first two describe the same hurt. What changes is whether the person keeps returning to it.',
      ],
      [
        'Why does the Tao Te Ching praise water?',
        'In chapter 8, water benefits many things and gathers in low places. It’s an image of helping without competing.',
      ],
      [
        'Where is the story of the lost sheep?',
        'Compare Luke 15:3–7 with Matthew 18:12–14. Read the opening of each chapter to see who is listening.',
      ],
    ],
    access: 'For archive searches',
    skill: {
      id: 'acuity-sacred-texts',
      purpose:
        'Sacred Texts helps you slow down over a few lines. You can see what a passage says in context and where a reader’s interpretation begins.',
      guidance:
        'Verify the passage in the archive. Separate the text from your interpretation and cite the edition and location.',
      features: [
        [
          'Trace a remembered phrase',
          'Search for the exact words or try a distinctive fragment. Check whether a familiar saying is a quotation or a later paraphrase.',
        ],
        [
          'Read around a verse',
          'Open nearby verses to see who is speaking, what prompted the words and how the passage continues.',
        ],
        [
          'Compare readings',
          'Set two translations side by side or follow a theme across traditions. Notice where the writers use similar images for different ideas.',
        ],
        [
          'Keep the evidence',
          'Get the work, passage location, translator when known and a source link alongside the words you want to revisit.',
        ],
      ],
      limits:
        'Archive searches need a connection to Sacred Texts. Its editions can differ from those in the Open Library, even when the title is the same.',

      plugin: 'acuity-sacred-texts',
      version: '1.1.0',
      servers: [texts],
      check:
        'Ask for Dhammapada verse 5 with its translator, edition and surrounding verses. Verify the returned citation.',
    },
  },
  {
    name: 'Acuity.Institute Discovery',
    icon: Compass,
    color: '#8ed5cc',
    category: 'Study',
    description:
      'Build a reading path across the Open Library and Sacred Texts around a question that matters to you.',
    examples: [
      [
        'Plan three days of reading about stillness.',
        'Day 1 · Tao Te Ching, ch. 16. Day 2 · Psalm 46. Day 3 · Compare what being still means in each passage.',
      ],
      [
        'I remember a line about a raft. Where might it be from?',
        'One lead is the raft simile in the Alagaddūpama Sutta (MN 22). Do you remember anything about crossing a river?',
      ],
      [
        'Help me compare two ideas of courage.',
        'Start with Plato’s Laches and chapter 2 of the Bhagavad Gita. How does each speaker respond to doubt?',
      ],
    ],
    access: 'For Sacred Texts only · Library is free',
    skill: {
      id: 'discovery',
      purpose:
        'Discovery helps you turn a question into a course of reading. It brings together the Library’s books and the archive’s individual passages while keeping each source distinct.',
      guidance:
        'Check each collection independently. Explain what each source contributes and offer one next reading.',
      features: [
        [
          'Start with a question',
          'Bring a broad idea like stillness. Pick a concrete starting point and a second reading that challenges your first impression.',
        ],
        [
          'Follow a line into a book',
          'Trace a quotation in Sacred Texts and look for a complete edition in the Library. Check whether the translators match.',
        ],
        [
          'Build a reading path',
          'Choose a language, experience level and time budget. Try three short sessions with verified editions, visual overviews, audiobooks or explainers.',
        ],
        [
          'Return to your place',
          'Copy a bookmark with the work, edition, last passage and an open question to bring to your next conversation.',
        ],
      ],
      limits:
        'The Library works on its own. If Sacred Texts is unavailable, Discovery can continue with Library sources and explain what remains unverified.',

      plugin: 'acuity-institute-discovery',
      version: '1.1.0',
      servers: [library, texts],
      check:
        'Check get_library_stats first. Test Sacred Texts separately with a passage search. The Library works independently.',
    },
  },
  {
    name: 'LumenNous',
    icon: Flower2,
    color: '#e7a9b3',
    category: 'Practice',
    description: 'Talk through a difficult moment, find words for a prayer or pause for a quiet reflection.',
    examples: [
      [
        'Help me say no without feeling distant.',
        'You might try, “I care about you. I can’t come tonight, but I’d love to talk tomorrow.” How does that sound in your voice?',
      ],
      [
        'Can we pause for a minute?',
        'Rest your eyes on something still. Notice one sound close by and one farther away. Take your time.',
      ],
      [
        'Give me a short evening prayer.',
        'May I release what I cannot finish today. May the people I love find rest. May tomorrow begin gently.',
      ],
    ],
    access: 'Works offline',
    skill: {
      id: 'lumennous',
      purpose:
        'LumenNous makes room for reflection in the language you use. You choose whether a moment calls for a prayer, a practical question or a little quiet.',
      guidance:
        'Use language that fits my beliefs. Offer one gentle practice and label any original composition clearly.',
      features: [
        [
          'Find words for the moment',
          'Describe a difficult conversation or a hope for the day. Shape a personal prayer or affirmation in a religious or secular voice.',
        ],
        [
          'Pause for a practice',
          'Ask for a brief guided meditation, a quiet prompt or a way to carry one idea into your next conversation.',
        ],
        [
          'Explore a teaching',
          'Ask what Embodied Coherence or Quantum Prayer means in everyday life. Compare the teaching with an example from your own experience.',
        ],
        [
          'Make a routine',
          'Choose a morning reflection or evening prayer. If your assistant supports schedules, ask it to offer one at a time you choose.',
        ],
      ],
      limits:
        'Conversation and the included teaching notes work offline. A real daily selection, recording or live library reference needs the connected service.',

      plugin: 'acuity-lumennous',
      version: '0.2.0',
      servers: [],
      check: 'Ask for a short offline reflection. Automatic live access is disabled in this release.',
    },
  },
  {
    name: 'LumenHarmony',
    icon: AudioLines,
    color: '#94bff0',
    category: 'Practice',
    description: 'Find a guided meditation, listen to a prayer or create a recording that fits your day.',
    examples: [
      [
        'Plan a ten-minute meditation without music.',
        'Try two minutes to settle, six of gentle guidance and two of silence. Would you like a closing bell?',
      ],
      [
        'Help me choose a sound for reading.',
        'Would you prefer a steady tone or a singing bowl that fades into silence? We can look for a recording with no spoken words.',
      ],
      [
        'I have five minutes before a meeting.',
        'Let’s look for a short seated practice. Would you like a spoken guide or just a gentle sound to mark the end?',
      ],
    ],
    access: 'For connected audio tools',
    skill: {
      id: 'lumenharmony',
      purpose:
        'LumenHarmony helps you choose what to hear. Begin with how long you have and how you want to feel when the recording ends.',
      guidance:
        'Respect my preferences for voice, music and religious language. Credit recordings and ask before creating a custom mix.',
      features: [
        [
          'Choose a meditation',
          'Match a recording to a short break or a longer rest. Say whether you want to return alert or drift towards sleep.',
        ],
        [
          'Listen to a prayer',
          'Explore recorded Prayers of Protection. Check the words and imagery first so you can decide what feels right.',
        ],
        [
          'Explore LumenHz',
          'Find a sound such as a singing bowl, see who made the recording and follow a listening link. Ask what a frequency label means.',
        ],
        [
          'Create a personal MP3',
          'With MedBuilder, choose an intention, duration, style, ending and optional music. Request a mix and use the private player to follow its progress.',
        ],
      ],
      limits:
        'You can browse public recordings separately. Creating a mix needs the connected service and an explicit request. Keep your private listening link to yourself.',

      plugin: 'acuity-lumenharmony',
      version: '0.2.0',
      servers: [harmony],
      check:
        'Call get_medbuilder_options to check the available voices and session options before creating audio.',
    },
  },
  {
    name: 'myAeon',
    icon: Orbit,
    color: '#c4afed',
    category: 'Practice',
    description:
      'Explore the night sky and use your birth chart as a starting point for personal reflection.',
    examples: [
      [
        'What does a rising sign mean?',
        'It’s the sign on the eastern horizon when you were born. You can use it to reflect on how you meet new situations.',
      ],
      [
        'Give me a journal question for a new moon.',
        'What small beginning would you like to make room for this month? Try naming one step you could take today.',
      ],
      [
        'Can I explore a chart without my birth time?',
        'Yes. We can leave out the rising sign and houses. Some placements may also be uncertain if they changed that day.',
      ],
    ],
    access: 'Live sky · Acuity.Auth or API key',
    skill: {
      id: 'myaeon',
      purpose:
        'myAeon uses the sky as a starting point for reflection. You can explore how different traditions read a chart and decide what feels relevant to your life.',
      guidance:
        'Treat astrology as reflection. Name the tradition and distinguish verified sky positions from interpretation.',
      features: [
        [
          'Understand a chart',
          'Ask about a planet, sign or house in ordinary language. Learn which parts of a reading depend on an accurate birth time.',
        ],
        [
          'Explore a particular sky',
          'With live access, choose a date or moment, check the time used for the calculation and view an inline sky wheel or SVG/PNG snapshot when supported.',
        ],
        [
          'Compare seven traditions',
          'Ask how two approaches would read the same placement. See where they agree and where they use different ways of measuring the sky.',
        ],
        [
          'Keep a reflection journal',
          'Try a brief daily question, a longer reading or opt-in narration when you ask to listen. Assistants with scheduling can offer a recurring check-in with your permission.',
        ],
      ],
      limits:
        'You can learn concepts without sharing birth details. Live calculations need Acuity.Auth sign-in or a separate API key. A chart offers questions to consider and cannot predict your future.',

      plugin: 'acuity-myaeon',
      version: '0.2.0',
      servers: [sky],
      check:
        'Automatic connection is disabled. For optional live calculations sign in with Acuity.Auth or configure MYAEON_API_KEY / ACUITY_API_KEY as a bearer token in host secret settings, then call get_sky for a specific date. Never paste keys into chat.',
    },
  },
  {
    name: 'Acuity.One',
    icon: Layers,
    color: '#dec68e',
    category: 'Coming soon',
    description: 'Bring your reading, research and personal notes together across Acuity member tools.',
    examples: [
      [
        'What themes connect my notes this week?',
        'Two threads stand out in this example notebook. You wrote about patience on Monday and listening on Friday.',
      ],
      [
        'Turn my highlights into a study plan.',
        'Begin with a passage you marked twice. Tomorrow, compare it with a different voice on the same theme.',
      ],
      [
        'Help me prepare for my reading group.',
        'Choose one passage, one point of disagreement and one question you’d like everyone to explore.',
      ],
    ],
    access: 'Planned extension',
  },
];

export const needsAuth = (item: Extension) => item.skill?.servers.some((server) => server.auth !== 'Public');
const archive = (id: string) => (id === 'acuity-sacred-texts' ? 'sacred-texts' : id) + '.zip';
export const download = (id: string) => '/skills/downloads/' + archive(id);
export function skillCommand(action: 'use' | 'add', id: string) {
  return `npx skills ${action} "${marketplace}" --skill "${id}"`;
}

export function setupPrompt(item: Extension, question = item.examples[0][0]) {
  const skill = item.skill;
  if (!skill) return '';
  const { id, servers } = skill;
  const plugin = `${skill.plugin}@acuity-skills`;
  const folder = `skills/${id}`;
  const zip = `${raw}/dist/${archive(id)}`;
  const connections = servers.map(server => {
    const auth = server === sky ? 'optional; only on request, use Acuity.Auth or a securely stored bearer key' : server.auth;
    return `${server.name}: ${server.url} (${auth}). Test with ${server.probe}.`;
  });
  return `Install only ${item.name} (${id}) for me in this app from ${marketplace}, then use it for the question below. Don’t search a public store.
${target}

Try the first supported route. If it fails, check for partial success before trying the next. Stop installing once the app recognizes the skill.

1. For plugin hosts, register the GitHub source once if missing:
${register}
Then install ${plugin} using the corresponding command:
Codex: codex plugin add ${plugin}
Claude Code CLI: claude plugin install ${plugin} --scope user
Inside Claude Code instead: /plugin install ${plugin}

2. With a terminal in the target environment, use the standalone skill:
${skillCommand('add', id)} -g
Target only this agent (append -a codex or -a claude-code where applicable). If cloning fails, use a local checkout in place of the URL or continue below.

3. For native skill import, use ${zip}
Alternatively copy the entire ${marketplace}/tree/main/${folder} directory into the app’s user skills folder. Preserve ${id}/SKILL.md and all supporting files. If only I can import, give me the download link and the shortest supported steps to enable it.

4. If persistent installation isn’t available (including chat-only ChatGPT, Claude or Grok), use it here now. Fetch and read ${raw}/${folder}/SKILL.md and resolve referenced files relative to that folder. Alternatively read the output of ${skillCommand('use', id)} or ask me to upload the ZIP or extracted files if access is blocked. For projects that support files, offer reusable project instructions pointing to the uploaded guide.

Verify installation in the app’s enabled skills or plugins after any required reload. Report installed, chat-only or blocked, with evidence and any remaining step. A download alone isn’t installation.
${connections.length ? `Check each available MCP tool separately. Reuse bundled connections or configure Streamable HTTP where supported; use browser sign-in for Acuity.Auth.\n${connections.join('\n')}` : skill.check}
${id === 'myaeon' ? 'Use offline explanations by default. Don’t predict the future.' : skill.limits} Never claim live results you couldn’t verify.

Question: ${question}
${skill.guidance}`;
}
