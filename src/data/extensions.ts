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

export const marketplace = 'https://github.com/ethanjamesfarrell/acuity-skills';
export const release = '85a109a4483787c585d192b76b647bd19cb5ce2e';
const library = { name: 'acuity-library', url: 'https://library-mcp.acuity.institute/mcp', auth: 'Public' };
const texts = { name: 'sacred-texts', url: 'https://texts.acuity.institute/mcp', auth: 'Acuity.Auth' };
const harmony = {
  name: 'lumenharmony',
  url: 'https://lumenharmony-production.up.railway.app/mcp',
  auth: 'Acuity.Auth',
};
const sky = {
  name: 'myaeon',
  url: 'https://myaeon.acuity.institute/agent/mcp',
  auth: 'API key',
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
    access: 'Live sky only · Separate key needed',
    skill: {
      id: 'myaeon',
      plugin: 'acuity-myaeon',
      version: '0.2.0',
      servers: [sky],
      check:
        'Automatic connection is disabled. For optional live calculations configure MYAEON_API_KEY as a bearer token in the host secret settings, then call get_sky for a specific date. Never paste keys into chat.',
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
export const download = (id: string) =>
  '/skills/downloads/' + (id === 'acuity-sacred-texts' ? 'sacred-texts' : id) + '.zip';
export function setupPrompt(item: Extension, question = item.examples[0][0]) {
  const skill = item.skill;
  if (!skill) return '';
  return `Help me add ${item.name} to this chat. Check whether it’s already available and ask before making changes. Use the official ${skill.plugin} plugin from ${marketplace} or the ${skill.id} skill if my app only supports skills. Guide me through any steps I need to do myself. Verify what works and explain any limits in everyday language. ${skill.servers.some((s) => s.optional) ? 'Leave optional live access off unless I request it. ' : ''}Never ask me to share passwords or keys in chat.

Then help me get started: ${question}`;
}
