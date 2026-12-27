'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpLeft,
  FileBarChart2,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { formatCurrency, formatUtcDate } from '@/lib/inventory-types';
import { PastelDonutChart, PastelKpiCard } from '@/components/PastelReportKit';

interface ComprehensivePayload {
  centerName: string;
  financial: {
    invoicesCount: number;
    grossBilled: number;
    totalCollected: number;
    totalRefunds: number;
    totalExpenses: number;
    netSurplus: number;
    totalSafeBalance: number;
    safes: { id: string; name: string; type: string; currentBalance: number }[];
  };
  clinical: {
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    newPatients: number;
    totalPatients: number;
    activeDoctors: number;
  };
  operations: {
    activeEmployees: number;
    totalTasks: number;
    completedTasks: number;
    inventoryItemsCount: number;
    inventoryValue: number;
    lowStockCount: number;
    pendingPurchaseOrders: number;
    expiringLicenses: number;
  };
  topSpecialties: {
    name: string;
    invoicesCount: number;
    revenue: number;
    appointments: number;
  }[];
  topDoctors: {
    name: string;
    invoicesCount: number;
    revenue: number;
  }[];
}

export default function ComprehensiveReportPage() {
  const [data, setData] = useState<ComprehensivePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadReport = useCallback(
    async (overrideFrom?: string, overrideTo?: string) => {
      setLoading(true);
      setError('');
      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams();
        const f = overrideFrom !== undefined ? overrideFrom : fromDate;
        const t = overrideTo !== undefined ? overrideTo : toDate;
        if (f) params.set('from', f);
        if (t) params.set('to', t);

        const res = await fetch(`/api/reports/comprehensive?${params.toString()}`, {
          headers,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'تعذر تحميل التقرير الشامل');
        setData(json);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'تعذر تحميل التقرير الشامل');
      } finally {
        setLoading(false);
      }
    },
    [fromDate, toDate]
  );

  useEffect(() => {
    loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyPreset = (preset: 'TODAY' | 'MONTH' | 'ALL') => {
    const now = new Date();
    if (preset === 'ALL') {
      setFromDate('');
      setToDate('');
      loadReport('', '');
      return;
    }
    const today = formatUtcDate(now);
    if (preset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
      loadReport(today, today);
      return;
    }
    const monthStart = `${today.slice(0, 7)}-01`;
    setFromDate(monthStart);
    setToDate(today);
    loadReport(monthStart, today);
  };

  const quickLinks = [
    { label: 'تقرير خزينة / حساب', href: '/dashboard/reports/treasury' },
    { label: 'كشف الإيرادات والمصروفات', href: '/dashboard/invoices/revenue-expenses' },
    { label: 'تقارير الأطباء', href: '/dashboard/reports/doctors' },
    { label: 'تقارير المرضى', href: '/dashboard/reports/patients' },
    { label: 'تقارير الموظفين', href: '/dashboard/reports/employees' },
    { label: 'تقارير الخدمات والتخصصات', href: '/dashboard/reports/services' },
    { label: 'تقارير التسويق', href: '/dashboard/reports/marketing' },
    { label: 'تقارير المخزن', href: '/dashboard/inventory/reports' },
    { label: 'تقرير الواتساب اليومي', href: '/dashboard/reports/whatsapp' },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileBarChart2 className="w-6 h-6 text-[#0284c7]" />
            التقرير التنفيذي الشامل للمركز
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            ملخص تنفيذي موحد للحسابات والخزائن والعيادات والأطباء والمخزن والمهام خلال أي فترة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadReport()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة التقرير الشامل
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-end justify-between gap-3 text-xs print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">من تاريخ</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
            />
          </div>
          <button
            type="button"
            onClick={() => loadReport()}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
          >
            تطبيق الفترة
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset('TODAY')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
          >
            اليوم
          </button>
          <button
            type="button"
            onClick={() => applyPreset('MONTH')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
          >
            هذا الشهر
          </button>
          <button
            type="button"
            onClick={() => applyPreset('ALL')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
          >
            كل الفترات
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-400">
          جاري تجميع بيانات التقرير الشامل...
        </div>
      ) : data ? (
        <>
          {/* Section 1: Financial Summary */}
          <section className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-800">
              1. الملخص المالي والخزائن
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <PastelKpiCard
                compact
                label="إجمالي التحصيل"
                value={`${formatCurrency(data.financial.totalCollected)} ج.م`}
                tone="mint"
                subtitle={`${data.financial.invoicesCount} فاتورة`}
              />
              <PastelKpiCard
                compact
                label="المصروفات"
                value={`${formatCurrency(data.financial.totalExpenses)} ج.م`}
                tone="rose"
              />
              <PastelKpiCard
                compact
                label="المرتجعات"
                value={`${formatCurrency(data.financial.totalRefunds)} ج.م`}
                tone="amber"
              />
              <PastelKpiCard
                compact
                label="صافي الفائض النقدي"
                value={`${formatCurrency(data.financial.netSurplus)} ج.م`}
                tone={data.financial.netSurplus >= 0 ? 'sky' : 'rose'}
              />
              <PastelKpiCard
                compact
                label="أرصدة الخزائن الحالية"
                value={`${formatCurrency(data.financial.totalSafeBalance)} ج.م`}
                tone="slate"
                subtitle={`${data.financial.safes.length} خزينة نشطة`}
              />
            </div>
          </section>

          {/* Section 2: Clinical & Operational */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3.5 shadow-xs">
              <h2 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-2.5">
                2. مؤشرات العيادات والمرضى
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <PastelKpiCard
                  compact
                  label="إجمالي المواعيد"
                  value={data.clinical.totalAppointments}
                  tone="sky"
                />
                <PastelKpiCard
                  compact
                  label="المواعيد المكتملة"
                  value={data.clinical.completedAppointments}
                  tone="mint"
                />
                <PastelKpiCard
                  compact
                  label="المرضى الجدد بالفترة"
                  value={data.clinical.newPatients}
                  tone="sky"
                />
                <PastelKpiCard
                  compact
                  label="ملفات المرضى / الأطباء"
                  value={`${data.clinical.totalPatients} / ${data.clinical.activeDoctors}`}
                  tone="slate"
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3.5 shadow-xs">
              <h2 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-2.5">
                3. التشغيل والمخزن والموارد البشرية
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <PastelKpiCard
                  compact
                  label="قيمة المخزون النشط"
                  value={`${formatCurrency(data.operations.inventoryValue)} ج.م`}
                  tone="sky"
                />
                <PastelKpiCard
                  compact
                  label="نواقص المخزن / طلبات الشراء"
                  value={`${data.operations.lowStockCount} / ${data.operations.pendingPurchaseOrders}`}
                  tone={data.operations.lowStockCount > 0 ? 'amber' : 'slate'}
                />
                <PastelKpiCard
                  compact
                  label="إنجاز المهام اليومية"
                  value={`${data.operations.completedTasks} / ${data.operations.totalTasks}`}
                  tone="mint"
                />
                <PastelKpiCard
                  compact
                  label="الموظفون / تراخيص تنتهي قريباً"
                  value={`${data.operations.activeEmployees} / ${data.operations.expiringLicenses}`}
                  tone={data.operations.expiringLicenses > 0 ? 'rose' : 'slate'}
                />
              </div>
            </div>
          </section>

          {data.topSpecialties.length > 0 && (
            <PastelDonutChart
              title="توزيع الإيرادات المحصّلة حسب التخصص"
              items={data.topSpecialties.map((s) => ({
                name: s.name,
                value: s.revenue,
                count: s.invoicesCount,
              }))}
              totalLabel="إجمالي التخصصات"
              totalTone="mint"
              formatValue={(v) => `${formatCurrency(v)} ج.م`}
            />
          )}

          {/* Section 3: Top Specialties & Top Doctors */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
                أعلى التخصصات إيراداً
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="p-3">التخصص</th>
                      <th className="p-3">المواعيد</th>
                      <th className="p-3">الفواتير</th>
                      <th className="p-3">الإيراد المحصّل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.topSpecialties.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-400">
                          لا توجد بيانات بالفترة المختارة
                        </td>
                      </tr>
                    ) : (
                      data.topSpecialties.map((s) => (
                        <tr key={s.name}>
                          <td className="p-3 font-bold text-slate-900">{s.name}</td>
                          <td className="p-3 font-mono">{s.appointments}</td>
                          <td className="p-3 font-mono">{s.invoicesCount}</td>
                          <td className="p-3 font-mono font-bold text-emerald-700">
                            {formatCurrency(s.revenue)} ج.م
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
                أعلى الأطباء إيراداً
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="p-3">الطبيب</th>
                      <th className="p-3">عدد الفواتير</th>
                      <th className="p-3">الإيراد المحصّل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.topDoctors.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="p-6 text-center text-slate-400">
                          لا توجد بيانات بالفترة المختارة
                        </td>
                      </tr>
                    ) : (
                      data.topDoctors.map((d) => (
                        <tr key={d.name}>
                          <td className="p-3 font-bold text-slate-900">{d.name}</td>
                          <td className="p-3 font-mono">{d.invoicesCount}</td>
                          <td className="p-3 font-mono font-bold text-[#0284c7]">
                            {formatCurrency(d.revenue)} ج.م
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Quick Jump Links to Detailed Reports */}
          <section className="space-y-3 print:hidden">
            <h2 className="text-sm font-bold text-slate-700">الانتقال السريع للتقارير التفصيلية</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {quickLinks.map((lnk) => (
                <Link
                  key={lnk.href}
                  href={lnk.href}
                  className="bg-white hover:bg-sky-50/50 border border-slate-200 hover:border-sky-200 rounded-xl p-3.5 flex items-center justify-between text-xs font-bold text-slate-800 transition-colors"
                >
                  <span className="truncate">{lnk.label}</span>
                  <ArrowUpLeft className="w-4 h-4 text-[#0284c7] shrink-0" />
                </Link>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}