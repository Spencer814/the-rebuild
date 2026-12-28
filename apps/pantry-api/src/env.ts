/** What the Worker is given. The rate limiters are optional: whether the Free plan offers them is unproven. */
export interface Env {
  DB: D1Database;
  NEW_LIST_LIMIT?: RateLimit;
  CHANGE_LIMIT?: RateLimit;
  READ_LIMIT?: RateLimit;
}

/** Everything that varies between a real run and a test: the clock, the id makers, and a hook that sees the rows D1 reports. */
export interface Deps {
  now: () => number;
  newListId: () => string;
  newRowId: () => string;
  /** Called after each change with the rows D1 reports it wrote (tests compare this with the rows counted). */
  onWrite?: (rowsWritten: number) => void;
  /** One line per request. It may hold only the route pattern, the status, the error code and the error type. */
  log: (line: LogLine) => void;
}

export interface LogLine {
  /** The route's pattern, such as "GET /lists/:list": never the address as called. */
  route: string;
  status: number;
  /** The code from the contract, on an error answer. */
  code?: string;
  /** The error's class name for an unexpected fault: never its message, which could hold an id or text. */
  errorType?: string;
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export const realDeps: Deps = {
  now: () => Date.now(),
  /** 128 random bits as 22 URL-safe characters. */
  newListId: () => base64url(crypto.getRandomValues(new Uint8Array(16))),
  newRowId: () => crypto.randomUUID(),
  log: (line) => console.log(JSON.stringify(line)),
};
