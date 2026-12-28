import { describe, expect, it } from 'vitest';
import {
  API,
  ChangeItem,
  CreateCategory,
  CreateItem,
  CreateList,
  ERROR_CODES,
  ErrorBody,
  Item,
  LIMITS,
  List,
  ListView,
  Reorder,
  STATUS,
  clean,
  textLength,
} from './index';

const ID = 'A'.repeat(22);
const UUID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const OTHER_UUID = '7a1c2d3e-5f60-4a7b-9c8d-0e1f2a3b4c5d';

/** The message of the first issue: the contract puts its own code there. */
function firstIssue(result: { success: boolean; error?: { issues: { message: string }[] } }): string | undefined {
  return result.success ? undefined : result.error?.issues[0]?.message;
}

describe('names', () => {
  it('are cleaned: trimmed and Unicode-normalized', () => {
    const parsed = CreateList.parse({ name: '  Cafe\u0301  ' });
    expect(parsed.name).toBe('Caf\u00e9');
  });

  it.each([['' ], ['   '], ['\n\t']])('refuse %j as name_required', (name) => {
    expect(firstIssue(CreateList.safeParse({ name }))).toBe('name_required');
  });

  it.each([[undefined], [null], [5], [{}]])('refuse %j as name_required', (name) => {
    expect(firstIssue(CreateList.safeParse({ name }))).toBe('name_required');
  });

  it('allow 80 characters and refuse 81 as name_too_long', () => {
    expect(CreateList.safeParse({ name: 'a'.repeat(LIMITS.nameMax) }).success).toBe(true);
    expect(firstIssue(CreateList.safeParse({ name: 'a'.repeat(LIMITS.nameMax + 1) }))).toBe('name_too_long');
  });

  it('count a character that takes two UTF-16 units once', () => {
    expect(textLength('😀')).toBe(1);
    expect(CreateList.safeParse({ name: '😀'.repeat(LIMITS.nameMax) }).success).toBe(true);
    expect(firstIssue(CreateList.safeParse({ name: '😀'.repeat(LIMITS.nameMax + 1) }))).toBe('name_too_long');
  });

  it('keep markup as plain text', () => {
    expect(CreateList.parse({ name: '<img src=x onerror=alert(1)>' }).name).toBe('<img src=x onerror=alert(1)>');
  });

  it('are the same for categories as for lists', () => {
    expect(firstIssue(CreateCategory.safeParse({ name: ' ' }))).toBe('name_required');
  });
});

describe('what the page sends is strict', () => {
  it('refuses a field the contract does not name', () => {
    const result = CreateList.safeParse({ name: 'Milk', extra: 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.code).toBe('unrecognized_keys');
  });

  it('allows an item with only a name', () => {
    expect(CreateItem.safeParse({ name: 'Eggs' }).success).toBe(true);
  });

  it('allows an item with a note and a category, or a null category', () => {
    expect(CreateItem.safeParse({ name: 'Eggs', note: 'free range', categoryId: UUID }).success).toBe(true);
    expect(CreateItem.safeParse({ name: 'Eggs', categoryId: null }).success).toBe(true);
  });

  it('refuses a category id that is not a uuid', () => {
    expect(CreateItem.safeParse({ name: 'Eggs', categoryId: 'dairy' }).success).toBe(false);
  });

  it('allows a note of 200 characters and refuses 201 as note_too_long', () => {
    expect(CreateItem.safeParse({ name: 'Eggs', note: 'n'.repeat(LIMITS.noteMax) }).success).toBe(true);
    expect(firstIssue(CreateItem.safeParse({ name: 'Eggs', note: 'n'.repeat(LIMITS.noteMax + 1) }))).toBe('note_too_long');
  });
});

describe('changing an item', () => {
  it.each([[{ name: 'Eggs' }], [{ done: true }], [{ note: '' }], [{ categoryId: null }], [{ name: 'Eggs', done: false }]])(
    'accepts %j',
    (body) => {
      expect(ChangeItem.safeParse(body).success).toBe(true);
    },
  );

  it('refuses an empty change as invalid_body', () => {
    expect(firstIssue(ChangeItem.safeParse({}))).toBe('invalid_body');
  });

  it('refuses a wrong type and an unknown field', () => {
    expect(ChangeItem.safeParse({ done: 'yes' }).success).toBe(false);
    expect(ChangeItem.safeParse({ id: UUID, done: true }).success).toBe(false);
  });
});

describe('reordering', () => {
  it('takes a category (or null) and a list of ids', () => {
    expect(Reorder.safeParse({ categoryId: null, itemIds: [UUID, OTHER_UUID] }).success).toBe(true);
    expect(Reorder.safeParse({ categoryId: UUID, itemIds: [] }).success).toBe(true);
  });

  it('allows as many ids as a list may hold and refuses one more', () => {
    const many = (n: number) => Array.from({ length: n }, () => UUID);
    expect(Reorder.safeParse({ categoryId: null, itemIds: many(LIMITS.itemsPerList) }).success).toBe(true);
    expect(Reorder.safeParse({ categoryId: null, itemIds: many(LIMITS.itemsPerList + 1) }).success).toBe(false);
  });

  it('refuses an id that is not a uuid, and a missing category field', () => {
    expect(Reorder.safeParse({ categoryId: null, itemIds: ['one'] }).success).toBe(false);
    expect(Reorder.safeParse({ itemIds: [] }).success).toBe(false);
  });
});

describe('what the server sends', () => {
  const item = { id: UUID, categoryId: null, name: 'Eggs', note: '', done: false };

  it('lists have a 22-character url-safe id and a positive version', () => {
    expect(List.safeParse({ id: ID, name: 'Milk', version: 1 }).success).toBe(true);
    expect(List.safeParse({ id: 'A'.repeat(21), name: 'Milk', version: 1 }).success).toBe(false);
    expect(List.safeParse({ id: `${'A'.repeat(21)}/`, name: 'Milk', version: 1 }).success).toBe(false);
    expect(List.safeParse({ id: ID, name: 'Milk', version: 0 }).success).toBe(false);
  });

  it('a view holds its list, categories and items', () => {
    const view = { list: { id: ID, name: 'Milk', version: 3 }, categories: [{ id: OTHER_UUID, name: 'Dairy' }], items: [item] };
    expect(ListView.safeParse(view).success).toBe(true);
    expect(ListView.safeParse({ ...view, extra: true }).success).toBe(false);
  });

  it('an item has all five fields and no more', () => {
    expect(Item.safeParse(item).success).toBe(true);
    expect(Item.safeParse({ ...item, done: 1 }).success).toBe(false);
    expect(Item.safeParse({ ...item, position: 1024 }).success).toBe(false);
  });
});

describe('errors', () => {
  it('have a status for every code, and no status for anything else', () => {
    expect(Object.keys(STATUS).sort()).toEqual([...ERROR_CODES].sort());
    for (const status of Object.values(STATUS)) expect(status).toBeGreaterThanOrEqual(400);
  });

  it('are answered in one shape', () => {
    expect(ErrorBody.safeParse({ error: { code: 'not_found', message: 'Not found.' } }).success).toBe(true);
    expect(ErrorBody.safeParse({ error: { code: 'name_required', message: 'x', fields: { name: 'name_required' } } }).success).toBe(true);
  });

  it('refuse a code the contract does not have, and an extra field', () => {
    expect(ErrorBody.safeParse({ error: { code: 'teapot', message: 'x' } }).success).toBe(false);
    expect(ErrorBody.safeParse({ error: { code: 'not_found', message: 'x' }, stack: 'x' }).success).toBe(false);
  });
});

describe('limits and helpers', () => {
  it('keep the numbers the spec names', () => {
    expect(LIMITS).toEqual({ nameMax: 80, noteMax: 200, itemsPerList: 200, categoriesPerList: 20, bodyBytes: 4096, orderBodyBytes: 8192, keepDays: 30 });
    expect(API).toBe('/api/v1');
  });

  it('let the largest valid reorder through its own body limit, which is more than the usual one', () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    const biggest = JSON.stringify({ categoryId: id, itemIds: Array.from({ length: LIMITS.itemsPerList }, () => id) });
    expect(Reorder.safeParse(JSON.parse(biggest)).success).toBe(true);
    const bytes = biggest.length; // every character is ASCII, so characters are bytes
    expect(bytes).toBeGreaterThan(LIMITS.bodyBytes);
    expect(bytes).toBeLessThanOrEqual(LIMITS.orderBodyBytes);
  });

  it('clean trims and normalizes, and textLength counts code points', () => {
    expect(clean('  a\u0301 ')).toBe('\u00e1');
    expect(textLength('a😀b')).toBe(3);
  });
});
