'use client';

import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Droplets,
  HeartPulse,
  Pill,
  Save,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  BLOOD_TYPES,
  CHRONIC_CONDITION_LABELS,
  computeBmi,
  GeneralMedicalProfile,
} from '@/lib/specialty-emr';

interface GeneralMedicalProfilePanelProps {
  patientId: string;
  patientName: string;
  patientGender?: string;
  profile: GeneralMedicalProfile;
  onSaved: (updated: {
    generalMedicalProfile: GeneralMedicalProfile;
    allergies: string;
    chronicDiseases: string;
  }) => void;
}

export default function GeneralMedicalProfilePanel({
  patientId,
  patientName,
  patientGender,
  profile,
  onSaved,
}: GeneralMedicalProfilePanelProps) {
  const [form, setForm] = useState<GeneralMedicalProfile>(profile);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const bmi = computeBmi(form.vitals.weightKg, form.vitals.heightCm);
  const isFemale =
    patientGender === 'FEMALE' ||
    patientGender === 'أنثى' ||
    patientGender === 'انثى';

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/consultation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          patientId,
          generalMedicalProfile: form,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ الملف الطبي العام');
      }
      setForm(data.generalMedicalProfile);
      onSaved({
        generalMedicalProfile: data.generalMedicalProfile,
        allergies: data.allergies,
        chronicDiseases: data.chronicDiseases,
      });
      setStatusMsg({
        type: 'success',
        text: 'تم تحديث الملف الطبي العام والتاريخ المرضي للمريض بنجاح',
      });
    } catch (err: unknown) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ الملف العام',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-rose-600" />
            الملف الطبي العام للمريض — {patientName}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            بيانات مشتركة وموحدة تظهر لجميع الأطباء في كل التخصصات (الضغط، السكري، الحساسية، الأدوية المزمنة، العمليات السابقة)
            {form.updatedAt && (
              <span className="mr-2 text-slate-400">
                · آخر تحديث: {new Date(form.updatedAt).toLocaleDateString('ar-EG')}
                {form.updatedBy ? ` بواسطة ${form.updatedBy}` : ''}
              </span>
            )}
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-lg bg-[var(--hercules-sky,#0f766e)] hover:opacity-95 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'جاري الحفظ...' : 'حفظ الملف الطبي العام'}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Critical Alert Banner if Allergies Exist */}
      {form.allergies.trim() && (
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm">
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">تنبيه حساسية مسجل: </span>
            <span>{form.allergies}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Section 1: Chronic Diseases (BP, Diabetes, etc.) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 min-w-0 overflow-hidden">
          <div className="font-bold text-slate-800 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <Stethoscope className="w-4 h-4 text-teal-600 shrink-0" />
            <span>الأمراض المزمنة والتاريخ المرضي الأساسي</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CHRONIC_CONDITION_LABELS.map((item) => {
              const checked = form.conditions[item.key];
              return (
                <label
                  key={item.key}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-xs font-medium transition cursor-pointer min-w-0 ${
                    checked
                      ? 'bg-rose-50/70 border-rose-300 text-rose-900'
                      : 'bg-slate-50/50 border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        conditions: {
                          ...form.conditions,
                          [item.key]: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 shrink-0"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>

          {form.conditions.diabetes && (
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                نوع السكري
              </label>
              <select
                value={form.conditions.diabetesType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    conditions: {
                      ...form.conditions,
                      diabetesType: e.target.value,
                    },
                  })
                }
                className="w-full min-w-0 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-teal-500"
              >
                <option value="">-- اختر نوع السكري --</option>
                <option value="النوع الأول (Type 1)">النوع الأول (Type 1)</option>
                <option value="النوع الثاني (Type 2)">النوع الثاني (Type 2)</option>
                <option value="سكر حمل">سكر حمل</option>
                <option value="ما قبل السكري (Pre-diabetes)">ما قبل السكري (Pre-diabetes)</option>
              </select>
            </div>
          )}

          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              تفاصيل إضافية عن الأمراض المزمنة
            </label>
            <textarea
              rows={2}
              value={form.chronicDiseasesNotes}
              onChange={(e) =>
                setForm({ ...form, chronicDiseasesNotes: e.target.value })
              }
              placeholder="مثال: ضغط مرتفع منذ 5 سنوات منتظم على العلاج، سكر نوع ثاني..."
              className="w-full min-w-0 border border-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
            />
          </div>
        </div>

        {/* Section 2: Blood Pressure, Blood Sugar & Baseline Vitals */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="font-bold text-slate-800 text-sm flex items-center gap-2 min-w-0">
              <Activity className="w-4 h-4 text-rose-600 shrink-0" />
              <span>قياسات الضغط والسكر والعلامات الحيوية المرجعية</span>
            </div>
            {bmi && (
              <span className="text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                مؤشر الكتلة (BMI): <strong className="text-slate-900">{bmi}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                ضغط الدم (BP)
              </label>
              <input
                dir="ltr"
                value={form.vitals.bp}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, bp: e.target.value },
                  })
                }
                placeholder="120/80"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                السكر (mg/dL)
              </label>
              <input
                dir="ltr"
                value={form.vitals.bloodSugarRandom}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, bloodSugarRandom: e.target.value },
                  })
                }
                placeholder="110"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                التراكمي (HbA1c %)
              </label>
              <input
                dir="ltr"
                value={form.vitals.hba1c}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, hba1c: e.target.value },
                  })
                }
                placeholder="6.2%"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                النبض (Pulse)
              </label>
              <input
                dir="ltr"
                value={form.vitals.pulse}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, pulse: e.target.value },
                  })
                }
                placeholder="76"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                الحرارة (°C)
              </label>
              <input
                dir="ltr"
                value={form.vitals.temp}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, temp: e.target.value },
                  })
                }
                placeholder="37.0"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                الأكسجين (SpO2 %)
              </label>
              <input
                dir="ltr"
                value={form.vitals.spo2}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, spo2: e.target.value },
                  })
                }
                placeholder="98%"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                الوزن (Kg)
              </label>
              <input
                dir="ltr"
                value={form.vitals.weightKg}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, weightKg: e.target.value },
                  })
                }
                placeholder="75"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                الطول (cm)
              </label>
              <input
                dir="ltr"
                value={form.vitals.heightCm}
                onChange={(e) =>
                  setForm({
                    ...form,
                    vitals: { ...form.vitals, heightCm: e.target.value },
                  })
                }
                placeholder="172"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                فصيلة الدم
              </label>
              <select
                dir="ltr"
                value={form.bloodType}
                onChange={(e) =>
                  setForm({ ...form, bloodType: e.target.value })
                }
                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm bg-white outline-none focus:border-teal-500"
              >
                <option value="">غير محدد</option>
                {BLOOD_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                حالة التدخين
              </label>
              <select
                value={form.smokingStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    smokingStatus: e.target.value as GeneralMedicalProfile['smokingStatus'],
                  })
                }
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-teal-500"
              >
                <option value="">غير محدد</option>
                <option value="NON_SMOKER">غير مدخن</option>
                <option value="SMOKER">مدخن</option>
                <option value="EX_SMOKER">مدخن سابق</option>
              </select>
            </div>

            {isFemale && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  حالة الحمل / الرضاعة
                </label>
                <select
                  value={form.pregnancyStatus}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      pregnancyStatus:
                        e.target.value as GeneralMedicalProfile['pregnancyStatus'],
                    })
                  }
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-teal-500"
                >
                  <option value="">غير محدد</option>
                  <option value="NONE">لا يوجد حمل أو رضاعة</option>
                  <option value="PREGNANT">حامل حالياً</option>
                  <option value="BREASTFEEDING">رضاعة طبيعية</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Section 3: Allergies & Regular Medications */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="font-bold text-slate-800 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <Pill className="w-4 h-4 text-emerald-600" />
            الحساسية والأدوية المزمنة المنتظم عليها
          </div>

          <div>
            <label className="block text-xs font-semibold text-rose-700 mb-1">
              حساسية الأدوية أو الطعام أو التخدير (Allergies)
            </label>
            <textarea
              rows={2}
              value={form.allergies}
              onChange={(e) => setForm({ ...form, allergies: e.target.value })}
              placeholder="مثال: حساسية من البنسلين، السلفا، الأسبرين... (اتركه فارغاً إذا لا يوجد)"
              className="w-full border border-rose-200 bg-rose-50/20 rounded-lg p-2.5 text-sm outline-none focus:border-rose-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              الأدوية اليومية / المزمنة الحالية (Current Medications)
            </label>
            <textarea
              rows={3}
              value={form.currentMedications}
              onChange={(e) =>
                setForm({ ...form, currentMedications: e.target.value })
              }
              placeholder="مثال: Concor 5mg صباحاً، Glucophage 1000mg بعد الغداء، Aspocid 75mg..."
              className="w-full border border-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
            />
          </div>
        </div>

        {/* Section 4: Past Surgeries, Family History & General Notes */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="font-bold text-slate-800 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <Droplets className="w-4 h-4 text-sky-600" />
            العمليات السابقة والتاريخ العائلي
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              العمليات الجراحية السابقة أو دخول المستشفى
            </label>
            <textarea
              rows={2}
              value={form.pastSurgeries}
              onChange={(e) =>
                setForm({ ...form, pastSurgeries: e.target.value })
              }
              placeholder="مثال: استئصال مرارة 2021، ولادة قيصرية..."
              className="w-full border border-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              التاريخ المرضي العائلي (Family History)
            </label>
            <input
              type="text"
              value={form.familyHistory}
              onChange={(e) =>
                setForm({ ...form, familyHistory: e.target.value })
              }
              placeholder="مثال: سكري بالوالد، ضغط مرتفع بالوالدة..."
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              ملاحظات طبية عامة أخرى
            </label>
            <input
              type="text"
              value={form.generalNotes}
              onChange={(e) =>
                setForm({ ...form, generalNotes: e.target.value })
              }
              placeholder="أي تنبيهات عامة تفيد جميع التخصصات..."
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-teal-500"
            />
          </div>
        </div>
      </div>
    </form>
  );
}
