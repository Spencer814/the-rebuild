import { realDeps, type Env } from './env';
import { expireLists } from './expire';
import { handle } from './router';

export { handle } from './router';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, realDeps);
  },
  /** Daily cleanup. */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(expireLists(env.DB, realDeps).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
