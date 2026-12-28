import { API, ErrorBody, LIMITS } from '@rebuild/pantry-contract';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { handle } from '../src/router';
import { clockAt, depsWith, realApi } from './api';
import { mkList } from './cases';

/** A body of `pieces` pieces of `size` bytes each, sent with no Content-Length. `pulled` counts the pieces read from it. */
function streamOf(pieces: number, size: number): { body: ReadableStream<Uint8Array>; pulled: () => number } {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent === pieces) return controller.close();
        sent += 1;
        controller.enqueue(new Uint8Array(size).fill(32)); // spaces
      },
    },
    { highWaterMark: 0 },
  );
  return { body, pulled: () => sent };
}

async function post(path: string, body: ReadableStream<Uint8Array>) {
  const request = new Request(`https://pantry.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    duplex: 'half',
  } as RequestInit);
  expect(request.headers.get('content-length')).toBeNull();
  return handle(request, { DB: env.DB }, depsWith(clockAt()));
}

describe('a body sent without a length', () => {
  it('is refused as too_large in pieces, and the Worker stops reading soon after the limit', async () => {
    const id = await mkList(realApi(depsWith(clockAt())));
    const { body, pulled } = streamOf(1000, 1024);
    const res = await post(`${API}/lists/${id}/items`, body);
    expect(res.status).toBe(413);
    expect(ErrorBody.parse(await res.json()).error.code).toBe('too_large');
    // 4 KB is four pieces of 1 KB; the fifth takes it over. A reader that holds the whole body would pull all 1000.
    expect(pulled()).toBeLessThan(10);
  });

  it('is read whole when it fits, however many pieces it comes in', async () => {
    const id = await mkList(realApi(depsWith(clockAt())));
    const text = JSON.stringify({ name: 'milk' });
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const b of bytes) controller.enqueue(new Uint8Array([b])); // one byte at a time
        controller.close();
      },
    });
    const res = await post(`${API}/lists/${id}/items`, body);
    expect(res.status).toBe(201);
  });

  it('allows exactly the limit and refuses one byte more', async () => {
    const id = await mkList(realApi(depsWith(clockAt())));
    const padded = (n: number) => new TextEncoder().encode(`{"name":"milk"}${' '.repeat(n - 15)}`);
    for (const [size, status] of [[LIMITS.bodyBytes, 201], [LIMITS.bodyBytes + 1, 413]] as const) {
      const bytes = padded(size);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.slice(0, 1500));
          controller.enqueue(bytes.slice(1500));
          controller.close();
        },
      });
      expect((await post(`${API}/lists/${id}/items`, body)).status).toBe(status);
    }
  });
});

describe('the order route, which carries up to 200 ids', () => {
  it('has a larger limit than the other routes: exactly its limit is read, one byte more is refused', async () => {
    const id = await mkList(realApi(depsWith(clockAt())));
    const api = (size: number) => {
      const text = `{"categoryId":null,"itemIds":[]}${' '.repeat(size - 32)}`;
      const request = new Request(`https://pantry.test${API}/lists/${id}/order`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: text,
      });
      return handle(request, { DB: env.DB }, depsWith(clockAt()));
    };
    expect(LIMITS.orderBodyBytes).toBeGreaterThan(LIMITS.bodyBytes);
    expect((await api(LIMITS.orderBodyBytes)).status).toBe(200);
    expect((await api(LIMITS.orderBodyBytes + 1)).status).toBe(413);
    // The usual limit still holds for the usual routes (see above), which the new limit does not touch.
    expect((await api(LIMITS.bodyBytes + 1)).status).toBe(200);
  });
});
