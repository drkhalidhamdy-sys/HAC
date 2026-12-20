'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import JsBarcode from 'jsbarcode';
import { Printer, X, Plus, Minus, Sparkles } from 'lucide-react';
import { InventoryItemRecord, formatCurrency, formatUtcDate } from '@/lib/inventory-types';

export interface LabelSizePreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  isA4?: boolean;
}

export const LABEL_SIZE_PRESETS: LabelSizePreset[] = [
  { id: '50x25', label: '50 × 25 مم (حراري قياسي)', widthMm: 50, heightMm: 25 },
  { id: '40x30', label: '40 × 30 مم (حراري متوسط)', widthMm: 40, heightMm: 30 },
  { id: '38x25', label: '38 × 25 مم (حراري صغير)', widthMm: 38, heightMm: 25 },
  { id: '58x40', label: '58 × 40 مم (حراري كبير)', widthMm: 58, heightMm: 40 },
  { id: 'a4', label: 'ورق A4 (ملصقات متعددة)', widthMm: 63, heightMm: 34, isA4: true },
];

function BarcodeSvg({
  value,
  height = 30,
  fontSize = 10,
}: {
  value: string;
  height?: number;
  fontSize?: number;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      const clean = value.replace(/[^\x20-\x7E]/g, '').trim() || '00000000';
      JsBarcode(svgRef.current, clean, {
        format: 'CODE128',
        lineColor: '#000000',
        background: '#ffffff',
        width: 1.4,
        height,
        displayValue: true,
        fontSize,
        font: 'monospace',
        margin: 2,
        textMargin: 1,
      });
    } catch {
      // Fallback if value contains unsupported characters
    }
  }, [value, height, fontSize]);

  return <svg ref={svgRef} className="max-w-full h-auto mx-auto block" />;
}

interface BarcodeLabelPrinterModalProps {
  open: boolean;
  onClose: () => void;
  items: InventoryItemRecord[];
  initialSelectedIds?: string[];
  onAssignMissingBarcodes?: (updates: { id: string; barcode: string }[]) => Promise<void>;
}

export default function BarcodeLabelPrinterModal({
  open,
  onClose,
  items,
  initialSelectedIds,
  onAssignMissingBarcodes,
}: BarcodeLabelPrinterModalProps) {
  const [presetId, setPresetId] = useState<string>('50x25');
  const [clinicTitle, setClinicTitle] = useState('المخزن الطبي');
  const [showPrice, setShowPrice] = useState(true);
  const [showExpiry, setShowExpiry] = useState(true);
  const [showSku, setShowSku] = useState(false);
  const [copiesMap, setCopiesMap] = useState<Record<string, number>>({});
  const [mounted, setMounted] = useState(false);
  const [savingBarcodes, setSavingBarcodes] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const next: Record<string, number> = {};
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      for (const id of initialSelectedIds) {
        next[id] = 1;
      }
    } else if (items.length > 0) {
      for (const item of items.slice(0, 10)) {
        next[item.id] = 1;
      }
    }
    setCopiesMap(next);
  }, [open, initialSelectedIds, items]);

  const preset = useMemo(
    () => LABEL_SIZE_PRESETS.find((p) => p.id === presetId) || LABEL_SIZE_PRESETS[0],
    [presetId]
  );

  const selectedList = useMemo(() => {
    return items
      .filter((it) => (copiesMap[it.id] || 0) > 0)
      .map((it) => ({
        item: it,
        copies: copiesMap[it.id] || 0,
        code: (it.barcode || it.sku || it.id.slice(0, 10)).trim(),
      }));
  }, [items, copiesMap]);

  const flatLabels = useMemo(() => {
    const out: { key: string; item: InventoryItemRecord; code: string }[] = [];
    for (const entry of selectedList) {
      for (let i = 0; i < entry.copies; i++) {
        out.push({
          key: `${entry.item.id}-${i}`,
          item: entry.item,
          code: entry.code,
        });
      }
    }
    return out;
  }, [selectedList]);

  const missingBarcodeItems = useMemo(
    () => selectedList.filter((x) => !x.item.barcode).map((x) => x.item),
    [selectedList]
  );

  const handleSaveMissingBarcodes = async () => {
    if (!onAssignMissingBarcodes || missingBarcodeItems.length === 0) return;
    setSavingBarcodes(true);
    try {
      const updates = missingBarcodeItems.map((it, idx) => {
        const base = `200${String(Date.now() + idx).slice(-9)}`.slice(0, 12);
        let sum = 0;
        for (let i = 0; i < 12; i++) {
          sum += i % 2 === 0 ? Number(base[i]) : Number(base[i]) * 3;
        }
        const check = (10 - (sum % 10)) % 10;
        return { id: it.id, barcode: `${base}${check}` };
      });
      await onAssignMissingBarcodes(updates);
    } finally {
      setSavingBarcodes(false);
    }
  };

  const handlePrint = () => {
    if (flatLabels.length === 0 || typeof window === 'undefined') return;

    const styleEl = document.createElement('style');
    styleEl.id = 'barcode-dynamic-page-style';
    styleEl.textContent = preset.isA4
      ? `@media print { @page { size: A4 portrait; margin: 8mm; } }`
      : `@media print { @page { size: ${preset.widthMm}mm ${preset.heightMm}mm; margin: 0; } }`;
    document.head.appendChild(styleEl);
    document.body.classList.add('printing-barcode-labels');

    const cleanup = () => {
      document.body.classList.remove('printing-barcode-labels');
      const existing = document.getElementById('barcode-dynamic-page-style');
      if (existing) existing.remove();
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      // Fallback cleanup in case afterprint doesn't fire in some browsers
      setTimeout(cleanup, 1500);
    }, 100);
  };

  if (!open) return null;

  const setCopies = (id: string, nextVal: number) => {
    setCopiesMap((prev) => ({ ...prev, [id]: Math.max(0, Math.min(200, nextVal)) }));
  };

  const printPortal =
    mounted && flatLabels.length > 0
      ? createPortal(
          <div id="barcode-print-portal" dir="rtl">
            <div
              className={
                preset.isA4
                  ? 'grid grid-cols-3 gap-2'
                  : 'flex flex-col items-start'
              }
            >
              {flatLabels.map(({ key, item, code }) => (
                <div
                  key={key}
                  className="bg-white text-black flex flex-col justify-between items-center text-center overflow-hidden"
                  style={{
                    width: `${preset.widthMm}mm`,
                    height: `${preset.heightMm}mm`,
                    padding: '1.5mm 2mm',
                    boxSizing: 'border-box',
                    pageBreakAfter: preset.isA4 ? 'auto' : 'always',
                    breakInside: 'avoid',
                    border: preset.isA4 ? '0.2mm dashed #cbd5e1' : 'none',
                  }}
                >
                  {clinicTitle && (
                    <div
                      style={{
                        fontSize: '7pt',
                        fontWeight: 700,
                        lineHeight: 1.1,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {clinicTitle}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '7.5pt',
                      fontWeight: 700,
                      lineHeight: 1.15,
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.name}
                  </div>
                  <div style={{ width: '100%' }}>
                    <BarcodeSvg
                      value={code}
                      height={preset.heightMm <= 25 ? 24 : 32}
                      fontSize={9}
                    />
                  </div>
                  {(showPrice || showExpiry || showSku) && (
                    <div
                      style={{
                        fontSize: '6.5pt',
                        display: 'flex',
                        justifyContent: 'space-between',
                        width: '100%',
                        gap: '2mm',
                      }}
                    >
                      {showPrice && (
                        <span>{formatCurrency(item.unitCost)} ج.م</span>
                      )}
                      {showSku && item.sku && <span>{item.sku}</span>}
                      {showExpiry && item.expiryDate && (
                        <span>EXP: {formatUtcDate(item.expiryDate)}</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Printer className="w-5 h-5 text-emerald-600" />
                طابعة ملصقات الباركود للمخزن
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                جاهز للطباعة على طابعات الباركود الحرارية (Xprinter / Zebra / TSC) أو ورق A4
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Settings & Item Selection */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    مقاس ملصق الطابعة
                  </label>
                  <select
                    value={presetId}
                    onChange={(e) => setPresetId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-emerald-500"
                  >
                    {LABEL_SIZE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    عنوان أعلى الملصق (اختياري)
                  </label>
                  <input
                    type="text"
                    value={clinicTitle}
                    onChange={(e) => setClinicTitle(e.target.value)}
                    placeholder="اسم المركز أو المخزن"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPrice}
                    onChange={(e) => setShowPrice(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  إظهار التكلفة
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showExpiry}
                    onChange={(e) => setShowExpiry(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  إظهار الصلاحية
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSku}
                    onChange={(e) => setShowSku(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  إظهار كود الصنف
                </label>
              </div>

              {missingBarcodeItems.length > 0 && onAssignMissingBarcodes && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-amber-800">
                    يوجد {missingBarcodeItems.length} صنف محدد بدون باركود محفوظ (يُستخدم الكود مؤقتاً)
                  </span>
                  <button
                    type="button"
                    disabled={savingBarcodes}
                    onClick={handleSaveMissingBarcodes}
                    className="inline-flex items-center gap-1 font-bold text-amber-900 hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {savingBarcodes ? 'جاري التوليد...' : 'توليد وحفظ باركود رسمي لهم'}
                  </button>
                </div>
              )}

              {/* Items + Copy Count */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>الأصناف وعدد الملصقات</span>
                  <span className="font-mono">
                    الإجمالي: {flatLabels.length} ملصق
                  </span>
                </div>
                <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100">
                  {items.map((item) => {
                    const count = copiesMap[item.id] || 0;
                    const displayCode = item.barcode || item.sku || item.id.slice(0, 10);
                    return (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">{item.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {displayCode} · الرصيد: {item.mainStockQty}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setCopies(item.id, count - 1)}
                            className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min="0"
                            max="200"
                            value={count}
                            onChange={(e) => setCopies(item.id, Number(e.target.value) || 0)}
                            className="w-14 text-center py-1 rounded-lg border border-slate-200 font-mono font-bold text-xs outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setCopies(item.id, count + 1)}
                            className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Preview */}
            <div className="lg:col-span-5 bg-slate-50 rounded-2xl border border-slate-200/80 p-4 flex flex-col">
              <div className="text-xs font-bold text-slate-700 mb-3 flex items-center justify-between">
                <span>معاينة الملصق الحراري</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {preset.widthMm}×{preset.heightMm}mm
                </span>
              </div>

              {selectedList.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400 text-center py-12">
                  حدد عدداً أكبر من 0 لأي صنف لمعاينة وطباعة الباركود
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto space-y-3 flex flex-col items-center">
                  {selectedList.slice(0, 4).map(({ item, code, copies }) => (
                    <div
                      key={item.id}
                      className="bg-white border border-slate-300 rounded-lg shadow-2xs p-2.5 w-full max-w-[260px] text-center space-y-1"
                    >
                      {clinicTitle && (
                        <div className="text-[10px] font-bold text-slate-600 truncate">
                          {clinicTitle}
                        </div>
                      )}
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {item.name}
                      </div>
                      <BarcodeSvg value={code} height={36} fontSize={11} />
                      {(showPrice || showExpiry || showSku) && (
                        <div className="flex items-center justify-between text-[10px] text-slate-600 pt-0.5 font-mono">
                          {showPrice && <span>{formatCurrency(item.unitCost)} ج.م</span>}
                          {showSku && item.sku && <span>{item.sku}</span>}
                          {showExpiry && item.expiryDate && (
                            <span>EXP: {formatUtcDate(item.expiryDate)}</span>
                          )}
                        </div>
                      )}
                      <div className="text-[10px] text-emerald-700 font-semibold pt-1 border-t border-slate-100">
                        عدد النسخ: {copies}
                      </div>
                    </div>
                  ))}
                  {selectedList.length > 4 && (
                    <div className="text-[11px] text-slate-400">
                      + {selectedList.length - 4} أصناف أخرى جاهزة للطباعة
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
            <div className="text-xs text-slate-500">
              عند ظهور نافذة الطباعة اختر طابعة الباركود الحرارية وتأكد أن الهوامش «بلا هوامش / None»
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={flatLabels.length === 0}
                onClick={handlePrint}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                طباعة ({flatLabels.length} ملصق)
              </button>
            </div>
          </div>
        </div>
      </div>

      {printPortal}
    </>
  );
}
