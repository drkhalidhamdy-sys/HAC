'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  FileText,
  Palette,
  Printer,
  Receipt,
  Settings2,
  X,
} from 'lucide-react';
import {
  DEFAULT_CENTER_PROFILE,
  DEFAULT_PRINT_TEMPLATES,
  type CenterProfileConfig,
  type PrintTemplatesConfig,
} from '@/lib/center-settings';
import PrescriptionA5Sheet, {
  type PrescriptionEmbeddedInvoice,
  type PrescriptionSheetData,
} from './PrescriptionA5Sheet';

export function triggerPrescriptionPrint(
  paperSize: 'A5' | 'A4',
  onBeforePrint: () => void,
  onAfterPrint: () => void
) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  // Inject dynamic @page rule matching exact A5 or A4 portrait size
  const styleId = 'prescription-page-size-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${paperSize} portrait; margin: 0; }`;

  onBeforePrint();
  document.body.classList.add('printing-prescription-sheet');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('printing-prescription-sheet');
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
    window.removeEventListener('afterprint', cleanup);
    onAfterPrint();
  };

  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    // Fallback cleanup in case afterprint does not fire in embedded iframes
    setTimeout(cleanup, 1200);
  }, 100);
}

export default function PrescriptionPrintModal({
  isOpen,
  onClose,
  profile,
  printTemplates,
  currencyCode = 'EGP',
  data,
  availableInvoices = [],
  initialIncludeInvoice,
}: {
  isOpen: boolean;
  onClose: () => void;
  profile?: CenterProfileConfig | null;
  printTemplates?: PrintTemplatesConfig | null;
  currencyCode?: string;
  data: PrescriptionSheetData;
  availableInvoices?: PrescriptionEmbeddedInvoice[];
  initialIncludeInvoice?: boolean;
}) {
  const safeProfile = profile || DEFAULT_CENTER_PROFILE;
  const baseConfig = printTemplates || DEFAULT_PRINT_TEMPLATES;

  const allInvoices = useMemo(() => {
    const list: PrescriptionEmbeddedInvoice[] = [];
    if (data.invoice) list.push(data.invoice);
    for (const inv of availableInvoices) {
      if (!list.some((x) => x.invoiceNumber === inv.invoiceNumber)) {
        list.push(inv);
      }
    }
    return list;
  }, [data.invoice, availableInvoices]);

  const [paperSize, setPaperSize] = useState<'A5' | 'A4'>(
    baseConfig.prescriptionPaperSize || 'A5'
  );
  const [includeInvoice, setIncludeInvoice] = useState<boolean>(
    initialIncludeInvoice !== undefined
      ? initialIncludeInvoice
      : baseConfig.prescriptionIncludeInvoice && allInvoices.length > 0
  );
  const [selectedInvoiceNum, setSelectedInvoiceNum] = useState<string>(
    allInvoices[0]?.invoiceNumber || ''
  );
  const [showInvoiceItems, setShowInvoiceItems] = useState<boolean>(
    baseConfig.prescriptionInvoiceShowItems
  );
  const [showPaidBalance, setShowPaidBalance] = useState<boolean>(
    baseConfig.prescriptionInvoiceShowPaidBalance
  );
  const [showVitals, setShowVitals] = useState<boolean>(
    baseConfig.prescriptionShowVitals
  );
  const [showDiagnosis, setShowDiagnosis] = useState<boolean>(
    baseConfig.prescriptionShowDiagnosis
  );
  const [isPrinting, setIsPrinting] = useState(false);

  // Sync defaults whenever modal opens or settings update
  useEffect(() => {
    if (!isOpen) return;
    setPaperSize(baseConfig.prescriptionPaperSize || 'A5');
    setShowInvoiceItems(baseConfig.prescriptionInvoiceShowItems);
    setShowPaidBalance(baseConfig.prescriptionInvoiceShowPaidBalance);
    setShowVitals(baseConfig.prescriptionShowVitals);
    setShowDiagnosis(baseConfig.prescriptionShowDiagnosis);
    const defaultHasInv = allInvoices.length > 0;
    setIncludeInvoice(
      initialIncludeInvoice !== undefined
        ? initialIncludeInvoice && defaultHasInv
        : baseConfig.prescriptionIncludeInvoice && defaultHasInv
    );
    setSelectedInvoiceNum(allInvoices[0]?.invoiceNumber || '');
  }, [isOpen, baseConfig, allInvoices, initialIncludeInvoice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedInvoice =
    allInvoices.find((i) => i.invoiceNumber === selectedInvoiceNum) ||
    allInvoices[0] ||
    null;

  const effectiveConfig: PrintTemplatesConfig = {
    ...baseConfig,
    prescriptionPaperSize: paperSize,
    prescriptionIncludeInvoice: includeInvoice && Boolean(selectedInvoice),
    prescriptionInvoiceShowItems: showInvoiceItems,
    prescriptionInvoiceShowPaidBalance: showPaidBalance,
    prescriptionShowVitals: showVitals,
    prescriptionShowDiagnosis: showDiagnosis,
  };

  const effectiveData: PrescriptionSheetData = {
    ...data,
    invoice: includeInvoice ? selectedInvoice : null,
  };

  const handlePrint = () => {
    triggerPrescriptionPrint(
      paperSize,
      () => setIsPrinting(true),
      () => setIsPrinting(false)
    );
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 print:hidden"
        dir="rtl"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
          {/* Modal Top Bar */}
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                <Printer className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-slate-900 truncate">
                  معاينة وطباعة الروشتة الطبية ({paperSize})
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  المريض: {data.patientName} — جاهزة للطباعة على مقاس{' '}
                  {paperSize === 'A5' ? 'A5 (148×210 mm)' : 'A4 (210×297 mm)'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black shadow-xs transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                طباعة الروشتة ({paperSize})
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Body: Controls + Live A5 Sheet */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
            {/* Quick Print Options Sidebar */}
            <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-l border-slate-200 p-4 sm:p-5 space-y-5 bg-slate-50/70">
              {/* Paper Size Switch */}
              <div className="space-y-2">
                <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-teal-600" />
                  مقاس الورق
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['A5', 'A4'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPaperSize(sz)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                        paperSize === sz
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {sz === 'A5' ? 'A5 (قياسي للروشتة)' : 'A4 كامل'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Integrated Invoice Section */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-teal-600" />
                    طباعة الفاتورة داخل الروشتة
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeInvoice}
                      disabled={allInvoices.length === 0}
                      onChange={(e) => setIncludeInvoice(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:-translate-x-4 after:content-[''] after:absolute after:top-0.5 after:right-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-600 peer-disabled:opacity-50" />
                  </label>
                </div>

                {allInvoices.length === 0 ? (
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    لا توجد فاتورة مرتبطة بهذا المريض حالياً. عند اختيار خدمات للفوترة أو وجود فاتورة للزيارة ستظهر تلقائياً للطباعة داخل الروشتة.
                  </p>
                ) : (
                  <>
                    {allInvoices.length > 1 && includeInvoice && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          اختر الفاتورة المراد تضمينها
                        </label>
                        <select
                          value={selectedInvoiceNum}
                          onChange={(e) => setSelectedInvoiceNum(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-teal-500"
                        >
                          {allInvoices.map((inv) => (
                            <option key={inv.invoiceNumber} value={inv.invoiceNumber}>
                              #{inv.invoiceNumber} — {inv.totalAmount.toLocaleString('en-US')} {currencyCode}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {includeInvoice && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-100 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                          <input
                            type="checkbox"
                            checked={showInvoiceItems}
                            onChange={(e) => setShowInvoiceItems(e.target.checked)}
                            className="rounded border-slate-300 text-teal-600"
                          />
                          <span>عرض تفاصيل بنود الخدمات</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                          <input
                            type="checkbox"
                            checked={showPaidBalance}
                            onChange={(e) => setShowPaidBalance(e.target.checked)}
                            className="rounded border-slate-300 text-teal-600"
                          />
                          <span>عرض المبلغ المدفوع والمتبقي</span>
                        </label>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Quick Clinical Visibility Toggles */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 text-xs">
                <div className="font-black text-slate-800 flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-teal-600" />
                  خيارات سريعة لهذه النسخة
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={showVitals}
                    onChange={(e) => setShowVitals(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600"
                  />
                  <span>إظهار العلامات الحيوية</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={showDiagnosis}
                    onChange={(e) => setShowDiagnosis(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600"
                  />
                  <span>إظهار التشخيص الطبي</span>
                </label>
              </div>

              {/* Link to Full Designer */}
              <Link
                href="/dashboard/settings/print-templates"
                onClick={onClose}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
              >
                <Palette className="w-3.5 h-3.5 text-teal-600" />
                تخصيص ألوان وتصميم الروشتة من الإعدادات
              </Link>
            </aside>

            {/* Live A5 Sheet Stage */}
            <div className="lg:col-span-8 bg-slate-200/70 p-4 sm:p-6 flex items-start justify-center overflow-y-auto">
              <PrescriptionA5Sheet
                profile={safeProfile}
                config={effectiveConfig}
                currencyCode={currencyCode}
                data={effectiveData}
                mode="preview"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Clean Print Portal */}
      {isPrinting &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="prescription-print-portal">
            <PrescriptionA5Sheet
              profile={safeProfile}
              config={effectiveConfig}
              currencyCode={currencyCode}
              data={effectiveData}
              mode="print"
            />
          </div>,
          document.body
        )}
    </>
  );
}
