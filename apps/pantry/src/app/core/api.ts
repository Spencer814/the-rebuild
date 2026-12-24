import {
  API,
  Category,
  ErrorBody,
  Item,
  List,
  ListView,
  RemovedTicked,
  Reordered,
  type ChangeItem,
  type CreateItem,
  type ErrorCode,
  type Reorder,
} from '@rebuild/pantry-contract';
import type { z } from 'zod';
import type { FailureCode } from './wording';

/** Why a call failed, in a form the page can word and act on. */
export interface Failure {
  code: FailureCode;
  /** Field name to code, when the server blames particular fields. Empty otherwise. */
  fields: Record<string, ErrorCode>;
  /** Seconds to wait, from `Retry-After`; null when the answer did not say. */
  retryAfter: number | null;
}

export type Result<T> =
  | { ok: true; value: T; /** The list's version after this call, from `ETag`; null if absent. */ version: number | null }
  | { ok: false; failure: Failure };

/** A read that may answer "nothing changed since the version you have". */
export type ReadResult = Result<ListView> | { ok: true; unchanged: true };

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

function failure(code: FailureCode, fields: Record<string, ErrorCode> = {}, retryAfter: number | null = null): Failure {
  return { code, fields, retryAfter };
}

/** `"12"` or `W/"12"` gives 12. Anything else gives null. */
export function versionFrom(etag: string | null): number | null {
  const found = etag === null ? null : /^(?:W\/)?"(\d+)"$/.exec(etag.trim());
  return found?.[1] === undefined ? null : Number(found[1]);
}

/** `Retry-After` in whole seconds. The date form is not used by this API, so it gives null. */
export function retryAfterFrom(header: string | null): number | null {
  if (header === null || !/^\d+$/.test(header.trim())) return null;
  return Number(header.trim());
}

async function failureFrom(response: Response): Promise<Failure> {
  const retryAfter = retryAfterFrom(response.headers.get('Retry-After'));
  try {
    const body = ErrorBody.safeParse(await response.json());
    if (body.success) return failure(body.data.error.code, body.data.error.fields ?? {}, retryAfter);
  } catch {
    // Not JSON: fall through to the answer's status.
  }
  if (response.status === 404) return failure('not_found', {}, retryAfter);
  if (response.status === 429) return failure('rate_limited', {}, retryAfter);
  return failure('unexpected', {}, retryAfter);
}

/** Every call the page makes. Each answer is checked against the contract before the page sees it. */
export function createApi(fetchFn: Fetch) {
  async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response | Failure> {
    const init: RequestInit = { method, headers: { Accept: 'application/json', ...headers } };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { ...init.headers, 'Content-Type': 'application/json' };
    }
    try {
      return await fetchFn(`${API}${path}`, init);
    } catch {
      return failure('offline');
    }
  }

  async function read<S extends z.ZodType>(schema: S, response: Response | Failure): Promise<Result<z.infer<S>>> {
    if (!(response instanceof Response)) return { ok: false, failure: response };
    if (!response.ok) return { ok: false, failure: await failureFrom(response) };
    try {
      const parsed = schema.safeParse(await response.json());
      if (!parsed.success) return { ok: false, failure: failure('unexpected') };
      return { ok: true, value: parsed.data, version: versionFrom(response.headers.get('ETag')) };
    } catch {
      return { ok: false, failure: failure('unexpected') };
    }
  }

  /** For answers with no body (204). */
  async function done(response: Response | Failure): Promise<Result<null>> {
    if (!(response instanceof Response)) return { ok: false, failure: response };
    if (!response.ok) return { ok: false, failure: await failureFrom(response) };
    return { ok: true, value: null, version: versionFrom(response.headers.get('ETag')) };
  }

  const list = (id: string) => `/lists/${encodeURIComponent(id)}`;
  const item = (id: string, itemId: string) => `${list(id)}/items/${encodeURIComponent(itemId)}`;
  const category = (id: string, categoryId: string) => `${list(id)}/categories/${encodeURIComponent(categoryId)}`;

  return {
    createList: async (name: string) => read(List, await send('POST', '/lists', { name })),

    /** With `haveVersion`, the server may answer 304 and send nothing. */
    async getList(id: string, haveVersion: number | null = null): Promise<ReadResult> {
      const headers: Record<string, string> = haveVersion === null ? {} : { 'If-None-Match': `"${haveVersion}"` };
      const response = await send('GET', list(id), undefined, headers);
      if (response instanceof Response && response.status === 304) return { ok: true, unchanged: true };
      return read(ListView, response);
    },

    renameList: async (id: string, name: string) => read(List, await send('PATCH', list(id), { name })),
    deleteList: async (id: string) => done(await send('DELETE', list(id))),

    addItem: async (id: string, body: CreateItem) => read(Item, await send('POST', `${list(id)}/items`, body)),
    changeItem: async (id: string, itemId: string, body: ChangeItem) => read(Item, await send('PATCH', item(id, itemId), body)),
    deleteItem: async (id: string, itemId: string) => done(await send('DELETE', item(id, itemId))),
    reorder: async (id: string, body: Reorder) => read(Reordered, await send('PUT', `${list(id)}/order`, body)),
    removeTicked: async (id: string) => read(RemovedTicked, await send('POST', `${list(id)}/remove-ticked`)),

    addCategory: async (id: string, name: string) => read(Category, await send('POST', `${list(id)}/categories`, { name })),
    renameCategory: async (id: string, categoryId: string, name: string) =>
      read(Category, await send('PATCH', category(id, categoryId), { name })),
    deleteCategory: async (id: string, categoryId: string) => done(await send('DELETE', category(id, categoryId))),
  };
}

export type PantryApi = ReturnType<typeof createApi>;
