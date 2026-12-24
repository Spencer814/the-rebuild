/** A list's link is `/l#<id>`: the id sits after `#`, which browsers do not send to servers or to other sites. */
const LIST_ID = /^[A-Za-z0-9_-]{22}$/;

export const LIST_PATH = '/l';

/** The list id in an address's fragment, or null when there is none or it is not an id. */
export function listIdFrom(hash: string): string | null {
  const id = hash.startsWith('#') ? hash.slice(1) : hash;
  return LIST_ID.test(id) ? id : null;
}

export function linkFor(origin: string, id: string): string {
  return `${origin}${LIST_PATH}#${id}`;
}
