import { describe, expect, it } from 'vitest';
import { createApi, retryAfterFrom, versionFrom, type Fetch } from './api';

const LIST_ID = 'AbCdEfGhIjKlMnOpQrStUv';
const ITEM_ID = '3f2b8a1e-6c4d-4e5f-9a7b-1c2d3e4f5a6b';

interface Call {
  url: string;
  init: RequestInit | undefined;
}

/** An API whose `fetch` is a stand-in that records each call and answers with `answer`. */
function apiThat(answer: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn: Fetch = async (url, init) => {
    calls.push({ url, init });
    return answer();
  };
  return { api: createApi(fetchFn), calls };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

const item = { id: ITEM_ID, categoryId: null, name: 'Milk', note: '', done: false };

describe('createApi', () => {
  it('sends a new item as JSON to the list named in the address', async () => {
    const { api, calls } = apiThat(() => json(item, 201, { ETag: '"7"' }));
    const result = await api.addItem(LIST_ID, { name: 'Milk' });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/api/v1/lists/${LIST_ID}/items`);
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.body).toBe('{"name":"Milk"}');
    expect(result).toEqual({ ok: true, value: item, version: 7 });
  });

  it('keeps markup in a name as plain text, unchanged', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const { api } = apiThat(() => json({ ...item, name }, 201));
    const result = await api.addItem(LIST_ID, { name });
    expect(result.ok && result.value.name).toBe(name);
  });

  it('refuses an answer that is not in the contract shape', async () => {
    const { api } = apiThat(() => json({ ...item, extra: true }, 201));
    const result = await api.addItem(LIST_ID, { name: 'Milk' });
    expect(result).toEqual({ ok: false, failure: { code: 'unexpected', fields: {}, retryAfter: null } });
  });

  it('passes on the server\'s code and the fields it blames', async () => {
    const body = { error: { code: 'name_too_long', message: 'Too long', fields: { name: 'name_too_long' } } };
    const { api } = apiThat(() => json(body, 400));
    const result = await api.renameList(LIST_ID, 'x'.repeat(81));
    expect(result).toEqual({
      ok: false,
      failure: { code: 'name_too_long', fields: { name: 'name_too_long' }, retryAfter: null },
    });
  });

  it('reads how long to wait from a 429', async () => {
    const body = { error: { code: 'rate_limited', message: 'Slow down' } };
    const { api } = apiThat(() => json(body, 429, { 'Retry-After': '30' }));
    const result = await api.createList('Groceries');
    expect(result).toEqual({ ok: false, failure: { code: 'rate_limited', fields: {}, retryAfter: 30 } });
  });

  it('calls a 404 with no readable body "not found"', async () => {
    const { api } = apiThat(() => new Response('gone', { status: 404 }));
    const result = await api.getList(LIST_ID);
    expect(result).toEqual({ ok: false, failure: { code: 'not_found', fields: {}, retryAfter: null } });
  });

  it('reports "offline" when the request never gets an answer', async () => {
    const api = createApi(async () => {
      throw new TypeError('Failed to fetch');
    });
    const result = await api.deleteItem(LIST_ID, ITEM_ID);
    expect(result).toEqual({ ok: false, failure: { code: 'offline', fields: {}, retryAfter: null } });
  });

  it('asks only for changes when it already has a version, and accepts "unchanged"', async () => {
    const { api, calls } = apiThat(() => new Response(null, { status: 304 }));
    const result = await api.getList(LIST_ID, 12);
    expect(new Headers(calls[0]?.init?.headers).get('If-None-Match')).toBe('"12"');
    expect(result).toEqual({ ok: true, unchanged: true });
  });

  it('treats a 204 as done and reads the new version', async () => {
    const { api, calls } = apiThat(() => new Response(null, { status: 204, headers: { ETag: '"9"' } }));
    const result = await api.deleteItem(LIST_ID, ITEM_ID);
    expect(calls[0]?.url).toBe(`/api/v1/lists/${LIST_ID}/items/${ITEM_ID}`);
    expect(calls[0]?.init?.method).toBe('DELETE');
    expect(result).toEqual({ ok: true, value: null, version: 9 });
  });
});

describe('versionFrom', () => {
  it('reads strong and weak tags, and nothing else', () => {
    expect(versionFrom('"12"')).toBe(12);
    expect(versionFrom('W/"12"')).toBe(12);
    expect(versionFrom('12')).toBeNull();
    expect(versionFrom('"abc"')).toBeNull();
    expect(versionFrom(null)).toBeNull();
  });
});

describe('retryAfterFrom', () => {
  it('reads whole seconds only', () => {
    expect(retryAfterFrom('30')).toBe(30);
    expect(retryAfterFrom(' 5 ')).toBe(5);
    expect(retryAfterFrom('Wed, 23 Dec 2026 22:00:00 GMT')).toBeNull();
    expect(retryAfterFrom(null)).toBeNull();
  });
});
