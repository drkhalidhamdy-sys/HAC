'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Eye,
  PackageCheck,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  InventoryItemRecord,
  InventorySupplierRecord,
  PO_STATUS_META,
  PurchaseOrderRecord,
  formatCurrency,
  formatUtcDate,
} from '@/lib/inventory-types';

interface DraftPoLine {
  itemId: string;
  requestedQty: string;
  estimatedUnitCost: string;
}

export default function InventoryPurchaseOrdersPage() {
  const [orders, setOrders] = useState<PurchaseOrderRecord[]>([]);
  const [suppliers, setSuppliers] = useState<InventorySupplierRecord[]>([]);
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [priority, setPriority] = useState<'NORMAL' | 'URGENT'>('NORMAL');
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftPoLine[]>([
    { itemId: '', requestedQty: '5', estimatedUnitCost: '0' },
  ]);

  const [inspectOrder, setInspectOrder] = useState<PurchaseOrderRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/purchase-orders', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب طلبات الشراء');
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setSuppliers(Array.isArray(data.suppliers) ? data.suppliers : []);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر جلب طلبات الشراء',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const lowStockItems = useMemo(
    () => items.filter((it) => it.mainStockQty <= it.minStockAlert),
    [items]
  );

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'ALL') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const draftTotal = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + (Number(l.requestedQty) || 0) * (Number(l.estimatedUnitCost) || 0),
        0
      ),
    [lines]
  );

  const openNewModal = (prefillFromLowStock = false) => {
    setSupplierId('');
    setSupplierName('');
    setPriority(prefillFromLowStock ? 'URGENT' : 'NORMAL');
    setExpectedDate('');
    setNotes(prefillFromLowStock ? 'طلب شراء تلقائي لتغطية نواقص المخزن' : '');

    if (prefillFromLowStock && lowStockItems.length > 0) {
      setLines(
        lowStockItems.map((it) => ({
          itemId: it.id,
          requestedQty: String(Math.max(1, it.minStockAlert * 2 - Math.floor(it.mainStockQty))),
          estimatedUnitCost: String(it.unitCost || 0),
        }))
      );
    } else {
      setLines([
        {
          itemId: items[0]?.id || '',
          requestedQty: '5',
          estimatedUnitCost: String(items[0]?.unitCost || 0),
        },
      ]);
    }
    setCreateOpen(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/purchase-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          supplierId: supplierId || null,
          supplierName: supplierName.trim() || undefined,
          priority,
          expectedDate: expectedDate || null,
          notes,
          items: lines
            .filter((l) => l.itemId && Number(l.requestedQty) > 0)
            .map((l) => ({
              itemId: l.itemId,
              requestedQty: Number(l.requestedQty),
              estimatedUnitCost: Number(l.estimatedUnitCost) || 0,
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إنشاء طلب الشراء');

      setCreateOpen(false);
      setFeedback({ type: 'success', text: 'تم إنشاء طلب الشراء وإرساله للاعتماد بنجاح' });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إنشاء طلب الشراء',
      });
    } finally {
      setSaving(false);
    }
  };

  const updateOrderStatus = async (
    order: PurchaseOrderRecord,
    nextStatus: PurchaseOrderRecord['status']
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/purchase-orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: order.id, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث حالة الطلب');

      setFeedback({
        type: 'success',
        text:
          nextStatus === 'RECEIVED'
            ? `تم استلام الطلب ${order.orderNumber} وإضافة جميع الكميات للمخزن وتوليد فاتورة مشتريات تلقائياً`
            : `تم تحديث حالة طلب الشراء ${order.orderNumber} إلى "${PO_STATUS_META[nextStatus].label}"`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث حالة الطلب',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-[#0284c7]" />
            طلبات الشراء واعتمادها
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            إنشاء طلبات الشراء، اعتمادها من الإدارة، واستلامها مباشرة إلى رصيد المخزن بضغطة واحدة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          {lowStockItems.length > 0 && (
            <button
              type="button"
              onClick={() => openNewModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              توليد طلب من النواقص ({lowStockItems.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => openNewModal(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            طلب شراء جديد
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Status Filter Dropdown */}
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor="po-status-filter"
          className="text-xs font-bold text-slate-600"
        >
          تصفية حسب الحالة:
        </label>
        <select
          id="po-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-w-[220px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold outline-none focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/15 cursor-pointer"
        >
          <option value="ALL">الكل ({orders.length})</option>
          <option value="PENDING">
            بانتظار الاعتماد ({orders.filter((o) => o.status === 'PENDING').length})
          </option>
          <option value="APPROVED">
            معتمد ({orders.filter((o) => o.status === 'APPROVED').length})
          </option>
          <option value="ORDERED">
            تم الطلب ({orders.filter((o) => o.status === 'ORDERED').length})
          </option>
          <option value="RECEIVED">
            تم الاستلام ({orders.filter((o) => o.status === 'RECEIVED').length})
          </option>
          <option value="REJECTED">
            مرفوض ({orders.filter((o) => o.status === 'REJECTED').length})
          </option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">رقم الطلب</th>
                <th className="p-3.5 font-bold">المورد المقترح</th>
                <th className="p-3.5 font-bold">الأولوية</th>
                <th className="p-3.5 font-bold">التاريخ</th>
                <th className="p-3.5 font-bold">الأصناف</th>
                <th className="p-3.5 font-bold">التكلفة التقديرية</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold text-center">إجراءات الاعتماد والاستلام</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    جاري تحميل طلبات الشراء...
                  </td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    لا توجد طلبات شراء مطابقة. يمكنك إنشاء طلب شراء جديد أو توليده من النواقص.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const meta = PO_STATUS_META[order.status] || PO_STATUS_META.PENDING;
                  const count = Array.isArray(order.itemsJson) ? order.itemsJson.length : 0;
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/80">
                      <td className="p-3.5 font-mono font-bold text-slate-900">
                        {order.orderNumber}
                      </td>
                      <td className="p-3.5 text-slate-700 font-medium">
                        {order.supplierName || 'غير محدد'}
                      </td>
                      <td className="p-3.5">
                        {order.priority === 'URGENT' ? (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                            عاجل
                          </span>
                        ) : (
                          <span className="text-slate-500">عادي</span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDate(order.createdAt)}
                      </td>
                      <td className="p-3.5 font-mono text-slate-600">{count} صنف</td>
                      <td className="p-3.5 font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrency(order.totalEstimated)} ج.م
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-lg border font-semibold ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setInspectOrder(order)}
                            title="عرض الأصناف"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {order.status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => updateOrderStatus(order, 'APPROVED')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" /> اعتماد
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => updateOrderStatus(order, 'REJECTED')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" /> رفض
                              </button>
                            </>
                          )}

                          {order.status === 'APPROVED' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => updateOrderStatus(order, 'ORDERED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" /> تأكيد الطلب
                            </button>
                          )}

                          {(order.status === 'APPROVED' || order.status === 'ORDERED') && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => updateOrderStatus(order, 'RECEIVED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              <PackageCheck className="w-3.5 h-3.5" /> استلام للمخزن
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create PO Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-3xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">إنشاء طلب شراء جديد</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
                يرجى إضافة أصناف المخزن أولاً من شاشة &quot;الأصناف&quot;.
              </div>
            ) : (
              <form onSubmit={handleCreateOrder} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">المورد</label>
                    <select
                      value={supplierId}
                      onChange={(e) => {
                        setSupplierId(e.target.value);
                        const found = suppliers.find((s) => s.id === e.target.value);
                        if (found) setSupplierName(found.name);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- غير محدد بعد --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">الأولوية</label>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as 'NORMAL' | 'URGENT')}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                    >
                      <option value="NORMAL">عادي</option>
                      <option value="URGENT">عاجل</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      تاريخ التوريد المتوقع
                    </label>
                    <input
                      type="date"
                      value={expectedDate}
                      onChange={(e) => setExpectedDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700">الأصناف المطلوبة</span>
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) => [
                          ...prev,
                          {
                            itemId: items[0]?.id || '',
                            requestedQty: '5',
                            estimatedUnitCost: String(items[0]?.unitCost || 0),
                          },
                        ])
                      }
                      className="text-[#0284c7] font-bold hover:underline cursor-pointer"
                    >
                      + إضافة صنف
                    </button>
                  </div>

                  <div className="grid grid-cols-12 gap-2 px-2.5 text-[11px] font-bold text-slate-500">
                    <div className="col-span-5">الصنف</div>
                    <div className="col-span-2">الكمية</div>
                    <div className="col-span-2">السعر التقديري</div>
                    <div className="col-span-2 text-left">الإجمالي</div>
                    <div className="col-span-1" />
                  </div>
                  {lines.map((line, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200/70"
                    >
                      <div className="col-span-5">
                        <select
                          required
                          value={line.itemId}
                          onChange={(e) => {
                            const matched = items.find((i) => i.id === e.target.value);
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      itemId: e.target.value,
                                      estimatedUnitCost: matched
                                        ? String(matched.unitCost)
                                        : l.estimatedUnitCost,
                                    }
                                  : l
                              )
                            );
                          }}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white outline-none"
                        >
                          <option value="">اختر الصنف...</option>
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} (الرصيد: {it.mainStockQty})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-2">
                        <input
                          required
                          type="number"
                          min="1"
                          step="1"
                          value={line.requestedQty}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, requestedQty: e.target.value } : l
                              )
                            )
                          }
                          placeholder="الكمية"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                        />
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.estimatedUnitCost}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, estimatedUnitCost: e.target.value } : l
                              )
                            )
                          }
                          placeholder="سعر تقديري"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                        />
                      </div>
                      <div className="col-span-2 text-left font-mono font-bold text-slate-800">
                        {formatCurrency(
                          (Number(line.requestedQty) || 0) * (Number(line.estimatedUnitCost) || 0)
                        )}
                      </div>
                      <div className="col-span-1 text-center">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <span className="font-bold text-slate-600">التكلفة التقديرية الإجمالية</span>
                  <span className="text-lg font-bold text-[#0284c7] font-mono tabular-nums">
                    {formatCurrency(draftTotal)} ج.م
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ملاحظات</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer"
                  >
                    {saving ? 'جاري الإنشاء...' : 'إرسال طلب الشراء'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Inspect Order Modal */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  تفاصيل طلب الشراء {inspectOrder.orderNumber}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  المورد: {inspectOrder.supplierName || 'غير محدد'} · التاريخ:{' '}
                  {formatUtcDate(inspectOrder.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">الصنف</th>
                    <th className="p-3">الوحدة</th>
                    <th className="p-3">الكمية المطلوبة</th>
                    <th className="p-3">التكلفة التقديرية</th>
                    <th className="p-3">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(Array.isArray(inspectOrder.itemsJson) ? inspectOrder.itemsJson : []).map(
                    (line, i) => (
                      <tr key={i}>
                        <td className="p-3 font-bold text-slate-900">{line.itemName}</td>
                        <td className="p-3 text-slate-600">{line.unit}</td>
                        <td className="p-3 font-mono">{line.requestedQty}</td>
                        <td className="p-3 font-mono">{formatCurrency(line.estimatedUnitCost)}</td>
                        <td className="p-3 font-mono font-bold">
                          {formatCurrency(line.estimatedTotal)} ج.م
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
            {inspectOrder.notes && (
              <div className="text-xs text-slate-500">ملاحظات: {inspectOrder.notes}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
