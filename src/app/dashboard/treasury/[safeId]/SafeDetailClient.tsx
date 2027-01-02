'use client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  FileBarChart2,
  Filter,
  Lock,
  Pencil,
  Printer,
  ReceiptText,
  Search,
  Trash2,
  Vault,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { hasSafePermission } from "@/lib/permissions";
import {
  formatEGP,
  getSafeTxMeta,
  getSafeTypeLabel,
  getTransferKindLabel,
  normalizeSafeType,
  SAFE_TYPES,
  TRANSFER_KINDS,
  type SafeTypeCode,
  type TransferKind,
} from "@/lib/safes";
import { formatCompactTreasuryNote } from "@/lib/inventory-types";
import SafeBatchExpenseModal from "@/components/SafeBatchExpenseModal";

interface SafeRecord {
  id: string;
  name: string;
  type: string;
  currentBalance: number;
  isLinkedToAccounts: boolean;
  isActive: boolean;
  notes?: string | null;
  createdAt?: string;
}

interface SafeTransactionRow {
  id: string;
  safeId: string;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceId?: string | null;
  notes?: string | null;
  isRegistered?: boolean;
  registeredAt?: string | null;
  registeredByName?: string | null;
  createdAt: string;
  userName?: string | null;
}

interface SafeExpenseRow {
  id: string;
  voucherNo: string;
  amount: number;
  description?: string | null;
  expenseDate: string;
  createdAt: string;
  categoryName?: string | null;
}

interface SafePaymentRow {
  id: string;
  receiptNumber: string;
  amount: number;
  paidAt: string;
  invoiceNumber?: string | null;
  patientName?: string | null;
  paymentMethodName?: string | null;
}

interface SafeClosingRow {
  id: string;
  closingDate: string;
  expectedBalance: number;
  actualBalance: number;
  difference: number;
  isClosed: boolean;
  closedByName?: string | null;
}

interface ExpenseCategoryRow {
  id: string;
  name: string;
  parentId?: string | null;
}

type SafeModal =
  | null
  | "DEPOSIT"
  | "EXPENSE"
  | "TRANSFER"
  | "CLOSING"
  | "EDIT";

interface MoveTarget {
  kind: "TRANSACTION" | "PAYMENT";
  id: string;
  type: string;
  amount: number;
  notes: string;
  referenceId?: string | null;
  createdAt: string;
}

export default function SafeDetailClient({
  initialSafe,
  transactions = [],
  expenses = [],
  payments = [],
  closings = [],
  allSafes = [],
  expenseCategories = [],
}: {
  initialSafe: SafeRecord;
  transactions: SafeTransactionRow[];
  expenses: SafeExpenseRow[];
  payments: SafePaymentRow[];
  closings: SafeClosingRow[];
  allSafes: SafeRecord[];
  expenseCategories: ExpenseCategoryRow[];
}) {
  const router = useRouter();
  const { dbUser, loading: authLoading } = useAuth();
  const [safe, setSafe] = useState<SafeRecord>(initialSafe);
  useEffect(() => {
    setSafe(initialSafe);
  }, [initialSafe]);
  const [activeTab, setActiveTab] = useState<"LEDGER" | "EXPENSES" | "PAYMENTS" | "CLOSINGS">(
    "LEDGER"
  );
  const [modal, setModal] = useState<SafeModal>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Ledger filters
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<
    "ALL" | "IN" | "OUT" | "EXTERNAL_DEPOSIT" | "EXPENSE" | "TRANSFER"
  >("ALL");
  const [registrationFilter, setRegistrationFilter] = useState<
    "ALL" | "REGISTERED" | "UNREGISTERED"
  >("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Irreversible "تم التسجيل" local overlay & busy state
  const [registeredOverrides, setRegisteredOverrides] = useState<
    Record<string, { registeredAt: string; registeredByName: string }>
  >({});
  const [registeringTxId, setRegisteringTxId] = useState<string | null>(null);

  // Modal fields
  const [depositAmount, setDepositAmount] = useState("");
  const [depositSource, setDepositSource] = useState("");
  const [depositNotes, setDepositNotes] = useState("");

  const parentCategories = useMemo(
    () => expenseCategories.filter((c) => !c.parentId),
    [expenseCategories]
  );
  const [expCategoryId, setExpCategoryId] = useState(parentCategories[0]?.id || "");
  const [expAmount, setExpAmount] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expDescription, setExpDescription] = useState("");

  const canViewSafe = dbUser
    ? hasSafePermission(dbUser.role, dbUser.permissions, safe.id, "view")
    : false;
  const canOperateSafe = dbUser
    ? hasSafePermission(dbUser.role, dbUser.permissions, safe.id, "create") ||
      hasSafePermission(dbUser.role, dbUser.permissions, safe.id, "edit")
    : false;
  const canEditSafe = dbUser
    ? hasSafePermission(dbUser.role, dbUser.permissions, safe.id, "edit")
    : false;

  const otherActiveSafes = useMemo(
    () =>
      allSafes.filter(
        (s) =>
          s.id !== safe.id &&
          s.isActive &&
          (dbUser
            ? hasSafePermission(dbUser.role, dbUser.permissions, s.id, "view")
            : false)
      ),
    [allSafes, safe.id, dbUser]
  );
  const otherEditableSafes = useMemo(
    () =>
      allSafes.filter(
        (s) =>
          s.id !== safe.id &&
          s.isActive &&
          (dbUser
            ? dbUser.role === "SUPER_ADMIN" ||
              hasSafePermission(dbUser.role, dbUser.permissions, s.id, "edit")
            : false)
      ),
    [allSafes, safe.id, dbUser]
  );
  const [targetSafeId, setTargetSafeId] = useState(otherActiveSafes[0]?.id || "");
  const [transferKind, setTransferKind] = useState<TransferKind>("DEBT");
  const [transferExpenseCategoryId, setTransferExpenseCategoryId] = useState(
    parentCategories[0]?.id || ""
  );
  const [transferAmount, setTransferAmount] = useState("");
  const [transferNotes, setTransferNotes] = useState("");

  // Move single transaction / payment to another safe
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [moveDestSafeId, setMoveDestSafeId] = useState("");
  const [moveReason, setMoveReason] = useState("");
  const [moveSubmitting, setMoveSubmitting] = useState(false);
  const [moveError, setMoveError] = useState("");

  const [closingDate, setClosingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [actualBalance, setActualBalance] = useState("");

  // Edit safe fields
  const [editName, setEditName] = useState(safe.name);
  const [editType, setEditType] = useState<SafeTypeCode>(normalizeSafeType(safe.type));
  const [editLinked, setEditLinked] = useState(Boolean(safe.isLinkedToAccounts));
  const [editActive, setEditActive] = useState(Boolean(safe.isActive));
  const [editNotes, setEditNotes] = useState(safe.notes || "");

  // Delete expense confirmation
  const [deleteExpenseId, setDeleteExpenseId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Totals computed from transactions
  const stats = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let inCount = 0;
    let outCount = 0;

    for (const tx of transactions) {
      const meta = getSafeTxMeta(tx.type);
      const amt = Number(tx.amount ?? 0);
      if (meta.isInflow) {
        totalIn += amt;
        inCount += 1;
      } else {
        totalOut += amt;
        outCount += 1;
      }
    }

    return { totalIn, totalOut, inCount, outCount };
  }, [transactions]);

  const handleMarkRegistered = async (tx: SafeTransactionRow) => {
    const alreadyDone = Boolean(tx.isRegistered || registeredOverrides[tx.id]);
    if (alreadyDone || registeringTxId === tx.id) return;

    setRegisteringTxId(tx.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/finance/treasury-tx", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          transactionId: tx.id,
          safeId: safe.id,
          isRegistered: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.alreadyRegistered) {
          setRegisteredOverrides((prev) => ({
            ...prev,
            [tx.id]: {
              registeredAt: new Date().toISOString(),
              registeredByName: "",
            },
          }));
          router.refresh();
          return;
        }
        showFeedback("error", data?.error || "تعذر حفظ علامة تم التسجيل");
        return;
      }

      setRegisteredOverrides((prev) => ({
        ...prev,
        [tx.id]: {
          registeredAt:
            data?.transaction?.registeredAt || new Date().toISOString(),
          registeredByName: data?.transaction?.registeredByName || "",
        },
      }));
      showFeedback("success", "تم وضع علامة «تم التسجيل» بنجاح (نهائي)");
      router.refresh();
    } catch {
      showFeedback("error", "حدث خطأ أثناء الاتصال بالخادم");
    } finally {
      setRegisteringTxId(null);
    }
  };

  const openMoveTxModal = (tx: SafeTransactionRow) => {
    setMoveTarget({
      kind: "TRANSACTION",
      id: tx.id,
      type: tx.type,
      amount: Number(tx.amount || 0),
      notes: tx.notes || "",
      referenceId: tx.referenceId,
      createdAt: tx.createdAt,
    });
    setMoveDestSafeId(otherEditableSafes[0]?.id || "");
    setMoveReason("");
    setMoveError("");
  };

  const openMovePaymentModal = (pay: SafePaymentRow) => {
    const descParts = [
      pay.invoiceNumber ? `تحصيل فاتورة ${pay.invoiceNumber}` : "تحصيل فاتورة",
      pay.patientName ? `المريض: ${pay.patientName}` : "",
      pay.receiptNumber ? `إيصال: ${pay.receiptNumber}` : "",
    ].filter(Boolean);

    setMoveTarget({
      kind: "PAYMENT",
      id: pay.id,
      type: "INCOME",
      amount: Number(pay.amount || 0),
      notes: descParts.join(" — "),
      referenceId: pay.invoiceNumber || pay.receiptNumber,
      createdAt: pay.paidAt,
    });
    setMoveDestSafeId(otherEditableSafes[0]?.id || "");
    setMoveReason("تصحيح خزنة دفع خاطئة بالاستقبال");
    setMoveError("");
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget) return;
    if (!moveDestSafeId) {
      setMoveError("يرجى اختيار الخزنة المنقول إليها");
      return;
    }
    if (moveReason.trim().length < 2) {
      setMoveError("يرجى كتابة سبب نقل المعاملة");
      return;
    }

    setMoveSubmitting(true);
    setMoveError("");
    try {
      const authHeaders = await getAuthHeaders();
      const payload =
        moveTarget.kind === "PAYMENT"
          ? {
              paymentId: moveTarget.id,
              sourceSafeId: safe.id,
              targetSafeId: moveDestSafeId,
              reason: moveReason.trim(),
            }
          : {
              transactionId: moveTarget.id,
              sourceSafeId: safe.id,
              targetSafeId: moveDestSafeId,
              reason: moveReason.trim(),
            };

      const res = await fetch("/api/finance/treasury-tx/move", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "تعذر نقل المعاملة إلى الخزنة المختارة");
      }

      if (typeof data.sourceBalanceAfter === "number") {
        setSafe((prev) => ({ ...prev, currentBalance: data.sourceBalanceAfter }));
      }
      const targetName =
        data?.targetSafeName ||
        otherEditableSafes.find((s) => s.id === moveDestSafeId)?.name ||
        "الخزنة المختارة";
      setMoveTarget(null);
      setMoveReason("");
      router.refresh();
      showFeedback(
        "success",
        `تم نقل المعاملة (${formatEGP(moveTarget.amount)}) إلى «${targetName}» وتحديث أرصدة الخزنتين بنجاح`
      );
    } catch (err: any) {
      setMoveError(err?.message || "تعذر نقل المعاملة");
    } finally {
      setMoveSubmitting(false);
    }
  };

  const filteredTransactions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return transactions.filter((tx) => {
      const meta = getSafeTxMeta(tx.type);
      const isReg = Boolean(tx.isRegistered || registeredOverrides[tx.id]);
      if (registrationFilter === "REGISTERED" && !isReg) return false;
      if (registrationFilter === "UNREGISTERED" && isReg) return false;
      if (typeFilter === "IN" && !meta.isInflow) return false;
      if (typeFilter === "OUT" && meta.isInflow) return false;
      if (typeFilter === "EXTERNAL_DEPOSIT" && tx.type !== "EXTERNAL_DEPOSIT") return false;
      if (typeFilter === "EXPENSE" && tx.type !== "EXPENSE") return false;
      if (
        typeFilter === "TRANSFER" &&
        tx.type !== "TRANSFER_IN" &&
        tx.type !== "TRANSFER_OUT"
      ) {
        return false;
      }

      if (fromDate) {
        const txDay = new Date(tx.createdAt).toISOString().slice(0, 10);
        if (txDay < fromDate) return false;
      }
      if (toDate) {
        const txDay = new Date(tx.createdAt).toISOString().slice(0, 10);
        if (txDay > toDate) return false;
      }

      if (!q) return true;
      return (
        (tx.notes || "").toLowerCase().includes(q) ||
        (tx.referenceId || "").toLowerCase().includes(q) ||
        (tx.userName || "").toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q)
      );
    });
  }, [
    transactions,
    registeredOverrides,
    searchTerm,
    typeFilter,
    registrationFilter,
    fromDate,
    toDate,
  ]);

  const latestClosing = closings[0] || null;

  const todayStr = new Date().toISOString().slice(0, 10);
  const safeWhatsappSummary = useMemo(() => {
    const todayIn = transactions
      .filter(
        (t) => getSafeTxMeta(t.type).isInflow && String(t.createdAt).slice(0, 10) === todayStr
      )
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const todayOut = transactions
      .filter(
        (t) => !getSafeTxMeta(t.type).isInflow && String(t.createdAt).slice(0, 10) === todayStr
      )
      .reduce((s, t) => s + Number(t.amount || 0), 0);

    return `🏦 *تقرير الخزنة: ${safe.name}* (${getSafeTypeLabel(safe.type)})
📅 *التاريخ:* ${todayStr}
━━━━━━━━━━━━━━
⬇️ *إجمالي وارد اليوم:* ${formatEGP(todayIn)}
⬆️ *إجمالي صادر اليوم:* ${formatEGP(todayOut)}
📊 *صافي حركة اليوم:* ${formatEGP(todayIn - todayOut)}
💰 *الرصيد الحالي بالخزنة:* ${formatEGP(safe.currentBalance)}
🔗 *الربط بالحسابات:* ${safe.isLinkedToAccounts ? "مرتبطة بالحسابات" : "غير مرتبطة بالحسابات"}`;
  }, [safe, transactions, todayStr]);

  const handleToggleField = async (field: "isLinkedToAccounts" | "isActive") => {
    if (togglingKey === field) return;
    const nextValue = !safe[field];
    setTogglingKey(field);
    setSafe((prev) => ({ ...prev, [field]: nextValue }));

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/safes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ id: safe.id, [field]: nextValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تحديث حالة الخزنة");
      if (data.safe) setSafe(data.safe);
      router.refresh();
      showFeedback(
        "success",
        field === "isActive"
          ? nextValue
            ? "تم تفعيل الخزنة بنجاح"
            : "تم تعطيل الخزنة بنجاح"
          : nextValue
            ? "تم ربط الخزنة بالحسابات"
            : "تم فصل الخزنة عن الحسابات"
      );
    } catch (err: any) {
      setSafe((prev) => ({ ...prev, [field]: !nextValue }));
      showFeedback("error", err?.message || "تعذر حفظ التغيير");
    } finally {
      setTogglingKey(null);
    }
  };

  const openModal = (kind: SafeModal) => {
    setModalError("");
    if (kind === "DEPOSIT") {
      setDepositAmount("");
      setDepositSource("");
      setDepositNotes("");
    } else if (kind === "EXPENSE") {
      setExpCategoryId(parentCategories[0]?.id || "");
      setExpAmount("");
      setExpDate(new Date().toISOString().slice(0, 10));
      setExpDescription("");
    } else if (kind === "TRANSFER") {
      setTargetSafeId(otherActiveSafes[0]?.id || "");
      setTransferKind("DEBT");
      setTransferExpenseCategoryId(parentCategories[0]?.id || "");
      setTransferAmount("");
      setTransferNotes("");
    } else if (kind === "CLOSING") {
      setClosingDate(new Date().toISOString().slice(0, 10));
      setActualBalance(String(Number(safe.currentBalance ?? 0)));
    } else if (kind === "EDIT") {
      setEditName(safe.name);
      setEditType(normalizeSafeType(safe.type));
      setEditLinked(Boolean(safe.isLinkedToAccounts));
      setEditActive(Boolean(safe.isActive));
      setEditNotes(safe.notes || "");
    }
    setModal(kind);
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(depositAmount);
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
          safeId: safe.id,
          type: "EXTERNAL_DEPOSIT",
          amount: amt,
          source: depositSource.trim() || "إيداع خارجي",
          notes: depositNotes.trim() || "إيداع خارجي للخزنة",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تسجيل الإيداع الخارجي");

      if (typeof data.balanceAfter === "number") {
        setSafe((prev) => ({ ...prev, currentBalance: data.balanceAfter }));
      }
      setModal(null);
      router.refresh();
      showFeedback("success", `تم إضافة إيداع خارجي بمبلغ ${formatEGP(amt)} بنجاح`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر تنفيذ العملية");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
          safeId: safe.id,
          categoryId: expCategoryId,
          amount: amt,
          description: expDescription.trim(),
          expenseDate: expDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تسجيل المصروف");

      setSafe((prev) => ({
        ...prev,
        currentBalance: Math.round((Number(prev.currentBalance) - amt) * 100) / 100,
      }));
      setModal(null);
      router.refresh();
      showFeedback("success", `تم صرف ${formatEGP(amt)} وتسجيل سند المصروف بنجاح`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر تسجيل المصروف");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(transferAmount);
    if (!targetSafeId || !(amt > 0)) {
      setModalError("يرجى تحديد الخزنة المستلمة ومبلغ التحويل");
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
          safeId: safe.id,
          targetSafeId,
          type: "TRANSFER",
          transferKind,
          expenseCategoryId:
            transferKind === "EXPENSE" ? transferExpenseCategoryId : undefined,
          amount: amt,
          notes: transferNotes.trim() || "تحويل بين الخزائن",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تنفيذ التحويل");

      if (typeof data.fromAfter === "number") {
        setSafe((prev) => ({ ...prev, currentBalance: data.fromAfter }));
      }
      const kindLabel = getTransferKindLabel(transferKind);
      setModal(null);
      router.refresh();
      showFeedback(
        "success",
        transferKind === "EXPENSE"
          ? `تم تحويل ${formatEGP(amt)} (${kindLabel}) وتسجيله في المصروفات بنجاح`
          : `تم تحويل ${formatEGP(amt)} (${kindLabel}) بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "تعذر تنفيذ التحويل");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClosingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actualBalance === "" || Number(actualBalance) < 0) {
      setModalError("يرجى إدخال الجرد الفعلي");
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
          safeId: safe.id,
          closingDate,
          actualBalance: Number(actualBalance),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر اعتماد الجرد والإقفال");

      setModal(null);
      setActiveTab("CLOSINGS");
      router.refresh();
      showFeedback("success", `تم اعتماد جرد وإقفال الخزنة ليوم ${closingDate}`);
    } catch (err: any) {
      setModalError(err?.message || "تعذر تنفيذ الإقفال");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      setModalError("يرجى إدخال اسم الخزنة");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/finance/safes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: safe.id,
          name: editName.trim(),
          type: editType,
          isLinkedToAccounts: editLinked,
          isActive: editActive,
          notes: editNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ التعديلات");

      if (data.safe) setSafe(data.safe);
      setModal(null);
      router.refresh();
      showFeedback("success", "تم تحديث بيانات الخزنة بنجاح");
    } catch (err: any) {
      setModalError(err?.message || "تعذر حفظ التعديلات");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverseExpense = async (expenseId: string, amount: number) => {
    setSubmitting(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/finance/expenses?id=${encodeURIComponent(expenseId)}`, {
        method: "DELETE",
        headers: { ...authHeaders },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر إلغاء المصروف");

      setDeleteExpenseId(null);
      setSafe((prev) => ({
        ...prev,
        currentBalance: Math.round((Number(prev.currentBalance) + Number(amount)) * 100) / 100,
      }));
      router.refresh();
      showFeedback("success", "تم إلغاء سند المصروف ورد قيمته لرصيد الخزنة");
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر إلغاء سند المصروف");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySummary = () => {
    navigator.clipboard.writeText(safeWhatsappSummary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  if (authLoading) {
    return (
      <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <div className="text-xs font-bold text-slate-500">جاري التحقق من صلاحية الخزنة...</div>
      </div>
    );
  }

  if (dbUser && !canViewSafe) {
    return (
      <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] flex items-center justify-center" dir="rtl">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-md w-full text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900">
            ليس لديك صلاحية الوصول إلى هذه الخزنة
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            يمكن لمدير النظام منحك صلاحية عرض أو استخدام هذه الخزنة من شاشة المستخدمين والصلاحيات.
          </p>
          <Link
            href="/dashboard/treasury"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition"
          >
            العودة إلى قائمة الخزائن
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Safe Header & Contextual Breadcrumb */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <nav
              aria-label="مسار التنقل"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"
            >
              <Link href="/dashboard/treasury" className="hover:text-[#0284c7] transition-colors">
                الخزائن
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-slate-800">{safe.name}</span>
            </nav>

            <div className="flex flex-wrap items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                <Vault className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-black text-slate-900">{safe.name}</h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                  <span className="font-semibold text-slate-700">{getSafeTypeLabel(safe.type)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{safe.isLinkedToAccounts ? "مرتبطة بالحسابات" : "غير مرتبطة بالحسابات"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{safe.isActive ? "نشطة" : "غير نشطة"}</span>
                  {safe.notes && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{safe.notes}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* In-page safe action buttons */}
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link
              href={`/dashboard/reports/treasury?mode=safe&id=${encodeURIComponent(safe.id)}`}
              className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-black flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
            >
              <FileBarChart2 className="w-4 h-4" />
              تقرير الخزينة
            </Link>

            {canOperateSafe && (
              <>
                <button
                  type="button"
                  disabled={!safe.isActive}
                  onClick={() => openModal("DEPOSIT")}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-45 text-white px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Banknote className="w-4 h-4" />
                  إيداع خارجي
                </button>

                <button
                  type="button"
                  disabled={!safe.isActive}
                  onClick={() => openModal("EXPENSE")}
                  className="px-3.5 py-2 rounded-xl bg-[#f1f3f9] hover:bg-[#e5e9f5] disabled:opacity-45 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ReceiptText className="w-4 h-4 text-slate-600" />
                  تسجيل مصروف
                </button>

                {otherActiveSafes.length > 0 && (
                  <button
                    type="button"
                    disabled={!safe.isActive}
                    onClick={() => openModal("TRANSFER")}
                    className="px-3.5 py-2 rounded-xl bg-[#f1f3f9] hover:bg-[#e5e9f5] disabled:opacity-45 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ArrowLeftRight className="w-4 h-4 text-slate-600" />
                    تحويل لخزنة
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openModal("CLOSING")}
                  className="px-3.5 py-2 rounded-xl bg-[#f1f3f9] hover:bg-[#e5e9f5] text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Lock className="w-4 h-4 text-slate-600" />
                  جرد وإقفال
                </button>
              </>
            )}

            {canEditSafe && (
              <button
                type="button"
                onClick={() => openModal("EDIT")}
                title="تعديل إعدادات الخزنة"
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                aria-label="تعديل الخزنة"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              title="طباعة كشف الخزنة"
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              aria-label="طباعة كشف الخزنة"
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Live Switches Strip */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 print:hidden">
          {canEditSafe ? (
            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <button
                  type="button"
                  dir="ltr"
                  role="switch"
                  aria-checked={safe.isLinkedToAccounts}
                  disabled={togglingKey === "isLinkedToAccounts"}
                  onClick={() => handleToggleField("isLinkedToAccounts")}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    safe.isLinkedToAccounts ? "bg-[#0284c7]" : "bg-slate-200"
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      safe.isLinkedToAccounts ? "translate-x-5.5" : "translate-x-1"
                    }`}
                  />
                </button>
                <span className="text-xs font-bold text-slate-700">
                  {safe.isLinkedToAccounts ? "مرتبطة بالحسابات" : "غير مرتبطة بالحسابات"}
                </span>
              </label>

              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <button
                  type="button"
                  dir="ltr"
                  role="switch"
                  aria-checked={safe.isActive}
                  disabled={togglingKey === "isActive"}
                  onClick={() => handleToggleField("isActive")}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    safe.isActive ? "bg-[#0284c7]" : "bg-slate-200"
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      safe.isActive ? "translate-x-5.5" : "translate-x-1"
                    }`}
                  />
                </button>
                <span className="text-xs font-bold text-slate-700">
                  {safe.isActive ? "نشطة" : "غير نشطة"}
                </span>
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-500">
              <span>{safe.isLinkedToAccounts ? "مرتبطة بالحسابات" : "غير مرتبطة بالحسابات"}</span>
              <span aria-hidden="true">·</span>
              <span>{safe.isActive ? "نشطة" : "غير نشطة"}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0284c7] transition cursor-pointer"
          >
            {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSummary ? "تم نسخ ملخص الخزنة للواتساب" : "نسخ تقرير الخزنة اليومي"}
          </button>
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
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الرصيد الحالي بالخزنة</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-2 text-right" dir="ltr">
            {formatEGP(safe.currentBalance)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {transactions.length} حركة مسجلة في الكشف
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">إجمالي الوارد والإيداعات</span>
          <p className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-2 text-right" dir="ltr">
            +{formatEGP(stats.totalIn)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {stats.inCount} عملية إيداع وتحصيل
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">إجمالي الصادر والمصروفات</span>
          <p className="text-2xl font-black text-rose-700 font-mono tabular-nums mt-2 text-right" dir="ltr">
            -{formatEGP(stats.totalOut)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {stats.outCount} عملية صرف وتحويل
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">آخر جرد وإقفال</span>
          {latestClosing ? (
            <>
              <p className="text-xl font-black text-slate-900 font-mono tabular-nums mt-2">
                {new Date(latestClosing.closingDate).toISOString().slice(0, 10)}
              </p>
              <span
                className={`text-[11px] font-bold mt-1 block ${
                  Math.abs(Number(latestClosing.difference ?? 0)) < 0.01
                    ? "text-emerald-700"
                    : "text-rose-700"
                }`}
              >
                {Math.abs(Number(latestClosing.difference ?? 0)) < 0.01
                  ? "مطابق تماماً (0.00)"
                  : `فرق الجرد: ${Number(latestClosing.difference) > 0 ? "+" : ""}${formatEGP(latestClosing.difference)}`}
              </span>
            </>
          ) : (
            <>
              <p className="text-base font-bold text-slate-400 mt-2">لم يتم الإقفال بعد</p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                اضغط «جرد وإقفال» لتسجيل أول مطابقة
              </span>
            </>
          )}
        </div>
      </div>

      {/* View Selector Dropdown */}
      <div className="flex items-center print:hidden">
        <div className="relative min-w-[230px]">
          <Filter className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          <select
            aria-label="عرض سجل الخزنة"
            value={activeTab}
            onChange={(e) =>
              setActiveTab(
                e.target.value as "LEDGER" | "EXPENSES" | "PAYMENTS" | "CLOSINGS"
              )
            }
            className="w-full pr-9 pl-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-[#0284c7] cursor-pointer shadow-2xs"
          >
            <option value="LEDGER">كشف الحركات</option>
            <option value="EXPENSES">المصروفات</option>
            <option value="PAYMENTS">تحصيلات الفواتير</option>
            <option value="CLOSINGS">الجرد والإقفال</option>
          </select>
        </div>
      </div>

      {/* TAB 1: LEDGER (كشف الحركات) */}
      {activeTab === "LEDGER" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="بحث في البيان أو المرجع أو الموظف..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-1.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
              >
                <option value="ALL">كل الحركات</option>
                <option value="IN">الوارد فقط (+)</option>
                <option value="OUT">الصادر فقط (-)</option>
                <option value="EXTERNAL_DEPOSIT">إيداع خارجي</option>
                <option value="EXPENSE">مصروفات</option>
                <option value="TRANSFER">تحويلات بين الخزائن</option>
              </select>

              <select
                aria-label="تصفية حسب حالة التسجيل"
                value={registrationFilter}
                onChange={(e) => setRegistrationFilter(e.target.value as any)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
              >
                <option value="ALL">الكل (التسجيل)</option>
                <option value="REGISTERED">تم التسجيل فقط</option>
                <option value="UNREGISTERED">غير مسجل بعد</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs whitespace-nowrap">
              <span className="text-slate-500 font-semibold whitespace-nowrap">من:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs"
              />
              <span className="text-slate-500 font-semibold whitespace-nowrap">إلى:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs"
              />
              {(searchTerm ||
                typeFilter !== "ALL" ||
                registrationFilter !== "ALL" ||
                fromDate ||
                toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setTypeFilter("ALL");
                    setRegistrationFilter("ALL");
                    setFromDate("");
                    setToDate("");
                  }}
                  className="text-xs font-bold text-[#0284c7] hover:underline px-2 cursor-pointer whitespace-nowrap"
                >
                  إعادة ضبط
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-3.5 text-center whitespace-nowrap">تم التسجيل</th>
                  <th className="p-3.5 whitespace-nowrap">التاريخ والوقت</th>
                  <th className="p-3.5 whitespace-nowrap">نوع الحركة</th>
                  <th className="p-3.5 whitespace-nowrap">البيان / المرجع</th>
                  <th className="p-3.5 whitespace-nowrap">المسؤول</th>
                  <th className="p-3.5 whitespace-nowrap">الرصيد قبل</th>
                  <th className="p-3.5 whitespace-nowrap">المبلغ</th>
                  <th className="p-3.5 whitespace-nowrap">الرصيد بعد</th>
                  {canEditSafe && otherEditableSafes.length > 0 && (
                    <th className="p-3.5 text-center whitespace-nowrap print:hidden">نقل لخزنة</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEditSafe && otherEditableSafes.length > 0 ? 9 : 8}
                      className="p-10 text-center text-slate-400 font-bold whitespace-nowrap"
                    >
                      لا توجد حركات مالية مسجلة على هذه الخزنة حتى الآن
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => {
                    const meta = getSafeTxMeta(tx.type);
                    const override = registeredOverrides[tx.id];
                    const isRegistered = Boolean(tx.isRegistered || override);
                    const regAt = override?.registeredAt || tx.registeredAt;
                    const regBy =
                      override?.registeredByName || tx.registeredByName;
                    const isBusy = registeringTxId === tx.id;
                    const regTooltip = isRegistered
                      ? `تم التسجيل${regBy ? ` بواسطة ${regBy}` : ""}${
                          regAt
                            ? ` في ${new Date(regAt).toLocaleString("ar-EG")}`
                            : ""
                        } — لا يمكن إلغاء العلامة`
                      : canOperateSafe
                        ? "تحديد كـ «تم التسجيل» (نهائي ولا يمكن إلغاؤه بعد التحديد)"
                        : "لا تملك صلاحية تعديل حالة التسجيل لهذه الخزنة";

                    return (
                      <tr
                        key={tx.id}
                        className={`hover:bg-slate-50/70 ${
                          isRegistered ? "bg-emerald-50/25" : ""
                        }`}
                      >
                        <td className="p-3.5 text-center whitespace-nowrap">
                          <label
                            title={regTooltip}
                            className={`inline-flex items-center justify-center gap-1.5 select-none ${
                              isRegistered
                                ? "cursor-not-allowed text-emerald-700"
                                : !canOperateSafe
                                  ? "cursor-not-allowed opacity-60 text-slate-400"
                                  : isBusy
                                    ? "cursor-wait text-slate-400"
                                    : "cursor-pointer text-slate-600"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isRegistered}
                              disabled={isRegistered || isBusy || !canOperateSafe}
                              onChange={() => {
                                if (!isRegistered && canOperateSafe) {
                                  handleMarkRegistered(tx);
                                }
                              }}
                              aria-label={
                                isRegistered
                                  ? "تم التسجيل (مغلق)"
                                  : "وضع علامة تم التسجيل"
                              }
                              className={`w-4 h-4 rounded border-slate-300 ${
                                isRegistered || !canOperateSafe
                                  ? "accent-emerald-600 cursor-not-allowed"
                                  : "accent-[#0284c7] cursor-pointer"
                              }`}
                            />
                            {isRegistered && (
                              <Lock
                                className="w-3 h-3 text-emerald-600 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </label>
                        </td>
                        <td className="p-3.5 text-slate-500 font-mono tabular-nums whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString("ar-EG")}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-bold whitespace-nowrap ${
                              meta.isInflow ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {meta.isInflow ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                            )}
                            {meta.label}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-800 !whitespace-normal max-w-[360px]">
                          <div
                            title={tx.notes || undefined}
                            className="font-semibold !whitespace-normal leading-snug"
                          >
                            {formatCompactTreasuryNote(tx.notes)}
                          </div>
                          {tx.referenceId && (
                            <span className="text-[11px] text-slate-400 font-mono whitespace-nowrap">
                              مرجع: {tx.referenceId}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-600 whitespace-nowrap">{tx.userName || "النظام"}</td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-500 whitespace-nowrap" dir="ltr">
                          {formatEGP(tx.balanceBefore)}
                        </td>
                        <td
                          className={`p-3.5 font-mono tabular-nums font-black whitespace-nowrap ${
                            meta.isInflow ? "text-emerald-700" : "text-rose-700"
                          }`}
                          dir="ltr"
                        >
                          {meta.isInflow ? "+" : "-"}
                          {formatEGP(tx.amount)}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap" dir="ltr">
                          {formatEGP(tx.balanceAfter)}
                        </td>
                        {canEditSafe && otherEditableSafes.length > 0 && (
                          <td className="p-3.5 text-center whitespace-nowrap print:hidden">
                            {tx.type === "OPENING_BALANCE" ? (
                              <span className="text-[11px] text-slate-300">—</span>
                            ) : isRegistered && dbUser?.role !== "SUPER_ADMIN" ? (
                              <span
                                title="معاملة مؤكد تسجيلها — يمكن نقلها بصلاحية المدير العام فقط"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-400 text-[11px] font-bold cursor-not-allowed"
                              >
                                <Lock className="w-3 h-3" />
                                مقفلة
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openMoveTxModal(tx)}
                                title="نقل هذه المعاملة إلى خزنة أخرى وتصحيح الأرصدة"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                                نقل لخزنة
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: EXPENSES FROM THIS SAFE */}
      {activeTab === "EXPENSES" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black text-slate-900">سندات المصروفات من «{safe.name}»</h2>
              <p className="text-xs text-slate-500">
                إجمالي المصروفات المسجلة:{" "}
                <span className="font-mono font-bold text-rose-700 tabular-nums" dir="ltr">
                  {formatEGP(expenses.reduce((s, e) => s + Number(e.amount || 0), 0))}
                </span>
              </p>
            </div>
            <button
              type="button"
              disabled={!safe.isActive}
              onClick={() => openModal("EXPENSE")}
              className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-45 text-white px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer print:hidden"
            >
              <ReceiptText className="w-3.5 h-3.5" />
              مصروف جديد
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-3.5">رقم السند</th>
                  <th className="p-3.5">البند</th>
                  <th className="p-3.5">البيان</th>
                  <th className="p-3.5">التاريخ</th>
                  <th className="p-3.5">المبلغ</th>
                  <th className="p-3.5 print:hidden">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-400 font-bold">
                      لا توجد مصروفات مصروفة من هذه الخزنة بعد
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5 font-mono font-bold text-slate-700">{exp.voucherNo}</td>
                      <td className="p-3.5 font-semibold text-slate-800">
                        {exp.categoryName || "مصروف عام"}
                      </td>
                      <td className="p-3.5 text-slate-600">{exp.description || "—"}</td>
                      <td className="p-3.5 font-mono text-slate-500 tabular-nums">
                        {new Date(exp.expenseDate).toISOString().slice(0, 10)}
                      </td>
                      <td className="p-3.5 font-mono font-black text-rose-700 tabular-nums" dir="ltr">
                        -{formatEGP(exp.amount)}
                      </td>
                      <td className="p-3.5 print:hidden">
                        {deleteExpenseId === exp.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleReverseExpense(exp.id, exp.amount)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              تأكيد الإلغاء
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteExpenseId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                            >
                              تراجع
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteExpenseId(exp.id)}
                            className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            إلغاء ورد الرصيد
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: INVOICE PAYMENTS COLLECTED IN THIS SAFE */}
      {activeTab === "PAYMENTS" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h2 className="text-sm font-black text-slate-900">تحصيلات الفواتير الواردة إلى «{safe.name}»</h2>
            <p className="text-xs text-slate-500">
              إجمالي التحصيلات:{" "}
              <span className="font-mono font-bold text-emerald-700 tabular-nums" dir="ltr">
                {formatEGP(payments.reduce((s, p) => s + Number(p.amount || 0), 0))}
              </span>
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-3.5">رقم الإيصال</th>
                  <th className="p-3.5">رقم الفاتورة</th>
                  <th className="p-3.5">المريض</th>
                  <th className="p-3.5">طريقة الدفع</th>
                  <th className="p-3.5">تاريخ التحصيل</th>
                  <th className="p-3.5">المبلغ المحصل</th>
                  {canEditSafe && otherEditableSafes.length > 0 && (
                    <th className="p-3.5 text-center whitespace-nowrap print:hidden">نقل لخزنة</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEditSafe && otherEditableSafes.length > 0 ? 7 : 6}
                      className="p-10 text-center text-slate-400 font-bold"
                    >
                      لا توجد تحصيلات فواتير مسجلة على هذه الخزنة بعد
                    </td>
                  </tr>
                ) : (
                  payments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5 font-mono font-bold text-slate-700">{pay.receiptNumber}</td>
                      <td className="p-3.5 font-mono text-slate-600">{pay.invoiceNumber || "—"}</td>
                      <td className="p-3.5 font-semibold text-slate-800">{pay.patientName || "—"}</td>
                      <td className="p-3.5 text-slate-600">{pay.paymentMethodName || "—"}</td>
                      <td className="p-3.5 font-mono text-slate-500 tabular-nums">
                        {new Date(pay.paidAt).toLocaleString("ar-EG")}
                      </td>
                      <td className="p-3.5 font-mono font-black text-emerald-700 tabular-nums" dir="ltr">
                        +{formatEGP(pay.amount)}
                      </td>
                      {canEditSafe && otherEditableSafes.length > 0 && (
                        <td className="p-3.5 text-center whitespace-nowrap print:hidden">
                          <button
                            type="button"
                            onClick={() => openMovePaymentModal(pay)}
                            title="نقل تحصيل هذه الفاتورة إلى خزنة أخرى وتصحيح الأرصدة"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                            نقل لخزنة
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CLOSINGS & DAILY REPORT */}
      {activeTab === "CLOSINGS" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900">سجل الجرد والإقفال لـ «{safe.name}»</h2>
              <button
                type="button"
                onClick={() => openModal("CLOSING")}
                className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer print:hidden"
              >
                <Lock className="w-3.5 h-3.5" />
                جرد وإقفال جديد
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <tr>
                    <th className="p-3.5">تاريخ الإقفال</th>
                    <th className="p-3.5">الرصيد الدفتري</th>
                    <th className="p-3.5">الجرد الفعلي</th>
                    <th className="p-3.5">الفرق (عجز / زيادة)</th>
                    <th className="p-3.5">المسؤول عن الإقفال</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {closings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-10 text-center text-slate-400 font-bold">
                        لا توجد سجلات جرد وإقفال سابقة لهذه الخزنة
                      </td>
                    </tr>
                  ) : (
                    closings.map((c) => {
                      const diff = Number(c.difference ?? 0);
                      const matched = Math.abs(diff) < 0.01;
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="p-3.5 font-mono font-bold text-slate-800 tabular-nums">
                            {new Date(c.closingDate).toISOString().slice(0, 10)}
                          </td>
                          <td className="p-3.5 font-mono tabular-nums text-slate-600" dir="ltr">
                            {formatEGP(c.expectedBalance)}
                          </td>
                          <td className="p-3.5 font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                            {formatEGP(c.actualBalance)}
                          </td>
                          <td className="p-3.5">
                            {matched ? (
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                مطابق (0.00)
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 font-bold font-mono tabular-nums ${
                                  diff > 0 ? "text-sky-700" : "text-rose-700"
                                }`}
                                dir="ltr"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {diff > 0 ? `+${formatEGP(diff)}` : formatEGP(diff)}
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-slate-600">{c.closedByName || "—"}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* WhatsApp Summary Card for this safe */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3 max-w-xl print:hidden">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">ملخص الخزنة اليومي للواتساب</h3>
              <button
                type="button"
                onClick={handleCopySummary}
                className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSummary ? "تم النسخ" : "نسخ الملخص"}
              </button>
            </div>
            <pre className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-800">
              {safeWhatsappSummary}
            </pre>
          </div>
        </div>
      )}

      {/* ==================== MODALS ==================== */}

      {/* Deposit Modal */}
      {modal === "DEPOSIT" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">إيداع خارجي</h2>
                <p className="text-xs text-slate-500">{safe.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleDepositSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">المبلغ (EGP) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  dir="ltr"
                  placeholder="0.00"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">مصدر الإيداع</label>
                <input
                  type="text"
                  value={depositSource}
                  onChange={(e) => setDepositSource(e.target.value)}
                  placeholder="مثال: تمويل المالك / إيداع بنكي / تغذية عهدة"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">البيان *</label>
                <textarea
                  rows={2}
                  required
                  value={depositNotes}
                  onChange={(e) => setDepositNotes(e.target.value)}
                  placeholder="اكتب سبب وتفاصيل الإيداع..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري الحفظ..." : "تأكيد الإيداع"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Expenses Modal */}
      {modal === "EXPENSE" && (
        <SafeBatchExpenseModal
          safe={safe}
          categories={expenseCategories}
          onClose={() => setModal(null)}
          onSuccess={({ count, totalAmount }) => {
            setSafe((prev) => ({
              ...prev,
              currentBalance:
                Math.round((Number(prev.currentBalance) - totalAmount) * 100) /
                100,
            }));
            setModal(null);
            router.refresh();
            showFeedback(
              "success",
              count > 1
                ? `تم تسجيل ${count} مصروفات بإجمالي ${formatEGP(totalAmount)} من «${safe.name}» بنجاح`
                : `تم صرف ${formatEGP(totalAmount)} وتسجيل سند المصروف بنجاح`
            );
          }}
        />
      )}

      {/* Transfer Modal */}
      {modal === "TRANSFER" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">تحويل إلى خزنة أخرى</h2>
                <p className="text-xs text-slate-500">من: {safe.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleTransferSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">الخزنة المستلمة *</label>
                <select
                  value={targetSafeId}
                  onChange={(e) => setTargetSafeId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                >
                  {otherActiveSafes.map((s) => (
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

              {transferKind === "EXPENSE" && parentCategories.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    بند المصروف *
                  </label>
                  <select
                    value={transferExpenseCategoryId}
                    onChange={(e) => setTransferExpenseCategoryId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    {parentCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">المبلغ المحول (EGP) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  dir="ltr"
                  placeholder="0.00"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">البيان *</label>
                <input
                  type="text"
                  required
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="مثال: توريد للخزنة الرئيسية"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري التحويل..." : "تأكيد التحويل"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Closing Modal */}
      {modal === "CLOSING" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">جرد وإقفال الخزنة</h2>
                <p className="text-xs text-slate-500">{safe.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleClosingSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}
              <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">الرصيد الدفتري:</span>
                <span className="text-base font-black text-slate-900 font-mono tabular-nums" dir="ltr">
                  {formatEGP(safe.currentBalance)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">الجرد الفعلي *</label>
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
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">تاريخ الإقفال *</label>
                  <input
                    type="date"
                    required
                    value={closingDate}
                    onChange={(e) => setClosingDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>
              {actualBalance !== "" && Number.isFinite(Number(actualBalance)) && (() => {
                const diff =
                  Math.round((Number(actualBalance) - Number(safe.currentBalance ?? 0)) * 100) /
                  100;
                const matched = Math.abs(diff) < 0.01;
                return (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                      matched
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : diff > 0
                          ? "bg-sky-50 border-sky-200 text-sky-800"
                          : "bg-rose-50 border-rose-200 text-rose-800"
                    }`}
                  >
                    <span className="font-bold">
                      {matched ? "مطابق تماماً" : diff > 0 ? "زيادة بالجرد" : "عجز بالجرد"}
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
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري الاعتماد..." : "اعتماد الجرد والإقفال"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Safe Modal */}
      {modal === "EDIT" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">تعديل بيانات الخزنة</h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">اسم الخزنة *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">نوع الخزنة *</label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as SafeTypeCode)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                >
                  {SAFE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">ملاحظات</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editLinked}
                    onChange={(e) => setEditLinked(e.target.checked)}
                    className="rounded"
                  />
                  <span className="text-xs font-bold text-slate-700">مرتبطة بالحسابات</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="rounded"
                  />
                  <span className="text-xs font-bold text-slate-700">نشطة</span>
                </label>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري الحفظ..." : "حفظ التعديلات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move Single Transaction / Payment Modal */}
      {moveTarget && (() => {
        const txMeta = getSafeTxMeta(moveTarget.type);
        const absAmt = Math.abs(Number(moveTarget.amount || 0));
        const signedDelta = txMeta.isInflow ? absAmt : -absAmt;
        const destSafe = otherEditableSafes.find((s) => s.id === moveDestSafeId) || null;
        const nextSourceBal =
          Math.round((Number(safe.currentBalance ?? 0) - signedDelta) * 100) / 100;
        const nextDestBal = destSafe
          ? Math.round((Number(destSafe.currentBalance ?? 0) + signedDelta) * 100) / 100
          : null;

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    نقل معاملة إلى خزنة أخرى
                  </h2>
                  <p className="text-xs text-slate-500">
                    نقل الحركة من «{safe.name}» وتحديث أرصدة الخزنتين والسجلات المرتبطة تلقائياً
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoveTarget(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleMoveSubmit} className="p-6 space-y-4">
                {moveError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                    {moveError}
                  </div>
                )}

                {/* Transaction Summary */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 font-black ${
                        txMeta.isInflow ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {txMeta.isInflow ? (
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      )}
                      {txMeta.label}
                    </span>
                    <span
                      className={`font-mono font-black tabular-nums ${
                        txMeta.isInflow ? "text-emerald-700" : "text-rose-700"
                      }`}
                      dir="ltr"
                    >
                      {txMeta.isInflow ? "+" : "-"}
                      {formatEGP(absAmt)}
                    </span>
                  </div>
                  <p className="text-slate-700 font-semibold leading-snug">
                    {formatCompactTreasuryNote(moveTarget.notes)}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/60">
                    <span>
                      التاريخ:{" "}
                      <span className="font-mono">
                        {new Date(moveTarget.createdAt).toLocaleString("ar-EG")}
                      </span>
                    </span>
                    {moveTarget.referenceId && (
                      <span className="font-mono">مرجع: {moveTarget.referenceId}</span>
                    )}
                  </div>
                </div>

                {/* Target Safe Selector */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الخزنة الصحيحة المنقول إليها *
                  </label>
                  <select
                    required
                    value={moveDestSafeId}
                    onChange={(e) => setMoveDestSafeId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="">— اختر الخزنة المستهدفة —</option>
                    {otherEditableSafes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({getSafeTypeLabel(s.type)}) — الرصيد: {formatEGP(s.currentBalance)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Dual-Safe Impact Preview */}
                {destSafe && nextDestBal !== null && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
                      <div className="text-[11px] font-bold text-slate-500 truncate">
                        الخزنة الحالية: {safe.name}
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums text-[11px] text-slate-500">
                        <span>قبل:</span>
                        <span dir="ltr">{formatEGP(safe.currentBalance)}</span>
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums font-black text-slate-900">
                        <span>بعد:</span>
                        <span dir="ltr">{formatEGP(nextSourceBal)}</span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-sky-800 truncate">
                        الخزنة المستلمة: {destSafe.name}
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums text-[11px] text-slate-500">
                        <span>قبل:</span>
                        <span dir="ltr">{formatEGP(destSafe.currentBalance)}</span>
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums font-black text-sky-900">
                        <span>بعد:</span>
                        <span dir="ltr">{formatEGP(nextDestBal)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Reason Input */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    سبب نقل المعاملة (إلزامي للتوثيق) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={300}
                    value={moveReason}
                    onChange={(e) => setMoveReason(e.target.value)}
                    placeholder="مثال: تصحيح خزنة دفع خاطئة بالاستقبال"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "تصحيح خزنة دفع خاطئة بالاستقبال",
                      "تحويل المعاملة لخزنة الدفع الفعلية",
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMoveReason(preset)}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMoveTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={moveSubmitting || !moveDestSafeId}
                    className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-black cursor-pointer flex items-center gap-1.5"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    {moveSubmitting ? "جاري النقل..." : "تأكيد نقل المعاملة"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
