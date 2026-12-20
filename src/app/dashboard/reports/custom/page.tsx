'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Play,
  Printer,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { csvSafeCell } from '@/lib/inventory-types';

const DATASET_OPTIONS = [
  { id: 'invoices', label: 'الفواتير والإيرادات' },
  { id: 'expenses', label: 'سندات المصروفات' },
  { id: 'appointments', label: 'المواعيد والحجوزات' },
  { id: 'patients', label: 'سجل المرضى' },
  { id: 'inventory', label: 'أرصدة المخزن' },
  { id: 'employee_points', label: 'نقاط وحوافز الموظفين' },
] as const;

const STATUS_OPTIONS_BY_DATASET: Record<string, { value: string; label: string }[]> = {
  invoices: [
    { value: 'ALL', label: 'كل الحالات' },
    { value: 'PAID', label: 'مسددة' },
    { value: 'PARTIAL', label: 'سداد جزئي' },
    { value: 'NEW', label: 'جديدة' },
    { value: 'REFUNDED', label: 'مرتجع' },
  ],
  appointments: [
    { value: 'ALL', label: 'كل الحالات' },
    { value: 'BOOKED', label: 'محجوز' },
    { value: 'ARRIVED', label: 'حضر' },
    { value: 'COMPLETED', label: 'مكتمل' },
    { value: 'CANCELLED', label: 'ملغي' },
    { value: 'NO_SHOW', label: 'لم يحضر' },
  ],
  inventory: [
    { value: 'ALL', label: 'كل الأصناف' },
    { value: 'LOW', label: 'النواقص فقط' },
    { value: 'OUT', label: 'النافد فقط (0)' },
  ],
};

interface CustomReportPayload {
  dataset: string;
  columns: { key: string; label: string }[];
  summary: { label: string; value: string }[];
  rows: Record<string, string>[];
}

export default function ReportsCustomPage() {
  const [dataset, setDataset] = useState<string>('invoices');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [visibleCols, setVisibleCols] = useState<string[]>([]);

  const [data, setData] = useState<CustomReportPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runReport = useCallback(
    async (overrideDataset?: string) => {
      const target = overrideDataset || dataset;
      setLoading(true);
      setError('');
      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams({ dataset: target });
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
        if (status !== 'ALL') params.set('status', status);
        if (search.trim()) params.set('search', search.trim());

        const res = await fetch(`/api/reports/custom?${params.toString()}`, { headers });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'تعذر تشغيل التقرير المخصص');
        setData(json);
        setVisibleCols(
          Array.isArray(json.columns)
            ? json.columns.map((c: { key: string }) => c.key)
            : []
        );
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'تعذر تشغيل التقرير');
      } finally {
        setLoading(false);
      }
    },
    [dataset, fromDate, toDate, status, search]
  );

  useEffect(() => {
    runReport('invoices');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeColumns = (data?.columns || []).filter((c) => visibleCols.includes(c.key));

  const toggleColumn = (key: string) => {
    setVisibleCols((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const exportCsv = () => {
    if (!data || activeColumns.length === 0) return;
    const headers = activeColumns.map((c) => c.label);
    const rows = data.rows.map((r) => activeColumns.map((c) => r[c.key] ?? ''));
    const csv =
      '\uFEFF' + [headers, ...rows].map((row) => row.map(csvSafeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `custom-report-${dataset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusOptions = STATUS_OPTIONS_BY_DATASET[dataset] || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="w-6 h-6 text-[#0284c7]" />
            صانع التقارير المخصصة
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            اختر مصدر البيانات والفترة والفلاتر والأعمدة المطلوبة لتوليد تقرير فوري قابل للطباعة والتصدير
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            طباعة التقرير
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      {/* Builder Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">مصدر البيانات</label>
            <select
              value={dataset}
              onChange={(e) => {
                setDataset(e.target.value);
                setStatus('ALL');
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7] font-semibold"
            >
              {DATASET_OPTIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">من تاريخ</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
            />
          </div>

          {statusOptions.length > 0 ? (
            <div>
              <label className="block font-bold text-slate-700 mb-1">الحالة</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
              >
                {statusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="hidden lg:block" />
          )}

          <div className="flex items-end">
            <button
              type="button"
              disabled={loading}
              onClick={() => runReport()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? 'جاري التوليد...' : 'توليد التقرير'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث نصي داخل التقرير (اسم، رقم، بيان)..."
              className="w-full pr-8 pl-3 py-1.5 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#0284c7]"
            />
          </div>

          {/* Column Chooser */}
          {data && data.columns.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-semibold">الأعمدة الظاهرة:</span>
              {data.columns.map((col) => {
                const checked = visibleCols.includes(col.key);
                return (
                  <label
                    key={col.key}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer ${
                      checked
                        ? 'bg-sky-50 border-sky-200 text-[#0284c7] font-semibold'
                        : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumn(col.key)}
                      className="accent-[#0284c7]"
                    />
                    <span>{col.label}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Dynamic Summary Strip */}
      {data && data.summary.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {data.summary.map((item) => (
            <div key={item.label} className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">{item.label}</div>
              <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                {item.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dynamic Data Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                {activeColumns.map((col) => (
                  <th key={col.key} className="p-3.5 font-bold whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={Math.max(1, activeColumns.length)}
                    className="p-10 text-center text-slate-400"
                  >
                    جاري توليد التقرير المخصص...
                  </td>
                </tr>
              ) : !data || data.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, activeColumns.length)}
                    className="p-10 text-center text-slate-400"
                  >
                    لا توجد سجلات مطابقة للفلاتر المختارة.
                  </td>
                </tr>
              ) : (
                data.rows.map((row, idx) => (
                  <tr key={row.id || idx} className="hover:bg-slate-50/80">
                    {activeColumns.map((col) => (
                      <td key={col.key} className="p-3.5 text-slate-800 whitespace-nowrap">
                        {row[col.key] ?? '—'}
                      </td>
                    ))}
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
