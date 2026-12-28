import {
  canAccessModule,
  canAccessSubModule,
  resolveEffectivePermissions,
} from '@/lib/permissions';

export type DashboardWidgetId =
  | 'financial_kpis'
  | 'revenue_vs_expenses_chart'
  | 'today_appointments'
  | 'safes_summary'
  | 'recent_invoices'
  | 'recent_expenses'
  | 'inventory_alerts';

export interface DashboardWidgetDefinition {
  id: DashboardWidgetId;
  title: string;
  description: string;
  sectionId: string;
  sectionLabel: string;
}

export const DASHBOARD_WIDGET_DEFINITIONS: DashboardWidgetDefinition[] = [
  {
    id: 'financial_kpis',
    title: 'بطاقات المؤشرات المالية (7 بطاقات)',
    description: 'إيرادات ومصروفات الشهر، المستحقات، السيولة، مستحقات الأطباء، وصافي الربح',
    sectionId: 'invoices',
    sectionLabel: 'الحسابات والمالية',
  },
  {
    id: 'revenue_vs_expenses_chart',
    title: 'الرسم البياني: الإيرادات مقابل المصروفات',
    description: 'مقارنة بيانية يومية بين الإيرادات والمصروفات',
    sectionId: 'invoices',
    sectionLabel: 'الحسابات والمالية',
  },
  {
    id: 'today_appointments',
    title: 'حركة المواعيد والعيادات',
    description: 'بيان أحدث المواعيد المسجلة وحالاتها بالعيادات',
    sectionId: 'appointments',
    sectionLabel: 'الاستقبال والمواعيد',
  },
  {
    id: 'safes_summary',
    title: 'أرصدة الخزائن والحسابات',
    description: 'الرصيد اللحظي لكل خزينة وحساب بنكي',
    sectionId: 'invoices',
    sectionLabel: 'الحسابات والخزينة',
  },
  {
    id: 'recent_invoices',
    title: 'أحدث الفواتير والتحصيلات',
    description: 'تقرير أحدث الفواتير الصادرة وحالات السداد',
    sectionId: 'invoices',
    sectionLabel: 'الحسابات',
  },
  {
    id: 'recent_expenses',
    title: 'أحدث المصروفات اليومية',
    description: 'متابعة المصروفات المبوبة المسجلة مؤخراً',
    sectionId: 'invoices',
    sectionLabel: 'الحسابات والمالية',
  },
  {
    id: 'inventory_alerts',
    title: 'تقرير حالة المخزون والنواقص',
    description: 'رصد الأصناف التي وصلت للحد الأدنى وإجمالي المخزن',
    sectionId: 'inventory',
    sectionLabel: 'المخزن والمشتريات',
  },
];

export const VALID_DASHBOARD_WIDGET_IDS = new Set<DashboardWidgetId>(
  DASHBOARD_WIDGET_DEFINITIONS.map((w) => w.id)
);

export const SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetId[] = [
  'financial_kpis',
  'revenue_vs_expenses_chart',
];

export function sanitizeDashboardWidgetIds(raw: unknown): DashboardWidgetId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<DashboardWidgetId>();
  const clean: DashboardWidgetId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim() as DashboardWidgetId;
    if (!VALID_DASHBOARD_WIDGET_IDS.has(id) || seen.has(id)) continue;
    seen.add(id);
    clean.push(id);
  }
  return clean;
}

export function resolveAllowedDashboardWidgetIds(
  role: string,
  rawPermissions: unknown
): DashboardWidgetId[] {
  if (role === 'SUPER_ADMIN') {
    return DASHBOARD_WIDGET_DEFINITIONS.map((w) => w.id);
  }

  const eff = resolveEffectivePermissions(role, rawPermissions);
  const canViewFinancialTotals = Boolean(eff.critical.viewFinancialTotals);
  const hasFinance = canAccessModule(role, rawPermissions, 'finance');
  const hasRevenueExpenses = canAccessSubModule(
    role,
    rawPermissions,
    'invoices',
    'revenue-expenses'
  );
  const hasInvoicesList = canAccessSubModule(role, rawPermissions, 'invoices', 'list');
  const hasSafes = canAccessSubModule(role, rawPermissions, 'invoices', 'safes');
  const hasExpenses = canAccessSubModule(role, rawPermissions, 'invoices', 'expenses');
  const hasAppointmentsList =
    canAccessSubModule(role, rawPermissions, 'appointments', 'booking') ||
    canAccessSubModule(role, rawPermissions, 'appointments', 'waiting-list');
  const hasInventoryStock =
    canAccessSubModule(role, rawPermissions, 'inventory', 'stocktaking') ||
    canAccessSubModule(role, rawPermissions, 'inventory', 'items');

  const allowed: DashboardWidgetId[] = [];

  if (canViewFinancialTotals && (hasRevenueExpenses || hasFinance)) {
    allowed.push('financial_kpis', 'revenue_vs_expenses_chart');
  }
  if (hasAppointmentsList) {
    allowed.push('today_appointments');
  }
  if (canViewFinancialTotals && (hasSafes || hasFinance)) {
    allowed.push('safes_summary');
  }
  if (hasInvoicesList) {
    allowed.push('recent_invoices');
  }
  if (hasExpenses || hasFinance) {
    allowed.push('recent_expenses');
  }
  if (hasInventoryStock) {
    allowed.push('inventory_alerts');
  }

  return allowed;
}
