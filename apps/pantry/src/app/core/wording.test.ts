import { ERROR_CODES, LIMITS } from '@rebuild/pantry-contract';
import { describe, expect, it } from 'vitest';
import { errorText, fieldAtFault, said, waitText } from './wording';

describe('fieldAtFault', () => {
  it('names the field only for a failure about what was typed', () => {
    expect(fieldAtFault('name_required')).toBe('name');
    expect(fieldAtFault('name_too_long')).toBe('name');
    expect(fieldAtFault('name_taken')).toBe('name');
    expect(fieldAtFault('note_too_long')).toBe('note');
    for (const code of ['offline', 'rate_limited', 'list_full', 'server_error', undefined] as const) {
      expect(fieldAtFault(code), String(code)).toBeNull();
    }
  });
});

describe('errorText', () => {
  it('has a sentence for every code the API can send, and for the two the page adds', () => {
    for (const code of [...ERROR_CODES, 'offline', 'unexpected'] as const) {
      const text = errorText(code);
      expect(text, code).toMatch(/^[A-Z].*\.$/);
      expect(text, code).not.toContain('undefined');
    }
  });

  it('states the limits from the contract, not copies of them', () => {
    expect(errorText('name_too_long')).toContain(String(LIMITS.nameMax));
    expect(errorText('note_too_long')).toContain(String(LIMITS.noteMax));
    expect(errorText('list_full')).toContain(String(LIMITS.itemsPerList));
    expect(errorText('too_many_categories')).toContain(String(LIMITS.categoriesPerList));
  });
});

describe('waitText', () => {
  it('names the wait in seconds, then minutes, and copes with none', () => {
    expect(waitText(1)).toBe('Wait 1 second, then try again.');
    expect(waitText(30)).toBe('Wait 30 seconds, then try again.');
    expect(waitText(600)).toBe('Wait about 10 minutes, then try again.');
    expect(waitText(null)).toBe('Wait a moment, then try again.');
    expect(waitText(0)).toBe('Wait a moment, then try again.');
  });
});

describe('said', () => {
  it('says where an item went and how far it moved', () => {
    expect(said.added('Milk', 'Dairy')).toBe('Milk added to Dairy.');
    expect(said.added('Milk', null)).toBe('Milk added to No category.');
    expect(said.moved('Milk', 'up', 2, 5)).toBe('Milk moved up, now 2 of 5.');
  });

  it('counts removed items in words that fit one, many and none', () => {
    expect(said.removedTicked(0)).toBe('No ticked items to remove.');
    expect(said.removedTicked(1)).toBe('1 ticked item removed.');
    expect(said.removedTicked(3)).toBe('3 ticked items removed.');
  });
});
