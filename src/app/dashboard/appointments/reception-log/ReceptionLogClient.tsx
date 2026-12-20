'use client';

import { useEffect, useMemo, useState } from "react";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import {
  ClipboardList,
  Search,
  Printer,
  Lock,
} from "lucide-react";

interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  subtotal: number;
  discount: number;
  tax: number;
  totalAmount: number;
  paidAmount: number;
  status: string;
  notes: string | null;
  createdAt: string;
  patient?: { id: string; fullName?: string; name?: string; phone?: string } | null;
  doctor?: {
    id: string;
    fullName?: string;
    name?: string;
    specialty?: { id: string; name: string } | null;
  } | null;
  specialty?: { id: string; name: string } | null;
  items?: {
    id: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    service?: { id: string; name: string } | null;
  }[];
  receptionistName?: string;
  refundReasons?: string[];
  dateModifiedNote?: string | null;
}

function formatEgp(val: number): string {
  return `EGP ${Number(val || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTimeRtl(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

function parseInvoiceDetails(inv: InvoiceRecord) {
  const rawNotes = inv.notes || "";
  const parts = rawNotes
    .split(/\s*[—|]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let nurseName = "-";
  let serviceSummary = "";
  const extraNotes: string[] = [];
  let isCollection = rawNotes.includes("تحصيل");
  let inlineRefundReason = "";
  let inlineDateEdit = "";

  const itemServiceNames = (inv.items || [])
    .map((item) => item.service?.name?.trim())
    .filter((n): n is string => Boolean(n));

  if (inv.items && inv.items.length > 0) {
    serviceSummary = inv.items
      .map((item) => {
        const sName = item.service?.name || "خدمة طبية";
        return item.quantity > 1 ? `${sName} ×${item.quantity}` : sName;
      })
      .join("، ");
  }

  const fallbackServiceParts: string[] = [];

  for (const part of parts) {
    const looksLikeServiceItem =
      /\(\s*\d+\s*[×x*]\s*[\d.,]+\s*\)/i.test(part) ||
      part.includes("×") ||
      itemServiceNames.some((sName) => part === sName || part.startsWith(`${sName} (`));

    if (part.startsWith("التمريض:")) {
      nurseName = part.replace("التمريض:", "").trim() || "-";
    } else if (
      part.startsWith("المريض:") ||
      part.startsWith("طريقة الدفع:")
    ) {
      // internal metadata
    } else if (part.startsWith("مرتجع")) {
      const cleaned = part.replace(/^مرتجع(?:\s*\([^)]*\))?\s*:?\s*/i, "").trim();
      if (cleaned) inlineRefundReason = cleaned;
    } else if (
      part.includes("تعديل تاريخ") ||
      part.includes("تعديل التاريخ")
    ) {
      inlineDateEdit = part;
    } else if (looksLikeServiceItem) {
      if (!serviceSummary) {
        fallbackServiceParts.push(
          part.replace(/\s*\(\s*\d+\s*[×x*]\s*[\d.,]+\s*\)\s*/gi, "").trim()
        );
      }
    } else if (part.includes("تحصيل")) {
      isCollection = true;
    } else {
      extraNotes.push(part);
    }
  }

  if (!serviceSummary && fallbackServiceParts.length > 0) {
    serviceSummary = fallbackServiceParts.join("، ");
  }

  if (!serviceSummary) {
    serviceSummary = "خدمات طبية";
  }

  const subtotal = Number(inv.subtotal ?? 0);
  const discount = Number(inv.discount ?? 0);
  const totalAmount = Number(inv.totalAmount ?? 0);
  const paidAmount = Number(inv.paidAmount ?? 0);
  const remaining = Math.max(0, totalAmount - paidAmount);

  if (subtotal === 0 && totalAmount === 0 && paidAmount > 0) {
    isCollection = true;
  }

  const isRefunded =
    inv.status === "REFUNDED" ||
    (Array.isArray(inv.refundReasons) && inv.refundReasons.length > 0) ||
    Boolean(inlineRefundReason);

  const refundReasonText =
    (inv.refundReasons && inv.refundReasons.length > 0
      ? inv.refundReasons.join("، ")
      : inlineRefundReason) || (isRefunded ? "فاتورة مرتجعة" : "");

  const dateEditText = inv.dateModifiedNote || inlineDateEdit || "";

  const specialtyName =
    inv.specialty?.name || inv.doctor?.specialty?.name || "عيادات عامة";
  const doctorName = inv.doctor?.fullName || inv.doctor?.name || "غير محدد";
  const formattedDoctor = doctorName.startsWith("د.")
    ? doctorName
    : `د. ${doctorName}`;
  const patientName = inv.patient?.fullName || inv.patient?.name || "مريض";
  const patientPhone = inv.patient?.phone || "-";
  const receptionist = inv.receptionistName || "موظف الاستقبال";

  return {
    specialtyName,
    patientName,
    patientPhone,
    doctorName: formattedDoctor,
    serviceSummary,
    subtotal,
    discount,
    totalAmount,
    paidAmount,
    remaining,
    nurseName,
    receptionist,
    isCollection,
    isRefunded,
    refundReasonText,
    dateEditText,
    hasDiscount: discount > 0,
    noteText: extraNotes.join(" — "),
  };
}

export default function ReceptionLogClient({
  initialRecords = [],
  initialSpecialties = [],
  initialDoctors = [],
}: {
  initialRecords: InvoiceRecord[];
  initialSpecialties: any[];
  initialDoctors: any[];
}) {
  const [records, setRecords] = useState<InvoiceRecord[]>(initialRecords);
  const [specialtiesList, setSpecialtiesList] =
    useState<any[]>(initialSpecialties);
  const [doctorsList, setDoctorsList] = useState<any[]>(initialDoctors);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterSpecialty, setFilterSpecialty] = useState("ALL");
  const [filterDoctorId, setFilterDoctorId] = useState("ALL");
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "REMAINING" | "COLLECTION" | "DISCOUNTED" | "REFUNDED" | "PAID"
  >("ALL");

  useEffect(() => {
    let active = true;
    const loadLatest = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) return;
        const res = await fetch("/api/appointments/reception-log", { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        if (Array.isArray(data.records)) setRecords(data.records);
        if (Array.isArray(data.specialties)) setSpecialtiesList(data.specialties);
        if (Array.isArray(data.doctors)) setDoctorsList(data.doctors);
      } catch (err) {
        console.error("Failed to fetch reception log:", err);
      }
    };

    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadLatest();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const enrichedRecords = useMemo(() => {
    return records.map((inv) => ({
      invoice: inv,
      parsed: parseInvoiceDetails(inv),
    }));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedRecords.filter(({ invoice, parsed }) => {
      if (
        filterSpecialty !== "ALL" &&
        parsed.specialtyName !== filterSpecialty
      ) {
        return false;
      }
      if (
        filterDoctorId !== "ALL" &&
        (invoice.doctor?.id || "") !== filterDoctorId
      ) {
        return false;
      }
      const dateStr = String(invoice.createdAt || "").slice(0, 10);
      if (selectedDate && dateStr !== selectedDate) {
        return false;
      }
      if (statusFilter === "REMAINING" && !(parsed.remaining > 0)) return false;
      if (statusFilter === "COLLECTION" && !parsed.isCollection) return false;
      if (statusFilter === "DISCOUNTED" && !parsed.hasDiscount) return false;
      if (statusFilter === "REFUNDED" && !parsed.isRefunded) return false;
      if (
        statusFilter === "PAID" &&
        (parsed.remaining > 0 || parsed.isCollection || parsed.isRefunded)
      ) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        parsed.patientName,
        parsed.patientPhone,
        parsed.doctorName,
        parsed.serviceSummary,
        parsed.nurseName,
        parsed.receptionist,
        parsed.refundReasonText,
        parsed.dateEditText,
        parsed.noteText,
        invoice.invoiceNumber,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    enrichedRecords,
    filterSpecialty,
    filterDoctorId,
    selectedDate,
    statusFilter,
    searchTerm,
  ]);

  const groupedBySpecialty = useMemo(() => {
    const map = new Map<
      string,
      {
        specialtyName: string;
        rows: typeof filteredRecords;
        totals: {
          subtotal: number;
          discount: number;
          totalAmount: number;
          paidAmount: number;
          remaining: number;
        };
      }
    >();

    for (const entry of filteredRecords) {
      const key = entry.parsed.specialtyName;
      if (!map.has(key)) {
        map.set(key, {
          specialtyName: key,
          rows: [],
          totals: {
            subtotal: 0,
            discount: 0,
            totalAmount: 0,
            paidAmount: 0,
            remaining: 0,
          },
        });
      }
      const group = map.get(key)!;
      group.rows.push(entry);
      group.totals.subtotal += entry.parsed.subtotal;
      group.totals.discount += entry.parsed.discount;
      group.totals.totalAmount += entry.parsed.totalAmount;
      group.totals.paidAmount += entry.parsed.paidAmount;
      group.totals.remaining += entry.parsed.remaining;
    }

    return Array.from(map.values());
  }, [filteredRecords]);

  const specialtyOptions = useMemo(() => {
    const names = new Set<string>();
    specialtiesList.forEach((s: any) => {
      if (s.name) names.add(s.name);
    });
    enrichedRecords.forEach(({ parsed }) => {
      if (parsed.specialtyName) names.add(parsed.specialtyName);
    });
    return Array.from(names);
  }, [specialtiesList, enrichedRecords]);

  return (
    <div className="p-4 md:p-6 w-full min-h-screen bg-[#f8fafc] space-y-5">
      {/* Protected Document Header */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#fdf2f8] text-pink-600 flex items-center justify-center">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-slate-900">دفتر الاستقبال</h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                <Lock className="w-3 h-3 text-amber-600" />
                وثيقة محمية (للقراءة فقط)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              سجل رسمي موثق لجميع فواتير وإجراءات اليوم — يوثق الخصومات وتعديلات التاريخ وأسباب المرتجع دون السماح بالتعديل
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          طباعة الدفتر
        </button>
      </div>

      {/* Read-Only Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center gap-2.5 print:hidden">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث باسم المريض، الهاتف، الطبيب، الخدمة، أو الملاحظات..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#0284c7] outline-none"
          />
        </div>

        <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          aria-label="اختيار التاريخ"
          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 focus:bg-white focus:border-[#0284c7] outline-none"
        />

        <select
          value={filterSpecialty}
          onChange={(e) => setFilterSpecialty(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="ALL">التخصص</option>
          {specialtyOptions.map((sp) => (
            <option key={sp} value={sp}>
              {sp}
            </option>
          ))}
        </select>

        <select
          value={filterDoctorId}
          onChange={(e) => setFilterDoctorId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="ALL">الطبيب</option>
          {doctorsList.map((d: any) => (
            <option key={d.id} value={d.id}>
              {d.fullName || d.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="ALL">كل الحالات</option>
          <option value="REMAINING">عليها متبقي</option>
          <option value="COLLECTION">عمليات تحصيل</option>
          <option value="DISCOUNTED">بها خصم للمريض</option>
          <option value="REFUNDED">فواتير مرتجعة</option>
          <option value="PAID">مسددة بالكامل</option>
        </select>
      </div>

      {/* Specialty-Grouped Protected Ledger Tables */}
      {groupedBySpecialty.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-600">
            {selectedDate
              ? `لا توجد فواتير أو إجراءات مسجلة بتاريخ ${selectedDate} في دفتر الاستقبال`
              : "لا توجد سجلات مطابقة لمعايير العرض"}
          </p>
          {selectedDate && records.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedDate("")}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              عرض جميع الأيام ({records.length})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedBySpecialty.map((group) => (
            <div
              key={group.specialtyName}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
            >
              {/* Soft Pink Specialty Header Bar */}
              <div className="px-5 py-3 bg-[#fdf2f8] border-b border-pink-100 flex items-center justify-between">
                <h2 className="text-base font-black text-slate-900">
                  {group.specialtyName}
                </h2>
                <span className="text-xs font-bold text-slate-600">
                  {group.rows.length} سجل
                </span>
              </div>

              {/* Read-Only Scrollable Ledger Table (13 exact columns) */}
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-white border-b border-slate-200 text-slate-600 font-bold whitespace-nowrap">
                      <th className="py-3 px-3">التاريخ</th>
                      <th className="py-3 px-3">اسم المريض</th>
                      <th className="py-3 px-3">رقم الهاتف</th>
                      <th className="py-3 px-3">اسم الطبيب</th>
                      <th className="py-3 px-3">الخدمة</th>
                      <th className="py-3 px-3 text-left">سعر الخدمة</th>
                      <th className="py-3 px-3 text-left">قيمة الخصم</th>
                      <th className="py-3 px-3 text-left">الإجمالي</th>
                      <th className="py-3 px-3 text-left">المدفوع</th>
                      <th className="py-3 px-3 text-left">المتبقي</th>
                      <th className="py-3 px-3">اسم التمريض</th>
                      <th className="py-3 px-3">موظف الاستقبال</th>
                      <th className="py-3 px-3">ملاحظات</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {group.rows.map(({ invoice, parsed }) => {
                      const hasAnyNote =
                        parsed.isCollection ||
                        parsed.isRefunded ||
                        parsed.hasDiscount ||
                        Boolean(parsed.dateEditText) ||
                        Boolean(parsed.noteText);

                      return (
                        <tr
                          key={invoice.id}
                          className={`transition-colors ${
                            parsed.isRefunded
                              ? "bg-rose-50/50 hover:bg-rose-50"
                              : parsed.isCollection
                              ? "bg-[#ecfdf5] hover:bg-emerald-100/60"
                              : "bg-white hover:bg-slate-50/80"
                          }`}
                        >
                          <td
                            className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap"
                            dir="ltr"
                          >
                            {formatDateTimeRtl(invoice.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                            {parsed.patientName}
                          </td>
                          <td
                            className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap"
                            dir="ltr"
                          >
                            {parsed.patientPhone}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {parsed.doctorName}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 max-w-[280px]">
                            {parsed.serviceSummary}
                          </td>
                          <td
                            className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap text-left"
                            dir="ltr"
                          >
                            {formatEgp(parsed.subtotal)}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-mono whitespace-nowrap text-left ${
                              parsed.hasDiscount
                                ? "text-amber-700 font-bold"
                                : "text-slate-600"
                            }`}
                            dir="ltr"
                          >
                            {formatEgp(parsed.discount)}
                          </td>
                          <td
                            className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap text-left"
                            dir="ltr"
                          >
                            {formatEgp(parsed.totalAmount)}
                          </td>
                          <td
                            className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap text-left"
                            dir="ltr"
                          >
                            {formatEgp(parsed.paidAmount)}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-mono whitespace-nowrap text-left ${
                              parsed.remaining > 0
                                ? "text-red-600 font-black"
                                : "text-slate-700"
                            }`}
                            dir="ltr"
                          >
                            {formatEgp(parsed.remaining)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {parsed.nurseName}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {parsed.receptionist}
                          </td>
                          <td className="py-2.5 px-3 min-w-[160px]">
                            {!hasAnyNote ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {parsed.isCollection && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700 text-[11px] font-bold whitespace-nowrap">
                                    تحصيل
                                  </span>
                                )}
                                {parsed.hasDiscount && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold whitespace-nowrap">
                                    خصم للمريض: {formatEgp(parsed.discount)}
                                  </span>
                                )}
                                {parsed.dateEditText && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-bold whitespace-nowrap">
                                    تعديل تاريخ الفاتورة ({parsed.dateEditText})
                                  </span>
                                )}
                                {parsed.isRefunded && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold">
                                    مرتجع: {parsed.refundReasonText}
                                  </span>
                                )}
                                {parsed.noteText && (
                                  <span className="text-slate-600 text-[11px] font-medium">
                                    {parsed.noteText}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                  {/* Specialty Totals Footer Row */}
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-200 font-black text-slate-900 whitespace-nowrap">
                      <td colSpan={5} className="py-3 px-3 text-right">
                        إجمالي {group.specialtyName}
                      </td>
                      <td
                        className="py-3 px-3 font-mono text-left"
                        dir="ltr"
                      >
                        {formatEgp(group.totals.subtotal)}
                      </td>
                      <td
                        className="py-3 px-3 font-mono text-left"
                        dir="ltr"
                      >
                        {formatEgp(group.totals.discount)}
                      </td>
                      <td
                        className="py-3 px-3 font-mono text-left"
                        dir="ltr"
                      >
                        {formatEgp(group.totals.totalAmount)}
                      </td>
                      <td
                        className="py-3 px-3 font-mono text-left"
                        dir="ltr"
                      >
                        {formatEgp(group.totals.paidAmount)}
                      </td>
                      <td
                        className={`py-3 px-3 font-mono text-left ${
                          group.totals.remaining > 0 ? "text-red-600" : ""
                        }`}
                        dir="ltr"
                      >
                        {formatEgp(group.totals.remaining)}
                      </td>
                      <td colSpan={3} className="py-3 px-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
