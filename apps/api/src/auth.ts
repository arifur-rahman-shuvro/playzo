import * as schema from "@playzo/database";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import { recordAudit } from "./audit";
import { configuredProviders, type Env } from "./env";

const noProviderTokens = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

export function createAuth(env: Env) {
  return betterAuth({
    appName: "PLAYZO",
    baseURL: env.APP_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(drizzle(env.DB, { schema }), { provider: "sqlite", schema }),
    socialProviders: configuredProviders(env),
    account: {
      updateAccountOnSignIn: false,
      // Never merge two provider identities just because their email matches.
      accountLinking: { disableImplicitLinking: true },
    },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "player", input: false },
      },
      deleteUser: {
        enabled: true,
        afterDelete: async (user) => {
          await recordAudit(env.DB, { actorId: user.id, action: "account.deleted" });
        },
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    // Rate limiting is done by the Worker binding, so no IP address is written to the database.
    rateLimit: { enabled: false },
    databaseHooks: {
      session: {
        create: { before: async (session) => ({ data: { ...session, ipAddress: null } }) },
        update: { before: async (session) => ({ data: { ...session, ipAddress: null } }) },
      },
      account: {
        create: { before: async (account) => ({ data: { ...account, ...noProviderTokens } }) },
        update: { before: async (account) => ({ data: { ...account, ...noProviderTokens } }) },
      },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
