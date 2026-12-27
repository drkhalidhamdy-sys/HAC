'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  EXTERNAL_SALE_PAYMENT_METHODS,
  EXTERNAL_SALE_PAYMENT_STATUS_META,
  ExternalSaleRecord,
  InventoryItemRecord,
  SafeOptionRecord,
  formatCurrency,
  formatUtcDate,
} from '@/lib/inventory-types';
import { PastelKpiCard } from '@/components/PastelReportKit';
import BarcodeScannerModal, {
  playScanBeep,
  useUsbBarcodeListener,
} from '@/components/inventory/BarcodeScannerModal';

interface DraftSaleLine {
  itemId: string;
  qty: string;
  unitPrice: string;
}

function getPaymentMethodLabel(method: string): string {
  return (
    EXTERNAL_SALE_PAYMENT_METHODS.find((m) => m.id === method)?.label ||
    method ||
    'نقدي'
  );
}

export default function InventoryExternalSalesPage() {
  const [sales, setSales] = useState<ExternalSaleRecord[]>([]);
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [safes, setSafes] = useState<SafeOptionRecord[]>([]);
  const [storeSafe, setStoreSafe] = useState<SafeOptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [saleDate, setSaleDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [markupPercent, setMarkupPercent] = useState<string>('0');
  const [discount, setDiscount] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<
    'CASH' | 'TRANSFER' | 'CARD' | 'DEFERRED'
  >('CASH');
  const [paidAmount, setPaidAmount] = useState<string>('');
  const [paidTouched, setPaidTouched] = useState(false);
  const [targetSafeId, setTargetSafeId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftSaleLine[]>([
    { itemId: '', qty: '1', unitPrice: '0' },
  ]);

  // Inspect, Collect & Cancel modals
  const [inspectSale, setInspectSale] = useState<ExternalSaleRecord | null>(null);
  const [collectTarget, setCollectTarget] = useState<ExternalSaleRecord | null>(
    null
  );
  const [collectAmount, setCollectAmount] = useState('');
  const [collectSafeId, setCollectSafeId] = useState('');
  const [collectMethod, setCollectMethod] = useState<'CASH' | 'TRANSFER' | 'CARD'>(
    'CASH'
  );
  const [collectDate, setCollectDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [cancelTarget, setCancelTarget] = useState<ExternalSaleRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/external-sales', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب فواتير البيع الخارجي');
      setSales(Array.isArray(data.sales) ? data.sales : []);
      setItems(Array.isArray(data.items) ? data.items : []);
      setSafes(Array.isArray(data.safes) ? data.safes : []);
      setStoreSafe(data.storeSafe || null);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر جلب البيانات',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const draftBaseCost = useMemo(
    () =>
      Number(
        lines
          .reduce((sum, l) => {
            const matched = items.find((i) => i.id === l.itemId);
            const baseUnit = Number(matched?.unitCost ?? 0);
            return sum + (Number(l.qty) || 0) * baseUnit;
          }, 0)
          .toFixed(2)
      ),
    [lines, items]
  );

  const draftSubtotal = useMemo(
    () =>
      Number(
        lines
          .reduce(
            (sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0),
            0
          )
          .toFixed(2)
      ),
    [lines]
  );

  const draftDiscount = useMemo(() => {
    const n = Number(discount);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(draftSubtotal, Number(n.toFixed(2)));
  }, [discount, draftSubtotal]);

  const draftTotal = useMemo(
    () => Number(Math.max(0, draftSubtotal - draftDiscount).toFixed(2)),
    [draftSubtotal, draftDiscount]
  );

  const draftProfit = useMemo(
    () => Number((draftTotal - draftBaseCost).toFixed(2)),
    [draftTotal, draftBaseCost]
  );

  const effectivePaid = useMemo(() => {
    if (paymentMethod === 'DEFERRED') return 0;
    if (!paidTouched) return draftTotal;
    const n = Number(paidAmount);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(draftTotal, Number(n.toFixed(2)));
  }, [paymentMethod, paidTouched, paidAmount, draftTotal]);

  const draftRemaining = useMemo(
    () => Number(Math.max(0, draftTotal - effectivePaid).toFixed(2)),
    [draftTotal, effectivePaid]
  );

  const kpis = useMemo(() => {
    const posted = sales.filter((s) => s.status === 'POSTED');
    const totalAmount = posted.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
    const totalPaid = posted.reduce((sum, s) => sum + Number(s.paidAmount || 0), 0);
    const totalCost = posted.reduce((sum, s) => sum + Number(s.totalCost || 0), 0);
    const totalRemaining = Math.max(0, totalAmount - totalPaid);
    const totalProfit = totalAmount - totalCost;
    return {
      count: posted.length,
      totalAmount,
      totalPaid,
      totalRemaining,
      totalCost,
      totalProfit,
    };
  }, [sales]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && row.paymentStatus !== paymentFilter) return false;
      if (q) {
        const itemsText = Array.isArray(row.itemsJson)
          ? row.itemsJson.map((l) => l.itemName).join(' ')
          : '';
        const hay =
          `${row.invoiceNumber} ${row.customerName} ${row.customerPhone || ''} ${row.customerAddress || ''} ${itemsText} ${row.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sales, statusFilter, paymentFilter, search]);

  const applyMarkupToPrice = (baseCost: number, markupRaw: string) => {
    const pct = Number(markupRaw);
    const safePct = Number.isFinite(pct) && pct >= 0 ? pct : 0;
    return Number((baseCost * (1 + safePct / 100)).toFixed(2));
  };

  const handleMarkupChange = (raw: string) => {
    setMarkupPercent(raw);
    const pct = Number(raw);
    if (!Number.isFinite(pct) || pct < 0) return;
    setLines((prev) =>
      prev.map((l) => {
        const matched = items.find((i) => i.id === l.itemId);
        if (!matched) return l;
        return {
          ...l,
          unitPrice: String(applyMarkupToPrice(Number(matched.unitCost || 0), raw)),
        };
      })
    );
  };

  const openCreateModal = () => {
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setSaleDate(new Date().toISOString().slice(0, 10));
    setMarkupPercent('0');
    setDiscount('0');
    setPaymentMethod('CASH');
    setPaidAmount('');
    setPaidTouched(false);
    setTargetSafeId(storeSafe?.id || safes[0]?.id || '');
    setNotes('');
    const firstInStock = items.find((i) => i.mainStockQty > 0) || items[0];
    setLines([
      {
        itemId: firstInStock?.id || '',
        qty: '1',
        unitPrice: String(firstInStock?.unitCost ?? 0),
      },
    ]);
    setCreateOpen(true);
  };

  const openCollectModal = (row: ExternalSaleRecord) => {
    const remaining = Math.max(
      0,
      Number((Number(row.totalAmount || 0) - Number(row.paidAmount || 0)).toFixed(2))
    );
    setCollectTarget(row);
    setCollectAmount(String(remaining));
    setCollectSafeId(row.targetSafeId || storeSafe?.id || safes[0]?.id || '');
    setCollectMethod('CASH');
    setCollectDate(new Date().toISOString().slice(0, 10));
  };

  const handleBarcodeScan = useCallback(
    (code: string) => {
      const q = code.trim().toLowerCase();
      const matched = items.find(
        (it) =>
          (it.barcode && it.barcode.toLowerCase() === q) ||
          (it.sku && it.sku.toLowerCase() === q)
      );
      if (!matched) {
        playScanBeep(false);
        return {
          ok: false,
          message: `لم يتم العثور على صنف بالباركود (${code})`,
        };
      }
      if (matched.mainStockQty <= 0) {
        playScanBeep(false);
        return {
          ok: false,
          message: `الصنف (${matched.name}) رصيده صفر في المخزن`,
        };
      }

      setLines((prev) => {
        const existingIdx = prev.findIndex((l) => l.itemId === matched.id);
        if (existingIdx >= 0) {
          return prev.map((l, i) =>
            i === existingIdx
              ? {
                  ...l,
                  qty: String(
                    Math.min(matched.mainStockQty, (Number(l.qty) || 0) + 1)
                  ),
                }
              : l
          );
        }
        const emptyIdx = prev.findIndex((l) => !l.itemId);
        const newLine: DraftSaleLine = {
          itemId: matched.id,
          qty: '1',
          unitPrice: String(
            applyMarkupToPrice(Number(matched.unitCost || 0), markupPercent)
          ),
        };
        if (emptyIdx >= 0) {
          return prev.map((l, i) => (i === emptyIdx ? newLine : l));
        }
        return [...prev, newLine];
      });

      playScanBeep(true);
      return { ok: true, message: `تمت إضافة: ${matched.name}` };
    },
    [items, markupPercent]
  );

  useUsbBarcodeListener(createOpen && !scannerOpen, (code) => {
    const res = handleBarcodeScan(code);
    if (res && !res.ok && res.message) {
      setFeedback({ type: 'error', text: res.message });
    }
  });

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      if (!customerName.trim()) {
        throw new Error('يرجى إدخال اسم الجهة أو العميل الخارجي');
      }
      const validLines = lines
        .filter((l) => l.itemId && Number(l.qty) > 0)
        .map((l) => ({
          itemId: l.itemId,
          qty: Number(l.qty),
          unitPrice: Number(l.unitPrice) || 0,
        }));
      if (validLines.length === 0) {
        throw new Error('يرجى إضافة صنف واحد على الأقل بكمية صحيحة');
      }

      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/external-sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || null,
          customerAddress: customerAddress.trim() || null,
          saleDate,
          discount: draftDiscount,
          paymentMethod,
          paidAmount: effectivePaid,
          targetSafeId: targetSafeId || null,
          notes: notes.trim() || null,
          items: validLines,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ فاتورة البيع الخارجي');

      setCreateOpen(false);
      const created: ExternalSaleRecord | undefined = data.sale;
      const paidMsg =
        created && Number(created.paidAmount || 0) > 0
          ? ` وتوريد ${formatCurrency(created.paidAmount)} ج.م إلى ${created.targetSafeName || 'خزينة المخزن'}`
          : ' (مسجلة كفاتورة آجلة بانتظار التحصيل)';
      setFeedback({
        type: 'success',
        text: `تم اعتماد فاتورة البيع الخارجي ${created?.invoiceNumber || ''} وخصم الكميات من المخزن${paidMsg}`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ فاتورة البيع الخارجي',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCollect = async () => {
    if (!collectTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/external-sales', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: collectTarget.id,
          action: 'COLLECT_PAYMENT',
          amount: Number(collectAmount),
          targetSafeId: collectSafeId || null,
          paymentMethod: collectMethod,
          paymentDate: collectDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحصيل الدفعة');

      const updated: ExternalSaleRecord | undefined = data.sale;
      setCollectTarget(null);
      if (inspectSale?.id === collectTarget.id && updated) {
        setInspectSale(updated);
      }
      setFeedback({
        type: 'success',
        text: `تم تحصيل مبلغ ${formatCurrency(Number(collectAmount))} ج.م للفاتورة ${collectTarget.invoiceNumber} وإيداعه في ${updated?.targetSafeName || 'خزينة المخزن'}`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحصيل الدفعة',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/external-sales', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: cancelTarget.id, action: 'CANCEL' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إلغاء الفاتورة');

      const hadPayment = Number(cancelTarget.paidAmount || 0) > 0;
      const invNo = cancelTarget.invoiceNumber;
      setCancelTarget(null);
      if (inspectSale?.id === cancelTarget.id) {
        setInspectSale(null);
      }
      setFeedback({
        type: 'success',
        text: hadPayment
          ? `تم إلغاء فاتورة البيع الخارجي ${invNo} وإرجاع الكميات للمخزن وعكس المبلغ المحصّل من الخزينة`
          : `تم إلغاء فاتورة البيع الخارجي ${invNo} وإرجاع الكميات إلى رصيد المخزن`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إلغاء الفاتورة',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-[#0284c7]" />
            فاتورة بيع خارجي
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            بيع أصناف ومستلزمات المخزن لجهات أو عملاء خارجيين مع خصم الرصيد وتوريد الإيراد مباشرة إلى خزينة المخزن
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            فاتورة بيع خارجي جديدة
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold print:hidden ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:hidden">
        <PastelKpiCard
          label="إجمالي المبيعات الخارجية"
          value={`${formatCurrency(kpis.totalAmount)} ج.م`}
          subtitle={`${kpis.count} فاتورة معتمدة`}
          tone="sky"
          icon={ShoppingBag}
        />
        <PastelKpiCard
          label="المحصّل في خزينة المخزن"
          value={`${formatCurrency(kpis.totalPaid)} ج.م`}
          subtitle="مبالغ مُورَّدة فعلياً للخزينة"
          tone="mint"
          icon={Wallet}
        />
        <PastelKpiCard
          label="المتبقي (آجل لدى العملاء)"
          value={`${formatCurrency(kpis.totalRemaining)} ج.م`}
          subtitle="مستحقات بيع خارجي قيد التحصيل"
          tone="amber"
          icon={Clock}
        />
        <PastelKpiCard
          label="صافي ربح البيع الخارجي"
          value={`${formatCurrency(kpis.totalProfit)} ج.م`}
          subtitle={`تكلفة البضاعة: ${formatCurrency(kpis.totalCost)} ج.م`}
          tone={kpis.totalProfit >= 0 ? 'mint' : 'rose'}
          icon={TrendingUp}
        />
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3 text-xs print:hidden">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة، اسم الجهة أو العميل، رقم الهاتف، أو الصنف..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 outline-none focus:border-[#0284c7] cursor-pointer"
        >
          <option value="ALL">جميع حالات السداد</option>
          <option value="PAID">مدفوعة بالكامل</option>
          <option value="PARTIAL">مدفوعة جزئياً</option>
          <option value="UNPAID">آجل (غير مسددة)</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 outline-none focus:border-[#0284c7] cursor-pointer"
        >
          <option value="ALL">جميع الحالات</option>
          <option value="POSTED">معتمدة</option>
          <option value="CANCELLED">ملغاة</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">رقم الفاتورة</th>
                <th className="p-3.5 font-bold">التاريخ</th>
                <th className="p-3.5 font-bold">الجهة / العميل الخارجي</th>
                <th className="p-3.5 font-bold">الأصناف</th>
                <th className="p-3.5 font-bold">صافي الفاتورة</th>
                <th className="p-3.5 font-bold">الربح التقديري</th>
                <th className="p-3.5 font-bold">المحصّل / المتبقي</th>
                <th className="p-3.5 font-bold">السداد والخزينة</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    جاري تحميل فواتير البيع الخارجي...
                  </td>
                </tr>
              ) : filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    لا توجد فواتير بيع خارجي مطابقة. يمكنك إنشاء أول فاتورة بيع خارجي من الزر أعلاه.
                  </td>
                </tr>
              ) : (
                filteredSales.map((row) => {
                  const itemsCount = Array.isArray(row.itemsJson)
                    ? row.itemsJson.length
                    : 0;
                  const remaining = Math.max(
                    0,
                    Number(row.totalAmount || 0) - Number(row.paidAmount || 0)
                  );
                  const profit =
                    Number(row.totalAmount || 0) - Number(row.totalCost || 0);
                  const payMeta =
                    EXTERNAL_SALE_PAYMENT_STATUS_META[row.paymentStatus] ||
                    EXTERNAL_SALE_PAYMENT_STATUS_META.PAID;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="p-3.5 font-mono font-bold text-slate-900">
                        {row.invoiceNumber}
                      </td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDate(row.saleDate)}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {row.customerName}
                        </div>
                        {row.customerPhone && (
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                            {row.customerPhone}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-slate-600">
                        {itemsCount} صنف
                      </td>
                      <td className="p-3.5">
                        <div className="font-mono font-bold text-slate-900 tabular-nums">
                          {formatCurrency(row.totalAmount)} ج.م
                        </div>
                        {Number(row.discount || 0) > 0 && (
                          <div className="text-[10px] text-slate-400">
                            خصم: {formatCurrency(row.discount)} ج.م
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div
                          className={`font-mono font-bold tabular-nums ${
                            profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(profit)} ج.م
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          تكلفة: {formatCurrency(row.totalCost)}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-mono font-bold text-emerald-700 tabular-nums">
                          محصّل: {formatCurrency(row.paidAmount)} ج.م
                        </div>
                        {remaining > 0.001 && (
                          <div className="text-[11px] font-mono font-semibold text-amber-700">
                            متبقي: {formatCurrency(remaining)} ج.م
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${payMeta.className}`}
                        >
                          {payMeta.label}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-1">
                          {row.targetSafeName || 'خزينة المخزن'} ·{' '}
                          {getPaymentMethodLabel(row.paymentMethod)}
                        </div>
                      </td>
                      <td className="p-3.5">
                        {row.status === 'POSTED' ? (
                          <span className="inline-flex px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            معتمدة
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                            ملغاة
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectSale(row)}
                            title="عرض وطباعة الفاتورة"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {row.status === 'POSTED' && remaining > 0.001 && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => openCollectModal(row)}
                              title="تحصيل المبلغ المتبقي إلى خزينة المخزن"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold cursor-pointer whitespace-nowrap"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              تحصيل
                            </button>
                          )}
                          {row.status === 'POSTED' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setCancelTarget(row)}
                              title="إلغاء الفاتورة وإرجاع المخزون"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              إلغاء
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

      {/* Create External Sale Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[#0284c7]" />
                  إنشاء فاتورة بيع خارجي من المخزن
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  بيع مباشر من رصيد المخزن لجهة أو عميل خارجي مع توريد المبلغ المحصّل إلى خزينة المخزن
                </p>
              </div>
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
                لا توجد أصناف نشطة في المخزن. يرجى إضافة أصناف المخزن أولاً.
              </div>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-5 text-xs">
                {/* Customer & Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">
                      اسم الجهة / العميل الخارجي <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="مثال: عيادة النور / صيدلية الأمل / د. أحمد..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      رقم الهاتف (اختياري)
                    </label>
                    <input
                      type="text"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      تاريخ الفاتورة
                    </label>
                    <input
                      type="date"
                      required
                      value={saleDate}
                      onChange={(e) => setSaleDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    العنوان / بيانات الجهة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="العنوان أو بيانات التواصل الإضافية..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>

                {/* Items Lines */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700">
                      الأصناف المباعة من المخزن
                    </span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl text-[11px] font-bold text-emerald-800">
                        <span>هامش الربح %</span>
                        <input
                          type="number"
                          min="0"
                          max="500"
                          step="1"
                          value={markupPercent}
                          onChange={(e) => handleMarkupChange(e.target.value)}
                          className="w-14 px-1.5 py-0.5 rounded-lg border border-emerald-300 bg-white font-mono text-center text-emerald-900 outline-none"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold cursor-pointer"
                      >
                        <ScanBarcode className="w-3.5 h-3.5" />
                        مسح باركود
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const first =
                            items.find((i) => i.mainStockQty > 0) || items[0];
                          setLines((prev) => [
                            ...prev,
                            {
                              itemId: first?.id || '',
                              qty: '1',
                              unitPrice: String(
                                applyMarkupToPrice(
                                  Number(first?.unitCost ?? 0),
                                  markupPercent
                                )
                              ),
                            },
                          ]);
                        }}
                        className="text-[#0284c7] font-bold hover:underline cursor-pointer"
                      >
                        + إضافة صنف
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 px-2.5 text-[11px] font-bold text-slate-500">
                      <div className="col-span-5">الصنف</div>
                      <div className="col-span-2">الكمية</div>
                      <div className="col-span-2">سعر البيع</div>
                      <div className="col-span-2 text-left">الإجمالي</div>
                      <div className="col-span-1" />
                    </div>
                    {lines.map((line, idx) => {
                      const matchedItem = items.find((i) => i.id === line.itemId);
                      const lineTotal =
                        (Number(line.qty) || 0) * (Number(line.unitPrice) || 0);
                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200/80"
                        >
                          <div className="col-span-5">
                            <select
                              required
                              value={line.itemId}
                              onChange={(e) => {
                                const found = items.find(
                                  (i) => i.id === e.target.value
                                );
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx
                                      ? {
                                          ...l,
                                          itemId: e.target.value,
                                          unitPrice: found
                                            ? String(
                                                applyMarkupToPrice(
                                                  Number(found.unitCost || 0),
                                                  markupPercent
                                                )
                                              )
                                            : l.unitPrice,
                                        }
                                      : l
                                  )
                                );
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white outline-none"
                            >
                              <option value="">اختر الصنف...</option>
                              {items.map((it) => (
                                <option
                                  key={it.id}
                                  value={it.id}
                                  disabled={it.mainStockQty <= 0}
                                >
                                  {it.name} (متاح: {it.mainStockQty} {it.unit} · تكلفة:{' '}
                                  {formatCurrency(it.unitCost)})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-span-2">
                            <input
                              required
                              type="number"
                              min="0.01"
                              max={
                                matchedItem ? matchedItem.mainStockQty : undefined
                              }
                              step="0.01"
                              value={line.qty}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, qty: e.target.value } : l
                                  )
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
                              value={line.unitPrice}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx
                                      ? { ...l, unitPrice: e.target.value }
                                      : l
                                  )
                                )
                              }
                              placeholder="سعر البيع"
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                            />
                          </div>

                          <div className="col-span-2 text-left font-mono font-bold text-slate-800 tabular-nums">
                            {formatCurrency(lineTotal)} ج.م
                          </div>

                          <div className="col-span-1 text-center">
                            {lines.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLines((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Payment & Safe Controls */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        الخصم (ج.م)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={draftSubtotal}
                        step="0.01"
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono outline-none focus:border-[#0284c7]"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        طريقة السداد
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => {
                          const next = e.target.value as
                            | 'CASH'
                            | 'TRANSFER'
                            | 'CARD'
                            | 'DEFERRED';
                          setPaymentMethod(next);
                          if (next === 'DEFERRED') {
                            setPaidTouched(true);
                            setPaidAmount('0');
                          } else {
                            setPaidTouched(false);
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold outline-none focus:border-[#0284c7]"
                      >
                        {EXTERNAL_SALE_PAYMENT_METHODS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        المبلغ المدفوع الآن (ج.م)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={draftTotal}
                        step="0.01"
                        disabled={paymentMethod === 'DEFERRED'}
                        value={
                          paymentMethod === 'DEFERRED'
                            ? '0'
                            : paidTouched
                              ? paidAmount
                              : String(draftTotal)
                        }
                        onChange={(e) => {
                          setPaidTouched(true);
                          setPaidAmount(e.target.value);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono font-bold text-emerald-800 outline-none focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        خزينة التحصيل
                      </label>
                      <select
                        value={targetSafeId}
                        onChange={(e) => setTargetSafeId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white font-semibold text-slate-800 outline-none focus:border-emerald-500"
                      >
                        {safes.length === 0 ? (
                          <option value="">خزينة المخزن (تلقائي)</option>
                        ) : (
                          safes.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} — {formatCurrency(s.currentBalance)} ج.م
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  {/* Financial Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-slate-500">
                        صافي فاتورة البيع الخارجي
                      </div>
                      <div className="mt-1 text-base font-bold text-slate-900 font-mono tabular-nums">
                        {formatCurrency(draftTotal)} ج.م
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                        التكلفة: {formatCurrency(draftBaseCost)} ج.م · صافي الربح:{' '}
                        <span
                          className={`font-bold ${
                            draftProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(draftProfit)} ج.م
                        </span>
                      </div>
                    </div>

                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-emerald-700">
                        المُورَّد فوراً لخزينة المخزن
                      </div>
                      <div className="mt-1 text-base font-bold text-emerald-800 font-mono tabular-nums">
                        {formatCurrency(effectivePaid)} ج.م
                      </div>
                      <div className="text-[10px] text-emerald-700/80 mt-0.5">
                        {effectivePaid > 0
                          ? 'يُضاف مباشرة إلى رصيد الخزينة المختارة'
                          : 'فاتورة آجلة بدون تحصيل فوري'}
                      </div>
                    </div>

                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-amber-700">
                        المتبقي على الجهة / العميل
                      </div>
                      <div className="mt-1 text-base font-bold text-amber-800 font-mono tabular-nums">
                        {formatCurrency(draftRemaining)} ج.م
                      </div>
                      <div className="text-[10px] text-amber-700/80 mt-0.5">
                        {draftRemaining > 0
                          ? 'يمكن تحصيله لاحقاً من جدول فواتير البيع الخارجي'
                          : 'مسددة بالكامل'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ملاحظات إضافية
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="أي تفاصيل عن عملية البيع أو التسليم..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>

                {/* Footer Actions */}
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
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
                    className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'جاري الاعتماد...' : 'اعتماد فاتورة البيع الخارجي'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Inspect / Print Modal */}
      {inspectSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto print:border-0 print:max-h-none print:w-full print:max-w-none">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  فاتورة بيع خارجي — {inspectSale.invoiceNumber}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  الجهة / العميل: <span className="font-bold text-slate-800">{inspectSale.customerName}</span>
                  {inspectSale.customerPhone ? ` · ${inspectSale.customerPhone}` : ''} · التاريخ:{' '}
                  {formatUtcDate(inspectSale.saleDate)}
                </div>
                {inspectSale.customerAddress && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    العنوان: {inspectSale.customerAddress}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  طباعة
                </button>
                <button
                  type="button"
                  onClick={() => setInspectSale(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500 font-semibold">صافي الفاتورة</div>
                <div className="mt-1 font-mono font-bold text-slate-900 text-sm">
                  {formatCurrency(inspectSale.totalAmount)} ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-emerald-700 font-semibold">المبلغ المحصّل</div>
                <div className="mt-1 font-mono font-bold text-emerald-800 text-sm">
                  {formatCurrency(inspectSale.paidAmount)} ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-amber-700 font-semibold">المتبقي</div>
                <div className="mt-1 font-mono font-bold text-amber-800 text-sm">
                  {formatCurrency(
                    Math.max(
                      0,
                      Number(inspectSale.totalAmount || 0) -
                        Number(inspectSale.paidAmount || 0)
                    )
                  )}{' '}
                  ج.م
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">الصنف</th>
                    <th className="p-3">الوحدة</th>
                    <th className="p-3">الكمية</th>
                    <th className="p-3">سعر البيع</th>
                    <th className="p-3">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(Array.isArray(inspectSale.itemsJson)
                    ? inspectSale.itemsJson
                    : []
                  ).map((line, i) => (
                    <tr key={i}>
                      <td className="p-3 font-bold text-slate-900">
                        {line.itemName}
                      </td>
                      <td className="p-3 text-slate-600">{line.unit}</td>
                      <td className="p-3 font-mono">{line.qty}</td>
                      <td className="p-3 font-mono">
                        {formatCurrency(line.unitPrice)} ج.م
                      </td>
                      <td className="p-3 font-mono font-bold">
                        {formatCurrency(line.totalPrice)} ج.م
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200">
              <div className="space-y-0.5">
                <div>
                  خزينة التحصيل:{' '}
                  <span className="font-bold">
                    {inspectSale.targetSafeName || 'خزينة المخزن'}
                  </span>{' '}
                  · طريقة السداد:{' '}
                  <span className="font-bold">
                    {getPaymentMethodLabel(inspectSale.paymentMethod)}
                  </span>
                </div>
                {Number(inspectSale.discount || 0) > 0 && (
                  <div className="text-slate-500">
                    الإجمالي قبل الخصم: {formatCurrency(inspectSale.subtotal)} ج.م · الخصم:{' '}
                    {formatCurrency(inspectSale.discount)} ج.م
                  </div>
                )}
              </div>

              {inspectSale.status === 'POSTED' &&
                Number(inspectSale.totalAmount || 0) -
                  Number(inspectSale.paidAmount || 0) >
                  0.001 && (
                  <button
                    type="button"
                    onClick={() => openCollectModal(inspectSale)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer print:hidden"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    تحصيل المتبقي الآن
                  </button>
                )}
            </div>

            {inspectSale.notes && (
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                ملاحظات: {inspectSale.notes}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collect Remaining Payment Modal */}
      {collectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    تحصيل دفعة من فاتورة بيع خارجي
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {collectTarget.invoiceNumber} — {collectTarget.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between">
              <span className="font-bold text-amber-900">المتبقي على الفاتورة</span>
              <span className="font-mono font-black text-amber-800 text-sm">
                {formatCurrency(
                  Math.max(
                    0,
                    Number(collectTarget.totalAmount || 0) -
                      Number(collectTarget.paidAmount || 0)
                  )
                )}{' '}
                ج.م
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مبلغ التحصيل (ج.م) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  طريقة التحصيل
                </label>
                <select
                  value={collectMethod}
                  onChange={(e) =>
                    setCollectMethod(
                      e.target.value as 'CASH' | 'TRANSFER' | 'CARD'
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold outline-none focus:border-emerald-500"
                >
                  <option value="CASH">نقدي (كاش)</option>
                  <option value="TRANSFER">تحويل بنكي / إنستا باي</option>
                  <option value="CARD">بطاقة بنكية</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  خزينة الإيداع
                </label>
                <select
                  value={collectSafeId}
                  onChange={(e) => setCollectSafeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold outline-none focus:border-emerald-500"
                >
                  {safes.length === 0 ? (
                    <option value="">خزينة المخزن (تلقائي)</option>
                  ) : (
                    safes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {formatCurrency(s.currentBalance)} ج.م
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تاريخ التحصيل
                </label>
                <input
                  type="date"
                  value={collectDate}
                  onChange={(e) => setCollectDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving || Number(collectAmount) <= 0}
                onClick={handleConfirmCollect}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'جاري التحصيل...' : 'تأكيد التحصيل للخزينة'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  تأكيد إلغاء فاتورة البيع الخارجي
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  هل تريد إلغاء الفاتورة{' '}
                  <span className="font-mono font-bold">
                    {cancelTarget.invoiceNumber}
                  </span>{' '}
                  للجهة <span className="font-bold">{cancelTarget.customerName}</span>؟
                  سيتم إرجاع جميع الكميات إلى رصيد المخزن
                  {Number(cancelTarget.paidAmount || 0) > 0
                    ? ` وعكس المبلغ المحصّل (${formatCurrency(cancelTarget.paidAmount)} ج.م) من ${cancelTarget.targetSafeName || 'خزينة المخزن'}.`
                    : '.'}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'جاري الإلغاء...' : 'تأكيد الإلغاء والإرجاع'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleBarcodeScan}
        title="مسح باركود الأصناف لفاتورة البيع الخارجي"
        continuous
      />
    </div>
  );
}
