import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { Env } from "../src/env";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cloudflare {
    interface Env extends AppEnv {
      TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
    }
  }
}
type AppEnv = Env;

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
