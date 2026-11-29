export interface ShortEntry {
  id: string;
  title: string;
  description?: string;
  /** Public HTTPS .mp4 URL served from Railway /data/shorts via /shorts/* */
  src: string;
  poster?: string;
}

const SHORTS_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as ImportMeta & { env?: { VITE_SHORTS_BASE?: string } }).env
      ?.VITE_SHORTS_BASE) ||
  'https://acuity.institute/shorts';

function shortUrl(slug: string) {
  return `${SHORTS_BASE.replace(/\/$/, '')}/${slug}.mp4`;
}

/**
 * Curated Acuity Shorts — files live on the Railway volume at /data/shorts
 * and are served publicly at https://acuity.institute/shorts/<slug>.mp4
 */
export const SHORTS_CATALOGUE: ShortEntry[] = [
  {
    id: 'a-return-to-coherence',
    title: 'A Return to Coherence',
    src: shortUrl('a-return-to-coherence'),
  },
  {
    id: 'exploring-my-testimony-through-a-live-knowledge-graph',
    title: 'Exploring my testimony through a live knowledge graph',
    src: shortUrl('exploring-my-testimony-through-a-live-knowledge-graph'),
  },
  {
    id: 'finding-meaning-in-everyday-encounters',
    title: 'Finding meaning in everyday encounters',
    src: shortUrl('finding-meaning-in-everyday-encounters'),
  },
  {
    id: 'forgiveness-boundaries-and-the-lessons-i-needed',
    title: 'Forgiveness, boundaries and the lessons I needed',
    src: shortUrl('forgiveness-boundaries-and-the-lessons-i-needed'),
  },
  {
    id: 'god-is-ineffable',
    title: 'God Is Ineffable',
    src: shortUrl('god-is-ineffable'),
  },
  {
    id: 'gratitude-for-the-smallest-things',
    title: 'Gratitude for the Smallest Things',
    src: shortUrl('gratitude-for-the-smallest-things'),
  },
  {
    id: 'how-i-came-to-understand-my-anxiety-differently7',
    title: 'How I came to understand my anxiety differently',
    src: shortUrl('how-i-came-to-understand-my-anxiety-differently7'),
  },
  {
    id: 'how-understanding-fear-helped-me-approach-forgiveness',
    title: 'How understanding fear helped me approach forgiveness',
    src: shortUrl('how-understanding-fear-helped-me-approach-forgiveness'),
  },
  {
    id: 'if-i-cannot-find-a-solution-i-will-create-one',
    title: 'If I cannot find a solution, I will create one',
    src: shortUrl('if-i-cannot-find-a-solution-i-will-create-one'),
  },
  {
    id: 'learning-to-value-myself-differently',
    title: 'Learning to value myself differently',
    src: shortUrl('learning-to-value-myself-differently'),
  },
  {
    id: 'learning-without-claiming-to-be-the-expert',
    title: 'Learning without claiming to be the expert',
    src: shortUrl('learning-without-claiming-to-be-the-expert'),
  },
  {
    id: 'my-love-has-boundaries-now',
    title: 'My love has boundaries now',
    src: shortUrl('my-love-has-boundaries-now'),
  },
  {
    id: 'recovery-has-not-meant-thriving-every-day',
    title: 'Recovery has not meant thriving every day',
    src: shortUrl('recovery-has-not-meant-thriving-every-day'),
  },
  {
    id: 'revelation-can-be-deeply-personal',
    title: 'Revelation can be deeply personal',
    src: shortUrl('revelation-can-be-deeply-personal'),
  },
  {
    id: 'standing-firm-in-my-integrity',
    title: 'Standing firm in my integrity',
    src: shortUrl('standing-firm-in-my-integrity'),
  },
  {
    id: 'the-end-of-an-old-life-the-beginning-of-self-worth',
    title: 'The end of an old life, the beginning of self-worth',
    src: shortUrl('the-end-of-an-old-life-the-beginning-of-self-worth'),
  },
  {
    id: 'the-love-of-god-as-the-love-of-each-other',
    title: 'The love of God as the love of each other',
    src: shortUrl('the-love-of-god-as-the-love-of-each-other'),
  },
  {
    id: 'the-night-the-white-light-appeared',
    title: 'The Night the White Light Appeared',
    src: shortUrl('the-night-the-white-light-appeared'),
  },
  {
    id: 'the-real-cost-of-doomscrolling',
    title: 'The Real Cost of Doomscrolling',
    src: shortUrl('the-real-cost-of-doomscrolling'),
  },
  {
    id: 'the-truth-outlasts-the-lies',
    title: 'The Truth Outlasts the Lies',
    src: shortUrl('the-truth-outlasts-the-lies'),
  },
  {
    id: 'the-warning-i-still-remember',
    title: 'The warning I still remember',
    src: shortUrl('the-warning-i-still-remember'),
  },
  {
    id: 'turning-lived-experience-into-a-knowledge-graph',
    title: 'Turning lived experience into a knowledge graph',
    src: shortUrl('turning-lived-experience-into-a-knowledge-graph'),
  },
  {
    id: 'what-i-will-not-trade-for-comfort',
    title: 'What I will not trade for comfort',
    src: shortUrl('what-i-will-not-trade-for-comfort'),
  },
  {
    id: 'what-spiritual-alchemy-means-to-me',
    title: 'What spiritual alchemy means to me',
    src: shortUrl('what-spiritual-alchemy-means-to-me'),
  },
  {
    id: 'when-openness-meets-broken-trust',
    title: 'When openness meets broken trust',
    src: shortUrl('when-openness-meets-broken-trust'),
  },
  {
    id: 'when-speaking-up-is-part-of-your-responsibility',
    title: 'When speaking up is part of your responsibility',
    src: shortUrl('when-speaking-up-is-part-of-your-responsibility'),
  },
  {
    id: 'your-brain-is-a-conduit-not-the-whole-of-you',
    title: 'Your Brain Is a Conduit, Not the Whole of You',
    src: shortUrl('your-brain-is-a-conduit-not-the-whole-of-you'),
  },
  {
    id: 'your-peace-deserves-to-be-a-priority',
    title: 'Your peace deserves to be a priority',
    src: shortUrl('your-peace-deserves-to-be-a-priority'),
  },
  // --- LumenNous 3-minute guided meditations (from Drive README) ---
  {
    id: '01-grounding',
    title: 'Grounding After a Busy Day',
    src: shortUrl('01-grounding'),
  },
  {
    id: '02-release-tension',
    title: 'Release Tension',
    src: shortUrl('02-release-tension'),
  },
  {
    id: '03-open-heart',
    title: 'Open Heart',
    src: shortUrl('03-open-heart'),
  },
  {
    id: '05-stillness',
    title: 'Stillness',
    src: shortUrl('05-stillness'),
  },
  {
    id: '06-peace-amid-stress',
    title: 'Peace Amid Stress',
    src: shortUrl('06-peace-amid-stress'),
  },
  {
    id: '07-gratitude',
    title: 'Gratitude',
    src: shortUrl('07-gratitude'),
  },
  {
    id: '08-focus',
    title: 'Clear Attention',
    src: shortUrl('08-focus'),
  },
  {
    id: '09-day-review',
    title: 'Letting Go of the Day',
    src: shortUrl('09-day-review'),
  },
  {
    id: '10-confidence',
    title: 'Self-Trust',
    src: shortUrl('10-confidence'),
  },
  {
    id: '11-hope',
    title: 'Hope on a Low Day',
    src: shortUrl('11-hope'),
  },
  {
    id: '12-patience',
    title: 'Patience Before Replying',
    src: shortUrl('12-patience'),
  },
  {
    id: '13-forgiveness',
    title: 'Setting Down a Grievance',
    src: shortUrl('13-forgiveness'),
  },
  {
    id: '14-listening',
    title: 'Listening',
    src: shortUrl('14-listening'),
  },
  // --- Library Tasters Series 3 (titles from Playbook or filename) ---
  {
    id: 'LT-31--the-light-i-mistook',
    title: 'The Light I Mistook',
    src: shortUrl('LT-31--the-light-i-mistook'),
  },
  {
    id: 'LT-32--a-practice-of-paying-attention',
    title: 'A Practice of Paying Attention',
    src: shortUrl('LT-32--a-practice-of-paying-attention'),
  },
  {
    id: 'LT-33--the-courage-to-be-a-beginner',
    title: 'The Courage to Be a Beginner',
    src: shortUrl('LT-33--the-courage-to-be-a-beginner'),
  },
  {
    id: 'LT-34--the-harbor-of-prayer',
    title: 'The Harbor of Prayer',
    src: shortUrl('LT-34--the-harbor-of-prayer'),
  },
  {
    id: 'LT-35--making-space-for-another-opinion',
    title: 'Making Space for Another Opinion',
    src: shortUrl('LT-35--making-space-for-another-opinion'),
  },
  {
    id: 'LT-36--one-rule-for-a-lifetime',
    title: 'One Rule for a Lifetime',
    src: shortUrl('LT-36--one-rule-for-a-lifetime'),
  },
  {
    id: 'LT-37--how-far-does-justice-reach',
    title: 'How Far Does Justice Reach',
    src: shortUrl('LT-37--how-far-does-justice-reach'),
  },
  {
    id: 'LT-38--love-was-the-first-motion',
    title: 'Love Was the First Motion',
    src: shortUrl('LT-38--love-was-the-first-motion'),
  },
  {
    id: 'LT-39--before-there-is-time-to-think',
    title: 'Before There Is Time to Think',
    src: shortUrl('LT-39--before-there-is-time-to-think'),
  },
  {
    id: 'LT-40--four-gates-to-the-grove',
    title: 'Four Gates to the Grove',
    src: shortUrl('LT-40--four-gates-to-the-grove'),
  },
  {
    id: 'LT-41--a-light-for-the-unseen-way',
    title: 'A Light for the Unseen Way',
    src: shortUrl('LT-41--a-light-for-the-unseen-way'),
  },
  {
    id: 'LT-42--care-for-every-living-thing',
    title: 'Care for Every Living Thing',
    src: shortUrl('LT-42--care-for-every-living-thing'),
  },
  {
    id: 'LT-43--what-holds-the-whole-together',
    title: 'What Holds the Whole Together',
    src: shortUrl('LT-43--what-holds-the-whole-together'),
  },
  {
    id: 'LT-44--together-and-still-distinct',
    title: 'Together and Still Distinct',
    src: shortUrl('LT-44--together-and-still-distinct'),
  },
  {
    id: 'LT-45--how-to-hold-what-passes',
    title: 'How to Hold What Passes',
    src: shortUrl('LT-45--how-to-hold-what-passes'),
  },
  {
    id: 'LT-46--charity-close-enough-to-touch',
    title: 'Charity Close Enough to Touch',
    src: shortUrl('LT-46--charity-close-enough-to-touch'),
  },
  {
    id: 'LT-47--the-light-that-lets-us-see',
    title: 'The Light That Lets Us See',
    src: shortUrl('LT-47--the-light-that-lets-us-see'),
  },
  {
    id: 'LT-48--the-mind-studying-itself',
    title: 'The Mind Studying Itself',
    src: shortUrl('LT-48--the-mind-studying-itself'),
  },
  {
    id: 'LT-49--the-patience-of-the-seasons',
    title: 'The Patience of the Seasons',
    src: shortUrl('LT-49--the-patience-of-the-seasons'),
  },
  {
    id: 'LT-50--the-wonder-of-an-ordinary-life',
    title: 'The Wonder of an Ordinary Life',
    src: shortUrl('LT-50--the-wonder-of-an-ordinary-life'),
  },
  {
    id: 'LT-51--practising-joy-for-someone-else',
    title: 'Practising Joy for Someone Else',
    src: shortUrl('LT-51--practising-joy-for-someone-else'),
  },
  {
    id: 'LT-52--what-the-sky-gives-us',
    title: 'What the Sky Gives Us',
    src: shortUrl('LT-52--what-the-sky-gives-us'),
  },
  {
    id: 'LT-53--four-ways-to-water-a-garden',
    title: 'Four Ways to Water a Garden',
    src: shortUrl('LT-53--four-ways-to-water-a-garden'),
  },
  {
    id: 'LT-54--when-the-whole-world-sings',
    title: 'When the Whole World Sings',
    src: shortUrl('LT-54--when-the-whole-world-sings'),
  },
  {
    id: 'LT-55--where-balance-begins',
    title: 'Where Balance Begins',
    src: shortUrl('LT-55--where-balance-begins'),
  },
  {
    id: 'LT-56--the-windows-of-the-soul',
    title: 'The Windows of the Soul',
    src: shortUrl('LT-56--the-windows-of-the-soul'),
  },
  {
    id: 'LT-57--the-questions-that-can-wait',
    title: 'The Questions That Can Wait',
    src: shortUrl('LT-57--the-questions-that-can-wait'),
  },
  {
    id: 'LT-58--the-cord-in-the-dark',
    title: 'The Cord in the Dark',
    src: shortUrl('LT-58--the-cord-in-the-dark'),
  },
  {
    id: 'LT-59--what-waits-across-the-valley',
    title: 'What Waits Across the Valley',
    src: shortUrl('LT-59--what-waits-across-the-valley'),
  },
  {
    id: 'LT-60--a-place-in-common',
    title: 'A Place in Common',
    src: shortUrl('LT-60--a-place-in-common'),
  },
  {
    id: 'LT-61--a-friendship-made-to-last',
    title: 'A Friendship Made to Last',
    src: shortUrl('LT-61--a-friendship-made-to-last'),
  },
  {
    id: 'LT-62--what-an-idea-does',
    title: 'What an Idea Does',
    src: shortUrl('LT-62--what-an-idea-does'),
  },
  {
    id: 'LT-63--the-road-you-carry',
    title: 'The Road You Carry',
    src: shortUrl('LT-63--the-road-you-carry'),
  },
  {
    id: 'LT-64--the-pause-before-replying',
    title: 'The Pause Before Replying',
    src: shortUrl('LT-64--the-pause-before-replying'),
  },
  {
    id: 'LT-65--what-a-river-can-mean',
    title: 'What a River Can Mean',
    src: shortUrl('LT-65--what-a-river-can-mean'),
  },
  {
    id: 'LT-66--the-grief-you-can-sit-with',
    title: 'The Grief You Can Sit With',
    src: shortUrl('LT-66--the-grief-you-can-sit-with'),
  },
  {
    id: 'LT-67--what-growth-looks-like',
    title: 'What Growth Looks Like',
    src: shortUrl('LT-67--what-growth-looks-like'),
  },
  {
    id: 'LT-68--reading-what-survives',
    title: 'Reading What Survives',
    src: shortUrl('LT-68--reading-what-survives'),
  },
  {
    id: 'LT-69--a-friendship-that-can-hold',
    title: 'A Friendship That Can Hold',
    src: shortUrl('LT-69--a-friendship-that-can-hold'),
  },
  {
    id: 'LT-70--reading-beyond-your-own-door',
    title: 'Reading Beyond Your Own Door',
    src: shortUrl('LT-70--reading-beyond-your-own-door'),
  },
  {
    id: 'LT-71--when-care-becomes-a-public-duty',
    title: 'When Care Becomes a Public Duty',
    src: shortUrl('LT-71--when-care-becomes-a-public-duty'),
  },
  {
    id: 'LT-72--what-we-feed-the-mind',
    title: 'What We Feed the Mind',
    src: shortUrl('LT-72--what-we-feed-the-mind'),
  },
  {
    id: 'LT-73--making-time-to-be-together',
    title: 'Making Time to Be Together',
    src: shortUrl('LT-73--making-time-to-be-together'),
  },
  {
    id: 'LT-74--making-order-within',
    title: 'Making Order Within',
    src: shortUrl('LT-74--making-order-within'),
  },
  {
    id: 'LT-75--where-the-mind-takes-the-plunge',
    title: 'Where the Mind Takes the Plunge',
    src: shortUrl('LT-75--where-the-mind-takes-the-plunge'),
  },
  {
    id: 'LT-76--history-in-the-present-tense',
    title: 'History in the Present Tense',
    src: shortUrl('LT-76--history-in-the-present-tense'),
  },
  {
    id: 'LT-77--what-we-learn-by-living-it',
    title: 'What We Learn by Living It',
    src: shortUrl('LT-77--what-we-learn-by-living-it'),
  },
  {
    id: 'LT-78--the-unseen-made-visible',
    title: 'The Unseen Made Visible',
    src: shortUrl('LT-78--the-unseen-made-visible'),
  },
  {
    id: 'LT-79--a-visitor-at-the-screen',
    title: 'A Visitor at the Screen',
    src: shortUrl('LT-79--a-visitor-at-the-screen'),
  },
  {
    id: 'LT-80--the-same-sky-many-meanings',
    title: 'The Same Sky, Many Meanings',
    src: shortUrl('LT-80--the-same-sky-many-meanings'),
  },
  {
    id: 'LT-81--an-open-hand-at-harvest',
    title: 'An Open Hand at Harvest',
    src: shortUrl('LT-81--an-open-hand-at-harvest'),
  },
  {
    id: 'LT-82--a-bowl-for-the-remembered',
    title: 'A Bowl for the Remembered',
    src: shortUrl('LT-82--a-bowl-for-the-remembered'),
  },
  {
    id: 'LT-83--a-quiet-place-to-turn',
    title: 'A Quiet Place to Turn',
    src: shortUrl('LT-83--a-quiet-place-to-turn'),
  },
  {
    id: 'LT-84--finding-a-different-song',
    title: 'Finding a Different Song',
    src: shortUrl('LT-84--finding-a-different-song'),
  },
  {
    id: 'LT-85--a-library-shelf-in-clay',
    title: 'A Library Shelf in Clay',
    src: shortUrl('LT-85--a-library-shelf-in-clay'),
  },
  {
    id: 'LT-86--an-experience-of-your-own',
    title: 'An Experience of Your Own',
    src: shortUrl('LT-86--an-experience-of-your-own'),
  },
  {
    id: 'LT-87--the-practice-and-its-meaning',
    title: 'The Practice and Its Meaning',
    src: shortUrl('LT-87--the-practice-and-its-meaning'),
  },
  {
    id: 'LT-88--whose-story-do-we-ask-for',
    title: 'Whose Story Do We Ask For',
    src: shortUrl('LT-88--whose-story-do-we-ask-for'),
  },
];
