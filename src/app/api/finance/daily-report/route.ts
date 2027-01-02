import { NextResponse } from 'next/server';
import { and, desc, gte, like, lt, or } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  expenseCategories,
  expenses,
  invoices,
  paymentMethods,
  payments,
  refunds,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { canAccessModule, canAccessSubModule } from '@/lib/permissions';
import {
  isStoreSupplyTransferExpense,
  parseStoreSupplyTransferMeta,
} from '@/lib/inventory-types';

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDoctorDisplayName(name: string | null | undefined) {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'غير محدد';
  if (trimmed.startsWith('د.') || trimmed.startsWith('د/') || trimmed.startsWith('د ')) {
    return trimmed;
  }
  return `د. ${trimmed}`;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const isPrivileged =
    auth.dbUser.role === 'SUPER_ADMIN' || auth.dbUser.role === 'MANAGER';
  if (!isPrivileged) {
    const canView =
      canAccessSubModule(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'daily-report') ||
      canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'invoices');
    if (!canView) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية عرض التقرير اليومي المختصر' },
        { status: 403 }
      );
    }
  }

  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get('date');
    const targetDate =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
        ? dateParam
        : new Date().toISOString().slice(0, 10);

    const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const [
      dayInvoices,
      dayPayments,
      dayExpenses,
      dayRefunds,
      dayAutoSupplyTxs,
      safeRows,
      categoryRows,
      methodRows,
    ] = await Promise.all([
      db.query.invoices.findMany({
        where: and(gte(invoices.createdAt, dayStart), lt(invoices.createdAt, dayEnd)),
        with: {
          patient: true,
          doctor: { with: { specialty: true } },
          specialty: true,
        },
        orderBy: [desc(invoices.createdAt)],
      }),
      db.query.payments.findMany({
        where: and(gte(payments.paidAt, dayStart), lt(payments.paidAt, dayEnd)),
        with: {
          safe: true,
          paymentMethod: true,
          invoice: {
            with: {
              doctor: { with: { specialty: true } },
              specialty: true,
              patient: true,
            },
          },
        },
        orderBy: [desc(payments.paidAt)],
      }),
      db
        .select()
        .from(expenses)
        .where(and(gte(expenses.expenseDate, dayStart), lt(expenses.expenseDate, dayEnd)))
        .orderBy(desc(expenses.expenseDate)),
      db
        .select()
        .from(refunds)
        .where(and(gte(refunds.createdAt, dayStart), lt(refunds.createdAt, dayEnd)))
        .orderBy(desc(refunds.createdAt)),
      db
        .select()
        .from(safeTransactions)
        .where(
          and(
            gte(safeTransactions.createdAt, dayStart),
            lt(safeTransactions.createdAt, dayEnd),
            or(
              like(safeTransactions.referenceId, 'SRV-SUP-%'),
              like(safeTransactions.referenceId, 'REV-SRV-SUP-%')
            )
          )
        )
        .orderBy(desc(safeTransactions.createdAt)),
      db.select().from(safes),
      db.select().from(expenseCategories),
      db.select().from(paymentMethods),
    ]);

    const safeMap = new Map(safeRows.map((s) => [s.id, s.name]));
    const storeSafeIds = new Set(
      safeRows.filter((s) => s.type === 'STORE').map((s) => s.id)
    );
    const storeSafeName =
      safeRows.find((s) => s.type === 'STORE' && s.isActive)?.name ||
      safeRows.find((s) => s.type === 'STORE')?.name ||
      'خزينة المخزن';
    const categoryMap = new Map(categoryRows.map((c) => [c.id, c.name]));
    const methodMap = new Map(methodRows.map((m) => [m.id, m.name]));

    const activeDayInvoices = dayInvoices.filter(
      (i) => i.status !== 'CANCELLED' && i.status !== 'REFUNDED'
    );

    // استبعاد المدفوعات التابعة لفواتير ملغاة أو مرتجعة حتى لا تظهر كإيراد أو في إيراد الطبيب
    const sameDayPaidInvoiceIds = new Set(dayPayments.map((p) => p.invoiceId));
    const validDayPayments = dayPayments.filter((p) => {
      const invStatus = (p.invoice?.status || '').toUpperCase();
      return invStatus !== 'CANCELLED' && invStatus !== 'REFUNDED';
    });

    // المرتجعات التي تم دفع فواتيرها في أيام سابقة فقط تُخصم كصرف نقدي فعلي من تدفق اليوم؛
    // أما الفاتورة التي دُفعت وأُرجعت في نفس اليوم فيتم إلغاء أثرها بالكامل (لا إيراد ولا مصروف)
    const priorDayRefunds = dayRefunds.filter(
      (r) => !sameDayPaidInvoiceIds.has(r.invoiceId)
    );

    const totalBilled = activeDayInvoices.reduce(
      (s, i) => s + Number(i.totalAmount ?? 0),
      0
    );
    const totalCollectedFromPayments = validDayPayments.reduce(
      (s, p) => s + Number(p.amount ?? 0),
      0
    );
    const validPaidInvoiceIds = new Set(validDayPayments.map((p) => p.invoiceId));
    const unlinkedPaidInvoices = activeDayInvoices.filter(
      (i) => !validPaidInvoiceIds.has(i.id) && Number(i.paidAmount ?? 0) > 0
    );
    const unlinkedPaidTotal = unlinkedPaidInvoices.reduce(
      (s, i) => s + Number(i.paidAmount ?? 0),
      0
    );

    const totalCollected =
      Math.round((totalCollectedFromPayments + unlinkedPaidTotal) * 100) / 100;

    const totalExpensesOnly = dayExpenses.reduce(
      (s, e) => s + Number(e.amount ?? 0),
      0
    );
    const totalRefunds = dayRefunds.reduce((s, r) => s + Number(r.amount ?? 0), 0);
    const priorDayRefundsTotal = priorDayRefunds.reduce(
      (s, r) => s + Number(r.amount ?? 0),
      0
    );
    const totalOutflow =
      Math.round((totalExpensesOnly + priorDayRefundsTotal) * 100) / 100;
    const netDay = Math.round((totalCollected - totalOutflow) * 100) / 100;
    const totalOutstandingToday = activeDayInvoices.reduce(
      (s, i) =>
        s + Math.max(0, Number(i.totalAmount ?? 0) - Number(i.paidAmount ?? 0)),
      0
    );

    // 1) الإيرادات حسب الطبيب (من الفواتير النشطة والمدفوعات غير المرتجعة فقط)
    const doctorMap = new Map<
      string,
      {
        name: string;
        specialty: string;
        amount: number;
        count: number;
        patients: Set<string>;
      }
    >();

    const addDoctorEntry = (
      rawName: string | null | undefined,
      rawSpecialty: string | null | undefined,
      amount: number,
      patientKey: string | null | undefined
    ) => {
      if (amount <= 0) return;
      const name = formatDoctorDisplayName(rawName);
      const specialty = (rawSpecialty || '').trim();
      const entry = doctorMap.get(name) ?? {
        name,
        specialty,
        amount: 0,
        count: 0,
        patients: new Set<string>(),
      };
      if (!entry.specialty && specialty) {
        entry.specialty = specialty;
      }
      entry.amount += amount;
      entry.count += 1;
      if (patientKey) entry.patients.add(patientKey);
      doctorMap.set(name, entry);
    };

    if (validDayPayments.length > 0 || unlinkedPaidInvoices.length > 0) {
      for (const pay of validDayPayments) {
        const inv = pay.invoice;
        addDoctorEntry(
          inv?.doctor?.fullName,
          inv?.doctor?.specialty?.name || inv?.specialty?.name,
          Number(pay.amount ?? 0),
          inv?.patientId || inv?.id || pay.id
        );
      }
      for (const inv of unlinkedPaidInvoices) {
        addDoctorEntry(
          inv.doctor?.fullName,
          inv.doctor?.specialty?.name || inv.specialty?.name,
          Number(inv.paidAmount ?? 0),
          inv.patientId || inv.id
        );
      }
    } else {
      for (const inv of activeDayInvoices) {
        addDoctorEntry(
          inv.doctor?.fullName,
          inv.doctor?.specialty?.name || inv.specialty?.name,
          Number(inv.totalAmount ?? 0),
          inv.patientId || inv.id
        );
      }
    }

    const byDoctor = Array.from(doctorMap.values())
      .map((d) => ({
        name: d.name,
        specialty: d.specialty || null,
        amount: Math.round(d.amount * 100) / 100,
        count: d.count,
        patientCount: d.patients.size || d.count,
      }))
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    // 2) المصروفات مجمعة حسب البند (الفئة) + مرتجعات فواتير أيام سابقة فقط
    const expenseCatMap = new Map<
      string,
      { category: string; amount: number; count: number }
    >();
    for (const exp of dayExpenses) {
      const categoryName =
        (exp.categoryId ? categoryMap.get(exp.categoryId) : null) || 'أخرى';
      const entry = expenseCatMap.get(categoryName) ?? {
        category: categoryName,
        amount: 0,
        count: 0,
      };
      entry.amount += Number(exp.amount ?? 0);
      entry.count += 1;
      expenseCatMap.set(categoryName, entry);
    }
    if (priorDayRefundsTotal > 0) {
      const refundLabel = 'مرتجعات فواتير سابقة';
      const entry = expenseCatMap.get(refundLabel) ?? {
        category: refundLabel,
        amount: 0,
        count: 0,
      };
      entry.amount += priorDayRefundsTotal;
      entry.count += priorDayRefunds.length;
      expenseCatMap.set(refundLabel, entry);
    }
    const expensesByCategory = Array.from(expenseCatMap.values())
      .map((item) => ({
        ...item,
        amount: Math.round(item.amount * 100) / 100,
      }))
      .sort((a, b) => b.amount - a.amount);

    // 3) صافي الخزينة حسب طريقة الدفع / الخزينة (المقبوض / المصروف / الصافي)
    const safeBreakdownMap = new Map<
      string,
      { name: string; amount: number; count: number }
    >();
    const treasuryMap = new Map<
      string,
      { name: string; collected: number; spent: number }
    >();

    const ensureTreasuryRow = (label: string) => {
      let row = treasuryMap.get(label);
      if (!row) {
        row = { name: label, collected: 0, spent: 0 };
        treasuryMap.set(label, row);
      }
      return row;
    };

    for (const pay of validDayPayments) {
      const safeName =
        pay.safe?.name ||
        safeMap.get(pay.safeId) ||
        pay.paymentMethod?.name ||
        methodMap.get(pay.paymentMethodId) ||
        'خزينة';
      const amt = Number(pay.amount ?? 0);

      const safeEntry = safeBreakdownMap.get(safeName) ?? {
        name: safeName,
        amount: 0,
        count: 0,
      };
      safeEntry.amount += amt;
      safeEntry.count += 1;
      safeBreakdownMap.set(safeName, safeEntry);

      ensureTreasuryRow(safeName).collected += amt;
    }

    if (unlinkedPaidTotal > 0) {
      const fallbackName = safeRows[0]?.name || 'الخزينة الرئيسية';
      ensureTreasuryRow(fallbackName).collected += unlinkedPaidTotal;
    }

    for (const exp of dayExpenses) {
      const safeName = exp.safeId ? safeMap.get(exp.safeId) || 'خزينة' : 'غير محدد';
      ensureTreasuryRow(safeName).spent += Number(exp.amount ?? 0);
    }

    for (const ref of priorDayRefunds) {
      const safeName = safeMap.get(ref.safeId) || 'خزينة';
      ensureTreasuryRow(safeName).spent += Number(ref.amount ?? 0);
    }

    const bySafe = Array.from(safeBreakdownMap.values()).sort(
      (a, b) => b.amount - a.amount
    );

    const treasuryByPaymentMethod = Array.from(treasuryMap.values())
      .map((r) => {
        const collected = Math.round(r.collected * 100) / 100;
        const spent = Math.round(r.spent * 100) / 100;
        return {
          name: r.name,
          collected,
          spent,
          net: Math.round((collected - spent) * 100) / 100,
        };
      })
      .filter((r) => r.collected !== 0 || r.spent !== 0)
      .sort((a, b) => Math.abs(b.collected) + Math.abs(b.spent) - (Math.abs(a.collected) + Math.abs(a.spent)));

    // 2.5) المبلغ المطلوب توريده لخزنة المخزن (يشمل المستلزمات المخصومة تلقائياً من الفواتير + فواتير صرف مستلزمات الأطباء)
    // أ) فواتير صرف مستلزمات الأطباء المسجلة في المصروفات
    const doctorDisbursementStoreItems = dayExpenses
      .filter((exp) => {
        const categoryName =
          (exp.categoryId ? categoryMap.get(exp.categoryId) : null) || '';
        return isStoreSupplyTransferExpense(exp.description, categoryName);
      })
      .map((exp) => {
        const meta = parseStoreSupplyTransferMeta(exp.description);
        return {
          id: exp.id,
          expenseVoucherNo: exp.voucherNo,
          disbursementVoucherNo: meta.voucherNumber,
          doctorName: meta.doctorName,
          storePct: meta.storePct,
          centerAmount: meta.centerAmount,
          doctorAmount: meta.doctorAmount,
          safeName:
            (exp.safeId ? safeMap.get(exp.safeId) : null) ||
            meta.sourceSafeName ||
            'خزينة العيادات',
          amount: Math.round(Number(exp.amount ?? 0) * 100) / 100,
          description: meta.cleanText || exp.description || '',
        };
      });

    const doctorDisbursementsTotal =
      Math.round(
        doctorDisbursementStoreItems.reduce((sum, item) => sum + item.amount, 0) * 100
      ) / 100;

    // ب) المستلزمات المخصومة تلقائياً من فواتير الخدمات (SRV-SUP-* صافي بعد استبعاد أي عكس REV-SRV-SUP-*)
    const sourceSafeByRef = new Map<string, string>();
    for (const tx of dayAutoSupplyTxs) {
      const ref = (tx.referenceId || '').trim();
      if (!ref) continue;
      if (ref.startsWith('SRV-SUP-') && tx.type === 'TRANSFER_OUT' && !storeSafeIds.has(tx.safeId)) {
        sourceSafeByRef.set(ref, safeMap.get(tx.safeId) || 'الخزنة النقدية الرئيسية');
      } else if (
        ref.startsWith('REV-SRV-SUP-') &&
        tx.type === 'TRANSFER_IN' &&
        !storeSafeIds.has(tx.safeId)
      ) {
        sourceSafeByRef.set(ref, safeMap.get(tx.safeId) || 'الخزنة النقدية الرئيسية');
      }
    }

    const sameDaySupplyInTxs = dayAutoSupplyTxs.filter(
      (tx) =>
        storeSafeIds.has(tx.safeId) &&
        tx.type === 'TRANSFER_IN' &&
        (tx.referenceId || '').startsWith('SRV-SUP-')
    );
    const sameDaySupplyRevTxs = dayAutoSupplyTxs.filter(
      (tx) =>
        storeSafeIds.has(tx.safeId) &&
        tx.type === 'TRANSFER_OUT' &&
        (tx.referenceId || '').startsWith('REV-SRV-SUP-')
    );

    const sameDayInInvoiceNumbers = new Set(
      sameDaySupplyInTxs.map((tx) => (tx.referenceId || '').replace(/^SRV-SUP-/, ''))
    );
    const sameDayRevInvoiceNumbers = new Set(
      sameDaySupplyRevTxs.map((tx) => (tx.referenceId || '').replace(/^REV-SRV-SUP-/, ''))
    );

    // الفواتير التي خُصمت مستلزماتها وأُرجعت في نفس اليوم تلغي بعضها البعض
    const activeAutoSupplyTxs = sameDaySupplyInTxs.filter((tx) => {
      const invNo = (tx.referenceId || '').replace(/^SRV-SUP-/, '');
      return !sameDayRevInvoiceNumbers.has(invNo);
    });
    const priorDayAutoSupplyReversals = sameDaySupplyRevTxs.filter((tx) => {
      const invNo = (tx.referenceId || '').replace(/^REV-SRV-SUP-/, '');
      return !sameDayInInvoiceNumbers.has(invNo);
    });

    const autoServiceSupplyItems = activeAutoSupplyTxs.map((tx) => {
      const ref = (tx.referenceId || '').trim();
      const invoiceNumber = ref.replace(/^SRV-SUP-/, '');
      const rawNotes = (tx.notes || '').trim();
      const dashIdx = rawNotes.indexOf(' — ');
      const serviceSummary =
        dashIdx >= 0 ? rawNotes.slice(dashIdx + 3).trim() : rawNotes || `مستلزمات فاتورة ${invoiceNumber}`;
      return {
        id: tx.id,
        referenceId: ref,
        invoiceNumber,
        safeName: sourceSafeByRef.get(ref) || 'الخزنة النقدية الرئيسية',
        amount: Math.round(Number(tx.amount ?? 0) * 100) / 100,
        description: serviceSummary,
        createdAt: tx.createdAt ? tx.createdAt.toISOString() : '',
      };
    });

    const autoServiceSuppliesGross =
      Math.round(
        autoServiceSupplyItems.reduce((sum, item) => sum + item.amount, 0) * 100
      ) / 100;
    const autoServiceSuppliesReversalsTotal =
      Math.round(
        priorDayAutoSupplyReversals.reduce((sum, tx) => sum + Number(tx.amount ?? 0), 0) * 100
      ) / 100;
    const autoServiceSuppliesTotal =
      Math.round(
        Math.max(0, autoServiceSuppliesGross - autoServiceSuppliesReversalsTotal) * 100
      ) / 100;

    // تجميع المطلوب توريده حسب خزينة السحب
    const remittanceBySafeMap = new Map<
      string,
      { safeName: string; autoAmount: number; disbursementAmount: number; totalAmount: number }
    >();
    const addRemittanceSafe = (
      safeName: string,
      kind: 'auto' | 'disbursement',
      delta: number
    ) => {
      if (delta === 0) return;
      const entry = remittanceBySafeMap.get(safeName) ?? {
        safeName,
        autoAmount: 0,
        disbursementAmount: 0,
        totalAmount: 0,
      };
      if (kind === 'auto') {
        entry.autoAmount = Math.round((entry.autoAmount + delta) * 100) / 100;
      } else {
        entry.disbursementAmount =
          Math.round((entry.disbursementAmount + delta) * 100) / 100;
      }
      entry.totalAmount =
        Math.round((entry.autoAmount + entry.disbursementAmount) * 100) / 100;
      remittanceBySafeMap.set(safeName, entry);
    };

    for (const item of autoServiceSupplyItems) {
      addRemittanceSafe(item.safeName, 'auto', item.amount);
    }
    for (const revTx of priorDayAutoSupplyReversals) {
      const ref = (revTx.referenceId || '').trim();
      const sName = sourceSafeByRef.get(ref) || 'الخزنة النقدية الرئيسية';
      addRemittanceSafe(sName, 'auto', -Math.abs(Number(revTx.amount ?? 0)));
    }
    for (const item of doctorDisbursementStoreItems) {
      addRemittanceSafe(item.safeName, 'disbursement', item.amount);
    }

    const remittanceBySourceSafe = Array.from(remittanceBySafeMap.values())
      .map((entry) => ({
        ...entry,
        autoAmount: Math.max(0, entry.autoAmount),
        totalAmount: Math.max(0, entry.totalAmount),
      }))
      .filter((entry) => entry.totalAmount > 0)
      .sort((a, b) => b.totalAmount - a.totalAmount);

    const storeSupplyTotal =
      Math.round((autoServiceSuppliesTotal + doctorDisbursementsTotal) * 100) / 100;

    // نص جاهز للنسخ والإرسال عبر واتساب
    const lines = [
      `التقرير اليومي المختصر — ${targetDate}`,
      `────────────────────`,
      `• إجمالي الإيرادات: EGP ${fmtMoney(totalCollected)}`,
      `• إجمالي المصروفات: EGP ${fmtMoney(totalOutflow)}`,
      `• السيولة: EGP ${fmtMoney(netDay)}`,
      `• المطلوب توريده لـ ${storeSafeName}: EGP ${fmtMoney(storeSupplyTotal)}`,
    ];
    if (totalRefunds > 0) {
      lines.push(
        `• المرتجعات المستبعدة (${dayRefunds.length}): EGP ${fmtMoney(totalRefunds)}`
      );
    }
    if (storeSupplyTotal > 0) {
      lines.push(
        '',
        `المبلغ المطلوب توريده لـ ${storeSafeName}: EGP ${fmtMoney(storeSupplyTotal)}`
      );
      if (autoServiceSuppliesTotal > 0) {
        lines.push(
          `• مستلزمات خدمات مخصومة تلقائياً (${autoServiceSupplyItems.length} فاتورة): EGP ${fmtMoney(autoServiceSuppliesTotal)}`
        );
      }
      if (doctorDisbursementsTotal > 0) {
        lines.push(
          `• فواتير صرف مستلزمات للأطباء (${doctorDisbursementStoreItems.length}): EGP ${fmtMoney(doctorDisbursementsTotal)}`
        );
      }
      if (remittanceBySourceSafe.length > 0) {
        for (const s of remittanceBySourceSafe) {
          lines.push(`- يُسحب من ${s.safeName}: EGP ${fmtMoney(s.totalAmount)}`);
        }
      }
      for (const item of doctorDisbursementStoreItems) {
        const docPart = item.doctorName ? ` — د. ${item.doctorName}` : '';
        const refPart = item.disbursementVoucherNo
          ? ` (${item.disbursementVoucherNo})`
          : '';
        const splitPart =
          item.centerAmount !== null && item.doctorAmount !== null
            ? ` [مركز ${fmtMoney(item.centerAmount)} + طبيب ${fmtMoney(item.doctorAmount)}]`
            : '';
        lines.push(
          `  • صرف أطباء: ${item.safeName}${docPart}${refPart}: EGP ${fmtMoney(item.amount)}${splitPart}`
        );
      }
    }
    if (byDoctor.length > 0) {
      lines.push('', 'الإيرادات حسب الطبيب:');
      for (const d of byDoctor) {
        const specPart = d.specialty ? ` — ${d.specialty}` : '';
        lines.push(`- ${d.name}${specPart} (${d.patientCount} مريض): EGP ${fmtMoney(d.amount)}`);
      }
    }
    if (expensesByCategory.length > 0) {
      lines.push('', 'المصروفات:');
      for (const e of expensesByCategory) {
        lines.push(`- ${e.category}: EGP ${fmtMoney(e.amount)}`);
      }
    }
    if (treasuryByPaymentMethod.length > 0) {
      lines.push('', 'صافي الخزينة حسب طريقة الدفع:');
      for (const t of treasuryByPaymentMethod) {
        lines.push(
          `- ${t.name}: مقبوض EGP ${fmtMoney(t.collected)} | مصروف EGP ${fmtMoney(t.spent)} | صافي EGP ${fmtMoney(t.net)}`
        );
      }
    }

    return NextResponse.json({
      date: targetDate,
      summary: {
        invoiceCount: activeDayInvoices.length,
        totalBilled: Math.round(totalBilled * 100) / 100,
        totalCollected,
        totalExpenses: Math.round(totalExpensesOnly * 100) / 100,
        totalOutflow,
        expenseCount: dayExpenses.length,
        totalRefunds: Math.round(totalRefunds * 100) / 100,
        refundCount: dayRefunds.length,
        priorDayRefundCount: priorDayRefunds.length,
        totalOutstandingToday: Math.round(totalOutstandingToday * 100) / 100,
        netDay,
        storeSafeRemittanceTotal: storeSupplyTotal,
      },
      storeSupplySummary: {
        storeSafeName,
        totalAmount: storeSupplyTotal,
        autoServiceSuppliesTotal,
        autoServiceSuppliesCount: autoServiceSupplyItems.length,
        autoServiceSuppliesReversalsTotal,
        doctorDisbursementsTotal,
        doctorDisbursementsCount: doctorDisbursementStoreItems.length,
        count: autoServiceSupplyItems.length + doctorDisbursementStoreItems.length,
        bySourceSafe: remittanceBySourceSafe,
        autoServiceSupplyItems,
        items: doctorDisbursementStoreItems,
      },
      byDoctor,
      expensesByCategory,
      treasuryByPaymentMethod,
      bySafe,
      expenses: dayExpenses.slice(0, 50).map((e) => {
        const meta = parseStoreSupplyTransferMeta(e.description);
        return {
          id: e.id,
          voucherNo: e.voucherNo,
          category: (e.categoryId ? categoryMap.get(e.categoryId) : null) || 'أخرى',
          description: meta.cleanText || e.description || 'مصروف تشغيلي',
          amount: Number(e.amount ?? 0),
          safeName: e.safeId ? safeMap.get(e.safeId) || 'خزينة' : '—',
        };
      }),
      whatsappText: lines.join('\n'),
    });
  } catch (error) {
    console.error('GET /api/finance/daily-report error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل التقرير اليومي المختصر' },
      { status: 500 }
    );
  }
}
