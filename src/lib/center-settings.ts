export interface CenterProfileConfig {
  centerName: string;
  englishName: string;
  logoUrl: string;
  appLogoUrl: string;
  appIcon192: string;
  appIcon512: string;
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

export type PrescriptionPaperSize = 'A5' | 'A4';
export type PrescriptionHeaderStyle = 'modern-band' | 'classic' | 'minimal';
export type PrescriptionColorPresetId =
  | 'teal'
  | 'navy'
  | 'emerald'
  | 'indigo'
  | 'burgundy'
  | 'slate'
  | 'custom';

export interface PrescriptionColorPreset {
  id: Exclude<PrescriptionColorPresetId, 'custom'>;
  name: string;
  primary: string;
  accent: string;
  softBg: string;
  border: string;
}

export const PRESCRIPTION_COLOR_PRESETS: PrescriptionColorPreset[] = [
  {
    id: 'teal',
    name: 'طبي فيروزي',
    primary: '#0f766e',
    accent: '#0284c7',
    softBg: '#f0fdfa',
    border: '#99f6e4',
  },
  {
    id: 'navy',
    name: 'كحلي ملكي',
    primary: '#1e3a5f',
    accent: '#2563eb',
    softBg: '#eff6ff',
    border: '#bfdbfe',
  },
  {
    id: 'emerald',
    name: 'أخضر إكلينيكي',
    primary: '#047857',
    accent: '#10b981',
    softBg: '#ecfdf5',
    border: '#a7f3d0',
  },
  {
    id: 'indigo',
    name: 'نيلي راقي',
    primary: '#4338ca',
    accent: '#6366f1',
    softBg: '#eef2ff',
    border: '#c7d2fe',
  },
  {
    id: 'burgundy',
    name: 'عنابي كلاسيكي',
    primary: '#881337',
    accent: '#be123c',
    softBg: '#fff1f2',
    border: '#fecdd3',
  },
  {
    id: 'slate',
    name: 'رمادي رسمي',
    primary: '#1e293b',
    accent: '#475569',
    softBg: '#f8fafc',
    border: '#cbd5e1',
  },
];

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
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
  // A5 Prescription Design & Layout
  prescriptionPaperSize: PrescriptionPaperSize;
  prescriptionThemePreset: PrescriptionColorPresetId;
  prescriptionPrimaryColor: string;
  prescriptionAccentColor: string;
  prescriptionHeaderStyle: PrescriptionHeaderStyle;
  // Prescription Header & Clinic Info Toggles
  prescriptionShowLogo: boolean;
  prescriptionShowEnglishName: boolean;
  prescriptionShowAddressPhone: boolean;
  prescriptionShowWorkingHours: boolean;
  prescriptionShowLicense: boolean;
  // Prescription Doctor & Patient Toggles
  prescriptionShowDoctorInfo: boolean;
  prescriptionShowPatientFile: boolean;
  prescriptionShowPatientAgeGender: boolean;
  prescriptionShowPatientPhone: boolean;
  prescriptionShowDate: boolean;
  prescriptionShowQr: boolean;
  // Prescription Clinical Content Toggles
  prescriptionShowComplaint: boolean;
  prescriptionShowVitals: boolean;
  prescriptionShowDiagnosis: boolean;
  prescriptionShowLabs: boolean;
  prescriptionShowNotes: boolean;
  prescriptionShowNextVisit: boolean;
  prescriptionShowSignature: boolean;
  // Integrated Invoice Inside Prescription
  prescriptionIncludeInvoice: boolean;
  prescriptionInvoiceShowItems: boolean;
  prescriptionInvoiceShowPaidBalance: boolean;
  printFontSize: 'sm' | 'md' | 'lg';
}

export interface WebsiteTestimonial {
  id: string;
  name: string;
  specialty: string;
  quote: string;
}

export interface WebsiteConfig {
  accentColor: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaText: string;
  heroImageUrl: string;
  facility1Title: string;
  facility1Desc: string;
  facility1ImageUrl: string;
  facility2Title: string;
  facility2Desc: string;
  facility2ImageUrl: string;
  bookingTitle: string;
  bookingSubtitle: string;
  bookingImageUrl: string;
  footerNote: string;
  whatsappNumber: string;
  showWhatsappFloat: boolean;
  facebookUrl: string;
  instagramUrl: string;
  xUrl: string;
  youtubeUrl: string;
  tiktokUrl: string;
  mapUrl: string;
  showStatsStrip: boolean;
  showSpecialtiesSection: boolean;
  showServicesSection: boolean;
  showServicePrices: boolean;
  showDoctorsSection: boolean;
  showTestimonialsSection: boolean;
  showBookingSection: boolean;
  testimonials: WebsiteTestimonial[];
}

export const WEBSITE_ACCENT_PRESETS = [
  { id: 'teal', name: 'فيروزي طبي', color: '#0f766e' },
  { id: 'navy', name: 'كحلي ملكي', color: '#1e3a5f' },
  { id: 'emerald', name: 'أخضر إكلينيكي', color: '#047857' },
  { id: 'indigo', name: 'نيلي عصري', color: '#4338ca' },
  { id: 'burgundy', name: 'عنابي راقي', color: '#881337' },
  { id: 'slate', name: 'رمادي رسمي', color: '#1e293b' },
] as const;

export const DEFAULT_WEBSITE_CONFIG: WebsiteConfig = {
  accentColor: '#0f766e',
  heroKicker: 'رعاية طبية تخصصية متكاملة تحت سقف واحد',
  heroTitle: 'رعاية صحية دقيقة تجمع خبرة الاستشاريين وأحدث التقنيات الطبية',
  heroSubtitle:
    'نوفّر عيادات متخصصة، فحوصات تشخيصية متقدمة، وملفاً طبياً إلكترونياً موحداً يضمن متابعة دقيقة لحالتك الصحية من أول زيارة وحتى تمام الشفاء.',
  heroCtaText: 'احجز موعدك أونلاين الآن',
  heroImageUrl: '/images/website/clinic_hero_lobby.jpg',
  facility1Title: 'تجهيزات تشخيصية وفحوصات دقيقة',
  facility1Desc:
    'أحدث أجهزة التشخيص والفحص الطبي المربوطة مباشرة بالملف الإلكتروني للمريض لتسريع دقة القرار العلاجي.',
  facility1ImageUrl: '/images/website/clinic_diagnostics_suite.jpg',
  facility2Title: 'بيئة علاجية هادئة ومعايير تعقيم صارمة',
  facility2Desc:
    'غرف كشف وعلاج مجهزة بالكامل مع التزام كامل ببروتوكولات مكافحة العدوى وخصوصية المريض.',
  facility2ImageUrl: '/images/website/clinic_dental_care.jpg',
  bookingTitle: 'احجز موعدك خلال دقيقة ويصلك التأكيد فوراً',
  bookingSubtitle:
    'يُسجَّل طلب الحجز مباشرة في جدول الاستقبال الإلكتروني بالمركز، لتوفير وقت الانتظار وضمان جاهزية ملفك الطبي قبل وصولك.',
  bookingImageUrl: '/images/website/clinic_care_consultation.jpg',
  footerNote: '',
  whatsappNumber: '',
  showWhatsappFloat: true,
  facebookUrl: '',
  instagramUrl: '',
  xUrl: '',
  youtubeUrl: '',
  tiktokUrl: '',
  mapUrl: '',
  showStatsStrip: true,
  showSpecialtiesSection: true,
  showServicesSection: true,
  showServicePrices: true,
  showDoctorsSection: true,
  showTestimonialsSection: false,
  showBookingSection: true,
  testimonials: [],
};

export interface UnifiedCenterSettings {
  profile: CenterProfileConfig;
  numbering: NumberingTaxConfig;
  printTemplates: PrintTemplatesConfig;
  website: WebsiteConfig;
  updatedAt: string | null;
}

export const DEFAULT_CENTER_PROFILE: CenterProfileConfig = {
  centerName: 'المركز الطبي المتكامل',
  englishName: 'Integrated Medical Center',
  logoUrl: '',
  appLogoUrl: '',
  appIcon192: '',
  appIcon512: '',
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
  prescriptionPaperSize: 'A5',
  prescriptionThemePreset: 'teal',
  prescriptionPrimaryColor: '#0f766e',
  prescriptionAccentColor: '#0284c7',
  prescriptionHeaderStyle: 'modern-band',
  prescriptionShowLogo: true,
  prescriptionShowEnglishName: true,
  prescriptionShowAddressPhone: true,
  prescriptionShowWorkingHours: true,
  prescriptionShowLicense: false,
  prescriptionShowDoctorInfo: true,
  prescriptionShowPatientFile: true,
  prescriptionShowPatientAgeGender: true,
  prescriptionShowPatientPhone: false,
  prescriptionShowDate: true,
  prescriptionShowQr: true,
  prescriptionShowComplaint: false,
  prescriptionShowVitals: true,
  prescriptionShowDiagnosis: true,
  prescriptionShowLabs: true,
  prescriptionShowNotes: true,
  prescriptionShowNextVisit: true,
  prescriptionShowSignature: true,
  prescriptionIncludeInvoice: true,
  prescriptionInvoiceShowItems: true,
  prescriptionInvoiceShowPaidBalance: true,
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

export function isSafeExternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeWebsiteImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 1_200_000) return false;
  if (trimmed.startsWith('/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeTestimonials(raw: unknown): WebsiteTestimonial[] {
  if (!Array.isArray(raw)) return [];
  const out: WebsiteTestimonial[] = [];
  for (let i = 0; i < Math.min(raw.length, 12); i += 1) {
    const item = asRecord(raw[i]);
    const name = str(item.name, '').trim().slice(0, 80);
    const specialty = str(item.specialty, '').trim().slice(0, 80);
    const quote = str(item.quote, '').trim().slice(0, 360);
    if (!name || !quote) continue;
    const id = str(item.id, '').trim().slice(0, 64) || `t-${i + 1}`;
    out.push({ id, name, specialty, quote });
  }
  return out;
}

export function resolvePrescriptionColors(cfg: Pick<
  PrintTemplatesConfig,
  'prescriptionThemePreset' | 'prescriptionPrimaryColor' | 'prescriptionAccentColor'
>): {
  primary: string;
  accent: string;
  softBg: string;
  softBorder: string;
} {
  if (cfg.prescriptionThemePreset !== 'custom') {
    const preset = PRESCRIPTION_COLOR_PRESETS.find(
      (p) => p.id === cfg.prescriptionThemePreset
    );
    if (preset) {
      return {
        primary: preset.primary,
        accent: preset.accent,
        softBg: preset.softBg,
        softBorder: preset.border,
      };
    }
  }
  const primary = isValidHexColor(cfg.prescriptionPrimaryColor)
    ? cfg.prescriptionPrimaryColor.trim()
    : DEFAULT_PRINT_TEMPLATES.prescriptionPrimaryColor;
  const accent = isValidHexColor(cfg.prescriptionAccentColor)
    ? cfg.prescriptionAccentColor.trim()
    : DEFAULT_PRINT_TEMPLATES.prescriptionAccentColor;

  return {
    primary,
    accent,
    softBg: `${primary}0f`,
    softBorder: `${primary}38`,
  };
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

  const rawPaperSize = str(
    printCfg.prescriptionPaperSize,
    DEFAULT_PRINT_TEMPLATES.prescriptionPaperSize
  );
  const validPaperSize: PrescriptionPaperSize =
    rawPaperSize === 'A4' ? 'A4' : 'A5';

  const rawPreset = str(
    printCfg.prescriptionThemePreset,
    DEFAULT_PRINT_TEMPLATES.prescriptionThemePreset
  );
  const validPreset: PrescriptionColorPresetId =
    rawPreset === 'teal' ||
    rawPreset === 'navy' ||
    rawPreset === 'emerald' ||
    rawPreset === 'indigo' ||
    rawPreset === 'burgundy' ||
    rawPreset === 'slate' ||
    rawPreset === 'custom'
      ? rawPreset
      : DEFAULT_PRINT_TEMPLATES.prescriptionThemePreset;

  const rawHeaderStyle = str(
    printCfg.prescriptionHeaderStyle,
    DEFAULT_PRINT_TEMPLATES.prescriptionHeaderStyle
  );
  const validHeaderStyle: PrescriptionHeaderStyle =
    rawHeaderStyle === 'classic' ||
    rawHeaderStyle === 'minimal' ||
    rawHeaderStyle === 'modern-band'
      ? rawHeaderStyle
      : DEFAULT_PRINT_TEMPLATES.prescriptionHeaderStyle;

  const validPrimaryColor = isValidHexColor(printCfg.prescriptionPrimaryColor)
    ? printCfg.prescriptionPrimaryColor.trim()
    : DEFAULT_PRINT_TEMPLATES.prescriptionPrimaryColor;

  const validAccentColor = isValidHexColor(printCfg.prescriptionAccentColor)
    ? printCfg.prescriptionAccentColor.trim()
    : DEFAULT_PRINT_TEMPLATES.prescriptionAccentColor;

  const taxRate = num(row?.defaultTaxRate, DEFAULT_NUMBERING_TAX.defaultTaxRate);

  return {
    profile: {
      centerName: str(row?.centerName, DEFAULT_CENTER_PROFILE.centerName),
      englishName: str(profileExt.englishName, DEFAULT_CENTER_PROFILE.englishName),
      logoUrl: str(row?.logoUrl, ''),
      appLogoUrl: str(profileExt.appLogoUrl, ''),
      appIcon192: str(profileExt.appIcon192, ''),
      appIcon512: str(profileExt.appIcon512, ''),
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
      prescriptionPaperSize: validPaperSize,
      prescriptionThemePreset: validPreset,
      prescriptionPrimaryColor: validPrimaryColor,
      prescriptionAccentColor: validAccentColor,
      prescriptionHeaderStyle: validHeaderStyle,
      prescriptionShowLogo: bool(
        printCfg.prescriptionShowLogo,
        bool(printCfg.showLogo, DEFAULT_PRINT_TEMPLATES.prescriptionShowLogo)
      ),
      prescriptionShowEnglishName: bool(
        printCfg.prescriptionShowEnglishName,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowEnglishName
      ),
      prescriptionShowAddressPhone: bool(
        printCfg.prescriptionShowAddressPhone,
        bool(printCfg.showAddressPhone, DEFAULT_PRINT_TEMPLATES.prescriptionShowAddressPhone)
      ),
      prescriptionShowWorkingHours: bool(
        printCfg.prescriptionShowWorkingHours,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowWorkingHours
      ),
      prescriptionShowLicense: bool(
        printCfg.prescriptionShowLicense,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowLicense
      ),
      prescriptionShowDoctorInfo: bool(
        printCfg.prescriptionShowDoctorInfo,
        bool(printCfg.showDoctorName, DEFAULT_PRINT_TEMPLATES.prescriptionShowDoctorInfo)
      ),
      prescriptionShowPatientFile: bool(
        printCfg.prescriptionShowPatientFile,
        bool(printCfg.showPatientFileNumber, DEFAULT_PRINT_TEMPLATES.prescriptionShowPatientFile)
      ),
      prescriptionShowPatientAgeGender: bool(
        printCfg.prescriptionShowPatientAgeGender,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowPatientAgeGender
      ),
      prescriptionShowPatientPhone: bool(
        printCfg.prescriptionShowPatientPhone,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowPatientPhone
      ),
      prescriptionShowDate: bool(
        printCfg.prescriptionShowDate,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowDate
      ),
      prescriptionShowQr: bool(
        printCfg.prescriptionShowQr,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowQr
      ),
      prescriptionShowComplaint: bool(
        printCfg.prescriptionShowComplaint,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowComplaint
      ),
      prescriptionShowVitals: bool(
        printCfg.prescriptionShowVitals,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowVitals
      ),
      prescriptionShowDiagnosis: bool(
        printCfg.prescriptionShowDiagnosis,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowDiagnosis
      ),
      prescriptionShowLabs: bool(
        printCfg.prescriptionShowLabs,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowLabs
      ),
      prescriptionShowNotes: bool(
        printCfg.prescriptionShowNotes,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowNotes
      ),
      prescriptionShowNextVisit: bool(
        printCfg.prescriptionShowNextVisit,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowNextVisit
      ),
      prescriptionShowSignature: bool(
        printCfg.prescriptionShowSignature,
        DEFAULT_PRINT_TEMPLATES.prescriptionShowSignature
      ),
      prescriptionIncludeInvoice: bool(
        printCfg.prescriptionIncludeInvoice,
        DEFAULT_PRINT_TEMPLATES.prescriptionIncludeInvoice
      ),
      prescriptionInvoiceShowItems: bool(
        printCfg.prescriptionInvoiceShowItems,
        DEFAULT_PRINT_TEMPLATES.prescriptionInvoiceShowItems
      ),
      prescriptionInvoiceShowPaidBalance: bool(
        printCfg.prescriptionInvoiceShowPaidBalance,
        DEFAULT_PRINT_TEMPLATES.prescriptionInvoiceShowPaidBalance
      ),
      printFontSize: validFont,
    },
    website: (() => {
      const webCfg = asRecord(bag.websiteConfig);
      const safeImg = (val: unknown, fallback: string) => {
        const s = str(val, '').trim();
        return s && isSafeWebsiteImageUrl(s) ? s : fallback;
      };
      const safeExt = (val: unknown) => {
        const s = str(val, '').trim();
        return s && isSafeExternalUrl(s) ? s : '';
      };
      return {
        accentColor: isValidHexColor(webCfg.accentColor)
          ? webCfg.accentColor.trim()
          : DEFAULT_WEBSITE_CONFIG.accentColor,
        heroKicker: str(webCfg.heroKicker, DEFAULT_WEBSITE_CONFIG.heroKicker),
        heroTitle: str(webCfg.heroTitle, DEFAULT_WEBSITE_CONFIG.heroTitle),
        heroSubtitle: str(webCfg.heroSubtitle, DEFAULT_WEBSITE_CONFIG.heroSubtitle),
        heroCtaText: str(webCfg.heroCtaText, DEFAULT_WEBSITE_CONFIG.heroCtaText),
        heroImageUrl: safeImg(webCfg.heroImageUrl, DEFAULT_WEBSITE_CONFIG.heroImageUrl),
        facility1Title: str(webCfg.facility1Title, DEFAULT_WEBSITE_CONFIG.facility1Title),
        facility1Desc: str(webCfg.facility1Desc, DEFAULT_WEBSITE_CONFIG.facility1Desc),
        facility1ImageUrl: safeImg(
          webCfg.facility1ImageUrl,
          DEFAULT_WEBSITE_CONFIG.facility1ImageUrl
        ),
        facility2Title: str(webCfg.facility2Title, DEFAULT_WEBSITE_CONFIG.facility2Title),
        facility2Desc: str(webCfg.facility2Desc, DEFAULT_WEBSITE_CONFIG.facility2Desc),
        facility2ImageUrl: safeImg(
          webCfg.facility2ImageUrl,
          DEFAULT_WEBSITE_CONFIG.facility2ImageUrl
        ),
        bookingTitle: str(webCfg.bookingTitle, DEFAULT_WEBSITE_CONFIG.bookingTitle),
        bookingSubtitle: str(
          webCfg.bookingSubtitle,
          DEFAULT_WEBSITE_CONFIG.bookingSubtitle
        ),
        bookingImageUrl: safeImg(
          webCfg.bookingImageUrl,
          DEFAULT_WEBSITE_CONFIG.bookingImageUrl
        ),
        footerNote: str(webCfg.footerNote, DEFAULT_WEBSITE_CONFIG.footerNote),
        whatsappNumber: str(webCfg.whatsappNumber, DEFAULT_WEBSITE_CONFIG.whatsappNumber),
        showWhatsappFloat: bool(
          webCfg.showWhatsappFloat,
          DEFAULT_WEBSITE_CONFIG.showWhatsappFloat
        ),
        facebookUrl: safeExt(webCfg.facebookUrl),
        instagramUrl: safeExt(webCfg.instagramUrl),
        xUrl: safeExt(webCfg.xUrl),
        youtubeUrl: safeExt(webCfg.youtubeUrl),
        tiktokUrl: safeExt(webCfg.tiktokUrl),
        mapUrl: safeExt(webCfg.mapUrl),
        showStatsStrip: bool(
          webCfg.showStatsStrip,
          DEFAULT_WEBSITE_CONFIG.showStatsStrip
        ),
        showSpecialtiesSection: bool(
          webCfg.showSpecialtiesSection,
          DEFAULT_WEBSITE_CONFIG.showSpecialtiesSection
        ),
        showServicesSection: bool(
          webCfg.showServicesSection,
          DEFAULT_WEBSITE_CONFIG.showServicesSection
        ),
        showServicePrices: bool(
          webCfg.showServicePrices,
          DEFAULT_WEBSITE_CONFIG.showServicePrices
        ),
        showDoctorsSection: bool(
          webCfg.showDoctorsSection,
          DEFAULT_WEBSITE_CONFIG.showDoctorsSection
        ),
        showTestimonialsSection: bool(
          webCfg.showTestimonialsSection,
          DEFAULT_WEBSITE_CONFIG.showTestimonialsSection
        ),
        showBookingSection: bool(
          webCfg.showBookingSection,
          DEFAULT_WEBSITE_CONFIG.showBookingSection
        ),
        testimonials: sanitizeTestimonials(webCfg.testimonials),
      };
    })(),
    updatedAt: row?.updatedAt
      ? new Date(row.updatedAt).toISOString()
      : null,
  };
}
