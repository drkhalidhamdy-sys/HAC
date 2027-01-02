'use client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import {
  canViewDoctorFinancialDetails,
  canViewSafeBalance,
  hasPermission,
} from "@/lib/permissions";
import {
  Receipt,
  Plus,
  Search,
  Trash2,
  Calendar,
  TrendingDown,
  CheckCircle2,
  AlertCircle,
  X,
  FileSpreadsheet,
  FolderTree,
  FolderPlus,
  ChevronLeft,
  Percent,
  Users,
  Stethoscope,
  SlidersHorizontal,
  Pencil,
  History,
  Lock,
  User,
} from "lucide-react";
import type {
  DoctorFinanceSummary,
  EmployeePayrollSummary,
  SpecialExpenseTypeItem,
} from "@/lib/special-expenses";
import {
  isStoreSupplyTransferExpense,
  parseStoreSupplyTransferMeta,
} from "@/lib/inventory-types";
import EmployeeSearchSelect from "@/components/EmployeeSearchSelect";

interface ExpenseRow {
  id: string;
  voucherNo: string;
  categoryId: string;
  categoryName: string | null;
  categoryParentId?: string | null;
  mainCategoryId?: string;
  mainCategoryName?: string;
  subCategoryId?: string | null;
  subCategoryName?: string | null;
  safeId: string | null;
  safeName: string | null;
  amount: number;
  description: string | null;
  expenseDate: string;
  isRetroactive?: boolean;
  retroactiveRequestId?: string | null;
  recordedById?: string | null;
  recordedByName?: string | null;
  createdAt: string;
}

interface CategoryRow {
  id: string;
  name: string;
  parentId: string | null;
  isActive: boolean;
}

interface SafeRow {
  id: string;
  name: string;
  currentBalance: number | null;
  isActive: boolean;
}

function cleanDescription(
  desc: string | null,
  categoryName?: string | null
): {
  text: string;
  tag: string | null;
  isStoreSupply: boolean;
} {
  if (!desc) {
    return {
      text: "بدون بيان",
      tag: isStoreSupplyTransferExpense(desc, categoryName)
        ? "توريد للمخزن — للتحصيل من العيادات"
        : null,
      isStoreSupply: isStoreSupplyTransferExpense(desc, categoryName),
    };
  }
  const storeMeta = parseStoreSupplyTransferMeta(desc);
  if (storeMeta.isStoreSupply || isStoreSupplyTransferExpense(desc, categoryName)) {
    return {
      text: storeMeta.cleanText || desc,
      tag: "توريد للمخزن — للتحصيل من العيادات",
      isStoreSupply: true,
    };
  }
  if (desc.includes("[DOC_EXP:")) {
    return {
      text: desc.replace(/\[DOC_EXP:[^\]]+\]\s*/, "").trim(),
      tag: "مصروف طبيب",
      isStoreSupply: false,
    };
  }
  if (desc.includes("[DOC_PAYOUT:")) {
    return {
      text: desc.replace(/\[DOC_PAYOUT:[^\]]+\]\s*/, "").trim(),
      tag: "مستحقات طبيب",
      isStoreSupply: false,
    };
  }
  if (desc.includes("[HR_")) {
    return {
      text: desc.replace(/\[HR_[^\]]+\]\s*/, "").trim(),
      tag: "رواتب وسلف",
      isStoreSupply: false,
    };
  }
  return { text: desc, tag: null, isStoreSupply: false };
}

export default function ExpensesClient({
  initialExpenses = [],
  initialCategories = [],
  initialSafes = [],
  initialSpecialExpenses = [],
  initialEmployees = [],
  initialDoctors = [],
}: {
  initialExpenses: ExpenseRow[];
  initialCategories: CategoryRow[];
  initialSafes: SafeRow[];
  initialSpecialExpenses?: SpecialExpenseTypeItem[];
  initialEmployees?: EmployeePayrollSummary[];
  initialDoctors?: DoctorFinanceSummary[];
}) {
  const router = useRouter();
  const { dbUser } = useAuth();
  const canCreateExpense = Boolean(
    dbUser &&
      hasPermission(dbUser.role, dbUser.permissions, "invoices", "expenses", "create")
  );
  const canEditExpense = Boolean(
    dbUser &&
      hasPermission(dbUser.role, dbUser.permissions, "invoices", "expenses", "edit")
  );
  const canDeleteExpense = Boolean(
    dbUser &&
      hasPermission(dbUser.role, dbUser.permissions, "invoices", "expenses", "delete")
  );
  const canDeleteCategory = canEditExpense && canDeleteExpense;
  const canSeeSafeBalance = Boolean(
    dbUser && canViewSafeBalance(dbUser.role, dbUser.permissions)
  );
  const canSeeDoctorFinance = Boolean(
    dbUser && canViewDoctorFinancialDetails(dbUser.role, dbUser.permissions)
  );

  const [expensesList, setExpensesList] =
    useState<ExpenseRow[]>(initialExpenses);
  const [categories, setCategories] =
    useState<CategoryRow[]>(initialCategories);
  const [safesList, setSafesList] = useState<SafeRow[]>(initialSafes);
  const [specialExpenses, setSpecialExpenses] = useState<SpecialExpenseTypeItem[]>(
    initialSpecialExpenses
  );
  const [employeesList, setEmployeesList] =
    useState<EmployeePayrollSummary[]>(initialEmployees);
  const [doctorsList, setDoctorsList] =
    useState<DoctorFinanceSummary[]>(initialDoctors);

  // Derived hierarchical categories
  const mainCategories = useMemo(
    () => categories.filter((c) => !c.parentId),
    [categories]
  );

  const subCategoriesByParent = useMemo(() => {
    const map = new Map<string, CategoryRow[]>();
    for (const c of categories) {
      if (c.parentId) {
        const list = map.get(c.parentId) || [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    return map;
  }, [categories]);

  // Modals open/close states
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [isSpecialModalOpen, setIsSpecialModalOpen] = useState(false);

  // Add Expense Modal form states
  const [selectedSpecialId, setSelectedSpecialId] = useState<string>("");
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    initialDoctors[0]?.id || ""
  );
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    initialEmployees[0]?.id || ""
  );
  const [overrideCenterPct, setOverrideCenterPct] = useState<string>("50");
  const [selectedMainId, setSelectedMainId] = useState<string>(
    initialCategories.find((c) => !c.parentId)?.id || ""
  );
  const [selectedSubId, setSelectedSubId] = useState<string>("");
  const [safeId, setSafeId] = useState<string>(
    initialSafes.find((s) => s.isActive)?.id || initialSafes[0]?.id || ""
  );
  const [amount, setAmount] = useState<string>("");
  const [expenseDate, setExpenseDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState<string>("");
  const [submittingExpense, setSubmittingExpense] = useState<boolean>(false);
  const [expenseModalError, setExpenseModalError] = useState<string | null>(
    null
  );
  const [expenseModalLocked, setExpenseModalLocked] = useState<boolean>(false);

  // Manage Special Expenses Modal form states
  const [newSpecialName, setNewSpecialName] = useState<string>("");
  const [newSpecialCenterPct, setNewSpecialCenterPct] = useState<string>("50");
  const [newSpecialNotes, setNewSpecialNotes] = useState<string>("");
  const [editingSpecialId, setEditingSpecialId] = useState<string | null>(null);
  const [editSpecialName, setEditSpecialName] = useState<string>("");
  const [editSpecialCenterPct, setEditSpecialCenterPct] = useState<string>("50");
  const [savingSpecial, setSavingSpecial] = useState<boolean>(false);
  const [specialFeedback, setSpecialFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Manage Categories Modal form states
  const [newMainName, setNewMainName] = useState<string>("");
  const [newSubParentId, setNewSubParentId] = useState<string>(
    initialCategories.find((c) => !c.parentId)?.id || ""
  );
  const [newSubName, setNewSubName] = useState<string>("");
  const [savingCategory, setSavingCategory] = useState<boolean>(false);
  const [categoryFeedback, setCategoryFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Filters & table UI states
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [filterMainId, setFilterMainId] = useState<string>("ALL");
  const [filterSubId, setFilterSubId] = useState<string>("ALL");
  const [filterSafeId, setFilterSafeId] = useState<string>("ALL");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
    periodLocked?: boolean;
  } | null>(null);

  const modalSubCategories = useMemo(
    () =>
      selectedMainId ? subCategoriesByParent.get(selectedMainId) || [] : [],
    [selectedMainId, subCategoriesByParent]
  );

  const filterSubOptions = useMemo(() => {
    if (filterMainId === "ALL") {
      return categories.filter((c) => Boolean(c.parentId));
    }
    return subCategoriesByParent.get(filterMainId) || [];
  }, [categories, filterMainId, subCategoriesByParent]);

  const refreshData = async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch("/api/finance/expenses", { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.expenses)) setExpensesList(data.expenses);
      if (Array.isArray(data.categories)) {
        setCategories(data.categories);
        const firstMain = data.categories.find((c: CategoryRow) => !c.parentId);
        if (!selectedMainId && firstMain) setSelectedMainId(firstMain.id);
        if (!newSubParentId && firstMain) setNewSubParentId(firstMain.id);
      }
      if (Array.isArray(data.safes)) {
        setSafesList(data.safes);
        if (!safeId && data.safes[0]?.id) {
          setSafeId(data.safes[0].id);
        }
      }
      if (Array.isArray(data.specialExpenses)) {
        setSpecialExpenses(data.specialExpenses);
      }
      if (Array.isArray(data.employees)) {
        setEmployeesList(data.employees);
        if (!selectedEmployeeId && data.employees[0]?.id) {
          setSelectedEmployeeId(data.employees[0].id);
        }
      }
      if (Array.isArray(data.doctors)) {
        setDoctorsList(data.doctors);
        if (!selectedDoctorId && data.doctors[0]?.id) {
          setSelectedDoctorId(data.doctors[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load expenses:", err);
    }
  };

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        refreshData();
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset sub-category choice if main category changes in modal
  useEffect(() => {
    setSelectedSubId("");
  }, [selectedMainId]);

  useEffect(() => {
    setFilterSubId("ALL");
  }, [filterMainId]);

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayPrefix.slice(0, 7);

  const stats = useMemo(() => {
    let todayTotal = 0;
    let monthTotal = 0;
    let allTotal = 0;

    for (const exp of expensesList) {
      const amt = Number(exp.amount || 0);
      allTotal += amt;
      const d = String(exp.expenseDate || exp.createdAt || "").slice(0, 10);
      if (d === todayPrefix) todayTotal += amt;
      if (d.startsWith(monthPrefix)) monthTotal += amt;
    }

    return { todayTotal, monthTotal, allTotal, count: expensesList.length };
  }, [expensesList, todayPrefix, monthPrefix]);

  const filteredExpenses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return expensesList.filter((exp) => {
      const expMainId = exp.mainCategoryId || exp.categoryId;
      const expSubId = exp.subCategoryId || "";

      if (filterMainId !== "ALL" && expMainId !== filterMainId) {
        return false;
      }
      if (filterSubId !== "ALL" && expSubId !== filterSubId) {
        return false;
      }
      if (filterSafeId !== "ALL" && (exp.safeId || "") !== filterSafeId) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        exp.voucherNo,
        exp.description,
        exp.mainCategoryName,
        exp.subCategoryName,
        exp.categoryName,
        exp.safeName,
        exp.recordedByName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [expensesList, filterMainId, filterSubId, filterSafeId, searchTerm]);

  const activeSpecialExpenses = useMemo(
    () => specialExpenses.filter((s) => s.isActive),
    [specialExpenses]
  );

  const selectedSpecialType = useMemo(
    () => specialExpenses.find((s) => s.id === selectedSpecialId) || null,
    [specialExpenses, selectedSpecialId]
  );

  const selectedDoctorSummary = useMemo(
    () => doctorsList.find((d) => d.id === selectedDoctorId) || null,
    [doctorsList, selectedDoctorId]
  );

  const selectedEmployeeSummary = useMemo(
    () => employeesList.find((e) => e.id === selectedEmployeeId) || null,
    [employeesList, selectedEmployeeId]
  );

  const numericAmountPreview = Number(amount || 0);
  const effectiveCenterPct = Math.min(
    100,
    Math.max(
      0,
      Number.isFinite(Number(overrideCenterPct))
        ? Number(overrideCenterPct)
        : selectedSpecialType?.centerSharePercent ?? 50
    )
  );
  const effectiveDoctorPct = Number((100 - effectiveCenterPct).toFixed(2));
  const previewCenterShare = Number(
    ((Math.max(0, numericAmountPreview) * effectiveCenterPct) / 100).toFixed(2)
  );
  const previewDoctorShare = Number(
    (Math.max(0, numericAmountPreview) - previewCenterShare).toFixed(2)
  );

  const handleSelectSpecialExpense = (nextId: string) => {
    setSelectedSpecialId(nextId);
    setExpenseModalError(null);
    const found = specialExpenses.find((s) => s.id === nextId);
    if (found) {
      setOverrideCenterPct(String(found.centerSharePercent));
      if (!selectedDoctorId && doctorsList[0]?.id) {
        setSelectedDoctorId(doctorsList[0].id);
      }
      if (!selectedEmployeeId && employeesList[0]?.id) {
        setSelectedEmployeeId(employeesList[0].id);
      }
    }
  };

  const openExpenseModal = () => {
    if (!canCreateExpense) return;
    setExpenseModalError(null);
    setSelectedSpecialId("");
    if (!selectedMainId && mainCategories[0]?.id) {
      setSelectedMainId(mainCategories[0].id);
    }
    if (!safeId) {
      const activeSafe = safesList.find((s) => s.isActive);
      if (activeSafe) setSafeId(activeSafe.id);
    }
    if (!selectedDoctorId && doctorsList[0]?.id) {
      setSelectedDoctorId(doctorsList[0].id);
    }
    if (!selectedEmployeeId && employeesList[0]?.id) {
      setSelectedEmployeeId(employeesList[0].id);
    }
    setIsExpenseModalOpen(true);
  };

  const openCategoriesModal = () => {
    if (!canEditExpense) return;
    setCategoryFeedback(null);
    if (!newSubParentId && mainCategories[0]?.id) {
      setNewSubParentId(mainCategories[0].id);
    }
    setIsCategoriesModalOpen(true);
  };

  const openSpecialModal = () => {
    if (!canEditExpense) return;
    setSpecialFeedback(null);
    setEditingSpecialId(null);
    setIsSpecialModalOpen(true);
  };

  const handleAddSpecialType = async (e: React.FormEvent) => {
    e.preventDefault();
    setSpecialFeedback(null);
    const trimmed = newSpecialName.trim();
    const pct = Number(newSpecialCenterPct);
    if (!trimmed) {
      setSpecialFeedback({
        type: "error",
        text: "يرجى إدخال اسم المصروف الخاص",
      });
      return;
    }
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setSpecialFeedback({
        type: "error",
        text: "يرجى إدخال نسبة مئوية صحيحة بين 0 و 100",
      });
      return;
    }

    setSavingSpecial(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/finance/special-expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          name: trimmed,
          centerSharePercent: pct,
          notes: newSpecialNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSpecialFeedback({
          type: "error",
          text: data?.error || "تعذر إضافة المصروف الخاص",
        });
        return;
      }

      setNewSpecialName("");
      setNewSpecialCenterPct("50");
      setNewSpecialNotes("");
      setSpecialFeedback({
        type: "success",
        text: `تمت إضافة المصروف الخاص «${trimmed}» (المركز ${pct}% / الطبيب ${Number((100 - pct).toFixed(2))}%) بنجاح`,
      });
      await refreshData();
      router.refresh();
    } catch {
      setSpecialFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء إضافة المصروف الخاص",
      });
    } finally {
      setSavingSpecial(false);
    }
  };

  const handleUpdateSpecialType = async (
    id: string,
    payload: {
      name?: string;
      centerSharePercent?: number;
      isActive?: boolean;
    }
  ) => {
    setSpecialFeedback(null);
    setSavingSpecial(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/finance/special-expenses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ id, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSpecialFeedback({
          type: "error",
          text: data?.error || "تعذر تحديث المصروف الخاص",
        });
        return;
      }
      setEditingSpecialId(null);
      setSpecialFeedback({
        type: "success",
        text: "تم تحديث إعدادات المصروف الخاص بنجاح",
      });
      await refreshData();
      router.refresh();
    } catch {
      setSpecialFeedback({
        type: "error",
        text: "حدث خطأ أثناء تحديث المصروف الخاص",
      });
    } finally {
      setSavingSpecial(false);
    }
  };

  const handleDeleteSpecialType = async (id: string, name: string) => {
    setSpecialFeedback(null);
    setSavingSpecial(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/special-expenses?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setSpecialFeedback({
          type: "error",
          text: data?.error || "تعذر حذف المصروف الخاص",
        });
        return;
      }
      if (selectedSpecialId === id) setSelectedSpecialId("");
      setSpecialFeedback({
        type: "success",
        text: `تم حذف المصروف الخاص «${name}» بنجاح`,
      });
      await refreshData();
      router.refresh();
    } catch {
      setSpecialFeedback({
        type: "error",
        text: "حدث خطأ أثناء حذف المصروف الخاص",
      });
    } finally {
      setSavingSpecial(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseModalError(null);

    const numericAmount = Number(amount);
    if (!(numericAmount > 0)) {
      setExpenseModalError("يرجى إدخال مبلغ صحيح أكبر من الصفر");
      return;
    }

    if (selectedSpecialType) {
      if (
        selectedSpecialType.kind === "EMPLOYEE_ADVANCE" &&
        !selectedEmployeeId
      ) {
        setExpenseModalError("يرجى اختيار الموظف لصرف السلفة");
        return;
      }
      if (
        (selectedSpecialType.kind === "DOCTOR_PAYOUT" ||
          selectedSpecialType.kind === "SHARED_SPLIT") &&
        !selectedDoctorId
      ) {
        setExpenseModalError("يرجى اختيار الطبيب المرتبط بالمصروف");
        return;
      }
    } else {
      if (!selectedMainId) {
        setExpenseModalError("يرجى اختيار البند الرئيسي للمصروف");
        return;
      }
      if (!description.trim()) {
        setExpenseModalError("يرجى كتابة بيان / سبب المصروف");
        return;
      }
    }

    setSubmittingExpense(true);
    setExpenseModalLocked(false);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/finance/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(
          selectedSpecialType
            ? {
                specialExpenseId: selectedSpecialType.id,
                doctorId:
                  selectedSpecialType.kind !== "EMPLOYEE_ADVANCE"
                    ? selectedDoctorId
                    : undefined,
                employeeId:
                  selectedSpecialType.kind === "EMPLOYEE_ADVANCE"
                    ? selectedEmployeeId
                    : undefined,
                centerSharePercent:
                  selectedSpecialType.kind === "SHARED_SPLIT"
                    ? effectiveCenterPct
                    : undefined,
                safeId: safeId || null,
                amount: numericAmount,
                expenseDate,
                description: description.trim(),
              }
            : {
                categoryId: selectedMainId,
                subCategoryId: selectedSubId || undefined,
                safeId: safeId || null,
                amount: numericAmount,
                expenseDate,
                description: description.trim(),
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 423 || data?.code === "PERIOD_LOCKED") {
          setExpenseModalLocked(true);
        }
        setExpenseModalError(data?.error || "تعذر تسجيل المصروف");
        return;
      }

      const successNote = selectedSpecialType
        ? selectedSpecialType.kind === "EMPLOYEE_ADVANCE"
          ? `تم صرف سلفة الموظف (${numericAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} ج.م) وربطها بالمرتبات بنجاح`
          : selectedSpecialType.kind === "DOCTOR_PAYOUT"
            ? `تم صرف مستحقات الطبيب (${numericAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} ج.م) وتحديث كشف حسابه بنجاح`
            : `تم تسجيل «${selectedSpecialType.name}» (${numericAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} ج.م) وتوزيع النسبة بين المركز والطبيب بنجاح`
        : `تم تسجيل سند المصروف بنجاح (${numericAmount.toLocaleString("en-US", {
            minimumFractionDigits: 2,
          })} ج.م)`;

      setAmount("");
      setDescription("");
      setSelectedSubId("");
      setSelectedSpecialId("");
      setIsExpenseModalOpen(false);
      setFeedback({
        type: "success",
        text: successNote,
      });

      await refreshData();
      router.refresh();
    } catch {
      setExpenseModalError("حدث خطأ في الاتصال بالخادم أثناء الحفظ");
    } finally {
      setSubmittingExpense(false);
    }
  };

  const handleAddMainCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryFeedback(null);
    if (!newMainName.trim()) {
      setCategoryFeedback({
        type: "error",
        text: "يرجى إدخال اسم البند الرئيسي",
      });
      return;
    }
    setSavingCategory(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/finance/expense-categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ name: newMainName.trim(), parentId: null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCategoryFeedback({
          type: "error",
          text: data?.error || "تعذر إضافة البند الرئيسي",
        });
        return;
      }

      setNewMainName("");
      if (data?.category?.id) {
        setNewSubParentId(data.category.id);
        setSelectedMainId(data.category.id);
      }
      setCategoryFeedback({
        type: "success",
        text: `تمت إضافة البند الرئيسي "${data.category?.name}" بنجاح`,
      });
      await refreshData();
      router.refresh();
    } catch {
      setCategoryFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء إضافة البند",
      });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleAddSubCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryFeedback(null);
    if (!newSubParentId) {
      setCategoryFeedback({
        type: "error",
        text: "يرجى اختيار البند الرئيسي التابع له",
      });
      return;
    }
    if (!newSubName.trim()) {
      setCategoryFeedback({
        type: "error",
        text: "يرجى إدخال اسم البند الفرعي",
      });
      return;
    }
    setSavingCategory(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/finance/expense-categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          name: newSubName.trim(),
          parentId: newSubParentId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCategoryFeedback({
          type: "error",
          text: data?.error || "تعذر إضافة البند الفرعي",
        });
        return;
      }

      setNewSubName("");
      setCategoryFeedback({
        type: "success",
        text: `تمت إضافة البند الفرعي "${data.category?.name}" بنجاح`,
      });
      await refreshData();
      router.refresh();
    } catch {
      setCategoryFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء إضافة البند الفرعي",
      });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (catId: string, catName: string) => {
    setCategoryFeedback(null);
    setSavingCategory(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/expense-categories?id=${encodeURIComponent(catId)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setCategoryFeedback({
          type: "error",
          text: data?.error || "تعذر حذف البند",
        });
        return;
      }
      setCategoryFeedback({
        type: "success",
        text: `تم حذف البند "${catName}" بنجاح`,
      });
      await refreshData();
      router.refresh();
    } catch {
      setCategoryFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء الحذف",
      });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    setDeletingId(id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/expenses?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setConfirmDeleteId(null);
        setFeedback({
          type: "error",
          text: data?.error || "تعذر إلغاء سند المصروف",
          periodLocked: res.status === 423 || data?.code === "PERIOD_LOCKED",
        });
        return;
      }
      setConfirmDeleteId(null);
      setFeedback({
        type: "success",
        text: "تم إلغاء سند المصروف وإرجاع المبلغ للخزينة المرتبطة",
      });
      await refreshData();
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء إلغاء المصروف",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Receipt className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">
              إدارة المصروفات وبنود الصرف
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تصنيف المصروفات إلى بنود رئيسية وفرعية، وتسجيل سندات الصرف مع الخصم التلقائي من الخزينة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateExpense && (
            <button
              type="button"
              onClick={openExpenseModal}
              className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-1.5 transition shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              إضافة مصروف جديد
            </button>
          )}

          {canEditExpense && (
            <button
              type="button"
              onClick={openCategoriesModal}
              className="px-4 py-2.5 rounded-xl bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0284c7] text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
            >
              <FolderTree className="w-4 h-4" />
              بنود المصروفات (رئيسي / فرعي)
            </button>
          )}

          {canEditExpense && (
            <button
              type="button"
              onClick={openSpecialModal}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#0284c7]" />
              إدارة المصروفات الخاصة
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : feedback.periodLocked
                ? "bg-amber-50 border-amber-300 text-amber-900"
                : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : feedback.periodLocked ? (
              <Lock className="w-4 h-4 shrink-0 text-amber-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {feedback.periodLocked && (
              <Link
                href="/dashboard/invoices/period-lock"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black transition"
              >
                <History className="w-3.5 h-3.5" />
                رفع طلب أثر رجعي للمدير العام
              </Link>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>مصروفات اليوم</span>
            <Calendar className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-black text-rose-600 mt-2 font-mono" dir="ltr">
            {stats.todayTotal.toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })}{" "}
            <span className="text-xs font-sans text-slate-500">ج.م</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>مصروفات الشهر</span>
            <TrendingDown className="w-4 h-4 text-[#0284c7]" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2 font-mono" dir="ltr">
            {stats.monthTotal.toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })}{" "}
            <span className="text-xs font-sans text-slate-500">ج.م</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>إجمالي المصروفات</span>
            <Receipt className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2 font-mono" dir="ltr">
            {stats.allTotal.toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })}{" "}
            <span className="text-xs font-sans text-slate-500">ج.م</span>
          </p>
        </div>
      </div>

      {/* Expenses Ledger */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-slate-900">المصروفات</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="بحث برقم السند أو البيان أو القائم بالصرف..."
                className="pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#0284c7] outline-none"
              />
            </div>

            <select
              value={filterMainId}
              onChange={(e) => setFilterMainId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
            >
              <option value="ALL">جميع البنود الرئيسية</option>
              {mainCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            {filterSubOptions.length > 0 && (
              <select
                value={filterSubId}
                onChange={(e) => setFilterSubId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
              >
                <option value="ALL">جميع البنود الفرعية</option>
                {filterSubOptions.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterSafeId}
              onChange={(e) => setFilterSafeId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
            >
              <option value="ALL">جميع الخزائن</option>
              {safesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="p-14 text-center space-y-3">
            <Receipt className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-600">
              لا توجد مصروفات مطابقة للبحث حالياً
            </p>
            {canCreateExpense && (
              <button
                type="button"
                onClick={openExpenseModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition"
              >
                <Plus className="w-4 h-4" />
                إضافة أول مصروف الآن
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-black text-slate-500 border-b border-slate-200">
                  <th className="py-3.5 px-4">رقم السند</th>
                  <th className="py-3.5 px-4">التاريخ</th>
                  <th className="py-3.5 px-4">البند الرئيسي / الفرعي</th>
                  <th className="py-3.5 px-4">البيان</th>
                  <th className="py-3.5 px-4">الخزينة</th>
                  <th className="py-3.5 px-4">القائم بالصرف</th>
                  <th className="py-3.5 px-4">المبلغ</th>
                  <th className="py-3.5 px-4 text-center">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredExpenses.map((exp) => {
                  const { text, tag, isStoreSupply } = cleanDescription(
                    exp.description,
                    exp.categoryName
                  );
                  const isConfirming = confirmDeleteId === exp.id;
                  const mainLabel =
                    exp.mainCategoryName || exp.categoryName || "مصروف عام";
                  const subLabel = exp.subCategoryName;

                  const expEffYmd = String(exp.expenseDate || "").slice(0, 10);
                  const expRecYmd = String(exp.createdAt || "").slice(0, 10);
                  const isRetro =
                    Boolean(exp.isRetroactive) ||
                    (Boolean(expEffYmd) &&
                      Boolean(expRecYmd) &&
                      expEffYmd < expRecYmd);

                  return (
                    <tr
                      key={exp.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        isStoreSupply
                          ? "bg-emerald-50/40"
                          : isRetro
                            ? "bg-amber-50/40"
                            : ""
                      }`}
                    >
                      <td
                        className="py-3.5 px-4 font-mono font-bold text-slate-700 whitespace-nowrap text-right"
                        dir="ltr"
                      >
                        {exp.voucherNo}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>
                            {new Date(
                              exp.expenseDate || exp.createdAt
                            ).toLocaleDateString("ar-EG")}
                          </span>
                          {isRetro && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black"
                              title={`تاريخ التسجيل الفعلي بالنظام: ${new Date(exp.createdAt).toLocaleString("ar-EG")}`}
                            >
                              <History className="w-2.5 h-2.5" />
                              أثر رجعي
                            </span>
                          )}
                        </div>
                        {isRetro && exp.createdAt && (
                          <div className="text-[10px] text-amber-700 font-medium mt-0.5 font-mono tabular-nums">
                            سُجّل: {expRecYmd}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2.5 py-1 rounded-lg font-bold ${
                              isStoreSupply
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : "bg-[#dff0fc] text-[#0284c7]"
                            }`}
                          >
                            {mainLabel}
                          </span>
                          {subLabel && (
                            <>
                              <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
                              <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 border border-teal-200/70 font-bold">
                                {subLabel}
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-800 font-semibold max-w-md">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {tag && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                isStoreSupply
                                  ? "bg-emerald-600 text-white"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {tag}
                            </span>
                          )}
                          <span>{text}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        {exp.safeName || "قيد محاسبي"}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {exp.recordedByName ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]">
                            <User className="w-3 h-3 text-slate-500 shrink-0" />
                            {exp.recordedByName}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>
                      <td
                        className="py-3.5 px-4 font-black text-rose-600 font-mono whitespace-nowrap"
                        dir="ltr"
                      >
                        {Number(exp.amount || 0).toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                        })}{" "}
                        ج.م
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {isStoreSupply ? (
                          <Link
                            href="/dashboard/inventory/doctor-disbursements"
                            title="مرتبط بفاتورة صرف مستلزمات لطبيب؛ لإلغائه قم بإلغاء الفاتورة الأصلية من شاشة صرف مستلزمات الأطباء"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[10px] font-bold transition"
                          >
                            <Lock className="w-3 h-3" />
                            من المخزن
                          </Link>
                        ) : !canDeleteExpense ? (
                          <span className="text-slate-300 text-[11px]">—</span>
                        ) : isConfirming ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === exp.id}
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold"
                            >
                              {deletingId === exp.id ? "..." : "تأكيد"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold"
                            >
                              تراجع
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(exp.id)}
                            title="إلغاء السند واسترجاع المبلغ"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ==================================================================== */}
      {/* MODAL 1: Clean Separate Add Expense Modal                            */}
      {/* ==================================================================== */}
      {isExpenseModalOpen && canCreateExpense && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-3xl border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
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
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form
              onSubmit={handleCreateExpense}
              className="p-6 space-y-4 max-h-[82vh] overflow-y-auto"
            >
              {expenseModalError && (
                <div
                  className={`flex flex-col gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold ${
                    expenseModalLocked
                      ? "bg-amber-50 border-amber-300 text-amber-900"
                      : "bg-red-50 border-red-200 text-red-700"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {expenseModalLocked ? (
                      <Lock className="w-4 h-4 shrink-0 text-amber-700" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{expenseModalError}</span>
                  </div>
                  {expenseModalLocked && (
                    <div className="flex justify-end">
                      <Link
                        href="/dashboard/invoices/period-lock"
                        onClick={() => setIsExpenseModalOpen(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black transition"
                      >
                        <History className="w-3.5 h-3.5" />
                        رفع طلب أثر رجعي للمدير العام
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* Main Category (Regular + Special Expenses) & Sub Category */}
              <div
                className={`grid grid-cols-1 ${
                  selectedSpecialType ? "" : "sm:grid-cols-2"
                } gap-4`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      البند الرئيسي *
                    </label>
                    {canEditExpense && (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsExpenseModalOpen(false);
                            openCategoriesModal();
                          }}
                          className="text-[11px] font-bold text-[#0284c7] hover:underline cursor-pointer"
                        >
                          + إدارة البنود
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsExpenseModalOpen(false);
                            openSpecialModal();
                          }}
                          className="text-[11px] font-bold text-[#0284c7] hover:underline cursor-pointer"
                        >
                          + المصروفات الخاصة
                        </button>
                      </div>
                    )}
                  </div>
                  <select
                    value={
                      selectedSpecialId
                        ? `special:${selectedSpecialId}`
                        : selectedMainId
                          ? `cat:${selectedMainId}`
                          : ""
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith("special:")) {
                        handleSelectSpecialExpense(val.slice("special:".length));
                      } else if (val.startsWith("cat:")) {
                        handleSelectSpecialExpense("");
                        setSelectedMainId(val.slice("cat:".length));
                      } else {
                        handleSelectSpecialExpense("");
                        setSelectedMainId("");
                      }
                    }}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                  >
                    <optgroup label="المصروفات المعتادة">
                      {mainCategories.map((cat) => (
                        <option key={cat.id} value={`cat:${cat.id}`}>
                          {cat.name}
                        </option>
                      ))}
                    </optgroup>
                    {activeSpecialExpenses.length > 0 && (
                      <optgroup label="المصروفات الخاصة">
                        {activeSpecialExpenses.map((sp) => (
                          <option key={sp.id} value={`special:${sp.id}`}>
                            {sp.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {!selectedSpecialType && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      البند الفرعي
                    </label>
                    <select
                      value={selectedSubId}
                      onChange={(e) => setSelectedSubId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                    >
                      <option value="">بدون</option>
                      {modalSubCategories.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Dynamic Special Expense Contextual Controls */}
              {selectedSpecialType && (
                <div className="p-4 rounded-2xl bg-[#f8fafc] border border-slate-200 space-y-3">
                  {selectedSpecialType.kind === "EMPLOYEE_ADVANCE" && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          الموظف *
                        </label>
                        <EmployeeSearchSelect
                          employees={employeesList}
                          value={selectedEmployeeId}
                          onChange={(empId) => setSelectedEmployeeId(empId)}
                          placeholder="اختر الموظف من القائمة أو ابحث بالاسم..."
                          showSalaryHint
                          size="md"
                        />
                      </div>

                      {selectedEmployeeSummary && (
                        <div className="grid grid-cols-3 gap-2 text-center bg-white rounded-xl border border-slate-200/80 p-2.5">
                          <div>
                            <div className="text-[10px] text-slate-500 font-semibold">
                              الراتب الأساسي
                            </div>
                            <div
                              className="text-xs font-black text-slate-900 font-mono mt-0.5"
                              dir="ltr"
                            >
                              EGP {selectedEmployeeSummary.baseSalary.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div className="border-x border-slate-100">
                            <div className="text-[10px] text-slate-500 font-semibold">
                              سلف هذا الشهر
                            </div>
                            <div
                              className="text-xs font-black text-amber-600 font-mono mt-0.5"
                              dir="ltr"
                            >
                              EGP {selectedEmployeeSummary.currentMonthAdvances.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500 font-semibold">
                              صافي بعد السلفة
                            </div>
                            <div
                              className={`text-xs font-black font-mono mt-0.5 ${
                                selectedEmployeeSummary.remainingSalary -
                                  Math.max(0, numericAmountPreview) <
                                0
                                  ? "text-rose-600"
                                  : "text-emerald-600"
                              }`}
                              dir="ltr"
                            >
                              EGP{" "}
                              {(
                                selectedEmployeeSummary.remainingSalary -
                                Math.max(0, numericAmountPreview)
                              ).toLocaleString("en-US", {
                                minimumFractionDigits: 2,
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {selectedSpecialType.kind === "DOCTOR_PAYOUT" && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          الطبيب *
                        </label>
                        <select
                          value={selectedDoctorId}
                          onChange={(e) => setSelectedDoctorId(e.target.value)}
                          required
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                        >
                          {doctorsList.length === 0 ? (
                            <option value="">لا يوجد أطباء</option>
                          ) : (
                            doctorsList.map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                د. {doc.fullName}
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      {canSeeDoctorFinance && selectedDoctorSummary && (
                        <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                إجمالي الإيراد
                              </div>
                              <div
                                className="text-xs font-black text-slate-900 font-mono mt-0.5"
                                dir="ltr"
                              >
                                EGP {selectedDoctorSummary.totalRevenue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                نسبة الطبيب
                              </div>
                              <div className="text-xs font-black text-[#0284c7] font-mono mt-0.5">
                                {selectedDoctorSummary.commissionRate}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                المستحق المكتسب
                              </div>
                              <div
                                className="text-xs font-black text-emerald-700 font-mono mt-0.5"
                                dir="ltr"
                              >
                                EGP {selectedDoctorSummary.doctorEarnedShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                خصومات ودفعات
                              </div>
                              <div
                                className="text-xs font-black text-rose-600 font-mono mt-0.5"
                                dir="ltr"
                              >
                                EGP{" "}
                                {(
                                  selectedDoctorSummary.totalDoctorExpensesShare +
                                  selectedDoctorSummary.totalPaidOut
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
                                className="font-mono font-black text-[#0284c7]"
                                dir="ltr"
                              >
                                EGP {selectedDoctorSummary.netBalanceDue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                            {selectedDoctorSummary.netBalanceDue > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAmount(
                                    String(selectedDoctorSummary.netBalanceDue)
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

                  {selectedSpecialType.kind === "SHARED_SPLIT" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            الطبيب *
                          </label>
                          <select
                            value={selectedDoctorId}
                            onChange={(e) => setSelectedDoctorId(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                          >
                            {doctorsList.length === 0 ? (
                              <option value="">لا يوجد أطباء</option>
                            ) : (
                              doctorsList.map((doc) => (
                                <option key={doc.id} value={doc.id}>
                                  د. {doc.fullName}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            نسبة تحمل المركز (%) — الطبيب {effectiveDoctorPct}%
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={overrideCenterPct}
                            onChange={(e) => setOverrideCenterPct(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-black text-slate-800 font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-center bg-white rounded-xl border border-slate-200/80 p-2.5">
                        <div>
                          <div className="text-[10px] text-slate-500 font-semibold">
                            يتحمله المركز ({effectiveCenterPct}%)
                          </div>
                          <div
                            className="text-xs font-black text-[#0284c7] font-mono mt-0.5"
                            dir="ltr"
                          >
                            EGP {previewCenterShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className="border-r border-slate-100">
                          <div className="text-[10px] text-slate-500 font-semibold">
                            يُخصم من الطبيب ({effectiveDoctorPct}%)
                          </div>
                          <div
                            className="text-xs font-black text-rose-600 font-mono mt-0.5"
                            dir="ltr"
                          >
                            EGP {previewDoctorShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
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
                  value={safeId}
                  onChange={(e) => setSafeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                >
                  {safesList
                    .filter((s) => s.isActive)
                    .map((s) => (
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
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-black text-rose-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ المصروف *
                  </label>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {selectedSpecialType
                    ? "ملاحظات إضافية (اختياري)"
                    : "البيان / سبب الصرف *"}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    selectedSpecialType?.kind === "EMPLOYEE_ADVANCE"
                      ? "مثال: سلفة تخصم من راتب الشهر الحالي"
                      : selectedSpecialType?.kind === "DOCTOR_PAYOUT"
                        ? "مثال: تصفية حساب عيادة الأسبوع الأول"
                        : selectedSpecialType?.kind === "SHARED_SPLIT"
                          ? "مثال: فاتورة معمل أسنان رقم 42"
                          : "مثال: سداد فاتورة الكهرباء لشهر ديسمبر أو شراء مستلزمات تعقيم"
                  }
                  required={!selectedSpecialType}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800 resize-none"
                />
              </div>

              {/* Modal Actions */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsExpenseModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submittingExpense}
                  className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submittingExpense ? "جاري الحفظ..." : "اعتماد وصرف المصروف"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: Manage Main & Sub Expense Categories Modal                  */}
      {/* ==================================================================== */}
      {isCategoriesModalOpen && canEditExpense && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
                  <FolderTree className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    إدارة بنود المصروفات الرئيسية والفرعية
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    أنشئ بنوداً رئيسية وبنوداً فرعية تابعة لها لتنظيم التقارير المالية
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCategoriesModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {categoryFeedback && (
                <div
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold ${
                    categoryFeedback.type === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-red-50 border-red-200 text-red-800"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {categoryFeedback.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{categoryFeedback.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCategoryFeedback(null)}
                    className="opacity-70 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Add Forms */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Add Main Category */}
                <form
                  onSubmit={handleAddMainCategory}
                  className="p-4 rounded-2xl bg-[#f8fafc] border border-slate-200 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-black text-slate-800">
                    <FolderPlus className="w-4 h-4 text-[#0284c7]" />
                    <span>إضافة بند مصروف رئيسي</span>
                  </div>
                  <input
                    type="text"
                    value={newMainName}
                    onChange={(e) => setNewMainName(e.target.value)}
                    placeholder="مثال: مصروفات إدارية أو صيانة أجهزة"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={savingCategory}
                    className="w-full py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة بند رئيسي
                  </button>
                </form>

                {/* Add Sub Category */}
                <form
                  onSubmit={handleAddSubCategory}
                  className="p-4 rounded-2xl bg-[#f8fafc] border border-slate-200 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-black text-slate-800">
                    <FolderPlus className="w-4 h-4 text-teal-600" />
                    <span>إضافة بند مصروف فرعي</span>
                  </div>
                  <select
                    value={newSubParentId}
                    onChange={(e) => setNewSubParentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-teal-600 outline-none text-xs font-semibold text-slate-800"
                  >
                    {mainCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        تابع للبند الرئيسي: {cat.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder="مثال: فاتورة كهرباء / مستلزمات تعقيم"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-teal-600 outline-none text-xs font-semibold text-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={savingCategory || mainCategories.length === 0}
                    className="w-full py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة بند فرعي
                  </button>
                </form>
              </div>

              {/* Tree View */}
              <div className="space-y-3">
                <h3 className="text-xs font-black text-slate-700">
                  شجرة البنود الحالية
                </h3>

                <div className="space-y-3">
                  {mainCategories.map((main) => {
                    const subs = subCategoriesByParent.get(main.id) || [];
                    return (
                      <div
                        key={main.id}
                        className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-[#dff0fc] text-[#0284c7] text-xs font-black">
                              {main.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setNewSubParentId(main.id)}
                              className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 text-[11px] font-bold transition"
                            >
                              + فرعي هنا
                            </button>
                            {canDeleteCategory && (
                              <button
                                type="button"
                                disabled={savingCategory}
                                onClick={() =>
                                  handleDeleteCategory(main.id, main.name)
                                }
                                title="حذف البند الرئيسي"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {subs.length > 0 ? (
                          <div className="flex flex-wrap gap-2 pt-1 pr-3 border-r-2 border-teal-200">
                            {subs.map((sub) => (
                              <div
                                key={sub.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700"
                              >
                                <span>{sub.name}</span>
                                {canDeleteCategory && (
                                  <button
                                    type="button"
                                    disabled={savingCategory}
                                    onClick={() =>
                                      handleDeleteCategory(sub.id, sub.name)
                                    }
                                    title="حذف البند الفرعي"
                                    className="text-slate-400 hover:text-red-600 transition"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-400 pr-3">
                            لا توجد بنود فرعية مضافة تحت هذا البند
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsCategoriesModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: Manage Special Expenses Modal (إدارة المصروفات الخاصة)      */}
      {/* ==================================================================== */}
      {isSpecialModalOpen && canEditExpense && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    إدارة المصروفات الخاصة
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    إضافة مصروفات مشتركة بنسبة مئوية بين المركز والطبيب مع ربط سلف الموظفين ومستحقات الأطباء
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSpecialModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {specialFeedback && (
                <div
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold ${
                    specialFeedback.type === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-red-50 border-red-200 text-red-800"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {specialFeedback.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{specialFeedback.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpecialFeedback(null)}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Add Custom Shared-Split Special Expense Form */}
              <form
                onSubmit={handleAddSpecialType}
                className="p-4 rounded-2xl bg-[#f8fafc] border border-slate-200 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-black text-slate-800">
                  <Percent className="w-4 h-4 text-[#0284c7]" />
                  <span>إضافة مصروف خاص جديد (نسبة تحمل بين المركز والطبيب)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      اسم المصروف الخاص *
                    </label>
                    <input
                      type="text"
                      value={newSpecialName}
                      onChange={(e) => setNewSpecialName(e.target.value)}
                      placeholder="مثال: معمل أسنان / خامات عمليات"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      نسبة يتحملها المركز (%) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={newSpecialCenterPct}
                      onChange={(e) => setNewSpecialCenterPct(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-black text-[#0284c7] font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      نسبة يتحملها الطبيب (%)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={`${Number(
                        Math.max(
                          0,
                          Math.min(100, 100 - (Number(newSpecialCenterPct) || 0))
                        ).toFixed(2)
                      )}%`}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-xs font-black text-rose-600 font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={newSpecialNotes}
                    onChange={(e) => setNewSpecialNotes(e.target.value)}
                    placeholder="ملاحظة توضيحية (اختياري)..."
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs text-slate-700"
                  />
                  <button
                    type="submit"
                    disabled={savingSpecial}
                    className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة مصروف خاص جديد
                  </button>
                </div>
              </form>

              {/* Special Expenses List */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black text-slate-700">
                  المصروفات الخاصة المسجلة
                </h3>

                <div className="space-y-2.5">
                  {specialExpenses.map((sp) => {
                    const isEditing = editingSpecialId === sp.id;
                    return (
                      <div
                        key={sp.id}
                        className={`p-4 rounded-2xl border transition ${
                          sp.isActive
                            ? "border-slate-200 bg-white"
                            : "border-slate-200/70 bg-slate-50/70 opacity-75"
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              type="text"
                              value={editSpecialName}
                              onChange={(e) => setEditSpecialName(e.target.value)}
                              className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                            />
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="text-slate-500 font-semibold">
                                المركز %:
                              </span>
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                value={editSpecialCenterPct}
                                onChange={(e) =>
                                  setEditSpecialCenterPct(e.target.value)
                                }
                                className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-mono font-black text-[#0284c7]"
                              />
                              <span className="text-rose-600 font-mono font-bold">
                                الطبيب{" "}
                                {Number(
                                  Math.max(
                                    0,
                                    Math.min(
                                      100,
                                      100 - (Number(editSpecialCenterPct) || 0)
                                    )
                                  ).toFixed(2)
                                )}
                                %
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={savingSpecial}
                              onClick={() =>
                                handleUpdateSpecialType(sp.id, {
                                  name: editSpecialName.trim(),
                                  centerSharePercent: Number(editSpecialCenterPct),
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSpecialId(null)}
                              className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  sp.kind === "EMPLOYEE_ADVANCE"
                                    ? "bg-amber-50 text-amber-600"
                                    : sp.kind === "DOCTOR_PAYOUT"
                                      ? "bg-emerald-50 text-emerald-600"
                                      : "bg-[#dff0fc] text-[#0284c7]"
                                }`}
                              >
                                {sp.kind === "EMPLOYEE_ADVANCE" ? (
                                  <Users className="w-4 h-4" />
                                ) : sp.kind === "DOCTOR_PAYOUT" ? (
                                  <Stethoscope className="w-4 h-4" />
                                ) : (
                                  <Percent className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-black text-slate-900">
                                    {sp.name}
                                  </span>
                                  {sp.kind === "EMPLOYEE_ADVANCE" && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                      مرتبط بالمرتبات · الموارد البشرية
                                    </span>
                                  )}
                                  {sp.kind === "DOCTOR_PAYOUT" && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                                      مرتبط بإيراد الطبيب ونسبته
                                    </span>
                                  )}
                                  {sp.kind === "SHARED_SPLIT" && (
                                    <span className="px-2 py-0.5 rounded-md bg-[#dff0fc] text-[#0369a1] text-[10px] font-bold font-mono">
                                      المركز {sp.centerSharePercent}% · الطبيب{" "}
                                      {sp.doctorSharePercent}%
                                    </span>
                                  )}
                                </div>
                                {sp.notes && (
                                  <p className="text-[11px] text-slate-500 mt-0.5">
                                    {sp.notes}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={savingSpecial}
                                onClick={() =>
                                  handleUpdateSpecialType(sp.id, {
                                    isActive: !sp.isActive,
                                  })
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                  sp.isActive
                                    ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                    : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                                }`}
                              >
                                {sp.isActive ? "نشط" : "موقوف"}
                              </button>

                              {!sp.isSystem && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSpecialId(sp.id);
                                      setEditSpecialName(sp.name);
                                      setEditSpecialCenterPct(
                                        String(sp.centerSharePercent)
                                      );
                                    }}
                                    title="تعديل الاسم والنسبة"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#0284c7] hover:bg-slate-100 transition cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {canDeleteCategory && (
                                    <button
                                      type="button"
                                      disabled={savingSpecial}
                                      onClick={() =>
                                        handleDeleteSpecialType(sp.id, sp.name)
                                      }
                                      title="حذف المصروف الخاص"
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsSpecialModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
