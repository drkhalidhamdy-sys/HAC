export type ColorThemeId =
  | 'sky'
  | 'teal'
  | 'emerald'
  | 'royal'
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'slate'
  | 'custom';

export type FontSizeId = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

export type SidebarMainFontSizeId = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

export type SubmenuFontSizeId = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

export type NumeralFontSizeId = 'p50' | 'p60' | 'p70' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

export type NumeralStyleId = 'inter' | 'geometric' | 'classic' | 'mono' | 'arabic';

export type FontFamilyId =
  | 'noto'
  | 'cairo'
  | 'tajawal'
  | 'almarai'
  | 'ibm'
  | 'readex'
  | 'arial'
  | 'system';

export type UiLayoutId = 'clean' | 'classic';

export type ReportCardsStyleId = 'pastel' | 'classic';

export type BackgroundThemeId =
  | 'slate'
  | 'pure'
  | 'sky'
  | 'mint'
  | 'lavender'
  | 'warm'
  | 'rose'
  | 'pearl';

export interface AppearancePreferences {
  colorTheme: ColorThemeId;
  customColor?: string;
  backgroundTheme: BackgroundThemeId;
  fontSize: FontSizeId;
  sidebarMainFontSize: SidebarMainFontSizeId;
  submenuFontSize: SubmenuFontSizeId;
  numeralFontSize: NumeralFontSizeId;
  numeralStyle: NumeralStyleId;
  fontFamily: FontFamilyId;
  uiLayout: UiLayoutId;
  reportCardsStyle: ReportCardsStyleId;
}

export interface BackgroundThemePreset {
  id: BackgroundThemeId;
  label: string;
  description: string;
  bg: string;
  border: string;
}

export interface UiLayoutOption {
  id: UiLayoutId;
  label: string;
  description: string;
  highlights: string[];
}

export interface ColorThemePreset {
  id: Exclude<ColorThemeId, 'custom'>;
  label: string;
  description: string;
  primary: string;
  hover: string;
  soft: string;
  border: string;
  ring: string;
}

export interface FontSizeOption {
  id: FontSizeId;
  label: string;
  description: string;
  rootPx: string;
  sampleLabel: string;
}

export interface SidebarMainFontSizeOption {
  id: SidebarMainFontSizeId;
  label: string;
  description: string;
  px: string;
  sampleLabel: string;
}

export interface SubmenuFontSizeOption {
  id: SubmenuFontSizeId;
  label: string;
  description: string;
  px: string;
  sampleLabel: string;
}

export interface NumeralFontSizeOption {
  id: NumeralFontSizeId;
  label: string;
  description: string;
  scale: number;
  previewPx: string;
  sampleLabel: string;
}

export interface FontFamilyOption {
  id: FontFamilyId;
  label: string;
  englishName: string;
  description: string;
  cssValue: string;
}

export interface NumeralStyleOption {
  id: NumeralStyleId;
  label: string;
  description: string;
  sampleDigits: string;
  sampleAmount: string;
  sampleDate: string;
  previewFontFamily?: string;
}

export const APPEARANCE_STORAGE_KEY = 'medical_erp_appearance_v3';

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  colorTheme: 'sky',
  customColor: '#0284c7',
  backgroundTheme: 'slate',
  fontSize: 'md',
  sidebarMainFontSize: 'md',
  submenuFontSize: 'sm',
  numeralFontSize: 'md',
  numeralStyle: 'inter',
  fontFamily: 'noto',
  uiLayout: 'clean',
  reportCardsStyle: 'pastel',
};

export interface ReportCardsStyleOption {
  id: ReportCardsStyleId;
  label: string;
  description: string;
}

export const REPORT_CARDS_STYLE_OPTIONS: ReportCardsStyleOption[] = [
  {
    id: 'pastel',
    label: 'ألوان الباستيل الهادئة والرسوم الدائرية (التحديث الأخير)',
    description:
      'تلوين بطاقات المؤشرات بألوان الباستيل (أخضر للدخل، وردي للمصروفات، سماوي للأعداد، كهرماني للمستحقات) مع عرض الرسوم البيانية الدائرية في التقارير',
  },
  {
    id: 'classic',
    label: 'البطاقات البيضاء الكلاسيكية (إلغاء التغييرات الأخيرة)',
    description:
      'الرجوع للبطاقات البيضاء الهادئة السابقة وإخفاء الرسوم الدائرية الجديدة في شاشات التقارير ولوحة التحكم',
  },
];

export const UI_LAYOUT_OPTIONS: UiLayoutOption[] = [
  {
    id: 'clean',
    label: 'الواجهة المبسطة النظيفة (الجديدة)',
    description: 'قائمة مجمّعة هادئة، شريط أقسام فرعية علوي بضغطة واحدة، بحث فوري في كل الشاشات (Ctrl+K)، وإمكانية طي القائمة لمساحة عمل أوسع',
    highlights: [
      'تجميع الأقسام في 4 مجموعات واضحة',
      'بحث فوري في جميع الشاشات والمهام',
      'تنقل سريع بين الأقسام الفرعية من الأعلى',
    ],
  },
  {
    id: 'classic',
    label: 'الواجهة الكلاسيكية (الوضع السابق)',
    description: 'نفس القائمة الجانبية المرقّمة الأصلية بجميع الأقسام المنسدلة دون أي تغيير في التصميم السابق',
    highlights: [
      'القائمة الجانبية المرقّمة (1 - 16)',
      'نفس أسلوب التصفح المعتاد سابقاً',
      'إمكانية التبديل في أي وقت بضغطة زر',
    ],
  },
];

export const COLOR_THEME_PRESETS: ColorThemePreset[] = [
  {
    id: 'sky',
    label: 'أزرق سماوي طبي',
    description: 'اللون القياسي للنظام السريري',
    primary: '#0284c7',
    hover: '#0369a1',
    soft: '#dff0fc',
    border: '#bae6fd',
    ring: 'rgba(2, 132, 199, 0.14)',
  },
  {
    id: 'teal',
    label: 'فيروزي سريري',
    description: 'طابع طبي هادئ ومريح للعين',
    primary: '#0d9488',
    hover: '#0f766e',
    soft: '#ccfbf1',
    border: '#99f6e4',
    ring: 'rgba(13, 148, 136, 0.14)',
  },
  {
    id: 'emerald',
    label: 'أخضر زمردي',
    description: 'مناسب للعيادات والصيدليات',
    primary: '#059669',
    hover: '#047857',
    soft: '#d1fae5',
    border: '#a7f3d0',
    ring: 'rgba(5, 150, 105, 0.14)',
  },
  {
    id: 'royal',
    label: 'أزرق ملكي',
    description: 'وضوح عالٍ وتباين مؤسسي',
    primary: '#2563eb',
    hover: '#1d4ed8',
    soft: '#dbeafe',
    border: '#bfdbfe',
    ring: 'rgba(37, 99, 235, 0.14)',
  },
  {
    id: 'indigo',
    label: 'نيلي احترافي',
    description: 'طابع إداري حديث ومنظم',
    primary: '#4f46e5',
    hover: '#4338ca',
    soft: '#e0e7ff',
    border: '#c7d2fe',
    ring: 'rgba(79, 70, 229, 0.14)',
  },
  {
    id: 'violet',
    label: 'بنفسجي هادئ',
    description: 'مظهر عصري لمراكز التجميل والجلدية',
    primary: '#7c3aed',
    hover: '#6d28d9',
    soft: '#ede9fe',
    border: '#ddd6fe',
    ring: 'rgba(124, 58, 237, 0.14)',
  },
  {
    id: 'rose',
    label: 'عنابي دافئ',
    description: 'طابع حيوي ومميز لهوية المركز',
    primary: '#e11d48',
    hover: '#be123c',
    soft: '#ffe4e6',
    border: '#fecdd3',
    ring: 'rgba(225, 29, 72, 0.14)',
  },
  {
    id: 'slate',
    label: 'أردوازي كلاسيكي',
    description: 'تباين محايد رصين للاستخدام الطويل',
    primary: '#334155',
    hover: '#1e293b',
    soft: '#e2e8f0',
    border: '#cbd5e1',
    ring: 'rgba(51, 65, 85, 0.14)',
  },
];

export const BACKGROUND_THEME_PRESETS: BackgroundThemePreset[] = [
  {
    id: 'slate',
    label: 'رمادي جليدي (الافتراضي)',
    description: 'الخلفية القياسية الهادئة للنظام',
    bg: '#f8fafc',
    border: '#e2e8f0',
  },
  {
    id: 'pure',
    label: 'أبيض ناصع',
    description: 'إشراقة نقية ومظهر نظيف تماماً',
    bg: '#ffffff',
    border: '#e2e8f0',
  },
  {
    id: 'sky',
    label: 'سماوي فاتح جداً',
    description: 'مسحة زرقاء هادئة ومريحة للعين',
    bg: '#f2f8fd',
    border: '#dbeafe',
  },
  {
    id: 'mint',
    label: 'نعناعي فاتح جداً',
    description: 'طابع طبي منعش بلون أخضر خفيف',
    bg: '#f2fbf7',
    border: '#d1fae5',
  },
  {
    id: 'lavender',
    label: 'لافندر فاتح جداً',
    description: 'درجة بنفسجية ناعمة وعصرية',
    bg: '#f7f5fe',
    border: '#e9e5ff',
  },
  {
    id: 'warm',
    label: 'عاجي دافئ فاتح جداً',
    description: 'لون ورقي دافئ يخفف إجهاد العين',
    bg: '#faf8f4',
    border: '#ece7dc',
  },
  {
    id: 'rose',
    label: 'وردي خفيف جداً',
    description: 'لمسة وردية هادئة ومشرقة',
    bg: '#fdf5f7',
    border: '#fce7ec',
  },
  {
    id: 'pearl',
    label: 'رمادي لؤلؤي فاتح',
    description: 'يبرز البطاقات البيضاء بتباين ناعم',
    bg: '#f3f5f8',
    border: '#dfe5ec',
  },
];

export const FONT_SIZE_OPTIONS: FontSizeOption[] = [
  {
    id: 'sm',
    label: 'صغير',
    description: 'عرض مكثف يظهر بيانات أكثر في الشاشة الواحدة',
    rootPx: '14px',
    sampleLabel: '14 بكسل',
  },
  {
    id: 'md',
    label: 'متوسط (الافتراضي)',
    description: 'التوازن القياسي بين وضوح القراءة وكثافة البيانات',
    rootPx: '16px',
    sampleLabel: '16 بكسل',
  },
  {
    id: 'lg',
    label: 'كبير',
    description: 'أكبر بنسبة مريحة لتسهيل القراءة السريعة',
    rootPx: '18px',
    sampleLabel: '18 بكسل',
  },
  {
    id: 'xl',
    label: 'كبير جداً',
    description: 'وضوح عالٍ للشاشات الكبيرة ومسافات النظر البعيدة',
    rootPx: '19px',
    sampleLabel: '19 بكسل',
  },
  {
    id: '2xl',
    label: 'ضخم',
    description: 'حجم أكبر بوضوح فائق لتسهيل القراءة على الشاشات الواسعة',
    rootPx: '21px',
    sampleLabel: '21 بكسل',
  },
  {
    id: '3xl',
    label: 'فائق الكبر',
    description: 'أقصى درجة تكبير للنصوص والقوائم والجداول لراحة العين',
    rootPx: '23px',
    sampleLabel: '23 بكسل',
  },
];

export const SIDEBAR_MAIN_FONT_SIZE_OPTIONS: SidebarMainFontSizeOption[] = [
  {
    id: 'sm',
    label: 'صغير',
    description: 'حجم مدمج لعرض أكبر عدد من الأقسام الرئيسية في القائمة الجانبية',
    px: '12px',
    sampleLabel: '12 بكسل',
  },
  {
    id: 'md',
    label: 'متوسط (الافتراضي)',
    description: 'الحجم القياسي المتوازن لأسماء الأقسام الرئيسية بالقائمة الجانبية',
    px: '13px',
    sampleLabel: '13 بكسل',
  },
  {
    id: 'lg',
    label: 'كبير',
    description: 'وضوح أعلى لتسهيل تمييز الأقسام الرئيسية بسرعة',
    px: '15px',
    sampleLabel: '15 بكسل',
  },
  {
    id: 'xl',
    label: 'كبير جداً',
    description: 'حجم بارز ومريح للقراءة السريعة من مسافة',
    px: '17px',
    sampleLabel: '17 بكسل',
  },
  {
    id: '2xl',
    label: 'ضخم',
    description: 'حجم كبير جداً لوضوح فائق للأقسام الرئيسية',
    px: '19px',
    sampleLabel: '19 بكسل',
  },
  {
    id: '3xl',
    label: 'فائق الكبر',
    description: 'أقصى حجم لخط الأقسام الرئيسية في القائمة الجانبية',
    px: '21px',
    sampleLabel: '21 بكسل',
  },
];

export const SUBMENU_FONT_SIZE_OPTIONS: SubmenuFontSizeOption[] = [
  {
    id: 'sm',
    label: 'صغير (الافتراضي)',
    description: 'الحجم القياسي المدمج لعناصر القائمة الجانبية الفرعية',
    px: '11px',
    sampleLabel: '11 بكسل',
  },
  {
    id: 'md',
    label: 'متوسط',
    description: 'حجم واضح ومريح لتصفح الأقسام الفرعية بسرعة',
    px: '13px',
    sampleLabel: '13 بكسل',
  },
  {
    id: 'lg',
    label: 'كبير',
    description: 'تباعد ووضوح أعلى لروابط القائمة المنسدلة',
    px: '14px',
    sampleLabel: '14 بكسل',
  },
  {
    id: 'xl',
    label: 'كبير جداً',
    description: 'أكبر حجم قياسي للقراءة المريحة من مسافة',
    px: '16px',
    sampleLabel: '16 بكسل',
  },
  {
    id: '2xl',
    label: 'ضخم',
    description: 'خط واضح وكبير جداً لسهولة تمييز الأقسام الفرعية بسرعة',
    px: '18px',
    sampleLabel: '18 بكسل',
  },
  {
    id: '3xl',
    label: 'فائق الكبر',
    description: 'أقصى حجم لروابط القائمة الفرعية للقراءة الواضحة',
    px: '20px',
    sampleLabel: '20 بكسل',
  },
];

export const NUMERAL_FONT_SIZE_OPTIONS: NumeralFontSizeOption[] = [
  {
    id: 'p50',
    label: 'دقيق جداً',
    description: 'تصغير أقصى للأرقام لتوفير أكبر مساحة داخل الجداول الكثيفة',
    scale: 0.5,
    previewPx: '10px',
    sampleLabel: '50%',
  },
  {
    id: 'p60',
    label: 'مصغّر جداً',
    description: 'أرقام صغيرة جداً ومتناسقة لكشوف الحسابات والتقارير المطوّلة',
    scale: 0.6,
    previewPx: '11.5px',
    sampleLabel: '60%',
  },
  {
    id: 'p70',
    label: 'مصغّر',
    description: 'حجم هادئ وأصغر من النص لعدم تضخم الأرقام بجوار العناوين',
    scale: 0.7,
    previewPx: '12.5px',
    sampleLabel: '70%',
  },
  {
    id: 'sm',
    label: 'صغير',
    description: 'أرقام مدمجة للجداول الكثيفة وكشوف الحسابات الطويلة',
    scale: 0.9,
    previewPx: '14.5px',
    sampleLabel: '90%',
  },
  {
    id: 'md',
    label: 'قياسي (الافتراضي)',
    description: 'المقاس القياسي المتناسق تلقائياً مع حجم الخط العام',
    scale: 1,
    previewPx: '16px',
    sampleLabel: '100%',
  },
  {
    id: 'lg',
    label: 'كبير',
    description: 'إبراز أوضح للمبالغ والفواتير والتواريخ في الشاشات',
    scale: 1.12,
    previewPx: '18px',
    sampleLabel: '112%',
  },
  {
    id: 'xl',
    label: 'كبير جداً',
    description: 'مقاس واضح جداً لمراجعة الإيرادات والمصروفات بسرعة',
    scale: 1.25,
    previewPx: '20px',
    sampleLabel: '125%',
  },
  {
    id: '2xl',
    label: 'ضخم',
    description: 'تكبير قوي للأرقام والمبالغ المالية في البطاقات والجداول',
    scale: 1.4,
    previewPx: '22.5px',
    sampleLabel: '140%',
  },
  {
    id: '3xl',
    label: 'فائق الكبر',
    description: 'أقصى وضوح وتكبير للأرقام والمؤشرات المالية',
    scale: 1.55,
    previewPx: '25px',
    sampleLabel: '155%',
  },
];

export const NUMERAL_STYLE_OPTIONS: NumeralStyleOption[] = [
  {
    id: 'inter',
    label: 'أرقام عصرية واضحة (الافتراضي)',
    description: 'أرقام نظيفة وعصرية فائقة الوضوح للمبالغ والفواتير مثل 40,675.00 (Inter)',
    sampleDigits: '0 1 2 3 4 5 6 7 8 9',
    sampleAmount: '40,675.00',
    sampleDate: '2026/12/10',
    previewFontFamily: "var(--font-inter), 'Segoe UI', sans-serif",
  },
  {
    id: 'geometric',
    label: 'أرقام هندسية حديثة',
    description: 'الشكل الهندسي الواسع للمبالغ والفواتير (Montserrat)',
    sampleDigits: '0 1 2 3 4 5 6 7 8 9',
    sampleAmount: '40,675.00',
    sampleDate: '2026/12/10',
    previewFontFamily: "var(--font-montserrat), 'Segoe UI', sans-serif",
  },
  {
    id: 'classic',
    label: 'أرقام إنجليزية متناسقة مع الخط',
    description: 'تتبع نفس نوع الخط المختار أعلاه (Cairo / Arial / Tajawal)',
    sampleDigits: '0 1 2 3 4 5 6 7 8 9',
    sampleAmount: 'EGP 760.00',
    sampleDate: '2026/12/05',
  },
  {
    id: 'mono',
    label: 'أرقام جدولية أحادية العرض',
    description: 'محاذاة رقمية دقيقة للأعمدة المحاسبية والفواتير (JetBrains Mono)',
    sampleDigits: '0 1 2 3 4 5 6 7 8 9',
    sampleAmount: 'EGP 760.00',
    sampleDate: '2026/12/05',
    previewFontFamily: "var(--font-jetbrains-mono), monospace",
  },
  {
    id: 'arabic',
    label: 'أرقام عربية (شرقية)',
    description: 'تحويل الأرقام الظاهرة في الشاشات والتقارير إلى الأرقام العربية',
    sampleDigits: '٠ ١ ٢ ٣ ٤ ٥ ٦ ٧ ٨ ٩',
    sampleAmount: '٧٦٠.٠٠ ج.م',
    sampleDate: '٢٠٢٦/١٢/٠٥',
  },
];

export const FONT_FAMILY_OPTIONS: FontFamilyOption[] = [
  {
    id: 'noto',
    label: 'خط نوتو سانس العربي (الافتراضي)',
    englishName: 'Noto Sans Arabic',
    description: 'خط عربي عصري فائق الوضوح ونقي جداً للقوائم والبطاقات والمواعيد والتقارير',
    cssValue: "var(--font-noto-arabic), var(--font-noto-sans), 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'cairo',
    label: 'خط كايرو',
    englishName: 'Cairo',
    description: 'خط عربي هندسي واضح ومثالي للوحات التحكم والجداول',
    cssValue: "var(--font-cairo), 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'tajawal',
    label: 'خط تجوّل',
    englishName: 'Tajawal',
    description: 'خط أنيق ومتوازن للقراءة المريحة في التقارير والنماذج',
    cssValue: "var(--font-tajawal), 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'almarai',
    label: 'خط المراعي',
    englishName: 'Almarai',
    description: 'خط عربي عصري بحروف مضغوطة ووضوح عالٍ في العناوين',
    cssValue: "var(--font-almarai), 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'ibm',
    label: 'خط آي بي إم العربي',
    englishName: 'IBM Plex Sans Arabic',
    description: 'خط مؤسسي دقيق للأرقام والحسابات الطبية والمالية',
    cssValue: "var(--font-ibm-arabic), 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'readex',
    label: 'خط ريديكس برو',
    englishName: 'Readex Pro',
    description: 'خط مصمم خصيصاً لسرعة القراءة وتباين الأحرف',
    cssValue: "var(--font-readex), 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'arial',
    label: 'خط Arial (أريال)',
    englishName: 'Arial',
    description: 'الخط الكلاسيكي الشهير المتوافق مع جميع أنظمة التشغيل والطباعة',
    cssValue: "Arial, 'Helvetica Neue', Tahoma, sans-serif",
  },
  {
    id: 'system',
    label: 'خط النظام الافتراضي',
    englishName: 'System UI',
    description: 'يستخدم الخط الافتراضي لنظام التشغيل الحالي',
    cssValue: "system-ui, -apple-system, 'Segoe UI', Tahoma, Arial, sans-serif",
  },
];

function isValidHex(hex: unknown): hex is string {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

function adjustHexBrightness(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const nr = factor < 1 ? clamp(r * factor) : clamp(r + (255 - r) * (factor - 1));
  const ng = factor < 1 ? clamp(g * factor) : clamp(g + (255 - g) * (factor - 1));
  const nb = factor < 1 ? clamp(b * factor) : clamp(b + (255 - b) * (factor - 1));

  return (
    '#' +
    [nr, ng, nb]
      .map((val) => val.toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function sanitizeAppearance(raw: unknown): AppearancePreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_APPEARANCE };
  }
  const obj = raw as Record<string, unknown>;

  const validThemeIds = new Set<ColorThemeId>([
    ...COLOR_THEME_PRESETS.map((p) => p.id),
    'custom',
  ]);
  const validSizeIds = new Set<FontSizeId>(FONT_SIZE_OPTIONS.map((f) => f.id));
  const validSidebarMainSizeIds = new Set<SidebarMainFontSizeId>(
    SIDEBAR_MAIN_FONT_SIZE_OPTIONS.map((f) => f.id)
  );
  const validSubmenuSizeIds = new Set<SubmenuFontSizeId>(
    SUBMENU_FONT_SIZE_OPTIONS.map((f) => f.id)
  );
  const validNumeralSizeIds = new Set<NumeralFontSizeId>(
    NUMERAL_FONT_SIZE_OPTIONS.map((f) => f.id)
  );
  const validNumeralStyleIds = new Set<NumeralStyleId>(
    NUMERAL_STYLE_OPTIONS.map((n) => n.id)
  );
  const validFontIds = new Set<FontFamilyId>(FONT_FAMILY_OPTIONS.map((f) => f.id));
  const validBgIds = new Set<BackgroundThemeId>(
    BACKGROUND_THEME_PRESETS.map((b) => b.id)
  );

  const colorTheme =
    typeof obj.colorTheme === 'string' && validThemeIds.has(obj.colorTheme as ColorThemeId)
      ? (obj.colorTheme as ColorThemeId)
      : DEFAULT_APPEARANCE.colorTheme;

  const customColor = isValidHex(obj.customColor)
    ? obj.customColor.trim().toLowerCase()
    : DEFAULT_APPEARANCE.customColor;

  const backgroundTheme =
    typeof obj.backgroundTheme === 'string' &&
    validBgIds.has(obj.backgroundTheme as BackgroundThemeId)
      ? (obj.backgroundTheme as BackgroundThemeId)
      : DEFAULT_APPEARANCE.backgroundTheme;

  const fontSize =
    typeof obj.fontSize === 'string' && validSizeIds.has(obj.fontSize as FontSizeId)
      ? (obj.fontSize as FontSizeId)
      : DEFAULT_APPEARANCE.fontSize;

  const sidebarMainFontSize =
    typeof obj.sidebarMainFontSize === 'string' &&
    validSidebarMainSizeIds.has(obj.sidebarMainFontSize as SidebarMainFontSizeId)
      ? (obj.sidebarMainFontSize as SidebarMainFontSizeId)
      : DEFAULT_APPEARANCE.sidebarMainFontSize;

  const submenuFontSize =
    typeof obj.submenuFontSize === 'string' &&
    validSubmenuSizeIds.has(obj.submenuFontSize as SubmenuFontSizeId)
      ? (obj.submenuFontSize as SubmenuFontSizeId)
      : DEFAULT_APPEARANCE.submenuFontSize;

  const numeralFontSize =
    typeof obj.numeralFontSize === 'string' &&
    validNumeralSizeIds.has(obj.numeralFontSize as NumeralFontSizeId)
      ? (obj.numeralFontSize as NumeralFontSizeId)
      : DEFAULT_APPEARANCE.numeralFontSize;

  const numeralStyle =
    obj.numeralStyle === 'latin'
      ? 'geometric'
      : typeof obj.numeralStyle === 'string' &&
          validNumeralStyleIds.has(obj.numeralStyle as NumeralStyleId)
        ? (obj.numeralStyle as NumeralStyleId)
        : DEFAULT_APPEARANCE.numeralStyle;

  const fontFamily =
    typeof obj.fontFamily === 'string' && validFontIds.has(obj.fontFamily as FontFamilyId)
      ? (obj.fontFamily as FontFamilyId)
      : DEFAULT_APPEARANCE.fontFamily;

  const uiLayout: UiLayoutId =
    obj.uiLayout === 'classic' || obj.uiLayout === 'clean'
      ? obj.uiLayout
      : DEFAULT_APPEARANCE.uiLayout;

  const reportCardsStyle: ReportCardsStyleId =
    obj.reportCardsStyle === 'classic' || obj.reportCardsStyle === 'pastel'
      ? obj.reportCardsStyle
      : DEFAULT_APPEARANCE.reportCardsStyle;

  return {
    colorTheme,
    customColor,
    backgroundTheme,
    fontSize,
    sidebarMainFontSize,
    submenuFontSize,
    numeralFontSize,
    numeralStyle,
    fontFamily,
    uiLayout,
    reportCardsStyle,
  };
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const PROTECTED_TOKEN_RE =
  /(https?:\/\/[^\s]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|#[0-9a-fA-F]{6}\b|\/(?:dashboard|api)\/[A-Za-z0-9/_-]*)/g;

export function formatDigitsByStyle(text: string, style: NumeralStyleId): string {
  if (!text) return text;

  if (style !== 'arabic') {
    return text
      .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
  }

  // style === 'arabic': preserve URLs, emails, hex colors, and app route paths
  let result = '';
  let lastIndex = 0;
  PROTECTED_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = PROTECTED_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result += text
        .slice(lastIndex, match.index)
        .replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
    }
    result += match[0];
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    result += text
      .slice(lastIndex)
      .replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
  }

  return result;
}

export function resolveColorTokens(prefs: AppearancePreferences) {
  if (prefs.colorTheme === 'custom' && isValidHex(prefs.customColor)) {
    const primary = prefs.customColor;
    return {
      primary,
      hover: adjustHexBrightness(primary, 0.8),
      soft: adjustHexBrightness(primary, 1.88),
      border: adjustHexBrightness(primary, 1.72),
      ring: hexToRgba(primary, 0.14),
    };
  }
  const preset =
    COLOR_THEME_PRESETS.find((p) => p.id === prefs.colorTheme) ||
    COLOR_THEME_PRESETS[0];
  return {
    primary: preset.primary,
    hover: preset.hover,
    soft: preset.soft,
    border: preset.border,
    ring: preset.ring,
  };
}

export function resolveBackgroundPreset(
  prefs: Pick<AppearancePreferences, 'backgroundTheme'>
): BackgroundThemePreset {
  return (
    BACKGROUND_THEME_PRESETS.find((b) => b.id === prefs.backgroundTheme) ||
    BACKGROUND_THEME_PRESETS[0]
  );
}

export function detectWindowsOs(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return /Windows|Win32|Win64|WOW64/i.test(ua) || /Win/i.test(platform);
}

export function isWindowsStandardDpi(): boolean {
  if (typeof window === 'undefined') return false;
  if (!detectWindowsOs()) return false;
  return (window.devicePixelRatio || 1) < 1.75;
}

export function resolveEffectiveFontStacks(
  fontFamily: FontFamilyId,
  numeralStyle: NumeralStyleId,
  options?: { windowsSharpMode?: boolean }
) {
  const fontOpt =
    FONT_FAMILY_OPTIONS.find((f) => f.id === fontFamily) || FONT_FAMILY_OPTIONS[0];

  // On Windows standard-DPI (100%–150% ClearType monitors), Google's unhinted Noto Sans Arabic
  // variable WOFF2 renders with jagged strokes. Use static, ClearType-crisp IBM Plex Sans Arabic
  // as the primary Arabic face while keeping Noto Sans Arabic on Android, iOS, macOS, and HiDPI.
  const baseFontCss =
    options?.windowsSharpMode && fontFamily === 'noto'
      ? "var(--font-ibm-arabic), var(--font-noto-arabic), 'Segoe UI', Tahoma, sans-serif"
      : fontOpt.cssValue;

  if (numeralStyle === 'inter') {
    return {
      effectiveBodyFont: `var(--font-inter), ${baseFontCss}`,
      monoFont: `var(--font-inter), ${baseFontCss}`,
    };
  }

  if (numeralStyle === 'geometric') {
    return {
      effectiveBodyFont: `var(--font-montserrat), ${baseFontCss}`,
      monoFont: `var(--font-montserrat), ${baseFontCss}`,
    };
  }

  if (numeralStyle === 'mono') {
    return {
      effectiveBodyFont: `var(--font-jetbrains-mono), ${baseFontCss}`,
      monoFont: `var(--font-jetbrains-mono), ${baseFontCss}`,
    };
  }

  return {
    effectiveBodyFont: baseFontCss,
    monoFont: baseFontCss,
  };
}

let lastAppliedAppearanceJson: string | null = null;

export function applyAppearanceToDocument(
  prefs: AppearancePreferences,
  persistLocal = true
) {
  if (typeof document === 'undefined') return;

  const clean = sanitizeAppearance(prefs);
  const serialized = JSON.stringify(clean);
  const isWindows = detectWindowsOs();
  const windowsSharpMode = isWindowsStandardDpi();
  const cacheKey = `${serialized}|win:${isWindows ? 1 : 0}|sharp:${windowsSharpMode ? 1 : 0}`;

  if (persistLocal && typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(APPEARANCE_STORAGE_KEY) !== serialized) {
        window.localStorage.setItem(APPEARANCE_STORAGE_KEY, serialized);
      }
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  if (lastAppliedAppearanceJson === cacheKey) {
    return;
  }
  lastAppliedAppearanceJson = cacheKey;

  const colors = resolveColorTokens(clean);
  const bgPreset = resolveBackgroundPreset(clean);
  const sizeOpt =
    FONT_SIZE_OPTIONS.find((s) => s.id === clean.fontSize) || FONT_SIZE_OPTIONS[1];
  const sidebarMainSizeOpt =
    SIDEBAR_MAIN_FONT_SIZE_OPTIONS.find((s) => s.id === clean.sidebarMainFontSize) ||
    SIDEBAR_MAIN_FONT_SIZE_OPTIONS[1];
  const submenuSizeOpt =
    SUBMENU_FONT_SIZE_OPTIONS.find((s) => s.id === clean.submenuFontSize) ||
    SUBMENU_FONT_SIZE_OPTIONS[0];
  const numeralSizeOpt =
    NUMERAL_FONT_SIZE_OPTIONS.find((s) => s.id === clean.numeralFontSize) ||
    NUMERAL_FONT_SIZE_OPTIONS.find((s) => s.id === 'md') ||
    NUMERAL_FONT_SIZE_OPTIONS[0];
  const fontOpt =
    FONT_FAMILY_OPTIONS.find((f) => f.id === clean.fontFamily) ||
    FONT_FAMILY_OPTIONS[0];
  const { effectiveBodyFont, monoFont } = resolveEffectiveFontStacks(
    clean.fontFamily,
    clean.numeralStyle,
    { windowsSharpMode }
  );

  const root = document.documentElement;
  root.dataset.os = isWindows ? 'windows' : 'other';
  root.style.setProperty('--hercules-sky', colors.primary);
  root.style.setProperty('--hercules-sky-hover', colors.hover);
  root.style.setProperty('--hercules-sky-soft', colors.soft);
  root.style.setProperty('--hercules-sky-border', colors.border);
  root.style.setProperty('--hercules-sky-ring', colors.ring);
  root.style.setProperty('--hercules-bg', bgPreset.bg);
  root.style.setProperty('--hercules-bg-border', bgPreset.border);
  root.style.setProperty('--hercules-chrome-bg', bgPreset.bg);
  root.style.setProperty(
    '--hercules-chrome-bg-translucent',
    hexToRgba(bgPreset.bg, 0.94)
  );
  root.style.backgroundColor = bgPreset.bg;
  root.style.setProperty('--app-font-size', sizeOpt.rootPx);
  root.style.setProperty('--sidebar-main-font-size', sidebarMainSizeOpt.px);
  root.style.setProperty('--submenu-font-size', submenuSizeOpt.px);
  root.style.setProperty('--numeral-font-scale', String(numeralSizeOpt.scale));
  root.style.setProperty(
    '--app-font-family',
    windowsSharpMode && clean.fontFamily === 'noto'
      ? "var(--font-ibm-arabic), var(--font-noto-arabic), 'Segoe UI', Tahoma, sans-serif"
      : fontOpt.cssValue
  );
  root.style.setProperty('--app-effective-font-family', effectiveBodyFont);
  root.style.setProperty('--app-mono-font', monoFont);
  root.dataset.numeralStyle = clean.numeralStyle;
  root.dataset.numeralSize = clean.numeralFontSize;
  root.dataset.uiLayout = clean.uiLayout;
  root.dataset.reportCardsStyle = clean.reportCardsStyle;

  // Keep mobile PWA / Android Chrome status & navigation bars matched to active theme color
  const themeColorMetas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (themeColorMetas.length > 0) {
    themeColorMetas.forEach((meta) => {
      meta.setAttribute('content', colors.primary);
    });
  } else if (document.head) {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', colors.primary);
    document.head.appendChild(meta);
  }

  if (document.head) {
    let navMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="msapplication-navbutton-color"]'
    );
    if (!navMeta) {
      navMeta = document.createElement('meta');
      navMeta.setAttribute('name', 'msapplication-navbutton-color');
      document.head.appendChild(navMeta);
    }
    navMeta.setAttribute('content', colors.primary);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('appearance-change', { detail: clean }));
  }
}

export function readLocalAppearance(): AppearancePreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeAppearance(JSON.parse(raw));
  } catch {
    return null;
  }
}
