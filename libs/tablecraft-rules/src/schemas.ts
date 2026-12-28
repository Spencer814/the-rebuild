import { z } from 'zod';
import { isLogDate, MAX_LOG_ENTRIES, MAX_NOTE, type LogEntry } from './log';
import { isCents, type Cents } from './money';
import { MAX_ITEMS, MAX_PEOPLE } from './split';

// The shapes kept in the browser and read from a file. Anything that fails its schema is never
// shown: the page sets it aside and says so.

export const MAX_NAME = 40;
/** A loaded file larger than this is refused before it is read as JSON. */
export const MAX_FILE_BYTES = 1_000_000;

export const BILL_KEY = 'tablecraft.bill.v1';
export const LOG_KEY = 'tablecraft.log.v1';

const CentsSchema = z.custom<Cents>(isCents, { error: 'not_cents' });
const Id = z.string().min(1).max(64);
/** Text exactly as typed into a field. It is parsed by the rules each time, never trusted as a number. */
const Typed = z.string().max(40);

/** The earnings log. `today` is the device's local date, passed in so that tests can set it. */
export function logSchema(today: string) {
  const Entry: z.ZodType<LogEntry> = z.strictObject({
    id: Id,
    date: z.string().refine((date) => isLogDate(date, today), { error: 'bad_date' }),
    tips: CentsSchema,
    note: z.string().max(MAX_NOTE),
  });
  return z
    .strictObject({ version: z.literal(1), entries: z.array(Entry).max(MAX_LOG_ENTRIES) })
    .refine((log) => new Set(log.entries.map((entry) => entry.id)).size === log.entries.length, { error: 'duplicate_id' });
}
export type StoredLog = z.infer<ReturnType<typeof logSchema>>;

/** The split form as typed, so a reload keeps a half-filled bill. */
export const StoredBill = z.strictObject({
  version: z.literal(1),
  mode: z.enum(['even', 'items']),
  subtotal: Typed,
  peopleCount: z.number().int().min(1).max(MAX_PEOPLE),
  people: z.array(z.strictObject({ id: Id, name: z.string().max(MAX_NAME) })).max(MAX_PEOPLE),
  items: z
    .array(z.strictObject({ id: Id, name: z.string().max(MAX_NAME), price: Typed, sharedBy: z.array(Id).max(MAX_PEOPLE) }))
    .max(MAX_ITEMS),
  tax: z.strictObject({ kind: z.enum(['amount', 'percent']), text: Typed }),
  tip: z.strictObject({ kind: z.enum(['percent_before_tax', 'percent_after_tax', 'amount']), text: Typed }),
});
export type StoredBill = z.infer<typeof StoredBill>;
