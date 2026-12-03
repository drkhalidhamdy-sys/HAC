const fs = require("fs");

fs.mkdirSync("src/app/dashboard/consultation", { recursive: true });

// 1. إنشاء actions.ts
fs.writeFileSync("src/app/dashboard/consultation/actions.ts", `'use server';

import { prisma } from "@/lib/security";
import { revalidatePath } from "next/cache";

export async function saveConsultationAction(data: {
  appointmentId: string;
  patientId: string;
  doctorId: string;
  vitals: string;
  complaint: string;
  diagnosis: string;
  prescription: string;
  notes: string;
  selectedServiceIds: string[];
}) {
  await prisma.consultation.upsert({
    where: { appointmentId: data.appointmentId },
    update: {
      vitals: data.vitals,
      complaint: data.complaint,
      diagnosis: data.diagnosis,
      prescription: data.prescription,
      notes: data.notes,
    },
    create: {
      appointmentId: data.appointmentId,
      patientId: data.patientId,
      doctorId: data.doctorId,
      vitals: data.vitals,
      complaint: data.complaint,
      diagnosis: data.diagnosis,
      prescription: data.prescription,
      notes: data.notes,
    },
  });

  await prisma.appointment.update({
    where: { id: data.appointmentId },
    data: { status: "COMPLETED" },
  });

  if (data.selectedServiceIds && data.selectedServiceIds.length > 0) {
    const services = await prisma.service.findMany({
      where: { id: { in: data.selectedServiceIds } },
    });
    const total = services.reduce((acc, s) => acc + Number(s.price || 0), 0);

    if (total > 0) {
      await prisma.invoice.create({
        data: {
          invoiceNumber: "INV-" + Date.now().toString().slice(-6),
          patientId: data.patientId,
          doctorId: data.doctorId,
          totalAmount: total,
          netAmount: total,
          paidAmount: 0,
          status: "UNPAID",
          notes: "خدمات محولة من عيادة الطبيب: " + services.map((s) => s.name).join(" + "),
        },
      });
    }
  }

  revalidatePath("/dashboard/appointments");
  revalidatePath("/dashboard/invoices");
  revalidatePath("/dashboard/consultation");
  return { success: true };
}
`);

// 2. إنشاء ConsultationClient.tsx
fs.writeFileSync("src/app/dashboard/consultation/ConsultationClient.tsx", `'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveConsultationAction } from "./actions";
import {
  Stethoscope, Activity, FileText, Pill, Printer, CheckCircle2,
  Plus, Trash2, ArrowRight, User, Receipt
} from "lucide-react";

const QUICK_TEMPLATES = [
  { name: "Augmentin 1g Tab", dose: "قرص كل 12 ساعة بعد الأكل", duration: "7 أيام" },
  { name: "Panadol Advance 500mg", dose: "قرص عند اللزوم (بحد أقصى 4 يومياً)", duration: "5 أيام" },
  { name: "Cataflam 50mg Tab", dose: "قرص بعد الأكل مرتين يومياً", duration: "5 أيام" },
  { name: "Controloc 40mg Tab", dose: "قرص قبل الإفطار بنصف ساعة", duration: "14 يوم" },
];

export default function ConsultationClient({
  appointment,
  patient,
  doctor,
  existingConsultation,
  previousConsultations,
  services,
}: any) {
  const router = useRouter();
  const initialVitals = existingConsultation?.vitals
    ? JSON.parse(existingConsultation.vitals)
    : { bp: "120/80", hr: "78", temp: "37.0", weight: "", sugar: "" };

  const initialMeds = existingConsultation?.prescription
    ? JSON.parse(existingConsultation.prescription)
    : [];

  const [vitals, setVitals] = useState(initialVitals);
  const [complaint, setComplaint] = useState(existingConsultation?.complaint || "");
  const [diagnosis, setDiagnosis] = useState(existingConsultation?.diagnosis || "");
  const [notes, setNotes] = useState(existingConsultation?.notes || "");
  const [meds, setMeds] = useState(initialMeds);
  const [newMed, setNewMed] = useState({ name: "", dose: "", duration: "" });
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const addMed = (item: any) => {
    if (!item.name.trim()) return;
    setMeds([...meds, item]);
    setNewMed({ name: "", dose: "", duration: "" });
  };

  const toggleService = (id: string) => {
    setSelectedServices((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveConsultationAction({
        appointmentId: appointment.id,
        patientId: patient.id,
        doctorId: doctor?.id || "",
        vitals: JSON.stringify(vitals),
        complaint,
        diagnosis,
        prescription: JSON.stringify(meds),
        notes,
        selectedServiceIds: selectedServices,
      });
      alert("✅ تم حفظ الكشف والروشتة وتحديث حالة الموعد بنجاح!");
      router.push("/dashboard/consultation");
      router.refresh();
    } catch (e: any) {
      alert("حدث خطأ أثناء الحفظ: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="print:hidden flex flex-wrap justify-between items-center gap-4 bg-white p-4 rounded-xl border border-slate-200">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/dashboard/consultation")}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Stethoscope className="w-6 h-6 text-teal-600" />
              شاشة الفحص الطبي والروشتة (EMR)
            </h1>
            <p className="text-xs text-slate-500">
              المريض: <strong className="text-slate-800">{patient?.fullName || patient?.name || "مريض"}</strong> | الطبيب: <strong>{doctor?.name || "غير محدد"}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> طباعة الروشتة
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" /> {saving ? "جاري الحفظ..." : "إنهاء الكشف وحفظ الروشتة"}
          </button>
        </div>
      </div>

      <div className="hidden print:block p-8 border-2 border-slate-800 rounded-xl space-y-6">
        <div className="flex justify-between items-center border-b-2 border-slate-800 pb-4">
          <div>
            <h2 className="text-2xl font-bold">المركز الطبي التخصصي</h2>
            <p className="text-sm">عيادة: {doctor?.name || "العيادات الخارجية"}</p>
          </div>
          <div className="text-left text-sm">
            <div>التاريخ: {new Date().toLocaleDateString("ar-EG")}</div>
            <div>المريض: {patient?.fullName || patient?.name}</div>
          </div>
        </div>
        <div>
          <h3 className="font-bold underline mb-2">التشخيص (Diagnosis):</h3>
          <p>{diagnosis || "-"}</p>
        </div>
        <div>
          <h3 className="font-bold text-xl mb-3">Rx / العلاج الموصوف:</h3>
          <ul className="space-y-3">
            {meds.map((m: any, idx: number) => (
              <li key={idx} className="border-b border-dashed pb-2 flex justify-between">
                <strong dir="ltr">{idx + 1}. {m.name}</strong>
                <span>{m.dose} ({m.duration})</span>
              </li>
            ))}
          </ul>
        </div>
        {notes && (
          <div className="pt-4 border-t">
            <strong>تعليمات إضافية:</strong> {notes}
          </div>
        )}
      </div>

      <div className="print:hidden grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
            <div className="font-bold text-slate-800 flex items-center gap-2 border-b pb-2">
              <User className="w-5 h-5 text-teal-600" /> بيانات المريض
            </div>
            <div className="text-sm space-y-1.5 text-slate-600">
              <div>الاسم: <strong className="text-slate-900">{patient?.fullName || patient?.name || "-"}</strong></div>
              <div>الهاتف: <span dir="ltr">{patient?.phone || "-"}</span></div>
              <div>النوع / العمر: {patient?.gender || "-"} / {patient?.age || "-"}</div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
            <div className="font-bold text-slate-800 flex items-center gap-2 border-b pb-2">
              <Activity className="w-5 h-5 text-rose-500" /> العلامات الحيوية (Vital Signs)
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-slate-500 block mb-1">ضغط الدم (BP)</label>
                <input value={vitals.bp} onChange={(e) => setVitals({ ...vitals, bp: e.target.value })} className="w-full border rounded-lg p-2 text-left" dir="ltr" />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">النبض (HR)</label>
                <input value={vitals.hr} onChange={(e) => setVitals({ ...vitals, hr: e.target.value })} className="w-full border rounded-lg p-2 text-left" dir="ltr" />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">الحرارة (°C)</label>
                <input value={vitals.temp} onChange={(e) => setVitals({ ...vitals, temp: e.target.value })} className="w-full border rounded-lg p-2 text-left" dir="ltr" />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">الوزن (Kg)</label>
                <input value={vitals.weight} onChange={(e) => setVitals({ ...vitals, weight: e.target.value })} className="w-full border rounded-lg p-2 text-left" dir="ltr" />
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
            <div className="font-bold text-slate-800 text-sm border-b pb-2">
              سجل الزيارات السابقة ({previousConsultations.length})
            </div>
            {previousConsultations.length === 0 ? (
              <p className="text-xs text-slate-400">لا توجد زيارات سابقة مسجلة لهذا المريض.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {previousConsultations.map((c: any) => (
                  <div key={c.id} className="p-2.5 bg-slate-50 rounded-lg text-xs border">
                    <div className="font-bold text-slate-700">{new Date(c.createdAt).toLocaleDateString("ar-EG")}</div>
                    <div className="text-slate-600 mt-0.5">التشخيص: {c.diagnosis || "-"}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
            <div className="font-bold text-slate-800 flex items-center gap-2 border-b pb-2">
              <FileText className="w-5 h-5 text-blue-600" /> الفحص السريري والتشخيص
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1">شكوى المريض (Chief Complaint)</label>
                <textarea rows={3} value={complaint} onChange={(e) => setComplaint(e.target.value)} placeholder="اكتب أعراض وشكوى المريض..." className="w-full border border-slate-200 rounded-lg p-2.5 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1">التشخيص الطبي (Diagnosis)</label>
                <textarea rows={3} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder="التشخيص النهائي أو المبدئي..." className="w-full border border-slate-200 rounded-lg p-2.5 text-sm" />
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-2">
              <div className="font-bold text-slate-800 flex items-center gap-2">
                <Pill className="w-5 h-5 text-emerald-600" /> الروشتة الطبية (Rx)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TEMPLATES.map((t, idx) => (
                  <button key={idx} type="button" onClick={() => addMed(t)} className="text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-md border border-emerald-200">
                    + {t.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input placeholder="اسم الدواء والتركيز..." value={newMed.name} onChange={(e) => setNewMed({ ...newMed, name: e.target.value })} className="border rounded-lg p-2 text-sm" dir="ltr" />
              <input placeholder="الجرعة (مثال: قرص كل 12 ساعة)" value={newMed.dose} onChange={(e) => setNewMed({ ...newMed, dose: e.target.value })} className="border rounded-lg p-2 text-sm" />
              <input placeholder="المدة (مثال: 7 أيام)" value={newMed.duration} onChange={(e) => setNewMed({ ...newMed, duration: e.target.value })} className="border rounded-lg p-2 text-sm" />
              <button type="button" onClick={() => addMed(newMed)} className="bg-slate-800 hover:bg-slate-900 text-white rounded-lg p-2 text-sm font-medium flex items-center justify-center gap-1">
                <Plus className="w-4 h-4" /> إضافة للروشتة
              </button>
            </div>

            {meds.length > 0 && (
              <div className="border rounded-xl overflow-hidden">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 text-slate-600 text-xs">
                    <tr>
                      <th className="p-2.5">الدواء</th>
                      <th className="p-2.5">الجرعة</th>
                      <th className="p-2.5">المدة</th>
                      <th className="p-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {meds.map((m: any, i: number) => (
                      <tr key={i}>
                        <td className="p-2.5 font-semibold" dir="ltr">{m.name}</td>
                        <td className="p-2.5">{m.dose}</td>
                        <td className="p-2.5">{m.duration}</td>
                        <td className="p-2.5">
                          <button type="button" onClick={() => setMeds(meds.filter((_: any, idx: number) => idx !== i))} className="text-rose-500 hover:text-rose-700">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">تعليمات وملاحظات للمريض / موعد المتابعة</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="مثال: المتابعة بعد أسبوع مع إحضار التحاليل..." className="w-full border border-slate-200 rounded-lg p-2 text-sm" />
            </div>
          </div>

          {services.length > 0 && (
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
              <div className="font-bold text-slate-800 flex items-center gap-2 border-b pb-2">
                <Receipt className="w-5 h-5 text-amber-600" /> خدمات/إجراءات تم تنفيذها (تحوّل تلقائياً للاستقبال للفوترة)
              </div>
              <div className="flex flex-wrap gap-2">
                {services.map((s: any) => {
                  const active = selectedServices.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleService(s.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                        active ? "bg-amber-600 text-white border-amber-600" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {s.name} ({Number(s.price || 0)} ج.م)
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
`);

// 3. تحديث Navbar.tsx
let nav = fs.readFileSync("src/components/Navbar.tsx", "utf8");
if (!nav.includes("/dashboard/consultation")) {
  nav = nav.replace(
    "{ name: '3. المرضى (EMR)', href: '/dashboard/patients', icon: Users },",
    "{ name: '2.5 عيادة الطبيب والروشتة', href: '/dashboard/consultation', icon: Stethoscope },\n  { name: '3. المرضى (EMR)', href: '/dashboard/patients', icon: Users },"
  );
  fs.writeFileSync("src/components/Navbar.tsx", nav);
}

console.log("✅ الملفات الجاهزة الآن:", fs.readdirSync("src/app/dashboard/consultation"));
