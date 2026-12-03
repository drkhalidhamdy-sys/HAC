'use client';

import { useState } from 'react';
import { createDoctor } from '@/actions/doctors';
import { Stethoscope, Plus, Phone, Percent, BadgeDollarSign } from 'lucide-react';

interface DoctorItem {
  id: string;
  fullName: string;
  phone: string;
  specialtyId: string;
  specialtyName: string;
  commissionType: string;
  commissionValue: number;
  isActive: boolean;
}

export default function DoctorsClient({
  initialDoctors,
  specialties,
  currentUserId,
}: {
  initialDoctors: DoctorItem[];
  specialties: { id: string; name: string }[];
  currentUserId: string;
}) {
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    specialtyId: specialties[0]?.id || '',
    commissionType: 'PERCENTAGE',
    commissionValue: 50,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await createDoctor({
        ...form,
        commissionValue: Number(form.commissionValue),
        userId: currentUserId,
      });
      setShowModal(false);
      setForm({
        fullName: '',
        phone: '',
        specialtyId: specialties[0]?.id || '',
        commissionType: 'PERCENTAGE',
        commissionValue: 50,
      });
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء إضافة الطبيب');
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
            بيانات الأطباء، التخصصات الطبية، وقواعد احتساب الحصة المالية من الكشوفات والخدمات
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg font-medium flex items-center gap-2 shadow-sm transition"
        >
          <Plus className="w-5 h-5" />
          إضافة طبيب جديد
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">اسم الطبيب</th>
              <th className="p-4">التخصص</th>
              <th className="p-4">رقم الهاتف</th>
              <th className="p-4">نظام العمولة</th>
              <th className="p-4">قيمة / نسبة الاستحقاق</th>
              <th className="p-4">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {initialDoctors.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  لا يوجد أطباء مسجلون حالياً. اضغط على "إضافة طبيب جديد" للبدء.
                </td>
              </tr>
            ) : (
              initialDoctors.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50 transition">
                  <td className="p-4 font-bold text-slate-800">د. {doc.fullName}</td>
                  <td className="p-4 text-slate-600">{doc.specialtyName}</td>
                  <td className="p-4 text-slate-600">
                    <span className="inline-flex items-center gap-1.5" dir="ltr">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {doc.phone || '—'}
                    </span>
                  </td>
                  <td className="p-4">
                    {doc.commissionType === 'PERCENTAGE' ? (
                      <span className="inline-flex items-center gap-1 bg-teal-50 text-teal-700 px-2.5 py-1 rounded-full text-xs font-medium">
                        <Percent className="w-3.5 h-3.5" /> نسبة مئوية
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-full text-xs font-medium">
                        <BadgeDollarSign className="w-3.5 h-3.5" /> مبلغ ثابت
                      </span>
                    )}
                  </td>
                  <td className="p-4 font-mono font-bold text-slate-800">
                    {doc.commissionType === 'PERCENTAGE'
                      ? `${doc.commissionValue}%`
                      : `${doc.commissionValue.toFixed(2)} ج.م`}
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
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h2 className="text-xl font-bold text-slate-800">إضافة طبيب جديد</h2>
            {error && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">{error}</div>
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
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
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
                    onChange={(e) => setForm({ ...form, specialtyId: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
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
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    نظام العمولة *
                  </label>
                  <select
                    value={form.commissionType}
                    onChange={(e) => setForm({ ...form, commissionType: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  >
                    <option value="PERCENTAGE">نسبة مئوية (%)</option>
                    <option value="FIXED">مبلغ ثابت لكل كشف</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {form.commissionType === 'PERCENTAGE' ? 'النسبة (%)' : 'المبلغ (ج.م)'} *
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
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
                >
                  {loading ? 'جاري الحفظ...' : 'حفظ بيانات الطبيب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}