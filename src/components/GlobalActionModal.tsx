'use client';

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { getAuthHeaders } from "@/lib/firebase";
import type { ModalActionType } from "@/lib/quick-action-modal";
import {
  X, Loader2, AlertCircle, Search, Trash2, Receipt, CheckCircle2, Plus
} from "lucide-react";
import type {
  DoctorFinanceSummary,
  EmployeePayrollSummary,
  SpecialExpenseTypeItem,
} from "@/lib/special-expenses";
import EmployeeSearchSelect from "@/components/EmployeeSearchSelect";
import PatientFormFields, {
  EMPTY_PATIENT_FORM,
  type PatientFormValues,
} from "@/components/PatientFormFields";
import { filterAndRankByName } from "@/lib/name-search";
import InvoiceReceiptPrintModal, {
  type IssuedInvoiceReceiptData,
} from "@/components/InvoiceReceiptPrintModal";
import { useAuth } from "@/components/AuthProvider";
import { getUserSystemSignature } from "@/lib/user-signature";
import {
  canViewDoctorFinancialDetails,
  canViewSafeBalance,
} from "@/lib/permissions";

export type { ModalActionType };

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
  const { dbUser } = useAuth();
  const canSeeSafeBalance = Boolean(
    dbUser && canViewSafeBalance(dbUser.role, dbUser.permissions)
  );
  const canSeeDoctorFinance = Boolean(
    dbUser && canViewDoctorFinancialDetails(dbUser.role, dbUser.permissions)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [issuedReceipt, setIssuedReceipt] = useState<IssuedInvoiceReceiptData | null>(null);

  // بيانات القوائم المرجعية
  const [departments, setDepartments] = useState<any[]>([]);
  const [patientsList, setPatientsList] = useState<any[]>([]);
  const [doctorsList, setDoctorsList] = useState<any[]>([]);
  const [servicesList, setServicesList] = useState<any[]>([]);
  const [appointmentsList, setAppointmentsList] = useState<any[]>([]);
  const [nursesList, setNursesList] = useState<any[]>([]);
  const [nursesLoading, setNursesLoading] = useState(false);
  const [expenseCategories, setExpenseCategories] = useState<any[]>([]);
  const [safesList, setSafesList] = useState<any[]>([]);
  const [expSpecialTypes, setExpSpecialTypes] = useState<SpecialExpenseTypeItem[]>([]);
  const [expEmployees, setExpEmployees] = useState<EmployeePayrollSummary[]>([]);
  const [expDoctors, setExpDoctors] = useState<DoctorFinanceSummary[]>([]);

  // حقول المريض (مطابقة تماماً لشاشة المرضى)
  const [patientForm, setPatientForm] = useState<PatientFormValues>(EMPTY_PATIENT_FORM);

  // حقول الموظف
  const [empName, setEmpName] = useState("");
  const [empPhone, setEmpPhone] = useState("");
  const [empRole, setEmpRole] = useState("موظف استقبال");
  const [empDepartmentId, setEmpDepartmentId] = useState("");
  const [empSalary, setEmpSalary] = useState("");

  const [doctorRatesList, setDoctorRatesList] = useState<
    Array<{
      doctorId: string;
      serviceId: string;
      commissionType: "PERCENTAGE" | "FIXED";
      commissionValue: number;
    }>
  >([]);
  const [approverSuggestions, setApproverSuggestions] = useState<string[]>([]);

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
  const [invItems, setInvItems] = useState<
    {
      id: string;
      name: string;
      specialty?: string;
      basePrice: number;
      extraPrice: number;
      price: number;
      qty: number;
    }[]
  >([]);
  const [invShowAllSpecialties, setInvShowAllSpecialties] = useState(false);
  const [invServicePickerOpen, setInvServicePickerOpen] = useState(false);
  const [invServiceSearch, setInvServiceSearch] = useState("");
  const [invTaxRate, setInvTaxRate] = useState<number>(0);
  const [invDiscountValue, setInvDiscountValue] = useState<number>(0);
  const [invDiscountType, setInvDiscountType] = useState<"AMOUNT" | "PERCENT">("AMOUNT");
  const [invAdjustmentReason, setInvAdjustmentReason] = useState("");
  const [invAdjustmentApprovedBy, setInvAdjustmentApprovedBy] = useState("");
  const [invPaidAmount, setInvPaidAmount] = useState<string>("");
  const [invSafeId, setInvSafeId] = useState<string>("");
  const [invNurse, setInvNurse] = useState("");
  const [invNotes, setInvNotes] = useState("");

  // حقول الكشف / الموعد الجديد
  const [appPatientSearch, setAppPatientSearch] = useState("");
  const [appSelectedPatientId, setAppSelectedPatientId] = useState("");
  const [showAppPatientDropdown, setShowAppPatientDropdown] = useState(false);
  const [appPhone, setAppPhone] = useState("");
  const [appDoctorId, setAppDoctorId] = useState("");
  const [appTimeSlot, setAppTimeSlot] = useState("10:00 ص");
  const [appDate, setAppDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [appNotes, setAppNotes] = useState("");

  // حقول المصروف الجديد
  const [expSelectedSpecialId, setExpSelectedSpecialId] = useState("");
  const [expSelectedDoctorId, setExpSelectedDoctorId] = useState("");
  const [expSelectedEmployeeId, setExpSelectedEmployeeId] = useState("");
  const [expOverrideCenterPct, setExpOverrideCenterPct] = useState("50");
  const [expMainCatId, setExpMainCatId] = useState("");
  const [expSubCatId, setExpSubCatId] = useState("");
  const [expSafeId, setExpSafeId] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expDescription, setExpDescription] = useState("");

  useEffect(() => {
    setError("");
    let cancelled = false;

    async function loadReferences() {
      const authHeaders = await getAuthHeaders();
      const safeJson = (r: Response) => (r.ok ? r.json() : null);

      if (actionType === "employee") {
        fetch("/api/hr/departments", { headers: authHeaders })
          .then(safeJson)
          .then((data) => {
            if (cancelled || !data) return;
            const list = Array.isArray(data) ? data : data.departments || [];
            setDepartments(list);
            if (list.length > 0 && !empDepartmentId) setEmpDepartmentId(list[0].id);
          })
          .catch(() => {});
      }

      if (actionType === "appointment") {
        Promise.all([
          fetch("/api/patients", { headers: authHeaders }).then(safeJson).catch(() => null),
          fetch("/api/doctors", { headers: authHeaders }).then(safeJson).catch(() => null),
        ]).then(([pts, docs]) => {
          if (cancelled) return;
          if (pts) setPatientsList(Array.isArray(pts) ? pts : pts.patients || []);
          if (docs) {
            const dList = Array.isArray(docs) ? docs : docs.doctors || [];
            setDoctorsList(dList);
            if (dList.length > 0 && !appDoctorId) {
              setAppDoctorId(dList[0].id);
            }
          }
        });
      }

      if (actionType === "expense") {
        setExpSelectedSpecialId("");
        fetch("/api/finance/expenses", { headers: authHeaders })
          .then(safeJson)
          .then((data) => {
            if (cancelled || !data) return;
            const cats = Array.isArray(data.categories) ? data.categories : [];
            const safes = Array.isArray(data.safes) ? data.safes : [];
            const specials = Array.isArray(data.specialExpenses) ? data.specialExpenses : [];
            const emps = Array.isArray(data.employees) ? data.employees : [];
            const docs = Array.isArray(data.doctors) ? data.doctors : [];
            setExpenseCategories(cats);
            setSafesList(safes);
            setExpSpecialTypes(specials);
            setExpEmployees(emps);
            setExpDoctors(docs);
            const firstMain = cats.find((c: any) => !c.parentId);
            if (firstMain && !expMainCatId) setExpMainCatId(firstMain.id);
            const firstSafe = safes.find((s: any) => s.isActive) || safes[0];
            if (firstSafe && !expSafeId) setExpSafeId(firstSafe.id);
            if (emps[0]?.id && !expSelectedEmployeeId) setExpSelectedEmployeeId(emps[0].id);
            if (docs[0]?.id && !expSelectedDoctorId) setExpSelectedDoctorId(docs[0].id);
          })
          .catch(() => {});
      }

      if (actionType === "invoice") {
        setNursesLoading(true);
        Promise.all([
          fetch("/api/patients", { headers: authHeaders }).then(safeJson).catch(() => []),
          fetch("/api/doctors", { headers: authHeaders }).then(safeJson).catch(() => []),
          fetch("/api/services", { headers: authHeaders }).then(safeJson).catch(() => []),
          fetch("/api/appointments", { headers: authHeaders }).then(safeJson).catch(() => []),
          fetch("/api/hr/employees", { headers: authHeaders }).then(safeJson).catch(() => []),
          fetch("/api/hr/departments", { headers: authHeaders }).then(safeJson).catch(() => []),
          canSeeDoctorFinance
            ? fetch("/api/doctors/commissions", { headers: authHeaders }).then(safeJson).catch(() => [])
            : Promise.resolve([]),
          fetch("/api/finance/safes", { headers: authHeaders, cache: "no-store" }).then(safeJson).catch(() => null),
        ])
          .then(([pts, docs, srvs, apps, emps, depts, commRates, safesData]) => {
            if (cancelled) return;
            const rawSafes = Array.isArray(safesData)
              ? safesData
              : Array.isArray(safesData?.safes)
              ? safesData.safes
              : [];
            const activeSafes = rawSafes.filter(
              (s: any) => s && s.isActive !== false && s.isLinkedToAccounts !== false
            );
            setSafesList(activeSafes);
            if (activeSafes.length > 0) {
              setInvSafeId((prev) =>
                prev && activeSafes.some((s: any) => String(s.id) === String(prev))
                  ? prev
                  : String(activeSafes[0].id)
              );
            } else {
              setInvSafeId("");
            }
            setPatientsList(Array.isArray(pts) ? pts : pts?.patients || []);
            const resolvedDocs = Array.isArray(docs) ? docs : docs?.doctors || [];
            setDoctorsList(resolvedDocs);
            setDoctorRatesList(Array.isArray(commRates) ? commRates : []);
            const resolvedServices = Array.isArray(srvs) ? srvs : srvs?.services || [];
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
            setAppointmentsList(Array.isArray(apps) ? apps : apps?.appointments || []);

            const deptArr = Array.isArray(depts) ? depts : depts?.departments || [];
            const deptNameById = new Map<string, string>();
            for (const d of deptArr) {
              if (d?.id && d?.name) {
                deptNameById.set(String(d.id), String(d.name));
              }
            }

            const isNursingText = (raw: unknown) => {
              const s = String(raw || "").trim().toLowerCase();
              return (
                s.includes("تمريض") ||
                s.includes("ممرض") ||
                s.includes("nursing") ||
                s.includes("nurse")
              );
            };

            const empArr = Array.isArray(emps) ? emps : emps?.employees || [];
            const activeEmployees = empArr.filter((e: any) => e && e.isActive !== false);

            // جمع اقتراحات أسماء المسؤولين والأطباء لتسهيل اختيار المسؤول المعتمد
            const approverSet = new Set<string>();
            for (const e of activeEmployees) {
              const nm = String(e.fullName || e.name || "").trim();
              if (nm) approverSet.add(nm);
            }
            for (const d of resolvedDocs) {
              const nm = String(d.fullName || d.name || "").trim();
              if (nm) approverSet.add(nm);
            }
            setApproverSuggestions(
              Array.from(approverSet).sort((a, b) => a.localeCompare(b, "ar"))
            );

            // مطابقة الموظفين التابعين لقسم التمريض (مع استبعاد الأطباء ما لم يكن مسماهم تمريضياً)
            const nursingDeptEmployees = activeEmployees.filter((e: any) => {
              const deptRaw = String(e.department || "").trim();
              const resolvedDeptName = deptNameById.get(deptRaw) || deptRaw;
              const jobTitle = String(e.jobTitle || "").trim();
              const roleUpper = String(e.role || "").toUpperCase();

              const inNursingDept = isNursingText(resolvedDeptName);
              const hasNursingRole = roleUpper === "NURSE" || isNursingText(jobTitle);

              if (inNursingDept) {
                if (roleUpper === "DOCTOR" && !isNursingText(jobTitle)) return false;
                return true;
              }
              return hasNursingRole;
            });

            nursingDeptEmployees.sort((a: any, b: any) =>
              String(a.fullName || a.name || "").localeCompare(
                String(b.fullName || b.name || ""),
                "ar"
              )
            );
            setNursesList(nursingDeptEmployees);
          })
          .finally(() => {
            if (!cancelled) setNursesLoading(false);
          });
      }
    }

    if (actionType) {
      loadReferences();
    }

    return () => {
      cancelled = true;
    };
  }, [actionType]);

  const filteredPatients = useMemo(() => {
    if (!patientSearch.trim()) return patientsList.slice(0, 8);
    return filterAndRankByName(
      patientsList,
      patientSearch,
      (p: any) => [p.name || p.fullName],
      (p: any) => [p.phone, p.fileNumber]
    ).slice(0, 8);
  }, [patientsList, patientSearch]);

  const filteredAppPatients = useMemo(() => {
    if (!appPatientSearch.trim()) return patientsList.slice(0, 8);
    return filterAndRankByName(
      patientsList,
      appPatientSearch,
      (p: any) => [p.name || p.fullName],
      (p: any) => [p.phone, p.fileNumber]
    ).slice(0, 8);
  }, [patientsList, appPatientSearch]);

  const expMainCategories = useMemo(
    () => expenseCategories.filter((c: any) => !c.parentId),
    [expenseCategories]
  );

  const expSubCategories = useMemo(
    () => expenseCategories.filter((c: any) => c.parentId === expMainCatId),
    [expenseCategories, expMainCatId]
  );

  const activeExpSpecialTypes = useMemo(
    () => expSpecialTypes.filter((s) => s.isActive),
    [expSpecialTypes]
  );

  const selectedExpSpecialType = useMemo(
    () => expSpecialTypes.find((s) => s.id === expSelectedSpecialId) || null,
    [expSpecialTypes, expSelectedSpecialId]
  );

  const selectedExpDoctorSummary = useMemo(
    () => expDoctors.find((d) => d.id === expSelectedDoctorId) || null,
    [expDoctors, expSelectedDoctorId]
  );

  const selectedExpEmployeeSummary = useMemo(
    () => expEmployees.find((e) => e.id === expSelectedEmployeeId) || null,
    [expEmployees, expSelectedEmployeeId]
  );

  const expNumericAmountPreview = Number(expAmount || 0);
  const expEffectiveCenterPct = Math.min(
    100,
    Math.max(
      0,
      Number.isFinite(Number(expOverrideCenterPct))
        ? Number(expOverrideCenterPct)
        : selectedExpSpecialType?.centerSharePercent ?? 50
    )
  );
  const expEffectiveDoctorPct = Number((100 - expEffectiveCenterPct).toFixed(2));
  const expPreviewCenterShare = Number(
    ((Math.max(0, expNumericAmountPreview) * expEffectiveCenterPct) / 100).toFixed(2)
  );
  const expPreviewDoctorShare = Number(
    (Math.max(0, expNumericAmountPreview) - expPreviewCenterShare).toFixed(2)
  );

  const handleSelectExpSpecial = (nextId: string) => {
    setExpSelectedSpecialId(nextId);
    setError("");
    const found = expSpecialTypes.find((s) => s.id === nextId);
    if (found) {
      setExpOverrideCenterPct(String(found.centerSharePercent));
      if (!expSelectedDoctorId && expDoctors[0]?.id) {
        setExpSelectedDoctorId(expDoctors[0].id);
      }
      if (!expSelectedEmployeeId && expEmployees[0]?.id) {
        setExpSelectedEmployeeId(expEmployees[0].id);
      }
    }
  };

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
    return doctorsList.filter(
      (d: any) => !d.specialty || String(d.specialty).trim() === invSpecialty.trim()
    );
  }, [doctorsList, invSpecialty]);

  const filteredServices = useMemo(() => {
    if (invShowAllSpecialties) return servicesList;
    const selectedDoc = doctorsList.find(
      (d: any) => String(d.id) === String(invDoctorId)
    );
    const targetSpecName = (invSpecialty || selectedDoc?.specialty || "").trim();
    const targetSpecId =
      selectedDoc?.specialtyId &&
      (!invSpecialty || String(selectedDoc.specialty || "").trim() === invSpecialty.trim())
        ? String(selectedDoc.specialtyId)
        : "";

    if (!targetSpecName && !targetSpecId) return servicesList;

    return servicesList.filter((srv: any) => {
      if (targetSpecId && srv.specialtyId && String(srv.specialtyId) === targetSpecId) {
        return true;
      }
      const srvSpecName = String(srv.specialty || srv.specialtyName || "").trim();
      if (targetSpecName && srvSpecName && srvSpecName === targetSpecName) {
        return true;
      }
      return false;
    });
  }, [servicesList, doctorsList, invSpecialty, invDoctorId, invShowAllSpecialties]);

  const searchableServices = useMemo(() => {
    const q = invServiceSearch.trim().toLowerCase();
    if (!q) return filteredServices;
    return filteredServices.filter((srv: any) => {
      const name = String(srv.name || "").toLowerCase();
      const spec = String(srv.specialty || srv.specialtyName || "").toLowerCase();
      return name.includes(q) || spec.includes(q);
    });
  }, [filteredServices, invServiceSearch]);

  const totals = useMemo(() => {
    const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
    const baseSubtotal = round2(
      invItems.reduce((acc, item) => acc + item.basePrice * item.qty, 0)
    );
    const surchargeTotal = round2(
      invItems.reduce((acc, item) => acc + Math.max(0, item.extraPrice) * item.qty, 0)
    );
    const subtotal = round2(baseSubtotal + surchargeTotal);
    const rawDiscount = Math.max(0, Number(invDiscountValue || 0));
    const discountAmount = round2(
      invDiscountType === "PERCENT"
        ? (subtotal * rawDiscount) / 100
        : rawDiscount
    );
    const afterDiscount = round2(Math.max(0, subtotal - discountAmount));
    const taxAmount = round2((afterDiscount * Math.max(0, Number(invTaxRate || 0))) / 100);
    const grandTotal = round2(afterDiscount + taxAmount);

    // معاينة نصيب الطبيب وفقاً لمعادلة نسبته المسجلة مسبقاً (شاملة السعر الزائد)
    let doctorShareTotal = 0;
    let doctorExtraShare = 0;
    let hasDoctorFormula = false;

    if (invDoctorId && invItems.length > 0) {
      const docRates = doctorRatesList.filter(
        (r) => String(r.doctorId) === String(invDoctorId)
      );
      const rateByService = new Map(docRates.map((r) => [String(r.serviceId), r]));
      const pctRates = docRates
        .filter((r) => r.commissionType === "PERCENTAGE" && Number(r.commissionValue) > 0)
        .map((r) => Number(r.commissionValue));
      const fallbackPct =
        pctRates.length > 0
          ? round2(pctRates.reduce((s, v) => s + v, 0) / pctRates.length)
          : 0;
      const netRatio =
        subtotal > 0 ? Math.max(0, Math.min(1, grandTotal / subtotal)) : 1;

      for (const item of invItems) {
        const lineBaseTotal = round2(item.basePrice * item.qty);
        const lineExtraTotal = round2(Math.max(0, item.extraPrice) * item.qty);
        const lineNet = round2((lineBaseTotal + lineExtraTotal) * netRatio);
        const extraNet = round2(lineExtraTotal * netRatio);
        const rate = rateByService.get(String(item.id));

        if (rate) {
          hasDoctorFormula = true;
          const val = Math.max(0, Number(rate.commissionValue || 0));
          if (rate.commissionType === "PERCENTAGE") {
            doctorShareTotal = round2(doctorShareTotal + round2((lineNet * val) / 100));
            if (extraNet > 0) {
              doctorExtraShare = round2(doctorExtraShare + round2((extraNet * val) / 100));
            }
          } else {
            const baseShare = round2(val * item.qty);
            const impliedRatio =
              item.basePrice > 0
                ? Math.min(1, val / item.basePrice)
                : fallbackPct / 100;
            const extraShare =
              extraNet > 0 && impliedRatio > 0 ? round2(extraNet * impliedRatio) : 0;
            doctorShareTotal = round2(doctorShareTotal + baseShare + extraShare);
            doctorExtraShare = round2(doctorExtraShare + extraShare);
          }
        } else if (fallbackPct > 0) {
          hasDoctorFormula = true;
          doctorShareTotal = round2(
            doctorShareTotal + round2((lineNet * fallbackPct) / 100)
          );
          if (extraNet > 0) {
            doctorExtraShare = round2(
              doctorExtraShare + round2((extraNet * fallbackPct) / 100)
            );
          }
        }
      }
    }

    return {
      baseSubtotal,
      surchargeTotal,
      subtotal,
      discountAmount,
      taxAmount,
      grandTotal,
      doctorShareTotal,
      doctorExtraShare,
      hasDoctorFormula,
    };
  }, [invItems, invDiscountValue, invDiscountType, invTaxRate, invDoctorId, doctorRatesList]);

  const hasPriceAdjustment = totals.discountAmount > 0 || totals.surchargeTotal > 0;

  if (!actionType) {
    return issuedReceipt ? (
      <InvoiceReceiptPrintModal
        receipt={issuedReceipt}
        onClose={() => setIssuedReceipt(null)}
      />
    ) : null;
  }

  const handleAddServiceItem = (serviceId: string) => {
    if (!serviceId) return;
    const srv = servicesList.find((s: any) => String(s.id) === String(serviceId));
    if (!srv) return;

    const basePrice = Math.max(0, Number(srv.price || 0));
    const srvSpec = String(srv.specialty || srv.specialtyName || "").trim();
    if (!invSpecialty && srvSpec) {
      setInvSpecialty(srvSpec);
    }
    setInvItems((prev) => {
      const existing = prev.find((i) => i.id === String(srv.id));
      if (existing) {
        return prev.map((i) => (i.id === String(srv.id) ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          id: String(srv.id),
          name: srv.name,
          specialty: srvSpec || undefined,
          basePrice,
          extraPrice: 0,
          price: basePrice,
          qty: 1,
        },
      ];
    });
  };

  const handleItemExtraPriceChange = (itemId: string, rawVal: string) => {
    const parsed = rawVal === "" ? 0 : Math.max(0, Number(rawVal));
    const safeExtra = Number.isFinite(parsed) ? parsed : 0;
    setInvItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              extraPrice: safeExtra,
              price: Math.round((item.basePrice + safeExtra) * 100) / 100,
            }
          : item
      )
    );
  };

  const handleItemQtyChange = (itemId: string, delta: number) => {
    setInvItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, qty: Math.max(1, item.qty + delta) }
          : item
      )
    );
  };

  const resetFormState = () => {
    setPatientForm(EMPTY_PATIENT_FORM);
    setEmpName("");
    setEmpPhone("");
    setEmpSalary("");
    setPatientSearch("");
    setSelectedPatientId("");
    setInvSpecialty("");
    setInvDoctorId("");
    setInvItems([]);
    setInvTaxRate(0);
    setInvDiscountValue(0);
    setInvDiscountType("AMOUNT");
    setInvAdjustmentReason("");
    setInvAdjustmentApprovedBy("");
    setInvPaidAmount("");
    setInvSafeId((prev) => prev || (safesList[0]?.id ? String(safesList[0].id) : ""));
    setInvNotes("");
    setAppPatientSearch("");
    setAppSelectedPatientId("");
    setAppPhone("");
    setAppNotes("");
    setExpSelectedSpecialId("");
    setExpOverrideCenterPct("50");
    setExpAmount("");
    setExpDescription("");
    setExpSubCatId("");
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
          name: patientForm.fullName,
          fullName: patientForm.fullName,
          phone: patientForm.phone,
          gender: patientForm.gender,
          birthDate: patientForm.birthDate || undefined,
          nationalId: patientForm.nationalId || undefined,
          address: patientForm.address || undefined,
          leadSource: patientForm.leadSource || undefined,
          allergies: patientForm.allergies || undefined,
          medicalHistory: patientForm.medicalHistory || undefined,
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
        if (!invNurse.trim()) throw new Error("يرجى اختيار اسم التمريض من القائمة");
        if (hasPriceAdjustment) {
          if (!invAdjustmentReason.trim()) {
            throw new Error("يرجى توضيح سبب الخصم أو الزيادة (حقل إجباري)");
          }
          if (!invAdjustmentApprovedBy.trim()) {
            throw new Error("يرجى كتابة اسم المسؤول الذي اعتمد الخصم أو الزيادة (حقل إجباري)");
          }
        }

        const paidAmountNum =
          invPaidAmount !== ""
            ? Math.max(0, Number(invPaidAmount))
            : totals.grandTotal;
        if (paidAmountNum > 0 && safesList.length > 0 && !invSafeId) {
          throw new Error("يرجى اختيار الخزينة المستلمة للدفع");
        }
        const computedStatus =
          paidAmountNum >= totals.grandTotal
            ? "PAID"
            : paidAmountNum > 0
            ? "PARTIAL"
            : "NEW";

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
          surchargeTotal: totals.surchargeTotal,
          discount: totals.discountAmount,
          tax: totals.taxAmount,
          totalAmount: totals.grandTotal,
          paidAmount: paidAmountNum,
          safeId: paidAmountNum > 0 ? invSafeId || undefined : undefined,
          amount: totals.grandTotal,
          nurseName: invNurse.trim(),
          adjustmentReason: hasPriceAdjustment ? invAdjustmentReason.trim() : undefined,
          adjustmentApprovedBy: hasPriceAdjustment ? invAdjustmentApprovedBy.trim() : undefined,
          notes: invNotes.trim(),
          status: computedStatus,
        };
      } else if (actionType === "appointment") {
        if (!appSelectedPatientId && (!appPatientSearch.trim() || !appPhone.trim())) {
          throw new Error("يرجى اختيار مريض مسجل أو إدخال اسم المريض ورقم الهاتف");
        }
        const selectedDoc = doctorsList.find((d: any) => String(d.id) === String(appDoctorId));
        endpoint = "/api/appointments";
        payload = {
          patientId: appSelectedPatientId || undefined,
          patientName: appPatientSearch.trim(),
          patientPhone: appPhone.trim(),
          doctorId: appDoctorId || undefined,
          doctorName: selectedDoc?.name || selectedDoc?.fullName || "",
          specialtyId: selectedDoc?.specialtyId || undefined,
          appointmentDate: appDate,
          date: appDate,
          timeSlot: appTimeSlot,
          notes: appNotes.trim() || undefined,
          status: "SCHEDULED",
        };
      } else if (actionType === "expense") {
        const numericAmount = Number(expAmount);
        if (!(numericAmount > 0)) throw new Error("يرجى إدخال مبلغ صحيح أكبر من الصفر");

        if (selectedExpSpecialType) {
          if (
            selectedExpSpecialType.kind === "EMPLOYEE_ADVANCE" &&
            !expSelectedEmployeeId
          ) {
            throw new Error("يرجى اختيار الموظف لصرف السلفة");
          }
          if (
            (selectedExpSpecialType.kind === "DOCTOR_PAYOUT" ||
              selectedExpSpecialType.kind === "SHARED_SPLIT") &&
            !expSelectedDoctorId
          ) {
            throw new Error("يرجى اختيار الطبيب المرتبط بالمصروف");
          }
        } else {
          if (!expMainCatId) throw new Error("يرجى اختيار البند الرئيسي للمصروف");
          if (!expDescription.trim()) throw new Error("يرجى كتابة بيان / سبب المصروف");
        }

        endpoint = "/api/finance/expenses";
        payload = selectedExpSpecialType
          ? {
              specialExpenseId: selectedExpSpecialType.id,
              doctorId:
                selectedExpSpecialType.kind !== "EMPLOYEE_ADVANCE"
                  ? expSelectedDoctorId
                  : undefined,
              employeeId:
                selectedExpSpecialType.kind === "EMPLOYEE_ADVANCE"
                  ? expSelectedEmployeeId
                  : undefined,
              centerSharePercent:
                selectedExpSpecialType.kind === "SHARED_SPLIT"
                  ? expEffectiveCenterPct
                  : undefined,
              safeId: expSafeId || null,
              amount: numericAmount,
              expenseDate: expDate,
              description: expDescription.trim(),
            }
          : {
              categoryId: expMainCatId,
              subCategoryId: expSubCatId || undefined,
              safeId: expSafeId || null,
              amount: numericAmount,
              expenseDate: expDate,
              description: expDescription.trim(),
            };
      }

      const authHeaders = await getAuthHeaders();
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || "تعذر حفظ البيانات، تأكد من الحقول المطلوبة");
      }

      const responseData = await res.json().catch(() => ({}));

      if (actionType === "invoice") {
        const createdInv = responseData?.invoice;
        const selectedDoc = doctorsList.find(
          (d: any) => String(d.id) === String(invDoctorId)
        );
        const selectedSafe = safesList.find(
          (s: any) => String(s.id) === String(invSafeId)
        );
        const selectedPatientObj = patientsList.find(
          (p: any) => String(p.id) === String(selectedPatientId)
        );
        const receiptItems =
          Array.isArray(responseData?.items) && responseData.items.length > 0
            ? responseData.items.map((it: any, idx: number) => ({
                id: String(it.id || idx),
                name: String(it.name || "خدمة"),
                qty: Number(it.qty || 1),
                unitPrice: Number(it.unitPrice ?? it.price ?? 0),
                totalPrice: Number(
                  it.totalPrice ?? Number(it.unitPrice ?? it.price ?? 0) * Number(it.qty || 1)
                ),
              }))
            : invItems.map((it) => ({
                id: String(it.id),
                name: it.name,
                qty: it.qty,
                unitPrice: it.price,
                totalPrice: Math.round(it.price * it.qty * 100) / 100,
              }));

        const paidNum =
          createdInv?.paidAmount !== undefined
            ? Number(createdInv.paidAmount)
            : Number(payload?.paidAmount ?? 0);

        setIssuedReceipt({
          invoiceId: String(createdInv?.id || ""),
          invoiceNumber: String(createdInv?.invoiceNumber || createdInv?.id || "—"),
          receiptNumber: responseData?.receiptNumber || null,
          issuedAt: createdInv?.invoiceDate || createdInv?.createdAt || new Date().toISOString(),
          status: String(createdInv?.status || payload?.status || "NEW"),
          patientName:
            responseData?.patient?.fullName ||
            selectedPatientObj?.fullName ||
            selectedPatientObj?.name ||
            patientSearch.trim(),
          patientFileNumber:
            responseData?.patient?.fileNumber || selectedPatientObj?.fileNumber || null,
          patientPhone:
            responseData?.patient?.phone || selectedPatientObj?.phone || null,
          doctorName: selectedDoc?.name || selectedDoc?.fullName || "",
          specialty: invSpecialty || selectedDoc?.specialty?.name || selectedDoc?.specialty || null,
          nurseName: invNurse.trim() || null,
          cashierName: dbUser ? getUserSystemSignature(dbUser, "") || null : null,
          safeName: responseData?.safeName || (paidNum > 0 ? selectedSafe?.name || null : null),
          paymentMethodName: responseData?.paymentMethodName || null,
          items: receiptItems,
          subtotal: Number(createdInv?.subtotal ?? totals.subtotal),
          discount: Number(createdInv?.discount ?? totals.discountAmount),
          tax: Number(createdInv?.tax ?? totals.taxAmount),
          totalAmount: Number(createdInv?.totalAmount ?? totals.grandTotal),
          paidAmount: paidNum,
          notes: invNotes.trim() || null,
        });
      }

      resetFormState();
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
        className={`bg-white rounded-3xl border border-slate-200 shadow-2xl w-full ${
          actionType === "expense" || actionType === "invoice" ? "max-w-xl" : "max-w-lg"
        } my-auto overflow-hidden animate-in fade-in zoom-in-95 duration-150`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
          {actionType === "expense" ? (
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  إضافة مصروف جديد
                </h2>
                <p className="text-[11px] text-slate-500">
                  تسجيل سند صرف وخصم القيمة من الخزينة المختارة
                </p>
              </div>
            </div>
          ) : (
            <h2 className="text-base font-black text-slate-800">
              {actionType === "invoice" && "فاتورة جديدة"}
              {actionType === "patient" && "تسجيل ملف مريض جديد"}
              {actionType === "employee" && "إضافة موظف جديد"}
              {actionType === "appointment" && "حجز كشف / موعد جديد"}
            </h2>
          )}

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
                    onChange={(e) => {
                      const nextSpec = e.target.value;
                      setInvSpecialty(nextSpec);
                      if (nextSpec && invDoctorId) {
                        const doc = doctorsList.find(
                          (d: any) => String(d.id) === String(invDoctorId)
                        );
                        if (doc?.specialty && String(doc.specialty).trim() !== nextSpec.trim()) {
                          setInvDoctorId("");
                        }
                      }
                      if (nextSpec) setInvShowAllSpecialties(false);
                    }}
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
                    onChange={(e) => {
                      const nextDocId = e.target.value;
                      setInvDoctorId(nextDocId);
                      const doc = doctorsList.find(
                        (d: any) => String(d.id) === String(nextDocId)
                      );
                      if (doc?.specialty && String(doc.specialty).trim() !== invSpecialty.trim()) {
                        const nextSpec = String(doc.specialty).trim();
                        setInvSpecialty(nextSpec);
                        setInvShowAllSpecialties(false);
                      }
                    }}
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

              <div className="space-y-2.5">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-700">
                      الخدمات والبنود
                    </label>
                    {invItems.length > 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 text-[#0284c7] text-[11px] font-black font-mono">
                        {invItems.length} {invItems.length === 1 ? "خدمة" : "خدمات"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {invSpecialty && (
                      <button
                        type="button"
                        onClick={() => setInvShowAllSpecialties((prev) => !prev)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          invShowAllSpecialties
                            ? "bg-sky-50 border-sky-200 text-[#0284c7]"
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {invShowAllSpecialties ? "كل التخصصات ✓" : "عرض كل التخصصات"}
                      </button>
                    )}

                    <select
                      value=""
                      disabled={filteredServices.length === 0}
                      onChange={(e) => handleAddServiceItem(e.target.value)}
                      className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold bg-[#f8fafc] text-[#0284c7] outline-none focus:border-[#0284c7] disabled:opacity-60 disabled:cursor-not-allowed max-w-[230px]"
                    >
                      {filteredServices.length === 0 ? (
                        <option value="">لا توجد خدمات مسجلة لهذا التخصص</option>
                      ) : (
                        <>
                          <option value="">
                            {invShowAllSpecialties || !invSpecialty
                              ? "+ إضافة خدمة سريعة..."
                              : `+ إضافة من خدمات ${invSpecialty}`}
                          </option>
                          {filteredServices.map((srv: any) => {
                            const srvSpec = String(srv.specialty || srv.specialtyName || "").trim();
                            return (
                              <option key={srv.id} value={srv.id}>
                                {srv.name}
                                {(invShowAllSpecialties || !invSpecialty) && srvSpec
                                  ? ` [${srvSpec}]`
                                  : ""}{" "}
                                ({Number(srv.price || 0).toFixed(2)} EGP)
                              </option>
                            );
                          })}
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {invItems.length === 0 ? (
                  <div className="border border-dashed border-slate-300 rounded-xl p-3.5 text-center text-[11px] text-slate-500 bg-slate-50/60 space-y-2">
                    <div>
                      يمكنك إضافة خدمة واحدة أو أكثر داخل نفس الفاتورة. السعر الأساسي يُؤخذ من قائمة الخدمات، ويمكن إضافة سعر زائد على أي خدمة ليُحتسب ضمن نسبة الطبيب.
                    </div>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                    {invItems.map((item, idx) => (
                      <div key={item.id} className="px-3 py-2.5 bg-white space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-black font-mono shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-slate-800">{item.name}</span>
                            {item.specialty && item.specialty !== invSpecialty && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                {item.specialty}
                              </span>
                            )}
                            <span className="text-[11px] text-slate-400 font-mono" dir="ltr">
                              (أساسي {item.basePrice.toFixed(2)})
                            </span>
                            {item.extraPrice > 0 && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-sky-50 text-[#0284c7] text-[10px] font-bold font-mono" dir="ltr">
                                +{item.extraPrice.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                              <button
                                type="button"
                                onClick={() => handleItemQtyChange(item.id, -1)}
                                className="px-2 py-0.5 text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <span className="px-2 py-0.5 text-[11px] font-black text-slate-800 font-mono">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleItemQtyChange(item.id, 1)}
                                className="px-2 py-0.5 text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                            <span className="font-black text-slate-800 font-mono min-w-[82px] text-left" dir="ltr">
                              EGP {(item.price * item.qty).toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setInvItems((prev) => prev.filter((i) => i.id !== item.id))}
                              className="text-rose-500 hover:text-rose-700 cursor-pointer"
                              aria-label="حذف الخدمة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                          <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                            <span>سعر زائد عن سعر الخدمة المسجل (+ EGP)</span>
                            {item.qty > 1 && (
                              <span className="text-[10px] text-slate-400 font-normal">(للوحدة)</span>
                            )}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            dir="ltr"
                            placeholder="0.00"
                            value={item.extraPrice === 0 ? "" : item.extraPrice}
                            onChange={(e) => handleItemExtraPriceChange(item.id, e.target.value)}
                            className="w-28 border border-slate-200 focus:border-[#0284c7] bg-slate-50/70 focus:bg-white rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-right outline-none transition"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* زر إضافة خدمة أخرى + منتقي الخدمات المتعددة بالبحث */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setInvServicePickerOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-[#0284c7] border border-sky-200/80 text-xs font-bold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {invItems.length > 0 ? "إضافة خدمة أخرى للفاتورة" : "اختيار خدمات متعددة للفاتورة"}
                  </button>

                  {invServicePickerOpen && (
                    <div className="border border-sky-200 rounded-xl bg-slate-50/80 p-3 space-y-2.5">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
                          <input
                            type="text"
                            value={invServiceSearch}
                            onChange={(e) => setInvServiceSearch(e.target.value)}
                            placeholder="ابحث باسم الخدمة واضغط لإضافتها (يمكن اختيار أكثر من خدمة)..."
                            className="w-full bg-white border border-slate-200 focus:border-[#0284c7] rounded-lg pr-8 pl-3 py-1.5 text-xs outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setInvServicePickerOpen(false);
                            setInvServiceSearch("");
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          إغلاق
                        </button>
                      </div>

                      <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200/80 rounded-lg">
                        {searchableServices.length === 0 ? (
                          <div className="p-3 text-center text-[11px] text-slate-400">
                            لا توجد خدمات مطابقة للبحث.
                            {!invShowAllSpecialties && invSpecialty && (
                              <button
                                type="button"
                                onClick={() => setInvShowAllSpecialties(true)}
                                className="mr-1.5 text-[#0284c7] font-bold hover:underline cursor-pointer"
                              >
                                عرض خدمات كل التخصصات
                              </button>
                            )}
                          </div>
                        ) : (
                          searchableServices.map((srv: any) => {
                            const added = invItems.find((i) => i.id === String(srv.id));
                            const srvSpec = String(srv.specialty || srv.specialtyName || "").trim();
                            return (
                              <button
                                key={srv.id}
                                type="button"
                                onClick={() => handleAddServiceItem(String(srv.id))}
                                className={`w-full text-right px-3 py-2 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                                  added ? "bg-emerald-50/60 hover:bg-emerald-50" : "hover:bg-sky-50/60"
                                }`}
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  <Plus className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                                  <span className="font-bold text-slate-800 truncate">{srv.name}</span>
                                  {srvSpec && (invShowAllSpecialties || !invSpecialty) && (
                                    <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                                      {srvSpec}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {added && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-black font-mono">
                                      مضافة ×{added.qty}
                                    </span>
                                  )}
                                  <span className="font-mono font-bold text-slate-700" dir="ltr">
                                    {Number(srv.price || 0).toFixed(2)} EGP
                                  </span>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الضريبة (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={invTaxRate}
                    onChange={(e) => setInvTaxRate(Math.max(0, Number(e.target.value)))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الخصم</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={invDiscountValue}
                    onChange={(e) => setInvDiscountValue(Math.max(0, Number(e.target.value)))}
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

              {hasPriceAdjustment && (
                <div className="rounded-2xl border-2 border-amber-300/90 bg-amber-50/75 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-amber-900">
                      {totals.discountAmount > 0 && totals.surchargeTotal > 0
                        ? "بيانات اعتماد الخصم والزيادة (إجباري)"
                        : totals.discountAmount > 0
                        ? "بيانات اعتماد الخصم للمريض (إجباري)"
                        : "بيانات اعتماد الزيادة على سعر الخدمة (إجباري)"}
                    </span>
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-200/70 px-2 py-0.5 rounded-md">
                      حقول إجبارية
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-amber-950 mb-1">
                      {totals.discountAmount > 0 && totals.surchargeTotal > 0
                        ? "سبب الخصم والزيادة *"
                        : totals.discountAmount > 0
                        ? "سبب الخصم *"
                        : "سبب الزيادة *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={invAdjustmentReason}
                      onChange={(e) => setInvAdjustmentReason(e.target.value)}
                      placeholder={
                        totals.discountAmount > 0 && totals.surchargeTotal > 0
                          ? "اكتب سبب الخصم والزيادة بوضوح..."
                          : totals.discountAmount > 0
                          ? "مثال: خصم حالة إنسانية / خصم متابعة / خصم تعاقد..."
                          : "مثال: إجراء إضافي / وقت ممتد / طلب خاص من المريض..."
                      }
                      className="w-full border border-amber-300 bg-white rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-amber-950 mb-1">
                      {totals.discountAmount > 0 && totals.surchargeTotal > 0
                        ? "اسم المسؤول الذي اعتمد الخصم والزيادة *"
                        : totals.discountAmount > 0
                        ? "اسم المسؤول الذي اعتمد الخصم *"
                        : "اسم المسؤول الذي اعتمد الزيادة *"}
                    </label>
                    <input
                      type="text"
                      required
                      list="invoice-approver-suggestions"
                      value={invAdjustmentApprovedBy}
                      onChange={(e) => setInvAdjustmentApprovedBy(e.target.value)}
                      placeholder="اكتب أو اختر اسم المدير / المسؤول المعتمد..."
                      className="w-full border border-amber-300 bg-white rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0284c7]"
                    />
                    <datalist id="invoice-approver-suggestions">
                      {approverSuggestions.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">التمريض *</label>
                <select
                  required
                  value={invNurse}
                  onChange={(e) => setInvNurse(e.target.value)}
                  disabled={nursesLoading}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-[#f8fafc] outline-none focus:border-[#0284c7] disabled:opacity-60"
                >
                  <option value="">
                    {nursesLoading
                      ? "جاري تحميل موظفي قسم التمريض..."
                      : nursesList.length > 0
                      ? "-- اختر من موظفي قسم التمريض --"
                      : "-- لا يوجد موظفون في قسم التمريض --"}
                  </option>
                  {nursesList.map((n: any) => {
                    const nurseFullName = String(n.fullName || n.name || "").trim();
                    if (!nurseFullName) return null;
                    return (
                      <option key={n.id} value={nurseFullName}>
                        {nurseFullName}
                        {n.jobTitle ? ` — ${n.jobTitle}` : ""}
                      </option>
                    );
                  })}
                </select>
                {!nursesLoading && nursesList.length === 0 && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700">
                    أضف موظفاً في قسم التمريض من شاشة الموظفين ليظهر تلقائياً في هذه القائمة.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">المبلغ المدفوع (اتركه فارغاً للسداد الكامل)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={invPaidAmount}
                    onChange={(e) => setInvPaidAmount(e.target.value)}
                    placeholder={totals.grandTotal.toFixed(2)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الخزينة المستلمة للدفع{" "}
                    {((invPaidAmount === "" && totals.grandTotal > 0) ||
                      Number(invPaidAmount || 0) > 0) &&
                      safesList.length > 0 && <span className="text-rose-500">*</span>}
                  </label>
                  <select
                    required={
                      ((invPaidAmount === "" && totals.grandTotal > 0) ||
                        Number(invPaidAmount || 0) > 0) &&
                      safesList.length > 0
                    }
                    disabled={invPaidAmount !== "" && Number(invPaidAmount || 0) <= 0}
                    value={invSafeId}
                    onChange={(e) => setInvSafeId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-[#f8fafc] outline-none focus:border-[#0284c7] disabled:opacity-50"
                  >
                    {safesList.length === 0 ? (
                      <option value="">الخزينة النشطة الافتراضية</option>
                    ) : (
                      <>
                        <option value="">-- اختر الخزينة --</option>
                        {safesList.map((s: any) => (
                          <option key={s.id} value={s.id}>
                            {canSeeSafeBalance && s.currentBalance != null
                              ? `${s.name} (الرصيد: ${Number(s.currentBalance).toLocaleString("en-US", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })} EGP)`
                              : s.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {invPaidAmount !== "" && Number(invPaidAmount || 0) <= 0 && (
                    <p className="mt-1 text-[10px] font-semibold text-slate-400">
                      لن يتم ترحيل مبلغ للخزينة لأن المبلغ المدفوع 0
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">ملاحظات</label>
                <input
                  type="text"
                  value={invNotes}
                  onChange={(e) => setInvNotes(e.target.value)}
                  placeholder="اختياري..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="bg-[#f4f7f9] rounded-2xl p-4 space-y-1.5 text-xs">
                {totals.surchargeTotal > 0 ? (
                  <>
                    <div className="flex justify-between text-slate-500 font-bold">
                      <span>سعر الخدمات المسجل</span>
                      <span className="font-mono" dir="ltr">EGP {totals.baseSubtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-[#0284c7] font-bold">
                      <span>السعر الزائد عن الخدمة (+)</span>
                      <span className="font-mono" dir="ltr">+ EGP {totals.surchargeTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700 font-bold pt-1 border-t border-slate-200/70">
                      <span>الإجمالي الفرعي</span>
                      <span className="font-mono" dir="ltr">EGP {totals.subtotal.toFixed(2)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-slate-500 font-bold">
                    <span>الإجمالي الفرعي</span>
                    <span className="font-mono" dir="ltr">EGP {totals.subtotal.toFixed(2)}</span>
                  </div>
                )}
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
                {canSeeDoctorFinance && totals.hasDoctorFormula && (
                  <div className="pt-1.5 mt-1 border-t border-slate-200/80 flex items-center justify-between text-[11px] font-bold text-indigo-700">
                    <span>
                      نصيب الطبيب (حسب معادلة نسبته المسجلة)
                      {totals.doctorExtraShare > 0 && (
                        <span className="text-slate-500 font-semibold mr-1">
                          — منها {totals.doctorExtraShare.toFixed(2)} من الزيادة
                        </span>
                      )}
                    </span>
                    <span className="font-mono" dir="ltr">
                      EGP {totals.doctorShareTotal.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            </>
          )}

          {actionType === "patient" && (
            <PatientFormFields form={patientForm} onChange={setPatientForm} />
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
              <div className="relative">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">المريض *</label>
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={appPatientSearch}
                    onFocus={() => setShowAppPatientDropdown(true)}
                    onChange={(e) => {
                      setAppPatientSearch(e.target.value);
                      setAppSelectedPatientId("");
                      setShowAppPatientDropdown(true);
                    }}
                    placeholder="ابحث عن مريض مسجل أو اكتب اسماً جديداً..."
                    className="w-full border-2 border-slate-200 focus:border-[#0284c7] rounded-xl pr-10 pl-3.5 py-2.5 text-xs font-bold outline-none transition"
                  />
                </div>
                {showAppPatientDropdown && filteredAppPatients.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                    {filteredAppPatients.map((p: any) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setAppPatientSearch(p.name || p.fullName);
                          setAppSelectedPatientId(p.id);
                          setAppPhone(p.phone || "");
                          setShowAppPatientDropdown(false);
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">رقم الهاتف *</label>
                  <input
                    type="tel"
                    required={!appSelectedPatientId}
                    dir="ltr"
                    value={appPhone}
                    onChange={(e) => setAppPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono text-left outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الطبيب المعالج *</label>
                  <select
                    required
                    value={appDoctorId}
                    onChange={(e) => setAppDoctorId(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-bold bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">اختر الطبيب</option>
                    {doctorsList.map((d: any) => (
                      <option key={d.id} value={d.id}>
                        {d.name || d.fullName} {d.specialty ? `(${d.specialty})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">تاريخ الكشف *</label>
                  <input
                    type="date"
                    required
                    value={appDate}
                    onChange={(e) => setAppDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الفترة / الموعد</label>
                  <input
                    type="text"
                    value={appTimeSlot}
                    onChange={(e) => setAppTimeSlot(e.target.value)}
                    placeholder="10:00 ص"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">ملاحظات الكشف</label>
                <input
                  type="text"
                  value={appNotes}
                  onChange={(e) => setAppNotes(e.target.value)}
                  placeholder="اختياري..."
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-[#0284c7]"
                />
              </div>
            </>
          )}

          {actionType === "expense" && (
            <>
              {/* Main Category (Regular + Special Expenses) & Sub Category */}
              <div
                className={`grid grid-cols-1 ${
                  selectedExpSpecialType ? "" : "sm:grid-cols-2"
                } gap-4`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      البند الرئيسي *
                    </label>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push("/dashboard/invoices/expenses");
                        }}
                        className="text-[11px] font-bold text-[#0284c7] hover:underline cursor-pointer"
                      >
                        + إدارة البنود
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push("/dashboard/invoices/expenses");
                        }}
                        className="text-[11px] font-bold text-[#0284c7] hover:underline cursor-pointer"
                      >
                        + المصروفات الخاصة
                      </button>
                    </div>
                  </div>
                  <select
                    required
                    value={
                      expSelectedSpecialId
                        ? `special:${expSelectedSpecialId}`
                        : expMainCatId
                          ? `cat:${expMainCatId}`
                          : ""
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith("special:")) {
                        handleSelectExpSpecial(val.slice("special:".length));
                      } else if (val.startsWith("cat:")) {
                        handleSelectExpSpecial("");
                        setExpMainCatId(val.slice("cat:".length));
                        setExpSubCatId("");
                      } else {
                        handleSelectExpSpecial("");
                        setExpMainCatId("");
                        setExpSubCatId("");
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                  >
                    <optgroup label="المصروفات المعتادة">
                      {expMainCategories.map((c: any) => (
                        <option key={c.id} value={`cat:${c.id}`}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                    {activeExpSpecialTypes.length > 0 && (
                      <optgroup label="المصروفات الخاصة">
                        {activeExpSpecialTypes.map((sp) => (
                          <option key={sp.id} value={`special:${sp.id}`}>
                            {sp.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {!selectedExpSpecialType && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      البند الفرعي
                    </label>
                    <select
                      value={expSubCatId}
                      onChange={(e) => setExpSubCatId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                    >
                      <option value="">بدون</option>
                      {expSubCategories.map((sub: any) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Dynamic Special Expense Contextual Controls */}
              {selectedExpSpecialType && (
                <div className="p-4 rounded-2xl bg-[#f8fafc] border border-slate-200 space-y-3">
                  {selectedExpSpecialType.kind === "EMPLOYEE_ADVANCE" && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          الموظف *
                        </label>
                        <EmployeeSearchSelect
                          employees={expEmployees}
                          value={expSelectedEmployeeId}
                          onChange={(empId) => setExpSelectedEmployeeId(empId)}
                          placeholder="اختر الموظف من القائمة أو ابحث بالاسم..."
                          showSalaryHint
                          size="md"
                        />
                      </div>

                      {selectedExpEmployeeSummary && (
                        <div className="grid grid-cols-3 gap-2 text-center bg-white rounded-xl border border-slate-200/80 p-2.5">
                          <div>
                            <div className="text-[10px] text-slate-500 font-semibold">
                              الراتب الأساسي
                            </div>
                            <div
                              className="text-xs font-black text-slate-900 font-mono mt-0.5 tabular-nums"
                              dir="ltr"
                            >
                              EGP {selectedExpEmployeeSummary.baseSalary.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div className="border-x border-slate-100">
                            <div className="text-[10px] text-slate-500 font-semibold">
                              سلف هذا الشهر
                            </div>
                            <div
                              className="text-xs font-black text-amber-600 font-mono mt-0.5 tabular-nums"
                              dir="ltr"
                            >
                              EGP {selectedExpEmployeeSummary.currentMonthAdvances.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500 font-semibold">
                              صافي بعد السلفة
                            </div>
                            <div
                              className={`text-xs font-black font-mono mt-0.5 tabular-nums ${
                                selectedExpEmployeeSummary.remainingSalary -
                                  Math.max(0, expNumericAmountPreview) <
                                0
                                  ? "text-rose-600"
                                  : "text-emerald-600"
                              }`}
                              dir="ltr"
                            >
                              EGP{" "}
                              {(
                                selectedExpEmployeeSummary.remainingSalary -
                                Math.max(0, expNumericAmountPreview)
                              ).toLocaleString("en-US", {
                                minimumFractionDigits: 2,
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {selectedExpSpecialType.kind === "DOCTOR_PAYOUT" && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          الطبيب *
                        </label>
                        <select
                          value={expSelectedDoctorId}
                          onChange={(e) => setExpSelectedDoctorId(e.target.value)}
                          required
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                        >
                          {expDoctors.length === 0 ? (
                            <option value="">لا يوجد أطباء</option>
                          ) : (
                            expDoctors.map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                د. {doc.fullName}
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      {canSeeDoctorFinance && selectedExpDoctorSummary && (
                        <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                إجمالي الإيراد
                              </div>
                              <div
                                className="text-xs font-black text-slate-900 font-mono mt-0.5 tabular-nums"
                                dir="ltr"
                              >
                                EGP {selectedExpDoctorSummary.totalRevenue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                نسبة الطبيب
                              </div>
                              <div className="text-xs font-black text-[#0284c7] font-mono mt-0.5 tabular-nums">
                                {selectedExpDoctorSummary.commissionRate}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                المستحق المكتسب
                              </div>
                              <div
                                className="text-xs font-black text-emerald-700 font-mono mt-0.5 tabular-nums"
                                dir="ltr"
                              >
                                EGP {selectedExpDoctorSummary.doctorEarnedShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                خصومات ودفعات
                              </div>
                              <div
                                className="text-xs font-black text-rose-600 font-mono mt-0.5 tabular-nums"
                                dir="ltr"
                              >
                                EGP{" "}
                                {(
                                  selectedExpDoctorSummary.totalDoctorExpensesShare +
                                  selectedExpDoctorSummary.totalPaidOut
                                ).toLocaleString("en-US", {
                                  minimumFractionDigits: 2,
                                })}
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-slate-700">
                              صافي المستحق للصرف:{" "}
                              <span
                                className="font-mono font-black text-[#0284c7] tabular-nums"
                                dir="ltr"
                              >
                                EGP {selectedExpDoctorSummary.netBalanceDue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                            {selectedExpDoctorSummary.netBalanceDue > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpAmount(
                                    String(selectedExpDoctorSummary.netBalanceDue)
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0369a1] text-[11px] font-bold transition cursor-pointer"
                              >
                                تعبئة صافي المستحق
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {selectedExpSpecialType.kind === "SHARED_SPLIT" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            الطبيب *
                          </label>
                          <select
                            value={expSelectedDoctorId}
                            onChange={(e) => setExpSelectedDoctorId(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                          >
                            {expDoctors.length === 0 ? (
                              <option value="">لا يوجد أطباء</option>
                            ) : (
                              expDoctors.map((doc) => (
                                <option key={doc.id} value={doc.id}>
                                  د. {doc.fullName}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            نسبة تحمل المركز (%) — الطبيب {expEffectiveDoctorPct}%
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={expOverrideCenterPct}
                            onChange={(e) => setExpOverrideCenterPct(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-black text-slate-800 font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-center bg-white rounded-xl border border-slate-200/80 p-2.5">
                        <div>
                          <div className="text-[10px] text-slate-500 font-semibold">
                            يتحمله المركز ({expEffectiveCenterPct}%)
                          </div>
                          <div
                            className="text-xs font-black text-[#0284c7] font-mono mt-0.5 tabular-nums"
                            dir="ltr"
                          >
                            EGP {expPreviewCenterShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className="border-r border-slate-100">
                          <div className="text-[10px] text-slate-500 font-semibold">
                            يُخصم من الطبيب ({expEffectiveDoctorPct}%)
                          </div>
                          <div
                            className="text-xs font-black text-rose-600 font-mono mt-0.5 tabular-nums"
                            dir="ltr"
                          >
                            EGP {expPreviewDoctorShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Safe */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الخزينة المصروف منها
                </label>
                <select
                  value={expSafeId}
                  onChange={(e) => setExpSafeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                >
                  {safesList
                    .filter((s: any) => s.isActive)
                    .map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {canSeeSafeBalance && s.currentBalance != null
                          ? `${s.name} (${Number(s.currentBalance).toLocaleString()} ج.م)`
                          : s.name}
                      </option>
                    ))}
                  <option value="">بدون خصم من خزينة</option>
                </select>
              </div>

              {/* Amount & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    المبلغ (ج.م) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-black text-rose-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ المصروف *
                  </label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {selectedExpSpecialType
                    ? "ملاحظات إضافية (اختياري)"
                    : "البيان / سبب الصرف *"}
                </label>
                <textarea
                  rows={2}
                  required={!selectedExpSpecialType}
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder={
                    selectedExpSpecialType?.kind === "EMPLOYEE_ADVANCE"
                      ? "مثال: سلفة تخصم من راتب الشهر الحالي"
                      : selectedExpSpecialType?.kind === "DOCTOR_PAYOUT"
                        ? "مثال: تصفية حساب عيادة الأسبوع الأول"
                        : selectedExpSpecialType?.kind === "SHARED_SPLIT"
                          ? "مثال: فاتورة معمل أسنان رقم 42"
                          : "مثال: سداد فاتورة الكهرباء لشهر ديسمبر أو شراء مستلزمات تعقيم"
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800 resize-none"
                />
              </div>
            </>
          )}

          {actionType === "expense" ? (
            <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition shadow-sm cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {loading ? "جاري الحفظ..." : "اعتماد وصرف المصروف"}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
              <button
                type="submit"
                disabled={loading}
                className={`px-6 py-2.5 rounded-xl text-xs font-black disabled:opacity-60 text-white flex items-center gap-1.5 shadow-xs transition cursor-pointer ${
                  actionType === "patient"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-[#0284c7] hover:bg-[#0369a1]"
                }`}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {actionType === "invoice"
                  ? "إنشاء الفاتورة"
                  : actionType === "appointment"
                  ? "تأكيد حجز الكشف"
                  : actionType === "patient"
                  ? "حفظ ملف المريض"
                  : "حفظ البيانات"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
