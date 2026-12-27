'use client';

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileText,
  LayoutTemplate,
  Palette,
  Printer,
  QrCode,
  Receipt,
  Save,
  SlidersHorizontal,
  Stethoscope,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  formatSequentialNumber,
  PRESCRIPTION_COLOR_PRESETS,
  SUPPORTED_CURRENCIES,
  type CenterProfileConfig,
  type NumberingTaxConfig,
  type PrescriptionHeaderStyle,
  type PrintTemplatesConfig,
} from '@/lib/center-settings';
import PrescriptionA5Sheet, {
  type PrescriptionSheetData,
} from '@/components/prescription/PrescriptionA5Sheet';
import { triggerPrescriptionPrint } from '@/components/prescription/PrescriptionPrintModal';

const PAPER_FORMATS: {
  id: PrintTemplatesConfig['defaultInvoiceFormat'];
  label: string;
  hint: string;
}[] = [
  { id: 'THERMAL_80', label: 'حراري 80mm', hint: 'طابعات الكاشير القياسية' },
  { id: 'THERMAL_58', label: 'حراري 58mm', hint: 'إيصالات صغيرة الحجم' },
  { id: 'A4', label: 'ورق A4 كامل', hint: 'فواتير رسمية وتأمين' },
  { id: 'A5', label: 'ورق A5 نصف', hint: 'روشتات وإيصالات مكتبية' },
];

const HEADER_STYLES: {
  id: PrescriptionHeaderStyle;
  label: string;
  desc: string;
}[] = [
  {
    id: 'modern-band',
    label: 'شريط علوي عصري',
    desc: 'ترويسة بلون هادئ مع شريط لوني متدرج',
  },
  {
    id: 'classic',
    label: 'ترويسة كلاسيكية بإطار',
    desc: 'إطار طبي رسمي مع شعار في المنتصف',
  },
  {
    id: 'minimal',
    label: 'تصميم هادئ وبسيط',
    desc: 'خلفية بيضاء نظيفة اقتصادية في الحبر',
  },
];

export default function PrintTemplatesClient({
  initialTemplates,
  profile,
  numbering,
  updatedAt,
}: {
  initialTemplates: PrintTemplatesConfig;
  profile: CenterProfileConfig;
  numbering: NumberingTaxConfig;
  updatedAt: string | null;
}) {
  const [form, setForm] = useState<PrintTemplatesConfig>(initialTemplates);
  const [activeTab, setActiveTab] = useState<'prescription' | 'invoice'>(
    'prescription'
  );
  const [lastSaved, setLastSaved] = useState<string | null>(updatedAt);
  const [saving, setSaving] = useState(false);
  const [isPrintingSampleRx, setIsPrintingSampleRx] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const currencySymbol =
    SUPPORTED_CURRENCIES.find((c) => c.code === numbering.currency)?.symbol ||
    numbering.currency;

  const isThermal =
    form.defaultInvoiceFormat === 'THERMAL_80' ||
    form.defaultInvoiceFormat === 'THERMAL_58';

  const previewTextSize =
    form.printFontSize === 'sm'
      ? 'text-[11px]'
      : form.printFontSize === 'lg'
        ? 'text-sm'
        : 'text-xs';

  const samplePrescriptionData: PrescriptionSheetData = useMemo(
    () => ({
      visitDate: new Date().toISOString().slice(0, 10),
      referenceCode: formatSequentialNumber(
        numbering.invoicePrefix,
        numbering.nextInvoiceNumber,
        numbering.numberDigits
      ),
      doctorName: 'د. محمد حسن الشافعي',
      specialtyName: 'الباطنة والقلب',
      patientName: 'أحمد محمود علي',
      patientFileNumber: formatSequentialNumber(
        numbering.patientPrefix,
        numbering.nextPatientNumber,
        numbering.numberDigits
      ),
      patientAge: '34 سنة',
      patientGender: 'MALE',
      patientPhone: '01012345678',
      vitals: {
        bp: '120/80',
        hr: '76',
        temp: '36.8',
        spo2: '98',
        weight: '78',
      },
      complaint: 'صداع متكرر مع إرهاق عام منذ 3 أيام',
      diagnosis: 'التهاب بسيط في الجيوب الأنفية — حالة مستقرة',
      medications: [
        {
          name: 'Augmentin 1g Tab',
          dose: 'قرص كل 12 ساعة بعد الأكل',
          duration: '7 أيام',
        },
        {
          name: 'Panadol Extra 500mg',
          dose: 'قرص عند اللزوم بحد أقصى 3 مرات يومياً',
          duration: '5 أيام',
        },
        {
          name: 'Otrivin Adult Nasal Spray',
          dose: 'بختين في كل فتحة أنف قبل النوم',
          duration: '5 أيام',
        },
      ],
      labOrders: [
        {
          category: 'LAB',
          title: 'صورة دم كاملة (CBC)',
          notes: 'صيام غير مطلوب',
        },
      ],
      notes: 'الإكثار من شرب السوائل الدافئة وتجنب التيارات الهوائية الباردة.',
      nextVisit: 'بعد 7 أيام للمتابعة وتقييم التحاليل',
      invoice: {
        invoiceNumber: formatSequentialNumber(
          numbering.invoicePrefix,
          numbering.nextInvoiceNumber,
          numbering.numberDigits
        ),
        status: 'PAID',
        subtotal: 500,
        discount: 50,
        tax: 0,
        totalAmount: 450,
        paidAmount: 450,
        items: [
          {
            id: 's1',
            name: 'كشف استشاري باطنة',
            quantity: 1,
            unitPrice: 350,
            totalPrice: 350,
          },
          {
            id: 's2',
            name: 'رسم قلب كهربائي (ECG)',
            quantity: 1,
            unitPrice: 150,
            totalPrice: 150,
          },
        ],
      },
    }),
    [numbering]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/center', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          section: 'printTemplates',
          printTemplates: form,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ إعدادات الطباعة',
        });
        return;
      }
      if (data?.settings?.printTemplates) {
        setForm(data.settings.printTemplates);
      }
      setLastSaved(data?.settings?.updatedAt || new Date().toISOString());
      setFeedback({
        type: 'success',
        text: 'تم حفظ تصميم الروشتة وإعدادات الطباعة بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestPrint = () => {
    if (activeTab === 'prescription') {
      triggerPrescriptionPrint(
        form.prescriptionPaperSize || 'A5',
        () => setIsPrintingSampleRx(true),
        () => setIsPrintingSampleRx(false)
      );
    } else {
      window.print();
    }
  };

  const toggleField = (key: keyof PrintTemplatesConfig, checked: boolean) => {
    setForm((prev) => ({ ...prev, [key]: checked }));
  };

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-7xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Printer className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">
              قوالب وإعدادات الطباعة وتصميم الروشتة
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تخصيص تصميم الروشتة الطبية بمقاس A5 وألوانها والحقول المعروضة وطباعة الفاتورة داخلها، إلى جانب إعدادات الفواتير الحرارية و A4
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastSaved && (
            <span
              suppressHydrationWarning
              className="text-xs text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl"
            >
              آخر حفظ: {new Date(lastSaved).toLocaleString('ar-EG')}
            </span>
          )}
          <button
            type="button"
            onClick={handleTestPrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4 text-teal-600" />
            {activeTab === 'prescription'
              ? `طباعة تجربة روشتة (${form.prescriptionPaperSize})`
              : 'طباعة تجربة فاتورة'}
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200 inline-flex flex-wrap items-center gap-1.5 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('prescription')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 transition cursor-pointer ${
            activeTab === 'prescription'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Stethoscope className="w-4 h-4" />
          تصميم الروشتة الطبية (A5)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('invoice')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 transition cursor-pointer ${
            activeTab === 'invoice'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Receipt className="w-4 h-4" />
          قوالب الفواتير وسندات القبض
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl border text-xs font-bold print:hidden ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* ==================== CONTROLS COLUMN ==================== */}
        <div className="lg:col-span-7 space-y-5 print:hidden">
          {activeTab === 'prescription' ? (
            <>
              {/* 1. Paper Size & Header Style */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <LayoutTemplate className="w-4 h-4 text-teal-600" />
                  مقاس الورق ونمط تصميم الترويسة
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        id: 'A5',
                        title: 'مقاس A5 القياسي (148 × 210 mm)',
                        hint: 'المقاس الطبي المعتمد للروشتات — موفر للورق ومريح للمريض',
                      },
                      {
                        id: 'A4',
                        title: 'مقاس A4 كامل (210 × 297 mm)',
                        hint: 'مناسب للروشتات الطويلة أو التقارير الطبية المفصلة',
                      },
                    ] as const
                  ).map((sz) => {
                    const active = form.prescriptionPaperSize === sz.id;
                    return (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, prescriptionPaperSize: sz.id })
                        }
                        className={`p-3.5 rounded-xl border text-right transition cursor-pointer ${
                          active
                            ? 'border-teal-600 bg-teal-50/70 text-teal-900'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black">{sz.title}</span>
                          {active && (
                            <span className="w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center shrink-0">
                              <Check className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] opacity-75 mt-1">{sz.hint}</p>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    نمط ترويسة الروشتة
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {HEADER_STYLES.map((st) => {
                      const active = form.prescriptionHeaderStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            setForm({ ...form, prescriptionHeaderStyle: st.id })
                          }
                          className={`p-3 rounded-xl border text-right transition cursor-pointer ${
                            active
                              ? 'border-teal-600 bg-teal-50/70 text-teal-900'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="text-xs font-black">{st.label}</div>
                          <div className="text-[10.5px] opacity-75 mt-0.5 leading-snug">
                            {st.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    حجم الخط داخل الروشتة
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'sm', label: 'صغير (مضغوط)' },
                        { id: 'md', label: 'متوسط (متوازن)' },
                        { id: 'lg', label: 'كبير (واضح)' },
                      ] as const
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => setForm({ ...form, printFontSize: sz.id })}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          form.printFontSize === sz.id
                            ? 'border-teal-600 bg-teal-50 text-teal-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 2. Color Theme & Custom Palette */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Palette className="w-4 h-4 text-teal-600" />
                  إعدادات ألوان الروشتة
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PRESCRIPTION_COLOR_PRESETS.map((preset) => {
                    const active = form.prescriptionThemePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            prescriptionThemePreset: preset.id,
                            prescriptionPrimaryColor: preset.primary,
                            prescriptionAccentColor: preset.accent,
                          })
                        }
                        className={`p-3 rounded-xl border text-right flex items-center gap-2.5 transition cursor-pointer ${
                          active
                            ? 'border-slate-900 bg-slate-50 shadow-xs'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center -space-x-1 space-x-reverse shrink-0">
                          <span
                            className="w-5 h-5 rounded-full border border-white shadow-xs"
                            style={{ backgroundColor: preset.primary }}
                          />
                          <span
                            className="w-5 h-5 rounded-full border border-white shadow-xs"
                            style={{ backgroundColor: preset.accent }}
                          />
                        </div>
                        <span className="text-xs font-bold text-slate-800 truncate">
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Hex Color Pickers */}
                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        اللون الرئيسي (العناوين ورمز ℞)
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5" dir="ltr">
                        {form.prescriptionPrimaryColor}
                      </div>
                    </div>
                    <input
                      type="color"
                      value={form.prescriptionPrimaryColor}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          prescriptionThemePreset: 'custom',
                          prescriptionPrimaryColor: e.target.value,
                        })
                      }
                      className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer bg-white p-0.5"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        اللون الثانوي (التفاصيل والأشرطة)
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5" dir="ltr">
                        {form.prescriptionAccentColor}
                      </div>
                    </div>
                    <input
                      type="color"
                      value={form.prescriptionAccentColor}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          prescriptionThemePreset: 'custom',
                          prescriptionAccentColor: e.target.value,
                        })
                      }
                      className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer bg-white p-0.5"
                    />
                  </label>
                </div>
              </div>

              {/* 3. Granular Field Visibility Controls */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-5">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <SlidersHorizontal className="w-4 h-4 text-teal-600" />
                  اختيار المعلومات المطلوب عرضها في الروشتة
                </h2>

                {/* Group A: Center & Doctor */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-500">
                    بيانات المركز والطبيب
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['prescriptionShowLogo', 'إظهار شعار المركز'],
                        ['prescriptionShowEnglishName', 'إظهار الاسم الإنجليزي للمركز'],
                        ['prescriptionShowDoctorInfo', 'إظهار اسم الطبيب والتخصص'],
                        ['prescriptionShowAddressPhone', 'إظهار العنوان وأرقام التواصل'],
                        ['prescriptionShowWorkingHours', 'إظهار مواعيد العمل بالتذييل'],
                        ['prescriptionShowLicense', 'إظهار رقم الترخيص والرقم الضريبي'],
                        ['prescriptionShowSignature', 'إظهار خانة توقيع وختم الطبيب'],
                        ['prescriptionShowQr', 'إظهار رمز QR للتحقق'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(form[key])}
                          onChange={(e) => toggleField(key, e.target.checked)}
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Group B: Patient & Clinical */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-500">
                    بيانات المريض والمحتوى الطبي
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['prescriptionShowDate', 'إظهار تاريخ الزيارة'],
                        ['prescriptionShowPatientFile', 'إظهار رقم ملف المريض'],
                        ['prescriptionShowPatientAgeGender', 'إظهار السن والنوع'],
                        ['prescriptionShowPatientPhone', 'إظهار رقم هاتف المريض'],
                        ['prescriptionShowVitals', 'إظهار العلامات الحيوية (ضغط/نبض/حرارة)'],
                        ['prescriptionShowComplaint', 'إظهار الشكوى الرئيسية'],
                        ['prescriptionShowDiagnosis', 'إظهار التشخيص الطبي'],
                        ['prescriptionShowLabs', 'إظهار طلبات التحاليل والأشعة'],
                        ['prescriptionShowNotes', 'إظهار تعليمات وملاحظات الطبيب'],
                        ['prescriptionShowNextVisit', 'إظهار موعد المتابعة القادمة'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(form[key])}
                          onChange={(e) => toggleField(key, e.target.checked)}
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Group C: Integrated Invoice Inside Prescription */}
                <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-black text-teal-950 flex items-center gap-1.5">
                        <Receipt className="w-4 h-4 text-teal-600" />
                        طباعة الفاتورة داخل الروشتة (افتراضياً)
                      </div>
                      <p className="text-[11px] text-teal-800/80 mt-0.5">
                        يضيف ملخص فاتورة الخدمات داخل ورقة الروشتة A5 مع إمكانية تشغيله أو إيقافه فورياً عند كل طباعة
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={form.prescriptionIncludeInvoice}
                        onChange={(e) =>
                          toggleField('prescriptionIncludeInvoice', e.target.checked)
                        }
                        className="sr-only peer"
                      />
                      <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:-translate-x-5 after:content-[''] after:absolute after:top-0.5 after:right-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-600" />
                    </label>
                  </div>

                  {form.prescriptionIncludeInvoice && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-teal-200/70 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={form.prescriptionInvoiceShowItems}
                          onChange={(e) =>
                            toggleField(
                              'prescriptionInvoiceShowItems',
                              e.target.checked
                            )
                          }
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span className="font-semibold">عرض جدول بنود الخدمات والأسعار</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={form.prescriptionInvoiceShowPaidBalance}
                          onChange={(e) =>
                            toggleField(
                              'prescriptionInvoiceShowPaidBalance',
                              e.target.checked
                            )
                          }
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span className="font-semibold">عرض المدفوع والمتبقي وحالة السداد</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Header & Footer Copy */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      عنوان ترويسة الروشتة
                    </label>
                    <input
                      type="text"
                      value={form.prescriptionHeader}
                      onChange={(e) =>
                        setForm({ ...form, prescriptionHeader: e.target.value })
                      }
                      placeholder="مثال: روشتة طبية معتمدة"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      عبارة تذييل الروشتة
                    </label>
                    <input
                      type="text"
                      value={form.prescriptionFooter}
                      onChange={(e) =>
                        setForm({ ...form, prescriptionFooter: e.target.value })
                      }
                      placeholder="مع تمنياتنا بالشفاء العاجل..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Invoice Paper Format */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Receipt className="w-4 h-4 text-teal-600" />
                  مقاس ورق الفواتير المستقلة
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {PAPER_FORMATS.map((fmt) => {
                    const active = form.defaultInvoiceFormat === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, defaultInvoiceFormat: fmt.id })
                        }
                        className={`p-3 rounded-xl border text-right transition cursor-pointer ${
                          active
                            ? 'border-teal-600 bg-teal-50 text-teal-800'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="text-xs font-black">{fmt.label}</div>
                        <div className="text-[11px] opacity-75 mt-0.5">{fmt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Invoice Display Toggles & Notes */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <FileText className="w-4 h-4 text-teal-600" />
                  عناصر الفاتورة وسند القبض
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {(
                    [
                      ['showLogo', 'إظهار شعار المركز'],
                      ['showAddressPhone', 'إظهار العنوان والهاتف'],
                      ['showTaxNumber', 'إظهار الرقم الضريبي'],
                      ['showDoctorName', 'إظهار اسم الطبيب المعالج'],
                      ['showPatientFileNumber', 'إظهار رقم ملف المريض'],
                      ['showQrCode', 'إظهار رمز QR للتحقق'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={form[key]}
                        onChange={(e) => toggleField(key, e.target.checked)}
                        className="rounded border-slate-300 text-teal-600"
                      />
                      <span className="font-semibold text-slate-700">{label}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      ملاحظة ترويسة الفاتورة
                    </label>
                    <input
                      type="text"
                      value={form.invoiceHeaderNote}
                      onChange={(e) =>
                        setForm({ ...form, invoiceHeaderNote: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      تذييل الفاتورة (سياسة الاستبدال والاسترجاع)
                    </label>
                    <textarea
                      rows={2}
                      value={form.invoiceFooterNote}
                      onChange={(e) =>
                        setForm({ ...form, invoiceFooterNote: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      تذييل سندات القبض
                    </label>
                    <input
                      type="text"
                      value={form.receiptFooterNote}
                      onChange={(e) =>
                        setForm({ ...form, receiptFooterNote: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Save Button Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              يُطبَّق التصميم المحفوظ فوراً على شاشة الكشف الطبي وطباعة الروشتات من الفواتير
            </span>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-black shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ إعدادات التصميم والطباعة'}
            </button>
          </div>
        </div>

        {/* ==================== LIVE PREVIEW COLUMN ==================== */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-3">
          <div className="flex items-center justify-between px-1 print:hidden">
            <div className="text-xs font-black text-slate-700">
              {activeTab === 'prescription'
                ? `معاينة حية للروشتة (${form.prescriptionPaperSize === 'A5' ? 'A5 — 148×210mm' : 'A4 — 210×297mm'})`
                : `معاينة حية للفاتورة (${form.defaultInvoiceFormat})`}
            </div>
            <button
              type="button"
              onClick={handleTestPrint}
              className="text-xs font-bold text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              تجربة الطباعة
            </button>
          </div>

          <div className="bg-slate-200/70 p-4 sm:p-5 rounded-2xl border border-slate-200/90 flex justify-center">
            {activeTab === 'prescription' ? (
              <PrescriptionA5Sheet
                profile={profile}
                config={form}
                currencyCode={numbering.currency}
                data={samplePrescriptionData}
                mode="preview"
              />
            ) : (
              <div
                className={`bg-white border border-slate-300 rounded-xl shadow-sm p-5 space-y-3 w-full ${
                  isThermal ? 'max-w-[300px]' : 'max-w-full'
                } ${previewTextSize}`}
              >
                {/* Invoice Preview Header */}
                <div className="text-center border-b border-dashed border-slate-300 pb-3 space-y-1">
                  {form.showLogo && profile.logoUrl && (
                    <img
                      src={profile.logoUrl}
                      alt="logo"
                      className="h-10 mx-auto object-contain mb-1"
                    />
                  )}
                  <div className="font-black text-sm text-slate-900">
                    {profile.centerName}
                  </div>
                  {form.showAddressPhone && (profile.address || profile.phone) && (
                    <div className="text-[11px] text-slate-500">
                      {[profile.city, profile.address, profile.phone]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  )}
                  {form.showTaxNumber && profile.taxNumber && (
                    <div className="text-[11px] text-slate-500">
                      الرقم الضريبي: {profile.taxNumber}
                    </div>
                  )}
                  <div className="text-[11px] font-bold text-teal-700 pt-0.5">
                    {form.invoiceHeaderNote}
                  </div>
                </div>

                <div className="space-y-1 text-slate-700">
                  <div className="flex justify-between">
                    <span>رقم الفاتورة:</span>
                    <span className="font-mono font-bold" dir="ltr">
                      {formatSequentialNumber(
                        numbering.invoicePrefix,
                        numbering.nextInvoiceNumber,
                        numbering.numberDigits
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>المريض:</span>
                    <span className="font-bold">أحمد محمود علي</span>
                  </div>
                  {form.showPatientFileNumber && (
                    <div className="flex justify-between">
                      <span>رقم الملف:</span>
                      <span className="font-mono" dir="ltr">
                        {formatSequentialNumber(
                          numbering.patientPrefix,
                          numbering.nextPatientNumber,
                          numbering.numberDigits
                        )}
                      </span>
                    </div>
                  )}
                  {form.showDoctorName && (
                    <div className="flex justify-between">
                      <span>الطبيب:</span>
                      <span>د. محمد حسن</span>
                    </div>
                  )}
                </div>

                <div className="border-y border-dashed border-slate-300 py-2 space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>كشف استشاري</span>
                    <span className="tabular-nums">350.00 {currencySymbol}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>متابعة وعمل أشعة</span>
                    <span className="tabular-nums">150.00 {currencySymbol}</span>
                  </div>
                </div>

                <div className="flex justify-between font-black text-slate-900">
                  <span>الإجمالي المستحق</span>
                  <span className="tabular-nums">500.00 {currencySymbol}</span>
                </div>

                {form.showQrCode && (
                  <div className="flex justify-center pt-1">
                    <div className="p-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
                      <QrCode className="w-12 h-12" />
                    </div>
                  </div>
                )}

                {form.invoiceFooterNote && (
                  <div className="text-center text-[10px] text-slate-500 border-t border-dashed border-slate-300 pt-2">
                    {form.invoiceFooterNote}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Clean A5 Print Portal for Sample Prescription Test Print */}
      {isPrintingSampleRx &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="prescription-print-portal">
            <PrescriptionA5Sheet
              profile={profile}
              config={form}
              currencyCode={numbering.currency}
              data={samplePrescriptionData}
              mode="print"
            />
          </div>,
          document.body
        )}
    </div>
  );
}
