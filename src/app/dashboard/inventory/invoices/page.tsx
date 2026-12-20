'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Plus,
  RefreshCw,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  InventoryInvoiceRecord,
  InventoryItemRecord,
  InventorySupplierRecord,
  formatCurrency,
  formatUtcDate,
} from '@/lib/inventory-types';
import BarcodeScannerModal, {
  playScanBeep,
  useUsbBarcodeListener,
} from '@/components/inventory/BarcodeScannerModal';

interface DraftLine {
  itemId: string;
  qty: string;
  unitCost: string;
}

export default function InventoryInvoicesPage() {
  const [invoices, setInvoices] = useState<InventoryInvoiceRecord[]>([]);
  const [suppliers, setSuppliers] = useState<InventorySupplierRecord[]>([]);
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [safesList, setSafesList] = useState<
    { id: string; name: string; type: string; currentBalance: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PURCHASE' | 'RETURN'>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [invoiceType, setInvoiceType] = useState<'PURCHASE' | 'RETURN'>('PURCHASE');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [selectedSafeId, setSelectedSafeId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ itemId: '', qty: '1', unitCost: '0' }]);

  const [inspectInvoice, setInspectInvoice] = useState<InventoryInvoiceRecord | null>(null);
  const [paymentModal, setPaymentModal] = useState<InventoryInvoiceRecord | null>(null);
  const [newPaidValue, setNewPaidValue] = useState('');
  const [paymentSafeId, setPaymentSafeId] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/invoices', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل الفواتير');
      setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
      setSuppliers(Array.isArray(data.suppliers) ? data.suppliers : []);
      setItems(Array.isArray(data.items) ? data.items : []);
      const fetchedSafes = Array.isArray(data.safes) ? data.safes : [];
      setSafesList(fetchedSafes);
      const defaultStore = fetchedSafes.find((s: { type: string }) => s.type === 'STORE');
      if (defaultStore) {
        setSelectedSafeId((prev) => prev || defaultStore.id);
        setPaymentSafeId((prev) => prev || defaultStore.id);
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل فواتير المخزن',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const today = new Date();
    setInvoiceDate(formatUtcDate(today));
  }, [loadData]);

  const draftTotal = useMemo(() => {
    return lines.reduce(
      (sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitCost) || 0),
      0
    );
  }, [lines]);

  const filtered = useMemo(() => {
    return invoices.filter((inv) =>
      typeFilter === 'ALL' ? true : inv.type === typeFilter
    );
  }, [invoices, typeFilter]);

  const summary = useMemo(() => {
    let purchases = 0;
    let returns = 0;
    let unpaidBalance = 0;
    for (const inv of invoices) {
      if (inv.status === 'CANCELLED') continue;
      if (inv.type === 'RETURN') {
        returns += inv.totalAmount;
      } else {
        purchases += inv.totalAmount;
        unpaidBalance += Math.max(0, inv.totalAmount - inv.paidAmount);
      }
    }
    return { purchases, returns, unpaidBalance };
  }, [invoices]);

  const openCreateModal = (type: 'PURCHASE' | 'RETURN') => {
    setInvoiceType(type);
    setSupplierId('');
    setSupplierName('');
    setDueDate('');
    setPaidAmount('');
    const defaultStore = safesList.find((s) => s.type === 'STORE');
    setSelectedSafeId(defaultStore?.id || '');
    setNotes('');
    setLines([{ itemId: items[0]?.id || '', qty: '1', unitCost: String(items[0]?.unitCost || 0) }]);
    setCreateOpen(true);
  };

  const handleLineItemChange = (index: number, nextItemId: string) => {
    const matched = items.find((i) => i.id === nextItemId);
    setLines((prev) =>
      prev.map((l, idx) =>
        idx === index
          ? {
              ...l,
              itemId: nextItemId,
              unitCost: matched ? String(matched.unitCost) : l.unitCost,
            }
          : l
      )
    );
  };

  const handleInvoiceBarcodeScan = useCallback(
    (rawCode: string): { ok?: boolean; message?: string } => {
      const code = rawCode.trim();
      if (!code) return { ok: false, message: 'باركود فارغ' };
      const norm = code.toLowerCase();
      const matched = items.find(
        (it) =>
          (it.barcode || '').trim().toLowerCase() === norm ||
          (it.sku || '').trim().toLowerCase() === norm
      );
      if (!matched) {
        return { ok: false, message: `لم يتم العثور على صنف بالباركود: ${code}` };
      }

      setLines((prev) => {
        const existingIdx = prev.findIndex((l) => l.itemId === matched.id);
        if (existingIdx !== -1) {
          return prev.map((l, i) =>
            i === existingIdx
              ? { ...l, qty: String(Number(((Number(l.qty) || 0) + 1).toFixed(2))) }
              : l
          );
        }
        const emptyIdx = prev.findIndex((l) => !l.itemId);
        if (emptyIdx !== -1) {
          return prev.map((l, i) =>
            i === emptyIdx
              ? { itemId: matched.id, qty: '1', unitCost: String(matched.unitCost || 0) }
              : l
          );
        }
        return [
          ...prev,
          { itemId: matched.id, qty: '1', unitCost: String(matched.unitCost || 0) },
        ];
      });

      return { ok: true, message: `تمت إضافة «${matched.name}» للفاتورة` };
    },
    [items]
  );

  useUsbBarcodeListener(createOpen && !scannerOpen, (code) => {
    const res = handleInvoiceBarcodeScan(code);
    playScanBeep(res?.ok !== false);
  });

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          type: invoiceType,
          supplierId: supplierId || null,
          supplierName: supplierName.trim() || undefined,
          invoiceDate,
          dueDate: dueDate || null,
          paidAmount: paidAmount === '' ? draftTotal : Number(paidAmount),
          safeId: selectedSafeId || undefined,
          notes,
          items: lines
            .filter((l) => l.itemId && Number(l.qty) > 0)
            .map((l) => ({
              itemId: l.itemId,
              qty: Number(l.qty),
              unitCost: Number(l.unitCost) || 0,
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تسجيل الفاتورة');

      setCreateOpen(false);
      setFeedback({
        type: 'success',
        text:
          invoiceType === 'RETURN'
            ? 'تم تسجيل مرتجع المشتريات وخصم الكميات من المخزن بنجاح'
            : 'تم تسجيل فاتورة المشتريات وإضافة الكميات للمخزن بنجاح',
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تسجيل الفاتورة',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/invoices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: paymentModal.id,
          paidAmount: Number(newPaidValue) || 0,
          safeId: paymentSafeId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث السداد');
      setPaymentModal(null);
      setFeedback({ type: 'success', text: 'تم تحديث المبلغ المدفوع وحالة السداد بنجاح' });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث السداد',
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
            <FileText className="w-6 h-6 text-[#0284c7]" />
            فواتير المشتريات والمرتجعات
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تسجيل فواتير التوريد ومرتجعات الموردين مع تحديث تلقائي لرصيد الأصناف وتكلفة الوحدة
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
          <button
            type="button"
            onClick={() => openCreateModal('RETURN')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            مرتجع لمورد
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('PURCHASE')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            فاتورة مشتريات جديدة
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

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">إجمالي المشتريات</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatCurrency(summary.purchases)} <span className="text-xs font-sans">ج.م</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">إجمالي المرتجعات للموردين</div>
          <div className="text-2xl font-bold text-rose-600 font-mono tabular-nums mt-1">
            {formatCurrency(summary.returns)} <span className="text-xs font-sans">ج.م</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">المتبقي غير المسدد للموردين</div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {formatCurrency(summary.unpaidBalance)} <span className="text-xs font-sans">ج.م</span>
          </div>
        </div>
      </div>

      {/* Type Tabs */}
      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit text-xs">
        {(
          [
            { id: 'ALL', label: 'الكل' },
            { id: 'PURCHASE', label: 'فواتير المشتريات' },
            { id: 'RETURN', label: 'فواتير المرتجعات' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
              typeFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">رقم الفاتورة</th>
                <th className="p-3.5 font-bold">النوع</th>
                <th className="p-3.5 font-bold">المورد</th>
                <th className="p-3.5 font-bold">تاريخ الفاتورة</th>
                <th className="p-3.5 font-bold">تاريخ الاستحقاق</th>
                <th className="p-3.5 font-bold">الأصناف</th>
                <th className="p-3.5 font-bold">الإجمالي</th>
                <th className="p-3.5 font-bold">المدفوع</th>
                <th className="p-3.5 font-bold">حالة السداد</th>
                <th className="p-3.5 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    جاري تحميل فواتير المخزن...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    لا توجد فواتير مسجلة بعد. ابدأ بتسجيل فاتورة مشتريات جديدة.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const lineCount = Array.isArray(inv.itemsJson) ? inv.itemsJson.length : 0;
                  const remaining = Math.max(0, inv.totalAmount - inv.paidAmount);
                  const isOverdue =
                    inv.type === 'PURCHASE' &&
                    inv.status === 'POSTED' &&
                    remaining > 0.009 &&
                    inv.dueDate &&
                    new Date(inv.dueDate).getTime() < new Date().setHours(0, 0, 0, 0);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/80">
                      <td className="p-3.5 font-mono font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="p-3.5">
                        {inv.type === 'RETURN' ? (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                            مرتجع لمورد
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                            مشتريات
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 font-semibold text-slate-800">{inv.supplierName}</td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDate(inv.invoiceDate)}
                      </td>
                      <td className="p-3.5 font-mono">
                        {inv.dueDate ? (
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={
                                isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600'
                              }
                            >
                              {formatUtcDate(inv.dueDate)}
                            </span>
                            {isOverdue && (
                              <span className="font-sans text-[10px] font-bold text-rose-600">
                                متأخرة السداد
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-slate-600">{lineCount} صنف</td>
                      <td className="p-3.5 font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrency(inv.totalAmount)} ج.م
                      </td>
                      <td className="p-3.5 font-mono text-slate-600 tabular-nums">
                        {formatCurrency(inv.paidAmount)} ج.م
                      </td>
                      <td className="p-3.5">
                        {inv.paymentStatus === 'PAID' ? (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            مسددة
                          </span>
                        ) : inv.paymentStatus === 'PARTIAL' ? (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                            سداد جزئي (مديونية {formatCurrency(remaining)})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                            غير مسددة (مديونية)
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectInvoice(inv)}
                            title="عرض تفاصيل الفاتورة"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {inv.paymentStatus !== 'PAID' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentModal(inv);
                                setNewPaidValue(String(inv.totalAmount));
                              }}
                              title="تحديث السداد"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            >
                              <CreditCard className="w-4 h-4" />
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

      {/* Create Invoice Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-3xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {invoiceType === 'RETURN'
                  ? 'تسجيل فاتورة مرتجع لمورد'
                  : 'تسجيل فاتورة مشتريات جديدة'}
              </h2>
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
                لا توجد أصناف مسجلة في المخزن بعد. يرجى إضافة أصناف أولاً من شاشة &quot;الأصناف&quot;.
              </div>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">اختر المورد</label>
                    <select
                      value={supplierId}
                      onChange={(e) => {
                        setSupplierId(e.target.value);
                        const found = suppliers.find((s) => s.id === e.target.value);
                        if (found) setSupplierName(found.name);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- مورد نقدي / إدخال يدوي --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      اسم المورد (إن لم يكن بالقائمة)
                    </label>
                    <input
                      type="text"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      placeholder="مورد نقدي مباشر"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">تاريخ الفاتورة</label>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      تاريخ الاستحقاق
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      min={invoiceDate || undefined}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>
                </div>

                {/* Line Items */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700">بنود الفاتورة</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold cursor-pointer"
                      >
                        <ScanBarcode className="w-3.5 h-3.5" />
                        إضافة بالباركود
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => [
                            ...prev,
                            {
                              itemId: items[0]?.id || '',
                              qty: '1',
                              unitCost: String(items[0]?.unitCost || 0),
                            },
                          ])
                        }
                        className="text-[#0284c7] font-bold hover:underline cursor-pointer"
                      >
                        + إضافة صنف آخر
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 px-2.5 text-[11px] font-bold text-slate-500">
                      <div className="col-span-5">الصنف</div>
                      <div className="col-span-2">الكمية</div>
                      <div className="col-span-2">سعر الوحدة</div>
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
                            onChange={(e) => handleLineItemChange(idx, e.target.value)}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white outline-none"
                          >
                            <option value="">اختر الصنف...</option>
                            {items.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} (المتاح: {it.mainStockQty} {it.unit})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-2">
                          <input
                            required
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={line.qty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l))
                              )
                            }
                            placeholder="الكمية"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                          />
                        </div>
                        <div className="col-span-2">
                          <input
                            required
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitCost}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, unitCost: e.target.value } : l
                                )
                              )
                            }
                            placeholder="السعر"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                          />
                        </div>
                        <div className="col-span-2 text-left font-mono font-bold text-slate-800">
                          {formatCurrency((Number(line.qty) || 0) * (Number(line.unitCost) || 0))}
                        </div>
                        <div className="col-span-1 text-center">
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setLines((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <div className="text-slate-500">إجمالي الفاتورة</div>
                    <div className="text-xl font-bold text-[#0284c7] font-mono tabular-nums mt-0.5">
                      {formatCurrency(draftTotal)} ج.م
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      المبلغ المدفوع الآن
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      placeholder={String(draftTotal)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      الخزينة
                    </label>
                    <select
                      value={selectedSafeId}
                      onChange={(e) => setSelectedSafeId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                    >
                      <option value="">بدون خصم من خزينة</option>
                      {safesList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatCurrency(s.currentBalance)} ج.م)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ملاحظات</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="رقم فاتورة المورد الورقية أو ملاحظات التوريد..."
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
                    className={`px-5 py-2 rounded-xl text-white font-bold disabled:opacity-50 cursor-pointer ${
                      invoiceType === 'RETURN'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-[#0284c7] hover:bg-[#0369a1]'
                    }`}
                  >
                    {saving ? 'جاري الترحيل...' : 'حفظ وترحيل للمخزن'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Inspect Invoice Modal */}
      {inspectInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  تفاصيل الفاتورة {inspectInvoice.invoiceNumber}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  المورد: {inspectInvoice.supplierName} · تاريخ الفاتورة:{' '}
                  {formatUtcDate(inspectInvoice.invoiceDate)}
                  {inspectInvoice.dueDate
                    ? ` · تاريخ الاستحقاق: ${formatUtcDate(inspectInvoice.dueDate)}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectInvoice(null)}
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
                    <th className="p-3">الكمية</th>
                    <th className="p-3">سعر الوحدة</th>
                    <th className="p-3">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(Array.isArray(inspectInvoice.itemsJson) ? inspectInvoice.itemsJson : []).map(
                    (line, i) => (
                      <tr key={i}>
                        <td className="p-3 font-bold text-slate-900">{line.itemName}</td>
                        <td className="p-3 text-slate-600">{line.unit}</td>
                        <td className="p-3 font-mono">{line.qty}</td>
                        <td className="p-3 font-mono">{formatCurrency(line.unitCost)}</td>
                        <td className="p-3 font-mono font-bold">
                          {formatCurrency(line.totalCost)} ج.م
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 p-3.5 rounded-xl">
              <span>
                الإجمالي:{' '}
                <strong className="font-mono text-slate-900">
                  {formatCurrency(inspectInvoice.totalAmount)} ج.م
                </strong>
              </span>
              <span>
                المدفوع:{' '}
                <strong className="font-mono text-emerald-700">
                  {formatCurrency(inspectInvoice.paidAmount)} ج.م
                </strong>
              </span>
              <span>
                المتبقي:{' '}
                <strong className="font-mono text-rose-700">
                  {formatCurrency(
                    Math.max(0, inspectInvoice.totalAmount - inspectInvoice.paidAmount)
                  )}{' '}
                  ج.م
                </strong>
              </span>
            </div>
            {inspectInvoice.notes && (
              <div className="text-xs text-slate-500">ملاحظات: {inspectInvoice.notes}</div>
            )}
          </div>
        </div>
      )}

      {/* Payment Update Modal */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              تحديث سداد الفاتورة {paymentModal.invoiceNumber}
            </h2>
            <form onSubmit={handleUpdatePayment} className="space-y-3 text-xs">
              <div className="text-slate-600">
                إجمالي الفاتورة:{' '}
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrency(paymentModal.totalAmount)} ج.م
                </span>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  إجمالي المبلغ المدفوع حتى الآن
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  max={paymentModal.totalAmount}
                  step="0.01"
                  value={newPaidValue}
                  onChange={(e) => setNewPaidValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  الخزينة المصروف منها الدفعة الجديدة
                </label>
                <select
                  value={paymentSafeId}
                  onChange={(e) => setPaymentSafeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  <option value="">بدون خصم من خزينة</option>
                  {safesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatCurrency(s.currentBalance)} ج.م)
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ السداد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleInvoiceBarcodeScan}
        continuous={true}
        title="إضافة أصناف الفاتورة بالباركود"
        subtitle="كل مسحة تضيف الصنف أو تزيد كميته (+1) تلقائياً في بنود الفاتورة"
      />
    </div>
  );
}
