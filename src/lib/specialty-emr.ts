export type SpecialtyTemplateKey =
  | 'dental'
  | 'dermatology'
  | 'obgyn'
  | 'pediatrics'
  | 'ophthalmology'
  | 'orthopedics'
  | 'ent'
  | 'cardiology'
  | 'internal';

export interface GeneralMedicalProfile {
  bloodType: string;
  conditions: {
    hypertension: boolean;
    diabetes: boolean;
    diabetesType: string;
    heartDisease: boolean;
    asthma: boolean;
    kidneyDisease: boolean;
    liverDisease: boolean;
    thyroidDisease: boolean;
    bleedingDisorder: boolean;
    neurological: boolean;
  };
  allergies: string;
  chronicDiseasesNotes: string;
  currentMedications: string;
  pastSurgeries: string;
  familyHistory: string;
  smokingStatus: '' | 'NON_SMOKER' | 'SMOKER' | 'EX_SMOKER';
  pregnancyStatus: '' | 'NONE' | 'PREGNANT' | 'BREASTFEEDING';
  vitals: {
    bp: string;
    pulse: string;
    temp: string;
    spo2: string;
    bloodSugarRandom: string;
    hba1c: string;
    weightKg: string;
    heightCm: string;
  };
  generalNotes: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SpecialtyFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'number' | 'date' | 'dental_chart';
  placeholder?: string;
  options?: string[];
  unit?: string;
  dir?: 'rtl' | 'ltr';
  span?: 1 | 2;
}

export interface SpecialtyTemplateDef {
  key: SpecialtyTemplateKey;
  titleAr: string;
  subtitleAr: string;
  accentColor: string;
  fields: SpecialtyFieldDef[];
  quickPrescriptions: { name: string; dose: string; duration: string }[];
}

export const CHRONIC_CONDITION_LABELS: {
  key: keyof Omit<GeneralMedicalProfile['conditions'], 'diabetesType'>;
  label: string;
}[] = [
  { key: 'hypertension', label: 'ضغط الدم المرتفع (Hypertension)' },
  { key: 'diabetes', label: 'مرض السكري (Diabetes)' },
  { key: 'heartDisease', label: 'أمراض القلب والأوعية الدموية' },
  { key: 'asthma', label: 'الربو والحساسية الصدرية' },
  { key: 'kidneyDisease', label: 'أمراض الكلى' },
  { key: 'liverDisease', label: 'أمراض الكبد' },
  { key: 'thyroidDisease', label: 'اضطرابات الغدة الدرقية' },
  { key: 'bleedingDisorder', label: 'الأنيميا أو اضطرابات سيولة الدم' },
  { key: 'neurological', label: 'أمراض عصبية / تشنجات' },
];

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const ADULT_TEETH_UPPER_RIGHT = ['18', '17', '16', '15', '14', '13', '12', '11'];
export const ADULT_TEETH_UPPER_LEFT = ['21', '22', '23', '24', '25', '26', '27', '28'];
export const ADULT_TEETH_LOWER_RIGHT = ['48', '47', '46', '45', '44', '43', '42', '41'];
export const ADULT_TEETH_LOWER_LEFT = ['31', '32', '33', '34', '35', '36', '37', '38'];

export function createEmptyGeneralMedicalProfile(
  legacyAllergies?: string | null,
  legacyChronicDiseases?: string | null
): GeneralMedicalProfile {
  return {
    bloodType: '',
    conditions: {
      hypertension: false,
      diabetes: false,
      diabetesType: '',
      heartDisease: false,
      asthma: false,
      kidneyDisease: false,
      liverDisease: false,
      thyroidDisease: false,
      bleedingDisorder: false,
      neurological: false,
    },
    allergies: legacyAllergies?.trim() || '',
    chronicDiseasesNotes: legacyChronicDiseases?.trim() || '',
    currentMedications: '',
    pastSurgeries: '',
    familyHistory: '',
    smokingStatus: '',
    pregnancyStatus: '',
    vitals: {
      bp: '',
      pulse: '',
      temp: '',
      spo2: '',
      bloodSugarRandom: '',
      hba1c: '',
      weightKg: '',
      heightCm: '',
    },
    generalNotes: '',
  };
}

export function normalizeGeneralMedicalProfile(
  raw: unknown,
  legacyAllergies?: string | null,
  legacyChronicDiseases?: string | null
): GeneralMedicalProfile {
  const base = createEmptyGeneralMedicalProfile(legacyAllergies, legacyChronicDiseases);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const rawCond =
    obj.conditions && typeof obj.conditions === 'object'
      ? (obj.conditions as Record<string, unknown>)
      : {};
  const rawVitals =
    obj.vitals && typeof obj.vitals === 'object'
      ? (obj.vitals as Record<string, unknown>)
      : {};

  const smoking = String(obj.smokingStatus || '');
  const pregnancy = String(obj.pregnancyStatus || '');

  return {
    bloodType: String(obj.bloodType || ''),
    conditions: {
      hypertension: Boolean(rawCond.hypertension),
      diabetes: Boolean(rawCond.diabetes),
      diabetesType: String(rawCond.diabetesType || ''),
      heartDisease: Boolean(rawCond.heartDisease),
      asthma: Boolean(rawCond.asthma),
      kidneyDisease: Boolean(rawCond.kidneyDisease),
      liverDisease: Boolean(rawCond.liverDisease),
      thyroidDisease: Boolean(rawCond.thyroidDisease),
      bleedingDisorder: Boolean(rawCond.bleedingDisorder),
      neurological: Boolean(rawCond.neurological),
    },
    allergies:
      typeof obj.allergies === 'string' ? obj.allergies : base.allergies,
    chronicDiseasesNotes:
      typeof obj.chronicDiseasesNotes === 'string'
        ? obj.chronicDiseasesNotes
        : base.chronicDiseasesNotes,
    currentMedications: String(obj.currentMedications || ''),
    pastSurgeries: String(obj.pastSurgeries || ''),
    familyHistory: String(obj.familyHistory || ''),
    smokingStatus:
      smoking === 'NON_SMOKER' || smoking === 'SMOKER' || smoking === 'EX_SMOKER'
        ? smoking
        : '',
    pregnancyStatus:
      pregnancy === 'NONE' ||
      pregnancy === 'PREGNANT' ||
      pregnancy === 'BREASTFEEDING'
        ? pregnancy
        : '',
    vitals: {
      bp: String(rawVitals.bp || ''),
      pulse: String(rawVitals.pulse || ''),
      temp: String(rawVitals.temp || ''),
      spo2: String(rawVitals.spo2 || ''),
      bloodSugarRandom: String(rawVitals.bloodSugarRandom || ''),
      hba1c: String(rawVitals.hba1c || ''),
      weightKg: String(rawVitals.weightKg || ''),
      heightCm: String(rawVitals.heightCm || ''),
    },
    generalNotes: String(obj.generalNotes || ''),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

export function summarizeChronicConditions(profile: GeneralMedicalProfile): string {
  const active: string[] = [];
  for (const item of CHRONIC_CONDITION_LABELS) {
    if (profile.conditions[item.key]) {
      if (item.key === 'diabetes' && profile.conditions.diabetesType) {
        active.push(`السكري (${profile.conditions.diabetesType})`);
      } else {
        active.push(item.label.split(' (')[0]);
      }
    }
  }
  if (profile.chronicDiseasesNotes.trim()) {
    active.push(profile.chronicDiseasesNotes.trim());
  }
  return active.join('، ');
}

export function computeBmi(weightKg: string, heightCm: string): string | null {
  const w = parseFloat(weightKg);
  const h = parseFloat(heightCm);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const meters = h > 3 ? h / 100 : h;
  if (meters <= 0) return null;
  const bmi = w / (meters * meters);
  return bmi.toFixed(1);
}

export const SPECIALTY_TEMPLATES: Record<SpecialtyTemplateKey, SpecialtyTemplateDef> = {
  dental: {
    key: 'dental',
    titleAr: 'ملف عيادة الأسنان والفم',
    subtitleAr: 'تخطيط الأسنان (FDI)، حالة اللثة، الإجراء السني وخطة الجلسات',
    accentColor: 'cyan',
    fields: [
      {
        key: 'selectedTeeth',
        label: 'مخطط الأسنان المصابة / المعالجة (نظام FDI)',
        type: 'dental_chart',
        span: 2,
      },
      {
        key: 'dentalProcedure',
        label: 'نوع الإجراء السني',
        type: 'select',
        options: [
          'كشف وتشخيص فقط',
          'حشو تجميلي (Composite)',
          'علاج عصب (Endodontic / RCT)',
          'خلع بسيط',
          'خلع جراحي / ضرس عقل',
          'تنظيف جير وتلميع (Scaling)',
          'تركيبة ثابتة / طربوش (Crown)',
          'زراعة أسنان (Implant)',
          'تقويم أسنان (Orthodontics)',
          'تبييض أسنان',
        ],
      },
      {
        key: 'gingivaStatus',
        label: 'حالة اللثة والأنسجة المحيطة',
        type: 'select',
        options: ['سليمة', 'التهاب لثة بسيط', 'التهاب لثة متقدم / نزيف', 'خراج سني / تورم', 'انحسار لثة'],
      },
      {
        key: 'anesthesiaUsed',
        label: 'التخدير الموضعي المستخدم',
        type: 'text',
        placeholder: 'مثال: Articaine 4% 1:100,000 - 1 Carpule',
        dir: 'ltr',
      },
      {
        key: 'sessionsRemaining',
        label: 'عدد الجلسات المتبقية لخطة العلاج',
        type: 'number',
        placeholder: 'مثال: 2',
        dir: 'ltr',
      },
      {
        key: 'treatmentPlan',
        label: 'تفاصيل خطة العلاج السني والأشعة (بانوراما / Periapical)',
        type: 'textarea',
        placeholder: 'اكتب تفاصيل القنوات، الطول، الحشوة، وملاحظات المعمل...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Augmentin 1g Tab', dose: 'قرص كل 12 ساعة بعد الأكل', duration: '5 أيام' },
      { name: 'Flagyl 500mg Tab', dose: 'قرص كل 8 ساعات بعد الأكل', duration: '5 أيام' },
      { name: 'Cataflam 50mg Tab', dose: 'قرص كل 12 ساعة عند الألم', duration: '5 أيام' },
      { name: 'Hexitol Mouthwash', dose: 'مضمضة مرتين يومياً لمدة دقيقة', duration: '7 أيام' },
    ],
  },
  dermatology: {
    key: 'dermatology',
    titleAr: 'ملف عيادة الجلدية والليزر والتجميل',
    subtitleAr: 'نوع البشرة، توصيف الآفات الجلدية، إعدادات الليزر وجلسات التجميل',
    accentColor: 'rose',
    fields: [
      {
        key: 'skinType',
        label: 'نوع البشرة (Fitzpatrick Scale)',
        type: 'select',
        options: [
          'Type I - فاتحة جداً',
          'Type II - فاتحة',
          'Type III - قمحية فاتحة',
          'Type IV - قمحية متوسطة',
          'Type V - سمراء',
          'Type VI - داكنة',
        ],
      },
      {
        key: 'procedureType',
        label: 'نوع الإجراء / الجلسة',
        type: 'select',
        options: [
          'كشف جلدية إكلينيكي',
          'جلسة ليزر إزالة شعر',
          'فراكشنال ليزر (Fractional)',
          'حقن بوتوكس (Botox)',
          'حقن فيلر (Filler)',
          'ميزوثيرابي / بلازما (PRP)',
          'تقشير كيميائي / بارد',
          'ديرمابن / نضارة',
        ],
      },
      {
        key: 'treatedArea',
        label: 'المنطقة المصابة أو المستهدفة',
        type: 'text',
        placeholder: 'مثال: الوجه بالكامل، الساعدين، فروة الرأس...',
      },
      {
        key: 'sessionNumber',
        label: 'رقم الجلسة الحالية',
        type: 'text',
        placeholder: 'مثال: الجلسة 3 من 6',
      },
      {
        key: 'laserParams',
        label: 'إعدادات الجهاز / الجرعة التجميلية (Device / Fluence / Units)',
        type: 'text',
        placeholder: 'مثال: Candela GentleMax Pro - 12 J/cm² - 18mm spot',
        dir: 'ltr',
        span: 2,
      },
      {
        key: 'lesionDescription',
        label: 'توصيف الفحص الجلدي وتعليمات ما بعد الجلسة',
        type: 'textarea',
        placeholder: 'اكتب شكل الطفح أو التصبغات، التوزيع، وتعليمات واقي الشمس والترطيب...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'La Roche-Posay Anthelios SPF 50+', dose: 'دهان قبل التعرض للشمس بربع ساعة ويجدد كل ساعتين', duration: 'يومياً' },
      { name: 'Bepanthen Cream', dose: 'دهان مرطب مرتين يومياً بعد الجلسة', duration: '7 أيام' },
      { name: 'Fucidin Cream', dose: 'دهان موضعي مرتين يومياً', duration: '5 أيام' },
      { name: 'Zyrtec 10mg Tab', dose: 'قرص مساءً قبل النوم', duration: '10 أيام' },
    ],
  },
  obgyn: {
    key: 'obgyn',
    titleAr: 'ملف عيادة النساء والتوليد ومتابعة الحمل',
    subtitleAr: 'التاريخ التوليدي (G/P/A)، تاريخ آخر دورة، السونار ومتابعة الجنين',
    accentColor: 'pink',
    fields: [
      {
        key: 'gpa',
        label: 'التاريخ التوليدي (G / P / A)',
        type: 'text',
        placeholder: 'مثال: G2 P1 A0',
        dir: 'ltr',
      },
      {
        key: 'lmpDate',
        label: 'تاريخ أول يوم في آخر دورة شهرية (LMP)',
        type: 'date',
        dir: 'ltr',
      },
      {
        key: 'eddDate',
        label: 'تاريخ الولادة المتوقع (EDD)',
        type: 'date',
        dir: 'ltr',
      },
      {
        key: 'gestationalAge',
        label: 'عمر الحمل الحالي (بالأسابيع)',
        type: 'text',
        placeholder: 'مثال: 24 أسبوع + 3 أيام',
      },
      {
        key: 'fetalHeart',
        label: 'نبض الجنين وحركته',
        type: 'select',
        options: ['منتظم وإيجابي (+)', 'غير مطبق (كشف نساء فقط)', 'يحتاج متابعة دقيقة', 'سلبي'],
      },
      {
        key: 'pregnancyRisk',
        label: 'تقييم خطورة الحمل',
        type: 'select',
        options: ['حمل طبيعي منخفض الخطورة', 'متوسط الخطورة (يحتاج متابعة قريبة)', 'عالي الخطورة (High Risk)', 'غير حامل'],
      },
      {
        key: 'ultrasoundFindings',
        label: 'نتائج السونار والفحص (المشيمة، السائل الأمنيوسي، الرحم والمبايض)',
        type: 'textarea',
        placeholder: 'اكتب تفاصيل السونار والقياسات (BPD, FL, AC, AFI)...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Folic Acid 500mcg Tab', dose: 'قرص واحد يومياً بعد الإفطار', duration: 'شهر' },
      { name: 'Feroglobin Caps', dose: 'كبسولة بعد الغداء يومياً', duration: 'شهر' },
      { name: 'Osteocare Tab', dose: 'قرص بعد العشاء يومياً', duration: 'شهر' },
      { name: 'Prontogest 400mg Supp', dose: 'لبوسة مساءً حسب الإرشادات', duration: '14 يوم' },
    ],
  },
  pediatrics: {
    key: 'pediatrics',
    titleAr: 'ملف عيادة الأطفال وحديثي الولادة',
    subtitleAr: 'قياسات النمو، التغذية، حالة التطعيمات وحساب جرعات الأطفال',
    accentColor: 'amber',
    fields: [
      {
        key: 'childWeightKg',
        label: 'وزن الطفل (كجم)',
        type: 'number',
        placeholder: 'مثال: 12.5',
        dir: 'ltr',
        unit: 'Kg',
      },
      {
        key: 'childHeightCm',
        label: 'الطول (سم)',
        type: 'number',
        placeholder: 'مثال: 88',
        dir: 'ltr',
        unit: 'cm',
      },
      {
        key: 'headCircumferenceCm',
        label: 'محيط الرأس (سم)',
        type: 'number',
        placeholder: 'مثال: 46',
        dir: 'ltr',
        unit: 'cm',
      },
      {
        key: 'feedingType',
        label: 'نظام التغذية والرضاعة',
        type: 'select',
        options: ['رضاعة طبيعية مطلقة', 'رضاعة صناعية', 'رضاعة مختلطة', 'تغذية تكميلية + رضاعة', 'طعام عائلي كامل'],
      },
      {
        key: 'vaccinationStatus',
        label: 'حالة التطعيمات الأساسية والإضافية',
        type: 'select',
        options: ['مكتملة حسب الجدول العمري', 'متأخر في جرعة (تحتاج استكمال)', 'تطعيمات إضافية موصى بها', 'غير معروف'],
      },
      {
        key: 'growthEvaluation',
        label: 'تقييم النمو والتطور الحركي والذهني',
        type: 'select',
        options: ['طبيعي ومناسب للعمر', 'نقص وزن بسيط', 'زيادة وزن', 'يحتاج تقييم تطور إضافي'],
      },
      {
        key: 'pediatricExamNotes',
        label: 'فحص الصدر والأذن والحلق والبطن وملاحظات الأهل',
        type: 'textarea',
        placeholder: 'اكتب فحص الصدر (wheezes/crepitations)، اللوزتين، الأذن، وحالة الجفاف...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Cetal Drops / Syrup', dose: 'حسب الوزن كل 6 ساعات عند ارتفاع الحرارة', duration: '3 أيام' },
      { name: 'Vidrop Oral Drops', dose: '4 نقط بالفم مرة واحدة يومياً', duration: 'شهر' },
      { name: 'Otrivin Baby Saline Drops', dose: 'نقطتان بكل فتحة أنف قبل الرضاعة والنوم', duration: '5 أيام' },
      { name: 'Hibiotic 457mg Susp', dose: '5 مل كل 12 ساعة بعد الأكل (حسب الوزن)', duration: '7 أيام' },
    ],
  },
  ophthalmology: {
    key: 'ophthalmology',
    titleAr: 'ملف عيادة العيون والرمد',
    subtitleAr: 'حدة الإبصار (OD/OS)، ضغط العين (IOP)، مقاسات النظارة وفحص القاع',
    accentColor: 'indigo',
    fields: [
      {
        key: 'vaRight',
        label: 'حدة الإبصار - العين اليمنى (VA OD)',
        type: 'text',
        placeholder: 'مثال: 6/6 أو 6/18',
        dir: 'ltr',
      },
      {
        key: 'vaLeft',
        label: 'حدة الإبصار - العين اليسرى (VA OS)',
        type: 'text',
        placeholder: 'مثال: 6/6 أو 6/12',
        dir: 'ltr',
      },
      {
        key: 'iopRight',
        label: 'ضغط العين اليمنى (IOP OD - mmHg)',
        type: 'text',
        placeholder: 'مثال: 15 mmHg',
        dir: 'ltr',
      },
      {
        key: 'iopLeft',
        label: 'ضغط العين اليسرى (IOP OS - mmHg)',
        type: 'text',
        placeholder: 'مثال: 16 mmHg',
        dir: 'ltr',
      },
      {
        key: 'refractionOd',
        label: 'مقاس النظارة - العين اليمنى (SPH / CYL / AXIS)',
        type: 'text',
        placeholder: 'مثال: -1.25 / -0.50 x 90',
        dir: 'ltr',
      },
      {
        key: 'refractionOs',
        label: 'مقاس النظارة - العين اليسرى (SPH / CYL / AXIS)',
        type: 'text',
        placeholder: 'مثال: -1.00 / -0.25 x 85',
        dir: 'ltr',
      },
      {
        key: 'anteriorAndFundus',
        label: 'فحص المصباح الشقي (Slit Lamp) وقاع العين والشبكية',
        type: 'textarea',
        placeholder: 'القرنية، العدسة، الجسم الزجاجي، العصب البصري والشبكية...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Systane Ultra Eye Drops', dose: 'قطرة بكل عين 4 مرات يومياً للترطيب', duration: 'شهر' },
      { name: 'Tobradex Eye Drops', dose: 'قطرة بالعين المصابة كل 6 ساعات', duration: '7 أيام' },
      { name: 'Vigamox Eye Drops', dose: 'قطرة كل 6 ساعات', duration: '5 أيام' },
    ],
  },
  orthopedics: {
    key: 'orthopedics',
    titleAr: 'ملف عيادة العظام والمفاصل والعلاج الطبيعي',
    subtitleAr: 'المفصل المصاب، شدة الألم، مدى الحركة (ROM) والأشعات وخطة التأهيل',
    accentColor: 'orange',
    fields: [
      {
        key: 'affectedRegion',
        label: 'المفصل أو المنطقة المصابة',
        type: 'select',
        options: [
          'الفقرات القطنية / أسفل الظهر',
          'الفقرات العنقية / الرقبة',
          'الركبة',
          'الكتف',
          'الكاحل والقدم',
          'الرسغ واليد',
          'مفصل الفخذ / الحوض',
          'إصابة ملاعب / كسر',
        ],
      },
      {
        key: 'affectedSide',
        label: 'الجهة المصابة',
        type: 'select',
        options: ['الجانب الأيمن', 'الجانب الأيسر', 'ثنائي (الجانبين)', 'مركزي (العمود الفقري)'],
      },
      {
        key: 'painScore',
        label: 'درجة الألم (0 إلى 10)',
        type: 'number',
        placeholder: '0 - 10',
        dir: 'ltr',
      },
      {
        key: 'romStatus',
        label: 'مدى الحركة (Range of Motion)',
        type: 'select',
        options: ['كامل وطبيعي', 'محدود بسبب الألم', 'تيبس جزئي بالمفصل', 'عدم ثبات بالمفصل'],
      },
      {
        key: 'imagingSummary',
        label: 'نتائج الأشعة (X-Ray / MRI / CT) والاختبارات الخاصة',
        type: 'textarea',
        placeholder: 'اكتب نتائج الأشعة، اختبارات الأربطة أو الغضروف، وخطة جلسات العلاج الطبيعي...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Arcoxia 90mg Tab', dose: 'قرص واحد يومياً بعد الأكل', duration: '7 أيام' },
      { name: 'Myolgin Caps', dose: 'كبسولة كل 8 ساعات بعد الأكل', duration: '7 أيام' },
      { name: 'Milga Advance Tab', dose: 'قرص واحد يومياً بعد الإفطار', duration: 'شهر' },
      { name: 'Reparil Gel N', dose: 'دهان موضعي مرتين يومياً', duration: '10 أيام' },
    ],
  },
  ent: {
    key: 'ent',
    titleAr: 'ملف عيادة الأنف والأذن والحنجرة (ENT)',
    subtitleAr: 'فحص الأذنين، الأنف والجيوب الأنفية، الحنجرة واللوزتين والمناظير',
    accentColor: 'violet',
    fields: [
      {
        key: 'rightEarExam',
        label: 'فحص الأذن اليمنى وطبلة الأذن',
        type: 'text',
        placeholder: 'مثال: طبلة سليمة / احتقان / شمع متراكم...',
      },
      {
        key: 'leftEarExam',
        label: 'فحص الأذن اليسرى وطبلة الأذن',
        type: 'text',
        placeholder: 'مثال: طبلة سليمة / ارتشاح خلف الطبلة...',
      },
      {
        key: 'noseSinusesExam',
        label: 'فحص الأنف والحاجز الأنفي والجيوب الأنفية',
        type: 'text',
        placeholder: 'مثال: تضخم قرنيات / انحراف حاجز أنفي / التهاب جيوب...',
      },
      {
        key: 'throatTonsilsExam',
        label: 'فحص الحلق واللوزتين والحنجرة',
        type: 'text',
        placeholder: 'مثال: احتقان بالحلق / تضخم لوزتين درجة 2...',
      },
      {
        key: 'entNotes',
        label: 'نتائج المنظار أو قياس السمع وملاحظات الإجراء',
        type: 'textarea',
        placeholder: 'تفاصيل المنظار الضوئي، غسيل الأذن، أو مقياس السمع...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Nasonex Nasal Spray', dose: 'بختان بكل فتحة أنف مساءً', duration: '14 يوم' },
      { name: 'Telfast 180mg Tab', dose: 'قرص واحد يومياً مساءً', duration: '10 أيام' },
      { name: 'Augmentin 1g Tab', dose: 'قرص كل 12 ساعة بعد الأكل', duration: '7 أيام' },
    ],
  },
  cardiology: {
    key: 'cardiology',
    titleAr: 'ملف عيادة القلب والأوعية الدموية',
    subtitleAr: 'رسم القلب (ECG)، الإيكو (EF%)، تقييم ضيق التنفس ومضادات التجلط',
    accentColor: 'red',
    fields: [
      {
        key: 'ecgFindings',
        label: 'نتيجة رسم القلب (ECG)',
        type: 'text',
        placeholder: 'مثال: Normal Sinus Rhythm, HR 76 bpm, No ST changes',
        dir: 'ltr',
      },
      {
        key: 'echoEf',
        label: 'كفاءة عضلة القلب - إيكو (EF %)',
        type: 'text',
        placeholder: 'مثال: 62%',
        dir: 'ltr',
      },
      {
        key: 'nyhaClass',
        label: 'درجة النهجان / الجهد (NYHA Class)',
        type: 'select',
        options: ['Class I - بدون أعراض مع المجهود المعتاد', 'Class II - أعراض خفيفة مع المجهود', 'Class III - أعراض مع مجهود بسيط', 'Class IV - أعراض وقت الراحة'],
      },
      {
        key: 'heartSounds',
        label: 'أصوات القلب واللغط (Heart Sounds)',
        type: 'text',
        placeholder: 'مثال: S1 + S2 normal, no murmurs',
        dir: 'ltr',
      },
      {
        key: 'cardioPlan',
        label: 'خطة ضبط الضغط والدهون ومضادات التجلط',
        type: 'textarea',
        placeholder: 'اكتب أهداف الضغط والدهون (LDL) والتحاليل الدورية المطلوبة...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Concor 5mg Tab', dose: 'قرص صباحاً يومياً', duration: 'شهر' },
      { name: 'Aspocid 75mg Tab', dose: 'قرص بعد الغداء يومياً', duration: 'شهر' },
      { name: 'Ator 20mg Tab', dose: 'قرص مساءً بعد العشاء', duration: 'شهر' },
    ],
  },
  internal: {
    key: 'internal',
    titleAr: 'ملف الكشف التخصصي والباطنة العامة',
    subtitleAr: 'فحص الأجهزة الحيوية، التشخيص التفريقي وخطة الفحوصات والمتابعة',
    accentColor: 'teal',
    fields: [
      {
        key: 'generalAppearance',
        label: 'الحالة العامة والوعي (General Exam)',
        type: 'select',
        options: ['مستقر وواعٍ تماماً', 'إجهاد عام / شحوب', 'ألم حاد يحتاج تدخل سريع', 'يحتاج ملاحظة أو تحويل'],
      },
      {
        key: 'chestAndHeartExam',
        label: 'فحص الصدر والقلب',
        type: 'text',
        placeholder: 'مثال: صدر صافٍ، أصوات قلب منتظمة...',
      },
      {
        key: 'abdomenExam',
        label: 'فحص البطن والجهاز الهضمي',
        type: 'text',
        placeholder: 'مثال: بطن لينة، بدون ألم عند الضغط...',
      },
      {
        key: 'localExam',
        label: 'فحص موضعي / أجهزة أخرى (عصبي، أطراف، غدد)',
        type: 'text',
        placeholder: 'ملاحظات الفحص السريري الإضافية...',
      },
      {
        key: 'differentialAndPlan',
        label: 'التشخيص التفريقي وخطة المتابعة السريرية',
        type: 'textarea',
        placeholder: 'اكتب التوصيات، الفحوصات المطلوبة، وموعد المراجعة...',
        span: 2,
      },
    ],
    quickPrescriptions: [
      { name: 'Augmentin 1g Tab', dose: 'قرص كل 12 ساعة بعد الأكل', duration: '7 أيام' },
      { name: 'Panadol Advance 500mg', dose: 'قرص عند اللزوم (بحد أقصى 4 يومياً)', duration: '5 أيام' },
      { name: 'Controloc 40mg Tab', dose: 'قرص قبل الإفطار بنصف ساعة', duration: '14 يوم' },
      { name: 'Cataflam 50mg Tab', dose: 'قرص بعد الأكل مرتين يومياً', duration: '5 أيام' },
    ],
  },
};

export function resolveSpecialtyTemplate(specialtyName?: string | null): SpecialtyTemplateDef {
  const s = (specialtyName || '').toLowerCase();
  if (/أسنان|اسنان|dental|تقويم|لثة|جراحة فم/.test(s)) return SPECIALTY_TEMPLATES.dental;
  if (/جلدية|ليزر|تجميل|بشرة|derma|skin|laser|aesthetic/.test(s)) return SPECIALTY_TEMPLATES.dermatology;
  if (/نساء|توليد|ولادة|حمل|gyne|ob/.test(s)) return SPECIALTY_TEMPLATES.obgyn;
  if (/أطفال|اطفال|حديثي|مبتسرين|pediat/.test(s)) return SPECIALTY_TEMPLATES.pediatrics;
  if (/عيون|رمد|بصريات|شبكية|ophth|eye/.test(s)) return SPECIALTY_TEMPLATES.ophthalmology;
  if (/عظام|مفاصل|عمود فقري|علاج طبيعي|تأهيل|ortho|physio/.test(s)) return SPECIALTY_TEMPLATES.orthopedics;
  if (/أنف|انف|أذن|اذن|حنجرة|سمعيات|ent/.test(s)) return SPECIALTY_TEMPLATES.ent;
  if (/قلب|أوعية|اوعية|قسطرة|cardio/.test(s)) return SPECIALTY_TEMPLATES.cardiology;
  return SPECIALTY_TEMPLATES.internal;
}

export function getSpecialtyFieldLabel(
  specialtyName: string | null | undefined,
  fieldKey: string
): string {
  const template = resolveSpecialtyTemplate(specialtyName);
  const found = template.fields.find((f) => f.key === fieldKey);
  if (found) return found.label;
  // fallback lookup across all templates
  for (const t of Object.values(SPECIALTY_TEMPLATES)) {
    const match = t.fields.find((f) => f.key === fieldKey);
    if (match) return match.label;
  }
  return fieldKey;
}
