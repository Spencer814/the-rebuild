import { API, ChangeItem, CreateCategory, CreateItem, CreateList, LIMITS, RenameCategory, RenameList, Reorder } from '@rebuild/pantry-contract';
import { CAPS } from './caps';
import type { Deps, Env, LogLine } from './env';
import { ApiError } from './errors';
import { readBody } from './parse';
import * as store from './store';

type Kind = 'create' | 'change' | 'read';

interface Answer {
  status: number;
  body?: unknown;
  /** The list's version after a change, sent as the ETag. */
  version?: number;
}

type Handler = (c: store.Ctx, request: Request, p: string[]) => Promise<Answer>;

interface Route {
  method: string;
  /** For the log: "GET /lists/:list/items/:item". */
  label: string;
  pattern: RegExp;
  kind: Kind;
  run: Handler;
}

const PARAMS: Record<string, string> = {
  ':list': '([A-Za-z0-9_-]{22})',
  ':item': '([0-9a-fA-F-]{36})',
  ':category': '([0-9a-fA-F-]{36})',
};
const route = (method: string, template: string, kind: Kind, run: Handler): Route => ({
  method,
  label: `${method} ${template}`,
  pattern: new RegExp(`^${API}${template.replace(/:(list|item|category)/g, (m) => PARAMS[m]!)}$`),
  kind,
  run,
});

export const ROUTES: Route[] = [
  route('POST', '/lists', 'create', async (c, r) => {
    const { name } = await readBody(r, CreateList);
    const made = await store.createList(c, name);
    return { status: 201, body: made.value, version: made.version };
  }),
  route('GET', '/lists/:list', 'read', async (c, _r, [id]) => ({ status: 200, body: await store.readList(c, id!) })),
  route('PATCH', '/lists/:list', 'change', async (c, r, [id]) => {
    const { name } = await readBody(r, RenameList);
    const out = await store.renameList(c, id!, name);
    return { status: 200, body: out.value, version: out.version };
  }),
  route('DELETE', '/lists/:list', 'change', async (c, _r, [id]) => {
    await store.deleteList(c, id!);
    return { status: 204 };
  }),
  route('POST', '/lists/:list/items', 'change', async (c, r, [id]) => {
    const input = await readBody(r, CreateItem);
    const out = await store.createItem(c, id!, input);
    return { status: 201, body: out.value, version: out.version };
  }),
  route('PATCH', '/lists/:list/items/:item', 'change', async (c, r, [id, item]) => {
    const input = await readBody(r, ChangeItem);
    const out = await store.changeItem(c, id!, item!, input);
    return { status: 200, body: out.value, version: out.version };
  }),
  route('DELETE', '/lists/:list/items/:item', 'change', async (c, _r, [id, item]) => ({
    status: 204,
    version: await store.deleteItem(c, id!, item!),
  })),
  route('PUT', '/lists/:list/order', 'change', async (c, r, [id]) => {
    const input = await readBody(r, Reorder, LIMITS.orderBodyBytes);
    const out = await store.reorder(c, id!, input.categoryId, input.itemIds);
    return { status: 200, body: { items: out.value }, version: out.version };
  }),
  route('POST', '/lists/:list/remove-ticked', 'change', async (c, _r, [id]) => {
    const out = await store.removeTicked(c, id!);
    return { status: 200, body: { removed: out.value }, version: out.version };
  }),
  route('POST', '/lists/:list/categories', 'change', async (c, r, [id]) => {
    const { name } = await readBody(r, CreateCategory);
    const out = await store.createCategory(c, id!, name);
    return { status: 201, body: out.value, version: out.version };
  }),
  route('PATCH', '/lists/:list/categories/:category', 'change', async (c, r, [id, cat]) => {
    const { name } = await readBody(r, RenameCategory);
    const out = await store.renameCategory(c, id!, cat!, name);
    return { status: 200, body: out.value, version: out.version };
  }),
  route('DELETE', '/lists/:list/categories/:category', 'change', async (c, _r, [id, cat]) => ({
    status: 204,
    version: await store.deleteCategory(c, id!, cat!),
  })),
];

const LIMITERS = { create: 'NEW_LIST_LIMIT', change: 'CHANGE_LIMIT', read: 'READ_LIMIT' } as const satisfies Record<Kind, keyof Env>;

/** Headers on every API answer. */
export function baseHeaders(): Headers {
  return new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Strict-Transport-Security': 'max-age=31536000',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
}

function errorResponse(e: ApiError): Response {
  const headers = baseHeaders();
  if (e.retryAfter !== undefined) headers.set('Retry-After', String(e.retryAfter));
  return new Response(JSON.stringify(e.body()), { status: e.status, headers });
}

/** The one entry point: every API call goes through here, in a test as in the Worker. */
export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  let route = 'unmatched';
  let response: Response;
  let errorType: string | undefined;
  let code: string | undefined;
  try {
    const url = new URL(request.url);
    let matched: { r: Route; p: string[] } | undefined;
    for (const r of ROUTES) {
      if (r.method !== request.method) continue;
      const m = r.pattern.exec(url.pathname);
      if (m) {
        matched = { r, p: m.slice(1) };
        break;
      }
    }
    if (!matched) throw new ApiError('not_found');
    route = matched.r.label;

    const limiter = env[LIMITERS[matched.r.kind]];
    if (limiter) {
      const key = request.headers.get('cf-connecting-ip') ?? 'none';
      const { success } = await limiter.limit({ key });
      if (!success) throw new ApiError('rate_limited', { retryAfter: CAPS.ratePeriod });
    }

    const out = await matched.r.run(store.makeCtx(env.DB, deps), request, matched.p);
    response = answer(request, matched.r, out);
  } catch (e) {
    if (e instanceof ApiError) {
      code = e.code;
      response = errorResponse(e);
    } else {
      // Only the class name is kept: a message could hold a list id or the visitor's text.
      errorType = e instanceof Error ? e.name : typeof e;
      code = 'server_error';
      response = errorResponse(new ApiError('server_error'));
    }
  }
  const line: LogLine = { route, status: response.status };
  if (code !== undefined) line.code = code;
  if (errorType !== undefined) line.errorType = errorType;
  deps.log(line);
  return response;
}

function answer(request: Request, r: Route, out: Answer): Response {
  const headers = baseHeaders();
  if (out.version !== undefined) headers.set('ETag', `"${out.version}"`);
  if (out.status === 204) {
    headers.delete('Content-Type');
    return new Response(null, { status: 204, headers });
  }
  if (r.kind === 'read' && out.body && typeof out.body === 'object' && 'list' in out.body) {
    const tag = `"${(out.body as { list: { version: number } }).list.version}"`;
    headers.set('ETag', tag);
    const given = request.headers.get('if-none-match');
    if (given && given.split(',').some((g) => g.trim().replace(/^W\//, '') === tag)) {
      headers.delete('Content-Type');
      return new Response(null, { status: 304, headers });
    }
  }
  return new Response(JSON.stringify(out.body), { status: out.status, headers });
}
