export interface CenterProfileConfig {
  centerName: string;
  englishName: string;
  logoUrl: string;
  phone: string;
  secondaryPhone: string;
  email: string;
  website: string;
  address: string;
  city: string;
  taxNumber: string;
  commercialRegister: string;
  licenseNumber: string;
  workingHours: string;
}

export interface NumberingTaxConfig {
  currency: string;
  defaultTaxRate: number;
  taxEnabled: boolean;
  taxInclusive: boolean;
  invoicePrefix: string;
  receiptPrefix: string;
  patientPrefix: string;
  appointmentPrefix: string;
  expensePrefix: string;
  numberDigits: number;
  nextInvoiceNumber: number;
  nextReceiptNumber: number;
  nextPatientNumber: number;
  nextExpenseNumber: number;
}

export interface PrintTemplatesConfig {
  defaultInvoiceFormat: 'THERMAL_80' | 'THERMAL_58' | 'A4' | 'A5';
  showLogo: boolean;
  showQrCode: boolean;
  showTaxNumber: boolean;
  showAddressPhone: boolean;
  showDoctorName: boolean;
  showPatientFileNumber: boolean;
  invoiceHeaderNote: string;
  invoiceFooterNote: string;
  receiptFooterNote: string;
  prescriptionHeader: string;
  prescriptionFooter: string;
  prescriptionShowVitals: boolean;
  prescriptionShowDiagnosis: boolean;
  prescriptionShowNextVisit: boolean;
  printFontSize: 'sm' | 'md' | 'lg';
}

export interface UnifiedCenterSettings {
  profile: CenterProfileConfig;
  numbering: NumberingTaxConfig;
  printTemplates: PrintTemplatesConfig;
  updatedAt: string | null;
}

export const DEFAULT_CENTER_PROFILE: CenterProfileConfig = {
  centerName: 'المركز الطبي المتكامل',
  englishName: 'Integrated Medical Center',
  logoUrl: '',
  phone: '',
  secondaryPhone: '',
  email: '',
  website: '',
  address: '',
  city: '',
  taxNumber: '',
  commercialRegister: '',
  licenseNumber: '',
  workingHours: 'يومياً من 9:00 صباحاً حتى 10:00 مساءً',
};

export const DEFAULT_NUMBERING_TAX: NumberingTaxConfig = {
  currency: 'EGP',
  defaultTaxRate: 0,
  taxEnabled: false,
  taxInclusive: true,
  invoicePrefix: 'INV-',
  receiptPrefix: 'REC-',
  patientPrefix: 'PT-',
  appointmentPrefix: 'APT-',
  expensePrefix: 'EXP-',
  numberDigits: 5,
  nextInvoiceNumber: 1,
  nextReceiptNumber: 1,
  nextPatientNumber: 1,
  nextExpenseNumber: 1,
};

export function clampNumberDigits(val: unknown, fallback = 5): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(3, Math.min(8, n));
}

export function formatSequentialNumber(
  prefix: string,
  seq: number,
  digits = 5
): string {
  const safeSeq = Math.max(1, Math.floor(Number.isFinite(seq) ? seq : 1));
  const safeDigits = clampNumberDigits(digits, 5);
  return `${prefix}${String(safeSeq).padStart(safeDigits, '0')}`;
}

export const DEFAULT_PRINT_TEMPLATES: PrintTemplatesConfig = {
  defaultInvoiceFormat: 'THERMAL_80',
  showLogo: true,
  showQrCode: true,
  showTaxNumber: true,
  showAddressPhone: true,
  showDoctorName: true,
  showPatientFileNumber: true,
  invoiceHeaderNote: 'أهلاً بكم — نتمنى لكم دوام الصحة والعافية',
  invoiceFooterNote: 'يرجى الاحتفاظ بالإيصال للمراجعة أو الاسترداد خلال 14 يوماً.',
  receiptFooterNote: 'شكراً لزيارتكم — هذا السند صادر آلياً من نظام المركز.',
  prescriptionHeader: 'روشتة طبية معتمدة',
  prescriptionFooter: 'لا يُصرف الدواء إلا تحت إشراف الطبيب المختص — مع تمنياتنا بالشفاء العاجل.',
  prescriptionShowVitals: true,
  prescriptionShowDiagnosis: true,
  prescriptionShowNextVisit: true,
  printFontSize: 'md',
};

export const SUPPORTED_CURRENCIES = [
  { code: 'EGP', label: 'جنيه مصري (EGP / ج.م)', symbol: 'ج.م' },
  { code: 'SAR', label: 'ريال سعودي (SAR / ر.س)', symbol: 'ر.س' },
  { code: 'AED', label: 'درهم إماراتي (AED / د.إ)', symbol: 'د.إ' },
  { code: 'KWD', label: 'دينار كويتي (KWD / د.ك)', symbol: 'د.ك' },
  { code: 'QAR', label: 'ريال قطري (QAR / ر.ق)', symbol: 'ر.ق' },
  { code: 'JOD', label: 'دينار أردني (JOD / د.أ)', symbol: 'د.أ' },
  { code: 'USD', label: 'دولار أمريكي (USD / $)', symbol: '$' },
] as const;

export function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

export function str(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

export function bool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

export function num(val: unknown, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function isSafeLogoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractUnifiedSettings(row?: {
  centerName?: string | null;
  logoUrl?: string | null;
  phone?: string | null;
  address?: string | null;
  taxNumber?: string | null;
  currency?: string | null;
  defaultTaxRate?: number | null;
  invoicePrefix?: string | null;
  receiptPrefix?: string | null;
  printTemplates?: unknown;
  updatedAt?: Date | string | null;
} | null): UnifiedCenterSettings {
  const bag = asRecord(row?.printTemplates);
  const profileExt = asRecord(bag.centerProfileExt);
  const numberingExt = asRecord(bag.numberingExt);
  const printCfg = asRecord(bag.printConfig);

  const rawFormat = str(
    printCfg.defaultInvoiceFormat,
    DEFAULT_PRINT_TEMPLATES.defaultInvoiceFormat
  );
  const validFormat =
    rawFormat === 'THERMAL_80' ||
    rawFormat === 'THERMAL_58' ||
    rawFormat === 'A4' ||
    rawFormat === 'A5'
      ? rawFormat
      : DEFAULT_PRINT_TEMPLATES.defaultInvoiceFormat;

  const rawFont = str(printCfg.printFontSize, DEFAULT_PRINT_TEMPLATES.printFontSize);
  const validFont =
    rawFont === 'sm' || rawFont === 'md' || rawFont === 'lg' ? rawFont : 'md';

  const taxRate = num(row?.defaultTaxRate, DEFAULT_NUMBERING_TAX.defaultTaxRate);

  return {
    profile: {
      centerName: str(row?.centerName, DEFAULT_CENTER_PROFILE.centerName),
      englishName: str(profileExt.englishName, DEFAULT_CENTER_PROFILE.englishName),
      logoUrl: str(row?.logoUrl, ''),
      phone: str(row?.phone, ''),
      secondaryPhone: str(profileExt.secondaryPhone, ''),
      email: str(profileExt.email, ''),
      website: str(profileExt.website, ''),
      address: str(row?.address, ''),
      city: str(profileExt.city, ''),
      taxNumber: str(row?.taxNumber, ''),
      commercialRegister: str(profileExt.commercialRegister, ''),
      licenseNumber: str(profileExt.licenseNumber, ''),
      workingHours: str(profileExt.workingHours, DEFAULT_CENTER_PROFILE.workingHours),
    },
    numbering: {
      currency: str(row?.currency, DEFAULT_NUMBERING_TAX.currency),
      defaultTaxRate: Math.max(0, Math.min(100, taxRate)),
      taxEnabled: bool(numberingExt.taxEnabled, taxRate > 0),
      taxInclusive: bool(numberingExt.taxInclusive, DEFAULT_NUMBERING_TAX.taxInclusive),
      invoicePrefix: str(row?.invoicePrefix, DEFAULT_NUMBERING_TAX.invoicePrefix),
      receiptPrefix: str(row?.receiptPrefix, DEFAULT_NUMBERING_TAX.receiptPrefix),
      patientPrefix: str(numberingExt.patientPrefix, DEFAULT_NUMBERING_TAX.patientPrefix),
      appointmentPrefix: str(
        numberingExt.appointmentPrefix,
        DEFAULT_NUMBERING_TAX.appointmentPrefix
      ),
      expensePrefix: str(numberingExt.expensePrefix, DEFAULT_NUMBERING_TAX.expensePrefix),
      numberDigits: clampNumberDigits(
        numberingExt.numberDigits,
        DEFAULT_NUMBERING_TAX.numberDigits
      ),
      nextInvoiceNumber: Math.max(
        1,
        Math.floor(num(numberingExt.nextInvoiceNumber, DEFAULT_NUMBERING_TAX.nextInvoiceNumber))
      ),
      nextReceiptNumber: Math.max(
        1,
        Math.floor(num(numberingExt.nextReceiptNumber, DEFAULT_NUMBERING_TAX.nextReceiptNumber))
      ),
      nextPatientNumber: Math.max(
        1,
        Math.floor(num(numberingExt.nextPatientNumber, DEFAULT_NUMBERING_TAX.nextPatientNumber))
      ),
      nextExpenseNumber: Math.max(
        1,
        Math.floor(num(numberingExt.nextExpenseNumber, DEFAULT_NUMBERING_TAX.nextExpenseNumber))
      ),
    },
    printTemplates: {
      defaultInvoiceFormat: validFormat,
      showLogo: bool(printCfg.showLogo, DEFAULT_PRINT_TEMPLATES.showLogo),
      showQrCode: bool(printCfg.showQrCode, DEFAULT_PRINT_TEMPLATES.showQrCode),
      showTaxNumber: bool(printCfg.showTaxNumber, DEFAULT_PRINT_TEMPLATES.showTaxNumber),
      showAddressPhone: bool(
        printCfg.showAddressPhone,
        DEFAULT_PRINT_TEMPLATES.showAddressPhone
      ),
      showDoctorName: bool(printCfg.showDoctorName, DEFAULT_PRINT_TEMPLATES.showDoctorName),
      showPatientFileNumber: bool(
        printCfg.showPatientFileNumber,
        DEFAULT_PRINT_TEMPLATES.showPatientFileNumber
      ),
      invoiceHeaderNote: str(
        printCfg.invoiceHeaderNote,
        DEFAULT_PRINT_TEMPLATES.invoiceHeaderNote
      ),
      invoiceFooterNote: str(
        printCfg.invoiceFooterNote,
        DEFAULT_PRINT_TEMPLATES.invoiceFooterNote
      ),
      receiptFooterNote: str(
        printCfg.receiptFooterNote,
        DEFAULT_PRINT_TEMPLATES.receiptFooterNote
      ),
      prescriptionHeader: str(
        printCfg.prescriptionHeader,
        DEFAULT_PRINT_TEMPLATES.prescriptionHeader
      ),
      prescriptionFooter: str(
        printCfg.prescriptionFooter,
        DEFAULT_PRINT_TEMPLATES.prescriptionFooter
      ),
      prescriptionShowVitals: bool(
        printCfg.prescriptionShowVitals,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowVitals
      ),
      prescriptionShowDiagnosis: bool(
        printCfg.prescriptionShowDiagnosis,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowDiagnosis
      ),
      prescriptionShowNextVisit: bool(
        printCfg.prescriptionShowNextVisit,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowNextVisit
      ),
      printFontSize: validFont,
    },
    updatedAt: row?.updatedAt
      ? new Date(row.updatedAt).toISOString()
      : null,
  };
}
