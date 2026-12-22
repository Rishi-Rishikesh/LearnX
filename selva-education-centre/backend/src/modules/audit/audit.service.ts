import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';

export interface AuditInput {
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      detailsJson: (input.details as Prisma.InputJsonValue) ?? undefined,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
