import { fmt, type Messages } from './i18n';
import type { Match } from './types';

const has = (match: Match) => match.competencies.filter((c) => c.source !== 'missing').length;

/** The same rule as the notice a student gets when a call opens (sp_on_challenge_open): what the page calls «Eres compatible» and at least half of what it asks for. */
export const suits = (match: Match) => match.score >= 50 && has(match) * 2 >= match.competencies.length;

/** Why it suits them, in a sentence. */
export const matchReason = (t: Messages, have: number, asked: number) => fmt(asked === 1 ? t.match.have.one : have >= asked ? t.match.have.all : t.match.have.some, { have, asked });
export const whyItSuits = (t: Messages, match: Match) => matchReason(t, has(match), match.competencies.length);
