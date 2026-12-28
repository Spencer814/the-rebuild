import { ERROR_CODES, LIMITS, type ErrorCode } from '@rebuild/pantry-contract';
import type { z } from 'zod';
import { ApiError } from './errors';

const CODES: ReadonlySet<string> = new Set(ERROR_CODES);

function asCode(message: string): ErrorCode | undefined {
  return CODES.has(message) ? (message as ErrorCode) : undefined;
}

/**
 * The body's bytes, or undefined once it passes `max`. It reads the stream piece by piece and stops at the first
 * piece that takes it over, so a body sent without a length (or with a false one) is never held whole.
 */
async function readAtMost(request: Request, max: number): Promise<Uint8Array | undefined> {
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const pieces: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    pieces.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const piece of pieces) {
    bytes.set(piece, at);
    at += piece.byteLength;
  }
  return bytes;
}

/** Reads a JSON body of at most `maxBytes` bytes (`LIMITS.bodyBytes` unless a route needs more) and checks it against `schema`. */
export async function readBody<S extends z.ZodType>(request: Request, schema: S, maxBytes: number = LIMITS.bodyBytes): Promise<z.output<S>> {
  const type = request.headers.get('content-type') ?? '';
  // A page on another site can send text/plain without asking first; JSON needs a preflight, which this API never grants.
  if (!/^application\/json\s*(;|$)/i.test(type)) throw new ApiError('invalid_body');
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > maxBytes) throw new ApiError('too_large');
  const bytes = await readAtMost(request, maxBytes);
  if (bytes === undefined) throw new ApiError('too_large');
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ApiError('invalid_body');
  }
  const result = schema.safeParse(json);
  if (result.success) return result.data;

  const fields: Record<string, ErrorCode> = {};
  let first: ErrorCode | undefined;
  for (const issue of result.error.issues) {
    let code: ErrorCode;
    if (issue.code === 'unrecognized_keys') code = 'unknown_field';
    else code = asCode(issue.message) ?? 'invalid_body';
    first ??= code;
    const key = issue.path[0];
    if (typeof key === 'string') fields[key] ??= code;
    else if (issue.code === 'unrecognized_keys') for (const k of issue.keys) fields[k] ??= code;
  }
  throw new ApiError(first ?? 'invalid_body', Object.keys(fields).length > 0 ? { fields } : {});
}
