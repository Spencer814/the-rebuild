/* eslint-disable @typescript-eslint/no-explicit-any -- these stand-ins reshape replies on purpose */
import type { Api, Reply } from './api';

/*
 * Six small stand-ins, one per old fault, written for these tests. Each wraps the real API and breaks one rule the way the
 * old code broke it. The item suite must fail on each, on the named case, or the suite could not tell the fault from health.
 */

export interface StandIn {
  fault: string;
  case: string;
  wrap: (inner: Api) => Api;
}

const ITEM = /^(.*)\/items\/([^/]+)$/;
const reply = (status: number, json: unknown = null): Reply => ({ status, headers: new Headers(), json });

export const STAND_INS: StandIn[] = [
  {
    // A2: a rename compares where it should assign, so nothing changes, and answers success.
    fault: 'A2 rename does nothing but answers success',
    case: 'renameItem',
    wrap: (inner) => async (method, path, body, headers) => {
      const m = ITEM.exec(path);
      if (method === 'PATCH' && m && body && typeof body === 'object' && 'name' in body) {
        const list = await inner('GET', m[1]!);
        return reply(200, list.json.items.find((i: any) => i.id === m[2]));
      }
      return inner(method, path, body, headers);
    },
  },
  {
    // A3: delete treats the id as a position in the list as it was first seen.
    fault: 'A3 delete goes by position',
    case: 'deleteById',
    wrap: (inner) => {
      const seen = new Map<string, string[]>();
      return async (method, path, body, headers) => {
        const m = ITEM.exec(path);
        if (method === 'DELETE' && m) {
          const live: string[] = (await inner('GET', m[1]!)).json.items.map((i: any) => i.id);
          const first = seen.get(m[1]!) ?? live;
          seen.set(m[1]!, first);
          const target = live[first.indexOf(m[2]!)] ?? m[2]!;
          return inner('DELETE', `${m[1]}/items/${target}`);
        }
        return inner(method, path, body, headers);
      };
    },
  },
  {
    // A8: an unknown id on update or delete answers success.
    fault: 'A8 unknown id answers success',
    case: 'unknownIds',
    wrap: (inner) => async (method, path, body, headers) => {
      const res = await inner(method, path, body, headers);
      if (res.status === 404 && ITEM.test(path) && (method === 'PATCH' || method === 'DELETE')) {
        return method === 'DELETE' ? reply(204) : reply(200, {});
      }
      return res;
    },
  },
  {
    // A7: add checks only that a body exists, so a missing name is stored.
    fault: 'A7 add stores a missing name',
    case: 'badNames',
    wrap: (inner) => async (method, path, body, headers) => {
      const res = await inner(method, path, body, headers);
      if (method === 'POST' && path.endsWith('/items') && res.status === 400) return inner(method, path, { name: 'untitled' }, headers);
      return res;
    },
  },
  {
    // N2: the delete route is declared without its slash, so the address the contract names reaches no handler.
    fault: 'N2 delete address reaches no handler',
    case: 'contractAddresses',
    wrap: (inner) => async (method, path, body, headers) => {
      if (method === 'DELETE' && ITEM.test(path)) return reply(404, { error: { code: 'not_found', message: 'Not found.' } });
      return inner(method, path, body, headers);
    },
  },
  {
    // S2: typed text is treated as HTML and the tags are dropped.
    fault: 'S2 markup is stripped from names',
    case: 'markupIsText',
    wrap: (inner) => async (method, path, body, headers) => {
      const strip = (s: unknown) => (typeof s === 'string' ? s.replace(/<[^>]*>/g, '') : s);
      if ((method === 'POST' || method === 'PATCH') && body && typeof body === 'object') {
        const b = body as Record<string, unknown>;
        return inner(method, path, { ...b, ...(b.name !== undefined ? { name: strip(b.name) } : {}), ...(b.note !== undefined ? { note: strip(b.note) } : {}) }, headers);
      }
      return inner(method, path, body, headers);
    },
  },
];
