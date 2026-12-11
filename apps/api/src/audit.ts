import { auditLog } from "@playzo/database";
import { drizzle } from "drizzle-orm/d1";

export interface AuditEntry {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
}

export async function recordAudit(db: D1Database, entry: AuditEntry): Promise<void> {
  await drizzle(db).insert(auditLog).values(entry);
}
