/**
 * Claude names the same idea differently from one entry to the next ("Catastrophizing (mild)",
 * "catastrophizing/burden belief", "Mild Anxiety"). Insights can only find patterns when those
 * variants count as one thing, so analysis labels are mapped onto a shared vocabulary here.
 */

interface LabelRule {
  label: string;
  pattern: RegExp;
}

// Checked in order, so specific distortions come before broader ones that could also match
const DISTORTION_RULES: LabelRule[] = [
  { label: 'all-or-nothing thinking', pattern: /all[\s-]*or[\s-]*nothing|black[\s-]*(?:and|&|or)[\s-]*white|dichotom|polari[sz]ed/ },
  { label: 'catastrophizing', pattern: /catastroph|worst[\s-]*case|magnif/ },
  { label: 'overgeneralization', pattern: /generali[sz]/ },
  { label: 'mental filter', pattern: /mental[\s-]*filter|filtering|selective (?:negative )?(?:attention|abstraction)/ },
  { label: 'discounting the positive', pattern: /discount|disqualif|dismissing (?:the )?positive/ },
  { label: 'mind reading', pattern: /mind[\s-]*reading/ },
  { label: 'fortune telling', pattern: /fortune[\s-]*telling/ },
  { label: 'jumping to conclusions', pattern: /jumping to conclusions/ },
  { label: 'minimization', pattern: /minimi[sz]/ },
  { label: 'emotional reasoning', pattern: /emotional[\s-]*reasoning/ },
  { label: 'should statements', pattern: /\bshoulds?\b|\bmusts?\b|\bought\b/ },
  { label: 'labeling', pattern: /label/ },
  { label: 'personalization', pattern: /personali[sz]|self[\s-]*blame|over[\s-]*responsib/ },
  { label: 'blaming', pattern: /blam/ },
  { label: 'social comparison', pattern: /compar/ },
  { label: 'perfectionism', pattern: /perfection/ },
  { label: 'rumination', pattern: /ruminat|counterfactual/ },
  { label: 'emotional suppression', pattern: /suppress|masking/ },
];

// A theme can belong to several of these ("self-compassion and releasing perfectionism")
const THEME_RULES: LabelRule[] = [
  { label: 'work', pattern: /\b(?:work(?:place|load)?|jobs?|careers?|boss|colleagues?|coworkers?|office|deadlines?)\b/ },
  { label: 'school', pattern: /\b(?:school|class(?:es)?|exams?|grades?|stud(?:y|ying|ies)|universit(?:y|ies)|college|homework|assignments?)\b/ },
  { label: 'money', pattern: /\b(?:money|financ\w*|debt|rent|bills?|budget\w*|income)\b/ },
  { label: 'health', pattern: /\b(?:health|illness|sick\w*|body|exercis\w*|sleep\w*|diet|fitness)\b/ },
  { label: 'family', pattern: /\b(?:family|parents?|mother|father|mom|dad|siblings?|brother|sister)\b/ },
  { label: 'friendship', pattern: /\bfriend/ },
  { label: 'relationships', pattern: /relationship|romantic|partner|dating|attachment|intimacy|\bconnection/ },
  { label: 'loneliness', pattern: /lonel|isolat|\balone\b/ },
  { label: 'self-worth', pattern: /self[\s-]*worth|self[\s-]*esteem|inadequa|not good enough|self[\s-]*doubt|burden/ },
  { label: 'self-compassion', pattern: /self[\s-]*compassion|self[\s-]*kindness|kind(?:ness)? to (?:my|your)self/ },
  { label: 'self-criticism', pattern: /self[\s-]*blame|self[\s-]*critic|self[\s-]*minimi|over[\s-]*responsib|responsibility for others/ },
  { label: 'perfectionism', pattern: /perfection|unrealistic standards|high standards|flawless|self[\s-]*imposed pressure/ },
  { label: 'fear of judgment', pattern: /judge?ment|what others think|reassurance|approval/ },
  { label: 'social comparison', pattern: /compar/ },
  { label: 'failure and mistakes', pattern: /\bfail|mistake|missed opportunit/ },
  { label: 'rumination', pattern: /ruminat|overthink|regret|the past\b|past decisions/ },
  { label: 'anxiety', pattern: /anxi|worr(?:y|ies|ied)|catastroph|uncertain|ambigu/ },
  { label: 'stress and exhaustion', pattern: /stress|exhaust|burn[\s-]*out|overwhelm|emotional labor|fatigue/ },
  { label: 'emotional expression', pattern: /mask|suppress|authentic|self[\s-]*expression|emotional expression|unexpressed|external presentation|vulnerab|protective silence/ },
  { label: 'acceptance', pattern: /accept|letting go|unchangeable|powerless/ },
  { label: 'grief and loss', pattern: /grie[fv]|\bloss\b|mourning/ },
  { label: 'personal growth', pattern: /growth|self[\s-]*improvement|learning|personal development|progress|maturity|wisdom|desire for change|perspective shift/ },
  { label: 'self-awareness', pattern: /self[\s-]*awareness|self[\s-]*reflection|metacogniti|awareness of|insight|emotional literacy/ },
  { label: 'mindfulness', pattern: /mindful|present[\s-]*moment|present appreciation/ },
  { label: 'gratitude', pattern: /gratitude|grateful|appreciat|thankful|simple pleasures/ },
  { label: 'resilience', pattern: /resilien|strength|courage|persist|perseveran|obstacles|hardship/ },
  { label: 'hope', pattern: /\bhope|optimis|fresh start|renewal/ },
  { label: 'agency', pattern: /agency|empower|self[\s-]*efficacy|\bchoice|intentional/ },
  { label: 'future', pattern: /future|\bgoals?\b|aspiration/ },
  { label: 'meaning and purpose', pattern: /meaning|purpose|happiness|fulfil|\bvalues\b/ },
  { label: 'unhelpful thinking', pattern: /unhelpful thinking|thinking patterns?|all[\s-]*or[\s-]*nothing|black[\s-]*and[\s-]*white|cognitive bias|negative attention|narratives?\b/ },
];

const EMOTION_ALIASES: Record<string, string> = {
  anxious: 'anxiety', worried: 'anxiety', worry: 'anxiety', nervous: 'anxiety',
  sad: 'sadness', unhappy: 'sadness', happy: 'happiness', joyful: 'joy',
  angry: 'anger', frustrated: 'frustration', irritated: 'irritation', annoyed: 'irritation',
  lonely: 'loneliness', isolated: 'loneliness', isolation: 'loneliness',
  hopeful: 'hope', hopeless: 'hopelessness', grateful: 'gratitude', thankful: 'gratitude',
  stressed: 'stress', overwhelmed: 'overwhelm', exhausted: 'exhaustion', tired: 'exhaustion',
  fatigue: 'exhaustion', content: 'contentment', peaceful: 'peace', optimistic: 'optimism',
  determined: 'determination', motivated: 'motivation', proud: 'pride', guilty: 'guilt',
  ashamed: 'shame', embarrassed: 'embarrassment', afraid: 'fear', scared: 'fear', fearful: 'fear',
  disappointed: 'disappointment', jealous: 'jealousy', envious: 'envy', excited: 'excitement',
  relieved: 'relief', confused: 'confusion', insecure: 'insecurity', regretful: 'regret',
  inadequate: 'inadequacy', vulnerable: 'vulnerability', uncertain: 'uncertainty',
  resilient: 'resilience', accepting: 'acceptance', aware: 'awareness',
};

// Strength belongs in the intensity score, not the name ("mild anxiety" is still anxiety)
const EMOTION_QUALIFIER = /^(?:mild(?:ly)?|slight(?:ly)?|some|deep(?:ly)?|intense(?:ly)?|strong(?:ly)?|growing|emerging|lingering|underlying|a sense of|sense of)\s+/;

export const DISTORTION_TYPES = DISTORTION_RULES.map((rule) => rule.label);
export const THEME_LABELS = THEME_RULES.map((rule) => rule.label);

/**
 * Lowercase a label and drop qualifiers in parentheses and anything after a slash,
 * so "Self-compassion (emerging)" and "hope/self-awareness" keep their main idea
 */
function cleanLabel(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split('/')[0]
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDistortion(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;

  const cleaned = cleanLabel(raw);
  if (DISTORTION_TYPES.includes(cleaned)) return cleaned;

  const text = raw.toLowerCase();
  const rule = DISTORTION_RULES.find(({ pattern }) => pattern.test(text));
  return rule ? rule.label : cleaned || null;
}

export function normalizeTheme(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];

  const cleaned = cleanLabel(raw);
  if (THEME_LABELS.includes(cleaned)) return [cleaned];

  const text = raw.toLowerCase();
  const labels = THEME_RULES.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label);
  if (labels.length > 0) return labels;
  return cleaned ? [cleaned] : [];
}

export function normalizeEmotion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;

  let name = cleanLabel(raw);
  while (EMOTION_QUALIFIER.test(name)) {
    name = name.replace(EMOTION_QUALIFIER, '');
  }
  if (!name) return null;
  return EMOTION_ALIASES[name] ?? name;
}
