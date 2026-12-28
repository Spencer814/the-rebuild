/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the contract's schemas where it matters */
import { API, ErrorBody, Item, List, ListView, LIMITS } from '@rebuild/pantry-contract';
import { expect } from 'vitest';
import type { Api } from './api';

export const U = '3f9c1c0e-5b7a-4b8e-9d2a-0a1b2c3d4e5f'; // a well-formed id nobody owns

export async function mkList(api: Api, name = 'Groceries'): Promise<string> {
  const r = await api('POST', `${API}/lists`, { name });
  expect(r.status).toBe(201);
  return List.parse(r.json).id;
}

export async function add(api: Api, list: string, name: string, extra: Record<string, unknown> = {}) {
  const r = await api('POST', `${API}/lists/${list}/items`, { name, ...extra });
  expect(r.status).toBe(201);
  return Item.parse(r.json);
}

export async function view(api: Api, list: string) {
  const r = await api('GET', `${API}/lists/${list}`);
  expect(r.status).toBe(200);
  return ListView.parse(r.json);
}

async function mkCategory(api: Api, list: string, name: string): Promise<string> {
  const r = await api('POST', `${API}/lists/${list}/categories`, { name });
  expect(r.status).toBe(201);
  return r.json.id as string;
}

const names = (v: { items: { name: string }[] }) => v.items.map((i) => i.name);

function expectError(r: { status: number; json: any }, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(ErrorBody.parse(r.json).error.code).toBe(code);
}

/** The item rules, one function each. The same functions run on the real API and on each faulty stand-in. */
export const CASES: Record<string, (api: Api) => Promise<void>> = {
  async createList(api) {
    const r = await api('POST', `${API}/lists`, { name: '  Weekend  ' });
    expect(r.status).toBe(201);
    const list = List.parse(r.json);
    expect(list.name).toBe('Weekend');
    expect(list.version).toBe(1);
    expect(r.headers.get('etag')).toBe('"1"');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r.headers.get('strict-transport-security')).toMatch(/max-age=/);
  },

  // A2: a rename must be stored, and each change moves the version.
  async renameList(api) {
    const id = await mkList(api);
    const r = await api('PATCH', `${API}/lists/${id}`, { name: 'Costco' });
    expect(r.status).toBe(200);
    expect(r.headers.get('etag')).toBe('"2"');
    const v = await view(api, id);
    expect(v.list.name).toBe('Costco');
    expect(v.list.version).toBe(2);
  },
  async renameItem(api) {
    const id = await mkList(api);
    const item = await add(api, id, 'milk');
    const r = await api('PATCH', `${API}/lists/${id}/items/${item.id}`, { name: 'oat milk', note: '2 cartons', done: true });
    expect(r.status).toBe(200);
    expect(Item.parse(r.json)).toMatchObject({ name: 'oat milk', note: '2 cartons', done: true });
    const v = await view(api, id);
    expect(v.items).toHaveLength(1);
    expect(v.items[0]).toMatchObject({ id: item.id, name: 'oat milk', note: '2 cartons', done: true });
  },

  // A3: deleting goes by id, never by position.
  async deleteById(api) {
    const id = await mkList(api);
    const a = await add(api, id, 'a');
    const b = await add(api, id, 'b');
    await add(api, id, 'c');
    expect((await api('DELETE', `${API}/lists/${id}/items/${a.id}`)).status).toBe(204);
    expect((await api('DELETE', `${API}/lists/${id}/items/${b.id}`)).status).toBe(204);
    expect(names(await view(api, id))).toEqual(['c']);
  },

  // A8: an unknown id, or another list's id, is a 404 and changes nothing.
  async unknownIds(api) {
    const one = await mkList(api, 'One');
    const two = await mkList(api, 'Two');
    await add(api, one, 'milk');
    const other = await add(api, two, 'eggs');
    const base = `${API}/lists/${one}/items`;
    expectError(await api('PATCH', `${base}/${U}`, { name: 'x' }), 404, 'not_found');
    expectError(await api('DELETE', `${base}/${U}`), 404, 'not_found');
    expectError(await api('PATCH', `${base}/${other.id}`, { name: 'x' }), 404, 'not_found');
    expectError(await api('DELETE', `${base}/${other.id}`), 404, 'not_found');
    expectError(await api('GET', `${API}/lists/${'A'.repeat(22)}`), 404, 'not_found');
    expectError(await api('PATCH', `${API}/lists/${'A'.repeat(22)}`, { name: 'x' }), 404, 'not_found');
    expect(names(await view(api, one))).toEqual(['milk']);
    expect(names(await view(api, two))).toEqual(['eggs']);
  },

  // A7: a name must be there, be text, and fit.
  async badNames(api) {
    const id = await mkList(api);
    const bad: unknown[] = [{}, { name: '' }, { name: '   ' }, { name: 5 }, { name: null }, { name: 'x'.repeat(81) }];
    for (const body of bad) {
      const r = await api('POST', `${API}/lists/${id}/items`, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(['name_required', 'name_too_long', 'invalid_body']).toContain(ErrorBody.parse(r.json).error.code);
    }
    expect((await view(api, id)).items).toHaveLength(0);
    expectError(await api('POST', `${API}/lists`, { name: '' }), 400, 'name_required');
    expectError(await api('POST', `${API}/lists`, { name: 'y'.repeat(81) }), 400, 'name_too_long');
    expectError(await api('POST', `${API}/lists/${id}/items`, { name: 'ok', note: 'n'.repeat(201) }), 400, 'note_too_long');
    // Lengths count code points: 80 emoji fit, 81 do not.
    expect((await api('POST', `${API}/lists/${id}/items`, { name: '🥛'.repeat(80) })).status).toBe(201);
    expectError(await api('POST', `${API}/lists/${id}/items`, { name: '🥛'.repeat(81) }), 400, 'name_too_long');
  },

  // N2: the addresses the contract names reach their handlers.
  async contractAddresses(api) {
    const id = await mkList(api);
    const cat = await mkCategory(api, id, 'Dairy');
    const item = await add(api, id, 'milk', { categoryId: cat });
    expect((await api('PATCH', `${API}/lists/${id}/categories/${cat}`, { name: 'Cold' })).status).toBe(200);
    expect((await api('DELETE', `${API}/lists/${id}/items/${item.id}`)).status).toBe(204);
    expect((await api('DELETE', `${API}/lists/${id}/categories/${cat}`)).status).toBe(204);
    expect((await api('DELETE', `${API}/lists/${id}`)).status).toBe(204);
    expectError(await api('GET', `${API}/lists/${id}`), 404, 'not_found');
    expectError(await api('GET', `${API}/nowhere`), 404, 'not_found');
  },

  // S2: typed markup is stored and returned as the same text.
  async markupIsText(api) {
    const id = await mkList(api);
    const texts = ['<img src=x onerror=alert(1)>', '<b>milk</b> & "eggs"', '</script><script>1</script>'];
    for (const t of texts) await add(api, id, t, { note: t });
    const v = await view(api, id);
    expect(names(v)).toEqual(texts);
    expect(v.items.map((i) => i.note)).toEqual(texts);
  },

  async reorder(api) {
    const id = await mkList(api);
    const [a, b, c] = [await add(api, id, 'a'), await add(api, id, 'b'), await add(api, id, 'c')];
    const r = await api('PUT', `${API}/lists/${id}/order`, { categoryId: null, itemIds: [c!.id, a!.id, b!.id] });
    expect(r.status).toBe(200);
    expect(r.json.items.map((i: Item) => i.name)).toEqual(['c', 'a', 'b']);
    expect(names(await view(api, id))).toEqual(['c', 'a', 'b']);
    const base = `${API}/lists/${id}/order`;
    expectError(await api('PUT', base, { categoryId: null, itemIds: [a!.id, b!.id] }), 409, 'order_mismatch');
    expectError(await api('PUT', base, { categoryId: null, itemIds: [a!.id, a!.id, b!.id] }), 409, 'order_mismatch');
    expectError(await api('PUT', base, { categoryId: null, itemIds: [a!.id, b!.id, U] }), 409, 'order_mismatch');
    expectError(await api('PUT', base, { categoryId: U, itemIds: [] }), 404, 'not_found');
    expect(names(await view(api, id))).toEqual(['c', 'a', 'b']);
  },

  async categories(api) {
    const id = await mkList(api);
    const dairy = await mkCategory(api, id, 'Dairy');
    expectError(await api('POST', `${API}/lists/${id}/categories`, { name: 'Dairy' }), 409, 'name_taken');
    const milk = await add(api, id, 'milk', { categoryId: dairy });
    await add(api, id, 'eggs', { categoryId: dairy });
    const bread = await add(api, id, 'bread');
    expectError(await api('POST', `${API}/lists/${id}/items`, { name: 'x', categoryId: U }), 404, 'not_found');
    // An item that changes category goes last in the new one.
    const moved = await api('PATCH', `${API}/lists/${id}/items/${bread.id}`, { categoryId: dairy });
    expect(Item.parse(moved.json).categoryId).toBe(dairy);
    const v = await view(api, id);
    expect(v.items.filter((i) => i.categoryId === dairy).map((i) => i.name)).toEqual(['milk', 'eggs', 'bread']);
    // Deleting a category keeps its items, with no category.
    expect((await api('DELETE', `${API}/lists/${id}/categories/${dairy}`)).status).toBe(204);
    const after = await view(api, id);
    expect(after.categories).toEqual([]);
    expect(after.items.map((i) => i.categoryId)).toEqual([null, null, null]);
    expect(after.items.find((i) => i.id === milk.id)).toBeDefined();
    // At most 20 categories.
    for (let i = 0; i < LIMITS.categoriesPerList; i++) await mkCategory(api, id, `c${i}`);
    expectError(await api('POST', `${API}/lists/${id}/categories`, { name: 'one more' }), 409, 'too_many_categories');
  },

  async removeTicked(api) {
    const id = await mkList(api);
    const a = await add(api, id, 'a');
    const b = await add(api, id, 'b');
    await add(api, id, 'c');
    for (const i of [a, b]) await api('PATCH', `${API}/lists/${id}/items/${i.id}`, { done: true });
    const r = await api('POST', `${API}/lists/${id}/remove-ticked`);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ removed: 2 });
    expect(names(await view(api, id))).toEqual(['c']);
    expect((await api('POST', `${API}/lists/${id}/remove-ticked`)).json).toEqual({ removed: 0 });
  },

  async etags(api) {
    const id = await mkList(api);
    const first = await api('GET', `${API}/lists/${id}`);
    const tag = first.headers.get('etag');
    expect(tag).toBe('"1"');
    const same = await api('GET', `${API}/lists/${id}`, undefined, { 'If-None-Match': tag! });
    expect(same.status).toBe(304);
    expect(same.json).toBeNull();
    await add(api, id, 'milk');
    const next = await api('GET', `${API}/lists/${id}`, undefined, { 'If-None-Match': tag! });
    expect(next.status).toBe(200);
    expect(next.headers.get('etag')).toBe('"2"');
  },

  async listFull(api) {
    const id = await mkList(api);
    for (let i = 0; i < LIMITS.itemsPerList; i++) await add(api, id, `item ${i}`);
    expectError(await api('POST', `${API}/lists/${id}/items`, { name: 'one more' }), 409, 'list_full');
    expect((await view(api, id)).items).toHaveLength(LIMITS.itemsPerList);
  },

  async bodyRules(api) {
    const id = await mkList(api);
    const url = `${API}/lists/${id}/items`;
    const unknown = await api('POST', url, { name: 'milk', price: 3 });
    expectError(unknown, 400, 'unknown_field');
    expect(unknown.json.error.fields).toEqual({ price: 'unknown_field' });
    expectError(await api('POST', url, '{"name":"milk"}', { 'content-type': 'text/plain' }), 400, 'invalid_body');
    expectError(await api('POST', url, '{nope', {}), 400, 'invalid_body');
    expectError(await api('POST', url, { name: 'x'.repeat(5000) }), 413, 'too_large');
    expectError(await api('PATCH', `${url}/${U}`, {}), 400, 'invalid_body');
    expect((await view(api, id)).items).toHaveLength(0);
  },
};
