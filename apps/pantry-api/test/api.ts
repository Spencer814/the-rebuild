/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the contract's schemas where it matters */
import { env } from 'cloudflare:workers';
import { realDeps, type Deps, type Env } from '../src/env';
import { handle } from '../src/router';

export interface Reply {
  status: number;
  headers: Headers;
  json: any;
}

/** One call to the API, by method and address. Every test goes through this, so every call goes through the real router. */
export type Api = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Reply>;

export interface Clock {
  ms: number;
}

/** A clock that tests move by hand. */
export function clockAt(iso = '2026-12-23T12:00:00Z'): Clock {
  return { ms: Date.parse(iso) };
}

export function depsWith(clock: Clock, extra: Partial<Deps> = {}): Deps {
  return { ...realDeps, now: () => clock.ms, ...extra };
}

export function realApi(deps: Deps = realDeps, over: Partial<Env> = {}): Api {
  return async (method, path, body, headers = {}) => {
    const h = new Headers(headers);
    const init: RequestInit = { method, headers: h };
    if (body !== undefined) {
      if (!h.has('content-type')) h.set('content-type', 'application/json');
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await handle(new Request(`https://pantry.test${path}`, init), { DB: env.DB, ...over }, deps);
    const text = await res.text();
    let json: any;
    try {
      json = text === '' ? null : JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, json };
  };
}
