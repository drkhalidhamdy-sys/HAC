'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, FileHeart, Pill, FlaskConical, Activity, Stethoscope, Plus } from "lucide-react";

export default function MedicalFileClient({ patients, consultations }: any) {
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || "");
  const [activeTab, setActiveTab] = useState<"ALL" | "PRESCRIPTIONS" | "LABS_RADIOLOGY">("ALL");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");

  // سجل محلي سريع لإضافة نتائج أشعة وتحاليل إضافية للمعاينة الفورية
  const [customLabs, setCustomLabs] = useState<any[]>([]);
  const [labTitle, setLabTitle] = useState("");
  const [labType, setLabType] = useState<"LAB" | "RADIOLOGY">("LAB");
  const [labResult, setLabResult] = useState("");

  const patient = patients.find((p: any) => p.id === selectedPatientId);
  const patientConsultations = consultations.filter((c: any) => c.patientId === selectedPatientId);

  const specialties = Array.from(
    new Set(
      patientConsultations
        .map((c: any) => c.doctor?.specialty?.name || c.doctor?.specialtyName || "طب عام / تخصص")
        .filter(Boolean)
    )
  );

  const filteredConsultations = patientConsultations.filter((c: any) => {
    if (specialtyFilter === "ALL") return true;
    const spec = c.doctor?.specialty?.name || c.doctor?.specialtyName || "طب عام / تخصص";
    return spec === specialtyFilter;
  });

  const handleAddLab = (e: React.FormEvent) => {
    e.preventDefault();
    if (!labTitle || !selectedPatientId) return;
    setCustomLabs([
      {
        id: Date.now().toString(),
        patientId: selectedPatientId,
        type: labType,
        title: labTitle,
        result: labResult,
        date: new Date().toLocaleDateString("ar-EG"),
      },
      ...customLabs,
    ]);
    setLabTitle("");
    setLabResult("");
  };

  const patientCustomLabs = customLabs.filter((l) => l.patientId === selectedPatientId);

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/patients" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى قسم المرضى
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/patients/statement" className="text-xs font-bold bg-white border border-slate-200 px-3.5 py-2 rounded-xl text-slate-700">
            كشف حساب المريض
          </Link>
          <Link href="/dashboard/consultation" className="text-xs font-bold bg-teal-600 text-white px-3.5 py-2 rounded-xl">
            + كشف طبي جديد
          </Link>
        </div>
      </div>

      {/* شريط اختيار المريض وبياناته الأساسية */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <FileHeart className="w-6 h-6 text-teal-600" />
              الملف الطبي الإلكتروني الشامل (EMR)
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              سجل موحد مقسّم حسب التخصصات الطبية، يشمل الروشتات، العلامات الحيوية، الأشعة والتحاليل
            </p>
          </div>

          <select
            value={selectedPatientId}
            onChange={(e) => {
              setSelectedPatientId(e.target.value);
              setSpecialtyFilter("ALL");
            }}
            className="border-2 border-teal-600 rounded-xl px-4 py-2 text-sm font-bold text-teal-800 bg-teal-50/30 min-w-[240px]"
          >
            {patients.map((p: any) => (
              <option key={p.id} value={p.id}>
                {p.fullName || p.name} ({p.phone || "بدون هاتف"})
              </option>
            ))}
          </select>
        </div>

        {patient && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 border-t border-slate-100 text-xs">
            <div className="bg-slate-50 p-3 rounded-xl">
              <span className="text-slate-400">اسم المريض:</span>
              <div className="font-bold text-slate-800 mt-0.5">{patient.fullName || patient.name}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl">
              <span className="text-slate-400">رقم الهاتف:</span>
              <div className="font-bold text-slate-800 mt-0.5">{patient.phone || "—"}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl">
              <span className="text-slate-400">النوع / العمر:</span>
              <div className="font-bold text-slate-800 mt-0.5">
                {patient.gender === "FEMALE" ? "أنثى" : patient.gender === "MALE" ? "ذكر" : "—"} {patient.age ? `• ${patient.age} سنة` : ""}
              </div>
            </div>
            <div className="bg-teal-50 p-3 rounded-xl">
              <span className="text-teal-700">إجمالي الزيارات المسجلة:</span>
              <div className="font-black text-teal-900 mt-0.5">{patientConsultations.length} زيارة طبية</div>
            </div>
          </div>
        )}
      </div>

      {/* تبويبات الملف الطبي */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab("ALL")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === "ALL" ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-700"
            }`}
          >
            السجل الطبي حسب التخصص ({patientConsultations.length})
          </button>
          <button
            onClick={() => setActiveTab("PRESCRIPTIONS")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "PRESCRIPTIONS" ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-700"
            }`}
          >
            <Pill className="w-3.5 h-3.5" /> الروشتات العلاجية
          </button>
          <button
            onClick={() => setActiveTab("LABS_RADIOLOGY")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "LABS_RADIOLOGY" ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-700"
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" /> الأشعة والتحاليل
          </button>
        </div>

        {activeTab === "ALL" && specialties.length > 0 && (
          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700"
          >
            <option value="ALL">جميع التخصصات</option>
            {specialties.map((s: any) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        )}
      </div>

      {/* محتوى التبويبات */}
      {activeTab === "ALL" && (
        <div className="space-y-4">
          {filteredConsultations.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-sm text-slate-400">
              لا توجد كشوفات طبية مسجلة لهذا المريض بعد.
            </div>
          ) : (
            filteredConsultations.map((c: any) => (
              <div key={c.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-3">
                  <div className="flex items-center gap-2">
                    <Stethoscope className="w-4 h-4 text-teal-600" />
                    <span className="font-bold text-slate-800 text-sm">د. {c.doctor?.name || "طبيب المركز"}</span>
                    <span className="text-[11px] bg-teal-50 text-teal-700 px-2.5 py-0.5 rounded-full font-bold">
                      {c.doctor?.specialty?.name || "تخصص طبي"}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">{new Date(c.createdAt).toLocaleString("ar-EG")}</span>
                </div>

                {/* العلامات الحيوية */}
                {(c.bloodPressure || c.heartRate || c.temperature || c.
mkdir -p src/app/dashboard/patients/statement && cat << 'EOF' > src/app/dashboard/patients/statement/PatientStatementClient.tsx
'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { collectInvoiceAction } from "../../invoices/actions";
import { ArrowRight, Receipt, CheckCircle2, AlertCircle } from "lucide-react";

export default function PatientStatementClient({ patients, invoices, safes }: any) {
  const router = useRouter();
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || "");
  const [selectedSafeId, setSelectedSafeId] = useState(safes[0]?.id || "");
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const patientInvoices = invoices.filter((i: any) => i.patientId === selectedPatientId);
  const totalBilled = patientInvoices.reduce((acc: number, i: any) => acc + Number(i.netAmount || i.totalAmount || 0), 0);
  const totalPaid = patientInvoices.reduce((acc: number, i: any) => acc + Number(i.paidAmount || 0), 0);
  const remainingDue = Math.max(0, totalBilled - totalPaid);

  const handlePayInvoice = async (invoiceId: string) => {
    if (!selectedSafeId) {
      alert("يرجى إضافة خزينة أولاً");
      return;
    }
    setLoadingId(invoiceId);
    try {
      await collectInvoiceAction({ invoiceId, safeId: selectedSafeId, paymentMethod: "CASH" });
      alert("✅ تم تحصيل الفاتورة وإضافتها للخزينة بنجاح!");
      router.refresh();
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/patients" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى قسم المرضى
        </Link>
        <Link href="/dashboard/patients/medical-file" className="text-xs font-bold bg-teal-600 text-white px-3.5 py-2 rounded-xl">
          الملف الطبي للمريض
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Receipt className="w-6 h-6 text-teal-600" />
              كشف حساب مريض
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              تفاصيل الفواتير، المدفوعات، والمديونية المتبقية على المريض
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {safes.length > 0 && (
              <select
                value={selectedSafeId}
                onChange={(e) => setSelectedSafeId(e.target.value)}
                className="border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700"
              >
                {safes.map((s: any) => (
                  <option key={s.id} value={s.id}>خزينة: {s.name}</option>
                ))}
              </select>
            )}
            <select
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="border-2 border-teal-600 rounded-xl px-4 py-2 text-sm font-bold text-teal-800 bg-teal-50/30"
            >
              {patients.map((p: any) => (
                <option key={p.id} value={p.id}>{p.fullName || p.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* بطاقات ملخص حساب المريض */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">إجمالي قيمة الخدمات والفواتير</div>
            <div className="text-xl font-black text-slate-800 mt-1">{totalBilled.toLocaleString()} ج.م</div>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-xs text-emerald-700">إجمالي المبالغ المسددة</div>
            <div className="text-xl font-black text-emerald-800 mt-1">{totalPaid.toLocaleString()} ج.م</div>
          </div>
          <div className={`p-4 rounded-xl border ${remainingDue > 0 ? "bg-rose-50 border-rose-200" : "bg-teal-50 border-teal-200"}`}>
            <div className={`text-xs ${remainingDue > 0 ? "text-rose-700" : "text-teal-700"}`}>الرصيد المتبقي / المديونية</div>
            <div className={`text-xl font-black mt-1 ${remainingDue > 0 ? "text-rose-800" : "text-teal-800"}`}>
              {remainingDue.toLocaleString()} ج.م
            </div>
          </div>
        </div>

        {/* جدول حركات المريض */}
        <div className="border rounded-xl overflow-hidden">
          {patientInvoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">لا توجد فواتير مسجلة لهذا المريض</div>
          ) : (
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b">
                <tr>
                  <th className="p-3">رقم الفاتورة</th>
                  <th className="p-3">التاريخ</th>
                  <th className="p-3">الطبيب</th>
                  <th className="p-3">الإجمالي</th>
                  <th className="p-3">المدفوع</th>
                  <th className="p-3">الحالة</th>
                  <th className="p-3">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {patientInvoices.map((inv: any) => {
                  const isPaid = inv.status === "PAID";
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-xs font-bold">{inv.invoiceNumber || inv.id.slice(0, 8)}</td>
                      <td className="p-3 text-xs text-slate-500">{new Date(inv.createdAt).toLocaleDateString("ar-EG")}</td>
                      <td className="p-3 text-xs">د. {inv.doctor?.name || "—"}</td>
                      <td className="p-3 font-bold">{Number(inv.netAmount || inv.totalAmount || 0).toLocaleString()} ج.م</td>
                      <td className="p-3 font-bold text-emerald-700">{Number(inv.paidAmount || 0).toLocaleString()} ج.م</td>
                      <td className="p-3">
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3.5 h-3.5" /> مسددة
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
                            <AlertCircle className="w-3.5 h-3.5" /> مستحقة
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        {!isPaid && (
                          <button
                            disabled={loadingId === inv.id}
                            onClick={() => handlePayInvoice(inv.id)}
                            className="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1 rounded-lg text-xs font-bold"
                          >
                            {loadingId === inv.id ? "..." : "سداد الآن"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
