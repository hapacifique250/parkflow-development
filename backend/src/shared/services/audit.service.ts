import { auditLogs, type NewAuditLog } from "@/db/schemas/audit-log.schema.js";
import { type Tx } from "@/types/db.t.js";

export interface LogAuditParams {
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

/**
 * Minimal append-only audit service capable of joining any existing database transaction.
 */
export class AuditService {
  static async log(txOrDb: Tx, params: LogAuditParams) {
    const values: NewAuditLog = {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      metadata: params.metadata ?? null,
      ipAddress: params.ipAddress ?? null,
    };

    const [entry] = await txOrDb
      .insert(auditLogs)
      .values(values)
      .returning();

    return entry;
  }
}

