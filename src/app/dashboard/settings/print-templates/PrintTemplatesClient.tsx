'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Printer,
  QrCode,
  Receipt,
  Save,
  Stethoscope,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  formatSequentialNumber,
  SUPPORTED_CURRENCIES,
  type CenterProfileConfig,
  type NumberingTaxConfig,
  type PrintTemplatesConfig,
} from '@/lib/center-settings';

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
  const [previewTab, setPreviewTab] = useState<'invoice' | 'prescription'>('invoice');
  const [lastSaved, setLastSaved] = useState<string | null>(updatedAt);
  const [saving, setSaving] = useState(false);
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
        text: 'تم حفظ قوالب وإعدادات الطباعة بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Printer className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">
              قوالب وإعدادات الطباعة
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تخصيص شكل الفواتير الحرارية و A4 والروشتات الطبية وترويسات وتذييلات الطباعة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {lastSaved && (
            <span className="text-xs text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
              آخر حفظ: {new Date(lastSaved).toLocaleString('ar-EG')}
            </span>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            طباعة تجربة
          </button>
        </div>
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
        {/* Left Controls */}
        <div className="lg:col-span-7 space-y-6 print:hidden">
          {/* Paper Format & Font Size */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Receipt className="w-4 h-4 text-teal-600" />
              مقاس الورق وحجم الخط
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

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                حجم خط المطبوعات
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'sm', label: 'صغير (مضغوط)' },
                    { id: 'md', label: 'متوسط (افتراضي)' },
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
                    onChange={(e) =>
                      setForm({ ...form, [key]: e.target.checked })
                    }
                    className="rounded border-slate-300"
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

          {/* Prescription Template */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Stethoscope className="w-4 h-4 text-teal-600" />
              إعدادات طباعة الروشتة الطبية
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              {(
                [
                  ['prescriptionShowVitals', 'إظهار العلامات الحيوية'],
                  ['prescriptionShowDiagnosis', 'إظهار التشخيص'],
                  ['prescriptionShowNextVisit', 'إظهار موعد المتابعة'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={form[key]}
                    onChange={(e) =>
                      setForm({ ...form, [key]: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span className="font-semibold text-slate-700">{label}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تذييل الروشتة الطبية
                </label>
                <input
                  type="text"
                  value={form.prescriptionFooter}
                  onChange={(e) =>
                    setForm({ ...form, prescriptionFooter: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-black shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'جاري الحفظ...' : 'حفظ إعدادات الطباعة'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Live Preview */}
        <div className="lg:col-span-5 space-y-3">
          <div className="bg-white p-2 rounded-xl border border-slate-200 flex items-center gap-1 print:hidden">
            <button
              type="button"
              onClick={() => setPreviewTab('invoice')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                previewTab === 'invoice'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              معاينة الفاتورة
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('prescription')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                previewTab === 'prescription'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              معاينة الروشتة
            </button>
          </div>

          <div className="bg-slate-100/80 p-4 rounded-2xl border border-slate-200 flex justify-center">
            <div
              className={`bg-white border border-slate-300 rounded-xl shadow-sm p-5 space-y-3 w-full ${
                previewTab === 'invoice' && isThermal ? 'max-w-[300px]' : 'max-w-full'
              } ${previewTextSize}`}
            >
              {/* Header */}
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
                  {previewTab === 'invoice'
                    ? form.invoiceHeaderNote
                    : form.prescriptionHeader}
                </div>
              </div>

              {previewTab === 'invoice' ? (
                <>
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
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1 text-slate-700 border-b border-slate-200 pb-2">
                    <div>
                      المريض: <strong>أحمد محمود</strong>
                    </div>
                    <div className="text-left">التاريخ: 2026-12-16</div>
                    {form.showDoctorName && <div>د. محمد حسن</div>}
                    {form.showPatientFileNumber && (
                      <div className="text-left font-mono" dir="ltr">
                        {formatSequentialNumber(
                          numbering.patientPrefix,
                          numbering.nextPatientNumber,
                          numbering.numberDigits
                        )}
                      </div>
                    )}
                  </div>

                  {form.prescriptionShowVitals && (
                    <div className="bg-slate-50 rounded-lg p-2 text-[11px] text-slate-600 flex flex-wrap gap-3">
                      <span>الضغط: 120/80</span>
                      <span>النبض: 76</span>
                      <span>الحرارة: 36.8°C</span>
                    </div>
                  )}

                  {form.prescriptionShowDiagnosis && (
                    <div className="text-slate-700">
                      <span className="font-bold">التشخيص: </span>
                      التهاب بسيط — متابعة علاجية
                    </div>
                  )}

                  <div className="py-2 space-y-1.5 border-y border-slate-200">
                    <div className="font-black text-teal-700">R/</div>
                    <div className="font-semibold text-slate-800">
                      1. Paracetamol 500mg — قرص كل 8 ساعات بعد الأكل
                    </div>
                    <div className="font-semibold text-slate-800">
                      2. Vitamin C 1000mg — قرص يومياً لمدة أسبوع
                    </div>
                  </div>

                  {form.prescriptionShowNextVisit && (
                    <div className="text-[11px] text-slate-600">
                      موعد المتابعة القادم: بعد 7 أيام
                    </div>
                  )}

                  {form.prescriptionFooter && (
                    <div className="text-center text-[10px] text-slate-500 border-t border-dashed border-slate-300 pt-2">
                      {form.prescriptionFooter}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
