'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  InventoryMovementRecord,
  MOVEMENT_TYPE_META,
  csvSafeCell,
  formatCurrency,
  formatUtcDate,
  formatUtcDateTime,
} from '@/lib/inventory-types';
import { PastelKpiCard } from '@/components/PastelReportKit';

interface InventoryReportPayload {
  summary: {
    totalItems: number;
    totalStockValue: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringSoonCount: number;
    totalPurchases: number;
    totalReturns: number;
    netPurchases: number;
    totalUnpaidDebt: number;
    overdueDebt: number;
    unpaidInvoicesCount: number;
    overdueInvoicesCount: number;
    activeCustodyCount: number;
    activeSuppliersCount: number;
    pendingPoCount: number;
  };
  unpaidDebts: {
    id: string;
    invoiceNumber: string;
    supplierName: string;
    invoiceDate: string;
    dueDate: string | null;
    totalAmount: number;
    paidAmount: number;
    remaining: number;
    paymentStatus: string;
    isOverdue: boolean;
    overdueDays: number;
  }[];
  categoryBreakdown: {
    category: string;
    itemCount: number;
    totalQty: number;
    totalValue: number;
  }[];
  topConsumed: {
    itemId: string;
    itemName: string;
    outQty: number;
    inQty: number;
    outValue: number;
  }[];
  supplierBreakdown: {
    supplierName: string;
    invoiceCount: number;
    purchases: number;
    returns: number;
    paid?: number;
    remaining?: number;
  }[];
  movements: InventoryMovementRecord[];
  items: { id: string; name: string; sku: string | null }[];
}

export default function InventoryReportsPage() {
  const [data, setData] = useState<InventoryReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [movementType, setMovementType] = useState('ALL');
  const [itemId, setItemId] = useState('ALL');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (movementType !== 'ALL') params.set('movementType', movementType);
      if (itemId !== 'ALL') params.set('itemId', itemId);

      const res = await fetch(`/api/inventory/reports?${params.toString()}`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل تقارير المخزن');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تقارير المخزن');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, movementType, itemId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportMovementsCsv = () => {
    if (!data) return;
    const headers = [
      'التاريخ',
      'الصنف',
      'نوع الحركة',
      'التغير',
      'قبل الحركة',
      'بعد الحركة',
      'تكلفة الوحدة',
      'المرجع',
      'ملاحظات',
    ];
    const rows = data.movements.map((m) => [
      formatUtcDateTime(m.createdAt),
      m.itemName,
      MOVEMENT_TYPE_META[m.movementType]?.label || m.movementType,
      m.quantityDelta,
      m.balanceBefore,
      m.balanceAfter,
      m.unitCost,
      m.referenceId || '',
      m.notes || '',
    ]);

    const csv =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(csvSafeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-movements-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#0284c7]" />
            تقارير المخزن وحركة الأصناف
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تقييم المخزون حسب التصنيف، أكثر الأصناف استهلاكاً، ملخص الموردين، وسجل حركات الوارد والصرف الكامل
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
            onClick={exportMovementsCsv}
            disabled={!data || data.movements.length === 0}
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
          <label className="block font-bold text-slate-600 mb-1">نوع الحركة</label>
          <select
            value={movementType}
            onChange={(e) => setMovementType(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الحركات</option>
            {Object.entries(MOVEMENT_TYPE_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-600 mb-1">تصفية بصنف محدد</label>
          <select
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">كل الأصناف</option>
            {(data?.items || []).map((it) => (
              <option key={it.id} value={it.id}>
                {it.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pastel Summary KPIs */}
      {summary && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <PastelKpiCard
              compact
              label="قيمة المخزون الحالي"
              value={`${formatCurrency(summary.totalStockValue)} ج.م`}
              tone="sky"
              subtitle={`إجمالي ${summary.totalItems} صنف نشط`}
            />
            <PastelKpiCard
              compact
              label="صافي المشتريات بالفترة"
              value={`${formatCurrency(summary.netPurchases)} ج.م`}
              tone="mint"
              subtitle={`مشتريات ${formatCurrency(summary.totalPurchases)} · مرتجع ${formatCurrency(summary.totalReturns)}`}
            />
            <PastelKpiCard
              compact
              label="مديونيات الموردين"
              value={`${formatCurrency(summary.totalUnpaidDebt || 0)} ج.م`}
              tone="rose"
              subtitle={`${summary.unpaidInvoicesCount || 0} فاتورة · متأخر: ${formatCurrency(summary.overdueDebt || 0)} ج.م`}
            />
            <PastelKpiCard
              compact
              label="النواقص والمنتهي قريباً"
              value={summary.lowStockCount + summary.outOfStockCount}
              tone="amber"
              subtitle={`نافد: ${summary.outOfStockCount} · قريب انتهاء: ${summary.expiringSoonCount}`}
            />
            <PastelKpiCard
              compact
              label="العهدة وطلبات الشراء"
              value={`${summary.activeCustodyCount} عهدة`}
              tone="slate"
              dir="rtl"
              subtitle={`طلبات شراء: ${summary.pendingPoCount} · موردون: ${summary.activeSuppliersCount}`}
            />
          </div>
        </div>
      )}

      {/* Unpaid Supplier Debts & Due Dates Report */}
      {data && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-sm text-slate-900">
              تقرير مديونيات الموردين والفواتير غير المسددة
            </span>
            <span className="text-xs font-mono font-bold text-rose-600">
              إجمالي المديونية: {formatCurrency(summary?.totalUnpaidDebt || 0)} ج.م (
              {data.unpaidDebts?.length || 0} فاتورة)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 font-bold">رقم الفاتورة</th>
                  <th className="p-3 font-bold">المورد</th>
                  <th className="p-3 font-bold">تاريخ الفاتورة</th>
                  <th className="p-3 font-bold">تاريخ الاستحقاق</th>
                  <th className="p-3 font-bold">إجمالي الفاتورة</th>
                  <th className="p-3 font-bold">المسدد</th>
                  <th className="p-3 font-bold">المتبقي (مديونية)</th>
                  <th className="p-3 font-bold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!data.unpaidDebts || data.unpaidDebts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400">
                      لا توجد مديونيات أو فواتير غير مسددة للموردين حالياً.
                    </td>
                  </tr>
                ) : (
                  data.unpaidDebts.map((debt) => (
                    <tr
                      key={debt.id}
                      className={debt.isOverdue ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/80'}
                    >
                      <td className="p-3 font-mono font-bold text-slate-900">
                        {debt.invoiceNumber}
                      </td>
                      <td className="p-3 font-semibold text-slate-800">{debt.supplierName}</td>
                      <td className="p-3 font-mono text-slate-500">
                        {formatUtcDate(debt.invoiceDate)}
                      </td>
                      <td className="p-3 font-mono">
                        {debt.dueDate ? (
                          <span
                            className={
                              debt.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-700'
                            }
                          >
                            {formatUtcDate(debt.dueDate)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-700 tabular-nums">
                        {formatCurrency(debt.totalAmount)} ج.م
                      </td>
                      <td className="p-3 font-mono text-emerald-700 tabular-nums">
                        {formatCurrency(debt.paidAmount)} ج.م
                      </td>
                      <td className="p-3 font-mono font-bold text-rose-600 tabular-nums">
                        {formatCurrency(debt.remaining)} ج.م
                      </td>
                      <td className="p-3">
                        {debt.isOverdue ? (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 border border-rose-200 font-bold">
                            متأخرة {debt.overdueDays} يوم
                          </span>
                        ) : debt.paymentStatus === 'PARTIAL' ? (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                            سداد جزئي
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                            مستحقة السداد
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Breakdown Grids */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Category Valuation */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
              تقييم المخزون حسب التصنيف
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">التصنيف</th>
                    <th className="p-3">عدد الأصناف</th>
                    <th className="p-3">إجمالي الكميات</th>
                    <th className="p-3">القيمة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.categoryBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400">
                        لا توجد بيانات مخزون بعد
                      </td>
                    </tr>
                  ) : (
                    data.categoryBreakdown.map((cat) => (
                      <tr key={cat.category}>
                        <td className="p-3 font-semibold text-slate-800">{cat.category}</td>
                        <td className="p-3 font-mono">{cat.itemCount}</td>
                        <td className="p-3 font-mono">{cat.totalQty}</td>
                        <td className="p-3 font-mono font-bold text-slate-900">
                          {formatCurrency(cat.totalValue)} ج.م
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Consumed */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-900">
              الأصناف الأكثر صرفاً واستهلاكاً
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">الصنف</th>
                    <th className="p-3">إجمالي المنصرف</th>
                    <th className="p-3">إجمالي الوارد</th>
                    <th className="p-3">تكلفة المنصرف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.topConsumed.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400">
                        لا توجد حركات صرف مسجلة في هذه الفترة
                      </td>
                    </tr>
                  ) : (
                    data.topConsumed.map((row) => (
                      <tr key={row.itemId}>
                        <td className="p-3 font-semibold text-slate-800">{row.itemName}</td>
                        <td className="p-3 font-mono font-bold text-rose-600">{row.outQty}</td>
                        <td className="p-3 font-mono text-emerald-600">{row.inQty}</td>
                        <td className="p-3 font-mono font-bold text-slate-900">
                          {formatCurrency(row.outValue)} ج.م
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Full Movement Ledger */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <span className="font-bold text-sm text-slate-900">
            سجل حركات المخزن (كارت الصنف الموحد)
          </span>
          <span className="text-xs text-slate-400 font-mono">
            {data?.movements.length || 0} حركة
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3 font-bold">التاريخ والوقت</th>
                <th className="p-3 font-bold">الصنف</th>
                <th className="p-3 font-bold">نوع الحركة</th>
                <th className="p-3 font-bold">الكمية</th>
                <th className="p-3 font-bold">الرصيد قبل</th>
                <th className="p-3 font-bold">الرصيد بعد</th>
                <th className="p-3 font-bold">ملاحظات / المرجع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    جاري تجهيز تقارير المخزن...
                  </td>
                </tr>
              ) : !data || data.movements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    لا توجد حركات مسجلة في النطاق المحدد.
                  </td>
                </tr>
              ) : (
                data.movements.map((m) => {
                  const meta = MOVEMENT_TYPE_META[m.movementType] || {
                    label: m.movementType,
                    tone: 'slate',
                  };
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="p-3 font-mono text-slate-500">
                        {formatUtcDateTime(m.createdAt)}
                      </td>
                      <td className="p-3 font-bold text-slate-900">{m.itemName}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                          {meta.label}
                        </span>
                      </td>
                      <td
                        className={`p-3 font-mono font-bold tabular-nums ${
                          m.quantityDelta > 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="p-3 font-mono text-slate-500">{m.balanceBefore}</td>
                      <td className="p-3 font-mono font-bold text-slate-900">{m.balanceAfter}</td>
                      <td className="p-3 text-slate-500">{m.notes || m.referenceId || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
