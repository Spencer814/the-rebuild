import { InjectionToken } from '@angular/core';
import { createApi, type PantryApi } from './api';
import type { Store } from './recent';

/** The API client. Tests replace it with a stand-in. */
export const PANTRY_API = new InjectionToken<PantryApi>('pantry api', {
  providedIn: 'root',
  factory: () => createApi((input, init) => fetch(input, init)),
});

/** A store that remembers nothing, for a browser where storage is switched off. */
const NO_STORE: Store = { getItem: () => null, setItem: () => undefined };

/** This browser's `localStorage`, or a store that forgets when the browser refuses access. */
export const LOCAL_STORE = new InjectionToken<Store>('local store', {
  providedIn: 'root',
  factory: () => {
    try {
      return globalThis.localStorage ?? NO_STORE;
    } catch {
      return NO_STORE;
    }
  },
});
