'use client';

import { LEAD_SOURCES } from '@/lib/crm';

export interface PatientFormValues {
  fullName: string;
  phone: string;
  gender: 'MALE' | 'FEMALE';
  birthDate: string;
  nationalId: string;
  address: string;
  leadSource: string;
  allergies: string;
  medicalHistory: string;
}

export const EMPTY_PATIENT_FORM: PatientFormValues = {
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

interface PatientFormFieldsProps {
  form: PatientFormValues;
  onChange: (next: PatientFormValues) => void;
}

function computeAgeLabel(birthDate: string): string {
  if (!birthDate) return '';
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return '';
  const today = new Date();
  let years = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    years -= 1;
  }
  if (years < 0 || years > 130) return '';
  return `${years} سنة`;
}

export default function PatientFormFields({
  form,
  onChange,
}: PatientFormFieldsProps) {
  const ageLabel = computeAgeLabel(form.birthDate);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            الاسم الرباعي للمريض *
          </label>
          <input
            required
            type="text"
            placeholder="الاسم الثلاثي أو الرباعي"
            value={form.fullName}
            onChange={(e) => onChange({ ...form, fullName: e.target.value })}
            className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            رقم الهاتف *
          </label>
          <input
            required
            type="tel"
            dir="ltr"
            placeholder="01xxxxxxxxx"
            value={form.phone}
            onChange={(e) => onChange({ ...form, phone: e.target.value })}
            className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500 text-right font-mono"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            النوع
          </label>
          <select
            value={form.gender}
            onChange={(e) =>
              onChange({
                ...form,
                gender: e.target.value === 'FEMALE' ? 'FEMALE' : 'MALE',
              })
            }
            className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white outline-none focus:border-emerald-500"
          >
            <option value="MALE">ذكر</option>
            <option value="FEMALE">أنثى</option>
          </select>
        </div>
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
            <span>تاريخ الميلاد</span>
            {ageLabel && (
              <span className="text-[11px] font-bold text-emerald-700">
                العمر: {ageLabel}
              </span>
            )}
          </label>
          <input
            type="date"
            value={form.birthDate}
            onChange={(e) => onChange({ ...form, birthDate: e.target.value })}
            className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            الرقم القومي / الهوية
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="اختياري"
            value={form.nationalId}
            onChange={(e) => onChange({ ...form, nationalId: e.target.value })}
            className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500 text-right font-mono"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            مصدر وصول المريض (التسويق)
          </label>
          <select
            value={form.leadSource}
            onChange={(e) => onChange({ ...form, leadSource: e.target.value })}
            className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white outline-none focus:border-emerald-500"
          >
            <option value="">-- اختر مصدر المعرفة بالمركز --</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src.id} value={src.id}>
                {src.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          العنوان
        </label>
        <input
          type="text"
          placeholder="المدينة / المنطقة / العنوان التفصيلي..."
          value={form.address}
          onChange={(e) => onChange({ ...form, address: e.target.value })}
          className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          حساسية من أدوية أو أطعمة (تنبيه طبي)
        </label>
        <input
          type="text"
          placeholder="مثال: حساسية البنسلين..."
          value={form.allergies}
          onChange={(e) => onChange({ ...form, allergies: e.target.value })}
          className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          التاريخ المرضي المزمن
        </label>
        <textarea
          rows={2}
          placeholder="ضغط، سكري، عمليات سابقة..."
          value={form.medicalHistory}
          onChange={(e) =>
            onChange({ ...form, medicalHistory: e.target.value })
          }
          className="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500"
        />
      </div>
    </div>
  );
}
