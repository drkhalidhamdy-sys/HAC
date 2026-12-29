'use client';

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Banknote,
  Check,
  CheckCircle2,
  Eye,
  FileBarChart2,
  Filter,
  Layers,
  Lock,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
  Vault,
  X,
  AlertCircle,
  AlertTriangle,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { hasPermission, hasSafePermission } from "@/lib/permissions";
import {
  formatEGP,
  getSafeTypeLabel,
  getTransferKindLabel,
  normalizeSafeType,
  SAFE_TYPES,
  TRANSFER_KINDS,
  type SafeTypeCode,
  type TransferKind,
} from "@/lib/safes";

export interface SafeRecord {
  id: string;
  name: string;
  type: string;
  currentBalance: number;
  isLinkedToAccounts: boolean;
  isActive: boolean;
  notes?: string | null;
  createdAt?: string;
}

export interface LiquidityAccountRecord {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  safeIds: string[];
  createdAt?: string;
  updatedAt?: string;
}

interface ExpenseCategoryRecord {
  id: string;
  name: string;
  parentId?: string | null;
  isActive?: boolean;
}

type ModalMode =
  | null
  | { kind: "ADD_SAFE" }
  | { kind: "EDIT_SAFE"; safe: SafeRecord }
  | { kind: "ADD_ACCOUNT" }
  | { kind: "EDIT_ACCOUNT"; account: LiquidityAccountRecord }
  | { kind: "DEPOSIT"; safe: SafeRecord }
  | { kind: "EXPENSE"; safe: SafeRecord }
  | { kind: "CLOSING"; safe: SafeRecord }
  | { kind: "TRANSFER" };

function formatAccountName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  if (/^حساب(?:\s|$)/.test(cleaned)) {
    return cleaned;
  }
  return `حساب ${cleaned}`;
}

function stripAccountPrefix(raw: string): string {
  return raw.trim().replace(/^حساب\s+/, "");
}

export default function TreasuryClient({
  initialSafes = [],
  initialLiquidityAccounts = [],
  expenseCategories = [],
}: {
  initialSafes: SafeRecord[];
  initialLiquidityAccounts?: LiquidityAccountRecord[];
  expenseCategories: ExpenseCategoryRecord[];
}) {
  const router = useRouter();
  const { dbUser, refreshDbUser } = useAuth();
  const [safesList, setSafesList] = useState<SafeRecord[]>(initialSafes);
  const [accountsList, setAccountsList] = useState<LiquidityAccountRecord[]>(
    initialLiquidityAccounts
  );
  const [selectedAccountFilterId, setSelectedAccountFilterId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalMode>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Add / Edit Liquidity Account state
  const [accountName, setAccountName] = useState("");
  const [accountDescription, setAccountDescription] = useState("");
  const [accountSafeIds, setAccountSafeIds] = useState<string[]>([]);
  const [accountActive, setAccountActive] = useState(true);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  // Add / Edit Safe state
  const [safeName, setSafeName] = useState("");
  const [safeType, setSafeType] = useState<SafeTypeCode>("CASH");
  const [safeInitialBalance, setSafeInitialBalance] = useState("0");
  const [safeLinked, setSafeLinked] = useState(true);
  const [safeActive, setSafeActive] = useState(true);
  const [safeNotes, setSafeNotes] = useState("");
  const [confirmDeleteSafe, setConfirmDeleteSafe] = useState(false);

  // External Deposit state
  const [depositAmount, setDepositAmount] = useState("");
  const [depositSource, setDepositSource] = useState("");
  const [depositNotes, setDepositNotes] = useState("");

  // Expense state
  const [expCategoryId, setExpCategoryId] = useState(expenseCategories[0]?.id || "");
  const [expAmount, setExpAmount] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expDescription, setExpDescription] = useState("");

  // Safe Closing state
  const [closingDate, setClosingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [actualBalance, setActualBalance] = useState("");

  // Transfer state
  const [fromSafeId, setFromSafeId] = useState("");
  const [toSafeId, setToSafeId] = useState("");
  const [transferKind, setTransferKind] = useState<TransferKind>("DEBT");
  const [transferExpenseCategoryId, setTransferExpenseCategoryId] = useState(
    expenseCategories[0]?.id || ""
  );
  const [transferAmount, setTransferAmount] = useState("");
  const [transferNotes, setTransferNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const visibleSafes = useMemo(() => {
    if (!dbUser) return [];
    return safesList.filter((s) =>
      hasSafePermission(dbUser.role, dbUser.permissions, s.id, "view")
    );
  }, [safesList, dbUser]);

  const canCreateSafe = useMemo(
    () =>
      dbUser
        ? hasPermission(dbUser.role, dbUser.permissions, "invoices", "safes", "create")
        : false,
    [dbUser]
  );

  const canOperateOnSafe = (safeId: string) =>
    dbUser
      ? hasSafePermission(dbUser.role, dbUser.permissions, safeId, "create") ||
        hasSafePermission(dbUser.role, dbUser.permissions, safeId, "edit")
      : false;

  const canEditSafe = (safeId: string) =>
    dbUser ? hasSafePermission(dbUser.role, dbUser.permissions, safeId, "edit") : false;

  const canDeleteSafe = (safeId: string) =>
    dbUser ? hasSafePermission(dbUser.role, dbUser.permissions, safeId, "delete") : false;

  const activeSafes = useMemo(() => visibleSafes.filter((s) => s.isActive), [visibleSafes]);

  const operableActiveSafes = useMemo(
    () => activeSafes.filter((s) => canOperateOnSafe(s.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeSafes, dbUser]
  );

  const linkedTotal = useMemo(
    () =>
      visibleSafes
        .filter((s) => s.isActive && s.isLinkedToAccounts)
        .reduce((sum, s) => sum + Number(s.currentBalance ?? 0), 0),
    [visibleSafes]
  );

  const safeById = useMemo(
    () => new Map(visibleSafes.map((s) => [s.id, s])),
    [visibleSafes]
  );

  const visibleAccounts = useMemo(
    () =>
      accountsList.filter(
        (acc) =>
          acc.safeIds.length === 0 || acc.safeIds.some((safeId) => safeById.has(safeId))
      ),
    [accountsList, safeById]
  );

  const selectedAccountFilter = useMemo(
    () =>
      selectedAccountFilterId
        ? visibleAccounts.find((a) => a.id === selectedAccountFilterId) || null
        : null,
    [visibleAccounts, selectedAccountFilterId]
  );

  const filteredSafes = useMemo(() => {
    const accountSafeSet = selectedAccountFilter
      ? new Set(selectedAccountFilter.safeIds)
      : null;

    if (!accountSafeSet) return visibleSafes;
    return visibleSafes.filter((s) => accountSafeSet.has(s.id));
  }, [visibleSafes, selectedAccountFilter]);

  const refreshSafesFromApi = async () => {
    try {
      const authHeaders = await getAuthHeaders();
      const [safesRes, accountsRes] = await Promise.all([
        fetch("/api/finance/safes", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
        fetch("/api/finance/liquidity-accounts", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
      ]);
      if (safesRes.ok) {
        const data = await safesRes.json();
        if (Array.isArray(data.safes)) {
          setSafesList(data.safes);
        }
      }
      if (accountsRes.ok) {
        const accData = await accountsRes.json();
        if (Array.isArray(accData.accounts)) {
          setAccountsList(accData.accounts);
        }
      }
      await refreshDbUser();
    } catch {
      // fallback to server refresh
    }
    router.refresh();
  };

  const openAddAccountModal = () => {
    setAccountName("");
    setAccountDescription("");
    setAccountSafeIds(activeSafes.map((s) => s.id));
    setAccountActive(true);
    setConfirmDeleteAccount(false);
    setModalError("");
    setModal({ kind: "ADD_ACCOUNT" });
  };

  const openEditAccountModal = (account: LiquidityAccountRecord) => {
    setAccountName(stripAccountPrefix(account.name));
    setAccountDescription(account.description || "");
    setAccountSafeIds(account.safeIds.filter((id) => safeById.has(id)));
    setAccountActive(Boolean(account.isActive));
    setConfirmDeleteAccount(false);
    setModalError("");
    setModal({ kind: "EDIT_ACCOUNT", account });
  };

  const toggleAccountSafeSelection = (safeId: string) => {
    setAccountSafeIds((prev) =>
      prev.includes(safeId) ? prev.filter((id) => id !== safeId) : [...prev, safeId]
    );
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const coreName = stripAccountPrefix(accountName);
    if (!coreName) {
      setModalError("يرجى إدخال اسم الحساب");
      return;
    }
    if (accountSafeIds.length === 0) {
      setModalError("يرجى اختيار خزنة واحدة على الأقل لربطها بالحساب");
      return;
    }

    const finalAccountName = formatAccountName(coreName);
    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const isEdit = modal?.kind === "EDIT_ACCOUNT";
      const res = await fetch("/api/finance/liquidity-accounts", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(
          isEdit
            ? {
                id: modal.account.id,
                name: finalAccountName,
                description: accountDescription.trim(),
                safeIds: accountSafeIds,
                isActive: accountActive,
              }
            : {
                name: finalAccountName,
                description: accountDescription.trim(),
                safeIds: accountSafeIds,
                isActive: accountActive,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ بيانات الحساب");

      setModal(null);
      await refreshSafesFromApi();
      showFeedback(
        "success",
        isEdit
          ? `تم تحديث «${finalAccountName}» بنجاح`
          : `تم إنشاء «${finalAccountName}» وربط ${accountSafeIds.length} خزنة به`
      );
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAccount = async (account: LiquidityAccountRecord) => {
    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/liquidity-accounts?id=${encodeURIComponent(account.id)}`,
        {
          method: "DELETE",
          headers: { ...authHeaders },
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حذف الحساب");

      if (selectedAccountFilterId === account.id) {
        setSelectedAccountFilterId(null);
      }
      setModal(null);
      await refreshSafesFromApi();
      showFeedback("success", `تم حذف «${formatAccountName(account.name)}» بنجاح`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر حذف الحساب");
    } finally {
      setSubmitting(false);
    }
  };

  const openAddSafeModal = () => {
    setSafeName("");
    setSafeType("CASH");
    setSafeInitialBalance("0");
    setSafeLinked(true);
    setSafeActive(true);
    setSafeNotes("");
    setConfirmDeleteSafe(false);
    setModalError("");
    setModal({ kind: "ADD_SAFE" });
  };

  const openEditSafeModal = (safe: SafeRecord) => {
    setSafeName(safe.name);
    setSafeType(normalizeSafeType(safe.type));
    setSafeLinked(Boolean(safe.isLinkedToAccounts));
    setSafeActive(Boolean(safe.isActive));
    setSafeNotes(safe.notes || "");
    setConfirmDeleteSafe(false);
    setModalError("");
    setModal({ kind: "EDIT_SAFE", safe });
  };

  const openDepositModal = (safe: SafeRecord) => {
    setDepositAmount("");
    setDepositSource("");
    setDepositNotes("");
    setModalError("");
    setModal({ kind: "DEPOSIT", safe });
  };

  const openExpenseModal = (safe: SafeRecord) => {
    setExpCategoryId(expenseCategories[0]?.id || "");
    setExpAmount("");
    setExpDate(new Date().toISOString().slice(0, 10));
    setExpDescription("");
    setModalError("");
    setModal({ kind: "EXPENSE", safe });
  };

  const openClosingModal = (safe: SafeRecord) => {
    setClosingDate(new Date().toISOString().slice(0, 10));
    setActualBalance(String(Number(safe.currentBalance ?? 0)));
    setModalError("");
    setModal({ kind: "CLOSING", safe });
  };

  const openTransferModal = () => {
    const defaultFromId = operableActiveSafes[0]?.id || "";
    const defaultToId =
      activeSafes.find((s) => s.id !== defaultFromId)?.id || "";
    setFromSafeId(defaultFromId);
    setToSafeId(defaultToId);
    setTransferKind("DEBT");
    setTransferExpenseCategoryId(parentExpenseCategories[0]?.id || "");
    setTransferAmount("");
    setTransferNotes("");
    setModalError("");
    setModal({ kind: "TRANSFER" });
  };

  const handleToggleField = async (
    safe: SafeRecord,
    field: "isLinkedToAccounts" | "isActive"
  ) => {
    const key = `${safe.id}:${field}`;
    if (togglingKey === key) return;
    const nextValue = !safe[field];

    setTogglingKey(key);
    setSafesList((prev) =>
      prev.map((item) => (item.id === safe.id ? { ...item, [field]: nextValue } : item))
    );

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/safes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ id: safe.id, [field]: nextValue }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "تعذر تحديث حالة الخزنة");
      }
      if (data.safe) {
        setSafesList((prev) =>
          prev.map((item) => (item.id === safe.id ? data.safe : item))
        );
      }
      showFeedback(
        "success",
        field === "isActive"
          ? nextValue
            ? `تم تفعيل الخزنة «${safe.name}»`
            : `تم إيقاف الخزنة «${safe.name}»`
          : nextValue
            ? `تم ربط «${safe.name}» بالحسابات`
            : `تم فصل «${safe.name}» عن الحسابات`
      );
      router.refresh();
    } catch (err: any) {
      setSafesList((prev) =>
        prev.map((item) => (item.id === safe.id ? { ...item, [field]: !nextValue } : item))
      );
      showFeedback("error", err?.message || "تعذر حفظ التغيير");
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSaveSafe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!safeName.trim()) {
      setModalError("يرجى إدخال اسم الخزنة");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const isEdit = modal?.kind === "EDIT_SAFE";
      const res = await fetch("/api/finance/safes", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(
          isEdit
            ? {
                id: modal.safe.id,
                name: safeName.trim(),
                type: safeType,
                isLinkedToAccounts: safeLinked,
                isActive: safeActive,
                notes: safeNotes.trim(),
              }
            : {
                name: safeName.trim(),
                type: safeType,
                initialBalance: Number(safeInitialBalance || 0),
                isLinkedToAccounts: safeLinked,
                isActive: safeActive,
                notes: safeNotes.trim(),
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ بيانات الخزنة");

      setModal(null);
      await refreshSafesFromApi();
      showFeedback(
        "success",
        isEdit ? "تم تحديث بيانات الخزنة بنجاح" : `تمت إضافة الخزنة «${safeName.trim()}» بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSafe = async (safe: SafeRecord) => {
    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/finance/safes?id=${encodeURIComponent(safe.id)}`, {
        method: "DELETE",
        headers: { ...authHeaders },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حذف الخزنة");

      setModal(null);
      await refreshSafesFromApi();
      showFeedback("success", `تم حذف الخزنة «${safe.name}» بنجاح`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر حذف الخزنة");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExternalDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modal?.kind !== "DEPOSIT") return;
    const amt = Number(depositAmount);
    if (!(amt > 0)) {
      setModalError("يرجى إدخال مبلغ إيداع أكبر من الصفر");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/treasury-tx", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          safeId: modal.safe.id,
          type: "EXTERNAL_DEPOSIT",
          amount: amt,
          source: depositSource.trim() || "إيداع خارجي",
          notes: depositNotes.trim() || "تغذية خزنة بإيداع خارجي",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تسجيل الإيداع الخارجي");

      const targetName = modal.safe.name;
      setModal(null);
      await refreshSafesFromApi();
      showFeedback("success", `تم تسجيل إيداع خارجي بمبلغ ${formatEGP(amt)} في «${targetName}»`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر تنفيذ الإيداع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modal?.kind !== "EXPENSE") return;
    const amt = Number(expAmount);
    if (!(amt > 0) || !expDescription.trim()) {
      setModalError("يرجى إدخال المبلغ وبيان المصروف");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          safeId: modal.safe.id,
          categoryId: expCategoryId,
          amount: amt,
          description: expDescription.trim(),
          expenseDate: expDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تسجيل المصروف");

      const targetName = modal.safe.name;
      setModal(null);
      await refreshSafesFromApi();
      showFeedback("success", `تم صرف ${formatEGP(amt)} وتسجيله كمصروف من «${targetName}»`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر تسجيل المصروف");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSafeClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modal?.kind !== "CLOSING") return;
    if (actualBalance === "" || Number(actualBalance) < 0) {
      setModalError("يرجى إدخال قيمة الجرد الفعلي");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/safe-closing", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          safeId: modal.safe.id,
          closingDate,
          actualBalance: Number(actualBalance),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر اعتماد الجرد والإقفال");

      const targetName = modal.safe.name;
      setModal(null);
      await refreshSafesFromApi();
      showFeedback("success", `تم اعتماد جرد وإقفال «${targetName}» ليوم ${closingDate}`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر اعتماد الإقفال");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(transferAmount);
    if (!fromSafeId || !toSafeId || fromSafeId === toSafeId) {
      setModalError("يرجى اختيار خزنتين مختلفتين للتحويل");
      return;
    }
    if (!(amt > 0)) {
      setModalError("يرجى إدخال مبلغ صحيح أكبر من الصفر");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/treasury-tx", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          safeId: fromSafeId,
          targetSafeId: toSafeId,
          type: "TRANSFER",
          transferKind,
          expenseCategoryId:
            transferKind === "EXPENSE" ? transferExpenseCategoryId : undefined,
          amount: amt,
          notes: transferNotes.trim() || "تحويل رصيد بين الخزائن",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تنفيذ التحويل");

      const kindLabel = getTransferKindLabel(transferKind);
      setModal(null);
      await refreshSafesFromApi();
      showFeedback(
        "success",
        transferKind === "EXPENSE"
          ? `تم تحويل ${formatEGP(amt)} (${kindLabel}) وتسجيله في المصروفات بنجاح`
          : `تم تحويل ${formatEGP(amt)} (${kindLabel}) بين الخزائن بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "تعذر تنفيذ التحويل");
    } finally {
      setSubmitting(false);
    }
  };

  const parentExpenseCategories = useMemo(
    () => expenseCategories.filter((c) => !c.parentId),
    [expenseCategories]
  );

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Vault className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">الخزائن</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إدارة الخزائن النقدية والبنكية والمحافظ الإلكترونية، مع شاشة مستقلة لتفاصيل وحركات كل خزنة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-[#f4f7f9] px-3.5 py-2 rounded-xl border border-slate-200/80 text-right">
            <span className="text-[11px] font-semibold text-slate-500 block">
              السيولة المرتبطة بالحسابات
            </span>
            <span className="text-sm font-black text-slate-900 font-mono tabular-nums" dir="ltr">
              {formatEGP(linkedTotal)}
            </span>
          </div>

          <Link
            href={
              selectedAccountFilter
                ? `/dashboard/reports/treasury?mode=account&id=${encodeURIComponent(
                    selectedAccountFilter.id
                  )}`
                : "/dashboard/reports/treasury"
            }
            className="px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <FileBarChart2 className="w-4 h-4" />
            تقرير خزينة / حساب
          </Link>

          {activeSafes.length >= 2 && operableActiveSafes.length >= 1 && (
            <button
              type="button"
              onClick={openTransferModal}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              تحويل بين خزائن
            </button>
          )}

          {canCreateSafe && (
            <button
              type="button"
              onClick={openAddAccountModal}
              disabled={visibleSafes.length === 0}
              title={
                visibleSafes.length === 0
                  ? "أضف خزنة أولاً لربطها بحساب سيولة"
                  : "إنشاء حساب يربط خزنة أو أكثر كإجمالي سيولة"
              }
              className="px-4 py-2.5 rounded-xl border border-[#bae6fd] bg-[#dff0fc] hover:bg-[#cde7fa] disabled:opacity-50 disabled:cursor-not-allowed text-[#0369a1] text-xs font-black flex items-center gap-1.5 shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-4 h-4" />
              إضافة حساب جديد
            </button>
          )}

          {canCreateSafe && (
            <button
              type="button"
              onClick={openAddSafeModal}
              className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              إضافة خزنة جديدة
            </button>
          )}
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="إغلاق الإشعار"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Accounts Section (الحسابات) */}
      {visibleAccounts.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-black text-slate-900">
                الحسابات
              </h2>
            </div>
            {selectedAccountFilter && (
              <button
                type="button"
                onClick={() => setSelectedAccountFilterId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-3 h-3" />
                إلغاء فلتر: {formatAccountName(selectedAccountFilter.name)}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {visibleAccounts.map((account) => {
              const linkedSafes = account.safeIds
                .map((id) => safeById.get(id))
                .filter((s): s is SafeRecord => Boolean(s));
              const accountLiquidity = linkedSafes.reduce(
                (sum, s) => sum + Number(s.currentBalance ?? 0),
                0
              );
              const isSelectedFilter = selectedAccountFilterId === account.id;

              return (
                <div
                  key={account.id}
                  className={`bg-white rounded-xl border p-4 transition-all ${
                    isSelectedFilter
                      ? "border-[#0284c7] ring-2 ring-[#0284c7]/15 shadow-xs"
                      : account.isActive
                        ? "border-slate-200/90 shadow-xs hover:border-[#bae6fd]"
                        : "border-slate-200/70 bg-slate-50/70 opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-slate-900 truncate">
                          {formatAccountName(account.name)}
                        </h3>
                        {!account.isActive && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold shrink-0">
                            غير نشط
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {account.description || `إجمالي سيولة ${linkedSafes.length} خزائن مرتبطة`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Link
                        href={`/dashboard/reports/treasury?mode=account&id=${encodeURIComponent(
                          account.id
                        )}`}
                        title="تقرير الحساب التفصيلي"
                        aria-label={`تقرير ${formatAccountName(account.name)}`}
                        className="p-1.5 rounded-lg text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 transition"
                      >
                        <FileBarChart2 className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedAccountFilterId(isSelectedFilter ? null : account.id)
                        }
                        title={
                          isSelectedFilter
                            ? "إظهار جميع الخزائن"
                            : "تصفية الخزائن المرتبطة بهذا الحساب"
                        }
                        className={`p-1.5 rounded-lg transition cursor-pointer ${
                          isSelectedFilter
                            ? "bg-[#0284c7] text-white"
                            : "text-slate-400 hover:text-[#0284c7] hover:bg-slate-100"
                        }`}
                      >
                        <Filter className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditAccountModal(account)}
                        title="تعديل الحساب والخزائن المرتبطة"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#0369a1]">إجمالي السيولة</span>
                    <span
                      className="text-lg font-black text-slate-900 font-mono tabular-nums tracking-tight"
                      dir="ltr"
                    >
                      {formatEGP(accountLiquidity)}
                    </span>
                  </div>

                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {linkedSafes.length === 0 ? (
                      <span className="text-[11px] text-slate-400">لا توجد خزائن مرتبطة حالياً</span>
                    ) : (
                      linkedSafes.map((s) => (
                        <Link
                          key={s.id}
                          href={`/dashboard/treasury/${s.id}`}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#f4f7f9] hover:bg-[#dff0fc] border border-slate-200/80 text-[11px] text-slate-700 transition"
                        >
                          <span className="font-semibold truncate max-w-[130px]">{s.name}</span>
                          <span
                            className="font-mono font-bold text-[#0369a1] tabular-nums"
                            dir="ltr"
                          >
                            {formatEGP(s.currentBalance)}
                          </span>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Safes Section (الخزائن) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
              <Vault className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-black text-slate-900">
              الخزائن
            </h2>
          </div>
        </div>

      {filteredSafes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Vault className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-slate-700">
            {visibleSafes.length === 0
              ? safesList.length === 0
                ? "لا توجد خزائن مضافة بعد"
                : "لا توجد خزائن مصرح لك بعرضها حالياً"
              : "لا توجد خزائن تطابق الفلتر أو البحث الحالي"}
          </p>
          <p className="text-xs text-slate-500">
            {visibleSafes.length === 0 && safesList.length > 0
              ? "تواصل مع مدير النظام لتفعيل صلاحية الخزائن المطلوبة من شاشة المستخدمين والصلاحيات."
              : "يمكنك إضافة خزنة نقدية أو إنستاباي أو فيزا أو محفظة إلكترونية بضغطة زر"}
          </p>
          {canCreateSafe && (
            <button
              type="button"
              onClick={openAddSafeModal}
              className="mt-2 inline-flex items-center gap-2 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              إضافة خزنة جديدة
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredSafes.map((safe) => {
            const typeLabel = getSafeTypeLabel(safe.type);
            const isStore = safe.type === "STORE";
            const allowEditThisSafe = canEditSafe(safe.id);
            const allowOperateThisSafe = canOperateOnSafe(safe.id);
            return (
              <div
                key={safe.id}
                className={`bg-white rounded-xl border p-4 transition-all ${
                  !safe.isActive
                    ? "border-slate-200/70 bg-slate-50/70 opacity-85"
                    : isStore
                      ? "border-amber-300/90 ring-1 ring-amber-200/60 shadow-xs hover:border-amber-400 hover:shadow-sm"
                      : "border-slate-200/90 shadow-xs hover:border-slate-300 hover:shadow-sm"
                }`}
              >
                {/* Top Row: Name + Type (Right in RTL) & Edit Pencil (Left in RTL) */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/dashboard/treasury/${safe.id}`}
                      className="text-[15px] font-bold text-slate-900 hover:text-[#0284c7] transition-colors inline-block truncate max-w-full"
                    >
                      {safe.name}
                    </Link>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold text-[10px] ${
                          isStore
                            ? "bg-amber-100 text-amber-800 border border-amber-200"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {typeLabel}
                      </span>
                      {safe.notes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[160px]">{safe.notes}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {allowEditThisSafe && (
                    <button
                      type="button"
                      onClick={() => openEditSafeModal(safe)}
                      title="تعديل بيانات الخزنة"
                      aria-label={`تعديل ${safe.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Balance */}
                <div className="mt-2.5">
                  <p
                    className="text-xl font-black text-slate-900 font-mono tabular-nums tracking-tight text-right"
                    dir="ltr"
                  >
                    {formatEGP(safe.currentBalance)}
                  </p>
                </div>

                {/* Toggle Switches Row (مرتبطة بالحسابات + نشطة) */}
                {allowEditThisSafe && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <button
                        type="button"
                        dir="ltr"
                        role="switch"
                        aria-checked={safe.isLinkedToAccounts}
                        disabled={togglingKey === `${safe.id}:isLinkedToAccounts`}
                        onClick={() => handleToggleField(safe, "isLinkedToAccounts")}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          safe.isLinkedToAccounts ? "bg-[#0284c7]" : "bg-slate-200"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                            safe.isLinkedToAccounts ? "translate-x-4.5" : "translate-x-1"
                          }`}
                        />
                      </button>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {safe.isLinkedToAccounts ? "مرتبطة بالحسابات" : "غير مرتبطة"}
                      </span>
                    </label>

                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <button
                        type="button"
                        dir="ltr"
                        role="switch"
                        aria-checked={safe.isActive}
                        disabled={togglingKey === `${safe.id}:isActive`}
                        onClick={() => handleToggleField(safe, "isActive")}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          safe.isActive ? "bg-[#0284c7]" : "bg-slate-200"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                            safe.isActive ? "translate-x-4.5" : "translate-x-1"
                          }`}
                        />
                      </button>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {safe.isActive ? "نشطة" : "غير نشطة"}
                      </span>
                    </label>
                  </div>
                )}

                {/* Compact Action Buttons */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                  <Link
                    href={`/dashboard/treasury/${safe.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f1f3f9] hover:bg-[#e5e9f5] text-slate-800 text-[11px] font-bold transition whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3 h-3 text-slate-600" />
                    التفاصيل
                  </Link>

                  {allowOperateThisSafe && (
                    <>
                      <button
                        type="button"
                        disabled={!safe.isActive}
                        onClick={() => openDepositModal(safe)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f1f3f9] hover:bg-[#e5e9f5] disabled:opacity-45 disabled:cursor-not-allowed text-slate-800 text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Banknote className="w-3 h-3 text-slate-600" />
                        إيداع
                      </button>

                      <button
                        type="button"
                        disabled={!safe.isActive}
                        onClick={() => openExpenseModal(safe)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f1f3f9] hover:bg-[#e5e9f5] disabled:opacity-45 disabled:cursor-not-allowed text-slate-800 text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <ReceiptText className="w-3 h-3 text-slate-600" />
                        مصروفات
                      </button>

                      <button
                        type="button"
                        onClick={() => openClosingModal(safe)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f1f3f9] hover:bg-[#e5e9f5] text-slate-800 text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Lock className="w-3 h-3 text-slate-600" />
                        جرد وإقفال
                      </button>
                    </>
                  )}

                  <Link
                    href={`/dashboard/reports/treasury?mode=safe&id=${encodeURIComponent(
                      safe.id
                    )}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold transition whitespace-nowrap shrink-0"
                  >
                    <FileBarChart2 className="w-3 h-3 text-emerald-700" />
                    تقرير
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </section>

      {/* ==================== MODALS ==================== */}

      {/* 1. Add / Edit Safe Modal */}
      {(modal?.kind === "ADD_SAFE" || modal?.kind === "EDIT_SAFE") && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {modal.kind === "EDIT_SAFE" ? "تعديل بيانات الخزنة" : "إضافة خزنة جديدة"}
              </h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSafe} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم الخزنة *
                </label>
                <input
                  type="text"
                  required
                  value={safeName}
                  onChange={(e) => setSafeName(e.target.value)}
                  placeholder="مثال: الخزنة الرئيسية النقدية / إنستاباي / فيزا الدور الثالث / فودافون كاش"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    نوع الخزنة *
                  </label>
                  <select
                    value={safeType}
                    onChange={(e) => setSafeType(e.target.value as SafeTypeCode)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white text-slate-900 focus:outline-none focus:border-[#0284c7]"
                  >
                    {SAFE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                {modal.kind === "ADD_SAFE" ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الرصيد الافتتاحي (EGP)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={safeInitialBalance}
                      onChange={(e) => setSafeInitialBalance(e.target.value)}
                      placeholder="0.00"
                      dir="ltr"
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:border-[#0284c7]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الرصيد الحالي
                    </label>
                    <div
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-slate-700 tabular-nums"
                      dir="ltr"
                    >
                      {formatEGP(modal.safe.currentBalance)}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ملاحظات أو وصف (اختياري)
                </label>
                <input
                  type="text"
                  value={safeNotes}
                  onChange={(e) => setSafeNotes(e.target.value)}
                  placeholder="مثال: رقم المحفظة أو الدور أو البنك المسؤول..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <button
                    type="button"
                    dir="ltr"
                    role="switch"
                    aria-checked={safeLinked}
                    onClick={() => setSafeLinked((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      safeLinked ? "bg-[#0284c7]" : "bg-slate-200"
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        safeLinked ? "translate-x-5.5" : "translate-x-1"
                      }`}
                    />
                  </button>
                  <span className="text-xs font-bold text-slate-700">مرتبطة بالحسابات</span>
                </label>

                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <button
                    type="button"
                    dir="ltr"
                    role="switch"
                    aria-checked={safeActive}
                    onClick={() => setSafeActive((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      safeActive ? "bg-[#0284c7]" : "bg-slate-200"
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        safeActive ? "translate-x-5.5" : "translate-x-1"
                      }`}
                    />
                  </button>
                  <span className="text-xs font-bold text-slate-700">نشطة</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                {modal.kind === "EDIT_SAFE" && canDeleteSafe(modal.safe.id) ? (
                  confirmDeleteSafe ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDeleteSafe(modal.safe)}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSafe(false)}
                        className="px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSafe(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف الخزنة
                    </button>
                  )
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                  >
                    {submitting
                      ? "جاري الحفظ..."
                      : modal.kind === "EDIT_SAFE"
                        ? "حفظ التعديلات"
                        : "إضافة الخزنة"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. External Deposit Modal */}
      {modal?.kind === "DEPOSIT" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">إيداع خارجي</h2>
                <p className="text-xs text-slate-500 mt-0.5">{modal.safe.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExternalDeposit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}

              <div className="bg-slate-50 p-3.5 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500 font-semibold">الرصيد الحالي:</span>
                <span className="font-mono font-black text-slate-900 tabular-nums" dir="ltr">
                  {formatEGP(modal.safe.currentBalance)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  مبلغ الإيداع (EGP) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder="0.00"
                  dir="ltr"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  مصدر الإيداع
                </label>
                <input
                  type="text"
                  value={depositSource}
                  onChange={(e) => setDepositSource(e.target.value)}
                  placeholder="مثال: تمويل من المالك / تسوية بنك / تغذية عهدة"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  البيان / الملاحظات *
                </label>
                <textarea
                  rows={2}
                  required
                  value={depositNotes}
                  onChange={(e) => setDepositNotes(e.target.value)}
                  placeholder="اكتب سبب وتفاصيل الإيداع الخارجي..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              {Number(depositAmount) > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-800">الرصيد المتوقع بعد الإيداع:</span>
                  <span className="font-mono font-black text-emerald-900 tabular-nums" dir="ltr">
                    {formatEGP(Number(modal.safe.currentBalance ?? 0) + Number(depositAmount))}
                  </span>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري التسجيل..." : "تأكيد الإيداع"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Expense from Safe Modal */}
      {modal?.kind === "EXPENSE" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">تسجيل مصروف من الخزنة</h2>
                <p className="text-xs text-slate-500 mt-0.5">{modal.safe.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordExpense} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}

              <div className="bg-slate-50 p-3.5 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500 font-semibold">الرصيد المتاح بالخزنة:</span>
                <span className="font-mono font-black text-slate-900 tabular-nums" dir="ltr">
                  {formatEGP(modal.safe.currentBalance)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  بند المصروف *
                </label>
                <select
                  value={expCategoryId}
                  onChange={(e) => setExpCategoryId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                >
                  {parentExpenseCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    المبلغ (EGP) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0.00"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ المصروف
                  </label>
                  <input
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  البيان / سبب الصرف *
                </label>
                <textarea
                  rows={2}
                  required
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder="اكتب تفاصيل المصروف..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              {Number(expAmount) > 0 && (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-800">الرصيد المتوقع بعد الصرف:</span>
                  <span className="font-mono font-black text-amber-900 tabular-nums" dir="ltr">
                    {formatEGP(Number(modal.safe.currentBalance ?? 0) - Number(expAmount))}
                  </span>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري الصرف..." : "تسجيل المصروف"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Safe Inventory & Closing Modal */}
      {modal?.kind === "CLOSING" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">جرد وإقفال الخزنة</h2>
                <p className="text-xs text-slate-500 mt-0.5">{modal.safe.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSafeClosing} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}

              <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">الرصيد الدفتري المتوقع:</span>
                <span className="text-base font-black text-slate-900 font-mono tabular-nums" dir="ltr">
                  {formatEGP(modal.safe.currentBalance)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الجرد الفعلي (EGP) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={actualBalance}
                    onChange={(e) => setActualBalance(e.target.value)}
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ الإقفال *
                  </label>
                  <input
                    type="date"
                    required
                    value={closingDate}
                    onChange={(e) => setClosingDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {actualBalance !== "" && Number.isFinite(Number(actualBalance)) && (() => {
                const diff =
                  Math.round(
                    (Number(actualBalance) - Number(modal.safe.currentBalance ?? 0)) * 100
                  ) / 100;
                const isMatched = Math.abs(diff) < 0.01;
                return (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                      isMatched
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : diff > 0
                          ? "bg-sky-50 border-sky-200 text-sky-800"
                          : "bg-rose-50 border-rose-200 text-rose-800"
                    }`}
                  >
                    <span className="font-bold flex items-center gap-1.5">
                      {isMatched ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                      {isMatched ? "الجرد مطابق تماماً" : diff > 0 ? "يوجد زيادة بالجرد" : "يوجد عجز بالجرد"}
                    </span>
                    <span className="font-mono font-black tabular-nums" dir="ltr">
                      {diff > 0 ? `+${formatEGP(diff)}` : formatEGP(diff)}
                    </span>
                  </div>
                );
              })()}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري الاعتماد..." : "اعتماد الجرد والإقفال"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Transfer Between Safes Modal */}
      {modal?.kind === "TRANSFER" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">تحويل رصيد بين الخزائن</h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTransfer} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  من خزنة (المصدر) *
                </label>
                <select
                  value={fromSafeId}
                  onChange={(e) => setFromSafeId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                >
                  {operableActiveSafes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatEGP(s.currentBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  إلى خزنة (المستلمة) *
                </label>
                <select
                  value={toSafeId}
                  onChange={(e) => setToSafeId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                >
                  {activeSafes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatEGP(s.currentBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  نوع التحويل *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {TRANSFER_KINDS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setTransferKind(item.value)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        transferKind === item.value
                          ? "bg-[#0284c7] text-white border-[#0284c7]"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  {TRANSFER_KINDS.find((k) => k.value === transferKind)?.hint}
                </p>
              </div>

              {transferKind === "EXPENSE" && parentExpenseCategories.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    بند المصروف *
                  </label>
                  <select
                    value={transferExpenseCategoryId}
                    onChange={(e) => setTransferExpenseCategoryId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    {parentExpenseCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  المبلغ المحول (EGP) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="0.00"
                  dir="ltr"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  البيان / الملاحظات *
                </label>
                <input
                  type="text"
                  required
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="مثال: ترحيل إيراد اليوم للخزنة الرئيسية"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري التحويل..." : "تأكيد التحويل"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Add / Edit Liquidity Account Modal */}
      {(modal?.kind === "ADD_ACCOUNT" || modal?.kind === "EDIT_ACCOUNT") && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  {modal.kind === "EDIT_ACCOUNT"
                    ? "تعديل الحساب"
                    : "إضافة حساب جديد"}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  اربط خزنة أو أكثر في حساب واحد لمتابعة إجمالي السيولة المجمّع لحظياً
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveAccount}
              className="p-6 space-y-4 overflow-y-auto flex-1"
            >
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم الحساب *
                </label>
                <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden focus-within:border-[#0284c7] bg-white">
                  <span className="px-3.5 py-2.5 bg-slate-100 border-l border-slate-200 text-xs font-black text-slate-700 flex items-center shrink-0 select-none">
                    حساب
                  </span>
                  <input
                    type="text"
                    required
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="مثال: العيادات / المالك / البنوك والمحافظ"
                    className="w-full px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none bg-white"
                  />
                </div>
                {stripAccountPrefix(accountName) && (
                  <p className="text-[11px] text-[#0369a1] font-bold mt-1">
                    سيتم الحفظ باسم: {formatAccountName(accountName)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  وصف أو ملاحظات (اختياري)
                </label>
                <input
                  type="text"
                  value={accountDescription}
                  onChange={(e) => setAccountDescription(e.target.value)}
                  placeholder="مثال: يضم الخزنة الرئيسية + إنستاباي + فودافون كاش"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold text-slate-700">
                    اختر الخزائن المرتبطة ({accountSafeIds.length} من {safesList.length}) *
                  </label>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setAccountSafeIds(safesList.map((s) => s.id))}
                      className="text-[#0284c7] hover:underline cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setAccountSafeIds([])}
                      className="text-slate-500 hover:text-slate-700 hover:underline cursor-pointer"
                    >
                      إلغاء التحديد
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {safesList.map((safe) => {
                    const checked = accountSafeIds.includes(safe.id);
                    return (
                      <button
                        key={safe.id}
                        type="button"
                        onClick={() => toggleAccountSafeSelection(safe.id)}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-right transition cursor-pointer ${
                          checked ? "bg-[#f0f9ff]" : "bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition ${
                              checked
                                ? "bg-[#0284c7] border-[#0284c7] text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-800 truncate">
                                {safe.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                                {getSafeTypeLabel(safe.type)}
                              </span>
                              {!safe.isActive && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                                  غير نشطة
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span
                          className="text-xs font-mono font-bold text-slate-900 tabular-nums shrink-0"
                          dir="ltr"
                        >
                          {formatEGP(safe.currentBalance)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Calculated Liquidity Preview */}
              <div className="bg-[#f0f9ff] border border-[#bae6fd] px-4 py-3 rounded-xl flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-[#0369a1]">
                  إجمالي السيولة للحساب ({accountSafeIds.length} خزائن):
                </span>
                <span
                  className="text-base font-black text-slate-900 font-mono tabular-nums"
                  dir="ltr"
                >
                  {formatEGP(
                    accountSafeIds.reduce(
                      (sum, id) => sum + Number(safeById.get(id)?.currentBalance ?? 0),
                      0
                    )
                  )}
                </span>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <button
                    type="button"
                    dir="ltr"
                    role="switch"
                    aria-checked={accountActive}
                    onClick={() => setAccountActive((v) => !v)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      accountActive ? "bg-[#0284c7]" : "bg-slate-200"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        accountActive ? "translate-x-4.5" : "translate-x-1"
                      }`}
                    />
                  </button>
                  <span className="text-xs font-bold text-slate-700">حساب نشط</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                {modal.kind === "EDIT_ACCOUNT" ? (
                  confirmDeleteAccount ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDeleteAccount(modal.account)}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccount(false)}
                        className="px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف الحساب
                    </button>
                  )
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || accountSafeIds.length === 0}
                    className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                  >
                    {submitting
                      ? "جاري الحفظ..."
                      : modal.kind === "EDIT_ACCOUNT"
                        ? "حفظ التعديلات"
                        : "إنشاء الحساب"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
