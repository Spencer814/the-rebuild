import { STATUS, type ErrorBody, type ErrorCode } from '@rebuild/pantry-contract';

const MESSAGES: Record<ErrorCode, string> = {
  name_required: 'Enter a name.',
  name_too_long: 'That name is too long.',
  note_too_long: 'That note is too long.',
  unknown_field: 'The request had a field this API does not accept.',
  invalid_body: 'The request could not be read.',
  not_found: 'Not found.',
  list_full: 'This list is full.',
  too_many_categories: 'This list has the most categories it can hold.',
  name_taken: 'A category with that name already exists.',
  order_mismatch: 'The order did not match the items now on the list.',
  rate_limited: 'Too many requests. Wait a moment and try again.',
  daily_cap: 'Pantry has reached its limit for today. Reading still works; try again after midnight UTC.',
  too_large: 'The request is too large.',
  server_error: 'Something went wrong on our side. Try again in a moment.',
};

/** A fault with a code from the contract. Nothing else is ever sent to the page. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly fields: Record<string, ErrorCode> | undefined;
  readonly retryAfter: number | undefined;
  constructor(code: ErrorCode, opts: { fields?: Record<string, ErrorCode>; retryAfter?: number } = {}) {
    super(code);
    this.code = code;
    this.fields = opts.fields;
    this.retryAfter = opts.retryAfter;
  }
  get status(): number {
    return STATUS[this.code];
  }
  body(): ErrorBody {
    const error: ErrorBody['error'] = { code: this.code, message: MESSAGES[this.code] };
    if (this.fields) error.fields = this.fields;
    return { error };
  }
}
