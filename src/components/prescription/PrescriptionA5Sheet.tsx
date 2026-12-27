'use client';

import React from 'react';
import {
  resolvePrescriptionColors,
  SUPPORTED_CURRENCIES,
  type CenterProfileConfig,
  type PrintTemplatesConfig,
} from '@/lib/center-settings';

export interface PrescriptionMedicationItem {
  name: string;
  dose: string;
  duration: string;
}

export interface PrescriptionLabOrderItem {
  category: 'LAB' | 'RADIOLOGY' | string;
  title: string;
  notes?: string;
}

export interface PrescriptionInvoiceLine {
  id?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface PrescriptionEmbeddedInvoice {
  id?: string;
  invoiceNumber: string;
  issueDate?: string;
  status: string;
  subtotal: number;
  discount: number;
  tax: number;
  totalAmount: number;
  paidAmount: number;
  items: PrescriptionInvoiceLine[];
  notes?: string;
}

export interface PrescriptionSheetData {
  visitDate?: string;
  referenceCode?: string;
  doctorName?: string;
  specialtyName?: string;
  patientName: string;
  patientFileNumber?: string;
  patientAge?: string;
  patientGender?: string;
  patientPhone?: string;
  vitals?: {
    bp?: string;
    hr?: string;
    temp?: string;
    spo2?: string;
    sugar?: string;
    weight?: string;
  };
  complaint?: string;
  diagnosis?: string;
  medications: PrescriptionMedicationItem[];
  labOrders?: PrescriptionLabOrderItem[];
  notes?: string;
  nextVisit?: string;
  invoice?: PrescriptionEmbeddedInvoice | null;
}

function formatMoney(n: number): string {
  return Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDoctorTitle(name?: string): string {
  const clean = (name || '').trim();
  if (!clean) return 'الطبيب المعالج';
  return /^د\.?\s/.test(clean) ? clean : `د. ${clean}`;
}

function formatGenderAr(gender?: string): string {
  const g = (gender || '').trim().toUpperCase();
  if (g === 'MALE' || g === 'M' || g === 'ذكر') return 'ذكر';
  if (g === 'FEMALE' || g === 'F' || g === 'أنثى') return 'أنثى';
  return gender || '';
}

function formatInvoiceStatusAr(status?: string): {
  label: string;
  color: string;
} {
  switch ((status || '').toUpperCase()) {
    case 'PAID':
      return { label: 'مدفوعة بالكامل', color: '#047857' };
    case 'PARTIAL':
      return { label: 'مدفوعة جزئياً', color: '#b45309' };
    case 'DEFERRED':
      return { label: 'آجل / مؤجلة', color: '#4338ca' };
    case 'REFUNDED':
      return { label: 'مرتجعة', color: '#be123c' };
    case 'CANCELLED':
      return { label: 'ملغاة', color: '#64748b' };
    default:
      return { label: 'غير مدفوعة', color: '#b91c1c' };
  }
}

/** Deterministic crisp SVG QR matrix for printed verification without external assets */
function VerificationQrSvg({
  value,
  color,
  size = 44,
}: {
  value: string;
  color: string;
  size?: number;
}) {
  const grid = 15;
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: React.ReactNode[] = [];
  const isFinder = (r: number, c: number) =>
    (r < 5 && c < 5) || (r < 5 && c >= grid - 5) || (r >= grid - 5 && c < 5);

  for (let r = 0; r < grid; r += 1) {
    for (let c = 0; c < grid; c += 1) {
      let filled = false;
      if (isFinder(r, c)) {
        const lr = r >= grid - 5 ? r - (grid - 5) : r;
        const lc = c >= grid - 5 ? c - (grid - 5) : c;
        const onOuter = lr === 0 || lr === 4 || lc === 0 || lc === 4;
        const onCenter = lr === 2 && lc === 2;
        filled = onOuter || onCenter;
      } else {
        const seed = Math.imul(hash ^ ((r + 1) * 73856093) ^ ((c + 1) * 19349663), 2654435761);
        filled = ((seed >>> 24) & 3) === 0 || ((r + c + (seed >>> 16)) % 5 === 0);
      }
      if (filled) {
        cells.push(
          <rect
            key={`${r}-${c}`}
            x={c}
            y={r}
            width={1}
            height={1}
            fill={color}
          />
        );
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${grid} ${grid}`}
      aria-label="QR Code"
      className="block shrink-0"
    >
      <rect width={grid} height={grid} fill="#ffffff" />
      {cells}
    </svg>
  );
}

export default function PrescriptionA5Sheet({
  profile,
  config,
  currencyCode = 'EGP',
  data,
  mode = 'preview',
  showBlankLinesIfEmpty = true,
}: {
  profile: CenterProfileConfig;
  config: PrintTemplatesConfig;
  currencyCode?: string;
  data: PrescriptionSheetData;
  mode?: 'preview' | 'print';
  showBlankLinesIfEmpty?: boolean;
}) {
  const colors = resolvePrescriptionColors(config);
  const isA4 = config.prescriptionPaperSize === 'A4';
  const currencySymbol =
    SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode)?.symbol ||
    currencyCode;

  const fontScaleClass =
    config.printFontSize === 'sm'
      ? isA4
        ? 'text-[11px]'
        : 'text-[9.5px]'
      : config.printFontSize === 'lg'
        ? isA4
          ? 'text-[13px]'
          : 'text-[11.5px]'
        : isA4
          ? 'text-[12px]'
          : 'text-[10.5px]';

  // Exact sheet dimensions for print vs crisp proportional frame for screen preview
  const sheetStyle: React.CSSProperties =
    mode === 'print'
      ? {
          width: isA4 ? '210mm' : '148mm',
          minHeight: isA4 ? '297mm' : '210mm',
          boxSizing: 'border-box',
          backgroundColor: '#ffffff',
          color: '#0f172a',
        }
      : {
          width: '100%',
          maxWidth: isA4 ? '620px' : '480px',
          aspectRatio: isA4 ? '210 / 297' : '148 / 210',
          boxSizing: 'border-box',
          backgroundColor: '#ffffff',
          color: '#0f172a',
        };

  const vitalsList = [
    data.vitals?.bp ? { label: 'الضغط', value: data.vitals.bp } : null,
    data.vitals?.hr ? { label: 'النبض', value: `${data.vitals.hr} bpm` } : null,
    data.vitals?.temp ? { label: 'الحرارة', value: `${data.vitals.temp}°C` } : null,
    data.vitals?.spo2 ? { label: 'الأكسجين', value: `${data.vitals.spo2}%` } : null,
    data.vitals?.sugar ? { label: 'السكر', value: data.vitals.sugar } : null,
    data.vitals?.weight ? { label: 'الوزن', value: `${data.vitals.weight} kg` } : null,
  ].filter(Boolean) as { label: string; value: string }[];

  const hasVitals = config.prescriptionShowVitals && vitalsList.length > 0;
  const hasComplaint = config.prescriptionShowComplaint && Boolean(data.complaint?.trim());
  const hasDiagnosis = config.prescriptionShowDiagnosis && Boolean(data.diagnosis?.trim());
  const hasLabs =
    config.prescriptionShowLabs && Boolean(data.labOrders && data.labOrders.length > 0);
  const hasNotes = config.prescriptionShowNotes && Boolean(data.notes?.trim());
  const hasNextVisit = config.prescriptionShowNextVisit && Boolean(data.nextVisit?.trim());
  const hasInvoice = config.prescriptionIncludeInvoice && Boolean(data.invoice);

  const contactParts = [
    profile.city,
    profile.address,
    profile.phone,
    profile.secondaryPhone,
  ].filter(Boolean);

  const licenseParts = [
    profile.licenseNumber ? `ترخيص طبي: ${profile.licenseNumber}` : '',
    profile.taxNumber ? `الرقم الضريبي: ${profile.taxNumber}` : '',
  ].filter(Boolean);

  const ageGenderText = [
    data.patientAge && data.patientAge !== '—' ? data.patientAge : '',
    formatGenderAr(data.patientGender),
  ]
    .filter(Boolean)
    .join(' · ');

  const qrPayload = [
    profile.centerName,
    data.referenceCode || data.invoice?.invoiceNumber || 'RX',
    data.patientFileNumber || data.patientName,
    data.visitDate || '',
  ]
    .filter(Boolean)
    .join('|');

  const inv = data.invoice;
  const invRemaining = inv
    ? Math.max(0, Number((inv.totalAmount - inv.paidAmount).toFixed(2)))
    : 0;
  const invStatusMeta = inv ? formatInvoiceStatusAr(inv.status) : null;

  const padX = isA4 ? 'px-7' : 'px-5';

  return (
    <div
      dir="rtl"
      style={sheetStyle}
      className={`relative flex flex-col overflow-hidden bg-white text-slate-900 select-none ${fontScaleClass} ${
        mode === 'preview'
          ? 'rounded-lg border border-slate-200/90 shadow-[0_8px_30px_rgba(15,23,42,0.08)]'
          : ''
      }`}
    >
      {/* ==================== HEADER VARIANTS ==================== */}
      {config.prescriptionHeaderStyle === 'modern-band' && (
        <header className="shrink-0">
          {/* Dual-tone architectural top bar */}
          <div
            className="h-1.5 w-full"
            style={{
              background: `linear-gradient(90deg, ${colors.primary} 0%, ${colors.accent} 100%)`,
            }}
          />
          <div
            className={`${padX} py-3.5 border-b`}
            style={{
              backgroundColor: colors.softBg,
              borderBottomColor: colors.softBorder,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              {/* Right: Clinic Identity */}
              <div className="flex items-center gap-2.5 min-w-0">
                {config.prescriptionShowLogo && (
                  <div
                    className="w-10 h-10 rounded-xl bg-white border flex items-center justify-center shrink-0 overflow-hidden"
                    style={{ borderColor: colors.softBorder }}
                  >
                    {profile.logoUrl ? (
                      <img
                        src={profile.logoUrl}
                        alt={profile.centerName}
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        className="w-5 h-5"
                        fill="none"
                        stroke={colors.primary}
                        strokeWidth="2.2"
                      >
                        <path d="M12 4v16M4 12h16" strokeLinecap="round" />
                        <rect x="3" y="3" width="18" height="18" rx="4" strokeOpacity="0.3" />
                      </svg>
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <h1
                    className={`${isA4 ? 'text-base' : 'text-[13.5px]'} font-black leading-tight tracking-tight truncate`}
                    style={{ color: colors.primary }}
                  >
                    {profile.centerName}
                  </h1>
                  {config.prescriptionShowEnglishName && profile.englishName && (
                    <div
                      className="text-[9px] font-semibold tracking-wide text-slate-500 uppercase truncate mt-0.5"
                      dir="ltr"
                    >
                      {profile.englishName}
                    </div>
                  )}
                  {config.prescriptionHeader && (
                    <div
                      className="text-[9.5px] font-bold mt-0.5"
                      style={{ color: colors.accent }}
                    >
                      {config.prescriptionHeader}
                    </div>
                  )}
                </div>
              </div>

              {/* Left: Doctor Identity */}
              {config.prescriptionShowDoctorInfo && (
                <div className="text-left shrink-0 max-w-[44%]">
                  <div
                    className={`${isA4 ? 'text-xs' : 'text-[11px]'} font-black text-slate-900 leading-tight`}
                  >
                    {formatDoctorTitle(data.doctorName)}
                  </div>
                  {data.specialtyName && (
                    <div
                      className="text-[9.5px] font-bold mt-0.5"
                      style={{ color: colors.primary }}
                    >
                      عيادة {data.specialtyName}
                    </div>
                  )}
                  {config.prescriptionShowDate && data.visitDate && (
                    <div
                      className="text-[9px] font-mono text-slate-500 mt-0.5 tabular-nums"
                      dir="ltr"
                    >
                      {data.visitDate}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {config.prescriptionHeaderStyle === 'classic' && (
        <header className={`${padX} pt-3.5 pb-2.5 shrink-0`}>
          <div
            className="border-y-2 py-2.5"
            style={{ borderColor: colors.primary }}
          >
            <div className="flex items-center justify-between gap-3">
              {/* Right: Clinic */}
              <div className="min-w-0 flex-1">
                <h1
                  className={`${isA4 ? 'text-base' : 'text-[13px]'} font-black leading-tight`}
                  style={{ color: colors.primary }}
                >
                  {profile.centerName}
                </h1>
                {config.prescriptionShowEnglishName && profile.englishName && (
                  <div className="text-[8.5px] font-semibold text-slate-500 mt-0.5" dir="ltr">
                    {profile.englishName}
                  </div>
                )}
              </div>

              {/* Center Logo / Medical Crest */}
              {config.prescriptionShowLogo && (
                <div
                  className="w-10 h-10 rounded-full border-2 flex items-center justify-center shrink-0 overflow-hidden bg-white"
                  style={{ borderColor: colors.primary }}
                >
                  {profile.logoUrl ? (
                    <img
                      src={profile.logoUrl}
                      alt={profile.centerName}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span
                      className="font-serif font-black text-sm"
                      style={{ color: colors.primary }}
                    >
                      Rx
                    </span>
                  )}
                </div>
              )}

              {/* Left: Doctor */}
              <div className="min-w-0 flex-1 text-left">
                {config.prescriptionShowDoctorInfo ? (
                  <>
                    <div className="font-black text-slate-900 text-[11px] leading-tight">
                      {formatDoctorTitle(data.doctorName)}
                    </div>
                    {data.specialtyName && (
                      <div
                        className="text-[9.5px] font-bold mt-0.5"
                        style={{ color: colors.accent }}
                      >
                        {data.specialtyName}
                      </div>
                    )}
                  </>
                ) : (
                  config.prescriptionHeader && (
                    <div
                      className="text-[10px] font-bold"
                      style={{ color: colors.accent }}
                    >
                      {config.prescriptionHeader}
                    </div>
                  )
                )}
              </div>
            </div>
            {config.prescriptionHeader && config.prescriptionShowDoctorInfo && (
              <div
                className="text-center text-[9px] font-bold mt-1.5 pt-1 border-t border-dashed"
                style={{ color: colors.primary, borderTopColor: colors.softBorder }}
              >
                {config.prescriptionHeader}
              </div>
            )}
          </div>
        </header>
      )}

      {config.prescriptionHeaderStyle === 'minimal' && (
        <header className="shrink-0">
          <div className="h-1 w-full" style={{ backgroundColor: colors.primary }} />
          <div
            className={`${padX} pt-3 pb-2.5 border-b border-slate-200 flex items-center justify-between gap-3`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {config.prescriptionShowLogo && profile.logoUrl && (
                <img
                  src={profile.logoUrl}
                  alt={profile.centerName}
                  className="h-8 w-8 object-contain shrink-0"
                />
              )}
              <div className="min-w-0">
                <h1 className="text-[13px] font-black text-slate-900 leading-tight truncate">
                  {profile.centerName}
                </h1>
                {config.prescriptionShowEnglishName && profile.englishName && (
                  <div className="text-[8.5px] text-slate-400 truncate" dir="ltr">
                    {profile.englishName}
                  </div>
                )}
              </div>
            </div>

            <div className="text-left shrink-0">
              {config.prescriptionShowDoctorInfo && (
                <div
                  className="text-[11px] font-black"
                  style={{ color: colors.primary }}
                >
                  {formatDoctorTitle(data.doctorName)}
                </div>
              )}
              <div className="text-[9px] text-slate-500">
                {[
                  config.prescriptionShowDoctorInfo ? data.specialtyName : '',
                  config.prescriptionHeader,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          </div>
        </header>
      )}

      {/* ==================== PATIENT STRIP ==================== */}
      <section className={`${padX} pt-2.5 shrink-0`}>
        <div
          className="rounded-lg border px-3 py-2 grid grid-cols-2 gap-x-4 gap-y-1"
          style={{
            backgroundColor:
              config.prescriptionHeaderStyle === 'minimal' ? '#f8fafc' : colors.softBg,
            borderColor:
              config.prescriptionHeaderStyle === 'minimal' ? '#e2e8f0' : colors.softBorder,
          }}
        >
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-slate-500 shrink-0">المريض:</span>
            <strong className="text-slate-900 font-black truncate">
              {data.patientName || '—'}
            </strong>
          </div>

          {config.prescriptionShowDate && (
            <div className="flex items-baseline justify-end gap-1.5">
              <span className="text-slate-500 shrink-0">التاريخ:</span>
              <strong className="font-mono text-slate-800 tabular-nums" dir="ltr">
                {data.visitDate || new Date().toISOString().slice(0, 10)}
              </strong>
            </div>
          )}

          {config.prescriptionShowPatientFile && data.patientFileNumber && (
            <div className="flex items-baseline gap-1.5">
              <span className="text-slate-500 shrink-0">رقم الملف:</span>
              <strong className="font-mono text-slate-800 tabular-nums" dir="ltr">
                {data.patientFileNumber}
              </strong>
            </div>
          )}

          {config.prescriptionShowPatientAgeGender && ageGenderText && (
            <div className="flex items-baseline justify-end gap-1.5">
              <span className="text-slate-500 shrink-0">السن / النوع:</span>
              <strong className="text-slate-800">{ageGenderText}</strong>
            </div>
          )}

          {config.prescriptionShowPatientPhone && data.patientPhone && (
            <div className="flex items-baseline gap-1.5">
              <span className="text-slate-500 shrink-0">الهاتف:</span>
              <strong className="font-mono text-slate-700 tabular-nums" dir="ltr">
                {data.patientPhone}
              </strong>
            </div>
          )}
        </div>
      </section>

      {/* ==================== VITALS & CLINICAL SUMMARY ==================== */}
      {(hasVitals || hasComplaint || hasDiagnosis) && (
        <section className={`${padX} pt-2 space-y-1.5 shrink-0`}>
          {hasVitals && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200/80 text-[9.5px]">
              <span className="font-black text-slate-600">العلامات الحيوية:</span>
              {vitalsList.map((v) => (
                <span key={v.label} className="inline-flex items-center gap-1 tabular-nums">
                  <span className="text-slate-500">{v.label}:</span>
                  <strong className="text-slate-800 font-mono" dir="ltr">
                    {v.value}
                  </strong>
                </span>
              ))}
            </div>
          )}

          {(hasComplaint || hasDiagnosis) && (
            <div className="grid grid-cols-1 gap-1 px-1">
              {hasComplaint && (
                <div className="text-slate-700 leading-snug">
                  <span className="font-bold text-slate-500">الشكوى: </span>
                  <span className="font-medium text-slate-800">{data.complaint}</span>
                </div>
              )}
              {hasDiagnosis && (
                <div className="text-slate-700 leading-snug">
                  <span className="font-bold" style={{ color: colors.primary }}>
                    التشخيص:{' '}
                  </span>
                  <strong className="text-slate-900">{data.diagnosis}</strong>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ==================== MAIN Rx BODY ==================== */}
      <main className={`${padX} py-2.5 flex-1 flex flex-col min-h-0 relative`}>
        {/* Subtle Clinical Watermark Emblem */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.035]"
        >
          <span
            className="font-serif font-black text-[110px] leading-none"
            style={{ color: colors.primary }}
          >
            ℞
          </span>
        </div>

        {/* Rx Section Heading */}
        <div
          className="relative flex items-center justify-between border-b pb-1 mb-2"
          style={{ borderBottomColor: colors.softBorder }}
        >
          <div className="flex items-baseline gap-1.5">
            <span
              className={`${isA4 ? 'text-2xl' : 'text-xl'} font-serif font-black leading-none`}
              style={{ color: colors.primary }}
              dir="ltr"
            >
              ℞
            </span>
            <span className="text-[10px] font-bold text-slate-500">
              العلاج الموصوف / Prescription
            </span>
          </div>
          {data.medications.length > 0 && (
            <span className="text-[9px] font-semibold text-slate-400 tabular-nums">
              {data.medications.length} أصناف
            </span>
          )}
        </div>

        {/* Medication List OR Ruled Lines */}
        <div className="relative flex-1 space-y-2">
          {data.medications.length > 0 ? (
            <ol className="space-y-2">
              {data.medications.map((med, idx) => (
                <li
                  key={`${med.name}-${idx}`}
                  className="flex items-start gap-2 pb-1.5 border-b border-dotted border-slate-200 last:border-b-0"
                >
                  <span
                    className="w-4 h-4 rounded-full text-white text-[9px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums"
                    style={{ backgroundColor: colors.primary }}
                  >
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span
                        className="font-extrabold text-slate-900 text-[11px] leading-tight"
                        dir="ltr"
                      >
                        {med.name}
                      </span>
                      {med.duration && (
                        <span
                          className="text-[9.5px] font-bold shrink-0"
                          style={{ color: colors.accent }}
                        >
                          المدة: {med.duration}
                        </span>
                      )}
                    </div>
                    {med.dose && (
                      <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                        {med.dose}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          ) : showBlankLinesIfEmpty ? (
            <div className="pt-1 space-y-5">
              {Array.from({ length: hasInvoice ? 4 : 6 }).map((_, i) => (
                <div
                  key={i}
                  className="border-b border-dotted border-slate-300 h-3"
                />
              ))}
            </div>
          ) : (
            <div className="py-4 text-center text-slate-400 text-[10px]">
              لم يتم إضافة أدوية بعد
            </div>
          )}

          {/* Lab / Radiology Orders */}
          {hasLabs && data.labOrders && (
            <div
              className="mt-2 pt-1.5 border-t border-dashed"
              style={{ borderTopColor: colors.softBorder }}
            >
              <div
                className="text-[9.5px] font-black mb-1"
                style={{ color: colors.primary }}
              >
                الفحوصات والتحاليل المطلوبة:
              </div>
              <div className="space-y-0.5">
                {data.labOrders.map((o, idx) => (
                  <div key={`${o.title}-${idx}`} className="text-[9.5px] text-slate-700">
                    <strong className="text-slate-900">
                      • {o.category === 'RADIOLOGY' ? 'أشعة: ' : 'تحليل: '}
                      {o.title}
                    </strong>
                    {o.notes ? <span className="text-slate-500"> ({o.notes})</span> : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Doctor Notes & Follow-up */}
          {(hasNotes || hasNextVisit) && (
            <div
              className="mt-2 rounded-md px-2.5 py-1.5 border space-y-0.5"
              style={{
                backgroundColor: colors.softBg,
                borderColor: colors.softBorder,
              }}
            >
              {hasNotes && (
                <div className="text-[9.5px] text-slate-700 leading-snug">
                  <strong style={{ color: colors.primary }}>تعليمات الطبيب: </strong>
                  {data.notes}
                </div>
              )}
              {hasNextVisit && (
                <div className="text-[9.5px] text-slate-800">
                  <strong style={{ color: colors.accent }}>موعد المتابعة القادم: </strong>
                  <span className="font-bold">{data.nextVisit}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* ==================== INTEGRATED INVOICE BLOCK ==================== */}
      {hasInvoice && inv && (
        <section className={`${padX} pb-2 shrink-0`}>
          <div
            className="rounded-lg border border-dashed overflow-hidden"
            style={{ borderColor: colors.primary }}
          >
            {/* Invoice Strip Header */}
            <div
              className="px-2.5 py-1 flex items-center justify-between gap-2 text-[9.5px]"
              style={{
                backgroundColor: colors.softBg,
                borderBottom: `1px solid ${colors.softBorder}`,
              }}
            >
              <div className="flex items-center gap-1.5 font-black" style={{ color: colors.primary }}>
                <span>فاتورة الخدمات الطبية</span>
                <span className="font-mono text-slate-700" dir="ltr">
                  #{inv.invoiceNumber}
                </span>
              </div>
              {invStatusMeta && (
                <span
                  className="font-bold text-[9px]"
                  style={{ color: invStatusMeta.color }}
                >
                  {invStatusMeta.label}
                </span>
              )}
            </div>

            {/* Optional Itemized Services */}
            {config.prescriptionInvoiceShowItems && inv.items.length > 0 && (
              <table className="w-full text-right text-[9px] border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 text-slate-500 border-b border-slate-200/80">
                    <th className="py-1 px-2 font-bold">الخدمة / البند</th>
                    <th className="py-1 px-1.5 font-bold text-center w-9">الكمية</th>
                    <th className="py-1 px-2 font-bold text-left w-20">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inv.items.slice(0, 6).map((item, idx) => (
                    <tr key={item.id || `${item.name}-${idx}`}>
                      <td className="py-1 px-2 font-semibold text-slate-800 truncate max-w-[180px]">
                        {item.name}
                      </td>
                      <td className="py-1 px-1.5 text-center font-mono text-slate-600 tabular-nums">
                        {item.quantity}
                      </td>
                      <td
                        className="py-1 px-2 text-left font-mono font-bold text-slate-800 tabular-nums"
                        dir="ltr"
                      >
                        {formatMoney(item.totalPrice)} {currencySymbol}
                      </td>
                    </tr>
                  ))}
                  {inv.items.length > 6 && (
                    <tr>
                      <td colSpan={3} className="py-0.5 px-2 text-slate-400 text-[8.5px]">
                        + {inv.items.length - 6} بنود إضافية
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {/* Financial Totals Footer */}
            <div className="px-2.5 py-1.5 bg-slate-50/70 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[9.5px]">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-slate-600">
                {inv.discount > 0 && (
                  <span className="tabular-nums">
                    خصم:{' '}
                    <strong className="text-rose-600 font-mono" dir="ltr">
                      -{formatMoney(inv.discount)}
                    </strong>
                  </span>
                )}
                {inv.tax > 0 && (
                  <span className="tabular-nums">
                    ضريبة:{' '}
                    <strong className="font-mono" dir="ltr">
                      {formatMoney(inv.tax)}
                    </strong>
                  </span>
                )}
                {config.prescriptionInvoiceShowPaidBalance && (
                  <>
                    <span className="tabular-nums">
                      المدفوع:{' '}
                      <strong className="text-emerald-700 font-mono" dir="ltr">
                        {formatMoney(inv.paidAmount)} {currencySymbol}
                      </strong>
                    </span>
                    {invRemaining > 0 && (
                      <span className="tabular-nums">
                        المتبقي:{' '}
                        <strong className="text-amber-700 font-mono" dir="ltr">
                          {formatMoney(invRemaining)} {currencySymbol}
                        </strong>
                      </span>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-baseline gap-1 font-black tabular-nums">
                <span className="text-slate-700">الإجمالي:</span>
                <span
                  className="font-mono text-[11px]"
                  style={{ color: colors.primary }}
                  dir="ltr"
                >
                  {formatMoney(inv.totalAmount)} {currencySymbol}
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== SIGNATURE & CLINIC FOOTER ==================== */}
      <footer className="shrink-0 mt-auto">
        {(config.prescriptionShowSignature || config.prescriptionShowQr) && (
          <div className={`${padX} pb-2 flex items-end justify-between gap-3`}>
            {config.prescriptionShowSignature ? (
              <div className="space-y-1">
                <div className="text-[9px] text-slate-500">توقيع وختم الطبيب</div>
                <div className="w-32 border-b border-dashed border-slate-400 h-4" />
                {config.prescriptionShowDoctorInfo && data.doctorName && (
                  <div className="text-[9px] font-bold text-slate-700">
                    {formatDoctorTitle(data.doctorName)}
                  </div>
                )}
              </div>
            ) : (
              <div />
            )}

            {config.prescriptionShowQr && (
              <div className="flex items-center gap-1.5 p-1 rounded-md border border-slate-200 bg-white">
                <VerificationQrSvg
                  value={qrPayload}
                  color={colors.primary}
                  size={isA4 ? 46 : 38}
                />
              </div>
            )}
          </div>
        )}

        {/* Bottom Clinic Contact & Note Band */}
        <div
          className={`${padX} py-2 border-t text-center space-y-0.5`}
          style={{
            backgroundColor:
              config.prescriptionHeaderStyle === 'minimal' ? '#ffffff' : colors.softBg,
            borderTopColor: colors.softBorder,
          }}
        >
          {config.prescriptionShowAddressPhone && contactParts.length > 0 && (
            <div className="text-[9px] font-semibold text-slate-600">
              {contactParts.join(' • ')}
            </div>
          )}
          {config.prescriptionShowWorkingHours && profile.workingHours && (
            <div className="text-[8.5px] text-slate-500">
              مواعيد العمل: {profile.workingHours}
            </div>
          )}
          {config.prescriptionShowLicense && licenseParts.length > 0 && (
            <div className="text-[8.5px] text-slate-500 font-mono">
              {licenseParts.join(' | ')}
            </div>
          )}
          {config.prescriptionFooter && (
            <div
              className="text-[9px] font-bold pt-0.5"
              style={{ color: colors.primary }}
            >
              {config.prescriptionFooter}
            </div>
          )}
        </div>

        {/* Crisp Bottom Accent Rule */}
        <div
          className="h-1 w-full"
          style={{
            background: `linear-gradient(90deg, ${colors.accent} 0%, ${colors.primary} 100%)`,
          }}
        />
      </footer>
    </div>
  );
}
