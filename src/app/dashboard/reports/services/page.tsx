'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Layers,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { csvSafeCell, formatCurrency } from '@/lib/inventory-types';
import { PastelDonutChart, PastelKpiCard } from '@/components/PastelReportKit';

interface SpecialtyRow {
  specialtyId: string;
  specialtyName: string;
  servicesCount: number;
  appointmentsCount: number;
  completedAppointments: number;
  invoicesCount: number;
  billedRevenue: number;
  collectedRevenue: number;
  avgInvoice: number;
}

interface ServiceRow {
  serviceId: string;
  serviceName: string;
  specialtyName: string;
  listPrice: number;
  totalQty: number;
  totalRevenue: number;
}

interface ServicesReportPayload {
  summary: {
    specialtiesCount: number;
    activeServicesCount: number;
    totalAppointments: number;
    totalInvoices: number;
    totalBilled: number;
    totalCollected: number;
    totalUnitsDelivered: number;
  };
  specialtyStats: SpecialtyRow[];
  serviceStats: ServiceRow[];
  specialties: { id: string; name: string }[];
}

export default function ReportsServicesPage() {
  const [data, setData] = useState<ServicesReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [specialtyId, setSpecialtyId] = useState('ALL');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (specialtyId !== 'ALL') params.set('specialtyId', specialtyId);

      const res = await fetch(`/api/reports/services?${params.toString()}`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل تقارير الخدمات والتخصصات');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل التقرير');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, specialtyId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!data) return;
    const headers = ['الخدمة', 'التخصص', 'سعر القائمة', 'عدد المرات', 'إجمالي الإيراد'];
    const rows = data.serviceStats.map((s) => [
      s.serviceName,
      s.specialtyName,
      s.listPrice,
      s.totalQty,
      s.totalRevenue,
    ]);
    const csv =
      '\uFEFF' + [headers, ...rows].map((row) => row.map(csvSafeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'services-specialties-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-6 h-6 text-[#0284c7]" />
            تقارير الخدمات والتخصصات
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            مقارنة أداء التخصصات والعيادات والخدمات الطبية الأكثر طلباً وإيراداً خلال أي فترة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            disabled={!data || data.serviceStats.length === 0}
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

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs print:hidden">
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
        <div>
          <label className="block font-bold text-slate-600 mb-1">التخصص</label>
          <select
            value={specialtyId}
            onChange={(e) => setSpecialtyId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع التخصصات</option>
            {(data?.specialties || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pastel KPIs */}
      {summary && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <PastelKpiCard
              compact
              label="إجمالي المفوتر"
              value={`${formatCurrency(summary.totalBilled)} ج.م`}
              tone="slate"
              subtitle={`${summary.totalInvoices} فاتورة`}
            />
            <PastelKpiCard
              compact
              label="إجمالي المحصّل"
              value={`${formatCurrency(summary.totalCollected)} ج.م`}
              tone="mint"
            />
            <PastelKpiCard
              compact
              label="عدد المواعيد والزيارات"
              value={summary.totalAppointments}
              tone="sky"
            />
            <PastelKpiCard
              compact
              label="الخدمات المنفذة"
              value={summary.totalUnitsDelivered}
              tone="amber"
              subtitle={`من أصل ${summary.activeServicesCount} خدمة فعّالة`}
            />
          </div>
        </div>
      )}

      {data && data.specialtyStats.length > 0 && (
        <PastelDonutChart
          title="توزيع الإيرادات حسب التخصص"
          items={data.specialtyStats.map((row) => ({
            name: row.specialtyName,
            value: row.collectedRevenue || row.billedRevenue,
            count: row.invoicesCount,
          }))}
          totalLabel="إجمالي التخصصات"
          totalTone="sky"
          formatValue={(v) => `${formatCurrency(v)} ج.م`}
        />
      )}

      {/* Specialty Comparison */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
          مقارنة أداء التخصصات والعيادات
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">التخصص</th>
                <th className="p-3.5 font-bold">الخدمات</th>
                <th className="p-3.5 font-bold">المواعيد (مكتمل / الكل)</th>
                <th className="p-3.5 font-bold">الفواتير</th>
                <th className="p-3.5 font-bold">المفوتر</th>
                <th className="p-3.5 font-bold">المحصّل</th>
                <th className="p-3.5 font-bold">متوسط الفاتورة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    جاري تحميل مقارنة التخصصات...
                  </td>
                </tr>
              ) : !data || data.specialtyStats.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    لا توجد بيانات تخصصات متاحة.
                  </td>
                </tr>
              ) : (
                data.specialtyStats.map((row) => (
                  <tr key={row.specialtyId} className="hover:bg-slate-50/80">
                    <td className="p-3.5 font-bold text-slate-900">{row.specialtyName}</td>
                    <td className="p-3.5 font-mono text-slate-600">{row.servicesCount}</td>
                    <td className="p-3.5 font-mono">
                      {row.completedAppointments} / {row.appointmentsCount}
                    </td>
                    <td className="p-3.5 font-mono">{row.invoicesCount}</td>
                    <td className="p-3.5 font-mono font-bold text-slate-900">
                      {formatCurrency(row.billedRevenue)} ج.م
                    </td>
                    <td className="p-3.5 font-mono font-bold text-emerald-700">
                      {formatCurrency(row.collectedRevenue)} ج.م
                    </td>
                    <td className="p-3.5 font-mono text-slate-600">
                      {formatCurrency(row.avgInvoice)} ج.م
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top Services */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
          الخدمات الطبية الأكثر طلباً وإيراداً
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">اسم الخدمة</th>
                <th className="p-3.5 font-bold">التخصص</th>
                <th className="p-3.5 font-bold">سعر القائمة</th>
                <th className="p-3.5 font-bold">عدد مرات التنفيذ</th>
                <th className="p-3.5 font-bold">إجمالي الإيراد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data || data.serviceStats.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    لا توجد خدمات مفوترة خلال الفترة المختارة.
                  </td>
                </tr>
              ) : (
                data.serviceStats.map((sv) => (
                  <tr key={sv.serviceId} className="hover:bg-slate-50/80">
                    <td className="p-3.5 font-bold text-slate-900">{sv.serviceName}</td>
                    <td className="p-3.5 text-slate-600">{sv.specialtyName}</td>
                    <td className="p-3.5 font-mono text-slate-600">
                      {formatCurrency(sv.listPrice)} ج.م
                    </td>
                    <td className="p-3.5 font-mono font-bold text-[#0284c7]">{sv.totalQty}</td>
                    <td className="p-3.5 font-mono font-bold text-slate-900">
                      {formatCurrency(sv.totalRevenue)} ج.م
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
