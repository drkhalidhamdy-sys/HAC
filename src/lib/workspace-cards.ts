import type { PastelTone } from '@/components/PastelReportKit';

export type WorkspaceCardIconName =
  | 'Wallet'
  | 'Banknote'
  | 'Award'
  | 'UserCheck'
  | 'UserX'
  | 'CheckSquare'
  | 'Gift'
  | 'CalendarCheck'
  | 'Clock'
  | 'ClipboardList'
  | 'Users'
  | 'Heart'
  | 'Stethoscope'
  | 'Activity'
  | 'Building2'
  | 'DoorOpen'
  | 'Megaphone'
  | 'Tag'
  | 'TrendingUp'
  | 'CreditCard'
  | 'Vault'
  | 'Landmark'
  | 'Scale'
  | 'Package'
  | 'ShoppingCart'
  | 'Wrench'
  | 'Cpu'
  | 'ShieldCheck'
  | 'FileText'
  | 'UserCog'
  | 'UsersRound'
  | 'Bot'
  | 'Sparkles'
  | 'Crown'
  | 'ListChecks'
  | 'BarChart3'
  | 'MessageSquare'
  | 'Settings'
  | 'History';

export interface WorkspaceCardDefinition {
  id: string;
  sectionId: string;
  sectionNumber: number;
  sectionLabel: string;
  title: string;
  description: string;
  tone: PastelTone;
  icon: WorkspaceCardIconName;
  href: string;
  isDefault?: boolean;
  isSuggested?: boolean;
  requiresFinancialTotals?: boolean;
}

export interface WorkspaceCardRuntimeData {
  id: string;
  value: string;
  meta?: string;
  subtitle?: string;
  dir?: 'ltr' | 'rtl';
}

export interface WorkspacePresetBundle {
  id: string;
  label: string;
  description: string;
  cardIds: string[];
}

export const DEFAULT_WORKSPACE_CARD_IDS: string[] = [
  'my_salary',
  'my_advances',
  'my_points',
  'my_attendance_days',
  'my_absence_days',
];

export const WORKSPACE_SECTIONS_META: {
  id: string;
  number: number;
  label: string;
}[] = [
  { id: 'workspace', number: 1, label: 'مساحتي الشخصية' },
  { id: 'appointments', number: 2, label: 'الاستقبال والمواعيد' },
  { id: 'patients', number: 3, label: 'المرضى' },
  { id: 'doctors', number: 4, label: 'الأطباء' },
  { id: 'specialties', number: 5, label: 'العيادات والخدمات' },
  { id: 'crm', number: 6, label: 'التسويق والمبيعات' },
  { id: 'invoices', number: 7, label: 'الحسابات' },
  { id: 'finance', number: 8, label: 'المالية' },
  { id: 'inventory', number: 9, label: 'المخزن والمشتريات' },
  { id: 'equipment', number: 10, label: 'الأجهزة والصيانة' },
  { id: 'government', number: 11, label: 'المصالح الحكومية' },
  { id: 'hr', number: 12, label: 'الموارد البشرية' },
  { id: 'ai', number: 13, label: 'المساعد الذكي' },
  { id: 'management', number: 14, label: 'الإدارة' },
  { id: 'reports', number: 15, label: 'التقارير' },
  { id: 'settings', number: 16, label: 'الإعدادات' },
];

export const WORKSPACE_CARD_CATALOG: WorkspaceCardDefinition[] = [
  // 1. مساحتي الشخصية
  {
    id: 'my_salary',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'المرتب',
    description: 'صافي المرتب الشهري بعد إضافة الحوافز والنقاط وخصم السلف والجزاءات',
    tone: 'mint',
    icon: 'Wallet',
    href: '/dashboard/workspace/my-requests',
    isDefault: true,
    isSuggested: true,
  },
  {
    id: 'my_advances',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'السلف',
    description: 'إجمالي السلف المصروفة لحسابك خلال الشهر الجاري',
    tone: 'rose',
    icon: 'Banknote',
    href: '/dashboard/workspace/my-requests',
    isDefault: true,
    isSuggested: true,
  },
  {
    id: 'my_points',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'النقاط',
    description: 'رصيد نقاط الحافز المكتسبة هذا الشهر وقيمتها التقديرية',
    tone: 'amber',
    icon: 'Award',
    href: '/dashboard/workspace/my-tasks',
    isDefault: true,
    isSuggested: true,
  },
  {
    id: 'my_attendance_days',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'أيام الحضور',
    description: 'عدد أيام الحضور المسجلة لك هذا الشهر مع ساعات العمل',
    tone: 'sky',
    icon: 'UserCheck',
    href: '/dashboard/hr/attendance',
    isDefault: true,
    isSuggested: true,
  },
  {
    id: 'my_absence_days',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'أيام الغياب',
    description: 'عدد أيام الغياب المسجلة هذا الشهر مع رصد الإجازات',
    tone: 'rose',
    icon: 'UserX',
    href: '/dashboard/hr/attendance',
    isDefault: true,
    isSuggested: true,
  },
  {
    id: 'ws_my_tasks',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'مهامي قيد التنفيذ',
    description: 'المهام الوظيفية والخاصة المسندة إليك ولم تكتمل بعد',
    tone: 'sky',
    icon: 'CheckSquare',
    href: '/dashboard/workspace/my-tasks',
    isSuggested: true,
  },
  {
    id: 'ws_my_incentives',
    sectionId: 'workspace',
    sectionNumber: 1,
    sectionLabel: 'مساحتي الشخصية',
    title: 'الحوافز والجزاءات',
    description: 'صافي المكافآت والبدلات مقابل الخصومات خلال الشهر الحالي',
    tone: 'mint',
    icon: 'Gift',
    href: '/dashboard/workspace/my-requests',
  },

  // 2. الاستقبال والمواعيد
  {
    id: 'apt_today_total',
    sectionId: 'appointments',
    sectionNumber: 2,
    sectionLabel: 'الاستقبال والمواعيد',
    title: 'مواعيد اليوم',
    description: 'إجمالي الحجوزات المجدولة لليوم مع عدد الكشوفات المكتملة',
    tone: 'sky',
    icon: 'CalendarCheck',
    href: '/dashboard/appointments/booking',
    isSuggested: true,
  },
  {
    id: 'apt_waiting_now',
    sectionId: 'appointments',
    sectionNumber: 2,
    sectionLabel: 'الاستقبال والمواعيد',
    title: 'قائمة الانتظار',
    description: 'المرضى المتواجدون حالياً في الاستقبال أو داخل غرف الكشف',
    tone: 'amber',
    icon: 'Clock',
    href: '/dashboard/appointments/waiting-list',
    isSuggested: true,
  },
  {
    id: 'apt_reception_tasks',
    sectionId: 'appointments',
    sectionNumber: 2,
    sectionLabel: 'الاستقبال والمواعيد',
    title: 'مهام الاستقبال المفتوحة',
    description: 'المهام اليومية للاستقبال التي تحتاج متابعة وإغلاق',
    tone: 'slate',
    icon: 'ClipboardList',
    href: '/dashboard/appointments/tasks',
  },

  // 3. المرضى
  {
    id: 'pat_total_registered',
    sectionId: 'patients',
    sectionNumber: 3,
    sectionLabel: 'المرضى',
    title: 'إجمالي المرضى',
    description: 'إجمالي الملفات المسجلة بالمركز والمرضى الجدد هذا الشهر',
    tone: 'sky',
    icon: 'Users',
    href: '/dashboard/patients/list',
    isSuggested: true,
  },
  {
    id: 'pat_loyalty_points',
    sectionId: 'patients',
    sectionNumber: 3,
    sectionLabel: 'المرضى',
    title: 'نقاط ولاء المرضى',
    description: 'إجمالي رصيد نقاط الولاء الفعالة في حسابات المرضى',
    tone: 'amber',
    icon: 'Heart',
    href: '/dashboard/patients/loyalty',
  },

  // 4. الأطباء
  {
    id: 'doc_active_count',
    sectionId: 'doctors',
    sectionNumber: 4,
    sectionLabel: 'الأطباء',
    title: 'الأطباء النشطون',
    description: 'عدد الأطباء المسجلين والمفعلين في عيادات المركز',
    tone: 'mint',
    icon: 'Stethoscope',
    href: '/dashboard/doctors/list',
    isSuggested: true,
  },
  {
    id: 'doc_month_consultations',
    sectionId: 'doctors',
    sectionNumber: 4,
    sectionLabel: 'الأطباء',
    title: 'الكشوفات الطبية (EMR)',
    description: 'عدد جلسات الكشف السريري المسجلة خلال الشهر الجاري',
    tone: 'sky',
    icon: 'Activity',
    href: '/dashboard/consultation',
  },

  // 5. العيادات والخدمات
  {
    id: 'spec_active_services',
    sectionId: 'specialties',
    sectionNumber: 5,
    sectionLabel: 'العيادات والخدمات',
    title: 'العيادات والخدمات',
    description: 'عدد التخصصات والخدمات الطبية المفعّلة بالمركز',
    tone: 'slate',
    icon: 'Building2',
    href: '/dashboard/specialties/services',
    isSuggested: true,
  },
  {
    id: 'spec_rooms_available',
    sectionId: 'specialties',
    sectionNumber: 5,
    sectionLabel: 'العيادات والخدمات',
    title: 'غرف العيادات المتاحة',
    description: 'إجمالي الغرف الطبية الجاهزة للاستقبال والكشف',
    tone: 'mint',
    icon: 'DoorOpen',
    href: '/dashboard/specialties/rooms',
  },

  // 6. التسويق والمبيعات
  {
    id: 'crm_new_patients_month',
    sectionId: 'crm',
    sectionNumber: 6,
    sectionLabel: 'التسويق والمبيعات',
    title: 'المرضى الجدد هذا الشهر',
    description: 'معدل استقطاب المرضى الجدد مع أبرز مصدر وصول',
    tone: 'mint',
    icon: 'Megaphone',
    href: '/dashboard/crm/sources',
    isSuggested: true,
  },
  {
    id: 'crm_active_offers',
    sectionId: 'crm',
    sectionNumber: 6,
    sectionLabel: 'التسويق والمبيعات',
    title: 'العروض والباقات النشطة',
    description: 'عدد الباقات والعروض الترويجية المتاحة حالياً',
    tone: 'amber',
    icon: 'Tag',
    href: '/dashboard/crm/offers',
  },

  // 7. الحسابات
  {
    id: 'inv_today_revenue',
    sectionId: 'invoices',
    sectionNumber: 7,
    sectionLabel: 'الحسابات',
    title: 'إيرادات اليوم',
    description: 'إجمالي التحصيلات النقدية والفواتير المسددة اليوم',
    tone: 'mint',
    icon: 'TrendingUp',
    href: '/dashboard/invoices/revenue-expenses',
    isSuggested: true,
    requiresFinancialTotals: true,
  },
  {
    id: 'inv_receivables_total',
    sectionId: 'invoices',
    sectionNumber: 7,
    sectionLabel: 'الحسابات',
    title: 'المديونيات المستحقة',
    description: 'إجمالي الأرصدة المتبقية على الفواتير غير المسددة بالكامل',
    tone: 'rose',
    icon: 'CreditCard',
    href: '/dashboard/invoices/receivables',
    requiresFinancialTotals: true,
  },
  {
    id: 'inv_safes_balance',
    sectionId: 'invoices',
    sectionNumber: 7,
    sectionLabel: 'الحسابات',
    title: 'رصيد الخزائن النشطة',
    description: 'إجمالي السيولة المتاحة حالياً في خزائن المركز المرتبطة',
    tone: 'sky',
    icon: 'Vault',
    href: '/dashboard/treasury',
    requiresFinancialTotals: true,
  },
  {
    id: 'inv_month_expenses',
    sectionId: 'invoices',
    sectionNumber: 7,
    sectionLabel: 'الحسابات',
    title: 'مصروفات الشهر',
    description: 'إجمالي سندات المصروفات المسجلة خلال الشهر الجاري',
    tone: 'rose',
    icon: 'Banknote',
    href: '/dashboard/invoices/expenses',
  },

  // 8. المالية
  {
    id: 'fin_month_net',
    sectionId: 'finance',
    sectionNumber: 8,
    sectionLabel: 'المالية',
    title: 'صافي التدفق الشهري',
    description: 'الفرق بين إجمالي تحصيلات ومصروفات الشهر الجاري',
    tone: 'mint',
    icon: 'Landmark',
    href: '/dashboard/finance/analysis',
    isSuggested: true,
    requiresFinancialTotals: true,
  },
  {
    id: 'fin_fixed_assets',
    sectionId: 'finance',
    sectionNumber: 8,
    sectionLabel: 'المالية',
    title: 'الأصول والميزانيات',
    description: 'عدد الأصول الثابتة المسجلة والميزانيات التقديرية النشطة',
    tone: 'slate',
    icon: 'Scale',
    href: '/dashboard/finance/assets',
    requiresFinancialTotals: true,
  },

  // 9. المخزن والمشتريات
  {
    id: 'inv_low_stock',
    sectionId: 'inventory',
    sectionNumber: 9,
    sectionLabel: 'المخزن والمشتريات',
    title: 'نواقص المخزن',
    description: 'عدد الأصناف التي وصلت للحد الأدنى أو نفدت وتحتاج توريداً',
    tone: 'rose',
    icon: 'Package',
    href: '/dashboard/inventory/stocktaking',
    isSuggested: true,
  },
  {
    id: 'inv_pending_po',
    sectionId: 'inventory',
    sectionNumber: 9,
    sectionLabel: 'المخزن والمشتريات',
    title: 'طلبات الشراء المفتوحة',
    description: 'طلبات الشراء بانتظار الاعتماد أو الاستلام في المخزن',
    tone: 'amber',
    icon: 'ShoppingCart',
    href: '/dashboard/inventory/purchase-orders',
  },

  // 10. الأجهزة والصيانة
  {
    id: 'eq_open_tickets',
    sectionId: 'equipment',
    sectionNumber: 10,
    sectionLabel: 'الأجهزة والصيانة',
    title: 'بلاغات الأعطال المفتوحة',
    description: 'عدد بلاغات الصيانة المفتوحة والأجهزة قيد الإصلاح',
    tone: 'rose',
    icon: 'Wrench',
    href: '/dashboard/equipment/tickets',
    isSuggested: true,
  },
  {
    id: 'eq_active_devices',
    sectionId: 'equipment',
    sectionNumber: 10,
    sectionLabel: 'الأجهزة والصيانة',
    title: 'الأجهزة الطبية بالمركز',
    description: 'إجمالي الأجهزة المسجلة وحالة الصيانة الدورية',
    tone: 'sky',
    icon: 'Cpu',
    href: '/dashboard/equipment/devices',
  },

  // 11. المصالح الحكومية
  {
    id: 'gov_expiring_licenses',
    sectionId: 'government',
    sectionNumber: 11,
    sectionLabel: 'المصالح الحكومية',
    title: 'التراخيص القريبة من الانتهاء',
    description: 'تراخيص المنشأة التي تنتهي خلال 30 يوماً أو منتهية الصلاحية',
    tone: 'amber',
    icon: 'ShieldCheck',
    href: '/dashboard/government/licenses',
    isSuggested: true,
  },
  {
    id: 'gov_pending_obligations',
    sectionId: 'government',
    sectionNumber: 11,
    sectionLabel: 'المصالح الحكومية',
    title: 'الالتزامات الضريبية والتأمينية',
    description: 'السجلات الضريبية أو التأمينية بانتظار السداد',
    tone: 'slate',
    icon: 'FileText',
    href: '/dashboard/government/taxes-insurance',
  },

  // 12. الموارد البشرية
  {
    id: 'hr_today_attendance',
    sectionId: 'hr',
    sectionNumber: 12,
    sectionLabel: 'الموارد البشرية',
    title: 'حضور الفريق اليوم',
    description: 'عدد الموظفين المسجل حضورهم اليوم من إجمالي الفريق النشط',
    tone: 'mint',
    icon: 'UserCog',
    href: '/dashboard/hr/attendance',
    isSuggested: true,
  },
  {
    id: 'hr_active_staff',
    sectionId: 'hr',
    sectionNumber: 12,
    sectionLabel: 'الموارد البشرية',
    title: 'إجمالي الموظفين النشطين',
    description: 'إجمالي حسابات الموظفين الفعالين والأقسام الإدارية',
    tone: 'sky',
    icon: 'UsersRound',
    href: '/dashboard/hr/employees',
  },

  // 13. المساعد الذكي
  {
    id: 'ai_smart_alerts',
    sectionId: 'ai',
    sectionNumber: 13,
    sectionLabel: 'المساعد الذكي',
    title: 'مؤشرات وتنبيهات ذكية',
    description: 'عدد التنبيهات التشغيلية المرصودة (نواقص، أعطال، تراخيص)',
    tone: 'amber',
    icon: 'Bot',
    href: '/dashboard/ai/financial-analyst',
    isSuggested: true,
  },
  {
    id: 'ai_tools_ready',
    sectionId: 'ai',
    sectionNumber: 13,
    sectionLabel: 'المساعد الذكي',
    title: 'أدوات المساعد الذكي',
    description: 'المحلل المالي، المسعر الذكي، مدير التسويق، ومساعد الطبيب',
    tone: 'sky',
    icon: 'Sparkles',
    href: '/dashboard/ai',
  },

  // 14. الإدارة
  {
    id: 'mgmt_announcements',
    sectionId: 'management',
    sectionNumber: 14,
    sectionLabel: 'الإدارة',
    title: 'التعميمات الإدارية',
    description: 'إجمالي التعميمات الصادرة من الإدارة وأحدثها',
    tone: 'slate',
    icon: 'Crown',
    href: '/dashboard/management/announcements',
    isSuggested: true,
  },
  {
    id: 'mgmt_pending_tasks',
    sectionId: 'management',
    sectionNumber: 14,
    sectionLabel: 'الإدارة',
    title: 'المهام الإدارية الجارية',
    description: 'إجمالي المهام اليومية المسندة للأقسام والموظفين قيد الإنجاز',
    tone: 'amber',
    icon: 'ListChecks',
    href: '/dashboard/management/tasks',
  },

  // 15. التقارير
  {
    id: 'rep_month_invoices',
    sectionId: 'reports',
    sectionNumber: 15,
    sectionLabel: 'التقارير',
    title: 'حركة فواتير الشهر',
    description: 'إجمالي الفواتير الصادرة هذا الشهر ومعدل التحصيل',
    tone: 'sky',
    icon: 'BarChart3',
    href: '/dashboard/reports/comprehensive',
    isSuggested: true,
  },
  {
    id: 'rep_whatsapp_daily',
    sectionId: 'reports',
    sectionNumber: 15,
    sectionLabel: 'التقارير',
    title: 'التقرير اليومي للواتساب',
    description: 'وصول مباشر لتوليد ومشاركة ملخص الأداء اليومي للمركز',
    tone: 'mint',
    icon: 'MessageSquare',
    href: '/dashboard/reports/whatsapp',
  },

  // 16. الإعدادات
  {
    id: 'set_audit_today',
    sectionId: 'settings',
    sectionNumber: 16,
    sectionLabel: 'الإعدادات',
    title: 'سجل التدقيق اليوم',
    description: 'عدد العمليات الرقابية والتعديلات المسجلة اليوم بالنظام',
    tone: 'slate',
    icon: 'History',
    href: '/dashboard/settings/audit-log',
    isSuggested: true,
  },
  {
    id: 'set_retro_pending',
    sectionId: 'settings',
    sectionNumber: 16,
    sectionLabel: 'الإعدادات',
    title: 'طلبات الأثر الرجعي',
    description: 'طلبات التعديل المحاسبي بانتظار المراجعة والاعتماد',
    tone: 'amber',
    icon: 'Settings',
    href: '/dashboard/invoices/period-lock',
  },
];

export const WORKSPACE_CARD_MAP = new Map<string, WorkspaceCardDefinition>(
  WORKSPACE_CARD_CATALOG.map((card) => [card.id, card])
);

export const VALID_WORKSPACE_CARD_IDS = new Set<string>(
  WORKSPACE_CARD_CATALOG.map((card) => card.id)
);

export const WORKSPACE_PRESET_BUNDLES: WorkspacePresetBundle[] = [
  {
    id: 'personal_default',
    label: 'البطاقات الشخصية الأساسية',
    description: 'المرتب، السلف، النقاط، أيام الحضور، وأيام الغياب',
    cardIds: [...DEFAULT_WORKSPACE_CARD_IDS],
  },
  {
    id: 'reception_clinic',
    label: 'مقترح الاستقبال والعيادات',
    description: 'بطاقاتك الشخصية + مواعيد اليوم والانتظار والمرضى والأطباء',
    cardIds: [
      ...DEFAULT_WORKSPACE_CARD_IDS,
      'apt_today_total',
      'apt_waiting_now',
      'pat_total_registered',
      'doc_active_count',
    ],
  },
  {
    id: 'executive_finance',
    label: 'مقترح الإدارة والمالية',
    description: 'بطاقاتك الشخصية + الإيرادات والخزائن والتدفق الشهري وحضور الفريق والنواقص',
    cardIds: [
      ...DEFAULT_WORKSPACE_CARD_IDS,
      'inv_today_revenue',
      'inv_safes_balance',
      'fin_month_net',
      'hr_today_attendance',
      'inv_low_stock',
      'mgmt_announcements',
    ],
  },
  {
    id: 'all_16_sections',
    label: 'مقترح شامل من الـ 16 قسماً',
    description: 'بطاقاتك الخمسة الأساسية + بطاقة مقترحة من كل قسم بالنظام',
    cardIds: [
      ...DEFAULT_WORKSPACE_CARD_IDS,
      'apt_today_total',
      'pat_total_registered',
      'doc_active_count',
      'spec_active_services',
      'crm_new_patients_month',
      'inv_today_revenue',
      'fin_month_net',
      'inv_low_stock',
      'eq_open_tickets',
      'gov_expiring_licenses',
      'hr_today_attendance',
      'ai_smart_alerts',
      'mgmt_announcements',
      'rep_month_invoices',
      'set_audit_today',
    ],
  },
];

export function sanitizeWorkspaceCardIds(
  raw: unknown,
  fallbackToDefault = true
): string[] {
  if (!Array.isArray(raw)) {
    return fallbackToDefault ? [...DEFAULT_WORKSPACE_CARD_IDS] : [];
  }
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!VALID_WORKSPACE_CARD_IDS.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    clean.push(trimmed);
    if (clean.length >= 40) break;
  }
  return clean;
}
