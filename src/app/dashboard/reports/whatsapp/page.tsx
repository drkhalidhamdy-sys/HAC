'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  MessageSquareText,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { formatCurrency, formatUtcDate } from '@/lib/inventory-types';

interface WhatsappReportPayload {
  centerName: string;
  fromDate: string;
  toDate: string;
  financial: {
    invoicesCount: number;
    totalCollected: number;
    totalRefunds: number;
    totalExpenses: number;
    netCash: number;
    totalSafeBalance: number;
  };
  clinical: {
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    newPatients: number;
  };
  topSpecialties: { name: string; revenue: number; count: number }[];
  topDoctors: { name: string; revenue: number; count: number }[];
  tasks: { total: number; completed: number };
  lowStockItems: { name: string; qty: number; min: number; unit: string }[];
}

export default function ReportsWhatsappPage() {
  const [data, setData] = useState<WhatsappReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [copied, setCopied] = useState(false);

  const [includeFinancial, setIncludeFinancial] = useState(true);
  const [includeClinical, setIncludeClinical] = useState(true);
  const [includeSpecialties, setIncludeSpecialties] = useState(true);
  const [includeDoctors, setIncludeDoctors] = useState(true);
  const [includeOperations, setIncludeOperations] = useState(true);
  const [customText, setCustomText] = useState('');
  const [isEdited, setIsEdited] = useState(false);

  const loadData = useCallback(async (f?: string, t?: string) => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (f) params.set('from', f);
      if (t) params.set('to', t);

      const res = await fetch(`/api/reports/whatsapp?${params.toString()}`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر توليد ملخص الواتساب');
      setData(json);
      setIsEdited(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر توليد ملخص الواتساب');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const today = formatUtcDate(new Date());
    setFromDate(today);
    setToDate(today);
    loadData(today, today);
  }, [loadData]);

  const generatedMessage = useMemo(() => {
    if (!data) return '';
    const dateLabel =
      data.fromDate === data.toDate
        ? data.fromDate
        : `من ${data.fromDate} إلى ${data.toDate}`;

    const lines: string[] = [
      `*التقرير التنفيذي اليومي - ${data.centerName}*`,
      `التاريخ: ${dateLabel}`,
      '────────────────────',
    ];

    if (includeFinancial) {
      lines.push(
        '*أولاً: الملخص المالي*',
        `- عدد الفواتير: ${data.financial.invoicesCount}`,
        `- إجمالي التحصيل: ${formatCurrency(data.financial.totalCollected)} ج.م`,
        `- المصروفات: ${formatCurrency(data.financial.totalExpenses)} ج.م`,
        `- المرتجعات: ${formatCurrency(data.financial.totalRefunds)} ج.م`,
        `- صافي الحركة النقدية: ${formatCurrency(data.financial.netCash)} ج.م`,
        `- إجمالي أرصدة الخزائن حالياً: ${formatCurrency(data.financial.totalSafeBalance)} ج.م`,
        ''
      );
    }

    if (includeClinical) {
      lines.push(
        '*ثانياً: العيادات والمرضى*',
        `- إجمالي المواعيد: ${data.clinical.totalAppointments}`,
        `- المواعيد المكتملة: ${data.clinical.completedAppointments}`,
        `- الملغاة / عدم الحضور: ${data.clinical.cancelledAppointments}`,
        `- المرضى الجدد: ${data.clinical.newPatients}`,
        ''
      );
    }

    if (includeSpecialties && data.topSpecialties.length > 0) {
      lines.push('*ثالثاً: أعلى التخصصات*');
      for (const s of data.topSpecialties) {
        lines.push(`• ${s.name}: ${formatCurrency(s.revenue)} ج.م (${s.count} فاتورة)`);
      }
      lines.push('');
    }

    if (includeDoctors && data.topDoctors.length > 0) {
      lines.push('*رابعاً: أعلى الأطباء*');
      for (const d of data.topDoctors) {
        lines.push(`• د. ${d.name}: ${formatCurrency(d.revenue)} ج.م (${d.count} فاتورة)`);
      }
      lines.push('');
    }

    if (includeOperations) {
      lines.push(
        '*خامساً: التشغيل والمهام والمخزن*',
        `- المهام اليومية المنجزة: ${data.tasks.completed} من ${data.tasks.total}`
      );
      if (data.lowStockItems.length > 0) {
        lines.push(`- تنبيه نواقص المخزن (${data.lowStockItems.length} أصناف):`);
        for (const it of data.lowStockItems) {
          lines.push(`  • ${it.name}: متبقي ${it.qty} ${it.unit}`);
        }
      } else {
        lines.push('- المخزن: لا توجد نواقص حرجة حالياً.');
      }
    }

    return lines.join('\n').trim();
  }, [
    data,
    includeFinancial,
    includeClinical,
    includeSpecialties,
    includeDoctors,
    includeOperations,
  ]);

  const activeMessage = isEdited ? customText : generatedMessage;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('تعذر النسخ التلقائي، يمكنك تحديد النص ونسخه يدوياً.');
    }
  };

  const normalizedPhone = recipientPhone.replace(/[^\d]/g, '');
  const whatsappHref = normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(activeMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(activeMessage)}`;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <MessageSquareText className="w-6 h-6 text-emerald-600" />
            تقرير الواتساب اليومي للإدارة
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            توليد ملخص منسّق جاهز للإرسال فوراً عبر واتساب بأرقام حقيقية ومباشرة من النظام
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadData(fromDate, toDate)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          تحديث الأرقام
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
          <h2 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2.5">
            إعدادات التقرير والفترة
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-600 mb-1">من تاريخ</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">إلى تاريخ</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadData(fromDate, toDate)}
            disabled={loading}
            className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
          >
            {loading ? 'جاري التوليد...' : 'توليد التقرير لهذه الفترة'}
          </button>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="font-bold text-slate-700">الأقسام المضمّنة في الرسالة</div>
            {[
              { label: 'الملخص المالي والخزائن', val: includeFinancial, set: setIncludeFinancial },
              { label: 'المواعيد والمرضى الجدد', val: includeClinical, set: setIncludeClinical },
              { label: 'أعلى التخصصات إيراداً', val: includeSpecialties, set: setIncludeSpecialties },
              { label: 'أعلى الأطباء إيراداً', val: includeDoctors, set: setIncludeDoctors },
              { label: 'المهام وتنبيهات المخزن', val: includeOperations, set: setIncludeOperations },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center gap-2 cursor-pointer text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={item.val}
                  onChange={(e) => {
                    item.set(e.target.checked);
                    setIsEdited(false);
                  }}
                  className="accent-[#0284c7]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label className="block font-bold text-slate-700">
              رقم واتساب المستلم (اختياري بكود الدولة مثل 2010...)
            </label>
            <input
              type="text"
              dir="ltr"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="201001234567"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Message Preview & Share Column */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-bold text-sm text-slate-900">نص رسالة الواتساب الجاهزة</h2>
              <p className="text-[11px] text-slate-500">
                يمكنك تعديل أي سطر يدوياً قبل النسخ أو الإرسال
              </p>
            </div>
            {isEdited && (
              <button
                type="button"
                onClick={() => setIsEdited(false)}
                className="text-xs text-[#0284c7] font-semibold hover:underline cursor-pointer"
              >
                إعادة النص التلقائي
              </button>
            )}
          </div>

          <textarea
            rows={18}
            value={activeMessage}
            onChange={(e) => {
              setCustomText(e.target.value);
              setIsEdited(true);
            }}
            className="w-full p-4 rounded-xl border border-slate-200 bg-slate-50/70 text-xs leading-relaxed text-slate-800 outline-none focus:bg-white focus:border-emerald-500"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!activeMessage}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied ? 'تم نسخ التقرير بنجاح' : 'نسخ التقرير'}
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <ExternalLink className="w-4 h-4" />
              إرسال مباشرة عبر واتساب
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
