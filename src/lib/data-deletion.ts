import { resolveEffectivePermissions } from '@/lib/permissions';

export type DataDeletionCategoryId =
  | 'invoices_payments'
  | 'expenses'
  | 'safe_transactions'
  | 'doctor_ledgers'
  | 'budgets_assets'
  | 'appointments_consultations'
  | 'patient_medical_records'
  | 'patients'
  | 'inventory_transactions'
  | 'inventory_master'
  | 'equipment_operations'
  | 'equipment_master'
  | 'hr_tasks_points'
  | 'hr_attendance_biometric'
  | 'hr_evaluations_training'
  | 'government_records'
  | 'audit_logs_only';

export type DeletionGroupId =
  | 'FINANCE'
  | 'CLINICAL'
  | 'INVENTORY_EQUIPMENT'
  | 'HR_GOV';

export type DeletionRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface DataDeletionCategoryDef {
  id: DataDeletionCategoryId;
  group: DeletionGroupId;
  groupLabel: string;
  label: string;
  description: string;
  affectedTablesLabel: string[];
  supportsDateRange: boolean;
  risk: DeletionRiskLevel;
  cascadeNotice?: string;
}

export const DELETION_CONFIRMATION_PHRASE = 'تأكيد الحذف النهائي';

export const DELETION_GROUPS: { id: DeletionGroupId; label: string }[] = [
  { id: 'FINANCE', label: 'المالية والخزائن والفواتير' },
  { id: 'CLINICAL', label: 'العيادات والمرضى والمواعيد' },
  { id: 'INVENTORY_EQUIPMENT', label: 'المخزن والأجهزة الطبية' },
  { id: 'HR_GOV', label: 'الموارد البشرية والجهات الحكومية والسجلات' },
];

export const DATA_DELETION_CATEGORIES: DataDeletionCategoryDef[] = [
  // FINANCE
  {
    id: 'invoices_payments',
    group: 'FINANCE',
    groupLabel: 'المالية والخزائن والفواتير',
    label: 'الفواتير والمدفوعات والمرتجعات',
    description:
      'حذف فواتير المرضى، بنود الفواتير، إيصالات التحصيل، وسجلات الاسترداد والمرتجعات.',
    affectedTablesLabel: ['الفواتير', 'بنود الفواتير', 'المدفوعات', 'المرتجعات'],
    supportsDateRange: true,
    risk: 'HIGH',
  },
  {
    id: 'expenses',
    group: 'FINANCE',
    groupLabel: 'المالية والخزائن والفواتير',
    label: 'المصروفات وسندات الصرف',
    description:
      'حذف سندات الصرف والمصروفات التشغيلية مع الحفاظ على بنود وتصنيفات المصروفات الأساسية.',
    affectedTablesLabel: ['سندات المصروفات'],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'safe_transactions',
    group: 'FINANCE',
    groupLabel: 'المالية والخزائن والفواتير',
    label: 'حركات الخزائن والإقفالات والطلبات بأثر رجعي',
    description:
      'حذف كشوف حركات الخزائن، جرد وإقفال الخزائن والورديات، وطلبات التسجيل بأثر رجعي دون حذف الخزائن نفسها.',
    affectedTablesLabel: [
      'حركات الخزائن',
      'إقفالات الخزائن',
      'إقفالات الورديات',
      'طلبات الأثر الرجعي',
    ],
    supportsDateRange: true,
    risk: 'HIGH',
  },
  {
    id: 'doctor_ledgers',
    group: 'FINANCE',
    groupLabel: 'المالية والخزائن والفواتير',
    label: 'مستحقات ودفعات الأطباء',
    description:
      'حذف قيود استحقاقات ونسب ودفعات الأطباء المالية مع الإبقاء على ملفات الأطباء وتسعيرة الخدمات.',
    affectedTablesLabel: ['كشوف حساب الأطباء'],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'budgets_assets',
    group: 'FINANCE',
    groupLabel: 'المالية والخزائن والفواتير',
    label: 'الموازنات التقديرية والأصول الثابتة',
    description: 'حذف بنود الموازنات الشهرية وسجلات الأصول الثابتة والإهلاك.',
    affectedTablesLabel: ['الموازنات التقديرية', 'الأصول الثابتة'],
    supportsDateRange: true,
    risk: 'LOW',
  },

  // CLINICAL
  {
    id: 'appointments_consultations',
    group: 'CLINICAL',
    groupLabel: 'العيادات والمرضى والمواعيد',
    label: 'المواعيد والكشوفات ومهام الاستقبال',
    description:
      'حذف حجوزات المواعيد، سجلات الكشوفات الطبية، ومهام الاستقبال المرتبطة بها.',
    affectedTablesLabel: ['المواعيد', 'الكشوفات الطبية', 'مهام الاستقبال'],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'patient_medical_records',
    group: 'CLINICAL',
    groupLabel: 'العيادات والمرضى والمواعيد',
    label: 'الملفات الطبية والإقرارات ونقاط الولاء',
    description:
      'حذف السجل الطبي التفصيلي للمرضى، إقرارات الموافقة، وحركات نقاط ولاء المرضى.',
    affectedTablesLabel: [
      'المدخلات الطبية',
      'إقرارات المرضى',
      'حركات نقاط الولاء',
    ],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'patients',
    group: 'CLINICAL',
    groupLabel: 'العيادات والمرضى والمواعيد',
    label: 'ملفات المرضى بالكامل',
    description:
      'حذف ملفات المرضى وجميع البيانات المرتبطة بهم من مواعيد وكشوفات وفواتير وسجلات طبية.',
    affectedTablesLabel: [
      'المرضى',
      'المواعيد والكشوفات المرتبطة',
      'الفواتير والمدفوعات المرتبطة',
      'الملفات الطبية والإقرارات',
    ],
    supportsDateRange: true,
    risk: 'HIGH',
    cascadeNotice:
      'تنبيه: حذف المرضى يحذف تلقائياً كل الفواتير والمواعيد والسجلات الطبية المرتبطة بهم حفاظاً على سلامة قاعدة البيانات.',
  },

  // INVENTORY & EQUIPMENT
  {
    id: 'inventory_transactions',
    group: 'INVENTORY_EQUIPMENT',
    groupLabel: 'المخزن والأجهزة الطبية',
    label: 'حركات وفواتير وطلبات المخزن والعُهد',
    description:
      'حذف حركات الوارد والصادر، فواتير المشتريات، أوامر الشراء، العُهد، وصرف المستلزمات للأطباء دون حذف الأصناف.',
    affectedTablesLabel: [
      'حركات المخزن',
      'فواتير المشتريات',
      'أوامر الشراء',
      'العُهد',
      'صرفيات الأطباء',
    ],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'inventory_master',
    group: 'INVENTORY_EQUIPMENT',
    groupLabel: 'المخزن والأجهزة الطبية',
    label: 'دليل أصناف المخزن والموردين بالكامل',
    description:
      'حذف جميع أصناف المخزن والموردين وكل الحركات والفواتير المرتبطة بهم بالكامل.',
    affectedTablesLabel: [
      'أصناف المخزن',
      'موردو المخزن',
      'كل حركات وفواتير المخزن المرتبطة',
    ],
    supportsDateRange: false,
    risk: 'HIGH',
    cascadeNotice:
      'تنبيه: يشمل هذا الخيار تصفير كافة أصناف المخزن ومورديه وجميع الحركات المرتبطة بها (لا يدعم التقييد بتاريخ).',
  },
  {
    id: 'equipment_operations',
    group: 'INVENTORY_EQUIPMENT',
    groupLabel: 'المخزن والأجهزة الطبية',
    label: 'تذاكر الأعطال والصيانة والضمانات وإيجارات الأجهزة',
    description:
      'حذف بلاغات الأعطال، جداول الصيانة الدورية، عقود الصيانة، الضمانات، وإيجارات الأجهزة.',
    affectedTablesLabel: [
      'بلاغات الأعطال',
      'جداول الصيانة',
      'العقود والضمانات',
      'إيجارات الأجهزة',
    ],
    supportsDateRange: true,
    risk: 'LOW',
  },
  {
    id: 'equipment_master',
    group: 'INVENTORY_EQUIPMENT',
    groupLabel: 'المخزن والأجهزة الطبية',
    label: 'دليل الأجهزة الطبية وموردي الصيانة بالكامل',
    description:
      'حذف جميع الأجهزة الطبية المسجلة وموردي الصيانة وكافة عقودها وتذاكرها بالكامل.',
    affectedTablesLabel: [
      'الأجهزة الطبية',
      'موردو الصيانة',
      'كل العقود وبلاغات الصيانة المرتبطة',
    ],
    supportsDateRange: false,
    risk: 'HIGH',
    cascadeNotice:
      'تنبيه: يحذف جميع الأجهزة الطبية وموردي الصيانة وكل السجلات المرتبطة بها (لا يدعم التقييد بتاريخ).',
  },

  // HR & GOVERNMENT & LOGS
  {
    id: 'hr_tasks_points',
    group: 'HR_GOV',
    groupLabel: 'الموارد البشرية والجهات الحكومية والسجلات',
    label: 'المهام اليومية وحركات النقاط والحوافز والجزاءات',
    description:
      'حذف المهام اليومية المسندة، سجل نقاط الأداء، وسجلات الحوافز والجزاءات الشهرية.',
    affectedTablesLabel: [
      'المهام اليومية',
      'حركات نقاط الأداء',
      'الحوافز والجزاءات',
    ],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'hr_attendance_biometric',
    group: 'HR_GOV',
    groupLabel: 'الموارد البشرية والجهات الحكومية والسجلات',
    label: 'سجلات الحضور والانصراف وسحوبات البصمة',
    description:
      'حذف سجلات الحضور اليومية وبصمات الموظفين مع الإبقاء على إعدادات أجهزة البصمة.',
    affectedTablesLabel: ['سجلات الحضور والانصراف', 'سجل حركات البصمة'],
    supportsDateRange: true,
    risk: 'LOW',
  },
  {
    id: 'hr_evaluations_training',
    group: 'HR_GOV',
    groupLabel: 'الموارد البشرية والجهات الحكومية والسجلات',
    label: 'تقييمات الأداء والتدريب وجداول الورديات',
    description:
      'حذف تقييمات الأداء الدورية، سجلات التدريب، وجداول مواعيد العمل للأقسام.',
    affectedTablesLabel: [
      'تقييمات الأداء',
      'التدريب والتطوير',
      'جداول الورديات',
    ],
    supportsDateRange: true,
    risk: 'LOW',
  },
  {
    id: 'government_records',
    group: 'HR_GOV',
    groupLabel: 'الموارد البشرية والجهات الحكومية والسجلات',
    label: 'الجهات الحكومية والتراخيص والضرائب والنفايات',
    description:
      'حذف سجلات التراخيص، الإقرارات الضريبية والتأمينات، الدفاع المدني، اللافتات، والنفايات الطبية.',
    affectedTablesLabel: [
      'التراخيص',
      'الضرائب والتأمينات',
      'الدفاع المدني واللافتات',
      'النفايات الطبية',
    ],
    supportsDateRange: true,
    risk: 'MEDIUM',
  },
  {
    id: 'audit_logs_only',
    group: 'HR_GOV',
    groupLabel: 'الموارد البشرية والجهات الحكومية والسجلات',
    label: 'تنظيف سجل التدقيق القديم',
    description:
      'حذف قيود سجل التدقيق القديم فقط (سجل الحذف محمي دائماً ولا يُمسح لضمان الرقابة).',
    affectedTablesLabel: ['سجل التدقيق العام'],
    supportsDateRange: true,
    risk: 'LOW',
  },
];

export const VALID_DELETION_CATEGORY_IDS = new Set<DataDeletionCategoryId>(
  DATA_DELETION_CATEGORIES.map((c) => c.id)
);

export interface DeletionPreset {
  id: string;
  label: string;
  description: string;
  categories: DataDeletionCategoryId[];
  resetSafeBalances?: boolean;
}

export const DELETION_PRESETS: DeletionPreset[] = [
  {
    id: 'clean_test_operations',
    label: 'تنظيف البيانات التجريبية قبل التشغيل الفعلي',
    description:
      'يمسح الفواتير والمصروفات وحركات الخزائن والمواعيد وحركات المخزن وسجلات الموارد البشرية التشغيلية، مع الإبقاء على المرضى والأطباء والتخصصات والخدمات والموظفين والخزائن.',
    categories: [
      'invoices_payments',
      'expenses',
      'safe_transactions',
      'doctor_ledgers',
      'appointments_consultations',
      'patient_medical_records',
      'inventory_transactions',
      'hr_tasks_points',
      'hr_attendance_biometric',
    ],
    resetSafeBalances: true,
  },
  {
    id: 'clean_finance_only',
    label: 'مسح الحركات المالية والخزائن فقط',
    description:
      'يمسح الفواتير والمدفوعات والمصروفات وحركات الخزائن ومستحقات الأطباء مع تصفير أرصدة الخزائن.',
    categories: [
      'invoices_payments',
      'expenses',
      'safe_transactions',
      'doctor_ledgers',
    ],
    resetSafeBalances: true,
  },
  {
    id: 'clean_hr_operations',
    label: 'تنظيف سجلات الموارد البشرية التشغيلية',
    description:
      'يمسح المهام اليومية ونقاط الحوافز وسجلات الحضور والتقييمات دون المساس بملفات الموظفين أو الأقسام.',
    categories: [
      'hr_tasks_points',
      'hr_attendance_biometric',
      'hr_evaluations_training',
    ],
    resetSafeBalances: false,
  },
];

export interface DeletionCategorySummary {
  id: DataDeletionCategoryId;
  count: number;
  breakdown: { label: string; count: number }[];
}

export interface DataDeletionDashboardPayload {
  categories: Record<DataDeletionCategoryId, DeletionCategorySummary>;
  totalRecords: number;
  protectedCounts: {
    users: number;
    doctors: number;
    specialties: number;
    services: number;
    safes: number;
    departments: number;
    deletedLogs: number;
  };
  dateRange: {
    fromDate: string | null;
    toDate: string | null;
  };
  recentPurges: {
    id: string;
    deletedAt: string;
    deletedByName: string;
    reason: string;
    totalDeleted: number;
    categoriesCount: number;
  }[];
}

export function checkDataDeletionPermission(
  dbUser: { role: string; permissions?: unknown },
  action: 'view' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') {
    return true;
  }
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  const sub = eff.subModules['settings:data-deletion'];
  if (!sub) return false;
  if (action === 'view') return Boolean(sub.view);
  return Boolean(sub.delete) && Boolean(eff.critical.deleteRecords);
}
