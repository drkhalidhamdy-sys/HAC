'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createDoctor } from '@/actions/doctors';
import { getAuthHeaders } from '@/lib/firebase';
import { filterAndRankByName } from '@/lib/name-search';
import {
  Stethoscope,
  Plus,
  Phone,
  Pencil,
  Search,
  CheckCircle2,
  UserCheck,
  X,
} from 'lucide-react';

interface DoctorItem {
  id: string;
  fullName: string;
  phone: string;
  specialtyId: string;
  specialtyName: string;
  licenseNumber?: string;
  deductConsumables?: boolean;
  commissionType: string;
  commissionValue: number;
  linkedUserId?: string;
  linkedUserName?: string;
  linkedUserEmail?: string;
  isActive: boolean;
}

interface SystemUserOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

function formatDoctorDisplayName(fullName: string) {
  const clean = fullName.trim();
  if (/^د\.?\s/.test(clean)) return clean;
  return `د. ${clean}`;
}

export default function DoctorsClient({
  initialDoctors,
  specialties,
  systemUsers = [],
  currentUserId,
}: {
  initialDoctors: DoctorItem[];
  specialties: { id: string; name: string }[];
  systemUsers?: SystemUserOption[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [doctorsList, setDoctorsList] = useState<DoctorItem[]>(initialDoctors);
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<DoctorItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setDoctorsList(initialDoctors);
  }, [initialDoctors]);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    specialtyId: specialties[0]?.id || '',
    licenseNumber: '',
    deductConsumables: false,
    commissionType: 'PERCENTAGE',
    commissionValue: 50,
    linkedUserId: '',
    isActive: true,
  });

  const filteredDoctors = useMemo(() => {
    return filterAndRankByName(
      doctorsList,
      searchQuery,
      (d) => [d.fullName],
      (d) => [d.specialtyName, d.phone, d.licenseNumber, d.linkedUserEmail]
    );
  }, [doctorsList, searchQuery]);

  function openCreateModal() {
    setEditingDoctor(null);
    setError('');
    setForm({
      fullName: '',
      phone: '',
      specialtyId: specialties[0]?.id || '',
      licenseNumber: '',
      deductConsumables: false,
      commissionType: 'PERCENTAGE',
      commissionValue: 50,
      linkedUserId: '',
      isActive: true,
    });
    setShowModal(true);
  }

  function openEditModal(doc: DoctorItem) {
    setEditingDoctor(doc);
    setError('');
    setForm({
      fullName: doc.fullName,
      phone: doc.phone || '',
      specialtyId: doc.specialtyId || specialties[0]?.id || '',
      licenseNumber: doc.licenseNumber || '',
      deductConsumables: Boolean(doc.deductConsumables),
      commissionType: doc.commissionType || 'PERCENTAGE',
      commissionValue: Number(doc.commissionValue ?? 0),
      linkedUserId: doc.linkedUserId || '',
      isActive: doc.isActive ?? true,
    });
    setShowModal(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      if (editingDoctor) {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/doctors', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            id: editingDoctor.id,
            fullName: form.fullName,
            phone: form.phone,
            specialtyId: form.specialtyId,
            licenseNumber: form.licenseNumber,
            deductConsumables: form.deductConsumables,
            commissionType: form.commissionType,
            commissionValue: Number(form.commissionValue),
            linkedUserId: form.linkedUserId || null,
            isActive: form.isActive,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'تعذر تعديل بيانات الطبيب');
        }
        const specName =
          specialties.find((s) => s.id === form.specialtyId)?.name ||
          editingDoctor.specialtyName;
        const matchedUser = systemUsers.find((u) => u.id === form.linkedUserId);
        setDoctorsList((prev) =>
          prev.map((d) =>
            d.id === editingDoctor.id
              ? {
                  ...d,
                  fullName: form.fullName.trim(),
                  phone: form.phone.trim(),
                  specialtyId: form.specialtyId,
                  specialtyName: specName,
                  licenseNumber: form.licenseNumber.trim(),
                  deductConsumables: form.deductConsumables,
                  commissionType: form.commissionType,
                  commissionValue: Number(form.commissionValue),
                  linkedUserId: form.linkedUserId || '',
                  linkedUserName: matchedUser?.name || '',
                  linkedUserEmail: matchedUser?.email || '',
                  isActive: form.isActive,
                }
              : d
          )
        );
        setShowModal(false);
        setEditingDoctor(null);
        setSuccessMsg(`تم تحديث بيانات الطبيب (${form.fullName}) بنجاح`);
        router.refresh();
      } else {
        await createDoctor({
          fullName: form.fullName,
          phone: form.phone,
          specialtyId: form.specialtyId,
          commissionType: form.commissionType,
          commissionValue: Number(form.commissionValue),
          userId: currentUserId,
          linkedUserId: form.linkedUserId || null,
        });
        setShowModal(false);
        setSuccessMsg(`تم إضافة الطبيب (${form.fullName}) بنجاح`);
        router.refresh();
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ بيانات الطبيب'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Stethoscope className="w-7 h-7 text-teal-600" />
            إدارة الأطباء ونسب العمولات
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            بيانات الأطباء، التخصصات الطبية، وتعديل البيانات وقواعد احتساب الحصة المالية
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg font-medium flex items-center gap-2 shadow-sm transition cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          إضافة طبيب جديد
        </button>
      </div>

      {successMsg && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          placeholder="ابحث باسم الطبيب، التخصص، رقم الهاتف، أو رقم الترخيص..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full outline-none text-slate-700 text-sm"
        />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">اسم الطبيب</th>
              <th className="p-4">التخصص</th>
              <th className="p-4">حساب المستخدم (الكشف الطبي)</th>
              <th className="p-4">رقم الهاتف</th>
              <th className="p-4">الحالة</th>
              <th className="p-4 text-center">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredDoctors.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  لا يوجد أطباء مطابقون حالياً. اضغط على &quot;إضافة طبيب جديد&quot; للبدء.
                </td>
              </tr>
            ) : (
              filteredDoctors.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50 transition">
                  <td className="p-4">
                    <div className="font-bold text-slate-800">
                      {formatDoctorDisplayName(doc.fullName)}
                    </div>
                    {doc.licenseNumber && (
                      <div className="text-xs text-slate-400 font-mono mt-0.5">
                        ترخيص: {doc.licenseNumber}
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-slate-600">{doc.specialtyName}</td>
                  <td className="p-4">
                    {doc.linkedUserId ? (
                      <div className="space-y-0.5">
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                          <UserCheck className="w-3.5 h-3.5" />
                          {doc.linkedUserName || 'حساب مرتبط'}
                        </div>
                        {doc.linkedUserEmail && (
                          <div className="text-[11px] text-slate-400 font-mono" dir="ltr">
                            {doc.linkedUserEmail}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">غير مرتبط بمستخدم</span>
                    )}
                  </td>
                  <td className="p-4 text-slate-600">
                    <span className="inline-flex items-center gap-1.5" dir="ltr">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {doc.phone || '—'}
                    </span>
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                        doc.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {doc.isActive ? 'نشط' : 'غير نشط'}
                    </span>
                  </td>
                  <td className="p-4 text-center">
                    <button
                      type="button"
                      onClick={() => openEditModal(doc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 hover:text-teal-700 text-slate-700 text-xs font-semibold transition cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      تعديل
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-xl font-bold text-slate-800">
                {editingDoctor ? 'تعديل بيانات الطبيب' : 'إضافة طبيب جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  اسم الطبيب بالكامل *
                </label>
                <input
                  required
                  type="text"
                  placeholder="مثال: أحمد محمود"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    التخصص الطبي *
                  </label>
                  <select
                    required
                    value={form.specialtyId}
                    onChange={(e) =>
                      setForm({ ...form, specialtyId: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500 bg-white"
                  >
                    <option value="">-- اختر التخصص --</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    رقم الهاتف
                  </label>
                  <input
                    type="tel"
                    placeholder="01xxxxxxxxx"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              {editingDoctor && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      رقم الترخيص الطبي
                    </label>
                    <input
                      type="text"
                      placeholder="مثال: LIC-4452"
                      value={form.licenseNumber}
                      onChange={(e) =>
                        setForm({ ...form, licenseNumber: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      حالة الطبيب
                    </label>
                    <select
                      value={form.isActive ? 'ACTIVE' : 'INACTIVE'}
                      onChange={(e) =>
                        setForm({ ...form, isActive: e.target.value === 'ACTIVE' })
                      }
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500 bg-white"
                    >
                      <option value="ACTIVE">نشط</option>
                      <option value="INACTIVE">غير نشط (موقوف)</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    نظام العمولة *
                  </label>
                  <select
                    value={form.commissionType}
                    onChange={(e) =>
                      setForm({ ...form, commissionType: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500 bg-white"
                  >
                    <option value="PERCENTAGE">نسبة مئوية (%)</option>
                    <option value="FIXED">مبلغ ثابت لكل كشف</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {form.commissionType === 'PERCENTAGE'
                      ? 'النسبة (%)'
                      : 'المبلغ (ج.م)'}{' '}
                    *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={form.commissionType === 'PERCENTAGE' ? 100 : undefined}
                    step="0.01"
                    value={form.commissionValue}
                    onChange={(e) =>
                      setForm({ ...form, commissionValue: Number(e.target.value) })
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  ربط بحساب مستخدم على البرنامج (لظهور مواعيده تلقائياً بشاشة الكشف)
                </label>
                <select
                  value={form.linkedUserId}
                  onChange={(e) =>
                    setForm({ ...form, linkedUserId: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500 bg-white"
                >
                  <option value="">-- بدون ربط بمستخدم حالياً --</option>
                  {systemUsers.map((u) => {
                    const takenByOther = doctorsList.find(
                      (d) =>
                        d.linkedUserId === u.id &&
                        d.id !== editingDoctor?.id
                    );
                    return (
                      <option
                        key={u.id}
                        value={u.id}
                        disabled={Boolean(takenByOther)}
                      >
                        {u.name} ({u.email})
                        {takenByOther ? ` — مرتبط بـ ${takenByOther.fullName}` : ''}
                      </option>
                    );
                  })}
                </select>
                <p className="text-xs text-slate-500 mt-1">
                  عند دخول الطبيب بهذا الحساب، تظهر له قائمة مواعيده ويُفتح المريض الحالي تلقائياً في شاشة الكشف الطبي.
                </p>
              </div>

              {editingDoctor && (
                <label className="flex items-center gap-2.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.deductConsumables}
                    onChange={(e) =>
                      setForm({ ...form, deductConsumables: e.target.checked })
                    }
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>خصم تكلفة المستلزمات الطبية من مستحقات الطبيب</span>
                </label>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? 'جاري الحفظ...'
                    : editingDoctor
                    ? 'حفظ التعديلات'
                    : 'حفظ بيانات الطبيب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}