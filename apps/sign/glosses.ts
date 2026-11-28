// The English words that name each sign, for the spoken or typed answer to "What did I say?" (Req 11.2). The gloss comes from the item's label;
// the synonyms below are a small fixed list in code, to be read by the person who reviews each sign (needs human, tasks.md 11.3).
// A fuzzy matcher is deliberately not used: it could turn a mis-heard word into a mistake (design.md, Decision 18).

/** Extra answers that mean the same sign, by sign id. A sign not listed has only its gloss. */
export const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  'thank-you': ['thanks'],
  eat: ['food'],
  drink: ['water'],
};

/** The phrase a learner says for a sign: its label, lower-case, with hyphens read as spaces ("thank-you" and "thank you" are the same). */
export const phraseOf = (label: string): string => label.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
