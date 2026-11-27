import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { ServiceError } from "../errors";

type Tx = Prisma.TransactionClient;

/**
 * Every admin service function calls this first. The role is read from the database
 * on every call, never from the session cookie, so revoking admin takes effect at once.
 */
export async function requireAdmin(actor: { userId: string } | null | undefined) {
  if (!actor) throw new ServiceError("UNAUTHENTICATED", "Log in to continue.");
  const u = await db.user.findUnique({
    where: { id: actor.userId },
    select: { role: true, status: true },
  });
  if (u?.role !== "ADMIN" || u.status !== "ACTIVE")
    throw new ServiceError("FORBIDDEN", "Admins only.");
  return { adminId: actor.userId };
}

export type AuditEntry = {
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  reason: string;
};

/** Writes an append-only audit row inside the same transaction as the change it records. */
export async function audit(tx: Tx, e: AuditEntry) {
  const reason = e.reason.trim();
  if (reason.length < 3)
    throw new ServiceError("VALIDATION", "Give a reason (it’s kept in the audit log).", {
      reason: "Give a reason.",
    });
  return tx.adminAuditLog.create({
    data: {
      adminId: e.adminId,
      action: e.action,
      targetType: e.targetType,
      targetId: e.targetId,
      before: e.before ?? undefined,
      after: e.after ?? undefined,
      reason,
    },
    select: { id: true },
  });
}
