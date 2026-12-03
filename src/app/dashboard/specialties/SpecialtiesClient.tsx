'use client';

import { useState } from 'react';
import { createSpecialty, createService } from '@/actions/specialties';
import { Building2, Plus, Layers, Tag } from 'lucide-react';

export default function SpecialtiesClient({
  specialties,
  services,
  currentUserId,
}: {
  specialties: {
    id: string;
    name: string;
    description: string;
    isActive: boolean;
    doctorsCount: number;
    servicesCount: number;
  }[];
  services: {
    id: string;
    name: string;
    specialtyId: string;
    specialtyName: string;
    price: number;
    type: string;
    isActive: boolean;
  }[];
  currentUserId: string;
}) {
  const [tab, setTab] = useState<'SPECIALTIES' | 'SERVICES'>('SPECIALTIES');
  const [showSpecModal, setShowSpecModal] = useState(false);
  const [showSrvModal, setShowSrvModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [specForm, setSpecForm] = useState({ name: '', description: '' });
  const [srvForm, setSrvForm] = useState({
    name: '',
    specialtyId: specialties[0]?.id || '',
    price: 200,
    type: 'CONSULTATION',
  });

  async function handleAddSpecialty(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await createSpecialty({ ...specForm, userId: currentUserId });
      setShowSpecModal(false);
      setSpecForm({ name: '', description: '' });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await createService({
        ...srvForm,
        price: Number(srvForm.price),
        userId: currentUserId,
      });
      setShowSrvModal(false);
      setSrvForm({
        name: '',
        specialtyId: specialties[0]?.id || '',
        price: 200,
        type: 'CONSULTATION',
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Building2 className="w-7 h-7 text-teal-600" />
            العيادات والتخصصات والخدمات الطبية
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            إدارة الأقسام الطبية، تسعير الكشوفات والإجراءات، وربط الخدمات بالتخصصات
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => {
              setError('');
              setShowSpecModal(true);
            }}
            className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> تخصص جديد
          </button>
          <button
            onClick={() => {
              setError('');
              setShowSrvModal(true);
            }}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> خدمة طبية جديدة
          </button>
        </div>
      </div>

      {/* التبويبات */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('SPECIALTIES')}
          className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition ${
            tab === 'SPECIALTIES'
              ? 'bg-teal-50 text-teal-700'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" /> التخصصات الطبية ({specialties.length})
        </button>
        <button
          onClick={() => setTab('SERVICES')}
          className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition ${
            tab === 'SERVICES'
              ? 'bg-teal-50 text-teal-700'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Tag className="w-4 h-4" /> الخدمات والأسعار ({services.length})
        </button>
      </div>

      {tab === 'SPECIALTIES' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {specialties.map((spec) => (
            <div
              key={spec.id}
              className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3"
            >
              <div className="flex justify-between items-start">
                <h3 className="font-bold text-slate-800 text-lg">{spec.name}</h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700">
                  نشط
                </span>
              </div>
              <p className="text-xs text-slate-500 min-h-8">
                {spec.description || 'عيادة تخصصية بالمركز الطبي'}
              </p>
              <div className="pt-3 border-t border-slate-100 flex justify-between text-xs text-slate-600">
                <span>الأطباء: <strong>{spec.doctorsCount}</strong></span>
                <span>الخدمات المسعّرة: <strong>{spec.servicesCount}</strong></span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
              <tr>
                <th className="p-4">اسم الخدمة</th>
                <th className="p-4">التخصص التابع</th>
                <th className="p-4">التصنيف</th>
                <th className="p-4">السعر الرسمي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {services.map((srv) => (
                <tr key={srv.id} className="hover:bg-slate-50">
                  <td className="p-4 font-bold text-slate-800">{srv.name}</td>
                  <td className="p-4 text-slate-600">{srv.specialtyName}</td>
                  <td className="p-4 text-slate-500">{srv.type}</td>
                  <td className="p-4 font-mono font-bold text-teal-700">
                    {srv.price.toFixed(2)} ج.م
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* نافذة إضافة تخصص */}
      {showSpecModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-800">إضافة تخصص طبي جديد</h2>
            {error && <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">{error}</div>}
            <form onSubmit={handleAddSpecialty} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">اسم التخصص *</label>
                <input
                  required
                  type="text"
                  placeholder="مثال: الباطنة والجهاز الهضمي"
                  value={specForm.name}
                  onChange={(e) => setSpecForm({ ...specForm, name: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">وصف مختصر</label>
                <input
                  type="text"
                  value={specForm.description}
                  onChange={(e) => setSpecForm({ ...specForm, description: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSpecModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-slate-800 text-white px-5 py-2 rounded-lg text-sm font-medium"
                >
                  {loading ? 'جاري الحفظ...' : 'حفظ التخصص'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة إضافة خدمة */}
      {showSrvModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-800">إضافة خدمة طبية جديدة</h2>
            {error && <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">{error}</div>}
            <form onSubmit={handleAddService} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">التخصص *</label>
                <select
                  required
                  value={srvForm.specialtyId}
                  onChange={(e) => setSrvForm({ ...srvForm, specialtyId: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                >
                  <option value="">-- اختر التخصص --</option>
                  {specialties.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">اسم الخدمة *</label>
                <input
                  required
                  type="text"
                  placeholder="مثال: كشف استشاري / سونار / حشو عصب"
                  value={srvForm.name}
                  onChange={(e) => setSrvForm({ ...srvForm, name: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">السعر (ج.م) *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={srvForm.price}
                    onChange={(e) => setSrvForm({ ...srvForm, price: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">النوع</label>
                  <select
                    value={srvForm.type}
                    onChange={(e) => setSrvForm({ ...srvForm, type: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  >
                    <option value="CONSULTATION">كشف</option>
                    <option value="FOLLOW_UP">إعادة / متابعة</option>
                    <option value="PROCEDURE">إجراء طبي / جلسة</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSrvModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-teal-600 text-white px-5 py-2 rounded-lg text-sm font-medium"
                >
                  {loading ? 'جاري الحفظ...' : 'حفظ الخدمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}