'use client';

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getAuthHeaders } from "@/lib/firebase";
import { filterAndRankByName } from "@/lib/name-search";
import { recordEmployeePaymentAction } from "./actions";
import EmployeeSearchSelect, {
  type EmployeeOption,
} from "@/components/EmployeeSearchSelect";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  PlusCircle,
  Search,
  X,
} from "lucide-react";

type PaymentType = "ADVANCE" | "SALARY" | "BONUS";
type FilterType = "ALL" | PaymentType;

export interface PayrollSummary {
  month: string;
  totalBaseSalaries: number;
  totalIncentives: number;
  totalDeductions: number;
  totalDueSalaries: number;
  totalAdvancesPaid: number;
  totalSalariesPaid: number;
  paidSalariesEmployeeCount: number;
  totalPaidOut: number;
  remainingToPay: number;
}

function formatEgp(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `EGP ${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

function getPaymentBadge(description: string) {
  if (description.includes("[HR_ADVANCE:")) {
    return {
      type: "ADVANCE" as PaymentType,
      label: "سلفة موظف",
      className: "bg-amber-50 text-amber-700 border-amber-200",
    };
  }
  if (description.includes("[HR_SALARY:")) {
    return {
      type: "SALARY" as PaymentType,
      label: "راتب شهري",
      className: "bg-teal-50 text-teal-700 border-teal-200",
    };
  }
  if (description.includes("[HR_BONUS:")) {
    return {
      type: "BONUS" as PaymentType,
      label: "حافز / مكافأة",
      className: "bg-indigo-50 text-indigo-700 border-indigo-200",
    };
  }
  return {
    type: "ADVANCE" as PaymentType,
    label: "حركة مالية",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  };
}

export default function PayrollClient({
  safes,
  users,
  recentPayments,
  summary,
}: {
  safes: any[];
  users: any[];
  recentPayments: any[];
  summary?: PayrollSummary;
}) {
  const router = useRouter();

  const employeeOptions: EmployeeOption[] = useMemo(
    () =>
      (Array.isArray(users) ? users : []).map((u: any) => ({
        id: String(u.id),
        fullName: String(u.fullName || u.name || u.email || ""),
        department: u.department || null,
        jobTitle: u.jobTitle || null,
        phone: u.phone || null,
        email: u.email || null,
        baseSalary: Number(u.baseSalary ?? 0),
        currentMonthAdvances: Number(u.currentMonthAdvances ?? 0),
        remainingSalary: Number(u.remainingSalary ?? 0),
        isActive: u.isActive !== false,
      })),
    [users]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [paymentType, setPaymentType] = useState<PaymentType>("ADVANCE");
  const [amount, setAmount] = useState("");
  const [safeId, setSafeId] = useState(safes[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Filters for the recorded payments list
  const [historySearch, setHistorySearch] = useState("");
  const [historyTypeFilter, setHistoryTypeFilter] =
    useState<FilterType>("ALL");

  const selectedEmployee = useMemo(
    () => employeeOptions.find((e) => e.id === selectedEmployeeId) || null,
    [employeeOptions, selectedEmployeeId]
  );

  const numericAmount = Number(amount) || 0;

  const filteredPayments = useMemo(() => {
    const base = (Array.isArray(recentPayments) ? recentPayments : []).filter(
      (p: any) => {
        const desc = String(p.description || "");
        const badge = getPaymentBadge(desc);
        return historyTypeFilter === "ALL" || badge.type === historyTypeFilter;
      }
    );

    return filterAndRankByName(
      base,
      historySearch,
      (p: any) => {
        const desc = String(p.description || "");
        const match = desc.match(/\[HR_(?:SALARY|ADVANCE|BONUS):([^\]]+)\]/);
        return [match?.[1] || desc];
      },
      (p: any) => [String(p.description || "")]
    );
  }, [recentPayments, historySearch, historyTypeFilter]);

  const filteredTotal = useMemo(
    () =>
      filteredPayments.reduce(
        (sum: number, p: any) => sum + Number(p.amount || 0),
        0
      ),
    [filteredPayments]
  );

  const openPaymentModal = () => {
    setModalError(null);
    setModalOpen(true);
  };

  const closePaymentModal = () => {
    if (loading) return;
    setModalOpen(false);
    setModalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setFeedback(null);

    if (!selectedEmployee) {
      setModalError("يرجى اختيار الموظف من القائمة أو البحث عن اسمه أولاً");
      return;
    }

    if (numericAmount <= 0) {
      setModalError("يرجى إدخال مبلغ صحيح أكبر من الصفر");
      return;
    }

    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      await recordEmployeePaymentAction({
        employeeName: selectedEmployee.fullName,
        paymentType,
        amount: numericAmount,
        safeId,
        notes,
        authToken: headers.Authorization,
      });
      setFeedback({
        type: "success",
        text: `تم تسجيل العملية المالية للموظف (${selectedEmployee.fullName}) بمبلغ ${numericAmount.toLocaleString("en-US")} ج.م وخصمها من الخزينة بنجاح`,
      });
      setSelectedEmployeeId("");
      setAmount("");
      setNotes("");
      setModalOpen(false);
      router.refresh();
    } catch (err: any) {
      setModalError(err?.message || "تعذر تسجيل العملية المالية للموظف");
    } finally {
      setLoading(false);
    }
  };

  const summaryCards = useMemo(() => {
    const s = summary ?? {
      month: "",
      totalBaseSalaries: 0,
      totalIncentives: 0,
      totalDeductions: 0,
      totalDueSalaries: 0,
      totalAdvancesPaid: 0,
      totalSalariesPaid: 0,
      paidSalariesEmployeeCount: 0,
      totalPaidOut: 0,
      remainingToPay: 0,
    };

    return [
      {
        id: "base-salaries",
        label: "الرواتب الأساسية",
        value: formatEgp(s.totalBaseSalaries),
        valueClass: "text-slate-900",
      },
      {
        id: "incentives",
        label: "الحوافز",
        value: formatEgp(s.totalIncentives),
        valueClass: "text-purple-600",
      },
      {
        id: "deductions",
        label: "الخصومات",
        value: formatEgp(s.totalDeductions),
        valueClass: "text-rose-600",
      },
      {
        id: "due-salaries",
        label: "إجمالي الرواتب المستحقة",
        value: formatEgp(s.totalDueSalaries),
        valueClass: "text-slate-900",
      },
      {
        id: "advances-paid",
        label: "السلف المصروفة",
        value: formatEgp(s.totalAdvancesPaid),
        valueClass: "text-amber-600",
      },
      {
        id: "salaries-paid",
        label: `رواتب مصروفة (${s.paidSalariesEmployeeCount} موظف)`,
        value: formatEgp(s.totalSalariesPaid),
        valueClass: "text-sky-600",
      },
      {
        id: "total-paid-out",
        label: "إجمالي ما تم صرفه",
        value: formatEgp(s.totalPaidOut),
        valueClass: "text-emerald-600",
      },
      {
        id: "remaining-to-pay",
        label: "المتبقي للصرف",
        value: formatEgp(s.remainingToPay),
        valueClass: "text-rose-500",
      },
    ];
  }, [summary]);

  return (
    <div className="p-6 w-full space-y-6">
      {/* Payroll Monthly KPI Summary Cards (4 x 2 Grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => (
          <div
            key={card.id}
            className="bg-white rounded-2xl border border-slate-200/90 shadow-xs px-5 py-5 flex flex-col justify-center"
          >
            <div className="text-xs font-semibold text-slate-500">
              {card.label}
            </div>
            <div
              className={`text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight mt-2 ${card.valueClass}`}
            >
              <span dir="ltr" className="inline-block">
                {card.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Banknote className="w-6 h-6 text-teal-600" />
              الرواتب والسلف والحوافز (مربوطة بالخزينة)
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              صرف سلف الموظفين والرواتب والمكافآت مع الخصم المباشر من رصيد الخزينة
              المختارة
            </p>
          </div>

          <button
            type="button"
            onClick={openPaymentModal}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer shadow-xs whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>صرف مرتب / سلفة</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search & Filter bar for recent payments */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="ابحث في سجل السلف والرواتب باسم الموظف أو الملاحظات..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-8 py-2 text-xs bg-slate-50 focus:bg-white focus:border-teal-500 outline-none"
            />
            {historySearch && (
              <button
                type="button"
                onClick={() => setHistorySearch("")}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "الكل" },
                { id: "ADVANCE", label: "السلف" },
                { id: "SALARY", label: "الرواتب" },
                { id: "BONUS", label: "الحوافز" },
              ] as { id: FilterType; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryTypeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  historyTypeFilter === tab.id
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
            <span className="text-[11px] font-bold text-slate-500 mr-2">
              الإجمالي:{" "}
              <span className="text-rose-600 font-black">
                {filteredTotal.toLocaleString()} ج.م
              </span>
            </span>
          </div>
        </div>

        <div className="divide-y border border-slate-200 rounded-xl overflow-hidden">
          {filteredPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {recentPayments.length === 0
                ? "لا توجد حركات رواتب أو سلف مسجلة بعد"
                : "لا توجد حركات مطابقة لمعايير البحث الحالية"}
            </div>
          ) : (
            filteredPayments.map((p: any) => {
              const desc = String(p.description || "");
              const badge = getPaymentBadge(desc);
              return (
                <div
                  key={p.id}
                  className="p-4 flex justify-between items-center gap-3 text-xs hover:bg-slate-50/70 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-bold text-slate-800">
                        {desc.replace(/\[HR_[^\]]+\]\s*/, "")}
                      </span>
                    </div>
                    <div className="text-slate-400 mt-1">
                      {new Date(p.createdAt).toLocaleString("ar-EG")}
                    </div>
                  </div>
                  <div className="font-black text-rose-600 text-sm shrink-0">
                    {Number(p.amount).toLocaleString()} ج.م
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Popup Modal: صرف مرتب / سلفة */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={closePaymentModal}
          dir="rtl"
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    صرف مرتب / سلفة
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    سيتم خصم المبلغ مباشرة من رصيد الخزينة المختارة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePaymentModal}
                disabled={loading}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-700 text-xs font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الموظف *
                </label>
                <EmployeeSearchSelect
                  employees={employeeOptions}
                  value={selectedEmployeeId}
                  onChange={(empId) => {
                    setSelectedEmployeeId(empId);
                    if (modalError) setModalError(null);
                  }}
                  placeholder="اختر الموظف من القائمة أو ابحث بالاسم..."
                  showSalaryHint
                />
              </div>

              {selectedEmployee && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl border border-slate-200 p-3">
                  <div>
                    <div className="text-[11px] text-slate-500 font-semibold">
                      الراتب الأساسي
                    </div>
                    <div
                      className="text-xs font-black text-slate-900 font-mono mt-0.5"
                      dir="ltr"
                    >
                      {(selectedEmployee.baseSalary ?? 0).toLocaleString(
                        "en-US",
                        { minimumFractionDigits: 2 }
                      )}{" "}
                      EGP
                    </div>
                  </div>
                  <div className="sm:border-x border-slate-200/80">
                    <div className="text-[11px] text-slate-500 font-semibold">
                      سلف هذا الشهر
                    </div>
                    <div
                      className="text-xs font-black text-amber-600 font-mono mt-0.5"
                      dir="ltr"
                    >
                      {(
                        selectedEmployee.currentMonthAdvances ?? 0
                      ).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                      })}{" "}
                      EGP
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-semibold">
                      {paymentType === "ADVANCE" && numericAmount > 0
                        ? "الصافي بعد السلفة"
                        : "صافي الراتب المتبقي"}
                    </div>
                    <div
                      className={`text-xs font-black font-mono mt-0.5 ${
                        (selectedEmployee.remainingSalary ?? 0) -
                          (paymentType === "ADVANCE"
                            ? Math.max(0, numericAmount)
                            : 0) <
                        0
                          ? "text-rose-600"
                          : "text-emerald-600"
                      }`}
                      dir="ltr"
                    >
                      {(
                        (selectedEmployee.remainingSalary ?? 0) -
                        (paymentType === "ADVANCE"
                          ? Math.max(0, numericAmount)
                          : 0)
                      ).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                      })}{" "}
                      EGP
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    نوع الصرف
                  </label>
                  <select
                    value={paymentType}
                    onChange={(e) =>
                      setPaymentType(e.target.value as PaymentType)
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold h-[40px] outline-none focus:border-teal-500 cursor-pointer"
                  >
                    <option value="ADVANCE">سلفة موظف</option>
                    <option value="SALARY">راتب شهري</option>
                    <option value="BONUS">حافز / مكافأة</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    المبلغ (ج.م) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    placeholder="0.00"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold h-[40px] outline-none focus:border-teal-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  خزينة الصرف
                </label>
                <select
                  value={safeId}
                  onChange={(e) => setSafeId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white h-[40px] outline-none focus:border-teal-500 cursor-pointer"
                >
                  {safes.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (
                      {Number(
                        s.currentBalance ?? s.balance ?? 0
                      ).toLocaleString()}{" "}
                      ج.م)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ملاحظات إضافية
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: سلفة تخصم من راتب الشهر القادم..."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-xs bg-white outline-none focus:border-teal-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closePaymentModal}
                  disabled={loading}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {loading ? "جاري الصرف..." : "اعتماد وصرف"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
