import { z } from 'zod';

// DRAFT shape for a quiz question set (spec section 4). The type check covers it; its tests are in question-set.draft.test.ts.
// The schema is site-server's to write; this is a starting point to take from or delete. Nothing imports it.

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** True for a real calendar date written YYYY-MM-DD ("2027-02-31" is not). Whole numbers only; no clock. */
export function isRealDay(text: string): boolean {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (found === null) return false;
  const year = Number(found[1]);
  const month = Number(found[2]);
  const day = Number(found[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return day <= (month === 2 && leap ? 29 : DAYS_IN_MONTH[month - 1]!);
}

const Day = z.string().refine(isRealDay, { error: 'not_a_real_date' });

export const Question = z
  .strictObject({
    id: z.string().min(1).max(40),
    prompt: z.string().min(1).max(200),
    options: z.array(z.strictObject({ id: z.string().min(1).max(40), text: z.string().min(1).max(80) })).min(2).max(6),
    /** The id of the right option, never its text. */
    answerId: z.string().min(1),
    /** One line shown after answering. A number in it carries its date. */
    explanation: z.string().min(1).max(300),
    sources: z.array(z.strictObject({ label: z.string().min(1).max(80), url: z.url({ protocol: /^https$/ }) })).min(1),
    /** Set when the answer can change. After this day the question is hidden, not shown stale. */
    reviewBy: Day.optional(),
  })
  .refine((q) => q.options.filter((option) => option.id === q.answerId).length === 1, { error: 'answer_not_one_option' })
  .refine((q) => new Set(q.options.map((option) => option.id)).size === q.options.length, { error: 'duplicate_option_id' })
  .refine((q) => new Set(q.options.map((option) => option.text)).size === q.options.length, { error: 'duplicate_option_text' });
export type Question = z.infer<typeof Question>;

export const QuestionSet = z
  .strictObject({
    id: z.string().min(1).max(40),
    title: z.string().min(1).max(60),
    /** The day every source in the set was last read. */
    asOf: Day,
    questions: z.array(Question).min(1),
  })
  .refine((set) => new Set(set.questions.map((q) => q.id)).size === set.questions.length, { error: 'duplicate_question_id' });
export type QuestionSet = z.infer<typeof QuestionSet>;

/** A set with fewer questions than this left to show is not offered. */
export const MIN_QUESTIONS = 3;
/** The checks warn this many days before a question's review day. */
export const WARN_DAYS = 30;

/** The questions to show on `today` (YYYY-MM-DD, passed in): one past its review day is left out. */
export function visibleQuestions(set: QuestionSet, today: string): Question[] {
  return set.questions.filter((q) => q.reviewBy === undefined || today <= q.reviewBy);
}
