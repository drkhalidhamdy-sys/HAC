'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  FileText,
  FlaskConical,
  FolderOpen,
  Pill,
  ScanLine,
  Stethoscope,
} from 'lucide-react';
import { getSpecialtyFieldLabel } from '@/lib/specialty-emr';

export interface ConsultationRecordItem {
  id: string;
  appointmentId: string | null;
  patientId: string;
  doctorId: string;
  doctorName: string;
  specialtyId: string;
  specialtyName: string;
  vitals: Record<string, string>;
  complaint: string;
  diagnosis: string;
  prescription: { name: string; dose: string; duration: string }[];
  specialtyData: Record<string, unknown>;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MedicalEntryRecordItem {
  id: string;
  doctorId: string;
  doctorName: string;
  specialtyId: string;
  specialtyName: string;
  category: string;
  title: string;
  summary: string;
  resultValue: string;
  attachmentUrl: string;
  status: string;
  recordDate: string;
  createdAt: string;
}

export interface SpecialtySummaryItem {
  specialtyId: string;
  specialtyName: string;
  consultationsCount: number;
  entriesCount: number;
  lastVisitDate: string;
}

interface CrossSpecialtyFilesPanelProps {
  currentSpecialtyId: string;
  currentSpecialtyName: string;
  consultations: ConsultationRecordItem[];
  medicalEntries: MedicalEntryRecordItem[];
  specialtySummaries: SpecialtySummaryItem[];
}

function categoryMeta(category: string) {
  switch (category) {
    case 'LAB':
      return { label: 'تحليل معملي', icon: FlaskConical, color: 'text-indigo-700 bg-indigo-50 border-indigo-200' };
    case 'RADIOLOGY':
      return { label: 'أشعة وتصوير', icon: ScanLine, color: 'text-amber-700 bg-amber-50 border-amber-200' };
    case 'PRESCRIPTION':
      return { label: 'روشتة', icon: Pill, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    default:
      return { label: 'تقرير تخصصي', icon: FileText, color: 'text-teal-700 bg-teal-50 border-teal-200' };
  }
}

export default function CrossSpecialtyFilesPanel({
  currentSpecialtyId,
  currentSpecialtyName,
  consultations,
  medicalEntries,
  specialtySummaries,
}: CrossSpecialtyFilesPanelProps) {
  // Other specialties (excluding currently active specialty)
  const otherSpecialties = useMemo(
    () =>
      specialtySummaries.filter((s) =>
        currentSpecialtyId
          ? s.specialtyId !== currentSpecialtyId
          : s.specialtyName !== currentSpecialtyName
      ),
    [specialtySummaries, currentSpecialtyId, currentSpecialtyName]
  );

  const [selectedSpecKey, setSelectedSpecKey] = useState<string>('ALL_OTHER');

  const filteredConsultations = useMemo(() => {
    return consultations.filter((c) => {
      const isCurrent = currentSpecialtyId
        ? c.specialtyId === currentSpecialtyId
        : c.specialtyName === currentSpecialtyName;
      if (selectedSpecKey === 'ALL_OTHER') return !isCurrent;
      if (selectedSpecKey === 'ALL') return true;
      return (c.specialtyId || c.specialtyName) === selectedSpecKey;
    });
  }, [consultations, selectedSpecKey, currentSpecialtyId, currentSpecialtyName]);

  const filteredEntries = useMemo(() => {
    return medicalEntries.filter((e) => {
      const isCurrent = currentSpecialtyId
        ? e.specialtyId === currentSpecialtyId
        : e.specialtyName === currentSpecialtyName;
      if (selectedSpecKey === 'ALL_OTHER') return !isCurrent;
      if (selectedSpecKey === 'ALL') return true;
      return (e.specialtyId || e.specialtyName) === selectedSpecKey;
    });
  }, [medicalEntries, selectedSpecKey, currentSpecialtyId, currentSpecialtyName]);

  const totalOtherRecords =
    otherSpecialties.reduce(
      (sum, s) => sum + s.consultationsCount + s.entriesCount,
      0
    );

  return (
    <div className="space-y-5">
      {/* Header & Specialty Selector Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-sky-600" />
              ملفات المريض في التخصصات الأخرى بالمركز
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اطّلاع فوري (للقراءة فقط) على كشوفات، تشخيصات، روشتات، تحاليل وأشعات نفس المريض في العيادات والتخصصات الأخرى
            </p>
          </div>
          <div className="text-xs font-semibold text-slate-600 tabular-nums">
            تخصصات أخرى مسجلة: <strong className="text-slate-900">{otherSpecialties.length}</strong> · إجمالي السجلات:{' '}
            <strong className="text-slate-900">{totalOtherRecords}</strong>
          </div>
        </div>

        {/* Specialty Tabs */}
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSelectedSpecKey('ALL_OTHER')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
              selectedSpecKey === 'ALL_OTHER'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            كل التخصصات الأخرى ({totalOtherRecords})
          </button>

          {otherSpecialties.map((s) => {
            const key = s.specialtyId || s.specialtyName;
            const active = selectedSpecKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedSpecKey(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  active
                    ? 'bg-[var(--hercules-sky,#0f766e)] text-white border-transparent'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {s.specialtyName} ({s.consultationsCount + s.entriesCount})
              </button>
            );
          })}

          {specialtySummaries.length > otherSpecialties.length && (
            <button
              type="button"
              onClick={() => setSelectedSpecKey('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                selectedSpecKey === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
              }`}
            >
              عرض جميع تخصصات المريض شاملة التخصص الحالي
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filteredConsultations.length === 0 && filteredEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            لا توجد ملفات طبية مسجلة لهذا المريض في تخصصات أخرى حتى الآن
          </p>
          <p className="text-xs text-slate-500">
            بمجرد تسجيل أي كشف أو تحليل أو أشعة للمريض في عيادة أخرى، سيظهر هنا تلقائياً لتمكين الأطباء من متابعة الحالة بشكل متكامل.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Consultations Timeline */}
          {filteredConsultations.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-teal-600" />
                كشوفات وملفات العيادات الأخرى ({filteredConsultations.length})
              </h3>
              <div className="space-y-3">
                {filteredConsultations.map((c) => {
                  const specEntries = Object.entries(c.specialtyData || {}).filter(
                    ([, val]) => {
                      if (Array.isArray(val)) return val.length > 0;
                      return String(val ?? '').trim() !== '';
                    }
                  );

                  return (
                    <div
                      key={c.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold text-slate-900">
                            عيادة {c.specialtyName}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-600 font-medium">
                            د. {c.doctorName.replace(/^د\.?\s*/, '')}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(c.createdAt).toLocaleDateString('ar-EG', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </div>
                      </div>

                      {/* Vitals strip if recorded */}
                      {Object.values(c.vitals || {}).some((v) => String(v || '').trim()) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 tabular-nums">
                          {c.vitals.bp && <span>الضغط: <strong dir="ltr">{c.vitals.bp}</strong></span>}
                          {(c.vitals.hr || c.vitals.pulse) && (
                            <span>النبض: <strong dir="ltr">{c.vitals.hr || c.vitals.pulse}</strong></span>
                          )}
                          {c.vitals.temp && <span>الحرارة: <strong dir="ltr">{c.vitals.temp}°C</strong></span>}
                          {c.vitals.spo2 && <span>الأكسجين: <strong dir="ltr">{c.vitals.spo2}</strong></span>}
                          {(c.vitals.sugar || c.vitals.bloodSugarRandom) && (
                            <span>السكر: <strong dir="ltr">{c.vitals.sugar || c.vitals.bloodSugarRandom}</strong></span>
                          )}
                          {(c.vitals.weight || c.vitals.weightKg) && (
                            <span>الوزن: <strong dir="ltr">{c.vitals.weight || c.vitals.weightKg} kg</strong></span>
                          )}
                        </div>
                      )}

                      {/* Complaint & Diagnosis */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-slate-500">
                            الشكوى والأعراض
                          </div>
                          <p className="text-slate-800 whitespace-pre-wrap">
                            {c.complaint || '—'}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-slate-500">
                            التشخيص الطبي
                          </div>
                          <p className="text-slate-900 font-semibold whitespace-pre-wrap">
                            {c.diagnosis || '—'}
                          </p>
                        </div>
                      </div>

                      {/* Specialty-specific data */}
                      {specEntries.length > 0 && (
                        <div className="bg-slate-50/80 border border-slate-200/70 rounded-lg p-3.5 space-y-2">
                          <div className="text-xs font-bold text-slate-700">
                            بيانات الفحص التخصصي ({c.specialtyName})
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            {specEntries.map(([key, val]) => (
                              <div key={key} className="space-y-0.5">
                                <span className="text-slate-500 block">
                                  {getSpecialtyFieldLabel(c.specialtyName, key)}
                                </span>
                                <span className="font-semibold text-slate-800">
                                  {Array.isArray(val) ? val.join('، ') : String(val)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Prescription */}
                      {c.prescription.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                            <Pill className="w-3.5 h-3.5" />
                            العلاج الموصوف (Rx)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {c.prescription.map((m, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2 text-xs bg-emerald-50/50 border border-emerald-100 rounded-lg px-3 py-2"
                              >
                                <strong className="text-slate-900" dir="ltr">
                                  {m.name}
                                </strong>
                                <span className="text-slate-600">
                                  {m.dose}
                                  {m.duration ? ` · ${m.duration}` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {c.notes && (
                        <div className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                          <strong className="text-slate-700">تعليمات وملاحظات: </strong>
                          {c.notes}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Medical Entries (Labs, Radiology, Specialty Notes) */}
          {filteredEntries.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-indigo-600" />
                التحاليل والأشعات والتقارير المسجلة ({filteredEntries.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredEntries.map((entry) => {
                  const meta = categoryMeta(entry.category);
                  const Icon = meta.icon;
                  return (
                    <div
                      key={entry.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${meta.color}`}
                            >
                              <Icon className="w-3 h-3" />
                              {meta.label}
                            </span>
                            <span className="text-xs font-semibold text-slate-600">
                              {entry.specialtyName}
                            </span>
                          </div>
                          <div className="font-bold text-slate-900 text-sm pt-1">
                            {entry.title}
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {entry.recordDate}
                        </span>
                      </div>

                      {entry.resultValue && (
                        <div className="text-xs bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 text-slate-800">
                          <strong>النتيجة: </strong>
                          {entry.resultValue}
                        </div>
                      )}

                      {entry.summary && (
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {entry.summary}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                        <span>الطبيب: {entry.doctorName}</span>
                        {entry.attachmentUrl && (
                          <a
                            href={entry.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline"
                          >
                            عرض المرفق <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
