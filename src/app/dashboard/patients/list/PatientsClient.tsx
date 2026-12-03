'use client';

import { useState } from 'react';
import { createPatient } from '@/actions/patients';
import { Users, UserPlus, Search, Phone, FileText, AlertCircle } from 'lucide-react';

interface PatientItem {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  gender: string | null;
  allergies: string | null;
  medicalHistory: string | null;
  _count: { appointments: number; invoices: number };
}

export default function PatientsClient({
  initialPatients,
  currentUserId,
}: {
  initialPatients: PatientItem[];
  currentUserId: string;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    gender: 'MALE',
    birthDate: '',
    nationalId: '',
    address: '',
    allergies: '',
    medicalHistory: '',
  });

  const filteredPatients = initialPatients.filter(
    (p) =>
      p.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.phone.includes(searchQuery) ||
      p.fileNumber.toLowerCase().includes(searchQuery.toLowerCase())
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await createPatient({ ...form, userId: currentUserId });
      setShowModal(false);
      setForm({
        fullName: '',
        phone: '',
        gender: 'MALE',
        birthDate: '',
        nationalId: '',
        address: '',
        allergies: '',
        medicalHistory: '',
      });
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء تسجيل المريض');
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
            تسجيل المرضى الجدد، البحث السريع برقم الملف أو الهاتف، ومتابعة التاريخ المرضي
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg font-medium flex items-center gap-2 shadow-sm transition"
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
          placeholder="ابحث باسم المريض، رقم الهاتف، أو رقم الملف الطبي (مثل PT-01001)..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full outline-none text-slate-700 text-sm"
        />
      </div>

      {/* جدول المرضى */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">رقم الملف</th>
              <th className="p-4">اسم المريض</th>
              <th className="p-4">رقم الهاتف</th>
              <th className="p-4">تنبيهات الحساسية</th>
              <th className="p-4">الزيارات / الفواتير</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredPatients.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-slate-400">
                  لا يوجد مرضى مطابقون للبحث حالياً. اضغط على "تسجيل مريض جديد" للبدء.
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
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* نافذة تسجيل مريض جديد */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h2 className="text-xl font-bold text-slate-800">تسجيل ملف مريض جديد</h2>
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
                  {loading ? 'جاري الحفظ...' : 'حفظ ملف المريض'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
