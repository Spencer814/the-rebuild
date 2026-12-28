import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSpeaker } from './speaker';

function listen() {
  const heard: string[] = [];
  const speaker = createSpeaker((text) => {
    if (text !== '') heard.push(text);
  });
  return { heard, speaker };
}

describe('the status line', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('says nothing at 499 ms and the sentence once at 500 ms', () => {
    const { heard, speaker } = listen();
    speaker.say('Milk ticked.');
    vi.advanceTimersByTime(499);
    expect(heard).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(heard).toEqual(['Milk ticked.']);
    vi.advanceTimersByTime(5000);
    expect(heard).toEqual(['Milk ticked.']);
  });

  it('gives one message for quick changes, counted from the last one', () => {
    const { heard, speaker } = listen();
    speaker.say('Milk ticked.');
    vi.advanceTimersByTime(300);
    speaker.say('Eggs ticked.');
    vi.advanceTimersByTime(499);
    expect(heard).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(heard).toEqual(['Eggs ticked.']);
  });

  it('clears the line, and drops what was waiting, when there is nothing to say', () => {
    const shown: string[] = [];
    const speaker = createSpeaker((text) => shown.push(text));
    speaker.say('Milk ticked.');
    vi.advanceTimersByTime(500);
    speaker.say('');
    expect(shown.at(-1)).toBe('');
    speaker.say('Eggs ticked.');
    speaker.say('');
    vi.advanceTimersByTime(500);
    expect(shown).not.toContain('Eggs ticked.');
  });

  it('says nothing once stopped', () => {
    const { heard, speaker } = listen();
    speaker.say('Milk ticked.');
    speaker.stop();
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([]);
  });
});
