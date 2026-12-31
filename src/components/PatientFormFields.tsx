'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { LEAD_SOURCES } from '@/lib/crm';
import { getAuthHeaders } from '@/lib/firebase';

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

interface LeadSourceOption {
  id: string;
  label: string;
  isCustom?: boolean;
}

interface PatientFormFieldsProps {
  form: PatientFormValues;
  onChange: (next: PatientFormValues) => void;
}

const ADD_NEW_SENTINEL = '__ADD_NEW_OPTION__';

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

  const [leadSourceOptions, setLeadSourceOptions] = useState<LeadSourceOption[]>(
    () => LEAD_SOURCES.map((s) => ({ id: s.id, label: s.label, isCustom: false }))
  );
  const [addressOptions, setAddressOptions] = useState<string[]>([]);

  const [addingField, setAddingField] = useState<'leadSource' | 'address' | null>(
    null
  );
  const [newOptionText, setNewOptionText] = useState('');
  const [savingOption, setSavingOption] = useState(false);
  const [optionError, setOptionError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadOptions() {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/patients/options', { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (Array.isArray(data?.leadSources) && data.leadSources.length > 0) {
          setLeadSourceOptions(data.leadSources);
        }
        if (Array.isArray(data?.addresses)) {
          setAddressOptions(data.addresses);
        }
      } catch {
        // Fallback to built-in options silently
      }
    }
    loadOptions();
    return () => {
      cancelled = true;
    };
  }, []);

  // Ensure current edited values always appear in their dropdowns
  const resolvedLeadSourceOptions = useMemo(() => {
    const val = (form.leadSource || '').trim();
    if (!val) return leadSourceOptions;
    const exists = leadSourceOptions.some((o) => o.id === val || o.label === val);
    if (exists) return leadSourceOptions;
    return [...leadSourceOptions, { id: val, label: val, isCustom: true }];
  }, [leadSourceOptions, form.leadSource]);

  const resolvedAddressOptions = useMemo(() => {
    const val = (form.address || '').trim();
    if (!val) return addressOptions;
    const exists = addressOptions.some(
      (a) => a.toLowerCase() === val.toLowerCase()
    );
    if (exists) return addressOptions;
    return [val, ...addressOptions];
  }, [addressOptions, form.address]);

  const openAddInline = (field: 'leadSource' | 'address') => {
    setAddingField(field);
    setNewOptionText('');
    setOptionError('');
  };

  const closeAddInline = () => {
    setAddingField(null);
    setNewOptionText('');
    setOptionError('');
  };

  const handleSaveNewOption = async () => {
    if (!addingField) return;
    const trimmed = newOptionText.trim();
    if (trimmed.length < 2) {
      setOptionError('يرجى كتابة اسم واضح لا يقل عن حرفين');
      return;
    }

    setSavingOption(true);
    setOptionError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/patients/options', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          field: addingField,
          label: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر إضافة العنصر الجديد');
      }

      if (Array.isArray(data?.leadSources)) {
        setLeadSourceOptions(data.leadSources);
      }
      if (Array.isArray(data?.addresses)) {
        setAddressOptions(data.addresses);
      }

      const selectedVal = data?.item?.id || trimmed;
      if (addingField === 'leadSource') {
        onChange({ ...form, leadSource: selectedVal });
      } else {
        onChange({ ...form, address: selectedVal });
      }
      closeAddInline();
    } catch (err: unknown) {
      setOptionError(
        err instanceof Error ? err.message : 'تعذر حفظ العنصر الجديد'
      );
    } finally {
      setSavingOption(false);
    }
  };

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

        {/* مصدر وصول المريض - قائمة منسدلة مع إمكانية إضافة عنصر جديد */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            مصدر وصول المريض (التسويق)
          </label>
          <div className="flex items-center gap-1.5">
            <select
              value={form.leadSource}
              onChange={(e) => {
                if (e.target.value === ADD_NEW_SENTINEL) {
                  openAddInline('leadSource');
                  return;
                }
                onChange({ ...form, leadSource: e.target.value });
              }}
              className="flex-1 min-w-0 border border-slate-300 rounded-xl p-2.5 text-xs bg-white outline-none focus:border-emerald-500"
            >
              <option value="">-- اختر مصدر المعرفة بالمركز --</option>
              {resolvedLeadSourceOptions.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.label}
                </option>
              ))}
              <option value={ADD_NEW_SENTINEL}>+ إضافة مصدر جديد للقائمة...</option>
            </select>
            <button
              type="button"
              onClick={() =>
                addingField === 'leadSource'
                  ? closeAddInline()
                  : openAddInline('leadSource')
              }
              title="إضافة مصدر جديد للقائمة"
              aria-label="إضافة مصدر جديد للقائمة"
              className="w-9 h-9 shrink-0 rounded-xl border border-slate-300 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-400 text-slate-700 hover:text-emerald-700 flex items-center justify-center transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {addingField === 'leadSource' && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-emerald-900">
              إضافة مصدر وصول جديد (يُحفظ في القائمة ويبقى متاحاً بالتسويق والتقارير)
            </span>
            <button
              type="button"
              onClick={closeAddInline}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              autoFocus
              value={newOptionText}
              onChange={(e) => {
                setNewOptionText(e.target.value);
                setOptionError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveNewOption();
                }
              }}
              placeholder="مثال: تعاقد شركة، طبيب محوّل، لافتة الشارع..."
              className="flex-1 bg-white border border-emerald-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-emerald-600"
            />
            <button
              type="button"
              disabled={savingOption}
              onClick={handleSaveNewOption}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {savingOption ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              إضافة
            </button>
          </div>
          {optionError && (
            <p className="text-[11px] font-semibold text-rose-600">{optionError}</p>
          )}
        </div>
      )}

      {/* العنوان - قائمة منسدلة مع إمكانية إضافة عنوان جديد */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-slate-700">
          العنوان
        </label>
        <div className="flex items-center gap-1.5">
          <select
            value={form.address}
            onChange={(e) => {
              if (e.target.value === ADD_NEW_SENTINEL) {
                openAddInline('address');
                return;
              }
              onChange({ ...form, address: e.target.value });
            }}
            className="flex-1 min-w-0 border border-slate-300 rounded-xl p-2.5 text-xs bg-white outline-none focus:border-emerald-500"
          >
            <option value="">-- اختر المدينة / المنطقة / العنوان --</option>
            {resolvedAddressOptions.map((addr) => (
              <option key={addr} value={addr}>
                {addr}
              </option>
            ))}
            <option value={ADD_NEW_SENTINEL}>+ إضافة عنوان جديد للقائمة...</option>
          </select>
          <button
            type="button"
            onClick={() =>
              addingField === 'address'
                ? closeAddInline()
                : openAddInline('address')
            }
            title="إضافة عنوان جديد للقائمة"
            aria-label="إضافة عنوان جديد للقائمة"
            className="w-9 h-9 shrink-0 rounded-xl border border-slate-300 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-400 text-slate-700 hover:text-emerald-700 flex items-center justify-center transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {addingField === 'address' && (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-900">
                إضافة عنوان / منطقة جديدة للقائمة
              </span>
              <button
                type="button"
                onClick={closeAddInline}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={newOptionText}
                onChange={(e) => {
                  setNewOptionText(e.target.value);
                  setOptionError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveNewOption();
                  }
                }}
                placeholder="مثال: مدينة نصر، المعادي، التجمع الخامس..."
                className="flex-1 bg-white border border-emerald-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                disabled={savingOption}
                onClick={handleSaveNewOption}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                {savingOption ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                إضافة
              </button>
            </div>
            {optionError && (
              <p className="text-[11px] font-semibold text-rose-600">{optionError}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
