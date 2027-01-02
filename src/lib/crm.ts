import {
  canAccessModule,
  resolveEffectivePermissions,
} from '@/lib/permissions';

export type CrmSubModuleKey =
  | 'leads'
  | 'sources'
  | 'campaigns'
  | 'reviews'
  | 'support'
  | 'complaints'
  | 'loyalty-settings'
  | 'offers';

export type CrmActionType = 'view' | 'create' | 'edit' | 'delete';

export function canAccessCrm(
  dbUser: { role: string; permissions: unknown },
  subKey: CrmSubModuleKey,
  action: CrmActionType = 'view'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN' || dbUser.role === 'MANAGER') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  const sub = eff.subModules[`crm:${subKey}`];
  if (sub && sub[action]) return true;
  if (action === 'view') {
    return canAccessModule(dbUser.role, dbUser.permissions, 'crm');
  }
  return Boolean(eff.modules.crm);
}

export const LEAD_SOURCES = [
  { id: 'FACEBOOK', label: 'فيسبوك' },
  { id: 'INSTAGRAM', label: 'إنستغرام' },
  { id: 'GOOGLE', label: 'بحث جوجل / خرائط جوجل' },
  { id: 'WHATSAPP', label: 'واتساب مباشر' },
  { id: 'TIKTOK', label: 'تيك توك' },
  { id: 'WEBSITE', label: 'الموقع الإلكتروني' },
  { id: 'REFERRAL', label: 'ترشيح مريض / صديق' },
  { id: 'WALK_IN', label: 'زيارة مباشرة للمركز' },
  { id: 'OTHER', label: 'مصدر آخر' },
] as const;

export const LEAD_SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  LEAD_SOURCES.map((s) => [s.id, s.label])
);

export const LEAD_STATUSES = [
  { id: 'NEW', label: 'جديد', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  { id: 'CONTACTED', label: 'تم التواصل', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { id: 'INTERESTED', label: 'مهتم', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'BOOKED', label: 'تم حجز موعد', tone: 'bg-violet-50 text-violet-700 border-violet-200' },
  { id: 'CONVERTED', label: 'تم تحويله لمريض', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'LOST', label: 'غير مهتم / ملغي', tone: 'bg-slate-100 text-slate-600 border-slate-200' },
] as const;

export const CAMPAIGN_CHANNELS = [
  { id: 'FACEBOOK', label: 'إعلانات فيسبوك' },
  { id: 'INSTAGRAM', label: 'إعلانات إنستغرام' },
  { id: 'GOOGLE_ADS', label: 'إعلانات جوجل' },
  { id: 'WHATSAPP', label: 'حملات واتساب' },
  { id: 'SMS', label: 'رسائل SMS' },
  { id: 'TIKTOK', label: 'إعلانات تيك توك' },
  { id: 'INFLUENCER', label: 'تعاون مؤثرين' },
  { id: 'OFFLINE', label: 'إعلانات ميدانية / مطبوعات' },
] as const;

export const CAMPAIGN_CHANNEL_LABELS: Record<string, string> = Object.fromEntries(
  CAMPAIGN_CHANNELS.map((c) => [c.id, c.label])
);

export const CAMPAIGN_STATUSES = [
  { id: 'DRAFT', label: 'مسودة', tone: 'bg-slate-100 text-slate-600 border-slate-200' },
  { id: 'ACTIVE', label: 'نشطة', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'PAUSED', label: 'متوقفة مؤقتاً', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'COMPLETED', label: 'مكتملة', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
] as const;

export const REVIEW_CHANNELS = [
  { id: 'GOOGLE_MAPS', label: 'خرائط جوجل' },
  { id: 'FACEBOOK', label: 'صفحة فيسبوك' },
  { id: 'WHATSAPP', label: 'واتساب المركز' },
  { id: 'IN_CLINIC', label: 'داخل العيادة' },
  { id: 'PHONE', label: 'متابعة هاتفية' },
] as const;

export const REVIEW_CHANNEL_LABELS: Record<string, string> = Object.fromEntries(
  REVIEW_CHANNELS.map((c) => [c.id, c.label])
);

export const SUPPORT_CHANNELS = [
  { id: 'WHATSAPP', label: 'واتساب' },
  { id: 'PHONE', label: 'اتصال هاتفي' },
  { id: 'SOCIAL', label: 'سوشيال ميديا' },
  { id: 'RECEPTION', label: 'الاستقبال' },
  { id: 'WEBSITE', label: 'الموقع الإلكتروني' },
] as const;

export const SUPPORT_CATEGORIES = [
  { id: 'BOOKING', label: 'حجز أو تعديل موعد' },
  { id: 'INQUIRY', label: 'استفسار عام' },
  { id: 'PRICING', label: 'الاستفسار عن الأسعار والعروض' },
  { id: 'FOLLOW_UP', label: 'متابعة بعد الزيارة' },
  { id: 'MEDICAL_REPORT', label: 'طلب تقرير أو أشعة' },
  { id: 'OTHER', label: 'أخرى' },
] as const;

export const SUPPORT_STATUSES = [
  { id: 'OPEN', label: 'مفتوحة', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  { id: 'IN_PROGRESS', label: 'قيد المتابعة', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'WAITING_CUSTOMER', label: 'بانتظار رد العميل', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { id: 'RESOLVED', label: 'تم الحل', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'CLOSED', label: 'مغلقة', tone: 'bg-slate-100 text-slate-600 border-slate-200' },
] as const;

export const COMPLAINT_STATUSES = [
  { id: 'NEW', label: 'جديدة', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  { id: 'UNDER_REVIEW', label: 'قيد المراجعة', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'ACTION_TAKEN', label: 'تم اتخاذ إجراء', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { id: 'RESOLVED', label: 'تم الحل', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'CLOSED', label: 'مغلقة', tone: 'bg-slate-100 text-slate-600 border-slate-200' },
] as const;

export const PRIORITY_OPTIONS = [
  { id: 'URGENT', label: 'عاجل', tone: 'bg-rose-100 text-rose-700 border-rose-200' },
  { id: 'HIGH', label: 'مرتفعة', tone: 'bg-amber-100 text-amber-700 border-amber-200' },
  { id: 'MEDIUM', label: 'متوسطة', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  { id: 'LOW', label: 'منخفضة', tone: 'bg-slate-100 text-slate-600 border-slate-200' },
] as const;

export const SEVERITY_OPTIONS = [
  { id: 'CRITICAL', label: 'حرجة', tone: 'bg-rose-100 text-rose-800 border-rose-200' },
  { id: 'HIGH', label: 'مرتفعة', tone: 'bg-orange-50 text-orange-700 border-orange-200' },
  { id: 'MEDIUM', label: 'متوسطة', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'LOW', label: 'بسيطة', tone: 'bg-slate-100 text-slate-600 border-slate-200' },
] as const;

export const UNSPECIFIED_LEAD_SOURCE_ID = 'UNSPECIFIED';
export const UNSPECIFIED_LEAD_SOURCE_LABEL = 'غير محدد';

export type LeadSourceId = (typeof LEAD_SOURCES)[number]['id'];

export function matchBuiltInSourceId(
  raw: string | null | undefined
): string | null {
  const val = String(raw || '').trim();
  if (!val) return null;

  const upper = val.toUpperCase();
  if (LEAD_SOURCE_LABELS[upper]) return upper;
  if (val === 'مصدر آخر' || val === 'أخرى') return 'OTHER';
  if (val.includes('فيس') || val.includes('فسبوك') || upper.includes('FACE') || upper === 'FB') return 'FACEBOOK';
  if (val.includes('انست') || val.includes('إنست') || upper.includes('INSTA') || upper === 'IG') return 'INSTAGRAM';
  if (val.includes('جوجل') || val.includes('قوقل') || val.includes('خرائط') || upper.includes('GOOG') || upper.includes('MAPS')) return 'GOOGLE';
  if (val.includes('واتس') || upper.includes('WHATS') || upper === 'WA') return 'WHATSAPP';
  if (val.includes('تيك') || upper.includes('TIK')) return 'TIKTOK';
  if (val.includes('موقع') || val.includes('الموقع') || upper.includes('WEB') || upper.includes('SITE')) return 'WEBSITE';
  if (
    val.includes('ترشيح') ||
    val.includes('صديق') ||
    val.includes('إحال') ||
    val.includes('احال') ||
    val.includes('أقارب') ||
    val.includes('اقارب') ||
    val.includes('معارف') ||
    upper.includes('REF')
  ) {
    return 'REFERRAL';
  }
  if (val.includes('مباشر') || val.includes('زيار') || val.includes('مرور') || upper.includes('WALK')) return 'WALK_IN';
  return null;
}

export function normalizeSourceKey(
  raw: string | null | undefined,
  options?: { emptyAsUnspecified?: boolean; preserveCustom?: boolean }
): string {
  const val = String(raw || '').trim();
  const isEmpty =
    !val ||
    val === UNSPECIFIED_LEAD_SOURCE_LABEL ||
    val === 'غير محدد / زيارة مباشرة' ||
    val === 'مباشر / غير محدد' ||
    val.toUpperCase() === UNSPECIFIED_LEAD_SOURCE_ID;

  if (isEmpty) {
    return options?.emptyAsUnspecified ? UNSPECIFIED_LEAD_SOURCE_ID : 'OTHER';
  }

  const matched = matchBuiltInSourceId(val);
  if (matched) return matched;
  if (options?.preserveCustom) return val.slice(0, 120);
  return 'OTHER';
}

export function normalizeLeadSourceForStorage(
  raw: string | null | undefined
): string | null {
  const key = normalizeSourceKey(raw, {
    emptyAsUnspecified: true,
    preserveCustom: true,
  });
  if (key === UNSPECIFIED_LEAD_SOURCE_ID) return null;
  return key;
}

export function resolveLeadSourceFormValue(
  raw: string | null | undefined
): string {
  const key = normalizeSourceKey(raw, {
    emptyAsUnspecified: true,
    preserveCustom: true,
  });
  return key === UNSPECIFIED_LEAD_SOURCE_ID ? '' : key;
}

export function getLeadSourceLabel(
  raw: string | null | undefined,
  emptyLabel: string = UNSPECIFIED_LEAD_SOURCE_LABEL
): string {
  const key = normalizeSourceKey(raw, {
    emptyAsUnspecified: true,
    preserveCustom: true,
  });
  if (key === UNSPECIFIED_LEAD_SOURCE_ID) return emptyLabel;
  return LEAD_SOURCE_LABELS[key] || key || emptyLabel;
}

export function buildWhatsappHref(phone: string | null | undefined, text?: string): string {
  const westernized = String(phone || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  let digits = westernized.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length < 8) return '';
  const normalized =
    digits.startsWith('01') && digits.length === 11
      ? `2${digits}`
      : digits.startsWith('1') && digits.length === 10
        ? `20${digits}`
        : digits;
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${normalized}${query}`;
}
