import { db } from '@/db/index.ts';
import { auditLogs, deletedLogs } from '@/db/schema.ts';

export type RoleType =
  | 'SUPER_ADMIN'
  | 'MANAGER'
  | 'RECEPTIONIST'
  | 'ACCOUNTANT'
  | 'DOCTOR'
  | 'NURSE'
  | 'STOREKEEPER'
  | 'HR_OFFICER'
  | 'EMPLOYEE';

export const CRITICAL_PERMISSIONS = {
  CREATE_REFUND: ['SUPER_ADMIN'] as const,
  REOPEN_SAFE: ['SUPER_ADMIN'] as const,
  DELETE_RECORD: ['SUPER_ADMIN', 'MANAGER'] as const,
};

export type CriticalAction = keyof typeof CRITICAL_PERMISSIONS;

export function enforceCriticalPermission(userRole: string, action: CriticalAction) {
  const allowedRoles: readonly string[] = CRITICAL_PERMISSIONS[action];
  if (!allowedRoles.includes(userRole)) {
    throw new Error(
      `غير مصرح لك بتنفيذ هذا الإجراء (${action}). هذه الصلاحية محصورة لـ: ${allowedRoles.join(', ')}`
    );
  }
}

export async function logAudit(params: {
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  oldData?: any;
  newData?: any;
}) {
  if (!params.userId) return null;
  try {
    const [entry] = await db
      .insert(auditLogs)
      .values({
        userId: params.userId,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        oldData: params.oldData ?? null,
        newData: params.newData ?? null,
      })
      .returning();
    return entry;
  } catch (error) {
    console.error('Database audit log failed:', error);
    return null;
  }
}

export async function logDeletion(params: {
  userId: string;
  entity: string;
  entityId: string;
  snapshot: any;
  reason?: string;
}) {
  if (!params.userId) return null;
  try {
    const [entry] = await db
      .insert(deletedLogs)
      .values({
        userId: params.userId,
        entity: params.entity,
        entityId: params.entityId,
        snapshot: params.snapshot ?? {},
        reason: params.reason ?? 'حذف من النظام',
      })
      .returning();
    return entry;
  } catch (error) {
    console.error('Database deletion log failed:', error);
    return null;
  }
}