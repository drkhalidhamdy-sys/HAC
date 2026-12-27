'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Calculator,
  CheckCircle2,
  Hash,
  Percent,
  Save,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  formatSequentialNumber,
  SUPPORTED_CURRENCIES,
  type NumberingTaxConfig,
} from '@/lib/center-settings';

export default function NumberingTaxClient({
  initialNumbering,
  updatedAt,
}: {
  initialNumbering: NumberingTaxConfig;
  updatedAt: string | null;
}) {
  const [form, setForm] = useState<NumberingTaxConfig>(initialNumbering);
  const [lastSaved, setLastSaved] = useState<string | null>(updatedAt);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const selectedCurrency =
    SUPPORTED_CURRENCIES.find((c) => c.code === form.currency) ||
    SUPPORTED_CURRENCIES[0];

  // Live tax preview on a 500 service price
  const sampleBase = 500;
  const effectiveRate = form.taxEnabled ? form.defaultTaxRate : 0;
  const sampleTax = form.taxInclusive
    ? sampleBase - sampleBase / (1 + effectiveRate / 100)
    : (sampleBase * effectiveRate) / 100;
  const sampleNet = form.taxInclusive ? sampleBase - sampleTax : sampleBase;
  const sampleTotal = form.taxInclusive ? sampleBase : sampleBase + sampleTax;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.defaultTaxRate < 0 || form.defaultTaxRate > 100) {
      setFeedback({ type: 'error', text: 'نسبة الضريبة يجب أن تكون بين 0 و 100%' });
      return;
    }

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
        body: JSON.stringify({ section: 'numbering', numbering: form }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data?.error || 'تعذر حفظ الإعدادات' });
        return;
      }
      if (data?.settings?.numbering) {
        setForm(data.settings.numbering);
      }
      setLastSaved(data?.settings?.updatedAt || new Date().toISOString());
      setFeedback({
        type: 'success',
        text: 'تم حفظ إعدادات الترقيم والضريبة والعملة بنجاح',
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
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Hash className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">
              الترقيم والضريبة والعملة
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تخصيص بادئات الفواتير وسندات القبض والمرضى، العملة الافتراضية، ونسبة ضريبة القيمة المضافة
            </p>
          </div>
        </div>

        {lastSaved && (
          <div
            suppressHydrationWarning
            className="text-xs text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl"
          >
            آخر تحديث: {new Date(lastSaved).toLocaleString('ar-EG')}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl border text-xs font-bold ${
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

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Currency & Tax */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Banknote className="w-4 h-4 text-teal-600" />
              العملة وضريبة القيمة المضافة (VAT)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  العملة الافتراضية للنظام
                </label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-semibold"
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-slate-400" />
                  نسبة الضريبة الافتراضية (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  disabled={!form.taxEnabled}
                  value={form.defaultTaxRate}
                  onChange={(e) =>
                    setForm({ ...form, defaultTaxRate: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm disabled:opacity-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.taxEnabled}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      taxEnabled: e.target.checked,
                      defaultTaxRate:
                        e.target.checked && form.defaultTaxRate === 0
                          ? 14
                          : form.defaultTaxRate,
                    })
                  }
                  className="mt-0.5 rounded border-slate-300"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-800">تفعيل احتساب الضريبة</div>
                  <div className="text-slate-500 mt-0.5">
                    تطبيق نسبة الضريبة تلقائياً على الفواتير الجديدة
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!form.taxEnabled}
                  checked={form.taxInclusive}
                  onChange={(e) =>
                    setForm({ ...form, taxInclusive: e.target.checked })
                  }
                  className="mt-0.5 rounded border-slate-300 disabled:opacity-50"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-800">الأسعار شاملة الضريبة</div>
                  <div className="text-slate-500 mt-0.5">
                    عند التعطيل تُضاف الضريبة فوق سعر الخدمة
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Prefixes & Sequences */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Hash className="w-4 h-4 text-teal-600" />
              بادئات وتسلسل ترقيم المستندات
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  بادئة الفواتير
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.invoicePrefix}
                  onChange={(e) =>
                    setForm({ ...form, invoicePrefix: e.target.value })
                  }
                  placeholder="INV-"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  بادئة سندات القبض
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.receiptPrefix}
                  onChange={(e) =>
                    setForm({ ...form, receiptPrefix: e.target.value })
                  }
                  placeholder="REC-"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  بادئة ملفات المرضى
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.patientPrefix}
                  onChange={(e) =>
                    setForm({ ...form, patientPrefix: e.target.value })
                  }
                  placeholder="PT-"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  بادئة المواعيد
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.appointmentPrefix}
                  onChange={(e) =>
                    setForm({ ...form, appointmentPrefix: e.target.value })
                  }
                  placeholder="APT-"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  بادئة سندات الصرف
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.expensePrefix}
                  onChange={(e) =>
                    setForm({ ...form, expensePrefix: e.target.value })
                  }
                  placeholder="EXP-"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عدد خانات الترقيم (الأصفار البادئة)
                </label>
                <select
                  value={form.numberDigits}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      numberDigits: Math.max(3, Math.min(8, Number(e.target.value) || 5)),
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-semibold"
                >
                  <option value={3}>3 خانات (001)</option>
                  <option value={4}>4 خانات (0001)</option>
                  <option value={5}>5 خانات (00001 — افتراضي)</option>
                  <option value={6}>6 خانات (000001)</option>
                  <option value={7}>7 خانات (0000001)</option>
                  <option value={8}>8 خانات (00000001)</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-bold text-slate-600 mb-3">
                أرقام البداية (تُعرض تلقائياً بصيغة الأصفار البادئة مثل{' '}
                <span className="font-mono text-teal-700" dir="ltr">
                  {String(1).padStart(form.numberDigits, '0')}
                </span>
                )
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    بداية الفواتير
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.nextInvoiceNumber}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nextInvoiceNumber: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono"
                  />
                  <div className="text-[11px] text-teal-700 font-mono font-bold mt-1 text-left" dir="ltr">
                    {formatSequentialNumber(form.invoicePrefix, form.nextInvoiceNumber, form.numberDigits)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    بداية سندات القبض
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.nextReceiptNumber}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nextReceiptNumber: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono"
                  />
                  <div className="text-[11px] text-teal-700 font-mono font-bold mt-1 text-left" dir="ltr">
                    {formatSequentialNumber(form.receiptPrefix, form.nextReceiptNumber, form.numberDigits)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    بداية ملفات المرضى
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.nextPatientNumber}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nextPatientNumber: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono"
                  />
                  <div className="text-[11px] text-teal-700 font-mono font-bold mt-1 text-left" dir="ltr">
                    {formatSequentialNumber(form.patientPrefix, form.nextPatientNumber, form.numberDigits)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    بداية سندات الصرف
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.nextExpenseNumber}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nextExpenseNumber: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm font-mono"
                  />
                  <div className="text-[11px] text-teal-700 font-mono font-bold mt-1 text-left" dir="ltr">
                    {formatSequentialNumber(form.expensePrefix, form.nextExpenseNumber, form.numberDigits)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Live Calculation & Code Preview */}
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Calculator className="w-4 h-4 text-teal-600" />
              معاينة الترقيم والضريبة
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">رقم فاتورة نموذجي</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {formatSequentialNumber(
                    form.invoicePrefix,
                    form.nextInvoiceNumber,
                    form.numberDigits
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">رقم سند قبض نموذجي</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {formatSequentialNumber(
                    form.receiptPrefix,
                    form.nextReceiptNumber,
                    form.numberDigits
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">رقم ملف مريض نموذجي</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {formatSequentialNumber(
                    form.patientPrefix,
                    form.nextPatientNumber,
                    form.numberDigits
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">رقم سند صرف نموذجي</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {formatSequentialNumber(
                    form.expensePrefix,
                    form.nextExpenseNumber,
                    form.numberDigits
                  )}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-slate-700">
                مثال احتساب خدمة بسعر {sampleBase} {selectedCurrency.symbol}
              </div>
              <div className="flex justify-between text-slate-600">
                <span>الصافي قبل الضريبة</span>
                <span className="tabular-nums font-semibold">
                  {sampleNet.toFixed(2)} {selectedCurrency.symbol}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>الضريبة ({effectiveRate}%)</span>
                <span className="tabular-nums font-semibold">
                  {sampleTax.toFixed(2)} {selectedCurrency.symbol}
                </span>
              </div>
              <div className="flex justify-between font-black text-slate-900 border-t border-slate-200 pt-2">
                <span>الإجمالي النهائي</span>
                <span className="tabular-nums text-teal-700">
                  {sampleTotal.toFixed(2)} {selectedCurrency.symbol}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-black shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ إعدادات الترقيم والضريبة'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
