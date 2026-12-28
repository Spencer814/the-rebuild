import type { Routes } from '@angular/router';
// First: this has to run before any page builds a schema.
import './core/no-eval';
import { LIST_PATH } from './core/link';

/** Two pages. The list's id is in the fragment (`/l#<id>`), so the route itself has no parameter. */
export const PANTRY_ROUTES: Routes = [
  { path: '', pathMatch: 'full', title: 'Pantry: shared grocery lists', loadComponent: () => import('./pages/start.page').then((m) => m.StartPage) },
  { path: LIST_PATH.slice(1), title: 'Pantry', loadComponent: () => import('./pages/list.page').then((m) => m.ListPage) },
  { path: '**', redirectTo: '' },
];
