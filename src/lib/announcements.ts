import { SYSTEM_NAVIGATION } from '@/lib/navigation';

export type AnnouncementSeverity = 'urgent' | 'warning' | 'info';

export interface CenterAnnouncement {
  id: string;
  title: string;
  body: string;
  targetModuleId: string;
  targetLabel: string;
  severity: AnnouncementSeverity;
  createdBy: string;
  createdAt: string;
}

const MODULE_LABEL_MAP = new Map(
  SYSTEM_NAVIGATION.map((m) => [m.id, m.label])
);

export function resolveAnnouncementTargetLabel(targetModuleId: string): string {
  if (targetModuleId === 'all') return 'جميع الأقسام والموظفين';
  return MODULE_LABEL_MAP.get(targetModuleId) || targetModuleId;
}

export function sanitizeAnnouncements(raw: unknown): CenterAnnouncement[] {
  if (!Array.isArray(raw)) return [];
  const result: CenterAnnouncement[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const body = typeof obj.body === 'string' ? obj.body.trim() : '';
    const targetModuleId =
      typeof obj.targetModuleId === 'string' && obj.targetModuleId.trim()
        ? obj.targetModuleId.trim()
        : 'all';
    const severity: AnnouncementSeverity =
      obj.severity === 'urgent' || obj.severity === 'warning'
        ? obj.severity
        : 'info';

    if (!id || !title || !body) continue;

    result.push({
      id,
      title,
      body,
      targetModuleId,
      targetLabel:
        typeof obj.targetLabel === 'string' && obj.targetLabel.trim()
          ? obj.targetLabel.trim()
          : resolveAnnouncementTargetLabel(targetModuleId),
      severity,
      createdBy:
        typeof obj.createdBy === 'string' && obj.createdBy.trim()
          ? obj.createdBy.trim()
          : 'الإدارة',
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return result;
}
