export const areas = {
  institute: { name: 'Acuity.Institute', description: 'Website, webinars and shorts' },
  library: { name: 'Library', description: 'Catalogue, editions and e-reader' },
  agent: { name: 'Acuity.Agent', description: 'Questions and cited answers' },
  search: { name: 'Acuity.Search', description: 'Discover and follow sources' },
  codex: { name: 'Acuity.Codex', description: 'Organise, interpret and create' },
  lumennous: { name: 'LumenNous', description: 'Prayer, listening and practice' },
  myaeon: { name: 'myAeon', description: 'The sky, charts and reflection' },
  one: { name: 'Acuity.One', description: 'The combined platform and membership' },
  apollo: { name: 'Apollo', description: 'Research, drafting and approval' },
  vault: { name: 'WisdomVault', description: 'Personal Vault and MCP connection' },
} as const;

export type Area = keyof typeof areas;
export type Answers = Record<string, string | string[]>;
export type Question = {
  id: string;
  section: string;
  title: string;
  help?: string;
  kind: 'single' | 'many' | 'text' | 'email' | 'scale' | 'review';
  options?: string[];
  required?: boolean;
  endpoints?: [string, string];
  area?: Area;
};

const endings = ['1', '2', '3', '4', '5', 'Can’t judge'];
export const outcomes = ['Completed unaided', 'Completed with help or a workaround', 'Partly completed', 'Blocked', 'Didn’t attempt'];
const exposure = ['Used it', 'Tried to access it but couldn’t', 'Saw a description or demo only'];
const fields: Record<Area, { activities: string[]; question: string; probe: string }> = {
  institute: { activities: ['Explore the Institute', 'Find a tool', 'Find a webinar or short', 'Get in touch', 'Something else'], question: 'How clear was what you could use today?', probe: 'What, if anything, was difficult to find or understand?' },
  library: { activities: ['Find an edition or translation', 'Read an EPUB', 'Open a PDF', 'Download', 'Bookmark or resume', 'Suggest or correct a text'], question: 'How clear were the source and edition details?', probe: 'Was anything missing or difficult in that step? A public title, edition or chapter can help us check.' },
  agent: { activities: ['Ask about a passage', 'Compare traditions', 'Check a citation', 'Develop research or teaching material'], question: 'How well did the answer address your inquiry?', probe: 'If you checked a citation, did the passage support the claim? Where was quotation, interpretation or uncertainty unclear?' },
  search: { activities: ['General search', 'Literature', 'Academic', 'Collections', 'Send research to Codex', 'Another search mode'], question: 'How relevant was the material you found?', probe: 'Could you reach the underlying sources? If you sent research to Codex, what arrived, including citations?' },
  codex: { activities: ['The Archive', 'Context Spheres', 'The Lens', 'myVault', 'Studio', 'Receive research from Search'], question: 'How useful was Codex for the part of your study you tried?', probe: 'Could you work with the sources you chose and revisit your work? If you made an output, was it usable and traceable to those sources?' },
  lumennous: { activities: ['Daily prayer or reflection', 'Guided practice', 'Coherence session', 'Listening', 'Personal practice', 'Celestial reflection'], question: 'How well did the practice fit what you came for?', probe: 'What helped or interrupted the experience? You can comment on finding a practice, pacing or audio in general terms.' },
  myaeon: { activities: ['Solar-system view', 'Chart setup', 'Birth chart', 'Reflective reading', 'Narration', 'PDF'], question: 'How useful was the experience for exploration or reflection?', probe: 'Where did controls or terminology slow you down? For chart setup, name the step without sharing birth details.' },
  one: { activities: ['Sign in or get started', 'Find and use a tool', 'Move work between tools', 'Return to saved work', 'Explore membership'], question: 'How valuable was using the tools together?', probe: 'What did you gain, and where did you have to start again or redo work?' },
  apollo: { activities: ['Ask a research question', 'Draft across tools', 'Check evidence', 'Approve or decline saving'], question: 'How usable was Apollo’s draft for your task?', probe: 'Could you see which sources informed it? If you approved or declined an action, what did you expect and what happened?' },
  vault: { activities: ['Personal Vault: save or retrieve', 'Personal Vault: inspect a source', 'Personal Vault: control context', 'MCP: connect a client', 'MCP: retrieve a passage'], question: 'How reliably could you do what you intended?', probe: 'For the personal Vault, could you control what was used later? For MCP, did the client return enough source and edition detail to check the passage?' },
};

function text(id: string, section: string, title: string, help?: string, required = false): Question {
  return { id, section, title, help, required, kind: 'text' };
}
function choice(id: string, section: string, title: string, options: string[], kind: 'single' | 'many' = 'single', required = true): Question {
  return { id, section, title, options, kind, required };
}
function scale(id: string, section: string, title: string, endpoints: [string, string]): Question {
  return { id, section, title, endpoints, kind: 'scale', options: endings };
}

function areaQuestions(area: Area, answers: Answers): Question[] {
  const { name } = areas[area];
  const field = fields[area];
  const experience = answers[`${area}.experience`];
  const steps = [choice(`${area}.experience`, name, 'What did you get to try?', exposure)];
  if (experience === exposure[1]) {
    steps.push(text(`${area}.access`, name, 'Where did you get stuck, and what happened?', 'Tell us what you expected to see at that step.', true));
  }
  if (experience === exposure[2]) {
    steps.push(text(`${area}.preview`, name, 'What would you use this for?', 'What would you need to see or try before deciding?', true));
  }
  if (experience === exposure[0]) {
    steps.push(choice(`${area}.activity`, name, 'What were you trying to do?', field.activities, 'many'),
      choice(`${area}.outcome`, name, 'How far did you get?', outcomes),
      scale(`${area}.ease`, name, 'How easy was it?', ['Very difficult', 'Very easy']),
      scale(`${area}.quality`, name, field.question, ['Very low', 'Very high']));
    const outcome = answers[`${area}.outcome`];
    if (outcome === outcomes[2] || outcome === outcomes[3]) {
      steps.push(text(`${area}.problem`, name, 'At which step did it go wrong?', 'Tell us what you expected and what actually happened.', true));
    }
    steps.push(text(`${area}.detail`, name, field.probe));
  }
  return steps.map(step => ({ ...step, area }));
}

const platform = 'Acuity.One evaluation';
export function getQuestions(answers: Answers, member: boolean, preselected: Area[]): Question[] {
  const steps: Question[] = [];
  if (member) {
    steps.push(text('platform.task', platform, 'What were you trying to get done?', 'Describe a real task or the task in your tester instructions.', true),
      choice('platform.taskType', platform, 'Where did the task come from?', ['Tester instructions', 'My own task']),
      choice('platform.outcome', platform, 'How far did you get?', outcomes),
      scale('platform.ease', platform, 'How easy was it to get to your first useful action?', ['Very difficult', 'Very easy']));
    if ([outcomes[2], outcomes[3]].some(outcome => outcome === answers['platform.outcome'])) {
      steps.push(text('platform.problem', platform, 'Where did you get stuck?', 'Tell us what you expected and what happened.', true));
    }
    steps.push(choice('platform.handoff', platform, 'Did you try moving work between tools?', ['Yes', 'No']));
    if (answers['platform.handoff'] === 'Yes') {
      steps.push(text('platform.transfer', platform, 'What moved from which tool to which?', 'Tell us whether the result, citations and any context you chose arrived as expected.', true));
    }
    steps.push(scale('platform.control', platform, 'How clear was what would be saved or used again?', ['Very unclear', 'Very clear']),
      scale('platform.value', platform, 'How valuable was the combined experience for your task?', ['No value', 'Very valuable']),
      scale('platform.return', platform, 'How likely are you to use Acuity.One for a real task next month?', ['Very unlikely', 'Very likely']),
      text('platform.alternative', platform, 'What do you use for this task today?'),
      text('platform.change', platform, 'What one change would make Acuity.One worth choosing?'));
  } else if (preselected.length === 0) {
    steps.push(choice('path', 'Feedback on Acuity', 'What would you like to share?', ['A general comment', 'Feedback on specific areas']));
    if (!answers.path) return steps;
  }
  const general = !member && preselected.length === 0 && answers.path === 'A general comment';
  if (general) {
    steps.push(text('comment', 'General feedback', 'What would you like us to know?', 'Tell us what helped, what got in the way, or what you’d like to see.', true));
  } else {
    steps.push(choice('areas', member ? platform : 'Feedback on Acuity', member ? 'Any tools you’d like to tell us more about?' : 'Which areas would you like to tell us about?', Object.keys(areas).filter(key => !member || key !== 'one'), 'many', !member));
    const selected = Array.isArray(answers.areas) ? answers.areas as Area[] : preselected;
    for (const area of selected.filter(area => Object.prototype.hasOwnProperty.call(areas, area))) steps.push(...areaQuestions(area, answers));
    if (!member) steps.push(text('change', 'Finishing up', 'What’s the one thing you’d change?'));
  }
  steps.push(choice('reply', 'Finishing up', 'Would you like a reply?', ['Keep my feedback anonymous', 'I’d like to be contacted back']));
  if (answers.reply === 'I’d like to be contacted back') {
    steps.push({ id: 'email', section: 'Follow-up', title: 'What email address should we use?', kind: 'email', required: true },
      { ...text('name', 'Follow-up', 'What should we call you?'), help: 'Optional. We’ll use these details to follow up on your feedback.' });
  }
  steps.push({ id: 'review', section: 'Finishing up', title: 'Ready to send your feedback?', kind: 'review' });
  return steps;
}
