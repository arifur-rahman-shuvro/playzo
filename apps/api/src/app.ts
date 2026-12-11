import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { secureHeaders } from "hono/secure-headers";
import { createAuth } from "./auth";
import { configuredProviders, isConfigured, type Env } from "./env";
import { toRole } from "./permissions";
import { ROLES } from "@playzo/database";

export const app = new OpenAPIHono<{ Bindings: Env }>().basePath("/api");

app.use(
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    referrerPolicy: "no-referrer",
    xFrameOptions: "DENY",
  }),
);

app.use(async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

app.onError((error, c) => {
  console.error(JSON.stringify({ level: "error", path: c.req.path, message: error.message }));
  return c.json({ error: "internal_error" }, 500);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

const healthRoute = createRoute({
  method: "get",
  path: "/health",
  responses: {
    200: {
      description: "Service status",
      content: {
        "application/json": {
          schema: z.object({
            configured: z.boolean(),
            database: z.boolean(),
            providers: z.array(z.string()),
          }),
        },
      },
    },
  },
});

app.openapi(healthRoute, async (c) => {
  const database = await c.env.DB.prepare("SELECT count(*) FROM user")
    .first()
    .then(() => true)
    .catch(() => false);
  return c.json(
    {
      configured: isConfigured(c.env),
      database,
      providers: Object.keys(configuredProviders(c.env)),
    },
    200,
  );
});

app.use("/auth/*", async (c, next) => {
  if (!isConfigured(c.env)) return c.json({ error: "auth_not_configured" }, 503);
  if (c.req.method === "POST") {
    const key = c.req.header("cf-connecting-ip") ?? "unknown";
    const { success } = await c.env.AUTH_LIMITER.limit({ key });
    if (!success) return c.json({ error: "rate_limited" }, 429);
  }
  await next();
});

app.on(["GET", "POST"], "/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

const meRoute = createRoute({
  method: "get",
  path: "/me",
  responses: {
    200: {
      description: "The signed-in user, or null",
      content: {
        "application/json": {
          schema: z.object({
            user: z.object({ id: z.string(), name: z.string(), role: z.enum(ROLES) }).nullable(),
          }),
        },
      },
    },
  },
});

app.openapi(meRoute, async (c) => {
  if (!isConfigured(c.env)) return c.json({ user: null }, 200);
  const result = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  const user = result
    ? { id: result.user.id, name: result.user.name, role: toRole(result.user.role) }
    : null;
  return c.json({ user }, 200);
});

app.doc("/openapi.json", { openapi: "3.1.0", info: { title: "PLAYZO API", version: "0.1.0" } });
