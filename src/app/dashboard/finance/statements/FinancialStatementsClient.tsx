'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Package,
  PlusCircle,
  Printer,
} from 'lucide-react';
import { formatEGP, isStoreSafe } from '@/lib/safes';
import { calculateStraightLineDepreciation } from '@/lib/finance-utils';
import { isStoreSupplyTransferExpense } from '@/lib/inventory-types';
import { getAuthHeaders } from '@/lib/firebase';

export interface StatementSafe {
  id: string;
  name: string;
  type: string;
  currentBalance: number;
  isLinkedToAccounts: boolean;
  isActive: boolean;
}

export interface StatementInvoice {
  id: string;
  totalAmount: number;
  paidAmount: number;
  status: string;
  date: string;
}

export interface StatementExpense {
  id: string;
  categoryName: string;
  safeId: string | null;
  amount: number;
  description: string;
  date: string;
}

export interface StatementRefund {
  id: string;
  safeId: string;
  amount: number;
  reason: string;
  date: string;
}

export interface StatementPayment {
  id: string;
  safeId: string;
  paymentMethodName: string;
  amount: number;
  date: string;
}

export interface StatementSafeTx {
  id: string;
  safeId: string;
  type: string;
  amount: number;
  referenceId: string | null;
  notes: string;
  date: string;
}

export interface StatementFixedAsset {
  id: string;
  name: string;
  purchaseCost: number;
  salvageValue: number;
  usefulLifeYears: number;
  purchaseDate: string;
  status: string;
}

export interface StatementDoctorLedger {
  id: string;
  type: string;
  amount: number;
  date: string;
}

export interface StatementDoctorDisbursement {
  id: string;
  voucherNumber: string;
  totalBilling: number;
  baseCost: number;
  doctorShareAmount: number;
  clinicShareAmount: number;
  date: string;
}

export interface StatementInventoryMovement {
  id: string;
  movementType: string;
  quantityDelta: number;
  unitCost: number;
  date: string;
}

type PeriodMode = 'DAILY' | 'MONTHLY' | 'YEARLY';
type UnitScope = 'CLINICS' | 'STORE' | 'CONSOLIDATED';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateYMD(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatStatementAmount(
  value: number,
  options?: { forceNegativeSign?: boolean }
): string {
  const safe = round2(value);
  const absFormatted = formatEGP(Math.abs(safe));
  if (safe < 0 || options?.forceNegativeSign) {
    return `${absFormatted}-`;
  }
  return absFormatted;
}

function MoneyValue({
  value,
  forceNegativeSign,
  className = '',
}: {
  value: number;
  forceNegativeSign?: boolean;
  className?: string;
}) {
  return (
    <span dir="ltr" className={`font-mono tabular-nums inline-block ${className}`}>
      {formatStatementAmount(value, { forceNegativeSign })}
    </span>
  );
}

function isDoctorPayoutType(type: string): boolean {
  const tp = type.toUpperCase();
  return (
    tp.includes('PAY') ||
    tp.includes('SETTLE') ||
    tp.includes('WITHDRAW') ||
    tp === 'DEBIT'
  );
}

function isDoctorDeductionType(type: string): boolean {
  const tp = type.toUpperCase();
  return tp.includes('DEDUCT') || tp.includes('REFUND') || tp.includes('REVERSAL');
}

function computeUnpaidDoctorBalance(ledgers: StatementDoctorLedger[]): number {
  let earnings = 0;
  let deductions = 0;
  let paid = 0;
  for (const row of ledgers) {
    const amt = Math.abs(row.amount || 0);
    if (isDoctorPayoutType(row.type)) {
      paid += amt;
    } else if (isDoctorDeductionType(row.type)) {
      deductions += amt;
    } else {
      earnings += amt;
    }
  }
  return round2(Math.max(0, earnings - deductions - paid));
}

function isSupplierCashTx(notes: string): boolean {
  return (
    notes.startsWith('سداد مستحقات مورد:') ||
    notes.startsWith('[مشتريات مخزن]') ||
    notes.startsWith('[مرتجع مخزن]')
  );
}

export default function FinancialStatementsClient({
  safes = [],
  invoices = [],
  expenses = [],
  refunds = [],
  payments = [],
  safeTransactions = [],
  fixedAssets = [],
  doctorLedgers = [],
  inventoryStockValue = 0,
  supplierPayablesTotal = 0,
  doctorDisbursements = [],
  inventoryMovements = [],
}: {
  safes: StatementSafe[];
  invoices: StatementInvoice[];
  expenses: StatementExpense[];
  refunds: StatementRefund[];
  payments: StatementPayment[];
  safeTransactions: StatementSafeTx[];
  fixedAssets: StatementFixedAsset[];
  doctorLedgers: StatementDoctorLedger[];
  inventoryStockValue: number;
  supplierPayablesTotal: number;
  doctorDisbursements: StatementDoctorDisbursement[];
  inventoryMovements: StatementInventoryMovement[];
}) {
  const router = useRouter();
  const [unitScope, setUnitScope] = useState<UnitScope>('CLINICS');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTHLY');
  const [cursorDate, setCursorDate] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [creatingStoreSafe, setCreatingStoreSafe] = useState(false);
  const [storeSafeNotice, setStoreSafeNotice] = useState<string | null>(null);

  const stepPeriod = (delta: number) => {
    setCursorDate((prev) => {
      const next = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate());
      if (periodMode === 'DAILY') {
        next.setDate(next.getDate() + delta);
      } else if (periodMode === 'MONTHLY') {
        next.setDate(1);
        next.setMonth(next.getMonth() + delta);
      } else {
        next.setFullYear(next.getFullYear() + delta);
      }
      return next;
    });
  };

  const { periodStart, periodEnd, periodLabel } = useMemo(() => {
    const y = cursorDate.getFullYear();
    const m = cursorDate.getMonth();
    const d = cursorDate.getDate();

    if (periodMode === 'DAILY') {
      const dayStr = formatDateYMD(cursorDate);
      return {
        periodStart: dayStr,
        periodEnd: dayStr,
        periodLabel: `${d} ${ARABIC_MONTHS[m]} ${y}`,
      };
    }

    if (periodMode === 'YEARLY') {
      return {
        periodStart: `${y}-01-01`,
        periodEnd: `${y}-12-31`,
        periodLabel: `${y}`,
      };
    }

    const lastDay = new Date(y, m + 1, 0).getDate();
    return {
      periodStart: `${y}-${pad2(m + 1)}-01`,
      periodEnd: `${y}-${pad2(m + 1)}-${pad2(lastDay)}`,
      periodLabel: `${ARABIC_MONTHS[m]} ${y}`,
    };
  }, [cursorDate, periodMode]);

  const safeMap = useMemo(() => {
    const map = new Map<string, StatementSafe>();
    for (const s of safes) {
      map.set(s.id, s);
    }
    return map;
  }, [safes]);

  const activeStoreSafes = useMemo(
    () => safes.filter((s) => s.isActive && isStoreSafe(s)),
    [safes]
  );

  const activeClinicSafes = useMemo(
    () => safes.filter((s) => s.isActive && s.isLinkedToAccounts && !isStoreSafe(s)),
    [safes]
  );

  const isClinicSafeId = (safeId: string | null | undefined) => {
    if (!safeId) return true;
    const safe = safeMap.get(safeId);
    if (!safe) return true;
    return safe.isLinkedToAccounts && !isStoreSafe(safe);
  };

  const isStoreSafeId = (safeId: string | null | undefined) => {
    if (!safeId) return false;
    const safe = safeMap.get(safeId);
    if (!safe) return false;
    return isStoreSafe(safe);
  };

  const handleCreateStoreSafe = async () => {
    setCreatingStoreSafe(true);
    setStoreSafeNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/safes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          name: 'خزينة المخزن',
          type: 'STORE',
          initialBalance: 0,
          isLinkedToAccounts: true,
          isActive: true,
          notes: 'خزينة مستقلة خاصة بحسابات ومشتريات وتوريدات المخزن',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStoreSafeNotice(data?.error || 'تعذر إنشاء خزينة المخزن');
        return;
      }
      setStoreSafeNotice('تم إنشاء «خزينة المخزن» المستقلة بنجاح');
      router.refresh();
    } catch {
      setStoreSafeNotice('حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setCreatingStoreSafe(false);
    }
  };

  // Map transfer counterparts by referenceId to identify owner financing & inter-unit transfers
  const transferPairs = useMemo(() => {
    const byRef = new Map<
      string,
      { outSafe?: StatementSafe; inSafe?: StatementSafe }
    >();
    for (const tx of safeTransactions) {
      if (!tx.referenceId) continue;
      if (tx.type !== 'TRANSFER_OUT' && tx.type !== 'TRANSFER_IN') continue;
      const entry = byRef.get(tx.referenceId) || {};
      const safe = safeMap.get(tx.safeId);
      if (tx.type === 'TRANSFER_OUT') entry.outSafe = safe;
      if (tx.type === 'TRANSFER_IN') entry.inSafe = safe;
      byRef.set(tx.referenceId, entry);
    }
    return byRef;
  }, [safeTransactions, safeMap]);

  const classifyOwnerFinancingTx = (
    tx: StatementSafeTx,
    matcher: (safeId: string | null | undefined) => boolean
  ): number => {
    if (!matcher(tx.safeId)) return 0;

    if (tx.type === 'EXTERNAL_DEPOSIT' || tx.type === 'DEPOSIT') {
      return Math.abs(tx.amount);
    }

    if (tx.type === 'TRANSFER_IN' && tx.referenceId) {
      const pair = transferPairs.get(tx.referenceId);
      const fromOwnerOrUnlinked =
        pair?.outSafe?.type === 'OWNER' ||
        (pair?.outSafe &&
          !pair.outSafe.isLinkedToAccounts &&
          !isStoreSafe(pair.outSafe) &&
          tx.referenceId.startsWith('TRF-DEBT'));
      if (fromOwnerOrUnlinked) {
        return Math.abs(tx.amount);
      }
    }

    if (tx.type === 'TRANSFER_OUT' && tx.referenceId) {
      const pair = transferPairs.get(tx.referenceId);
      const toOwnerOrDebtUnlinked =
        pair?.inSafe?.type === 'OWNER' ||
        (pair?.inSafe &&
          !pair.inSafe.isLinkedToAccounts &&
          !isStoreSafe(pair.inSafe) &&
          tx.referenceId.startsWith('TRF-DEBT'));
      if (toOwnerOrDebtUnlinked) {
        return -Math.abs(tx.amount);
      }
    }

    return 0;
  };

  // Inter-unit cash transfers: positive means Clinic -> Store, negative means Store -> Clinic
  const computeNetClinicToStoreCashTransfers = (txs: StatementSafeTx[]): number => {
    let net = 0;
    for (const tx of txs) {
      if (!tx.referenceId) continue;
      const pair = transferPairs.get(tx.referenceId);
      if (!pair?.outSafe || !pair?.inSafe) continue;
      if (
        tx.type === 'TRANSFER_OUT' &&
        isClinicSafeId(pair.outSafe.id) &&
        isStoreSafe(pair.inSafe)
      ) {
        net += Math.abs(tx.amount);
      } else if (
        tx.type === 'TRANSFER_OUT' &&
        isStoreSafe(pair.outSafe) &&
        isClinicSafeId(pair.inSafe.id)
      ) {
        net -= Math.abs(tx.amount);
      }
    }
    return round2(net);
  };

  const inPeriod = (dateStr: string) =>
    Boolean(dateStr) && dateStr >= periodStart && dateStr <= periodEnd;

  // Summarize Store <-> Clinics supply metrics for both Period and All-Time
  const supplyMetrics = useMemo(() => {
    const summarize = (filterByPeriod: boolean) => {
      const disbs = filterByPeriod
        ? doctorDisbursements.filter((d) => inPeriod(d.date))
        : doctorDisbursements;
      const movs = filterByPeriod
        ? inventoryMovements.filter((m) => inPeriod(m.date))
        : inventoryMovements;

      const doctorShareBilling = round2(
        disbs.reduce((s, d) => s + Math.max(0, d.doctorShareAmount), 0)
      );
      const clinicShareBilling = round2(
        disbs.reduce((s, d) => s + Math.max(0, d.clinicShareAmount), 0)
      );
      const docDisbTotalBilling = round2(
        disbs.reduce((s, d) => s + Math.max(0, d.totalBilling), 0)
      );
      const docDisbBaseCost = round2(
        disbs.reduce((s, d) => s + Math.max(0, d.baseCost), 0)
      );

      let custodyNet = 0;
      let stockAdjustLoss = 0;
      for (const m of movs) {
        const val = -(m.quantityDelta * m.unitCost);
        if (m.movementType === 'CUSTODY_OUT' || m.movementType === 'CUSTODY_RETURN') {
          custodyNet += val;
        } else if (
          m.movementType === 'STOCKTAKE_ADJUST' ||
          m.movementType === 'MANUAL_OUT'
        ) {
          stockAdjustLoss += val;
        }
      }
      const custodySupplyValue = round2(Math.max(0, custodyNet));
      const adjustmentLoss = round2(stockAdjustLoss);

      const totalInternalSupplyBilling = round2(
        docDisbTotalBilling + custodySupplyValue
      );
      const totalCogs = round2(docDisbBaseCost + custodySupplyValue);

      return {
        doctorShareBilling,
        clinicShareBilling,
        custodySupplyValue,
        totalClinicSideBilling: round2(clinicShareBilling + custodySupplyValue),
        totalInternalSupplyBilling,
        totalCogs,
        adjustmentLoss,
      };
    };

    const period = summarize(true);
    const allTime = summarize(false);
    const periodTransfersClinicToStore = computeNetClinicToStoreCashTransfers(
      safeTransactions.filter((t) => inPeriod(t.date))
    );
    const allTimeTransfersClinicToStore =
      computeNetClinicToStoreCashTransfers(safeTransactions);

    // Positive = Clinics owe Store (جاري المخزن)
    const interUnitDueToStore = round2(
      allTime.totalInternalSupplyBilling - allTimeTransfersClinicToStore
    );

    return {
      period,
      allTime,
      periodTransfersClinicToStore,
      allTimeTransfersClinicToStore,
      interUnitDueToStore,
    };
  }, [
    doctorDisbursements,
    inventoryMovements,
    safeTransactions,
    periodStart,
    periodEnd,
    transferPairs,
  ]);

  // =========================================================================
  // 1. CLINICS FINANCIAL STATEMENTS (العيادات - مستقلة عن المخزن)
  // =========================================================================
  const clinicsData = useMemo(() => {
    const periodPayments = payments.filter(
      (p) => inPeriod(p.date) && isClinicSafeId(p.safeId)
    );
    const periodRefunds = refunds.filter(
      (r) => inPeriod(r.date) && isClinicSafeId(r.safeId)
    );
    const periodExpenses = expenses.filter(
      (e) =>
        inPeriod(e.date) &&
        isClinicSafeId(e.safeId) &&
        !isStoreSupplyTransferExpense(e.description, e.categoryName)
    );
    const periodSafeTx = safeTransactions.filter(
      (t) => inPeriod(t.date) && isClinicSafeId(t.safeId)
    );

    const revenueMap = new Map<string, number>();
    for (const p of periodPayments) {
      const methodLabel = (p.paymentMethodName || 'نقداً').trim();
      const lineLabel = methodLabel.startsWith('إيرادات')
        ? methodLabel
        : `إيرادات - ${methodLabel}`;
      revenueMap.set(lineLabel, round2((revenueMap.get(lineLabel) || 0) + p.amount));
    }

    let standaloneIncome = 0;
    let standaloneExpenses = 0;
    let clinicSupplierCashOut = 0;
    for (const tx of periodSafeTx) {
      if (tx.type === 'INCOME') {
        const isInvoiceReceipt =
          tx.notes.startsWith('تحصيل فاتورة') ||
          tx.notes.startsWith('تحصيل متبقي') ||
          tx.notes.startsWith('[إلغاء مصروف') ||
          isSupplierCashTx(tx.notes);
        if (!isInvoiceReceipt) {
          standaloneIncome += Math.abs(tx.amount);
        }
      } else if (tx.type === 'EXPENSE') {
        if (isSupplierCashTx(tx.notes)) {
          clinicSupplierCashOut += Math.abs(tx.amount);
        } else {
          const isVoucherExpense = tx.notes.startsWith('[مصروف:');
          if (!isVoucherExpense) {
            standaloneExpenses += Math.abs(tx.amount);
          }
        }
      }
    }

    if (standaloneIncome > 0) {
      revenueMap.set(
        'إيرادات - أخرى',
        round2((revenueMap.get('إيرادات - أخرى') || 0) + standaloneIncome)
      );
    }

    const revenueLines = Array.from(revenueMap.entries())
      .map(([label, amount]) => ({ label, amount: round2(amount) }))
      .filter((r) => r.amount !== 0)
      .sort((a, b) => b.amount - a.amount);

    const totalRefunds = round2(
      periodRefunds.reduce((acc, r) => acc + Math.abs(r.amount), 0)
    );
    const grossRevenue = round2(revenueLines.reduce((acc, r) => acc + r.amount, 0));
    const totalRevenue = round2(grossRevenue - totalRefunds);

    const expenseMap = new Map<string, number>();
    for (const e of periodExpenses) {
      const cat = (e.categoryName || 'أخرى').trim();
      expenseMap.set(cat, round2((expenseMap.get(cat) || 0) + Math.abs(e.amount)));
    }
    if (standaloneExpenses > 0) {
      expenseMap.set(
        'أخرى',
        round2((expenseMap.get('أخرى') || 0) + standaloneExpenses)
      );
    }

    const expenseLines = Array.from(expenseMap.entries())
      .map(([label, amount]) => ({ label, amount: round2(amount) }))
      .filter((e) => e.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const operatingExpensesTotal = round2(
      expenseLines.reduce((acc, e) => acc + e.amount, 0)
    );
    const internalSupplyTotal = supplyMetrics.period.totalInternalSupplyBilling;
    const totalExpenses = round2(operatingExpensesTotal + internalSupplyTotal);

    // Depreciation
    const periodEndDt = new Date(`${periodEnd}T23:59:59`);
    const periodDepreciation = round2(
      fixedAssets.reduce((acc, asset) => {
        if (asset.status === 'DISPOSED') return acc;
        if (asset.purchaseDate && asset.purchaseDate > periodEnd) return acc;

        const dep = calculateStraightLineDepreciation({
          ...asset,
          asOfDate: periodEndDt,
        });
        if (dep.depreciableAmount <= 0) return acc;
        if (dep.accumulatedDepreciation >= dep.depreciableAmount) {
          const purchaseDt = new Date(asset.purchaseDate);
          const endLifeDt = new Date(purchaseDt);
          endLifeDt.setFullYear(
            endLifeDt.getFullYear() + Math.max(1, asset.usefulLifeYears)
          );
          if (endLifeDt < new Date(`${periodStart}T00:00:00`)) {
            return acc;
          }
        }

        if (periodMode === 'DAILY') return acc + dep.monthlyDepreciation / 30;
        if (periodMode === 'MONTHLY') return acc + dep.monthlyDepreciation;
        const purchaseDt = new Date(asset.purchaseDate);
        const periodStartDt = new Date(`${periodStart}T00:00:00`);
        const effectiveStart =
          !Number.isNaN(purchaseDt.getTime()) && purchaseDt > periodStartDt
            ? purchaseDt
            : periodStartDt;
        const monthsInYear = Math.min(
          12,
          Math.max(
            0,
            (periodEndDt.getFullYear() - effectiveStart.getFullYear()) * 12 +
              (periodEndDt.getMonth() - effectiveStart.getMonth()) +
              1
          )
        );
        return acc + dep.monthlyDepreciation * monthsInYear;
      }, 0)
    );

    const periodLedgers = doctorLedgers.filter((l) => inPeriod(l.date));
    const unpaidDoctorPeriod = computeUnpaidDoctorBalance(periodLedgers);

    const netProfit = round2(
      totalRevenue - totalExpenses - periodDepreciation - unpaidDoctorPeriod
    );

    // Cash Flow (Clinics)
    const periodPaymentsTotal = periodPayments.reduce((acc, p) => acc + p.amount, 0);
    const periodExpensesTotal = periodExpenses.reduce(
      (acc, e) => acc + Math.abs(e.amount),
      0
    );
    const operatingCashFlow = round2(
      periodPaymentsTotal +
        standaloneIncome -
        periodExpensesTotal -
        totalRefunds -
        standaloneExpenses -
        clinicSupplierCashOut -
        supplyMetrics.periodTransfersClinicToStore
    );

    const periodAssetPurchases = fixedAssets
      .filter((a) => inPeriod(a.purchaseDate))
      .reduce((acc, a) => acc + Math.abs(a.purchaseCost), 0);
    const investingCashFlow = round2(-periodAssetPurchases);

    const financingCashFlow = round2(
      safeTransactions
        .filter((t) => inPeriod(t.date))
        .reduce((acc, tx) => acc + classifyOwnerFinancingTx(tx, isClinicSafeId), 0)
    );

    const netCashFlow = round2(
      operatingCashFlow + investingCashFlow + financingCashFlow
    );

    // Balance Sheet (Clinics)
    const cashInSafes = round2(
      activeClinicSafes.reduce((acc, s) => acc + s.currentBalance, 0)
    );
    const patientReceivables = round2(
      invoices
        .filter((i) => {
          const st = (i.status || '').toUpperCase();
          return st !== 'CANCELLED' && st !== 'REFUNDED';
        })
        .reduce((acc, i) => acc + Math.max(0, i.totalAmount - i.paidAmount), 0)
    );
    const netFixedAssets = round2(
      fixedAssets
        .filter((a) => a.status !== 'DISPOSED')
        .reduce((acc, a) => {
          const dep = calculateStraightLineDepreciation(a);
          return acc + dep.netBookValue;
        }, 0)
    );

    const storePrepaidCredit =
      supplyMetrics.interUnitDueToStore < 0
        ? round2(Math.abs(supplyMetrics.interUnitDueToStore))
        : 0;
    const dueToStoreLiability =
      supplyMetrics.interUnitDueToStore > 0
        ? round2(supplyMetrics.interUnitDueToStore)
        : 0;

    const totalAssets = round2(
      cashInSafes + patientReceivables + netFixedAssets + storePrepaidCredit
    );

    const unpaidOwnerLoans = round2(
      Math.max(
        0,
        safeTransactions.reduce(
          (acc, tx) => acc + classifyOwnerFinancingTx(tx, isClinicSafeId),
          0
        )
      )
    );
    const unpaidDoctorAllTime = computeUnpaidDoctorBalance(doctorLedgers);

    const equity = round2(
      totalAssets - unpaidOwnerLoans - unpaidDoctorAllTime - dueToStoreLiability
    );

    return {
      incomeStatement: {
        revenueLines,
        totalRefunds,
        totalRevenue,
        expenseLines,
        operatingExpensesTotal,
        clinicShareSupplies: supplyMetrics.period.totalClinicSideBilling,
        doctorShareSuppliesSettlement: supplyMetrics.period.doctorShareBilling,
        totalExpenses,
        periodDepreciation,
        unpaidDoctorPeriod,
        netProfit,
      },
      cashFlow: {
        operatingCashFlow,
        investingCashFlow,
        financingCashFlow,
        netCashFlow,
      },
      balanceSheet: {
        safes: activeClinicSafes,
        cashInSafes,
        patientReceivables,
        netFixedAssets,
        storePrepaidCredit,
        totalAssets,
        unpaidOwnerLoans,
        unpaidDoctorAllTime,
        dueToStoreLiability,
        equity,
      },
    };
  }, [
    payments,
    refunds,
    expenses,
    safeTransactions,
    fixedAssets,
    doctorLedgers,
    invoices,
    activeClinicSafes,
    supplyMetrics,
    periodStart,
    periodEnd,
    periodMode,
    safeMap,
    transferPairs,
  ]);

  // =========================================================================
  // 2. STORE FINANCIAL STATEMENTS (المخزن - وحدة مالية مستقلة)
  // =========================================================================
  const storeData = useMemo(() => {
    const periodStoreExpenses = expenses.filter(
      (e) =>
        inPeriod(e.date) &&
        isStoreSafeId(e.safeId) &&
        !isStoreSupplyTransferExpense(e.description, e.categoryName)
    );
    const periodStoreSafeTx = safeTransactions.filter(
      (t) => inPeriod(t.date) && isStoreSafeId(t.safeId)
    );

    let externalStoreRevenue = 0;
    let storeStandaloneOpex = 0;
    let storeSupplierCashPaid = 0;
    let storeSupplierRefunds = 0;

    for (const tx of periodStoreSafeTx) {
      if (tx.type === 'INCOME') {
        if (tx.notes.startsWith('[مرتجع مخزن]')) {
          storeSupplierRefunds += Math.abs(tx.amount);
        } else if (!tx.notes.startsWith('[إلغاء مصروف')) {
          externalStoreRevenue += Math.abs(tx.amount);
        }
      } else if (tx.type === 'EXPENSE') {
        if (isSupplierCashTx(tx.notes)) {
          storeSupplierCashPaid += Math.abs(tx.amount);
        } else if (!tx.notes.startsWith('[مصروف:')) {
          storeStandaloneOpex += Math.abs(tx.amount);
        }
      }
    }

    const doctorSupplyRevenue = supplyMetrics.period.doctorShareBilling;
    const clinicSupplyRevenue = supplyMetrics.period.totalClinicSideBilling;
    const totalRevenue = round2(
      doctorSupplyRevenue + clinicSupplyRevenue + externalStoreRevenue
    );

    const cogs = supplyMetrics.period.totalCogs;
    const adjustmentLoss = supplyMetrics.period.adjustmentLoss;

    const storeExpenseMap = new Map<string, number>();
    for (const e of periodStoreExpenses) {
      const cat = (e.categoryName || 'مصروفات مخزن').trim();
      storeExpenseMap.set(
        cat,
        round2((storeExpenseMap.get(cat) || 0) + Math.abs(e.amount))
      );
    }
    if (storeStandaloneOpex > 0) {
      storeExpenseMap.set(
        'مصروفات تشغيلية أخرى للمخزن',
        round2(
          (storeExpenseMap.get('مصروفات تشغيلية أخرى للمخزن') || 0) +
            storeStandaloneOpex
        )
      );
    }
    const storeExpenseLines = Array.from(storeExpenseMap.entries())
      .map(([label, amount]) => ({ label, amount: round2(amount) }))
      .filter((x) => x.amount > 0);

    const storeOperatingExpenses = round2(
      storeExpenseLines.reduce((acc, e) => acc + e.amount, 0)
    );

    const grossProfit = round2(totalRevenue - cogs);
    const totalCostsAndExpenses = round2(
      cogs + adjustmentLoss + storeOperatingExpenses
    );
    const netProfit = round2(totalRevenue - totalCostsAndExpenses);

    // Store Cash Flow
    const operatingCashFlow = round2(
      externalStoreRevenue +
        storeSupplierRefunds +
        supplyMetrics.periodTransfersClinicToStore -
        storeSupplierCashPaid -
        storeOperatingExpenses
    );
    const financingCashFlow = round2(
      safeTransactions
        .filter((t) => inPeriod(t.date))
        .reduce((acc, tx) => acc + classifyOwnerFinancingTx(tx, isStoreSafeId), 0)
    );
    const netCashFlow = round2(operatingCashFlow + financingCashFlow);

    // Store Balance Sheet
    const cashInStoreSafes = round2(
      activeStoreSafes.reduce((acc, s) => acc + s.currentBalance, 0)
    );
    const dueFromClinicsAsset =
      supplyMetrics.interUnitDueToStore > 0
        ? round2(supplyMetrics.interUnitDueToStore)
        : 0;
    const clinicAdvanceLiability =
      supplyMetrics.interUnitDueToStore < 0
        ? round2(Math.abs(supplyMetrics.interUnitDueToStore))
        : 0;

    const totalAssets = round2(
      cashInStoreSafes + inventoryStockValue + dueFromClinicsAsset
    );

    const unpaidStoreOwnerLoans = round2(
      Math.max(
        0,
        safeTransactions.reduce(
          (acc, tx) => acc + classifyOwnerFinancingTx(tx, isStoreSafeId),
          0
        )
      )
    );

    const equity = round2(
      totalAssets -
        supplierPayablesTotal -
        unpaidStoreOwnerLoans -
        clinicAdvanceLiability
    );

    return {
      incomeStatement: {
        doctorSupplyRevenue,
        clinicSupplyRevenue,
        externalStoreRevenue: round2(externalStoreRevenue),
        totalRevenue,
        cogs,
        grossProfit,
        adjustmentLoss,
        storeExpenseLines,
        storeOperatingExpenses,
        totalCostsAndExpenses,
        netProfit,
      },
      cashFlow: {
        operatingCashFlow,
        investingCashFlow: 0,
        financingCashFlow,
        netCashFlow,
        storeSupplierCashPaid: round2(storeSupplierCashPaid),
        transfersFromClinics: supplyMetrics.periodTransfersClinicToStore,
      },
      balanceSheet: {
        safes: activeStoreSafes,
        cashInStoreSafes,
        inventoryStockValue: round2(inventoryStockValue),
        dueFromClinicsAsset,
        totalAssets,
        supplierPayablesTotal: round2(supplierPayablesTotal),
        unpaidStoreOwnerLoans,
        clinicAdvanceLiability,
        equity,
      },
    };
  }, [
    expenses,
    safeTransactions,
    activeStoreSafes,
    inventoryStockValue,
    supplierPayablesTotal,
    supplyMetrics,
    periodStart,
    periodEnd,
    safeMap,
    transferPairs,
  ]);

  // =========================================================================
  // 3. CONSOLIDATED STATEMENTS (الموحد - العيادات + المخزن بدون ازدواجية)
  // =========================================================================
  const consolidatedData = useMemo(() => {
    const revenueLines = [...clinicsData.incomeStatement.revenueLines];
    if (storeData.incomeStatement.externalStoreRevenue > 0) {
      revenueLines.push({
        label: 'إيرادات خارجية - المخزن',
        amount: storeData.incomeStatement.externalStoreRevenue,
      });
    }
    const totalRefunds = clinicsData.incomeStatement.totalRefunds;
    const totalRevenue = round2(
      clinicsData.incomeStatement.totalRevenue +
        storeData.incomeStatement.externalStoreRevenue
    );

    const expenseMap = new Map<string, number>();
    for (const row of clinicsData.incomeStatement.expenseLines) {
      expenseMap.set(row.label, round2((expenseMap.get(row.label) || 0) + row.amount));
    }
    for (const row of storeData.incomeStatement.storeExpenseLines) {
      expenseMap.set(row.label, round2((expenseMap.get(row.label) || 0) + row.amount));
    }
    const expenseLines = Array.from(expenseMap.entries())
      .map(([label, amount]) => ({ label, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount);

    const operatingExpensesTotal = round2(
      expenseLines.reduce((acc, e) => acc + e.amount, 0)
    );
    const actualInventoryConsumed = storeData.incomeStatement.cogs;
    const stockAdjustLoss = storeData.incomeStatement.adjustmentLoss;
    const totalExpenses = round2(
      operatingExpensesTotal + actualInventoryConsumed + stockAdjustLoss
    );
    const periodDepreciation = clinicsData.incomeStatement.periodDepreciation;
    const unpaidDoctorPeriod = clinicsData.incomeStatement.unpaidDoctorPeriod;

    const netProfit = round2(
      totalRevenue - totalExpenses - periodDepreciation - unpaidDoctorPeriod
    );

    const operatingCashFlow = round2(
      clinicsData.cashFlow.operatingCashFlow + storeData.cashFlow.operatingCashFlow
    );
    const investingCashFlow = clinicsData.cashFlow.investingCashFlow;
    const financingCashFlow = round2(
      clinicsData.cashFlow.financingCashFlow + storeData.cashFlow.financingCashFlow
    );
    const netCashFlow = round2(
      operatingCashFlow + investingCashFlow + financingCashFlow
    );

    const allSafes = [...activeClinicSafes, ...activeStoreSafes];
    const cashInSafes = round2(
      clinicsData.balanceSheet.cashInSafes + storeData.balanceSheet.cashInStoreSafes
    );
    const patientReceivables = clinicsData.balanceSheet.patientReceivables;
    const netFixedAssets = clinicsData.balanceSheet.netFixedAssets;
    const totalAssets = round2(
      cashInSafes + patientReceivables + inventoryStockValue + netFixedAssets
    );

    const unpaidOwnerLoans = round2(
      clinicsData.balanceSheet.unpaidOwnerLoans +
        storeData.balanceSheet.unpaidStoreOwnerLoans
    );
    const unpaidDoctorAllTime = clinicsData.balanceSheet.unpaidDoctorAllTime;
    const equity = round2(
      totalAssets -
        unpaidOwnerLoans -
        unpaidDoctorAllTime -
        supplierPayablesTotal
    );

    return {
      incomeStatement: {
        revenueLines,
        totalRefunds,
        totalRevenue,
        expenseLines,
        actualInventoryConsumed,
        stockAdjustLoss,
        totalExpenses,
        periodDepreciation,
        unpaidDoctorPeriod,
        netProfit,
      },
      cashFlow: {
        operatingCashFlow,
        investingCashFlow,
        financingCashFlow,
        netCashFlow,
      },
      balanceSheet: {
        safes: allSafes,
        cashInSafes,
        patientReceivables,
        inventoryStockValue: round2(inventoryStockValue),
        netFixedAssets,
        totalAssets,
        unpaidOwnerLoans,
        unpaidDoctorAllTime,
        supplierPayablesTotal: round2(supplierPayablesTotal),
        equity,
      },
    };
  }, [
    clinicsData,
    storeData,
    activeClinicSafes,
    activeStoreSafes,
    inventoryStockValue,
    supplierPayablesTotal,
  ]);

  const scopeTitleMap: Record<UnitScope, string> = {
    CLINICS: 'العيادات',
    STORE: 'المخزن (وحدة مستقلة)',
    CONSOLIDATED: 'المركز بالكامل (موحد)',
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            القوائم المالية — {scopeTitleMap[unitScope]}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            المخزن مفصول حسابياً كوحدة مستقلة عن العيادات · يمكنك التبديل بين قوائم العيادات والمخزن والموحد
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="print:hidden inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4 text-slate-600" />
          طباعة
        </button>
      </div>

      {/* Unit Scope Switcher + Period Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        {/* Unit Switcher */}
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
          {(
            [
              { id: 'CLINICS', label: 'العيادات', icon: Building2 },
              { id: 'STORE', label: 'المخزن', icon: Package },
              { id: 'CONSOLIDATED', label: 'الموحد', icon: Layers },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = unitScope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setUnitScope(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-[#0284c7] font-bold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-semibold'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Period Bar */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {(
              [
                { id: 'DAILY', label: 'يومي' },
                { id: 'MONTHLY', label: 'شهري' },
                { id: 'YEARLY', label: 'سنوي' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPeriodMode(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                  periodMode === item.id
                    ? 'bg-white text-slate-900 font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-3 select-none">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="الفترة السابقة"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursorDate(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
              }}
              title="العودة للفترة الحالية"
              className="min-w-28 text-center text-sm font-bold text-slate-800 hover:text-sky-700 transition-colors cursor-pointer"
            >
              {periodLabel}
            </button>

            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="الفترة التالية"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Store Safe Setup Prompt (shown in STORE view when no STORE safe exists yet) */}
      {unitScope === 'STORE' && activeStoreSafes.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="space-y-0.5">
            <div className="text-xs font-extrabold text-amber-900">
              لم يتم إنشاء خزينة مستقلة للمخزن بعد
            </div>
            <p className="text-[11px] text-amber-800/90">
              أنشئ «خزينة المخزن» لتسجيل مشتريات المخزن وسداد الموردين والتسويات النقدية بين العيادات والمخزن بشكل منفصل تماماً.
            </p>
          </div>
          <button
            type="button"
            disabled={creatingStoreSafe}
            onClick={handleCreateStoreSafe}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition disabled:opacity-60 cursor-pointer shrink-0"
          >
            {creatingStoreSafe ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PlusCircle className="w-3.5 h-3.5" />
            )}
            إنشاء خزينة المخزن الآن
          </button>
        </div>
      )}

      {storeSafeNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-800 print:hidden">
          {storeSafeNotice}
        </div>
      )}

      {/* Print-only Period Banner */}
      <div className="hidden print:block text-xs font-semibold text-slate-600">
        النطاق: {scopeTitleMap[unitScope]} · الفترة المحددة: {periodLabel}
      </div>

      {/* ================================================================= */}
      {/* VIEW 1: CLINICS STATEMENTS                                        */}
      {/* ================================================================= */}
      {unitScope === 'CLINICS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-6">
            {/* Clinics Income Statement */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                قائمة دخل العيادات (الأرباح والخسائر)
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                {clinicsData.incomeStatement.revenueLines.length === 0 ? (
                  <div className="flex items-center justify-between py-0.5 text-slate-500">
                    <span>إيرادات الفترة</span>
                    <MoneyValue value={0} className="text-slate-700" />
                  </div>
                ) : (
                  clinicsData.incomeStatement.revenueLines.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between py-0.5"
                    >
                      <span className="text-slate-600">{row.label}</span>
                      <MoneyValue value={row.amount} className="text-slate-700" />
                    </div>
                  ))
                )}

                {clinicsData.incomeStatement.totalRefunds > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">مرتجعات فواتير</span>
                    <MoneyValue
                      value={clinicsData.incomeStatement.totalRefunds}
                      forceNegativeSign
                      className="text-rose-600"
                    />
                  </div>
                )}

                <div className="pt-2 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold text-slate-900">
                  <span>إجمالي إيرادات العيادات</span>
                  <MoneyValue value={clinicsData.incomeStatement.totalRevenue} />
                </div>

                <div className="pt-1 space-y-2">
                  {clinicsData.incomeStatement.expenseLines.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between py-0.5"
                    >
                      <span className="text-slate-600">{row.label}</span>
                      <MoneyValue
                        value={row.amount}
                        forceNegativeSign
                        className="text-rose-600"
                      />
                    </div>
                  ))}

                  {clinicsData.incomeStatement.clinicShareSupplies > 0 && (
                    <div className="flex items-center justify-between py-0.5">
                      <span className="text-slate-600">
                        توريد مستلزمات من المخزن (حصة العيادات)
                      </span>
                      <MoneyValue
                        value={clinicsData.incomeStatement.clinicShareSupplies}
                        forceNegativeSign
                        className="text-rose-600"
                      />
                    </div>
                  )}

                  {clinicsData.incomeStatement.doctorShareSuppliesSettlement > 0 && (
                    <div className="flex items-center justify-between py-0.5">
                      <span className="text-slate-600">
                        مستلزمات من المخزن محمّلة على الأطباء (توريد داخلي للمخزن)
                      </span>
                      <MoneyValue
                        value={
                          clinicsData.incomeStatement.doctorShareSuppliesSettlement
                        }
                        forceNegativeSign
                        className="text-rose-600"
                      />
                    </div>
                  )}
                </div>

                <div className="pt-2 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">إجمالي مصروفات وتوريدات العيادات</span>
                  <MoneyValue
                    value={clinicsData.incomeStatement.totalExpenses}
                    forceNegativeSign
                    className={
                      clinicsData.incomeStatement.totalExpenses > 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">إهلاك الأصول الثابتة</span>
                  <MoneyValue
                    value={clinicsData.incomeStatement.periodDepreciation}
                    forceNegativeSign
                    className={
                      clinicsData.incomeStatement.periodDepreciation > 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    مستحقات أطباء لم تُصرف عن الفترة
                  </span>
                  <MoneyValue
                    value={clinicsData.incomeStatement.unpaidDoctorPeriod}
                    forceNegativeSign
                    className={
                      clinicsData.incomeStatement.unpaidDoctorPeriod > 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">صافي ربح / خسارة العيادات</span>
                  <MoneyValue
                    value={clinicsData.incomeStatement.netProfit}
                    className={
                      clinicsData.incomeStatement.netProfit < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>

            {/* Clinics Balance Sheet */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                الميزانية العمومية للعيادات (حتى اليوم)
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                {clinicsData.balanceSheet.safes.map((safe) => (
                  <div
                    key={safe.id}
                    className="flex items-center justify-between py-0.5 pr-4"
                  >
                    <span className="text-slate-600">{safe.name}</span>
                    <MoneyValue
                      value={safe.currentBalance}
                      className={
                        safe.currentBalance < 0 ? 'text-rose-600' : 'text-slate-700'
                      }
                    />
                  </div>
                ))}

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">النقدية بخزائن العيادات</span>
                  <MoneyValue
                    value={clinicsData.balanceSheet.cashInSafes}
                    className="text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">مستحقات على المرضى</span>
                  <MoneyValue
                    value={clinicsData.balanceSheet.patientReceivables}
                    className="text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">الأصول الثابتة (بعد الإهلاك)</span>
                  <MoneyValue
                    value={clinicsData.balanceSheet.netFixedAssets}
                    className="text-slate-800"
                  />
                </div>

                {clinicsData.balanceSheet.storePrepaidCredit > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-700">
                      رصيد دائن لدى المخزن (جاري المخزن)
                    </span>
                    <MoneyValue
                      value={clinicsData.balanceSheet.storePrepaidCredit}
                      className="text-slate-800"
                    />
                  </div>
                )}

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold text-slate-900">
                  <span>إجمالي أصول العيادات</span>
                  <MoneyValue value={clinicsData.balanceSheet.totalAssets} />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">سلف المالك غير المسددة</span>
                  <MoneyValue
                    value={clinicsData.balanceSheet.unpaidOwnerLoans}
                    className="text-slate-700"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">مستحقات أطباء غير مصروفة</span>
                  <MoneyValue
                    value={clinicsData.balanceSheet.unpaidDoctorAllTime}
                    className="text-slate-700"
                  />
                </div>

                {clinicsData.balanceSheet.dueToStoreLiability > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">
                      مستحقات للمخزن (جاري المخزن)
                    </span>
                    <MoneyValue
                      value={clinicsData.balanceSheet.dueToStoreLiability}
                      className="text-amber-700 font-semibold"
                    />
                  </div>
                )}

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">حقوق ملكية العيادات</span>
                  <MoneyValue
                    value={clinicsData.balanceSheet.equity}
                    className={
                      clinicsData.balanceSheet.equity < 0
                        ? 'text-rose-600'
                        : 'text-slate-900'
                    }
                  />
                </div>
              </div>
            </section>
          </div>

          <div className="space-y-6">
            {/* Clinics Cash Flow */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                التدفقات النقدية للعيادات
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    التشغيل (المقبوضات − المصروفات وتحويلات المخزن)
                  </span>
                  <MoneyValue
                    value={clinicsData.cashFlow.operatingCashFlow}
                    className={
                      clinicsData.cashFlow.operatingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    الاستثمار (شراء أصول ثابتة)
                  </span>
                  <MoneyValue
                    value={clinicsData.cashFlow.investingCashFlow}
                    forceNegativeSign={clinicsData.cashFlow.investingCashFlow !== 0}
                    className={
                      clinicsData.cashFlow.investingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">التمويل (أموال من المالك)</span>
                  <MoneyValue
                    value={clinicsData.cashFlow.financingCashFlow}
                    className={
                      clinicsData.cashFlow.financingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">صافي التدفق النقدي للعيادات</span>
                  <MoneyValue
                    value={clinicsData.cashFlow.netCashFlow}
                    className={
                      clinicsData.cashFlow.netCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: STORE STATEMENTS (المخزن كوحدة مالية مستقلة)               */}
      {/* ================================================================= */}
      {unitScope === 'STORE' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-6">
            {/* Store Income Statement */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                قائمة دخل المخزن (الأرباح والخسائر)
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    إيرادات توريد مستلزمات للأطباء
                  </span>
                  <MoneyValue
                    value={storeData.incomeStatement.doctorSupplyRevenue}
                    className="text-slate-700"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    إيرادات توريد مستلزمات للعيادات والعهد
                  </span>
                  <MoneyValue
                    value={storeData.incomeStatement.clinicSupplyRevenue}
                    className="text-slate-700"
                  />
                </div>

                {storeData.incomeStatement.externalStoreRevenue > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">
                      إيرادات أخرى لخزينة المخزن
                    </span>
                    <MoneyValue
                      value={storeData.incomeStatement.externalStoreRevenue}
                      className="text-slate-700"
                    />
                  </div>
                )}

                <div className="pt-2 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold text-slate-900">
                  <span>إجمالي إيرادات المخزن</span>
                  <MoneyValue value={storeData.incomeStatement.totalRevenue} />
                </div>

                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">
                      تكلفة البضاعة المنصرفة (التكلفة الفعلية)
                    </span>
                    <MoneyValue
                      value={storeData.incomeStatement.cogs}
                      forceNegativeSign={storeData.incomeStatement.cogs > 0}
                      className={
                        storeData.incomeStatement.cogs > 0
                          ? 'text-rose-600'
                          : 'text-slate-600'
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between py-0.5 font-semibold">
                    <span className="text-slate-700">مجمل ربح التوريدات</span>
                    <MoneyValue
                      value={storeData.incomeStatement.grossProfit}
                      className={
                        storeData.incomeStatement.grossProfit < 0
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }
                    />
                  </div>

                  {storeData.incomeStatement.adjustmentLoss !== 0 && (
                    <div className="flex items-center justify-between py-0.5">
                      <span className="text-slate-600">فروق الجرد والهالك</span>
                      <MoneyValue
                        value={-storeData.incomeStatement.adjustmentLoss}
                        className={
                          storeData.incomeStatement.adjustmentLoss > 0
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }
                      />
                    </div>
                  )}

                  {storeData.incomeStatement.storeExpenseLines.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between py-0.5"
                    >
                      <span className="text-slate-600">{row.label}</span>
                      <MoneyValue
                        value={row.amount}
                        forceNegativeSign
                        className="text-rose-600"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">صافي ربح / خسارة المخزن</span>
                  <MoneyValue
                    value={storeData.incomeStatement.netProfit}
                    className={
                      storeData.incomeStatement.netProfit < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>

            {/* Store Balance Sheet */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                الميزانية العمومية للمخزن (حتى اليوم)
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                {storeData.balanceSheet.safes.map((safe) => (
                  <div
                    key={safe.id}
                    className="flex items-center justify-between py-0.5 pr-4"
                  >
                    <span className="text-slate-600">{safe.name}</span>
                    <MoneyValue
                      value={safe.currentBalance}
                      className={
                        safe.currentBalance < 0 ? 'text-rose-600' : 'text-slate-700'
                      }
                    />
                  </div>
                ))}

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">النقدية بخزينة المخزن</span>
                  <MoneyValue
                    value={storeData.balanceSheet.cashInStoreSafes}
                    className="text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">
                    قيمة المخزون الحالي بالمخزن (بالتكلفة)
                  </span>
                  <MoneyValue
                    value={storeData.balanceSheet.inventoryStockValue}
                    className="text-sky-700 font-semibold"
                  />
                </div>

                {storeData.balanceSheet.dueFromClinicsAsset > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-700">
                      مستحقات للمخزن على العيادات (جاري العيادات)
                    </span>
                    <MoneyValue
                      value={storeData.balanceSheet.dueFromClinicsAsset}
                      className="text-slate-800"
                    />
                  </div>
                )}

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold text-slate-900">
                  <span>إجمالي أصول المخزن</span>
                  <MoneyValue value={storeData.balanceSheet.totalAssets} />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">مديونيات موردي المخزن</span>
                  <MoneyValue
                    value={storeData.balanceSheet.supplierPayablesTotal}
                    className="text-slate-700"
                  />
                </div>

                {storeData.balanceSheet.unpaidStoreOwnerLoans > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">سلف المالك للمخزن</span>
                    <MoneyValue
                      value={storeData.balanceSheet.unpaidStoreOwnerLoans}
                      className="text-slate-700"
                    />
                  </div>
                )}

                {storeData.balanceSheet.clinicAdvanceLiability > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">
                      دفعات مقدمة من العيادات للمخزن
                    </span>
                    <MoneyValue
                      value={storeData.balanceSheet.clinicAdvanceLiability}
                      className="text-slate-700"
                    />
                  </div>
                )}

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">حقوق ملكية المخزن</span>
                  <MoneyValue
                    value={storeData.balanceSheet.equity}
                    className={
                      storeData.balanceSheet.equity < 0
                        ? 'text-rose-600'
                        : 'text-slate-900'
                    }
                  />
                </div>
              </div>
            </section>
          </div>

          <div className="space-y-6">
            {/* Store Cash Flow */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                التدفقات النقدية للمخزن
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    التحويلات المستلمة من العيادات (تسويات توريد)
                  </span>
                  <MoneyValue
                    value={storeData.cashFlow.transfersFromClinics}
                    className="text-slate-700"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    مدفوعات مشتريات وموردين من خزينة المخزن
                  </span>
                  <MoneyValue
                    value={storeData.cashFlow.storeSupplierCashPaid}
                    forceNegativeSign={storeData.cashFlow.storeSupplierCashPaid > 0}
                    className={
                      storeData.cashFlow.storeSupplierCashPaid > 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    صافي التشغيل النقدي للمخزن
                  </span>
                  <MoneyValue
                    value={storeData.cashFlow.operatingCashFlow}
                    className={
                      storeData.cashFlow.operatingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">التمويل (أموال من المالك)</span>
                  <MoneyValue
                    value={storeData.cashFlow.financingCashFlow}
                    className={
                      storeData.cashFlow.financingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">صافي التدفق النقدي للمخزن</span>
                  <MoneyValue
                    value={storeData.cashFlow.netCashFlow}
                    className={
                      storeData.cashFlow.netCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 3: CONSOLIDATED STATEMENTS (الموحد - المركز بالكامل)           */}
      {/* ================================================================= */}
      {unitScope === 'CONSOLIDATED' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-6">
            {/* Consolidated Income Statement */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                قائمة الدخل الموحدة (العيادات + المخزن)
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                {consolidatedData.incomeStatement.revenueLines.length === 0 ? (
                  <div className="flex items-center justify-between py-0.5 text-slate-500">
                    <span>إيرادات الفترة</span>
                    <MoneyValue value={0} className="text-slate-700" />
                  </div>
                ) : (
                  consolidatedData.incomeStatement.revenueLines.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between py-0.5"
                    >
                      <span className="text-slate-600">{row.label}</span>
                      <MoneyValue value={row.amount} className="text-slate-700" />
                    </div>
                  ))
                )}

                {consolidatedData.incomeStatement.totalRefunds > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-slate-600">مرتجعات فواتير</span>
                    <MoneyValue
                      value={consolidatedData.incomeStatement.totalRefunds}
                      forceNegativeSign
                      className="text-rose-600"
                    />
                  </div>
                )}

                <div className="pt-2 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold text-slate-900">
                  <span>إجمالي الإيرادات الموحدة</span>
                  <MoneyValue value={consolidatedData.incomeStatement.totalRevenue} />
                </div>

                <div className="pt-1 space-y-2">
                  {consolidatedData.incomeStatement.expenseLines.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between py-0.5"
                    >
                      <span className="text-slate-600">{row.label}</span>
                      <MoneyValue
                        value={row.amount}
                        forceNegativeSign
                        className="text-rose-600"
                      />
                    </div>
                  ))}

                  {consolidatedData.incomeStatement.actualInventoryConsumed > 0 && (
                    <div className="flex items-center justify-between py-0.5">
                      <span className="text-slate-600">
                        تكلفة المستلزمات المستهلكة من المخزن (بالتكلفة الفعلية)
                      </span>
                      <MoneyValue
                        value={consolidatedData.incomeStatement.actualInventoryConsumed}
                        forceNegativeSign
                        className="text-rose-600"
                      />
                    </div>
                  )}

                  {consolidatedData.incomeStatement.stockAdjustLoss !== 0 && (
                    <div className="flex items-center justify-between py-0.5">
                      <span className="text-slate-600">فروق الجرد والهالك</span>
                      <MoneyValue
                        value={-consolidatedData.incomeStatement.stockAdjustLoss}
                        className={
                          consolidatedData.incomeStatement.stockAdjustLoss > 0
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }
                      />
                    </div>
                  )}
                </div>

                <div className="pt-2 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">إجمالي المصروفات والتكاليف</span>
                  <MoneyValue
                    value={consolidatedData.incomeStatement.totalExpenses}
                    forceNegativeSign
                    className={
                      consolidatedData.incomeStatement.totalExpenses > 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">إهلاك الأصول الثابتة</span>
                  <MoneyValue
                    value={consolidatedData.incomeStatement.periodDepreciation}
                    forceNegativeSign
                    className={
                      consolidatedData.incomeStatement.periodDepreciation > 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    مستحقات أطباء لم تُصرف عن الفترة
                  </span>
                  <MoneyValue
                    value={consolidatedData.incomeStatement.unpaidDoctorPeriod}
                    forceNegativeSign
                    className={
                      consolidatedData.incomeStatement.unpaidDoctorPeriod > 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">صافي الربح الموحد للمركز</span>
                  <MoneyValue
                    value={consolidatedData.incomeStatement.netProfit}
                    className={
                      consolidatedData.incomeStatement.netProfit < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>

            {/* Consolidated Balance Sheet */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                الميزانية العمومية الموحدة (حتى اليوم)
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                {consolidatedData.balanceSheet.safes.map((safe) => (
                  <div
                    key={safe.id}
                    className="flex items-center justify-between py-0.5 pr-4"
                  >
                    <span className="text-slate-600">{safe.name}</span>
                    <MoneyValue
                      value={safe.currentBalance}
                      className={
                        safe.currentBalance < 0 ? 'text-rose-600' : 'text-slate-700'
                      }
                    />
                  </div>
                ))}

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">إجمالي النقدية بالخزائن</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.cashInSafes}
                    className="text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">مستحقات على المرضى</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.patientReceivables}
                    className="text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">
                    قيمة المخزون الحالي (بالتكلفة)
                  </span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.inventoryStockValue}
                    className="text-sky-700 font-semibold"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-700">الأصول الثابتة (بعد الإهلاك)</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.netFixedAssets}
                    className="text-slate-800"
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold text-slate-900">
                  <span>إجمالي الأصول الموحدة</span>
                  <MoneyValue value={consolidatedData.balanceSheet.totalAssets} />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">سلف المالك غير المسددة</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.unpaidOwnerLoans}
                    className="text-slate-700"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">مستحقات أطباء غير مصروفة</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.unpaidDoctorAllTime}
                    className="text-slate-700"
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">مديونيات موردي المخزن</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.supplierPayablesTotal}
                    className="text-slate-700"
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">حقوق الملكية الموحدة</span>
                  <MoneyValue
                    value={consolidatedData.balanceSheet.equity}
                    className={
                      consolidatedData.balanceSheet.equity < 0
                        ? 'text-rose-600'
                        : 'text-slate-900'
                    }
                  />
                </div>
              </div>
            </section>
          </div>

          <div className="space-y-6">
            {/* Consolidated Cash Flow */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                التدفقات النقدية الموحدة
              </h2>

              <div className="space-y-2 text-xs sm:text-[13px]">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    التشغيل (العيادات + المخزن)
                  </span>
                  <MoneyValue
                    value={consolidatedData.cashFlow.operatingCashFlow}
                    className={
                      consolidatedData.cashFlow.operatingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">
                    الاستثمار (شراء أصول ثابتة)
                  </span>
                  <MoneyValue
                    value={consolidatedData.cashFlow.investingCashFlow}
                    forceNegativeSign={
                      consolidatedData.cashFlow.investingCashFlow !== 0
                    }
                    className={
                      consolidatedData.cashFlow.investingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                    }
                  />
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">التمويل (أموال من المالك)</span>
                  <MoneyValue
                    value={consolidatedData.cashFlow.financingCashFlow}
                    className={
                      consolidatedData.cashFlow.financingCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                    }
                  />
                </div>

                <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">صافي التدفق النقدي الموحد</span>
                  <MoneyValue
                    value={consolidatedData.cashFlow.netCashFlow}
                    className={
                      consolidatedData.cashFlow.netCashFlow < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>

            {/* Quick Unit Comparison Summary Card */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                ملخص مقارنة الوحدتين عن الفترة
              </h2>
              <div className="space-y-2.5 text-xs sm:text-[13px]">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">صافي ربح العيادات</span>
                  <MoneyValue
                    value={clinicsData.incomeStatement.netProfit}
                    className={
                      clinicsData.incomeStatement.netProfit < 0
                        ? 'text-rose-600 font-bold'
                        : 'text-emerald-700 font-bold'
                    }
                  />
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-600">صافي ربح المخزن</span>
                  <MoneyValue
                    value={storeData.incomeStatement.netProfit}
                    className={
                      storeData.incomeStatement.netProfit < 0
                        ? 'text-rose-600 font-bold'
                        : 'text-emerald-700 font-bold'
                    }
                  />
                </div>
                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between font-bold">
                  <span className="text-slate-900">الإجمالي الموحد</span>
                  <MoneyValue
                    value={consolidatedData.incomeStatement.netProfit}
                    className={
                      consolidatedData.incomeStatement.netProfit < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
