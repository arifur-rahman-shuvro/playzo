import { ROLES, type Role } from "@playzo/database";
import { createMiddleware } from "hono/factory";
import { createAuth } from "./auth";
import type { Env } from "./env";

/**
 * The only place that decides who may do what. D1 has no row-level security,
 * so every protected route must go through requirePermission.
 */
const PERMISSIONS = {
  "game:submit": ["developer", "admin"],
  "submission:review": ["moderator", "admin"],
  "user:manage": ["admin"],
  "platform:configure": ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function toRole(value: unknown): Role {
  return ROLES.find((role) => role === value) ?? "player";
}

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function requirePermission(permission: Permission) {
  return createMiddleware<{ Bindings: Env; Variables: { userId: string } }>(async (c, next) => {
    const result = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
    if (!result) return c.json({ error: "unauthenticated" }, 401);
    if (!can(toRole(result.user.role), permission)) return c.json({ error: "forbidden" }, 403);
    c.set("userId", result.user.id);
    await next();
  });
}
