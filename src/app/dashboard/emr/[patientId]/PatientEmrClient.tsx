'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { addMedicalRecordAction } from "./actions";
import {
  Stethoscope,
  User,
  Phone,
  FileText,
  Pill,
  Activity,
  PlusCircle,
  CheckCircle2,
  ArrowRight,
  Receipt,
  Calendar,
} from "lucide-react";

export default function PatientEmrClient({
  patient,
  records = [],
  appointments = [],
  invoices = [],
}: any) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const [vitals, setVitals] = useState("BP: 120/80 | Temp: 37°C | Pulse: 75");
  const [symptoms, setSymptoms] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [prescription, setPrescription] = useState("");
  const [notes, setNotes] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diagnosis.trim()) {
      alert("يرجى كتابة التشخيص الطبي أولاً");
      return;
    }
    setLoading(true);
    try {
      await addMedicalRecordAction({
        patientId: patient.id,
        diagnosis,
        symptoms,
        prescription,
        vitals,
        notes,
      });
      alert("✅ تم حفظ الكشف والروشتة في ملف المريض بنجاح!");
      setSymptoms("");
      setDiagnosis("");
      setPrescription("");
      setNotes("");
      router.refresh();
    } catch (err: any) {
      alert("خطأ: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      {/* شريط بيانات المريض العلوي */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-black text-lg">
            {(patient?.name || patient?.fullName || "م")[0]}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black text-slate-800">
                {patient?.name || patient?.fullName || "ملف مريض"}
              </h1>
              <span className="text-xs font-mono bg-teal-50 text-teal-800 px-2.5 py-0.5 rounded-full font-bold">
                EMR #{patient?.id?.slice(0, 8)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 mt-1">
              {patient?.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {patient.phone}
                </span>
              )}
              {patient?.gender && <span>النوع: {patient.gender === "MALE" ? "ذكر" : "أنثى"}</span>}
              {patient?.age && <span>العمر: {patient.age} سنة</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/appointments/waiting-list"
            className="text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" />
            قائمة الانتظار
          </Link>
          <Link
            href="/dashboard/invoices/list"
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Receipt className="w-4 h-4" />
            إصدار فاتورة للمريض
          </Link>
        </div>
      </div>

      {/* نموذج تسجيل كشف طبي وروشتة جديدة */}
      <form onSubmit={handleSave} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="font-black text-base text-teal-800 flex items-center gap-2 border-b pb-3">
          <Stethoscope className="w-5 h-5" />
          تسجيل كشف جديد وكتابة الروشتة الطبية
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-rose-500" />
              العلامات الحيوية (الضغط / الحرارة / النبض)
            </label>
            <input
              type="text"
              value={vitals}
              onChange={(e) => setVitals(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              التشخيص الطبي (Diagnosis) *
            </label>
            <input
              type="text"
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="اكتب التشخيص المبدئي أو النهائي..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الشكوى والأعراض (Symptoms)
            </label>
            <textarea
              rows={3}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="تفاصيل الأعراض التي يشكو منها المريض..."
              className="w-full border border-slate-300 rounded-xl p-3 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Pill className="w-3.5 h-3.5 text-teal-600" />
              الروشتة العلاجية والجرعات (Prescription)
            </label>
            <textarea
              rows={3}
              value={prescription}
              onChange={(e) => setPrescription(e.target.value)}
              placeholder="اكتب أسماء الأدوية والجرعات المطلوبة..."
              className="w-full border border-teal-300 rounded-xl p-3 text-xs font-bold bg-teal-50/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات إضافية أو موعد المتابعة القادم..."
            className="flex-1 min-w-[240px] border border-slate-300 rounded-xl px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={loading}
            className="bg-teal-600 hover:bg-teal-700 text-white px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4" />
            {loading ? "جاري الحفظ..." : "حفظ الكشف في الملف الطبي"}
          </button>
        </div>
      </form>

      {/* سجل الزيارات والكشوفات السابقة */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b bg-slate-50 font-bold text-sm text-slate-800 flex items-center gap-2">
            <FileText className="w-4 h-4 text-teal-600" />
            التاريخ المرضي والكشوفات السابقة ({records.length})
          </div>
          {records.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              لا توجد كشوفات سابقة مسجلة لهذا المريض. استخدم النموذج أعلاه لتسجيل أول زيارة.
            </div>
          ) : (
            <div className="divide-y">
              {records.map((rec: any) => (
                <div key={rec.id} className="p-4 space-y-1.5 hover:bg-slate-50">
                  <div className="flex justify-between items-center">
                    <span className="font-black text-sm text-teal-800">
                      {rec.diagnosis || "زيارة طبية"}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {rec.createdAt ? new Date(rec.createdAt).toLocaleDateString("ar-EG") : ""}
                    </span>
                  </div>
                  {rec.vitals && <div className="text-xs font-mono text-slate-500">{rec.vitals}</div>}
                  {rec.symptoms && <div className="text-xs text-slate-700">الأعراض: {rec.symptoms}</div>}
                  {(rec.prescription || rec.treatment) && (
                    <div className="text-xs bg-teal-50 text-teal-900 p-2 rounded-lg font-bold">
                      الروشتة: {rec.prescription || rec.treatment}
                    </div>
                  )}
                  {rec.notes && <div className="text-xs text-slate-500">{rec.notes}</div>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ملخص المواعيد والفواتير المرتبطة بالمريض */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="font-bold text-xs text-slate-700 flex items-center gap-1.5 border-b pb-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              مواعيد المريض ({appointments.length})
            </h3>
            {appointments.length === 0 ? (
              <p className="text-xs text-slate-400">لا توجد مواعيد مسجلة.</p>
            ) : (
              appointments.slice(0, 5).map((a: any) => (
                <div key={a.id} className="text-xs flex justify-between border-b pb-1.5">
                  <span>{a.createdAt ? new Date(a.createdAt).toLocaleDateString("ar-EG") : "موعد"}</span>
                  <span className="font-bold text-teal-700">{a.status || "مجدول"}</span>
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="font-bold text-xs text-slate-700 flex items-center gap-1.5 border-b pb-2">
              <Receipt className="w-4 h-4 text-emerald-600" />
              فواتير المريض ({invoices.length})
            </h3>
            {invoices.length === 0 ? (
              <p className="text-xs text-slate-400">لا توجد فواتير مسجلة.</p>
            ) : (
              invoices.slice(0, 5).map((inv: any) => (
                <div key={inv.id} className="text-xs flex justify-between border-b pb-1.5">
                  <span className="font-mono">{inv.invoiceNumber || inv.id.slice(0, 6)}</span>
                  <span className="font-black text-emerald-700">
                    {Number(inv.totalAmount ?? inv.total ?? 0).toLocaleString()} ج.م
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
