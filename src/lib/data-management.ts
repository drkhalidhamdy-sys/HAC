import { resolveEffectivePermissions } from '@/lib/permissions';

export type DataModuleKey =
  | 'patients'
  | 'patient_debts'
  | 'appointments'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'doctor_ledgers'
  | 'doctors'
  | 'specialties'
  | 'clinic_rooms'
  | 'services'
  | 'packages_offers'
  | 'inventory_items'
  | 'departments'
  | 'users'
  | 'hr_payroll'
  | 'safes'
  | 'expense_categories'
  | 'fixed_assets'
  | 'financial_budgets'
  | 'government_licenses'
  | 'hr_incentives'
  | 'hr_daily_tasks'
  | 'hr_point_transactions'
  | 'hr_department_schedules';

export type ImportableModuleKey =
  | 'patients'
  | 'patient_debts'
  | 'specialties'
  | 'services'
  | 'doctors'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'doctor_ledgers'
  | 'users'
  | 'hr_payroll'
  | 'inventory_items'
  | 'departments'
  | 'clinic_rooms'
  | 'expense_categories'
  | 'fixed_assets';

export interface DataModuleColumn {
  key: string;
  label: string;
  required?: boolean;
  example?: string;
}

export interface DataModuleDefinition {
  key: DataModuleKey;
  label: string;
  category: 'CLINICAL' | 'FINANCE' | 'INVENTORY' | 'HR' | 'SYSTEM';
  categoryLabel: string;
  description: string;
  importable: boolean;
  supportsDateRange: boolean;
  uniqueHint?: string;
  columns: DataModuleColumn[];
}

export const DATA_MODULE_DEFINITIONS: DataModuleDefinition[] = [
  {
    key: 'patients',
    label: 'المرضى',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'سجل بيانات المرضى وأرقام الملفات والهواتف والتاريخ المرضي',
    importable: true,
    supportsDateRange: true,
    uniqueHint:
      'يتم مطابقة التكرار برقم الملف أو (الاسم + رقم الهاتف) — يُسمح بتشارك نفس رقم الهاتف بين أفراد الأسرة أو تركه غير متوفر',
    columns: [
      { key: 'fileNumber', label: 'رقم الملف', example: 'P-1001' },
      { key: 'fullName', label: 'الاسم الكامل', required: true, example: 'أحمد محمد علي' },
      { key: 'phone', label: 'رقم الهاتف', example: '01012345678' },
      { key: 'gender', label: 'النوع (MALE/FEMALE)', example: 'MALE' },
      { key: 'birthDate', label: 'تاريخ الميلاد (YYYY-MM-DD)', example: '1992-05-14' },
      { key: 'nationalId', label: 'الرقم القومي', example: '29205140101234' },
      { key: 'address', label: 'العنوان', example: 'القاهرة - مدينة نصر' },
      { key: 'allergies', label: 'الحساسية', example: 'لا يوجد' },
      { key: 'chronicDiseases', label: 'الأمراض المزمنة', example: 'ضغط دم' },
      { key: 'leadSource', label: 'مصدر المريض', example: 'فيسبوك' },
      { key: 'loyaltyPoints', label: 'نقاط الولاء', example: '0' },
    ],
  },
  {
    key: 'specialties',
    label: 'التخصصات الطبية',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'قائمة التخصصات الطبية بالمركز وتفعيل عيادة الأسنان',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار باسم التخصص',
    columns: [
      { key: 'name', label: 'اسم التخصص', required: true, example: 'باطنة وقلب' },
      { key: 'description', label: 'الوصف', example: 'كشوفات الباطنة والمتابعة الدورية' },
      { key: 'isDental', label: 'عيادة أسنان (true/false)', example: 'false' },
      { key: 'isActive', label: 'نشط (true/false)', example: 'true' },
    ],
  },
  {
    key: 'services',
    label: 'الخدمات الطبية والأسعار',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'دليل الخدمات والكشوفات والجلسات وأسعارها وربطها بالتخصص',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار بكود الخدمة أو اسمها داخل نفس التخصص',
    columns: [
      { key: 'code', label: 'كود الخدمة', example: 'SRV-101' },
      { key: 'name', label: 'اسم الخدمة', required: true, example: 'كشف باطنة' },
      { key: 'specialtyName', label: 'اسم التخصص', required: true, example: 'باطنة وقلب' },
      { key: 'price', label: 'السعر', required: true, example: '350' },
      { key: 'type', label: 'النوع (CONSULTATION/PROCEDURE/FOLLOWUP)', example: 'CONSULTATION' },
      { key: 'isPackage', label: 'باقة (true/false)', example: 'false' },
      { key: 'sessionsCount', label: 'عدد الجلسات', example: '1' },
      { key: 'isActive', label: 'نشط (true/false)', example: 'true' },
    ],
  },
  {
    key: 'doctors',
    label: 'الأطباء',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'بيانات الأطباء وتخصصاتهم وأرقام التراخيص والهواتف',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار برقم الهاتف أو اسم الطبيب داخل نفس التخصص',
    columns: [
      { key: 'fullName', label: 'اسم الطبيب', required: true, example: 'د. سارة محمود' },
      { key: 'phone', label: 'رقم الهاتف', example: '01122334455' },
      { key: 'specialtyName', label: 'اسم التخصص', required: true, example: 'باطنة وقلب' },
      { key: 'licenseNumber', label: 'رقم الترخيص', example: 'LIC-4452' },
      { key: 'deductConsumables', label: 'خصم المستلزمات (true/false)', example: 'false' },
      { key: 'isActive', label: 'نشط (true/false)', example: 'true' },
    ],
  },
  {
    key: 'clinic_rooms',
    label: 'غرف وأدوار العيادات',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'الغرف الطبية والأدوار وربطها بالتخصصات',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار باسم الغرفة ورقمها',
    columns: [
      { key: 'name', label: 'اسم الغرفة', required: true, example: 'عيادة 1 - باطنة' },
      { key: 'roomNumber', label: 'رقم الغرفة', example: '101' },
      { key: 'floor', label: 'الدور', example: 'الدور الأول' },
      { key: 'specialtyName', label: 'اسم التخصص', example: 'باطنة وقلب' },
      { key: 'status', label: 'الحالة (AVAILABLE/BUSY/MAINTENANCE)', example: 'AVAILABLE' },
      { key: 'notes', label: 'ملاحظات', example: '' },
    ],
  },
  {
    key: 'appointments',
    label: 'المواعيد والحجوزات',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'سجل مواعيد العيادات وحالات الحضور والانتظار',
    importable: false,
    supportsDateRange: true,
    columns: [
      { key: 'id', label: 'المعرف' },
      { key: 'appointmentDate', label: 'تاريخ الموعد' },
      { key: 'timeSlot', label: 'الوقت' },
      { key: 'patientName', label: 'اسم المريض' },
      { key: 'patientPhone', label: 'هاتف المريض' },
      { key: 'doctorName', label: 'الطبيب' },
      { key: 'specialtyName', label: 'التخصص' },
      { key: 'type', label: 'نوع الزيارة' },
      { key: 'status', label: 'الحالة' },
      { key: 'notes', label: 'ملاحظات' },
    ],
  },
  {
    key: 'invoices',
    label: 'الفواتير',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'سجل فواتير المرضى والإجماليات والخصومات والمدفوعات',
    importable: true,
    supportsDateRange: true,
    uniqueHint: 'يتم مطابقة التكرار برقم الفاتورة (ويتم ربط المريض بالاسم أو الهاتف)',
    columns: [
      { key: 'invoiceNumber', label: 'رقم الفاتورة', example: 'INV-1001' },
      { key: 'createdAt', label: 'التاريخ (YYYY-MM-DD)', example: '2026-03-01' },
      { key: 'patientName', label: 'اسم المريض', required: true, example: 'أحمد محمد علي' },
      { key: 'patientPhone', label: 'هاتف المريض', example: '01012345678' },
      { key: 'doctorName', label: 'الطبيب', example: 'د. خالد حمدي' },
      { key: 'specialtyName', label: 'التخصص', example: 'جلدية' },
      { key: 'subtotal', label: 'قبل الخصم', example: '500' },
      { key: 'discount', label: 'الخصم', example: '50' },
      { key: 'tax', label: 'الضريبة', example: '0' },
      { key: 'totalAmount', label: 'الإجمالي', required: true, example: '450' },
      { key: 'paidAmount', label: 'المدفوع', example: '450' },
      { key: 'status', label: 'الحالة (PAID/PARTIAL/NEW/CANCELLED)', example: 'PAID' },
      { key: 'notes', label: 'ملاحظات', example: '' },
    ],
  },
  {
    key: 'patient_debts',
    label: 'مديونيات المرضى',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description:
      'استيراد أرصدة ومديونيات المرضى المتبقية فقط وربطها مباشرة بشاشة المديونيات المستحقة وكشف حساب المريض',
    importable: true,
    supportsDateRange: true,
    uniqueHint:
      'يتم استيراد المديونيات المتبقية فقط (> 0) دون الفواتير المسددة، وتُربط تلقائياً بملف المريض وتظهر مباشرة في شاشة المديونيات المستحقة',
    columns: [
      { key: 'referenceNumber', label: 'رقم المديونية / المرجع', example: 'DEBT-1001' },
      { key: 'patientFileNumber', label: 'رقم ملف المريض', example: 'P-0001' },
      { key: 'patientName', label: 'اسم المريض', required: true, example: 'أحمد محمد علي' },
      { key: 'patientPhone', label: 'هاتف المريض', example: '01012345678' },
      { key: 'debtAmount', label: 'مبلغ المديونية', required: true, example: '500' },
      { key: 'createdAt', label: 'تاريخ المديونية (YYYY-MM-DD)', example: '2026-03-01' },
      { key: 'doctorName', label: 'الطبيب', example: 'د. خالد حمدي' },
      { key: 'specialtyName', label: 'التخصص', example: 'جلدية' },
      { key: 'notes', label: 'ملاحظات / البيان', example: 'مديونية مرحلة' },
    ],
  },
  {
    key: 'payments',
    label: 'المدفوعات وإيصالات التحصيل',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'دفعات المرضى وأرقام الإيصالات والخزائن وطرق الدفع',
    importable: true,
    supportsDateRange: true,
    uniqueHint: 'يتم مطابقة التكرار برقم الإيصال (وربط الدفعة برقم الفاتورة)',
    columns: [
      { key: 'receiptNumber', label: 'رقم الإيصال', example: 'REC-1001' },
      { key: 'paidAt', label: 'تاريخ السداد (YYYY-MM-DD)', example: '2026-03-01' },
      { key: 'invoiceNumber', label: 'رقم الفاتورة', required: true, example: 'INV-1001' },
      { key: 'safeName', label: 'الخزينة', example: 'الخزينة الرئيسية' },
      { key: 'paymentMethodName', label: 'طريقة الدفع', example: 'نقدي' },
      { key: 'amount', label: 'المبلغ', required: true, example: '450' },
    ],
  },
  {
    key: 'doctor_ledgers',
    label: 'مستحقات الأطباء',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'كشوف حساب الأطباء من مستحقات وعمولات ودفعات مسددة وخصومات',
    importable: true,
    supportsDateRange: true,
    uniqueHint: 'يتم مطابقة التكرار بالطبيب والتاريخ ونوع الحركة والمبلغ',
    columns: [
      { key: 'createdAt', label: 'التاريخ (YYYY-MM-DD)', example: '2026-03-01' },
      { key: 'doctorName', label: 'اسم الطبيب', required: true, example: 'د. خالد حمدي' },
      { key: 'doctorPhone', label: 'هاتف الطبيب', example: '01066116150' },
      { key: 'invoiceNumber', label: 'رقم الفاتورة', example: 'INV-1001' },
      { key: 'type', label: 'نوع الحركة (EARNING/PAYOUT/DEDUCTION)', example: 'EARNING' },
      { key: 'amount', label: 'المبلغ', required: true, example: '250' },
      { key: 'notes', label: 'البيان / ملاحظات', example: 'نسبة الكشف الطبي' },
    ],
  },
  {
    key: 'expenses',
    label: 'المصروفات',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'سجل سندات الصرف والمصروفات التشغيلية وربطها بالبنود والخزائن',
    importable: true,
    supportsDateRange: true,
    uniqueHint: 'يتم مطابقة التكرار برقم السند أو البند والتاريخ والمبلغ والبيان',
    columns: [
      { key: 'voucherNo', label: 'رقم السند', example: 'EXP-1001' },
      { key: 'expenseDate', label: 'التاريخ (YYYY-MM-DD)', example: '2026-03-01' },
      { key: 'categoryName', label: 'بند المصروف', example: 'كهرباء ومياه ومرافق' },
      { key: 'safeName', label: 'الخزينة', example: 'الخزينة الرئيسية' },
      { key: 'amount', label: 'المبلغ', required: true, example: '1250' },
      { key: 'description', label: 'البيان', example: 'فاتورة كهرباء شهر مارس' },
    ],
  },
  {
    key: 'expense_categories',
    label: 'بنود المصروفات',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'شجرة وتصنيفات بنود المصروفات المالية',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار باسم البند',
    columns: [
      { key: 'name', label: 'اسم البند', required: true, example: 'فواتير الكهرباء والمياه' },
      { key: 'isActive', label: 'نشط (true/false)', example: 'true' },
    ],
  },
  {
    key: 'safes',
    label: 'الخزائن والأرصدة',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'الخزائن النقدية والبنكية والمحافظ وأرصدتها الحالية',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'name', label: 'اسم الخزينة' },
      { key: 'type', label: 'النوع' },
      { key: 'currentBalance', label: 'الرصيد الحالي' },
      { key: 'isLinkedToAccounts', label: 'مرتبطة بالحسابات' },
      { key: 'isActive', label: 'نشطة' },
      { key: 'notes', label: 'ملاحظات' },
    ],
  },
  {
    key: 'fixed_assets',
    label: 'الأصول الثابتة',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'سجل الأجهزة والمعدات والأثاث وتكلفة الشراء والإهلاك',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار بكود الأصل أو الاسم والرقم التسلسلي',
    columns: [
      { key: 'assetCode', label: 'كود الأصل', example: 'AST-001' },
      { key: 'name', label: 'اسم الأصل', required: true, example: 'جهاز سونار رباعي الأبعاد' },
      { key: 'category', label: 'التصنيف (MEDICAL_EQUIPMENT/CLINIC_FURNITURE/IT_HARDWARE/OTHER)', example: 'MEDICAL_EQUIPMENT' },
      { key: 'location', label: 'الموقع', example: 'عيادة النساء والتوليد' },
      { key: 'purchaseDate', label: 'تاريخ الشراء (YYYY-MM-DD)', example: '2026-01-15' },
      { key: 'purchaseCost', label: 'تكلفة الشراء', required: true, example: '250000' },
      { key: 'salvageValue', label: 'القيمة التخريدية', example: '25000' },
      { key: 'usefulLifeYears', label: 'العمر الإنتاجي (سنوات)', example: '7' },
      { key: 'serialNumber', label: 'الرقم التسلسلي', example: 'SN-998812' },
      { key: 'status', label: 'الحالة (ACTIVE/MAINTENANCE/DISPOSED)', example: 'ACTIVE' },
      { key: 'notes', label: 'ملاحظات', example: '' },
    ],
  },
  {
    key: 'financial_budgets',
    label: 'الميزانيات التقديرية',
    category: 'FINANCE',
    categoryLabel: 'الحسابات والمالية',
    description: 'خطط الميزانيات الشهرية والسنوية للإيرادات والمصروفات',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'title', label: 'عنوان الميزانية' },
      { key: 'period', label: 'الفترة' },
      { key: 'type', label: 'النوع' },
      { key: 'plannedAmount', label: 'المخطط' },
      { key: 'manualActualAmount', label: 'الفعلي اليدوي' },
      { key: 'status', label: 'الحالة' },
      { key: 'notes', label: 'ملاحظات' },
    ],
  },
  {
    key: 'inventory_items',
    label: 'أصناف المخزن والمستلزمات',
    category: 'INVENTORY',
    categoryLabel: 'المخزن والتجهيزات',
    description: 'دليل المستلزمات الطبية والأرصدة والتكلفة والحد الأدنى',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار بكود الصنف SKU أو اسم الصنف',
    columns: [
      { key: 'sku', label: 'كود الصنف (SKU)', example: 'MED-001' },
      { key: 'name', label: 'اسم الصنف', required: true, example: 'قفازات طبية مقاس M' },
      { key: 'unit', label: 'الوحدة', example: 'علبة' },
      { key: 'minStockAlert', label: 'حد التنبيه الأدنى', example: '10' },
      { key: 'mainStockQty', label: 'الرصيد الحالي', example: '50' },
      { key: 'unitCost', label: 'تكلفة الوحدة', example: '120' },
      { key: 'isActive', label: 'نشط (true/false)', example: 'true' },
    ],
  },
  {
    key: 'packages_offers',
    label: 'الباقات والعروض',
    category: 'CLINICAL',
    categoryLabel: 'العيادات والمرضى',
    description: 'الباقات العلاجية والعروض الترويجية والخصومات',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'code', label: 'الكود' },
      { key: 'name', label: 'الاسم' },
      { key: 'kind', label: 'النوع' },
      { key: 'originalPrice', label: 'السعر الأصلي' },
      { key: 'finalPrice', label: 'السعر النهائي' },
      { key: 'sessionsCount', label: 'عدد الجلسات' },
      { key: 'isActive', label: 'نشط' },
    ],
  },
  {
    key: 'departments',
    label: 'الأقسام الإدارية',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'هيكل الأقسام والإدارات داخل المركز الطبي',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار باسم القسم',
    columns: [
      { key: 'name', label: 'اسم القسم', required: true, example: 'الاستقبال وخدمة المرضى' },
      { key: 'managerName', label: 'مدير القسم', example: 'أ. كريم حسن' },
      { key: 'description', label: 'الوصف', example: 'إدارة الحجوزات واستقبال المرضى' },
    ],
  },
  {
    key: 'users',
    label: 'الموظفون والمستخدمون',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'بيانات الموظفين والأدوار والرواتب الأساسية وأرقام البصمة (بدون كلمات المرور)',
    importable: true,
    supportsDateRange: false,
    uniqueHint: 'يتم مطابقة التكرار بالبريد الإلكتروني أو رقم الهاتف أو الاسم الكامل',
    columns: [
      { key: 'fullName', label: 'الاسم الكامل', required: true, example: 'محمد أحمد حسن' },
      { key: 'email', label: 'البريد الإلكتروني', example: 'mohamed@clinic.com' },
      { key: 'phone', label: 'الهاتف', example: '01099887766' },
      { key: 'role', label: 'الدور (RECEPTIONIST/ACCOUNTANT/MANAGER/STAFF)', example: 'RECEPTIONIST' },
      { key: 'department', label: 'القسم', example: 'الاستقبال' },
      { key: 'jobTitle', label: 'المسمى الوظيفي', example: 'موظف استقبال' },
      { key: 'biometricId', label: 'رقم البصمة', example: '101' },
      { key: 'baseSalary', label: 'الراتب الأساسي', example: '6500' },
      { key: 'isActive', label: 'نشط (true/false)', example: 'true' },
    ],
  },
  {
    key: 'hr_payroll',
    label: 'السلف والمرتبات',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'سجل صرف الرواتب الشهرية وسلف الموظفين والمكافآت المرتبطة بالخزينة',
    importable: true,
    supportsDateRange: true,
    uniqueHint: 'يتم مطابقة التكرار برقم السند أو الموظف والتاريخ والنوع والمبلغ',
    columns: [
      { key: 'voucherNo', label: 'رقم السند', example: 'PAY-1001' },
      { key: 'expenseDate', label: 'تاريخ الصرف (YYYY-MM-DD)', example: '2026-03-01' },
      { key: 'employeeName', label: 'اسم الموظف', required: true, example: 'محمد أحمد حسن' },
      { key: 'paymentType', label: 'النوع (SALARY/ADVANCE/BONUS)', example: 'SALARY' },
      { key: 'amount', label: 'المبلغ', required: true, example: '5000' },
      { key: 'safeName', label: 'الخزينة', example: 'الخزينة الرئيسية' },
      { key: 'notes', label: 'ملاحظات', example: 'راتب شهر مارس' },
    ],
  },
  {
    key: 'hr_incentives',
    label: 'الحوافز والجزاءات',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'المكافآت والبدلات والخصومات الشهرية للموظفين',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'month', label: 'الشهر' },
      { key: 'employeeName', label: 'الموظف' },
      { key: 'type', label: 'النوع' },
      { key: 'title', label: 'البيان' },
      { key: 'amount', label: 'المبلغ' },
      { key: 'status', label: 'الحالة' },
      { key: 'notes', label: 'ملاحظات' },
    ],
  },
  {
    key: 'hr_daily_tasks',
    label: 'المهام اليومية الخاصة',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'سجل تكليفات المهام اليومية الخاصة للموظفين والأقسام',
    importable: false,
    supportsDateRange: true,
    columns: [
      { key: 'taskDate', label: 'التاريخ' },
      { key: 'title', label: 'عنوان المهمة' },
      { key: 'targetType', label: 'نطاق التكليف' },
      { key: 'departmentName', label: 'القسم' },
      { key: 'priority', label: 'الأولوية' },
      { key: 'points', label: 'النقاط' },
      { key: 'status', label: 'الحالة' },
    ],
  },
  {
    key: 'hr_point_transactions',
    label: 'سجل نقاط الحوافز',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'حركات نقاط المهام والفواتير والمرتجعات لكل موظف',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'month', label: 'الشهر' },
      { key: 'employeeName', label: 'الموظف' },
      { key: 'sourceType', label: 'المصدر' },
      { key: 'title', label: 'البيان' },
      { key: 'points', label: 'النقاط' },
      { key: 'pointValueSnapshot', label: 'قيمة النقطة' },
      { key: 'notes', label: 'ملاحظات' },
    ],
  },
  {
    key: 'hr_department_schedules',
    label: 'جداول عمل الأقسام',
    category: 'HR',
    categoryLabel: 'الموارد البشرية',
    description: 'جداول الورديات والمواعيد الأسبوعية لجميع الأقسام',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'departmentName', label: 'القسم' },
      { key: 'staffName', label: 'الموظف' },
      { key: 'day', label: 'اليوم' },
      { key: 'shiftType', label: 'الوردية' },
      { key: 'startTime', label: 'من' },
      { key: 'endTime', label: 'إلى' },
      { key: 'location', label: 'الموقع' },
    ],
  },
  {
    key: 'government_licenses',
    label: 'التراخيص الحكومية',
    category: 'SYSTEM',
    categoryLabel: 'الإدارة والامتثال',
    description: 'سجل تراخيص المنشأة وتواريخ الإصدار والانتهاء',
    importable: false,
    supportsDateRange: false,
    columns: [
      { key: 'title', label: 'عنوان الترخيص' },
      { key: 'category', label: 'التصنيف' },
      { key: 'licenseNumber', label: 'رقم الترخيص' },
      { key: 'issueDate', label: 'تاريخ الإصدار' },
      { key: 'expiryDate', label: 'تاريخ الانتهاء' },
      { key: 'renewalCost', label: 'تكلفة التجديد' },
      { key: 'status', label: 'الحالة' },
    ],
  },
];

export const DATA_MODULE_MAP = new Map<DataModuleKey, DataModuleDefinition>(
  DATA_MODULE_DEFINITIONS.map((m) => [m.key, m])
);

export const IMPORTABLE_MODULES = DATA_MODULE_DEFINITIONS.filter((m) => m.importable);

export interface BackupPolicyConfig {
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'MANUAL';
  reminderDays: number;
  includeAuditLogs: boolean;
  lastBackupAt: string | null;
  lastBackupBy: string | null;
  lastBackupRecords: number;
  notes: string;
}

export const DEFAULT_BACKUP_POLICY: BackupPolicyConfig = {
  frequency: 'WEEKLY',
  reminderDays: 7,
  includeAuditLogs: false,
  lastBackupAt: null,
  lastBackupBy: null,
  lastBackupRecords: 0,
  notes: '',
};

export function sanitizeBackupPolicy(raw: unknown): BackupPolicyConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_BACKUP_POLICY };
  }
  const obj = raw as Record<string, unknown>;
  const freqRaw = String(obj.frequency || 'WEEKLY').toUpperCase();
  const frequency: BackupPolicyConfig['frequency'] =
    freqRaw === 'DAILY' || freqRaw === 'WEEKLY' || freqRaw === 'MONTHLY' || freqRaw === 'MANUAL'
      ? freqRaw
      : 'WEEKLY';

  const reminderNum = Number(obj.reminderDays);
  const reminderDays =
    Number.isFinite(reminderNum) && reminderNum >= 1 && reminderNum <= 90
      ? Math.round(reminderNum)
      : frequency === 'DAILY'
      ? 1
      : frequency === 'MONTHLY'
      ? 30
      : 7;

  return {
    frequency,
    reminderDays,
    includeAuditLogs: Boolean(obj.includeAuditLogs),
    lastBackupAt:
      typeof obj.lastBackupAt === 'string' && obj.lastBackupAt.trim()
        ? obj.lastBackupAt.trim()
        : null,
    lastBackupBy:
      typeof obj.lastBackupBy === 'string' && obj.lastBackupBy.trim()
        ? obj.lastBackupBy.trim().slice(0, 120)
        : null,
    lastBackupRecords:
      Number.isFinite(Number(obj.lastBackupRecords)) && Number(obj.lastBackupRecords) >= 0
        ? Math.round(Number(obj.lastBackupRecords))
        : 0,
    notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 400) : '',
  };
}

export interface DataManagementTableStat {
  key: string;
  label: string;
  category: string;
  count: number;
}

export interface DataManagementAuditEntry {
  id: string;
  action: string;
  entity: string;
  actorName: string;
  summary: string;
  createdAt: string;
}

export interface DataManagementDashboardPayload {
  totalRecords: number;
  totalTables: number;
  activeTablesCount: number;
  tableCounts: Record<string, number>;
  tableStats: DataManagementTableStat[];
  policy: BackupPolicyConfig;
  recentLogs: DataManagementAuditEntry[];
  canRestore: boolean;
  canImport: boolean;
  canBackup: boolean;
}

export interface ImportPreviewRow {
  rowNumber: number;
  status: 'NEW' | 'DUPLICATE_SKIP' | 'DUPLICATE_UPDATE' | 'ERROR';
  message: string;
  preview: Record<string, string>;
}

export interface ImportResultPayload {
  module: ImportableModuleKey;
  dryRun: boolean;
  duplicatePolicy: 'SKIP' | 'UPDATE';
  totalRows: number;
  validNewCount: number;
  duplicateCount: number;
  errorCount: number;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  rows: ImportPreviewRow[];
}

export interface BackupValidationPayload {
  valid: boolean;
  checksumVerified: boolean;
  version: string;
  createdAt: string;
  centerName: string;
  createdBy: string;
  totalRecords: number;
  tables: {
    key: string;
    label: string;
    backupCount: number;
    currentCount: number;
  }[];
  warnings: string[];
}

// ============================================================================
// PERMISSIONS HELPERS
// ============================================================================

export function checkDataManagementPermission(
  dbUser: { role: string; permissions?: unknown },
  action: 'view' | 'export' | 'import' | 'backup' | 'restore'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  const sub = eff.subModules['settings:maintenance-tools'];

  if (action === 'restore') {
    return Boolean(sub?.delete);
  }
  if (action === 'backup') {
    return Boolean(sub?.create || sub?.edit);
  }
  if (action === 'import') {
    return Boolean(sub?.create || sub?.edit);
  }
  if (action === 'export') {
    return Boolean(sub?.view) || Boolean(eff.critical.exportReports);
  }
  return Boolean(sub?.view);
}

// ============================================================================
// SAFE CSV GENERATOR (UTF-8 BOM + FORMULA INJECTION NEUTRALIZATION)
// ============================================================================

const SAFE_NEGATIVE_NUM = /^-\d+(\.\d+)?$/;

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str =
    value instanceof Date
      ? value.toISOString()
      : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);

  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (
    str.length > 0 &&
    /^[=+\-@\t\r]/.test(str) &&
    !SAFE_NEGATIVE_NUM.test(str)
  ) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function rowsToCsv(
  columns: { key: string; label: string }[],
  rows: Record<string, unknown>[],
  useArabicHeaders = false
): string {
  const headerLine = columns
    .map((col) => sanitizeCsvCell(useArabicHeaders ? col.label : col.key))
    .join(',');

  const dataLines = rows.map((row) =>
    columns.map((col) => sanitizeCsvCell(row[col.key])).join(',')
  );

  // UTF-8 BOM ensures Microsoft Excel opens Arabic text cleanly without garbling
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

export function buildImportTemplateCsv(moduleKey: ImportableModuleKey): string {
  const def = DATA_MODULE_MAP.get(moduleKey);
  if (!def) return '';
  const exampleRow: Record<string, unknown> = {};
  for (const col of def.columns) {
    exampleRow[col.key] = col.example ?? '';
  }
  return rowsToCsv(def.columns, [exampleRow], false);
}

// ============================================================================
// RFC-4180 CSV PARSER (Handles quoted commas, Arabic UTF-8, BOM, CRLF)
// ============================================================================

export function parseCsvText(input: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const text = input.replace(/^\uFEFF/, '');
  // Auto-detect delimiter (comma, semicolon for Arabic Windows Excel, or tab)
  const firstLine = (text.split(/\r?\n/)[0] || '').replace(/"[^"]*"/g, '');
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter =
    semiCount > commaCount && semiCount >= tabCount
      ? ';'
      : tabCount > commaCount && tabCount > semiCount
        ? '\t'
        : ',';

  const matrix: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        matrix.push(currentRow);
        currentRow = [];
        currentCell = '';
        i += 1;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        matrix.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    matrix.push(currentRow);
  }

  const nonEmpty = matrix.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const headers = nonEmpty[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const values = nonEmpty[i];
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      record[key] = (values[c] ?? '').trim();
    }
    rows.push(record);
  }

  return { headers, rows };
}

export function formatBackupDateLabel(iso: string | null): string {
  if (!iso) return 'لم يتم بعد';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'غير معروف';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

// ============================================================================
// EXTERNAL JSON / BACKUP FORMAT NORMALIZATION
// Supports:
// - Standard object arrays: [{ "الاسم": "...", "التخصص": "..." }]
// - Entry-tuple arrays (Object.entries exports): [[["الاسم", "..."], ["التخصص", "..."]]]
// - Wrapped payloads: { rows: [...] }, { data: [...] }, { doctors: [...] }
// - UTF-8 BOM prefixed JSON text
// ============================================================================

export function stripUtf8Bom(input: string): string {
  return input.replace(/^\uFEFF/, '');
}

function isKeyValueTupleArray(value: unknown): value is [unknown, unknown][] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every(
    (pair) =>
      Array.isArray(pair) &&
      pair.length === 2 &&
      typeof pair[0] === 'string' &&
      pair[0].trim().length > 0
  );
}

export function convertExternalRowEntry(
  entry: unknown
): Record<string, unknown> | null {
  if (!entry || typeof entry !== 'object') return null;

  if (Array.isArray(entry)) {
    if (!isKeyValueTupleArray(entry)) return null;
    const obj: Record<string, unknown> = {};
    for (const [k, v] of entry) {
      const key = String(k).trim();
      if (key) obj[key] = v;
    }
    return Object.keys(obj).length > 0 ? obj : null;
  }

  return entry as Record<string, unknown>;
}

export function normalizeExternalJsonRows(
  parsed: unknown
): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    // Handle a single record serialized directly as [[key, val], [key, val]]
    if (isKeyValueTupleArray(parsed)) {
      const single = convertExternalRowEntry(parsed);
      return single ? [single] : [];
    }
    const rows: Record<string, unknown>[] = [];
    for (const item of parsed) {
      const row = convertExternalRowEntry(item);
      if (row) rows.push(row);
    }
    return rows;
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    for (const wrapperKey of ['rows', 'data', 'items', 'records', 'list']) {
      if (Array.isArray(obj[wrapperKey])) {
        return normalizeExternalJsonRows(obj[wrapperKey]);
      }
    }
    // Single array property wrapper like { doctors: [...] }
    const arrayKeys = Object.keys(obj).filter((k) => Array.isArray(obj[k]));
    if (arrayKeys.length === 1) {
      return normalizeExternalJsonRows(obj[arrayKeys[0]]);
    }
    // Single-table backup wrapper like { tables: { doctors: [...] } }
    if (obj.tables && typeof obj.tables === 'object' && !Array.isArray(obj.tables)) {
      const tablesObj = obj.tables as Record<string, unknown>;
      const nonEmptyKeys = Object.keys(tablesObj).filter(
        (k) => Array.isArray(tablesObj[k]) && (tablesObj[k] as unknown[]).length > 0
      );
      if (nonEmptyKeys.length === 1) {
        return normalizeExternalJsonRows(tablesObj[nonEmptyKeys[0]]);
      }
    }
  }

  return [];
}

export function normalizeArabicHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Arabic diacritics & tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

const PLACEHOLDER_PHONE_VALUES = new Set([
  '',
  '-',
  '--',
  '---',
  'n/a',
  'na',
  'none',
  'null',
  'nil',
  'غير متوفر',
  'غير متاح',
  'غير موجود',
  'غير معروف',
  'غير محدد',
  'لا يوجد',
  'لايوجد',
  'بدون',
  'بدون رقم',
  'بدون هاتف',
  'لا يوجد رقم',
  'لا يوجد هاتف',
]);

export function normalizePatientNameForMatch(name: string): string {
  return normalizeArabicHeaderKey(name);
}

export function normalizePatientPhoneForImport(raw: string | null | undefined): {
  stored: string;
  matchKey: string | null;
  isPlaceholder: boolean;
} {
  const cleanedRaw = String(raw ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, ' ')
    .trim();

  const normalizedLabel = normalizeArabicHeaderKey(cleanedRaw);
  const digitsOnly = cleanedRaw.replace(/\D/g, '');

  if (
    !cleanedRaw ||
    PLACEHOLDER_PHONE_VALUES.has(normalizedLabel) ||
    (digitsOnly.length > 0 && /^0+$/.test(digitsOnly))
  ) {
    return {
      stored: 'غير متوفر',
      matchKey: null,
      isPlaceholder: true,
    };
  }

  // Strip spaces/dashes/parens inside numeric phone numbers like "+20 10 02111798" or "0 10 03104181"
  const compact = /^[\d+\s().-]+$/.test(cleanedRaw)
    ? cleanedRaw.replace(/[\s().-]+/g, '')
    : cleanedRaw;

  let matchKey = digitsOnly;
  if (matchKey.startsWith('0020') && matchKey.length === 14) {
    matchKey = `0${matchKey.slice(4)}`;
  } else if (matchKey.startsWith('20') && matchKey.length === 12) {
    matchKey = `0${matchKey.slice(2)}`;
  }

  return {
    stored: compact || cleanedRaw,
    matchKey: matchKey || normalizedLabel,
    isPlaceholder: false,
  };
}

export function normalizePatientGender(raw: string | null | undefined): 'MALE' | 'FEMALE' | null {
  const norm = normalizeArabicHeaderKey(String(raw ?? ''));
  if (!norm) return null;
  if (['female', 'f', 'انثي', 'انثى', 'سيده', 'بنت', 'امراه'].includes(norm)) {
    return 'FEMALE';
  }
  if (['male', 'm', 'ذكر', 'رجل', 'ولد'].includes(norm)) {
    return 'MALE';
  }
  return null;
}

export function detectExternalModuleKey(
  rows: Record<string, unknown>[],
  fileName?: string
): ImportableModuleKey | null {
  const sampleKeys = new Set<string>();
  for (const row of rows.slice(0, 15)) {
    for (const k of Object.keys(row)) {
      sampleKeys.add(normalizeArabicHeaderKey(k));
    }
  }

  const hasAny = (...candidates: string[]) =>
    candidates.some((c) => sampleKeys.has(normalizeArabicHeaderKey(c)));

  // 1. Filename hint when strongly matching
  const fname = normalizeArabicHeaderKey(fileName || '');

  // Patient Debts / Receivables signature (prioritize over full invoices & patients)
  if (
    fname.includes('debt') ||
    fname.includes('receivable') ||
    fname.includes('مديوني') ||
    fname.includes('ديون')
  ) {
    return 'patient_debts';
  }

  if (
    hasAny(
      'المديونيه',
      'مديونيه',
      'مبلغ المديونيه',
      'قيمه المديونيه',
      'اجمالي المديونيه',
      'صافي المديونيه',
      'الرصيد المستحق',
      'الرصيد المتبقي',
      'المبلغ المتبقي',
      'debt',
      'debts',
      'debt_amount',
      'debtamount',
      'balance_due',
      'balancedue',
      'due_amount',
      'remaining_amount',
      'unpaid_amount',
      'total_debt'
    ) &&
    hasAny('اسم المريض', 'المريض', 'الاسم', 'الاسم الكامل', 'patientname', 'patient_name', 'patient', 'fullname', 'full_name', 'name') &&
    !hasAny('الحساسيه', 'allergies', 'تاريخ الميلاد', 'birthdate', 'birth_date', 'فصيله الدم')
  ) {
    return 'patient_debts';
  }

  // Payments signature (receipt number or payment method + invoice number)
  if (
    hasAny('رقم الايصال', 'receiptnumber', 'receipt_number', 'طريقه الدفع', 'paymentmethod', 'paymentmethodname', 'payment_method') &&
    hasAny('رقم الفاتوره', 'invoicenumber', 'invoice_number', 'المبلغ', 'amount')
  ) {
    return 'payments';
  }

  // Invoices signature
  if (
    hasAny('رقم الفاتوره', 'invoicenumber', 'invoice_number', 'قبل الخصم', 'subtotal') &&
    hasAny('الاجمالي', 'totalamount', 'total_amount', 'المدفوع', 'paidamount', 'paid_amount', 'اسم المريض', 'المريض')
  ) {
    return 'invoices';
  }

  // Doctor ledgers / dues signature
  if (
    hasAny('الطبيب', 'اسم الطبيب', 'الدكتور', 'doctorname', 'doctor_name', 'doctor') &&
    hasAny(
      'مستحقات',
      'المستحق',
      'صافي المستحق',
      'المبلغ المستحق',
      'اجمالي المستحقات',
      'نصيب الطبيب',
      'حصه الطبيب',
      'نوع الحركه',
      'ledger',
      'عموله',
      'العموله',
      'commission',
      'المتبقي',
      'الرصيد',
      'المدفوع',
      'المنصرف',
      'المبلغ',
      'amount',
      'dues',
      'payout'
    ) &&
    !hasAny('اسم المريض', 'المريض', 'patientname', 'patient_name', 'رقم الفاتوره', 'invoicenumber')
  ) {
    return 'doctor_ledgers';
  }

  if (
    hasAny('مستحقات', 'المستحق', 'نوع الحركه', 'ledger', 'عموله', 'العموله', 'commission', 'نصيب الطبيب', 'حصه الطبيب') &&
    hasAny('الطبيب', 'اسم الطبيب', 'الدكتور', 'الاسم', 'doctorname', 'doctor_name', 'doctor')
  ) {
    return 'doctor_ledgers';
  }

  // HR Payroll & Advances signature
  if (
    hasAny('اسم الموظف', 'الموظف', 'employeename', 'employee_name') &&
    hasAny('المبلغ', 'amount', 'سلفه', 'النوع', 'paymenttype', 'payment_type') &&
    !hasAny('الدور', 'role', 'الراتب الاساسي', 'basesalary', 'base_salary')
  ) {
    return 'hr_payroll';
  }

  // Expenses signature (voucher / category / expense date + amount, without employee/patient/invoice)
  if (
    hasAny('بند المصروف', 'رقم السند', 'تاريخ المصروف', 'تاريخ الصرف', 'voucherno', 'voucher_no', 'expensedate', 'expense_date', 'categoryname', 'category_name', 'نوع المصروف', 'المصروف') &&
    hasAny('المبلغ', 'amount', 'القيمه', 'التكلفه', 'الاجمالي', 'total', 'value') &&
    !hasAny('اسم الموظف', 'الموظف', 'employeename', 'employee_name', 'اسم المريض', 'المريض', 'patientname', 'patient_name')
  ) {
    return 'expenses';
  }

  // Users / Employees signature
  if (
    hasAny('المسمي الوظيفي', 'jobtitle', 'job_title', 'الراتب الاساسي', 'basesalary', 'base_salary', 'رقم البصمه', 'biometricid', 'biometric_id') ||
    (hasAny('الدور', 'role') && hasAny('الاسم', 'الاسم الكامل', 'fullname', 'full_name'))
  ) {
    return 'users';
  }

  // Doctors signature: specialty + name/license/salary (without service price/code)
  if (
    hasAny('التخصص', 'اسم التخصص', 'specialty', 'specialtyname', 'specialty_name') &&
    hasAny('الاسم', 'اسم الطبيب', 'fullname', 'full_name', 'رقم الترخيص', 'licensenumber', 'license_number', 'الراتب الشهري') &&
    !hasAny('السعر', 'price', 'كود الخدمه', 'اسم الخدمه')
  ) {
    return 'doctors';
  }

  // Services signature
  if (
    hasAny('اسم الخدمه', 'كود الخدمه', 'service_name', 'sessionscount', 'sessions_count') ||
    (hasAny('السعر', 'price') && hasAny('التخصص', 'اسم التخصص', 'specialtyname', 'specialty_name'))
  ) {
    return 'services';
  }

  // Patients signature
  if (
    hasAny('رقم الملف', 'filenumber', 'file_number', 'الحساسيه', 'allergies', 'الامراض المزمنه', 'chronicdiseases', 'chronic_diseases', 'الرقم القومي', 'nationalid', 'national_id', 'نقاط الولاء')
  ) {
    return 'patients';
  }

  // Inventory items signature
  if (
    hasAny('كود الصنف', 'اسم الصنف', 'sku', 'mainstockqty', 'main_stock_qty', 'minstockalert', 'min_stock_alert', 'unitcost', 'unit_cost', 'تاريخ الصلاحيه', 'الرصيد الحالي')
  ) {
    return 'inventory_items';
  }

  // Fixed assets signature
  if (
    hasAny('كود الاصل', 'اسم الاصل', 'assetcode', 'asset_code', 'purchasecost', 'purchase_cost', 'العمر الانتاجي')
  ) {
    return 'fixed_assets';
  }

  // Clinic rooms signature
  if (
    hasAny('اسم الغرفه', 'رقم الغرفه', 'roomnumber', 'room_number', 'الدور', 'floor')
  ) {
    return 'clinic_rooms';
  }

  // Specialties signature
  if (hasAny('اسم التخصص', 'عياده اسنان', 'isdental', 'is_dental')) {
    return 'specialties';
  }

  // Expense categories signature (without amount column)
  if (hasAny('اسم البند', 'بند المصروف') && !hasAny('المبلغ', 'amount', 'القيمه')) {
    return 'expense_categories';
  }

  // Departments signature
  if (hasAny('اسم القسم', 'كود القسم')) {
    return 'departments';
  }

  // Fallback to filename
  if (fname.includes('payment') || fname.includes('receipt') || fname.includes('مدفوع') || fname.includes('ايصال')) return 'payments';
  if (fname.includes('invoice') || fname.includes('فاتور') || fname.includes('فواتير')) return 'invoices';
  if (fname.includes('ledger') || fname.includes('dues') || fname.includes('commission') || fname.includes('payout') || fname.includes('مستحق') || fname.includes('عمول')) return 'doctor_ledgers';
  if (fname.includes('payroll') || fname.includes('salar') || fname.includes('advance') || fname.includes('سلف') || fname.includes('مرتب') || fname.includes('رواتب')) return 'hr_payroll';
  if (fname.includes('expense_categor') || fname.includes('بنود')) return 'expense_categories';
  if (fname.includes('expense') || fname.includes('مصروف') || fname.includes('صرف')) return 'expenses';
  if (fname.includes('employee') || fname.includes('staff') || fname.includes('user') || fname.includes('موظف')) return 'users';
  if (fname.includes('doctor') || fname.includes('اطباء') || fname.includes('طبيب')) return 'doctors';
  if (fname.includes('patient') || fname.includes('مرضي') || fname.includes('مريض')) return 'patients';
  if (fname.includes('service') || fname.includes('خدمات')) return 'services';
  if (fname.includes('specialt') || fname.includes('تخصص')) return 'specialties';
  if (fname.includes('inventory') || fname.includes('item') || fname.includes('اصناف') || fname.includes('مخزن')) return 'inventory_items';
  if (fname.includes('room') || fname.includes('غرف')) return 'clinic_rooms';
  if (fname.includes('department') || fname.includes('اقسام')) return 'departments';
  if (fname.includes('asset') || fname.includes('اصول')) return 'fixed_assets';

  return null;
}

