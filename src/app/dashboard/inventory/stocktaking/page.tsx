'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Filter,
  RefreshCw,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  ShoppingCart,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  InventoryItemRecord,
  InventoryMovementRecord,
  formatCurrency,
  formatUtcDate,
  formatUtcDateTime,
} from '@/lib/inventory-types';
import BarcodeScannerModal, {
  playScanBeep,
  useUsbBarcodeListener,
} from '@/components/inventory/BarcodeScannerModal';

export default function InventoryStocktakingPage() {
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [recentAdjustments, setRecentAdjustments] = useState<InventoryMovementRecord[]>([]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [stocktakeNotes, setStocktakeNotes] = useState('');
  const [search, setSearch] = useState('');
  const [viewTab, setViewTab] = useState<'ALL' | 'SHORTAGES' | 'EXPIRING' | 'HISTORY'>('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lastScannedId, setLastScannedId] = useState<string | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/stocktaking', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل بيانات الجرد');
      const loadedItems: InventoryItemRecord[] = Array.isArray(data.items) ? data.items : [];
      setItems(loadedItems);
      setRecentAdjustments(
        Array.isArray(data.recentAdjustments) ? data.recentAdjustments : []
      );
      const initialCounts: Record<string, string> = {};
      for (const it of loadedItems) {
        initialCounts[it.id] = String(it.mainStockQty);
      }
      setCounts(initialCounts);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل الجرد والنواقص',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const stats = useMemo(() => {
    const outOfStock = items.filter((i) => i.mainStockQty <= 0).length;
    const lowStock = items.filter(
      (i) => i.mainStockQty > 0 && i.mainStockQty <= i.minStockAlert
    ).length;
    const expiringSoon =
      nowMs > 0
        ? items.filter((i) => {
            if (!i.expiryDate) return false;
            const ms = new Date(i.expiryDate).getTime();
            return !Number.isNaN(ms) && ms <= nowMs + thirtyDaysMs;
          }).length
        : 0;
    return { outOfStock, lowStock, expiringSoon };
  }, [items, nowMs, thirtyDaysMs]);

  const pendingVariances = useMemo(() => {
    const list: { item: InventoryItemRecord; actualQty: number; delta: number }[] = [];
    for (const item of items) {
      const raw = counts[item.id];
      if (raw === undefined || raw === '') continue;
      const actual = Number(raw);
      if (!Number.isFinite(actual) || actual < 0) continue;
      const delta = Number((actual - item.mainStockQty).toFixed(2));
      if (delta !== 0) {
        list.push({ item, actualQty: actual, delta });
      }
    }
    return list;
  }, [items, counts]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (viewTab === 'SHORTAGES' && item.mainStockQty > item.minStockAlert) return false;
      if (viewTab === 'EXPIRING') {
        if (!item.expiryDate || nowMs === 0) return false;
        const ms = new Date(item.expiryDate).getTime();
        if (Number.isNaN(ms) || ms > nowMs + thirtyDaysMs) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.barcode || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, viewTab, search, nowMs, thirtyDaysMs]);

  const handleStocktakeScan = useCallback(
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
        setFeedback({
          type: 'error',
          text: `لم يتم العثور على صنف مطابق للباركود (${code}) في قائمة الجرد`,
        });
        return { ok: false, message: `صنف غير مسجل: ${code}` };
      }

      if (viewTab === 'HISTORY') setViewTab('ALL');
      let nextVal = 1;
      setCounts((prev) => {
        const curr = Number(prev[matched.id] ?? 0);
        nextVal = Number(((Number.isFinite(curr) ? curr : 0) + 1).toFixed(2));
        return { ...prev, [matched.id]: String(nextVal) };
      });
      setLastScannedId(matched.id);
      setTimeout(() => {
        setLastScannedId((curr) => (curr === matched.id ? null : curr));
      }, 2500);

      const currentCount = Number(counts[matched.id] ?? 0);
      const previewVal = Number(((Number.isFinite(currentCount) ? currentCount : 0) + 1).toFixed(2));
      setFeedback({
        type: 'success',
        text: `تم عدّ «${matched.name}» (+1) — الجرد الفعلي الآن: ${previewVal} ${matched.unit}`,
      });
      return {
        ok: true,
        message: `${matched.name} — العدد الفعلي: ${previewVal}`,
      };
    },
    [items, counts, viewTab]
  );

  useUsbBarcodeListener(!scannerOpen && viewTab !== 'HISTORY', (code) => {
    const res = handleStocktakeScan(code);
    playScanBeep(res?.ok !== false);
  });

  const handleZeroAllCounts = () => {
    const zeroed: Record<string, string> = {};
    for (const it of items) {
      zeroed[it.id] = '0';
    }
    setCounts(zeroed);
    setFeedback({
      type: 'success',
      text: 'تم تصفير الجرد الفعلي لجميع الأصناف — ابدأ الآن بمسح العبوات بالباركود لعدّها (+1 لكل مسحة)',
    });
  };

  const handleApplyStocktake = async () => {
    if (pendingVariances.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/stocktaking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          notes: stocktakeNotes.trim() || 'تسوية جرد فعلي للمخزن',
          counts: pendingVariances.map((v) => ({
            itemId: v.item.id,
            actualQty: v.actualQty,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ تسوية الجرد');

      setStocktakeNotes('');
      setFeedback({
        type: 'success',
        text: `تم اعتماد تسوية الجرد وتحديث رصيد ${data.adjustedCount || pendingVariances.length} صنف بنجاح`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ الجرد',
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
            <ClipboardCheck className="w-6 h-6 text-[#0284c7]" />
            الجرد الفعلي والنواقص وتنبيهات الصلاحية
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            أدخل الرصيد الفعلي لمطابقته بالرصيد الدفتري واعتماد فروقات الجرد مباشرة، مع متابعة الأصناف الناقصة وقريبة الانتهاء
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <ScanBarcode className="w-4 h-4" />
            جرد بالباركود
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <Link
            href="/dashboard/inventory/purchase-orders"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold whitespace-nowrap shrink-0"
          >
            <ShoppingCart className="w-4 h-4" />
            طلب شراء للنواقص
          </Link>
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
          <div className="text-xs text-slate-500">أصناف نفد رصيدها (0)</div>
          <div className="text-2xl font-bold text-rose-600 font-mono tabular-nums mt-1">
            {stats.outOfStock}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">أصناف عند أو تحت الحد الأدنى</div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {stats.lowStock}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">أصناف منتهية أو خلال 30 يوم</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {stats.expiringSoon}
          </div>
        </div>
      </div>

      {/* Filter Dropdown + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[230px]">
          <Filter className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          <select
            aria-label="تصفية عرض الجرد"
            value={viewTab}
            onChange={(e) =>
              setViewTab(e.target.value as 'ALL' | 'SHORTAGES' | 'EXPIRING' | 'HISTORY')
            }
            className="w-full pr-9 pl-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-[#0284c7] cursor-pointer shadow-2xs"
          >
            <option value="ALL">جرد كل الأصناف ({items.length})</option>
            <option value="SHORTAGES">النواقص ({stats.outOfStock + stats.lowStock})</option>
            <option value="EXPIRING">قريبة الانتهاء ({stats.expiringSoon})</option>
            <option value="HISTORY">سجل تسويات الجرد ({recentAdjustments.length})</option>
          </select>
        </div>

        {viewTab !== 'HISTORY' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleZeroAllCounts}
              title="تصفير كل الكميات الفعلية للبدء بالعد من الصفر باستخدام قارئ الباركود"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              تصفير العد للباركود
            </button>
            <div className="relative min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم أو الكود أو الباركود..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-[#0284c7]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Pending Adjustments Commit Bar */}
      {pendingVariances.length > 0 && viewTab !== 'HISTORY' && (
        <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-sky-900 font-semibold">
            تم رصد فروقات جرد في{' '}
            <span className="font-mono font-bold">{pendingVariances.length}</span> صنف. أدخل ملاحظة
            (اختياري) واضغط حفظ لتحديث الأرصدة الدفترية.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={stocktakeNotes}
              onChange={(e) => setStocktakeNotes(e.target.value)}
              placeholder="ملاحظة الجرد (مثال: جرد نهاية الشهر)"
              className="px-3 py-2 rounded-xl border border-sky-200 bg-white text-xs outline-none min-w-[220px]"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleApplyStocktake}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ واعتماد تسوية الجرد'}
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      {viewTab === 'HISTORY' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3.5 font-bold">التاريخ</th>
                  <th className="p-3.5 font-bold">الصنف</th>
                  <th className="p-3.5 font-bold">قبل الجرد</th>
                  <th className="p-3.5 font-bold">بعد الجرد</th>
                  <th className="p-3.5 font-bold">الفرق</th>
                  <th className="p-3.5 font-bold">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentAdjustments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-400">
                      لم يتم تسجيل أي تسويات جرد بعد.
                    </td>
                  </tr>
                ) : (
                  recentAdjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-slate-50/80">
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDateTime(adj.createdAt)}
                      </td>
                      <td className="p-3.5 font-bold text-slate-900">{adj.itemName}</td>
                      <td className="p-3.5 font-mono text-slate-600">{adj.balanceBefore}</td>
                      <td className="p-3.5 font-mono font-bold text-slate-900">
                        {adj.balanceAfter}
                      </td>
                      <td
                        className={`p-3.5 font-mono font-bold ${
                          adj.quantityDelta > 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {adj.quantityDelta > 0 ? `+${adj.quantityDelta}` : adj.quantityDelta}
                      </td>
                      <td className="p-3.5 text-slate-500">{adj.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3.5 font-bold">الصنف</th>
                  <th className="p-3.5 font-bold">التصنيف</th>
                  <th className="p-3.5 font-bold">الصلاحية</th>
                  <th className="p-3.5 font-bold">الحد الأدنى</th>
                  <th className="p-3.5 font-bold">الرصيد الدفتري</th>
                  <th className="p-3.5 font-bold">الجرد الفعلي</th>
                  <th className="p-3.5 font-bold">الفرق (فعلي - دفتري)</th>
                  <th className="p-3.5 font-bold">قيمة الفرق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-slate-400">
                      جاري تحميل الأصناف للجرد...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-slate-400">
                      لا توجد أصناف في هذا العرض.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const actualVal = Number(counts[item.id] ?? item.mainStockQty);
                    const delta = Number.isFinite(actualVal)
                      ? Number((actualVal - item.mainStockQty).toFixed(2))
                      : 0;
                    const valueDiff = Number((delta * item.unitCost).toFixed(2));
                    const isLow = item.mainStockQty <= item.minStockAlert;
                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          lastScannedId === item.id ? 'bg-emerald-50/70' : ''
                        }`}
                      >
                        <td className="p-3.5">
                          <div className="font-bold text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {item.sku || '—'} · {item.unit}
                            {item.barcode ? ` · ${item.barcode}` : ''}
                          </div>
                        </td>
                        <td className="p-3.5 text-slate-600">{item.category}</td>
                        <td className="p-3.5 font-mono text-slate-500">
                          {item.expiryDate ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              {formatUtcDate(item.expiryDate)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3.5 font-mono text-slate-500">{item.minStockAlert}</td>
                        <td className="p-3.5 font-mono font-bold">
                          <span className={isLow ? 'text-rose-600' : 'text-slate-900'}>
                            {item.mainStockQty}
                          </span>
                        </td>
                        <td className="p-3.5 w-32">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={counts[item.id] ?? String(item.mainStockQty)}
                            onChange={(e) =>
                              setCounts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className={`w-24 px-2.5 py-1.5 rounded-lg border font-mono text-xs outline-none ${
                              delta !== 0
                                ? 'border-[#0284c7] bg-sky-50/50 font-bold'
                                : 'border-slate-200 bg-white'
                            }`}
                          />
                        </td>
                        <td className="p-3.5 font-mono font-bold tabular-nums">
                          {delta === 0 ? (
                            <span className="text-slate-400">مطابق</span>
                          ) : delta > 0 ? (
                            <span className="text-emerald-600">+{delta} (زيادة)</span>
                          ) : (
                            <span className="text-rose-600">{delta} (عجز)</span>
                          )}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700">
                          {delta === 0 ? '—' : `${formatCurrency(valueDiff)} ج.م`}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleStocktakeScan}
        continuous={true}
        title="الجرد الفعلي بالباركود"
        subtitle="كل مسحة تضيف (+1) مباشرة إلى خانة الجرد الفعلي للصنف المطابق"
      />
    </div>
  );
}
