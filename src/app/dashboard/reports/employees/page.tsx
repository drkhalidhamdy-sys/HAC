'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Printer,
  RefreshCw,
  Users,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { csvSafeCell, formatCurrency } from '@/lib/inventory-types';
import { PastelKpiCard } from '@/components/PastelReportKit';

interface EmployeeReportRow {
  id: string;
  fullName: string;
  role: string;
  roleLabel: string;
  department: string;
  jobTitle: string;
  isActive: boolean;
  baseSalary: number;
  totalTasks: number;
  completedTasks: number;
  taskCompletionRate: number;
  totalPoints: number;
  pointsValue: number;
  bonuses: number;
  deductions: number;
  invoicesCreatedCount: number;
  invoicesRevenue: number;
  latestScore: number | null;
  latestGrade: string | null;
  latestPeriod: string | null;
}

interface EmployeesReportPayload {
  summary: {
    totalEmployees: number;
    activeEmployees: number;
    totalTasks: number;
    completedTasks: number;
    totalPoints: number;
    totalPointsValue: number;
    totalBonuses: number;
    totalDeductions: number;
    totalInvoicesCreated: number;
    avgScore: number;
  };
  rows: EmployeeReportRow[];
  departments: string[];
  roles: { id: string; label: string }[];
}

const GRADE_LABELS: Record<string, string> = {
  EXCELLENT: 'ممتاز',
  VERY_GOOD: 'جيد جداً',
  GOOD: 'جيد',
  NEEDS_IMPROVEMENT: 'يحتاج تحسين',
};

export default function ReportsEmployeesPage() {
  const [data, setData] = useState<EmployeesReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [department, setDepartment] = useState('ALL');
  const [role, setRole] = useState('ALL');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (department !== 'ALL') params.set('department', department);
      if (role !== 'ALL') params.set('role', role);

      const res = await fetch(`/api/reports/employees?${params.toString()}`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل تقارير الموظفين');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تقارير الموظفين');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, department, role]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!data) return;
    const headers = [
      'الموظف',
      'الدور الوظيفي',
      'القسم',
      'المهام المكتملة',
      'إجمالي المهام',
      'نسبة الإنجاز %',
      'النقاط',
      'قيمة النقاط',
      'الحوافز',
      'الخصومات',
      'الفواتير المسجلة',
      'التقييم',
    ];
    const rows = data.rows.map((r) => [
      r.fullName,
      r.roleLabel,
      r.department,
      r.completedTasks,
      r.totalTasks,
      r.taskCompletionRate,
      r.totalPoints,
      r.pointsValue,
      r.bonuses,
      r.deductions,
      r.invoicesCreatedCount,
      r.latestScore !== null ? `${r.latestScore}%` : '—',
    ]);
    const csv =
      '\uFEFF' + [headers, ...rows].map((row) => row.map(csvSafeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'employees-performance-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-[#0284c7]" />
            تقارير أداء وإنتاجية الموظفين
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تحليل إنجاز المهام اليومية، رصيد النقاط والحوافز، الفواتير المسجلة، وتقييمات الأداء لكل موظف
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
            disabled={!data || data.rows.length === 0}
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
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs print:hidden">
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
          <label className="block font-bold text-slate-600 mb-1">القسم</label>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">كل الأقسام</option>
            {(data?.departments || []).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">الدور الوظيفي</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">كل الأدوار</option>
            {(data?.roles || []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pastel KPI Strip */}
      {summary && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <PastelKpiCard
              compact
              label="الموظفون النشطون"
              value={`${summary.activeEmployees} / ${summary.totalEmployees}`}
              tone="sky"
            />
            <PastelKpiCard
              compact
              label="إنجاز المهام اليومية"
              value={`${summary.completedTasks} / ${summary.totalTasks}`}
              tone="mint"
            />
            <PastelKpiCard
              compact
              label="إجمالي نقاط الأداء"
              value={`${summary.totalPoints} نقطة`}
              tone="slate"
              dir="rtl"
              subtitle={`القيمة: ${formatCurrency(summary.totalPointsValue)} ج.م`}
            />
            <PastelKpiCard
              compact
              label="الحوافز والجزاءات"
              value={`+${formatCurrency(summary.totalBonuses)} / -${formatCurrency(summary.totalDeductions)}`}
              tone={summary.totalDeductions > summary.totalBonuses ? 'rose' : 'amber'}
              subtitle={`متوسط التقييم: ${summary.avgScore}%`}
            />
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">الموظف</th>
                <th className="p-3.5 font-bold">القسم / الدور</th>
                <th className="p-3.5 font-bold">المهام اليومية</th>
                <th className="p-3.5 font-bold">النقاط وقيمتها</th>
                <th className="p-3.5 font-bold">الحوافز / الخصم</th>
                <th className="p-3.5 font-bold">الفواتير المسجلة</th>
                <th className="p-3.5 font-bold">آخر تقييم أداء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    جاري تجهيز تقارير الموظفين...
                  </td>
                </tr>
              ) : !data || data.rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    لا توجد بيانات موظفين مطابقة للفلاتر المحددة.
                  </td>
                </tr>
              ) : (
                data.rows.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/80">
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{emp.fullName}</div>
                      <div className="text-[11px] text-slate-400">{emp.jobTitle}</div>
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-700">{emp.department}</div>
                      <div className="text-[11px] text-slate-400">{emp.roleLabel}</div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums">
                      <div className="font-bold text-slate-900">
                        {emp.completedTasks} / {emp.totalTasks}
                      </div>
                      <div className="text-[11px] text-emerald-600">
                        إنجاز {emp.taskCompletionRate}%
                      </div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums">
                      <div className="font-bold text-[#0284c7]">{emp.totalPoints} نقطة</div>
                      <div className="text-[11px] text-slate-500">
                        {formatCurrency(emp.pointsValue)} ج.م
                      </div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums">
                      <div className="text-emerald-700 font-semibold">
                        +{formatCurrency(emp.bonuses)}
                      </div>
                      <div className="text-rose-600">-{formatCurrency(emp.deductions)}</div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums">
                      <div className="font-bold text-slate-900">
                        {emp.invoicesCreatedCount} فاتورة
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatCurrency(emp.invoicesRevenue)} ج.م
                      </div>
                    </td>
                    <td className="p-3.5">
                      {emp.latestScore !== null ? (
                        <div>
                          <span className="font-mono font-bold text-slate-900">
                            {emp.latestScore}%
                          </span>{' '}
                          <span className="text-[11px] text-slate-500">
                            ({GRADE_LABELS[emp.latestGrade || ''] || emp.latestGrade})
                          </span>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {emp.latestPeriod}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">لم يُقيّم بعد</span>
                      )}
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
