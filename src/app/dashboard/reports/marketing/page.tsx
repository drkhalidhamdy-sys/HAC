'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Download,
  Megaphone,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { csvSafeCell, formatCurrency } from '@/lib/inventory-types';
import { PastelDonutChart, PastelKpiCard } from '@/components/PastelReportKit';

interface MarketingPayload {
  summary: {
    newPatients: number;
    returningPatientsCount: number;
    totalAppointments: number;
    completedAppointments: number;
    conversionRate: number;
    totalRevenue: number;
    loyaltyEarned: number;
    loyaltyRedeemed: number;
  };
  channels: {
    sourceId?: string;
    source: string;
    newPatients: number;
    leadsCount?: number;
    convertedLeadsCount?: number;
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    invoicesCount: number;
    revenue: number;
    conversionRate: number;
    avgRevenuePerPatient: number;
  }[];
  monthlyTrend: {
    month: string;
    newPatients: number;
    appointments: number;
    revenue: number;
  }[];
}

export default function ReportsMarketingPage() {
  const [data, setData] = useState<MarketingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      const res = await fetch(`/api/reports/marketing?${params.toString()}`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل تقارير التسويق');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تقارير التسويق');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!data) return;
    const headers = [
      'مصدر المريض / القناة',
      'مرضى جدد',
      'العملاء المحتملون',
      'إجمالي المواعيد',
      'مكتملة',
      'نسبة التحويل %',
      'الفواتير',
      'الإيراد المحصّل',
      'متوسط الإيراد للمريض',
    ];
    const rows = data.channels.map((c) => [
      c.source,
      c.newPatients,
      c.leadsCount ?? 0,
      c.totalAppointments,
      c.completedAppointments,
      c.conversionRate,
      c.invoicesCount,
      c.revenue,
      c.avgRevenuePerPatient,
    ]);
    const csv =
      '\uFEFF' + [headers, ...rows].map((row) => row.map(csvSafeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'marketing-channels-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;
  const revenueChartItems = (data?.channels || []).filter((c) => c.revenue > 0);
  const patientsChartItems = (data?.channels || []).filter((c) => c.newPatients > 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-6 h-6 text-[#0284c7]" />
            تقارير التسويق ومصادر المرضى
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تحليل قنوات استقطاب المرضى المرتبطة مباشرة بشاشة تسجيل المرضى وقسم التسويق، ومعدلات التحويل والعائد المالي
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/crm/sources"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            مصادر المرضى (التسويق)
          </Link>
          <button
            type="button"
            onClick={loadReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!data || data.channels.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            تصدير CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      {/* Date Filter */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs print:hidden">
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

      {/* Pastel KPIs */}
      {summary && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <PastelKpiCard
              compact
              label="مرضى جدد / مترددون"
              value={summary.newPatients}
              tone="sky"
              subtitle={`مترددون بزيارات متكررة: ${summary.returningPatientsCount}`}
            />
            <PastelKpiCard
              compact
              label="معدل إتمام الحجوزات"
              value={`${summary.conversionRate}%`}
              tone="mint"
              subtitle={`${summary.completedAppointments} من ${summary.totalAppointments} موعد`}
            />
            <PastelKpiCard
              compact
              label="إجمالي العائد المحصّل"
              value={`${formatCurrency(summary.totalRevenue)} ج.م`}
              tone="mint"
            />
            <PastelKpiCard
              compact
              label="نقاط ولاء المرضى"
              value={`+${summary.loyaltyEarned}`}
              tone="amber"
              subtitle={`مستبدلة: ${summary.loyaltyRedeemed} نقطة`}
            />
          </div>
        </div>
      )}

      {data && revenueChartItems.length > 0 ? (
        <PastelDonutChart
          title="توزيع العائد حسب القناة التسويقية"
          items={revenueChartItems.map((c) => ({
            name: c.source,
            value: c.revenue,
            count: c.invoicesCount,
          }))}
          totalLabel="إجمالي القنوات"
          totalTone="sky"
          formatValue={(v) => `${formatCurrency(v)} ج.م`}
        />
      ) : data && patientsChartItems.length > 0 ? (
        <PastelDonutChart
          title="توزيع المرضى المسجلين حسب مصدر الوصول"
          items={patientsChartItems.map((c) => ({
            name: c.source,
            value: c.newPatients,
            count: c.newPatients,
          }))}
          totalLabel="إجمالي المرضى"
          totalTone="sky"
          formatValue={(v) => `${v} مريض`}
        />
      ) : null}

      {/* Channels Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
          تحليل مصادر المرضى والعائد لكل قناة تسويقية
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">القناة / مصدر المعرفة</th>
                <th className="p-3.5 font-bold">مرضى جدد</th>
                <th className="p-3.5 font-bold">العملاء المحتملون</th>
                <th className="p-3.5 font-bold">المواعيد (مكتمل / الكل)</th>
                <th className="p-3.5 font-bold">نسبة التحويل</th>
                <th className="p-3.5 font-bold">عدد الفواتير</th>
                <th className="p-3.5 font-bold">الإيراد المحصّل</th>
                <th className="p-3.5 font-bold">متوسط العائد للمريض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    جاري تحليل قنوات التسويق...
                  </td>
                </tr>
              ) : !data || data.channels.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    لا توجد بيانات قنوات تسويقية في الفترة المحددة.
                  </td>
                </tr>
              ) : (
                data.channels.map((ch) => (
                  <tr key={ch.sourceId || ch.source} className="hover:bg-slate-50/80">
                    <td className="p-3.5 font-bold text-slate-900">{ch.source}</td>
                    <td className="p-3.5 font-mono font-bold text-[#0284c7]">{ch.newPatients}</td>
                    <td className="p-3.5 font-mono text-slate-700">{ch.leadsCount ?? 0}</td>
                    <td className="p-3.5 font-mono">
                      {ch.completedAppointments} / {ch.totalAppointments}
                    </td>
                    <td className="p-3.5 font-mono text-emerald-700 font-semibold">
                      {ch.conversionRate}%
                    </td>
                    <td className="p-3.5 font-mono">{ch.invoicesCount}</td>
                    <td className="p-3.5 font-mono font-bold text-slate-900">
                      {formatCurrency(ch.revenue)} ج.م
                    </td>
                    <td className="p-3.5 font-mono text-slate-600">
                      {formatCurrency(ch.avgRevenuePerPatient)} ج.م
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Monthly Growth */}
      {data && data.monthlyTrend.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
            مؤشر النمو الشهري
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 font-bold">الشهر</th>
                  <th className="p-3 font-bold">مرضى جدد</th>
                  <th className="p-3 font-bold">المواعيد</th>
                  <th className="p-3 font-bold">الإيراد المحصّل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.monthlyTrend.map((m) => (
                  <tr key={m.month} className="hover:bg-slate-50/80">
                    <td className="p-3 font-mono font-bold text-slate-900">{m.month}</td>
                    <td className="p-3 font-mono">{m.newPatients}</td>
                    <td className="p-3 font-mono">{m.appointments}</td>
                    <td className="p-3 font-mono font-bold text-emerald-700">
                      {formatCurrency(m.revenue)} ج.م
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
