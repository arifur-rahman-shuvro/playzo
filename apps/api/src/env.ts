import { z } from "zod";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AUTH_LIMITER: RateLimit;
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

const config = z.object({
  APP_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
});

/** Fails closed: a misconfigured deployment must not issue sessions. */
export function isConfigured(env: Env): boolean {
  return config.safeParse(env).success;
}

export function configuredProviders(env: Env) {
  return {
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {}),
    ...(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
      ? { github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET } }
      : {}),
  };
}
