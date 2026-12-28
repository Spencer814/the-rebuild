import { API, ErrorBody } from '@rebuild/pantry-contract';
import { describe, expect, it } from 'vitest';
import type { LogLine } from '../src/env';
import { clockAt, depsWith, realApi } from './api';
import { mkList } from './cases';

function capture() {
  const lines: LogLine[] = [];
  return { lines, deps: depsWith(clockAt(), { log: (l) => lines.push(l) }) };
}

describe('our own log lines', () => {
  it('hold only the route pattern, the status, and on an error the code', async () => {
    const { lines, deps } = capture();
    const api = realApi(deps);
    const id = await mkList(api, 'MilkSecret');
    await api('POST', `${API}/lists/${id}/items`, { name: 'EggsSecret', note: 'NoteSecret' });
    await api('GET', `${API}/lists/${id}`);
    await api('GET', `${API}/lists/${'B'.repeat(22)}`);
    await api('GET', `${API}/nowhere/${id}`);
    expect(lines).toEqual([
      { route: 'POST /lists', status: 201 },
      { route: 'POST /lists/:list/items', status: 201 },
      { route: 'GET /lists/:list', status: 200 },
      { route: 'GET /lists/:list', status: 404, code: 'not_found' },
      { route: 'unmatched', status: 404, code: 'not_found' },
    ]);
    const text = JSON.stringify(lines);
    for (const secret of [id, 'MilkSecret', 'EggsSecret', 'NoteSecret']) expect(text).not.toContain(secret);
  });

  it('on a forced fault answer 500 in the normal shape and log the class name only, never the message', async () => {
    const { lines, deps } = capture();
    const id = 'C'.repeat(22);
    const broken = {
      prepare() {
        throw new TypeError(`database exploded on list ${id} while saving MilkSecret`);
      },
    } as unknown as D1Database;
    const api = realApi(deps, { DB: broken });
    const r = await api('GET', `${API}/lists/${id}`);
    expect(r.status).toBe(500);
    expect(ErrorBody.parse(r.json).error.code).toBe('server_error');
    expect(lines).toEqual([{ route: 'GET /lists/:list', status: 500, code: 'server_error', errorType: 'TypeError' }]);
    const text = JSON.stringify(lines);
    for (const secret of [id, 'MilkSecret', 'exploded']) expect(text).not.toContain(secret);
    expect(JSON.stringify(r.json)).not.toContain('exploded');
  });
});
