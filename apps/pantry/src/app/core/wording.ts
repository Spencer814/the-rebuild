import { LIMITS, type ErrorCode } from '@rebuild/pantry-contract';

/** A failure the page can meet: the API's own codes, plus two that never reach the server. */
export type FailureCode = ErrorCode | 'offline' | 'unexpected';

/** What went wrong, in words. Every code has its own sentence; the server's message is never shown. */
const ERROR_TEXT: Record<FailureCode, string> = {
  name_required: 'Type a name.',
  name_too_long: `Use ${LIMITS.nameMax} characters or fewer for the name.`,
  note_too_long: `Use ${LIMITS.noteMax} characters or fewer for the note.`,
  unknown_field: 'That change could not be saved. Reload the page and try again.',
  invalid_body: 'That change could not be saved. Reload the page and try again.',
  not_found: 'That is no longer on the list. It may have been deleted on another device.',
  list_full: `This list is full. A list holds up to ${LIMITS.itemsPerList} items. Remove some to add more.`,
  too_many_categories: `A list holds up to ${LIMITS.categoriesPerList} categories. Delete one to add another.`,
  name_taken: 'This list already has a category with that name.',
  order_mismatch: 'The list changed somewhere else. It has been reloaded; try the move again.',
  rate_limited: 'Too many changes at once. Wait a moment, then try again.',
  daily_cap: 'Pantry has reached its limit for new changes today. You can still read your list. Try again tomorrow.',
  too_large: 'That is too much text to save at once.',
  server_error: 'Something went wrong on our side. Try again in a moment.',
  offline: 'No connection. Your change was not saved.',
  unexpected: 'Something went wrong and your change was not saved. Try again.',
};

/** The field a failure is about, or null when it is not about what was typed (no connection, a limit). */
export function fieldAtFault(code: FailureCode | undefined): 'name' | 'note' | null {
  if (code === 'note_too_long') return 'note';
  return code === 'name_required' || code === 'name_too_long' || code === 'name_taken' ? 'name' : null;
}

export function errorText(code: FailureCode): string {
  return ERROR_TEXT[code];
}

/** "Wait 30 seconds, then try again." for an answer that says how long to wait. */
export function waitText(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return 'Wait a moment, then try again.';
  if (seconds < 90) return `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}, then try again.`;
  const minutes = Math.ceil(seconds / 60);
  return `Wait about ${minutes} minutes, then try again.`;
}

export const NO_CATEGORY = 'No category';

/** Sentences for the status line. One per result, so a screen reader hears what changed. */
export const said = {
  added: (name: string, category: string | null) => `${name} added to ${category ?? NO_CATEGORY}.`,
  renamed: (from: string, to: string) => `${from} renamed to ${to}.`,
  noteSaved: (name: string) => `Note saved for ${name}.`,
  ticked: (name: string) => `${name} ticked.`,
  unticked: (name: string) => `${name} unticked.`,
  moved: (name: string, direction: 'up' | 'down', place: number, of: number) =>
    `${name} moved ${direction}, now ${place} of ${of}.`,
  movedTo: (name: string, category: string | null) => `${name} moved to ${category ?? NO_CATEGORY}.`,
  deleted: (name: string) => `${name} deleted.`,
  removedTicked: (count: number) =>
    count === 0 ? 'No ticked items to remove.' : `${count} ticked ${count === 1 ? 'item' : 'items'} removed.`,
  listRenamed: (name: string) => `List renamed to ${name}.`,
  categoryAdded: (name: string) => `Category ${name} added.`,
  categoryRenamed: (from: string, to: string) => `Category ${from} renamed to ${to}.`,
  categoryDeleted: (name: string) => `Category ${name} deleted. Its items are now in ${NO_CATEGORY}.`,
  linkCopied: () => 'Link copied.',
  linkNotCopied: () => 'The link could not be copied. Copy it from the address bar.',
  updated: () => 'List updated with changes made somewhere else.',
  notSaved: (what: string, why: string) => `${what} was not saved. ${why}`,
};
