import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { can, requirePermission, toRole } from "../src/permissions";
import type { Env } from "../src/env";
import { Hono } from "hono";

const ORIGIN = "https://playzo.test";
let visitor = 0;

function call(path: string, init: RequestInit = {}, bindings: Env = env) {
  const headers = new Headers(init.headers);
  if (!headers.has("cf-connecting-ip")) headers.set("cf-connecting-ip", `10.0.0.${visitor}`);
  return app.request(`${ORIGIN}${path}`, { ...init, headers }, bindings);
}

const cookiesFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

const startSignIn = (extra: RequestInit = {}) =>
  call("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ provider: "github", callbackURL: "/" }),
    ...extra,
  });

/** Runs the real OAuth flow with GitHub's own endpoints replaced. */
async function signIn(profile = { id: 42, email: "dev@example.com", name: "Test Developer" }) {
  const start = await startSignIn();
  const { url } = await start.json<{ url: string }>();
  const state = new URL(url).searchParams.get("state")!;

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const target = input instanceof Request ? input.url : String(input);
    if (target.startsWith("https://github.com/login/oauth/access_token")) {
      return Response.json({ access_token: "provider-token", token_type: "bearer" });
    }
    if (target === "https://api.github.com/user") {
      return Response.json({ ...profile, login: "tester", avatar_url: "" });
    }
    if (target === "https://api.github.com/user/emails") {
      return Response.json([{ email: profile.email, primary: true, verified: true }]);
    }
    throw new Error(`Unexpected outbound request: ${target}`);
  });

  const callback = await call(`/api/auth/callback/github?code=abc&state=${state}`, {
    headers: { cookie: cookiesFrom(start) },
  });
  return { callback, cookie: cookiesFrom(callback) };
}

const me = async (cookie: string) =>
  (await call("/api/me", { headers: { cookie } })).json<{
    user: { id: string; role: string } | null;
  }>();

beforeEach(async () => {
  visitor += 1;
  await env.DB.exec("DELETE FROM user");
});
afterEach(() => vi.restoreAllMocks());

describe("health and headers", () => {
  it("reports configuration without leaking values", async () => {
    const response = await call("/api/health");
    expect(await response.json()).toEqual({
      configured: true,
      database: true,
      providers: ["github"],
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("refuses to issue sessions when misconfigured", async () => {
    const response = await call(
      "/api/auth/get-session",
      {},
      { ...env, BETTER_AUTH_SECRET: "short" },
    );
    expect(response.status).toBe(503);
  });

  it("publishes an OpenAPI description", async () => {
    const document = await (await call("/api/openapi.json")).json<{ paths: object }>();
    expect(Object.keys(document.paths)).toEqual(["/api/health", "/api/me"]);
  });
});

describe("sign-in", () => {
  it("signs a new person in as a player and stores no tokens or IP", async () => {
    const { callback, cookie } = await signIn();
    expect(callback.status).toBe(302);
    expect(callback.headers.get("set-cookie")).toMatch(/__Secure-[^;]*session_token=.*HttpOnly/);
    expect((await me(cookie)).user?.role).toBe("player");

    const account = await env.DB.prepare("SELECT * FROM account").first();
    expect(account).toMatchObject({
      provider_id: "github",
      access_token: null,
      refresh_token: null,
      id_token: null,
    });
    const session = await env.DB.prepare("SELECT ip_address FROM session").first();
    expect(session).toEqual({ ip_address: null });
  });

  it("signs out", async () => {
    const { cookie } = await signIn();
    await call("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: "{}",
    });
    expect((await me(cookie)).user).toBeNull();
  });

  it("rejects a forged callback", async () => {
    const response = await call("/api/auth/callback/github?code=abc&state=forged");
    expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token");
  });

  it("rejects a signed-in request from another site", async () => {
    const { cookie } = await signIn();
    const response = await call("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie, origin: "https://evil.example", "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(403);
    expect((await me(cookie)).user).not.toBeNull();
  });

  it("does not let a person choose their own role", async () => {
    const { cookie } = await signIn();
    await call("/api/auth/update-user", {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ role: "admin" }),
    });
    expect((await me(cookie)).user?.role).toBe("player");
  });

  it("rate limits repeated attempts", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await startSignIn()).status);
    expect(statuses).toContain(429);
  });

  it("deletes an account and keeps an anonymous audit entry", async () => {
    const { cookie } = await signIn();
    const response = await call("/api/auth/delete-user", {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(200);
    for (const table of ["user", "session", "account"]) {
      const row = await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first();
      expect(row).toEqual({ n: 0 });
    }
    const audit = await env.DB.prepare("SELECT action FROM audit_log").first();
    expect(audit).toEqual({ action: "account.deleted" });
  });
});

describe("permissions", () => {
  const guarded = new Hono<{ Bindings: Env }>().get(
    "/",
    requirePermission("platform:configure"),
    (c) => c.text("ok"),
  );

  it("denies by default", () => {
    expect(toRole("superuser")).toBe("player");
    expect(can("player", "game:submit")).toBe(false);
    expect(can("moderator", "user:manage")).toBe(false);
  });

  it("enforces 401, 403 and 200", async () => {
    const get = (cookie: string) => guarded.request(`${ORIGIN}/`, { headers: { cookie } }, env);
    expect((await get("")).status).toBe(401);
    const { cookie } = await signIn();
    expect((await get(cookie)).status).toBe(403);
    await env.DB.exec("UPDATE user SET role = 'admin'");
    expect((await get(cookie)).status).toBe(200);
  });
});

describe("audit log", () => {
  it("cannot be edited or trimmed early", async () => {
    await env.DB.exec("INSERT INTO audit_log (action) VALUES ('test')");
    await expect(env.DB.exec("UPDATE audit_log SET action = 'changed'")).rejects.toThrow();
    await expect(env.DB.exec("DELETE FROM audit_log")).rejects.toThrow();
  });
});
