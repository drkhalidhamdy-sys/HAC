'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPatient } from '@/actions/patients';
import { getAuthHeaders } from '@/lib/firebase';
import { filterAndRankByName } from '@/lib/name-search';
import {
  Users,
  UserPlus,
  Search,
  Phone,
  FileText,
  AlertCircle,
  Pencil,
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
  _count: { appointments: number; invoices: number };
}

const EMPTY_FORM = {
  fullName: '',
  phone: '',
  gender: 'MALE',
  birthDate: '',
  nationalId: '',
  address: '',
  leadSource: '',
  allergies: '',
  medicalHistory: '',
};

export default function PatientsClient({
  initialPatients,
  currentUserId,
}: {
  initialPatients: PatientItem[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);

  const filteredPatients = filterAndRankByName(
    initialPatients,
    searchQuery,
    (p) => [p.fullName],
    (p) => [p.phone, p.fileNumber]
  );

  function openCreateModal() {
    setEditingPatient(null);
    setError('');
    setForm(EMPTY_FORM);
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
      leadSource: patient.leadSource || '',
      allergies: patient.allergies || '',
      medicalHistory: patient.medicalHistory || '',
    });
    setShowModal(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (editingPatient) {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/patients', {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingPatient.id,
            ...form,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'تعذر تعديل بيانات المريض');
        }
      } else {
        await createPatient({ ...form, userId: currentUserId });
      }
      setShowModal(false);
      setEditingPatient(null);
      setForm(EMPTY_FORM);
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
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-7 h-7 text-teal-600" />
            سجل المرضى والملفات الطبية (EMR)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            تسجيل وتعديل بيانات المرضى، البحث السريع برقم الملف أو الهاتف، ومتابعة التاريخ المرضي
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg font-medium flex items-center gap-2 shadow-sm transition cursor-pointer"
        >
          <UserPlus className="w-5 h-5" />
          تسجيل مريض جديد
        </button>
      </div>

      {/* شريط البحث السريع */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
        <Search className="w-5 h-5 text-slate-400" />
        <input
          type="text"
          placeholder="ابحث باسم المريض، رقم الهاتف، أو رقم الملف الطبي (مثل PT-00001)..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full outline-none text-slate-700 text-sm"
        />
      </div>

      {/* جدول المرضى */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">رقم الملف</th>
              <th className="p-4">اسم المريض</th>
              <th className="p-4">رقم الهاتف</th>
              <th className="p-4">تنبيهات الحساسية</th>
              <th className="p-4">الزيارات / الفواتير</th>
              <th className="p-4">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredPatients.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  لا يوجد مرضى مطابقون للبحث حالياً. اضغط على «تسجيل مريض جديد» للبدء.
                </td>
              </tr>
            ) : (
              filteredPatients.map((patient) => (
                <tr key={patient.id} className="hover:bg-slate-50 transition">
                  <td className="p-4 font-mono font-semibold text-teal-700">
                    {patient.fileNumber}
                  </td>
                  <td className="p-4 font-medium text-slate-800">{patient.fullName}</td>
                  <td className="p-4 text-slate-600 flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-slate-400" />
                    <span dir="ltr">{patient.phone}</span>
                  </td>
                  <td className="p-4">
                    {patient.allergies ? (
                      <span className="inline-flex items-center gap-1 bg-rose-50 text-rose-700 px-2.5 py-1 rounded-full text-xs font-medium">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {patient.allergies}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">لا يوجد</span>
                    )}
                  </td>
                  <td className="p-4 text-slate-600">
                    <span className="inline-flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-md text-xs">
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      {patient._count.appointments} زيارة • {patient._count.invoices} فاتورة
                    </span>
                  </td>
                  <td className="p-4">
                    <button
                      type="button"
                      onClick={() => openEditModal(patient)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-700 hover:bg-teal-50/60 transition cursor-pointer"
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

      {/* نافذة تسجيل / تعديل مريض */}
      {showModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => {
            setShowModal(false);
            setEditingPatient(null);
          }}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-bold text-slate-800">
              {editingPatient ? 'تعديل بيانات المريض' : 'تسجيل ملف مريض جديد'}
            </h2>
            {error && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">{error}</div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    الاسم الرباعي للمريض *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    رقم الهاتف *
                  </label>
                  <input
                    required
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">النوع</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  >
                    <option value="MALE">ذكر</option>
                    <option value="FEMALE">أنثى</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    تاريخ الميلاد
                  </label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    الرقم القومي
                  </label>
                  <input
                    type="text"
                    value={form.nationalId}
                    onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    العنوان
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  حساسية من أدوية أو أطعمة (تنبيه طبي)
                </label>
                <input
                  type="text"
                  placeholder="مثال: حساسية البنسلين..."
                  value={form.allergies}
                  onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  التاريخ المرضي المزمن
                </label>
                <textarea
                  rows={2}
                  placeholder="ضغط، سكري، عمليات سابقة..."
                  value={form.medicalHistory}
                  onChange={(e) => setForm({ ...form, medicalHistory: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setEditingPatient(null);
                  }}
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
