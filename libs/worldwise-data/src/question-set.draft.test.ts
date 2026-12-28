import { describe, expect, it } from 'vitest';
import { isRealDay, MIN_QUESTIONS, Question, QuestionSet, visibleQuestions } from './question-set.draft';
import { SOCCER } from './sets/soccer';

const question = {
  id: 'q-one',
  prompt: 'Which one?',
  options: [
    { id: 'a', text: 'A' },
    { id: 'b', text: 'B' },
  ],
  answerId: 'a',
  explanation: 'A is right.',
  sources: [{ label: 'Source', url: 'https://example.com/page' }],
};

describe('isRealDay', () => {
  it.each(['2026-12-23', '2024-02-29', '2000-02-29', '2027-05-01', '2027-12-31'])('accepts %s', (day) => {
    expect(isRealDay(day)).toBe(true);
  });

  it.each(['2027-02-31', '2026-02-29', '1900-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-00', '2026-1-1', '26-01-01', 'tomorrow', ''])(
    'refuses %s',
    (day) => {
      expect(isRealDay(day)).toBe(false);
    },
  );
});

describe('the soccer set', () => {
  it('is a valid question set', () => {
    expect(QuestionSet.safeParse(SOCCER).success).toBe(true);
  });

  it('has at least the questions a set needs to be offered', () => {
    expect(SOCCER.questions.length).toBeGreaterThanOrEqual(MIN_QUESTIONS);
  });
});

describe('Question', () => {
  it('accepts a well-formed question', () => {
    expect(Question.safeParse(question).success).toBe(true);
  });

  it('refuses an answer that is not one of the options', () => {
    expect(Question.safeParse({ ...question, answerId: 'z' }).success).toBe(false);
  });

  it('refuses two options with the same id or the same text', () => {
    const sameId = { ...question, options: [{ id: 'a', text: 'A' }, { id: 'a', text: 'B' }] };
    const sameText = { ...question, options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'A' }] };
    expect(Question.safeParse(sameId).success).toBe(false);
    expect(Question.safeParse(sameText).success).toBe(false);
  });

  it('refuses a question with no source, or a source that is not https', () => {
    expect(Question.safeParse({ ...question, sources: [] }).success).toBe(false);
    expect(Question.safeParse({ ...question, sources: [{ label: 'S', url: 'http://example.com' }] }).success).toBe(false);
  });

  it('refuses a review day that is not a real date', () => {
    expect(Question.safeParse({ ...question, reviewBy: '2027-02-31' }).success).toBe(false);
    expect(Question.safeParse({ ...question, reviewBy: '2027-02-28' }).success).toBe(true);
  });

  it('refuses an extra field', () => {
    expect(Question.safeParse({ ...question, hint: 'x' }).success).toBe(false);
  });
});

describe('QuestionSet', () => {
  const set = { id: 's', title: 'S', asOf: '2026-12-23', questions: [question] };

  it('refuses an as-of day that is not a real date', () => {
    expect(QuestionSet.safeParse({ ...set, asOf: '2026-13-45' }).success).toBe(false);
  });

  it('refuses two questions with the same id', () => {
    expect(QuestionSet.safeParse({ ...set, questions: [question, question] }).success).toBe(false);
  });
});

describe('visibleQuestions', () => {
  const set = QuestionSet.parse({
    id: 's',
    title: 'S',
    asOf: '2026-12-23',
    questions: [
      { ...question, id: 'always' },
      { ...question, id: 'until-may', reviewBy: '2027-05-01' },
    ],
  });

  it('shows a question on its review day', () => {
    expect(visibleQuestions(set, '2027-05-01').map((q) => q.id)).toEqual(['always', 'until-may']);
  });

  it('hides a question the day after its review day', () => {
    expect(visibleQuestions(set, '2027-05-02').map((q) => q.id)).toEqual(['always']);
  });
});
