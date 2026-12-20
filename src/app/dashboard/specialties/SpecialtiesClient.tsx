'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createSpecialty } from '@/actions/specialties';
import { AlertCircle, Building2, CheckCircle2, Plus, X } from 'lucide-react';

export default function SpecialtiesClient({
  specialties,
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
  currentUserId: string;
}) {
  const router = useRouter();
  const [showSpecModal, setShowSpecModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [specForm, setSpecForm] = useState({ name: '', description: '' });

  async function handleAddSpecialty(e: React.FormEvent) {
    e.preventDefault();
    if (!specForm.name.trim()) {
      setError('يرجى إدخال اسم التخصص الطبي.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await createSpecialty({ ...specForm, userId: currentUserId });
      const addedName = specForm.name.trim();
      setShowSpecModal(false);
      setSpecForm({ name: '', description: '' });
      setSuccessMsg(`تمت إضافة التخصص «${addedName}» بنجاح`);
      setTimeout(() => setSuccessMsg(''), 4000);
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'تعذر إضافة التخصص الطبي');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">التخصصات الطبية</h1>
            <p className="text-slate-500 text-xs mt-0.5">
              إدارة الأقسام والتخصصات الطبية المعتمدة داخل المركز
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setError('');
            setShowSpecModal(true);
          }}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          تخصص جديد
        </button>
      </div>

      {successMsg && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Specialties Grid */}
      {specialties.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-12 text-center space-y-3">
          <p className="text-sm font-bold text-slate-600">
            لا توجد تخصصات طبية مضافة بعد
          </p>
          <button
            type="button"
            onClick={() => {
              setError('');
              setShowSpecModal(true);
            }}
            className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            إضافة أول تخصص
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {specialties.map((spec) => (
            <div
              key={spec.id}
              className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3"
            >
              <div className="flex justify-between items-start gap-2">
                <h3 className="font-black text-slate-900 text-base">{spec.name}</h3>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                    spec.isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {spec.isActive ? 'نشط' : 'غير نشط'}
                </span>
              </div>
              <p className="text-xs text-slate-500 min-h-8 leading-relaxed">
                {spec.description || 'عيادة تخصصية بالمركز الطبي'}
              </p>
              <div className="pt-3 border-t border-slate-100 flex items-center gap-5 text-xs text-slate-600">
                <span>
                  الأطباء:{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {spec.doctorsCount}
                  </strong>
                </span>
                <span>
                  الخدمات المرتبطة:{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {spec.servicesCount}
                  </strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Specialty Modal */}
      {showSpecModal && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">إضافة تخصص طبي جديد</h2>
              <button
                type="button"
                onClick={() => setShowSpecModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSpecialty} className="p-6 space-y-4">
              {error && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم التخصص *
                </label>
                <input
                  required
                  type="text"
                  placeholder="مثال: الباطنة والجهاز الهضمي"
                  value={specForm.name}
                  onChange={(e) => setSpecForm({ ...specForm, name: e.target.value })}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  وصف مختصر
                </label>
                <input
                  type="text"
                  placeholder="وصف موجز للقسم أو العيادة"
                  value={specForm.description}
                  onChange={(e) =>
                    setSpecForm({ ...specForm, description: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowSpecModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {loading ? 'جاري الحفظ...' : 'حفظ التخصص'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}