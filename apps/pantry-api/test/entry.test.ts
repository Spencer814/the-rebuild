import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('the Worker entry', () => {
  it('serves the API through its real fetch handler', async () => {
    const res = await exports.default.fetch(
      new Request('https://pantry.test/api/v1/lists', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Through the entry' }),
      }),
    );
    expect(res.status).toBe(201);
    const list = (await res.json()) as { id: string; name: string };
    const again = await exports.default.fetch(new Request(`https://pantry.test/api/v1/lists/${list.id}`));
    expect(again.status).toBe(200);
  });
});
