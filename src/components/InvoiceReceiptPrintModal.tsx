'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FileText, Printer, Receipt, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import type { UnifiedCenterSettings } from '@/lib/center-settings';

export interface IssuedInvoiceReceiptItem {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  totalPrice: number;
}

export interface IssuedInvoiceReceiptData {
  invoiceId: string;
  invoiceNumber: string;
  receiptNumber?: string | null;
  issuedAt: string;
  status: string;
  patientName: string;
  patientFileNumber?: string | null;
  patientPhone?: string | null;
  doctorName?: string | null;
  specialty?: string | null;
  nurseName?: string | null;
  cashierName?: string | null;
  safeName?: string | null;
  paymentMethodName?: string | null;
  items: IssuedInvoiceReceiptItem[];
  subtotal: number;
  discount: number;
  tax: number;
  totalAmount: number;
  paidAmount: number;
  notes?: string | null;
}

export type ReceiptPrintLayout = 'THERMAL_80' | 'THERMAL_58' | 'A4';

const PAGE_STYLE_ID = 'receipt-dynamic-page-style';

function formatMoney(amount: number) {
  return Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateTime(value?: string | null) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} — ${hh}:${mm}`;
}

function formatDoctorDisplay(raw?: string | null) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/^د\.?\s|^د\//.test(clean)) return clean;
  return `د. ${clean}`;
}

function getStatusLabel(status: string) {
  switch ((status || '').toUpperCase()) {
    case 'PAID':
      return { label: 'مدفوعة بالكامل', cls: 'bg-emerald-100 text-emerald-700' };
    case 'PARTIAL':
      return { label: 'مدفوعة جزئياً', cls: 'bg-amber-100 text-amber-700' };
    case 'DEFERRED':
      return { label: 'مؤجلة / آجل', cls: 'bg-indigo-100 text-indigo-700' };
    case 'REFUNDED':
      return { label: 'مرتجع', cls: 'bg-rose-100 text-rose-700' };
    case 'CANCELLED':
      return { label: 'ملغاة', cls: 'bg-slate-100 text-slate-500' };
    default:
      return { label: 'صادرة / غير مدفوعة', cls: 'bg-sky-100 text-sky-700' };
  }
}

function getPageCssForLayout(layout: ReceiptPrintLayout): string {
  if (layout === 'THERMAL_58') {
    return `
      @media print {
        @page {
          size: 58mm auto;
          margin: 0 !important;
        }
        body.printing-invoice-sheet #invoice-print-portal {
          width: 58mm !important;
          max-width: 58mm !important;
          margin: 0 !important;
          padding: 2mm !important;
          color: #000000 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      }
    `;
  }
  if (layout === 'THERMAL_80') {
    return `
      @media print {
        @page {
          size: 80mm auto;
          margin: 0 !important;
        }
        body.printing-invoice-sheet #invoice-print-portal {
          width: 80mm !important;
          max-width: 80mm !important;
          margin: 0 !important;
          padding: 3mm !important;
          color: #000000 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      }
    `;
  }
  return `
    @media print {
      @page {
        size: A4 portrait;
        margin: 10mm;
      }
      body.printing-invoice-sheet #invoice-print-portal {
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    }
  `;
}

function ReceiptSheetContent({
  receipt,
  settings,
  layout,
}: {
  receipt: IssuedInvoiceReceiptData;
  settings: UnifiedCenterSettings | null;
  layout: ReceiptPrintLayout;
}) {
  const isThermal80 = layout === 'THERMAL_80';
  const isThermal58 = layout === 'THERMAL_58';
  const isThermal = isThermal80 || isThermal58;

  const profile = settings?.profile;
  const tpl = settings?.printTemplates;
  const currency = settings?.numbering?.currency || 'EGP';
  const centerName = profile?.centerName || 'المركز الطبي المتكامل';
  const showLogo = tpl?.showLogo !== false && Boolean(profile?.logoUrl);
  const showAddressPhone = tpl?.showAddressPhone !== false;
  const showTaxNumber = Boolean(tpl?.showTaxNumber && profile?.taxNumber);
  const showDoctorName = tpl?.showDoctorName !== false;
  const showPatientFileNumber = tpl?.showPatientFileNumber !== false;

  const remaining = Math.max(
    0,
    Math.round((Number(receipt.totalAmount || 0) - Number(receipt.paidAmount || 0)) * 100) / 100
  );
  const statusInfo = getStatusLabel(receipt.status);
  const doctorDisplay = formatDoctorDisplay(receipt.doctorName);
  const footerNote =
    tpl?.receiptFooterNote ||
    tpl?.invoiceFooterNote ||
    'شكراً لزيارتكم — هذا الإيصال صادر آلياً من نظام المركز.';

  const addressLine = [profile?.city, profile?.address, profile?.phone]
    .filter(Boolean)
    .join(' • ');

  if (isThermal) {
    return (
      <div
        dir="rtl"
        className={`bg-white text-slate-900 border border-slate-300 rounded-xl mx-auto w-full print:border-0 print:rounded-none print:shadow-none print:text-black print:w-full print:max-w-none print:p-0 ${
          isThermal58
            ? 'max-w-[235px] p-3 text-[10px] space-y-2'
            : 'max-w-[315px] p-4 text-xs space-y-2.5'
        }`}
      >
        <div className="text-center border-b border-dashed border-slate-400 pb-2 space-y-1">
          {showLogo && profile?.logoUrl && (
            <img
              src={profile.logoUrl}
              alt={centerName}
              className={`${isThermal58 ? 'h-8' : 'h-10'} mx-auto object-contain mb-1`}
            />
          )}
          <div className={`font-black text-slate-900 print:text-black ${isThermal58 ? 'text-xs' : 'text-sm'}`}>
            {centerName}
          </div>
          {showAddressPhone && addressLine && (
            <div className={`${isThermal58 ? 'text-[9px]' : 'text-[10px]'} text-slate-600 print:text-black`}>
              {addressLine}
            </div>
          )}
          {showTaxNumber && (
            <div className={`${isThermal58 ? 'text-[9px]' : 'text-[10px]'} text-slate-600 print:text-black`}>
              الرقم الضريبي: {profile?.taxNumber}
            </div>
          )}
          <div className={`${isThermal58 ? 'text-[10px]' : 'text-[11px]'} font-bold text-[#0284c7] print:text-black pt-0.5`}>
            {receipt.paidAmount > 0 ? 'إيصال سداد وفاتورة خدمات' : 'فاتورة خدمات طبية'}
          </div>
        </div>

        <div className={`space-y-1 ${isThermal58 ? 'text-[10px]' : 'text-[11px]'} text-slate-800 print:text-black`}>
          <div className="flex justify-between gap-1.5">
            <span className="text-slate-500 print:text-black">رقم الفاتورة:</span>
            <span className="font-mono font-bold text-slate-900 print:text-black" dir="ltr">
              {receipt.invoiceNumber}
            </span>
          </div>
          {receipt.receiptNumber && (
            <div className="flex justify-between gap-1.5">
              <span className="text-slate-500 print:text-black">رقم الإيصال:</span>
              <span className="font-mono font-bold text-slate-900 print:text-black" dir="ltr">
                {receipt.receiptNumber}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-1.5">
            <span className="text-slate-500 print:text-black">التاريخ:</span>
            <span className="font-mono text-slate-900 print:text-black" dir="ltr">
              {formatDateTime(receipt.issuedAt)}
            </span>
          </div>
          <div className="flex justify-between gap-1.5">
            <span className="text-slate-500 print:text-black">المريض:</span>
            <span className="font-bold text-slate-900 print:text-black text-left">
              {receipt.patientName}
            </span>
          </div>
          {showPatientFileNumber && receipt.patientFileNumber && (
            <div className="flex justify-between gap-1.5">
              <span className="text-slate-500 print:text-black">رقم الملف:</span>
              <span className="font-mono text-slate-900 print:text-black" dir="ltr">
                {receipt.patientFileNumber}
              </span>
            </div>
          )}
          {showDoctorName && doctorDisplay && (
            <div className="flex justify-between gap-1.5">
              <span className="text-slate-500 print:text-black">الطبيب:</span>
              <span className="font-semibold text-slate-900 print:text-black text-left">
                {doctorDisplay}
                {receipt.specialty ? ` (${receipt.specialty})` : ''}
              </span>
            </div>
          )}
          {receipt.safeName && receipt.paidAmount > 0 && (
            <div className="flex justify-between gap-1.5">
              <span className="text-slate-500 print:text-black">الخزينة:</span>
              <span className="font-semibold text-slate-900 print:text-black">
                {receipt.safeName}
              </span>
            </div>
          )}
          {receipt.cashierName && (
            <div className="flex justify-between gap-1.5">
              <span className="text-slate-500 print:text-black">الموظف:</span>
              <span className="font-semibold text-slate-900 print:text-black text-left">
                {receipt.cashierName}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-1.5">
            <span className="text-slate-500 print:text-black">الحالة:</span>
            <span className="font-bold text-slate-900 print:text-black">{statusInfo.label}</span>
          </div>
        </div>

        <div className="border-y border-dashed border-slate-400 py-1.5 space-y-1">
          <div className={`flex justify-between font-bold text-slate-600 print:text-black pb-0.5 ${isThermal58 ? 'text-[9px]' : 'text-[10px]'}`}>
            <span>الخدمة / البند</span>
            <span>الإجمالي</span>
          </div>
          {receipt.items.map((item, idx) => (
            <div
              key={`${item.id}-${idx}`}
              className={`flex justify-between gap-1.5 ${isThermal58 ? 'text-[10px]' : 'text-[11px]'}`}
            >
              <div className="text-slate-900 print:text-black font-semibold">
                {item.name}
                {item.qty > 1 && (
                  <span className="text-slate-600 print:text-black font-normal mr-1">
                    (×{item.qty})
                  </span>
                )}
              </div>
              <div className="font-mono font-bold text-slate-900 print:text-black shrink-0" dir="ltr">
                {formatMoney(item.totalPrice)} {currency}
              </div>
            </div>
          ))}
        </div>

        <div className={`space-y-1 ${isThermal58 ? 'text-[10px]' : 'text-[11px]'}`}>
          {(receipt.discount > 0 || receipt.tax > 0) && (
            <div className="flex justify-between text-slate-700 print:text-black">
              <span>الإجمالي الفرعي:</span>
              <span className="font-mono" dir="ltr">
                {formatMoney(receipt.subtotal)} {currency}
              </span>
            </div>
          )}
          {receipt.discount > 0 && (
            <div className="flex justify-between text-rose-600 print:text-black">
              <span>الخصم:</span>
              <span className="font-mono" dir="ltr">
                -{formatMoney(receipt.discount)} {currency}
              </span>
            </div>
          )}
          {receipt.tax > 0 && (
            <div className="flex justify-between text-slate-700 print:text-black">
              <span>الضريبة:</span>
              <span className="font-mono" dir="ltr">
                {formatMoney(receipt.tax)} {currency}
              </span>
            </div>
          )}
          <div className={`flex justify-between font-black text-slate-900 print:text-black border-t border-slate-300 pt-1 ${isThermal58 ? 'text-[11px]' : 'text-xs'}`}>
            <span>الإجمالي المستحق:</span>
            <span className="font-mono" dir="ltr">
              {formatMoney(receipt.totalAmount)} {currency}
            </span>
          </div>
          <div className="flex justify-between font-bold text-emerald-700 print:text-black">
            <span>المدفوع:</span>
            <span className="font-mono" dir="ltr">
              {formatMoney(receipt.paidAmount)} {currency}
            </span>
          </div>
          {remaining > 0 && (
            <div className="flex justify-between font-bold text-amber-700 print:text-black">
              <span>المتبقي:</span>
              <span className="font-mono" dir="ltr">
                {formatMoney(remaining)} {currency}
              </span>
            </div>
          )}
        </div>

        {footerNote && (
          <div className={`text-center text-slate-600 print:text-black border-t border-dashed border-slate-400 pt-2 ${isThermal58 ? 'text-[9px]' : 'text-[10px]'}`}>
            {footerNote}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="bg-white text-slate-900 border border-slate-200 rounded-2xl p-6 w-full max-w-2xl mx-auto space-y-5 print:border-0 print:rounded-none print:shadow-none print:p-6"
    >
      <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          {showLogo && profile?.logoUrl && (
            <img
              src={profile.logoUrl}
              alt={centerName}
              className="h-12 w-12 object-contain"
            />
          )}
          <div>
            <h2 className="text-lg font-black text-slate-900">{centerName}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {receipt.paidAmount > 0 ? 'إيصال سداد / فاتورة خدمات طبية' : 'فاتورة خدمات طبية'}
            </p>
            {showAddressPhone && addressLine && (
              <p className="text-[11px] text-slate-500 mt-0.5">{addressLine}</p>
            )}
            {showTaxNumber && (
              <p className="text-[11px] text-slate-500">
                الرقم الضريبي: {profile?.taxNumber}
              </p>
            )}
          </div>
        </div>
        <div className="text-left font-mono shrink-0">
          <div className="text-base font-black text-slate-900" dir="ltr">
            {receipt.invoiceNumber}
          </div>
          {receipt.receiptNumber && (
            <div className="text-xs font-bold text-[#0284c7]" dir="ltr">
              إيصال: {receipt.receiptNumber}
            </div>
          )}
          <div className="text-[11px] text-slate-500 mt-0.5" dir="ltr">
            {formatDateTime(receipt.issuedAt)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
        <div>
          <span className="text-slate-500">المريض: </span>
          <strong className="text-slate-900">{receipt.patientName}</strong>
        </div>
        {showPatientFileNumber && receipt.patientFileNumber && (
          <div>
            <span className="text-slate-500">رقم الملف: </span>
            <strong className="font-mono text-slate-900" dir="ltr">
              {receipt.patientFileNumber}
            </strong>
          </div>
        )}
        {showDoctorName && doctorDisplay && (
          <div>
            <span className="text-slate-500">الطبيب: </span>
            <strong className="text-slate-900">
              {doctorDisplay}
              {receipt.specialty ? ` — ${receipt.specialty}` : ''}
            </strong>
          </div>
        )}
        <div>
          <span className="text-slate-500">حالة السداد: </span>
          <strong className="text-slate-900">{statusInfo.label}</strong>
        </div>
        {receipt.safeName && receipt.paidAmount > 0 && (
          <div>
            <span className="text-slate-500">خزينة التحصيل: </span>
            <strong className="text-slate-900">{receipt.safeName}</strong>
          </div>
        )}
        {receipt.patientPhone && (
          <div>
            <span className="text-slate-500">الهاتف: </span>
            <strong className="font-mono text-slate-900" dir="ltr">
              {receipt.patientPhone}
            </strong>
          </div>
        )}
        {receipt.cashierName && (
          <div>
            <span className="text-slate-500">الموظف / الإمضاء: </span>
            <strong className="text-slate-900">{receipt.cashierName}</strong>
          </div>
        )}
      </div>

      <table className="w-full text-right text-xs border border-slate-200">
        <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
          <tr>
            <th className="p-2.5">الخدمة / البند</th>
            <th className="p-2.5 text-center">الكمية</th>
            <th className="p-2.5 text-left">سعر الوحدة</th>
            <th className="p-2.5 text-left">الإجمالي</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {receipt.items.map((item, idx) => (
            <tr key={`${item.id}-${idx}`}>
              <td className="p-2.5 font-semibold text-slate-900">{item.name}</td>
              <td className="p-2.5 text-center font-mono">{item.qty}</td>
              <td className="p-2.5 text-left font-mono" dir="ltr">
                {formatMoney(item.unitPrice)} {currency}
              </td>
              <td className="p-2.5 text-left font-mono font-bold" dir="ltr">
                {formatMoney(item.totalPrice)} {currency}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs max-w-xs mr-auto">
        <div className="flex justify-between">
          <span className="text-slate-600">الإجمالي الفرعي:</span>
          <span className="font-mono" dir="ltr">
            {formatMoney(receipt.subtotal)} {currency}
          </span>
        </div>
        {receipt.discount > 0 && (
          <div className="flex justify-between text-rose-600">
            <span>الخصم:</span>
            <span className="font-mono" dir="ltr">
              -{formatMoney(receipt.discount)} {currency}
            </span>
          </div>
        )}
        {receipt.tax > 0 && (
          <div className="flex justify-between text-slate-600">
            <span>الضريبة:</span>
            <span className="font-mono" dir="ltr">
              {formatMoney(receipt.tax)} {currency}
            </span>
          </div>
        )}
        <div className="flex justify-between text-sm font-black border-t border-slate-300 pt-2 text-slate-900">
          <span>الإجمالي المستحق:</span>
          <span className="font-mono" dir="ltr">
            {formatMoney(receipt.totalAmount)} {currency}
          </span>
        </div>
        <div className="flex justify-between font-bold text-emerald-700">
          <span>المدفوع:</span>
          <span className="font-mono" dir="ltr">
            {formatMoney(receipt.paidAmount)} {currency}
          </span>
        </div>
        {remaining > 0 && (
          <div className="flex justify-between font-bold text-amber-700">
            <span>المتبقي:</span>
            <span className="font-mono" dir="ltr">
              {formatMoney(remaining)} {currency}
            </span>
          </div>
        )}
      </div>

      {footerNote && (
        <div className="text-center text-[11px] text-slate-500 border-t border-dashed border-slate-200 pt-3">
          {footerNote}
        </div>
      )}
    </div>
  );
}

export default function InvoiceReceiptPrintModal({
  receipt,
  mode = 'issued',
  onClose,
}: {
  receipt: IssuedInvoiceReceiptData;
  mode?: 'issued' | 'reprint';
  onClose: () => void;
}) {
  const [centerSettings, setCenterSettings] = useState<UnifiedCenterSettings | null>(null);
  const [layout, setLayout] = useState<ReceiptPrintLayout>('THERMAL_80');
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/settings/center', { headers, cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.settings) {
          const s = json.settings as UnifiedCenterSettings;
          setCenterSettings(s);
          const fmt = s.printTemplates?.defaultInvoiceFormat;
          if (fmt === 'THERMAL_58') {
            setLayout('THERMAL_58');
          } else if (fmt === 'A4' || fmt === 'A5') {
            setLayout('A4');
          } else {
            setLayout('THERMAL_80');
          }
        }
      } catch {
        // fallback cleanly to THERMAL_80
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPrinting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isPrinting]);

  const handlePrint = () => {
    setIsPrinting(true);
    document.body.classList.add('printing-invoice-sheet');

    // Inject exact @page physical roll width for 80mm / 58mm thermal printers or A4
    let styleEl = document.getElementById(PAGE_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = PAGE_STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = getPageCssForLayout(layout);

    const cleanup = () => {
      document.body.classList.remove('printing-invoice-sheet');
      const existing = document.getElementById(PAGE_STYLE_ID);
      if (existing) existing.remove();
      setIsPrinting(false);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 600);
    }, 100);
  };

  const printButtonLabel =
    layout === 'THERMAL_80'
      ? 'طباعة الإيصال (حراري 80mm)'
      : layout === 'THERMAL_58'
      ? 'طباعة الإيصال (حراري 58mm)'
      : 'طباعة الفاتورة (A4)';

  return (
    <>
      <div
        className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto print:hidden"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl my-auto overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
          dir="rtl"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-100 bg-emerald-50/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                {mode === 'issued' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Printer className="w-5 h-5" />
                )}
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  {mode === 'issued'
                    ? 'تم إصدار الفاتورة بنجاح — طباعة الإيصال'
                    : 'معاينة وطباعة الإيصال / الفاتورة'}
                </h2>
                <p className="text-[11px] text-slate-600">
                  رقم الفاتورة:{' '}
                  <span className="font-mono font-bold text-slate-900" dir="ltr">
                    {receipt.invoiceNumber}
                  </span>
                  {receipt.receiptNumber ? (
                    <>
                      {' · '}إيصال:{' '}
                      <span className="font-mono font-bold text-[#0284c7]" dir="ltr">
                        {receipt.receiptNumber}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-full text-slate-400 hover:bg-white hover:text-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Paper Size Selector (Thermal 80mm / Thermal 58mm / A4) */}
          <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-600">مقاس الطباعة:</span>
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-0.5 gap-1">
              <button
                type="button"
                onClick={() => setLayout('THERMAL_80')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                  layout === 'THERMAL_80'
                    ? 'bg-[#dff0fc] text-[#0369a1]'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                حراري 80mm
              </button>
              <button
                type="button"
                onClick={() => setLayout('THERMAL_58')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                  layout === 'THERMAL_58'
                    ? 'bg-[#dff0fc] text-[#0369a1]'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                حراري 58mm
              </button>
              <button
                type="button"
                onClick={() => setLayout('A4')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                  layout === 'A4'
                    ? 'bg-[#dff0fc] text-[#0369a1]'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                ورق A4
              </button>
            </div>
          </div>

          {/* Live Receipt Preview */}
          <div className="p-4 sm:p-5 bg-slate-100/80 max-h-[60vh] overflow-y-auto">
            <ReceiptSheetContent
              receipt={receipt}
              settings={centerSettings}
              layout={layout}
            />
          </div>

          {/* Footer Actions */}
          <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {printButtonLabel}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Clean Print Portal */}
      {isPrinting &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="invoice-print-portal" className="bg-white text-slate-900" dir="rtl">
            <ReceiptSheetContent
              receipt={receipt}
              settings={centerSettings}
              layout={layout}
            />
          </div>,
          document.body
        )}
    </>
  );
}
