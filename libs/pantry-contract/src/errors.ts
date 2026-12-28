import { z } from 'zod';

/** Every code the API can answer with. The page words each one; nothing else is ever sent. */
export const ERROR_CODES = [
  'name_required',
  'name_too_long',
  'note_too_long',
  'unknown_field',
  'invalid_body',
  'not_found',
  'list_full',
  'too_many_categories',
  'name_taken',
  'order_mismatch',
  'rate_limited',
  'daily_cap',
  'too_large',
  'server_error',
] as const;

export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ErrorBody = z.strictObject({
  error: z.strictObject({
    code: ErrorCode,
    /** A plain sentence in English, safe to show. */
    message: z.string(),
    /** Field name to code, when the fault is in particular fields. */
    fields: z.record(z.string(), ErrorCode).optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/** The status each code is sent with. */
export const STATUS: Record<ErrorCode, number> = {
  name_required: 400,
  name_too_long: 400,
  note_too_long: 400,
  unknown_field: 400,
  invalid_body: 400,
  not_found: 404,
  list_full: 409,
  too_many_categories: 409,
  name_taken: 409,
  order_mismatch: 409,
  rate_limited: 429,
  daily_cap: 429,
  too_large: 413,
  server_error: 500,
};
