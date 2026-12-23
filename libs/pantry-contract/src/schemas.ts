import { z } from 'zod';
import { LIMITS, clean, textLength } from './limits';

/** A name: cleaned, then 1 to 80 code points. Issues carry the contract's own codes as their message. */
const Name = z
  .string({ error: 'name_required' })
  .transform(clean)
  .refine((s) => textLength(s) >= 1, { error: 'name_required' })
  .refine((s) => textLength(s) <= LIMITS.nameMax, { error: 'name_too_long' });

const Note = z
  .string({ error: 'invalid_body' })
  .transform(clean)
  .refine((s) => textLength(s) <= LIMITS.noteMax, { error: 'note_too_long' });

/** Ids are opaque text made by the server. The page never builds or changes one. */
const ListId = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
const RowId = z.uuid();

// What the server sends.
export const List = z.strictObject({ id: ListId, name: z.string(), version: z.number().int().positive() });
export const Category = z.strictObject({ id: RowId, name: z.string() });
export const Item = z.strictObject({
  id: RowId,
  categoryId: RowId.nullable(),
  name: z.string(),
  note: z.string(),
  done: z.boolean(),
});
/** Categories in the order they were made; items in their saved order within each category. */
export const ListView = z.strictObject({ list: List, categories: z.array(Category), items: z.array(Item) });

// What the page sends. Unknown fields are refused (strict objects).
export const CreateList = z.strictObject({ name: Name });
export const RenameList = z.strictObject({ name: Name });
export const CreateItem = z.strictObject({ name: Name, note: Note.optional(), categoryId: RowId.nullable().optional() });
export const ChangeItem = z
  .strictObject({ name: Name, note: Note, done: z.boolean(), categoryId: RowId.nullable() })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { error: 'invalid_body' });
/** The complete new order of one category (null: the uncategorized items). It must be the same set of ids. */
export const Reorder = z.strictObject({ categoryId: RowId.nullable(), itemIds: z.array(RowId).max(LIMITS.itemsPerList) });
export const CreateCategory = z.strictObject({ name: Name });
export const RenameCategory = z.strictObject({ name: Name });

export const Reordered = z.strictObject({ items: z.array(Item) });
export const RemovedTicked = z.strictObject({ removed: z.number().int().nonnegative() });

export type List = z.infer<typeof List>;
export type Category = z.infer<typeof Category>;
export type Item = z.infer<typeof Item>;
export type ListView = z.infer<typeof ListView>;
export type CreateList = z.infer<typeof CreateList>;
export type CreateItem = z.infer<typeof CreateItem>;
export type ChangeItem = z.infer<typeof ChangeItem>;
export type Reorder = z.infer<typeof Reorder>;
