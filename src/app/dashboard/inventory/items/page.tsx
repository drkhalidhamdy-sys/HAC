'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDownUp,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  Printer,
  RefreshCw,
  ScanBarcode,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  InventoryItemRecord,
  formatCurrency,
  formatUtcDate,
} from '@/lib/inventory-types';
import BarcodeScannerModal, {
  generateInternalBarcode,
  playScanBeep,
  useUsbBarcodeListener,
} from '@/components/inventory/BarcodeScannerModal';
import BarcodeLabelPrinterModal from '@/components/inventory/BarcodeLabelPrinterModal';

const EMPTY_FORM = {
  name: '',
  sku: '',
  category: INVENTORY_CATEGORIES[0] as string,
  barcode: '',
  unit: INVENTORY_UNITS[0] as string,
  mainStockQty: '0',
  minStockAlert: '5',
  unitCost: '0',
  expiryDate: '',
  notes: '',
};

export default function InventoryItemsPage() {
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LOW' | 'OUT' | 'OK'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [adjustItem, setAdjustItem] = useState<InventoryItemRecord | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'IN' | 'OUT'>('IN');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustNotes, setAdjustNotes] = useState('');

  const [archiveTarget, setArchiveTarget] = useState<InventoryItemRecord | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerTarget, setScannerTarget] = useState<'PAGE' | 'FORM'>('PAGE');
  const [scanMode, setScanMode] = useState<'SEARCH' | 'IN' | 'OUT'>('SEARCH');
  const [unmatchedCode, setUnmatchedCode] = useState<string | null>(null);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);

  const [printerOpen, setPrinterOpen] = useState(false);
  const [printerSelectedIds, setPrinterSelectedIds] = useState<string[] | undefined>(undefined);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/items', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل الأصناف');
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل أصناف المخزن',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const stats = useMemo(() => {
    let totalValue = 0;
    let lowCount = 0;
    let outCount = 0;
    for (const item of items) {
      totalValue += Number(item.mainStockQty || 0) * Number(item.unitCost || 0);
      if (item.mainStockQty <= 0) outCount += 1;
      else if (item.mainStockQty <= item.minStockAlert) lowCount += 1;
    }
    return { total: items.length, totalValue, lowCount, outCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (statusFilter === 'OUT' && item.mainStockQty > 0) return false;
      if (
        statusFilter === 'LOW' &&
        !(item.mainStockQty > 0 && item.mainStockQty <= item.minStockAlert)
      ) {
        return false;
      }
      if (statusFilter === 'OK' && item.mainStockQty <= item.minStockAlert) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.barcode || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter, statusFilter]);

  const openCreateModal = (prefillBarcode?: string) => {
    setEditingItem(null);
    setForm(prefillBarcode ? { ...EMPTY_FORM, barcode: prefillBarcode } : EMPTY_FORM);
    setUnmatchedCode(null);
    setModalOpen(true);
  };

  const handleQuickScanAdjust = useCallback(
    async (item: InventoryItemRecord, delta: number) => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/inventory/items', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            id: item.id,
            adjustDelta: delta,
            adjustNotes: delta > 0 ? 'توريد سريع بقارئ الباركود' : 'صرف سريع بقارئ الباركود',
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر تحديث الرصيد');
        const nextQty = Number((item.mainStockQty + delta).toFixed(2));
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, mainStockQty: nextQty } : it))
        );
        setFeedback({
          type: 'success',
          text: `${delta > 0 ? 'توريد +1' : 'صرف -1'} للصنف «${item.name}» — الرصيد الآن: ${nextQty} ${item.unit}`,
        });
      } catch (err: unknown) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'تعذر تعديل الرصيد بالباركود',
        });
      }
    },
    []
  );

  const handleBarcodeScan = useCallback(
    (rawCode: string): { ok?: boolean; message?: string } => {
      const code = rawCode.trim();
      if (!code) return { ok: false, message: 'باركود فارغ' };

      if (scannerTarget === 'FORM') {
        setForm((prev) => ({ ...prev, barcode: code }));
        return { ok: true, message: `تم التقاط الباركود: ${code}` };
      }

      const norm = code.toLowerCase();
      const matched = items.find(
        (it) =>
          (it.barcode || '').trim().toLowerCase() === norm ||
          (it.sku || '').trim().toLowerCase() === norm
      );

      if (!matched) {
        setUnmatchedCode(code);
        setFeedback({
          type: 'error',
          text: `لم يتم العثور على صنف مطابق للباركود (${code})`,
        });
        return { ok: false, message: `صنف غير مسجل: ${code}` };
      }

      setUnmatchedCode(null);
      setHighlightedItemId(matched.id);
      setTimeout(() => {
        setHighlightedItemId((curr) => (curr === matched.id ? null : curr));
      }, 3000);

      if (scanMode === 'IN') {
        void handleQuickScanAdjust(matched, 1);
        return {
          ok: true,
          message: `توريد +1: ${matched.name} (الرصيد: ${matched.mainStockQty + 1} ${matched.unit})`,
        };
      }

      if (scanMode === 'OUT') {
        if (matched.mainStockQty <= 0) {
          setFeedback({
            type: 'error',
            text: `الصنف «${matched.name}» رصيده 0 ولا يمكن صرفه`,
          });
          return { ok: false, message: `رصيد ${matched.name} نفد (0)` };
        }
        void handleQuickScanAdjust(matched, -1);
        return {
          ok: true,
          message: `صرف -1: ${matched.name} (المتبقي: ${matched.mainStockQty - 1} ${matched.unit})`,
        };
      }

      setSearch(code);
      setFeedback({
        type: 'success',
        text: `تم العثور على الصنف: ${matched.name} — الرصيد الحالي: ${matched.mainStockQty} ${matched.unit}`,
      });
      return {
        ok: true,
        message: `${matched.name} — الرصيد: ${matched.mainStockQty} ${matched.unit}`,
      };
    },
    [items, scanMode, scannerTarget, handleQuickScanAdjust]
  );

  useUsbBarcodeListener(
    !modalOpen && !adjustItem && !printerOpen && !scannerOpen && !archiveTarget,
    (code) => {
      const res = handleBarcodeScan(code);
      playScanBeep(res?.ok !== false);
    }
  );

  const handleAssignMissingBarcodes = useCallback(
    async (updates: { id: string; barcode: string }[]) => {
      const headers = await getAuthHeaders();
      for (const upd of updates) {
        const res = await fetch('/api/inventory/items', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ id: upd.id, barcode: upd.barcode }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'تعذر حفظ الباركود');
        }
      }
      setFeedback({
        type: 'success',
        text: `تم توليد وحفظ باركود رسمي لـ ${updates.length} صنف بنجاح`,
      });
      await loadItems();
    },
    [loadItems]
  );

  const openEditModal = (item: InventoryItemRecord) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      sku: item.sku || '',
      category: item.category || INVENTORY_CATEGORIES[0],
      barcode: item.barcode || '',
      unit: item.unit || 'علبة',
      mainStockQty: String(item.mainStockQty),
      minStockAlert: String(item.minStockAlert),
      unitCost: String(item.unitCost),
      expiryDate: item.expiryDate ? formatUtcDate(item.expiryDate) : '',
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const method = editingItem ? 'PATCH' : 'POST';
      const payload = editingItem
        ? {
            id: editingItem.id,
            name: form.name,
            sku: form.sku,
            category: form.category,
            barcode: form.barcode,
            unit: form.unit,
            minStockAlert: Number(form.minStockAlert) || 0,
            unitCost: Number(form.unitCost) || 0,
            expiryDate: form.expiryDate || null,
            notes: form.notes,
          }
        : {
            name: form.name,
            sku: form.sku,
            category: form.category,
            barcode: form.barcode,
            unit: form.unit,
            mainStockQty: Number(form.mainStockQty) || 0,
            minStockAlert: Number(form.minStockAlert) || 0,
            unitCost: Number(form.unitCost) || 0,
            expiryDate: form.expiryDate || null,
            notes: form.notes,
          };

      const res = await fetch('/api/inventory/items', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ الصنف');

      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: editingItem ? 'تم تحديث بيانات الصنف بنجاح' : 'تمت إضافة الصنف للمخزن بنجاح',
      });
      await loadItems();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ بيانات الصنف',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    const qty = Number(adjustQty);
    if (!Number.isFinite(qty) || qty <= 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const delta = adjustDirection === 'IN' ? qty : -qty;
      const res = await fetch('/api/inventory/items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: adjustItem.id,
          adjustDelta: delta,
          adjustNotes: adjustNotes || (adjustDirection === 'IN' ? 'توريد يدوي' : 'صرف يدوي'),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تعديل الرصيد');

      setAdjustItem(null);
      setAdjustQty('1');
      setAdjustNotes('');
      setFeedback({ type: 'success', text: 'تم تحديث رصيد الصنف وتسجيل الحركة بالمخزن' });
      await loadItems();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تعديل الرصيد',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveItem = async () => {
    if (!archiveTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/inventory/items?id=${encodeURIComponent(archiveTarget.id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر أرشفة الصنف');

      setArchiveTarget(null);
      setFeedback({ type: 'success', text: 'تمت أرشفة الصنف بنجاح مع الاحتفاظ بسجل حركاته' });
      await loadItems();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر أرشفة الصنف',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-6 h-6 text-[#0284c7]" />
            دليل أصناف المخزن والأرصدة
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            إدارة المستلزمات الطبية والأدوية، حدود إعادة الطلب، وتواريخ الصلاحية مع تحديث فوري للأرصدة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setScannerTarget('PAGE');
              setScannerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <ScanBarcode className="w-4 h-4" />
            قارئ الباركود
          </button>
          <button
            type="button"
            onClick={() => {
              setPrinterSelectedIds(undefined);
              setPrinterOpen(true);
            }}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            طباعة باركود
          </button>
          <button
            type="button"
            onClick={loadItems}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            إضافة صنف جديد
          </button>
        </div>
      </div>

      {/* Unmatched scanned barcode helper */}
      {unmatchedCode && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-amber-900 font-semibold">
            الباركود <span className="font-mono font-bold">{unmatchedCode}</span> غير مسجل في المخزن.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateModal(unmatchedCode)}
              className="px-3.5 py-1.5 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer"
            >
              إضافة كصنف جديد بهذا الباركود
            </button>
            <button
              type="button"
              onClick={() => setUnmatchedCode(null)}
              className="p-1 text-amber-700 hover:bg-amber-100 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Feedback */}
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
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">إجمالي الأصناف النشطة</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {stats.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">القيمة الإجمالية للمخزون</div>
          <div className="text-2xl font-bold text-[#0284c7] font-mono tabular-nums mt-1">
            {formatCurrency(stats.totalValue)} <span className="text-xs font-sans">ج.م</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">أصناف وصلت للحد الأدنى</div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {stats.lowCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">أصناف نفد رصيدها</div>
          <div className="text-2xl font-bold text-rose-600 font-mono tabular-nums mt-1">
            {stats.outCount}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الصنف أو الكود أو الباركود..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#0284c7]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">كل التصنيفات</option>
          {INVENTORY_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب حالة المخزون"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'ALL' | 'OK' | 'LOW' | 'OUT')
          }
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-semibold text-slate-800 outline-none focus:border-[#0284c7] cursor-pointer"
        >
          <option value="ALL">كل الحالات</option>
          <option value="OK">متوفر</option>
          <option value="LOW">منخفض</option>
          <option value="OUT">نافد</option>
        </select>

        {/* Barcode Quick Scan Mode */}
        <div className="flex items-center gap-2 border-r border-slate-200 pr-3 text-xs">
          <ScanBarcode className="w-4 h-4 text-emerald-600 shrink-0" />
          <label
            htmlFor="inventory-scan-mode-select"
            className="text-slate-500 font-semibold whitespace-nowrap"
          >
            عند المسح:
          </label>
          <select
            id="inventory-scan-mode-select"
            value={scanMode}
            onChange={(e) =>
              setScanMode(e.target.value as 'SEARCH' | 'IN' | 'OUT')
            }
            className={`px-3 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer transition ${
              scanMode === 'IN'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 focus:border-emerald-600'
                : scanMode === 'OUT'
                ? 'bg-rose-50 border-rose-300 text-rose-800 focus:border-rose-600'
                : 'bg-white border-slate-200 text-slate-800 focus:border-[#0284c7]'
            }`}
          >
            <option value="SEARCH">بحث</option>
            <option value="IN">توريد +1</option>
            <option value="OUT">صرف -1</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">الكود</th>
                <th className="p-3.5 font-bold">اسم الصنف</th>
                <th className="p-3.5 font-bold">التصنيف</th>
                <th className="p-3.5 font-bold">الوحدة</th>
                <th className="p-3.5 font-bold">الرصيد الحالي</th>
                <th className="p-3.5 font-bold">الحد الأدنى</th>
                <th className="p-3.5 font-bold">تكلفة الوحدة</th>
                <th className="p-3.5 font-bold">الصلاحية</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    جاري تحميل الأصناف من قاعدة البيانات...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    لا توجد أصناف مطابقة. يمكنك إضافة أول صنف من زر &quot;إضافة صنف جديد&quot;.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isOut = item.mainStockQty <= 0;
                  const isLow = !isOut && item.mainStockQty <= item.minStockAlert;
                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        highlightedItemId === item.id ? 'bg-emerald-50/70' : ''
                      }`}
                    >
                      <td className="p-3.5 font-mono text-slate-500">
                        <div>{item.sku || '—'}</div>
                        {item.barcode && (
                          <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                            {item.barcode}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{item.name}</div>
                        {item.notes && (
                          <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-600">{item.category}</td>
                      <td className="p-3.5 text-slate-600">{item.unit}</td>
                      <td className="p-3.5 font-mono font-bold text-slate-900 tabular-nums">
                        {item.mainStockQty}
                      </td>
                      <td className="p-3.5 font-mono text-slate-500 tabular-nums">
                        {item.minStockAlert}
                      </td>
                      <td className="p-3.5 font-mono text-slate-700 tabular-nums">
                        {formatCurrency(item.unitCost)} ج.م
                      </td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDate(item.expiryDate)}
                      </td>
                      <td className="p-3.5">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                            نافد
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                            منخفض
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            متوفر
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPrinterSelectedIds([item.id]);
                              setPrinterOpen(true);
                            }}
                            title="طباعة ملصق باركود"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustItem(item);
                              setAdjustDirection('IN');
                              setAdjustQty('1');
                              setAdjustNotes('');
                            }}
                            title="تعديل الرصيد (إضافة / صرف)"
                            className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 cursor-pointer"
                          >
                            <ArrowDownUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="تعديل البيانات"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(item)}
                            title="أرشفة الصنف"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingItem ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد للمخزن'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">اسم الصنف *</label>
                  <input
                    required
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="مثال: سرنجات 5 سم معقمة (علبة 100)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">التصنيف</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {INVENTORY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الوحدة</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    كود الصنف (اختياري - يُولّد تلقائياً)
                  </label>
                  <input
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="MED-001"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الباركود (اختياري)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={form.barcode}
                      onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                      placeholder="امسح أو ولّد باركود"
                      dir="ltr"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, barcode: generateInternalBarcode() }))}
                      title="توليد باركود داخلي تلقائياً"
                      className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                    >
                      <Sparkles className="w-4 h-4 text-amber-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScannerTarget('FORM');
                        setScannerOpen(true);
                      }}
                      title="مسح الباركود بالكاميرا أو القارئ"
                      className="p-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer shrink-0"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {!editingItem && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">الرصيد الافتتاحي</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.mainStockQty}
                      onChange={(e) => setForm({ ...form, mainStockQty: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">حد إعادة الطلب</label>
                  <input
                    type="number"
                    min="0"
                    value={form.minStockAlert}
                    onChange={(e) => setForm({ ...form, minStockAlert: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">تكلفة الوحدة (ج.م)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.unitCost}
                    onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    تاريخ انتهاء الصلاحية (اختياري)
                  </label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">ملاحظات</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'جاري الحفظ...' : editingItem ? 'حفظ التعديلات' : 'إضافة الصنف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Stock Adjust Modal */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">تعديل رصيد: {adjustItem.name}</h2>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 flex items-center justify-between">
              <span>الرصيد الحالي بالمخزن</span>
              <span className="font-mono font-bold text-slate-900">
                {adjustItem.mainStockQty} {adjustItem.unit}
              </span>
            </div>

            <form onSubmit={handleAdjustStock} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustDirection('IN')}
                  className={`py-2 rounded-xl border font-bold cursor-pointer ${
                    adjustDirection === 'IN'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  + إضافة للرصيد
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustDirection('OUT')}
                  className={`py-2 rounded-xl border font-bold cursor-pointer ${
                    adjustDirection === 'OUT'
                      ? 'bg-rose-50 border-rose-400 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  - صرف / خصم
                </button>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">الكمية *</label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">سبب الحركة</label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="مثال: صرف طارئ / إضافة بضاعة مجانية"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'جاري التنفيذ...' : 'اعتماد الحركة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Confirmation Modal */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">تأكيد أرشفة الصنف</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل تريد أرشفة الصنف <span className="font-bold text-slate-900">{archiveTarget.name}</span>؟
              سيتم إخفاؤه من قائمة الأصناف النشطة مع الاحتفاظ بسجل حركاته التاريخية.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleArchiveItem}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'جاري الأرشفة...' : 'تأكيد الأرشفة'}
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
        continuous={scannerTarget === 'PAGE' && scanMode !== 'SEARCH'}
        title={
          scannerTarget === 'FORM'
            ? 'التقاط باركود الصنف'
            : scanMode === 'IN'
            ? 'توريد سريع بالباركود (+1)'
            : scanMode === 'OUT'
            ? 'صرف سريع بالباركود (-1)'
            : 'البحث عن صنف بالباركود'
        }
        subtitle={
          scannerTarget === 'FORM'
            ? 'امسح باركود العبوة لربطه مباشرة بالصنف'
            : 'وجّه قارئ USB/بلوتوث أو استخدم الكاميرا لقراءة الباركود فوراً'
        }
      />

      {/* Thermal Barcode Label Printer Modal */}
      <BarcodeLabelPrinterModal
        open={printerOpen}
        onClose={() => setPrinterOpen(false)}
        items={items}
        initialSelectedIds={printerSelectedIds}
        onAssignMissingBarcodes={handleAssignMissingBarcodes}
      />
    </div>
  );
}
