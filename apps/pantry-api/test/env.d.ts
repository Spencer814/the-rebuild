declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    MIGRATIONS: import('@cloudflare/vitest-plugin').D1Migration[];
  }
  // Declares the Worker's own exports, so `exports.default.fetch(...)` in cloudflare:workers is typed.
  interface GlobalProps {
    mainModule: typeof import('../src/index');
  }
}
