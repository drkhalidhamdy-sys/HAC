'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createPatient } from '@/actions/patients';
import { getAuthHeaders } from '@/lib/firebase';
import { filterAndRankByName } from '@/lib/name-search';
import { getLeadSourceLabel, resolveLeadSourceFormValue } from '@/lib/crm';
import PatientFormFields, {
  EMPTY_PATIENT_FORM,
  type PatientFormValues,
} from '@/components/PatientFormFields';
import {
  UserPlus,
  Search,
  List,
  Table2,
  ArrowUpDown,
  FileText,
  Pencil,
  CheckCircle2,
  X,
  ChevronRight,
  ChevronLeft,
  Hash,
  Loader2,
} from 'lucide-react';

interface PatientItem {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  gender: string | null;
  birthDate?: string | null;
  nationalId?: string | null;
  address?: string | null;
  leadSource?: string | null;
  allergies: string | null;
  medicalHistory: string | null;
  totalBilled?: number;
  totalPaid?: number;
  balanceDue?: number;
  createdAt?: string | null;
  _count: { appointments: number; invoices: number };
}

type ViewMode = 'progress' | 'table';
type SortMode = 'amount' | 'recent';

function formatMoney(amount: number) {
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function PatientsClient({
  initialPatients,
  currentUserId,
}: {
  initialPatients: PatientItem[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [patientsList, setPatientsList] = useState<PatientItem[]>(initialPatients);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [showModal, setShowModal] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [form, setForm] = useState<PatientFormValues>(EMPTY_PATIENT_FORM);
  const [unifyingNumbers, setUnifyingNumbers] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;

  useEffect(() => {
    setPatientsList(initialPatients);
  }, [initialPatients]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, sortMode, viewMode]);

  const filteredPatients = useMemo(() => {
    const tieBreaker = (a: PatientItem, b: PatientItem) => {
      if (sortMode === 'amount') {
        const diff = (b.totalBilled ?? 0) - (a.totalBilled ?? 0);
        if (diff !== 0) return diff;
        const visitDiff = b._count.appointments - a._count.appointments;
        if (visitDiff !== 0) return visitDiff;
      }
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      const numA = Number.parseInt(String(a.fileNumber || '').replace(/\D/g, ''), 10) || 0;
      const numB = Number.parseInt(String(b.fileNumber || '').replace(/\D/g, ''), 10) || 0;
      return numB - numA;
    };

    return filterAndRankByName(
      patientsList,
      searchQuery,
      (p) => [p.fullName],
      (p) => [p.phone, p.fileNumber],
      tieBreaker
    );
  }, [patientsList, searchQuery, sortMode]);

  const totalVisits = useMemo(
    () => patientsList.reduce((sum, p) => sum + p._count.appointments, 0),
    [patientsList]
  );

  const filteredTotalBilled = useMemo(
    () =>
      filteredPatients.reduce((sum, p) => sum + Number(p.totalBilled ?? 0), 0),
    [filteredPatients]
  );

  const mixedNumberingInfo = useMemo(() => {
    let pCount = 0;
    let nonPCount = 0;
    let maxPNum = 0;
    for (const p of patientsList) {
      const code = String(p.fileNumber || '').trim();
      const m = /^P-(\d{1,8})$/i.exec(code);
      if (m) {
        pCount += 1;
        const n = Number.parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxPNum) maxPNum = n;
      } else if (code) {
        nonPCount += 1;
      }
    }
    if (pCount === 0 || nonPCount === 0) return null;
    return {
      nonPCount,
      startNum: maxPNum + 1,
      endNum: maxPNum + nonPCount,
    };
  }, [patientsList]);

  async function handleUnifyFileNumbers() {
    setUnifyingNumbers(true);
    setError('');
    setSuccessMsg('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/patients/unify-numbering', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر توحيد ترقيم الملفات');
      }
      if (Array.isArray(data.updates) && data.updates.length > 0) {
        const map = new Map<string, string>(
          data.updates.map((u: { id: string; newFileNumber: string }) => [
            u.id,
            u.newFileNumber,
          ])
        );
        setPatientsList((prev) =>
          prev.map((p) =>
            map.has(p.id) ? { ...p, fileNumber: map.get(p.id)! } : p
          )
        );
      }
      setSuccessMsg(
        data.updatedCount > 0
          ? `تم توحيد ترقيم ${data.updatedCount} ملف (${data.firstNewCode} إلى ${data.lastNewCode}) وتثبيت التسلسل تلقائياً على P-`
          : 'ترقيم ملفات المرضى موحّد بالفعل على البادئة P-'
      );
      router.refresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء توحيد الترقيم'
      );
    } finally {
      setUnifyingNumbers(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(filteredPatients.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPatients = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredPatients.slice(start, start + PAGE_SIZE);
  }, [filteredPatients, safePage]);

  function openCreateModal() {
    setEditingPatient(null);
    setError('');
    setForm(EMPTY_PATIENT_FORM);
    setShowModal(true);
  }

  function openEditModal(patient: PatientItem) {
    setEditingPatient(patient);
    setError('');
    setForm({
      fullName: patient.fullName || '',
      phone: patient.phone || '',
      gender:
        patient.gender === 'FEMALE' || patient.gender === 'أنثى'
          ? 'FEMALE'
          : 'MALE',
      birthDate: patient.birthDate ? patient.birthDate.slice(0, 10) : '',
      nationalId: patient.nationalId || '',
      address: patient.address || '',
      leadSource: resolveLeadSourceFormValue(patient.leadSource),
      allergies: patient.allergies || '',
      medicalHistory: patient.medicalHistory || '',
    });
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setEditingPatient(null);
    setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      if (editingPatient) {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/patients', {
          method: 'PATCH',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: editingPatient.id,
            fullName: form.fullName,
            phone: form.phone,
            gender: form.gender,
            birthDate: form.birthDate,
            nationalId: form.nationalId,
            address: form.address,
            leadSource: form.leadSource,
            allergies: form.allergies,
            medicalHistory: form.medicalHistory,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'تعذر تعديل بيانات المريض');
        }
        setPatientsList((prev) =>
          prev.map((p) =>
            p.id === editingPatient.id
              ? {
                  ...p,
                  fullName: form.fullName.trim(),
                  phone: form.phone.trim(),
                  gender: form.gender,
                  birthDate: form.birthDate || '',
                  nationalId: form.nationalId.trim(),
                  address: form.address.trim(),
                  leadSource: form.leadSource.trim(),
                  allergies: form.allergies.trim() || null,
                  medicalHistory: form.medicalHistory.trim() || null,
                }
              : p
          )
        );
        setSuccessMsg(`تم حفظ تعديلات ملف المريض «${form.fullName.trim()}» بنجاح`);
      } else {
        await createPatient({ ...form, userId: currentUserId });
        setSuccessMsg(`تم تسجيل ملف المريض «${form.fullName.trim()}» بنجاح`);
      }
      setShowModal(false);
      setEditingPatient(null);
      setForm(EMPTY_PATIENT_FORM);
      router.refresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : editingPatient
            ? 'حدث خطأ أثناء تعديل بيانات المريض'
            : 'حدث خطأ أثناء تسجيل المريض'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      {/* ترويسة الصفحة البسيطة */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900">المرضى</h1>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          تسجيل مريض جديد
        </button>
      </div>

      {successMsg && (
        <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
            aria-label="إغلاق الرسالة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {mixedNumberingInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-sky-50 border border-sky-200 text-slate-800 px-4 py-3 rounded-xl text-xs">
          <div className="flex items-center gap-2">
            <Hash className="w-4 h-4 text-[#0284c7] shrink-0" />
            <span>
              يوجد <strong>{mixedNumberingInfo.nonPCount}</strong> ملف بترقيم مختلف عن تسلسل{' '}
              <span className="font-mono font-bold" dir="ltr">P-</span> (سيتم ترقيمها من{' '}
              <span className="font-mono font-bold" dir="ltr">P-{mixedNumberingInfo.startNum}</span> إلى{' '}
              <span className="font-mono font-bold" dir="ltr">P-{mixedNumberingInfo.endNum}</span>)
            </span>
          </div>
          <button
            type="button"
            disabled={unifyingNumbers}
            onClick={handleUnifyFileNumbers}
            className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            {unifyingNumbers ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Hash className="w-3.5 h-3.5" />
            )}
            {unifyingNumbers ? 'جاري التوحيد...' : 'توحيد الترقيم الآن'}
          </button>
        </div>
      )}

      {/* عدد المرضى المسجلين */}
      <div className="bg-white px-5 py-3.5 rounded-2xl border border-slate-200/70 flex items-center justify-between gap-3">
        <div className="text-xs text-slate-500 font-medium">
          عدد المرضى المسجلين
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
            {patientsList.length.toLocaleString('en-US')}
          </span>
          <span className="text-[11px] text-slate-400">
            · {totalVisits.toLocaleString('en-US')} زيارة
          </span>
        </div>
      </div>

      {/* البطاقة الرئيسية النظيفة */}
      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        {/* شريط البحث وخيارات العرض */}
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              placeholder="ابحث باسم المريض، رقم الهاتف، أو رقم الملف..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500 transition"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center p-1 rounded-xl bg-slate-100/80 border border-slate-200/60"
              role="group"
              aria-label="ترتيب المرضى"
            >
              <button
                type="button"
                onClick={() => setSortMode('recent')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  sortMode === 'recent'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                الأحدث
              </button>
              <button
                type="button"
                onClick={() => setSortMode('amount')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  sortMode === 'amount'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                الأعلى قيمة
              </button>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100/80 border border-slate-200/60">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                جدول
              </button>
              <button
                type="button"
                onClick={() => setViewMode('progress')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'progress'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                القائمة
              </button>
            </div>
          </div>
        </div>

        {/* 1. العرض الافتراضي: قائمة أشرطة التقدم النظيفة */}
        {viewMode === 'progress' && (
          <div className="px-5 sm:px-6 py-3.5">
            {filteredPatients.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                لا يوجد مرضى مطابقون للبحث حالياً. اضغط على «تسجيل مريض جديد» للبدء.
              </div>
            ) : (
              <div className="space-y-2.5">
                {paginatedPatients.map((patient) => {
                  const billed = Number(patient.totalBilled ?? 0);
                  const balance = Number(patient.balanceDue ?? 0);
                  const sharePct =
                    filteredTotalBilled > 0
                      ? Math.round((billed / filteredTotalBilled) * 100)
                      : 0;
                  const barWidth =
                    billed > 0 ? Math.min(100, Math.max(sharePct, 1.5)) : 0;

                  return (
                    <div
                      key={patient.id}
                      className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                    >
                      <div className="flex items-baseline justify-between gap-4 mb-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[15px] font-bold text-slate-900 truncate">
                              {patient.fullName}
                            </span>
                            <span
                              className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0"
                              dir="ltr"
                            >
                              {patient.fileNumber}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span dir="ltr" className="font-mono text-slate-500">
                              {patient.phone}
                            </span>
                            <span>·</span>
                            <span>{patient._count.appointments} زيارة</span>
                            <span>·</span>
                            <span>{patient._count.invoices} فاتورة</span>
                            {patient.leadSource && (
                              <>
                                <span>·</span>
                                <span className="text-sky-700 font-medium">
                                  المصدر: {getLeadSourceLabel(patient.leadSource)}
                                </span>
                              </>
                            )}
                            {balance > 0 && (
                              <>
                                <span>·</span>
                                <span className="text-amber-600 font-medium">
                                  متبقي EGP {formatMoney(balance)}
                                </span>
                              </>
                            )}
                            {patient.allergies && (
                              <>
                                <span>·</span>
                                <span className="text-rose-500 font-medium">
                                  حساسية: {patient.allergies}
                                </span>
                              </>
                            )}
                            <span className="inline-flex items-center gap-1 mr-1 opacity-85 group-hover:opacity-100 transition">
                              <span>·</span>
                              <Link
                                href="/dashboard/patients/statement"
                                className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-700"
                              >
                                <FileText className="w-3 h-3" />
                                كشف حساب
                              </Link>
                            </span>
                            <span className="inline-flex items-center gap-1 opacity-95 group-hover:opacity-100 transition">
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => openEditModal(patient)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 hover:bg-emerald-100 font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                تعديل
                              </button>
                            </span>
                          </div>
                        </div>

                        <div
                          className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums"
                          dir="ltr"
                        >
                          <span className="text-[13px] font-semibold text-slate-600">
                            EGP({sharePct}%)
                          </span>
                          <span className="text-[15px] font-bold text-slate-900">
                            {formatMoney(billed)}
                          </span>
                        </div>
                      </div>

                      <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#10b981] transition-all duration-300"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* عرض الجدول الافتراضي المبسط */}
        {viewMode === 'table' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500 font-semibold">
                <tr>
                  <th className="px-5 py-3.5">رقم الملف</th>
                  <th className="px-5 py-3.5">اسم المريض</th>
                  <th className="px-5 py-3.5">رقم الهاتف</th>
                  <th className="px-5 py-3.5">مصدر الوصول</th>
                  <th className="px-5 py-3.5">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-slate-400">
                      لا يوجد مرضى مطابقون للبحث حالياً.
                    </td>
                  </tr>
                ) : (
                  paginatedPatients.map((patient) => (
                    <tr key={patient.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-5 py-3.5 font-mono font-semibold text-slate-600">
                        {patient.fileNumber}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-slate-900">
                        {patient.fullName}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 font-mono" dir="ltr">
                        {patient.phone}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {getLeadSourceLabel(patient.leadSource)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(patient)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50/60 font-semibold transition cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <Link
                            href="/dashboard/patients/statement"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium transition whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            كشف حساب
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* شريط التنقل بين الصفحات */}
        {filteredPatients.length > PAGE_SIZE && (
          <div className="px-5 sm:px-7 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="font-medium">
              عرض{' '}
              <span className="font-mono font-bold text-slate-900">
                {((safePage - 1) * PAGE_SIZE + 1).toLocaleString('en-US')}
              </span>
              {' – '}
              <span className="font-mono font-bold text-slate-900">
                {Math.min(safePage * PAGE_SIZE, filteredPatients.length).toLocaleString('en-US')}
              </span>{' '}
              من أصل{' '}
              <span className="font-mono font-bold text-slate-900">
                {filteredPatients.length.toLocaleString('en-US')}
              </span>{' '}
              مريض
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                السابق
              </button>
              <span className="px-2.5 py-1 font-mono text-slate-700 font-semibold tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
              >
                التالي
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* نافذة تسجيل / تعديل بيانات المريض */}
      {showModal && (
        <div
          className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingPatient ? 'تعديل بيانات المريض' : 'تسجيل ملف مريض جديد'}
                </h2>
                {editingPatient && (
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                    رقم الملف: {editingPatient.fileNumber}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <PatientFormFields form={form} onChange={setForm} />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? 'جاري الحفظ...'
                    : editingPatient
                      ? 'حفظ التعديلات'
                      : 'حفظ ملف المريض'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
