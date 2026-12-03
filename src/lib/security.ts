import { PrismaClient, RoleType } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

// ============================================================================
// 1. مصفوفة الصلاحيات الحرجة (Critical RBAC Guard)
// ============================================================================
export const CRITICAL_PERMISSIONS = {
  CREATE_REFUND: ['SUPER_ADMIN'] as const,
  REOPEN_SAFE: ['SUPER_ADMIN'] as const,
  DELETE_RECORD: ['SUPER_ADMIN', 'MANAGER'] as const,
};

export type CriticalAction = keyof typeof CRITICAL_PERMISSIONS;

export function enforceCriticalPermission(userRole: RoleType, action: CriticalAction) {
  const allowedRoles: readonly string[] = CRITICAL_PERMISSIONS[action];
  if (!allowedRoles.includes(userRole)) {
    throw new Error(
      `غير مصرح لك بتنفيذ هذا الإجراء (${action}). هذه الصلاحية محصورة لـ: ${allowedRoles.join(', ')}`
    );
  }
}

// ============================================================================
// 2. محرك سجل التدقيق والرقابة (Immutable Audit Trail)
// ============================================================================
export async function logAudit(params: {
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  oldData?: any;
  newData?: any;
}) {
  return prisma.auditLog.create({
    data: {
      userId: params.userId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      oldData: params.oldData ?? undefined,
      newData: params.newData ?? undefined,
    },
  });
}

// ============================================================================
// 3. محرك سجل الحذف الآمن (Safe Delete & Recycle Log)
// ============================================================================
export async function logDeletion(params: {
  userId: string;
  entity: string;
  entityId: string;
  snapshot: any;
  reason?: string;
}) {
  return prisma.deletedLog.create({
    data: {
      userId: params.userId,
      entity: params.entity,
      entityId: params.entityId,
      snapshot: params.snapshot,
      reason: params.reason ?? 'حذف من النظام',
    },
  });
}