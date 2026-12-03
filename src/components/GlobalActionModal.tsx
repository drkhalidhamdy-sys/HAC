'use client';

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  X, Loader2, AlertCircle, Search, Trash2
} from "lucide-react";

export type ModalActionType = "patient" | "employee" | "invoice" | "appointment" | null;

interface GlobalActionModalProps {
  actionType: ModalActionType;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function GlobalActionModal({
  actionType,
  onClose,
  onSuccess,
}: GlobalActionModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // بيانات القوائم المرجعية
  const [departments, setDepartments] = useState<any[]>([]);
  const [patientsList, setPatientsList] = useState<any[]>([]);
  const [doctorsList, setDoctorsList] = useState<any[]>([]);
  const [servicesList, setServicesList] = useState<any[]>([]);
  const [appointmentsList, setAppointmentsList] = useState<any[]>([]);
  const [nursesList, setNursesList] = useState<any[]>([]);

  // حقول المريض
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientAge, setPatientAge] = useState("");
  const [patientGender, setPatientGender] = useState("ذكر");

  // حقول الموظف
  const [empName, setEmpName] = useState("");
  const [empPhone, setEmpPhone] = useState("");
  const [empRole, setEmpRole] = useState("موظف استقبال");
  const [empDepartmentId, setEmpDepartmentId] = useState("");
  const [empSalary, setEmpSalary] = useState("");

  // حقول الفاتورة الجديدة
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [showPatientDropdown, setShowPatientDropdown] = useState(false);
  const [invSpecialty, setInvSpecialty] = useState("");
  const [invDoctorId, setInvDoctorId] = useState("");
  const [invAppointmentId, setInvAppointmentId] = useState("");
  const [invDueDate, setInvDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [invItems, setInvItems] = useState<{ id: string; name: string; price: number; qty: number }[]>([]);
  const [invTaxRate, setInvTaxRate] = useState<number>(0);
  const [invDiscountValue, setInvDiscountValue] = useState<number>(0);
  const [invDiscountType, setInvDiscountType] = useState<"AMOUNT" | "PERCENT">("AMOUNT");
  const [invNurse, setInvNurse] = useState("");
  const [invNotes, setInvNotes] = useState("");

  // حقول الموعد
  const [appPatientName, setAppPatientName] = useState("");
  const [appPhone, setAppPhone] = useState("");
  const [appDoctor, setAppDoctor] = useState("");
  const [appDate, setAppDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    setError("");
    if (actionType === "employee") {
      fetch("/api/hr/departments")
        .then((r) => r.json())
        .then((data) => {
          const list = Array.isArray(data) ? data : data.departments || [];
          setDepartments(list);
          if (list.length > 0 && !empDepartmentId) setEmpDepartmentId(list[0].id);
        })
        .catch(() => {});
    }

    if (actionType === "invoice") {
      Promise.all([
        fetch("/api/patients").then((r) => r.json()).catch(() => []),
        fetch("/api/doctors").then((r) => r.json()).catch(() => []),
        fetch("/api/services").then((r) => r.json()).catch(() => []),
        fetch("/api/appointments").then((r) => r.json()).catch(() => []),
        fetch("/api/hr/employees").then((r) => r.json()).catch(() => []),
      ]).then(([pts, docs, srvs, apps, emps]) => {
        setPatientsList(Array.isArray(pts) ? pts : pts.patients || []);
        setDoctorsList(Array.isArray(docs) ? docs : docs.doctors || []);
        const resolvedServices = Array.isArray(srvs) ? srvs : srvs.services || [];
        setServicesList(
          resolvedServices.length > 0
            ? resolvedServices
            : [
                { id: "srv-1", name: "كشف استشاري", price: 300, specialty: "باطنة" },
                { id: "srv-2", name: "كشف أخصائي", price: 200, specialty: "جلدية" },
                { id: "srv-3", name: "استشارة / متابعة", price: 100, specialty: "عام" },
                { id: "srv-4", name: "جلسة علاجية / إجراءات", price: 250, specialty: "أسنان" },
              ]
        );
        setAppointmentsList(Array.isArray(apps) ? apps : apps.appointments || []);
        const empArr = Array.isArray(emps) ? emps : emps.employees || [];
        setNursesList(
          empArr.filter(
            (e: any) =>
              (e.role || e.jobTitle || "").includes("تمريض") ||
              (e.role || e.jobTitle || "").includes("ممرض")
          )
        );
      });
    }
  }, [actionType]);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patientsList.slice(0, 8);
    return patientsList
      .filter((p: any) => {
        const n = (p.name || p.fullName || "").toLowerCase();
        const ph = (p.phone || "").toLowerCase();
        return n.includes(q) || ph.includes(q);
      })
      .slice(0, 8);
  }, [patientsList, patientSearch]);

  const specialties = useMemo(() => {
    const set = new Set<string>();
    doctorsList.forEach((d: any) => {
      if (d.specialty) set.add(d.specialty);
    });
    servicesList.forEach((s: any) => {
      if (s.specialty) set.add(s.specialty);
    });
    if (set.size === 0) {
      ["باطنة", "جلدية", "أسنان", "أطفال", "عظام", "نساء وتوليد"].forEach((x) => set.add(x));
    }
    return Array.from(set);
  }, [doctorsList, servicesList]);

  const filteredDoctors = useMemo(() => {
    if (!invSpecialty) return doctorsList;
    return doctorsList.filter((d: any) => !d.specialty || d.specialty === invSpecialty);
  }, [doctorsList, invSpecialty]);

  const totals = useMemo(() => {
    const subtotal = invItems.reduce((acc, item) => acc + item.price * item.qty, 0);
    const discountAmount =
      invDiscountType === "PERCENT"
        ? (subtotal * Number(invDiscountValue || 0)) / 100
        : Number(invDiscountValue || 0);
    const afterDiscount = Math.max(0, subtotal - discountAmount);
    const taxAmount = (afterDiscount * Number(invTaxRate || 0)) / 100;
    const grandTotal = afterDiscount + taxAmount;
    return { subtotal, discountAmount, taxAmount, grandTotal };
  }, [invItems, invDiscountValue, invDiscountType, invTaxRate]);

  if (!actionType) return null;

  const handleAddServiceItem = (serviceId: string) => {
    if (!serviceId) return;
    const srv = servicesList.find((s: any) => String(s.id) === String(serviceId));
    if (!srv) return;

    setInvItems((prev) => {
      const existing = prev.find((i) => i.id === String(srv.id));
      if (existing) {
        return prev.map((i) => (i.id === String(srv.id) ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { id: String(srv.id), name: srv.name, price: Number(srv.price || 0), qty: 1 }];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      let endpoint = "";
      let payload: any = {};

      if (actionType === "patient") {
        endpoint = "/api/patients";
        payload = {
          name: patientName,
          fullName: patientName,
          phone: patientPhone,
          age: patientAge ? Number(patientAge) : undefined,
          gender: patientGender,
        };
      } else if (actionType === "employee") {
        if (!empDepartmentId && departments.length > 0) {
          throw new Error("يرجى اختيار القسم التابع له الموظف");
        }
        endpoint = "/api/hr/employees";
        payload = {
          name: empName,
          fullName: empName,
          phone: empPhone,
          role: empRole,
          jobTitle: empRole,
          departmentId: empDepartmentId,
          salary: empSalary ? Number(empSalary) : 0,
        };
      } else if (actionType === "invoice") {
        if (!patientSearch.trim()) throw new Error("يرجى اختيار أو كتابة اسم المريض");
        if (invItems.length === 0) throw new Error("يرجى إضافة خدمة واحدة على الأقل من القائمة");
        if (!invNurse.trim()) throw new Error("يرجى إدخال أو اختيار اسم التمريض");

        const selectedDoc = doctorsList.find((d: any) => String(d.id) === String(invDoctorId));
        endpoint = "/api/invoices";
        payload = {
          patientId: selectedPatientId || undefined,
          patientName: patientSearch.trim(),
          doctorId: invDoctorId || undefined,
          doctorName: selectedDoc?.name || selectedDoc?.fullName || "",
          specialty: invSpecialty,
          appointmentId: invAppointmentId || undefined,
          dueDate: invDueDate,
          items: invItems,
          serviceName: invItems.map((i) => i.name).join(" + "),
          subtotal: totals.subtotal,
          discount: totals.discountAmount,
          tax: totals.taxAmount,
          totalAmount: totals.grandTotal,
          amount: totals.grandTotal,
          nurseName: invNurse.trim(),
          notes: invNotes.trim(),
          status: "PAID",
        };
      } else if (actionType === "appointment") {
        endpoint = "/api/appointments";
        payload = {
          patientName: appPatientName,
          patientPhone: appPhone,
          doctorName: appDoctor,
          date: appDate,
          status: "SCHEDULED",
        };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || "تعذر حفظ البيانات، تأكد من الحقول المطلوبة");
      }

      router.refresh();
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[24px] border border-slate-200 shadow-2xl w-full max-w-lg my-auto overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-[#f8fafc]">
          <h2 className="text-base font-black text-slate-800">
            {actionType === "invoice" && "فاتورة جديدة"}
            {actionType === "patient" && "تسجيل مريض جديد"}
            {actionType === "employee" && "إضافة موظف جديد"}
            {actionType === "appointment" && "حجز موعد جديد"}
          </h2>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-right max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {actionType === "invoice" && (
            <>
              <div className="relative">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">المريض *</label>
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={patientSearch}
                    onFocus={() => setShowPatientDropdown(true)}
                    onChange={(e) => {
                      setPatientSearch(e.target.value);
                      setSelectedPatientId("");
                      setShowPatientDropdown(true);
                    }}
                    placeholder="ابحث عن مريض بالاسم..."
                    className="w-full border-2 border-slate-200 focus:border-[#0284c7] rounded-xl pr-10 pl-3.5 py-2.5 text-xs font-bold outline-none transition"
                  />
                </div>
                {showPatientDropdown && filteredPatients.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                    {filteredPatients.map((p: any) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setPatientSearch(p.name || p.fullName);
                          setSelectedPatientId(p.id);
                          setShowPatientDropdown(false);
                        }}
                        className="w-full text-right px-3.5 py-2 text-xs hover:bg-[#dff0fc]/50 flex justify-between items-center border-b border-slate-50 last:border-0 cursor-pointer"
                      >
                        <span className="font-bold text-slate-800">{p.name || p.fullName}</span>
                        <span className="text-slate-400 font-mono">{p.phone || ""}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">التخصص</label>
                  <select
                    value={invSpecialty}
                    onChange={(e) => setInvSpecialty(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold bg-[#f8fafc] outline-none focus:border-[#0284c7]"
                  >
                    <option value="">اختر التخصص</option>
                    {specialties.map((sp) => (
                      <option key={sp} value={sp}>{sp}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الطبيب *</label>
                  <select
                    required
                    value={invDoctorId}
                    onChange={(e) => setInvDoctorId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold bg-[#f8fafc] outline-none focus:border-[#0284c7]"
                  >
                    <option value="">اختر الطبيب</option>
                    {filteredDoctors.map((d: any) => (
                      <option key={d.id} value={d.id}>{d.name || d.fullName}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">تاريخ الاستحقاق *</label>
                  <input
                    type="date"
                    required
                    value={invDueDate}
                    onChange={(e) => setInvDueDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold bg-white outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">ربط بموعد (اختياري)</label>
                  <select
                    value={invAppointmentId}
                    onChange={(e) => setInvAppointmentId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold bg-[#f8fafc] outline-none focus:border-[#0284c7]"
                  >
                    <option value="">بدون موعد</option>
                    {appointmentsList.slice(0, 15).map((app: any) => (
                      <option key={app.id} value={app.id}>
                        {(app.patient?.name || app.patientName || "موعد")} - {app.date ? new Date(app.date).toLocaleDateString("ar-EG") : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-slate-700">البنود</label>
                  <select
                    value=""
                    onChange={(e) => handleAddServiceItem(e.target.value)}
                    className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold bg-[#f8fafc] text-[#0284c7] outline-none focus:border-[#0284c7]"
                  >
                    <option value="">+ إضافة من الخدمات</option>
                    {servicesList.map((srv: any) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.name} ({Number(srv.price || 0).toFixed(2)} EGP)
                      </option>
                    ))}
                  </select>
                </div>

                {invItems.length === 0 ? (
                  <div className="border border-dashed border-slate-300 rounded-xl p-3.5 text-center text-[11px] text-slate-500 bg-slate-50/60">
                    اختر الخدمات من القائمة. الأسعار تُؤخذ من قائمة الخدمات ولا تُعدّل يدوياً.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                    {invItems.map((item) => (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between text-xs bg-white">
                        <div>
                          <span className="font-bold text-slate-800">{item.name}</span>
                          <span className="text-[11px] text-slate-400 mr-2">× {item.qty}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-black text-slate-700 font-mono">
                            EGP {(item.price * item.qty).toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInvItems((prev) => prev.filter((i) => i.id !== item.id))}
                            className="text-rose-500 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الضريبة (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={invTaxRate}
                    onChange={(e) => setInvTaxRate(Number(e.target.value))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الخصم</label>
                  <input
                    type="number"
                    min={0}
                    value={invDiscountValue}
                    onChange={(e) => setInvDiscountValue(Number(e.target.value))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">نوع الخصم</label>
                  <select
                    value={invDiscountType}
                    onChange={(e) => setInvDiscountType(e.target.value as any)}
                    className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold bg-[#f8fafc] outline-none focus:border-[#0284c7]"
                  >
                    <option value="AMOUNT">مبلغ</option>
                    <option value="PERCENT">نسبة %</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">التمريض *</label>
                <input
                  type="text"
                  required
                  list="nurses-datalist"
                  value={invNurse}
                  onChange={(e) => setInvNurse(e.target.value)}
                  placeholder="اكتب أو اختر اسم التمريض"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                />
                <datalist id="nurses-datalist">
                  {nursesList.map((n: any) => (
                    <option key={n.id} value={n.name || n.fullName} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">ملاحظات</label>
                <textarea
                  rows={2}
                  value={invNotes}
                  onChange={(e) => setInvNotes(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="bg-[#f4f7f9] rounded-2xl p-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-500 font-bold">
                  <span>الإجمالي الفرعي</span>
                  <span className="font-mono" dir="ltr">EGP {totals.subtotal.toFixed(2)}</span>
                </div>
                {totals.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>الخصم</span>
                    <span className="font-mono" dir="ltr">- EGP {totals.discountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500 font-bold">
                  <span>الضريبة</span>
                  <span className="font-mono" dir="ltr">EGP {totals.taxAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-900 font-black text-sm pt-1.5 border-t border-slate-200">
                  <span>الإجمالي</span>
                  <span className="font-mono text-[#0284c7]" dir="ltr">EGP {totals.grandTotal.toFixed(2)}</span>
                </div>
              </div>
            </>
          )}

          {actionType === "patient" && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">اسم المريض بالكامل *</label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="الاسم الثلاثي أو الرباعي"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">رقم الهاتف *</label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono text-left outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">السن</label>
                  <input
                    type="number"
                    value={patientAge}
                    onChange={(e) => setPatientAge(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">النوع</label>
                <select
                  value={patientGender}
                  onChange={(e) => setPatientGender(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white outline-none focus:border-[#0284c7]"
                >
                  <option value="ذكر">ذكر</option>
                  <option value="أنثى">أنثى</option>
                </select>
              </div>
            </>
          )}

          {actionType === "employee" && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">اسم الموظف *</label>
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">القسم التابع له *</label>
                  <select
                    required
                    value={empDepartmentId}
                    onChange={(e) => setEmpDepartmentId(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">-- اختر القسم --</option>
                    {departments.map((d: any) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">المسمى الوظيفي *</label>
                  <input
                    type="text"
                    required
                    value={empRole}
                    onChange={(e) => setEmpRole(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">رقم الهاتف</label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={empPhone}
                    onChange={(e) => setEmpPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono text-left outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الراتب الأساسي</label>
                  <input
                    type="number"
                    value={empSalary}
                    onChange={(e) => setEmpSalary(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>
            </>
          )}

          {actionType === "appointment" && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">اسم المريض *</label>
                <input
                  type="text"
                  required
                  value={appPatientName}
                  onChange={(e) => setAppPatientName(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">رقم الهاتف *</label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={appPhone}
                    onChange={(e) => setAppPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono text-left outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">تاريخ الموعد *</label>
                  <input
                    type="date"
                    required
                    value={appDate}
                    onChange={(e) => setAppDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">الطبيب المعالج</label>
                <input
                  type="text"
                  value={appDoctor}
                  onChange={(e) => setAppDoctor(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                />
              </div>
            </>
          )}

          <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl text-xs font-black bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {actionType === "invoice" ? "إنشاء الفاتورة" : "حفظ البيانات"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
