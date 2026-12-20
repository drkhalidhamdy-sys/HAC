import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  expenseCategories,
  expenses,
  governmentTaxInsurance,
  invoices,
  safes,
  safeTransactions,
  users,
} from '@/db/schema.ts';
import {
  cleanDateIso,
  cleanText,
  computeDaysUntil,
  parseMoney,
  parseNonNegInt,
  requireGovernmentAuth,
} from '@/lib/government-auth';
import { generateNextExpenseVoucherNo } from '@/lib/expense-voucher';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_TYPES = new Set([
  'VAT',
  'INCOME_TAX',
  'WITHHOLDING_TAX',
  'SOCIAL_INSURANCE',
  'PAYROLL_TAX',
  'STAMP_TAX',
]);

const ALLOWED_STATUSES = new Set(['PENDING', 'PARTIAL', 'PAID', 'OVERDUE']);

export async function GET(req: Request) {
  const auth = await requireGovernmentAuth(req, 'taxes-insurance', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [records, invoiceRows, staffRows, safeRows] = await Promise.all([
      db.select().from(governmentTaxInsurance).orderBy(desc(governmentTaxInsurance.dueDate)),
      db
        .select({
          tax: invoices.tax,
          subtotal: invoices.subtotal,
          totalAmount: invoices.totalAmount,
          status: invoices.status,
          createdAt: invoices.createdAt,
        })
        .from(invoices),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          department: users.department,
          jobTitle: users.jobTitle,
          baseSalary: users.baseSalary,
          isActive: users.isActive,
        })
        .from(users),
      db.select().from(safes).where(eq(safes.isActive, true)),
    ]);

    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currentYear = now.getFullYear();

    let monthlyInvoiceTax = 0;
    let ytdInvoiceTax = 0;
    let monthlyTaxableSales = 0;

    for (const inv of invoiceRows) {
      if (inv.status === 'CANCELLED') continue;
      const d = new Date(inv.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (d.getFullYear() === currentYear) {
        ytdInvoiceTax += Number(inv.tax || 0);
      }
      if (key === currentMonthKey) {
        monthlyInvoiceTax += Number(inv.tax || 0);
        monthlyTaxableSales += Number(inv.subtotal || 0);
      }
    }

    const activeStaff = staffRows.filter((u) => u.isActive);
    const totalMonthlySalaries = activeStaff.reduce(
      (sum, u) => sum + Math.max(0, Number(u.baseSalary || 0)),
      0
    );
    // Egyptian Social Insurance standard reference rates: 18.75% employer + 11% employee
    const estimatedEmployerShare = Number((totalMonthlySalaries * 0.1875).toFixed(2));
    const estimatedEmployeeShare = Number((totalMonthlySalaries * 0.11).toFixed(2));
    const estimatedTotalInsurance = Number(
      (estimatedEmployerShare + estimatedEmployeeShare).toFixed(2)
    );

    const enrichedRecords = records.map((rec) => {
      const daysUntilDue = computeDaysUntil(rec.dueDate);
      const effectiveStatus =
        rec.status === 'PAID'
          ? 'PAID'
          : daysUntilDue !== null && daysUntilDue < 0
          ? 'OVERDUE'
          : rec.status;
      return {
        ...rec,
        daysUntilDue,
        effectiveStatus,
      };
    });

    return NextResponse.json({
      records: enrichedRecords,
      integration: {
        currentMonthKey,
        monthlyInvoiceTax: Number(monthlyInvoiceTax.toFixed(2)),
        ytdInvoiceTax: Number(ytdInvoiceTax.toFixed(2)),
        monthlyTaxableSales: Number(monthlyTaxableSales.toFixed(2)),
        activeStaffCount: activeStaff.length,
        totalMonthlySalaries: Number(totalMonthlySalaries.toFixed(2)),
        estimatedEmployerShare,
        estimatedEmployeeShare,
        estimatedTotalInsurance,
      },
      safes: safeRows.map((s) => ({
        id: s.id,
        name: s.name,
        currentBalance: Number(s.currentBalance || 0),
      })),
    });
  } catch (error) {
    console.error('GET /api/government/taxes-insurance error:', error);
    return NextResponse.json({ error: 'تعذر جلب سجلات الضرائب والتأمينات' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireGovernmentAuth(req, 'taxes-insurance', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const title = cleanText(body?.title, 200);
    const periodLabel = cleanText(body?.periodLabel, 60);
    const dueDate = cleanDateIso(body?.dueDate);

    if (!title || !periodLabel || !dueDate) {
      return NextResponse.json(
        { error: 'العنوان والفترة وتاريخ الاستحقاق حقول مطلوبة' },
        { status: 400 }
      );
    }

    const recordType = ALLOWED_TYPES.has(String(body?.recordType))
      ? String(body.recordType)
      : 'SOCIAL_INSURANCE';
    const employeeShare = parseMoney(body?.employeeShare, 0);
    const employerShare = parseMoney(body?.employerShare, 0);
    const explicitAmount = parseMoney(body?.amount, 0);
    const amount = explicitAmount > 0 ? explicitAmount : Number((employeeShare + employerShare).toFixed(2));
    const paidAmount = Math.min(amount, parseMoney(body?.paidAmount, 0));
    const status = ALLOWED_STATUSES.has(String(body?.status))
      ? String(body.status)
      : paidAmount >= amount && amount > 0
      ? 'PAID'
      : paidAmount > 0
      ? 'PARTIAL'
      : 'PENDING';

    const [created] = await db
      .insert(governmentTaxInsurance)
      .values({
        recordType,
        title,
        periodLabel,
        authorityName: cleanText(body?.authorityName, 160),
        referenceNumber: cleanText(body?.referenceNumber, 120),
        dueDate,
        paidDate: status === 'PAID' ? cleanDateIso(body?.paidDate) || new Date().toISOString().slice(0, 10) : cleanDateIso(body?.paidDate),
        employeeCount: parseNonNegInt(body?.employeeCount, 0),
        employeeShare,
        employerShare,
        amount,
        paidAmount,
        status,
        notes: cleanText(body?.notes, 1000),
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_GOVERNMENT_TAX_INSURANCE',
      entity: 'GovernmentTaxInsurance',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ record: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/government/taxes-insurance error:', error);
    return NextResponse.json({ error: 'تعذر حفظ سجل الضرائب والتأمينات' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireGovernmentAuth(req, 'taxes-insurance', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = cleanText(body?.id, 100);
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentTaxInsurance)
      .where(eq(governmentTaxInsurance.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    // Optional atomic settlement to Accounting (Safe + Expense Voucher)
    if (body?.action === 'SETTLE_AND_POST_EXPENSE') {
      const safeId = cleanText(body?.safeId, 100);
      const settleAmount = parseMoney(body?.paidAmount ?? existing.amount, existing.amount);
      if (settleAmount <= 0) {
        return NextResponse.json({ error: 'المبلغ المسدد يجب أن يكون أكبر من صفر' }, { status: 400 });
      }
      if (existing.expenseId) {
        return NextResponse.json(
          { error: 'تم ترحيل هذا السجل كمصروف مسبقاً في الحسابات' },
          { status: 409 }
        );
      }

      const paidDate = cleanDateIso(body?.paidDate) || new Date().toISOString().slice(0, 10);

      const updated = await db.transaction(async (tx) => {
        let linkedExpenseId: string | null = existing.expenseId;
        let linkedSafeId: string | null = existing.safeId;

        if (safeId) {
          const [safe] = await tx.select().from(safes).where(eq(safes.id, safeId));
          if (!safe || !safe.isActive) {
            throw new Error('SAFE_NOT_FOUND');
          }

          // Find or create Government Taxes & Insurance expense category
          const allCats = await tx.select().from(expenseCategories);
          let govCat = allCats.find(
            (c) =>
              !c.parentId &&
              (c.name.includes('ضرائب') || c.name.includes('تأمينات') || c.name.includes('حكوم'))
          );
          if (!govCat) {
            const [newCat] = await tx
              .insert(expenseCategories)
              .values({ name: 'ضرائب وتأمينات ورسوم حكومية', isActive: true })
              .returning();
            govCat = newCat;
          }

          const voucherNo = await generateNextExpenseVoucherNo(tx);
          const [exp] = await tx
            .insert(expenses)
            .values({
              voucherNo,
              categoryId: govCat.id,
              safeId: safe.id,
              amount: settleAmount,
              description: `[GOV_TAX] ${existing.title} — الفترة ${existing.periodLabel}${
                existing.referenceNumber ? ` (مرجع: ${existing.referenceNumber})` : ''
              }`,
              expenseDate: new Date(`${paidDate}T12:00:00Z`),
              recordedById: auth.dbUser!.id,
            })
            .returning();

          const balanceBefore = Number(safe.currentBalance || 0);
          const balanceAfter = Number((balanceBefore - settleAmount).toFixed(2));

          await tx
            .update(safes)
            .set({ currentBalance: balanceAfter })
            .where(eq(safes.id, safe.id));

          await tx.insert(safeTransactions).values({
            safeId: safe.id,
            userId: auth.dbUser!.id,
            type: 'EXPENSE',
            amount: -settleAmount,
            balanceBefore,
            balanceAfter,
            referenceId: exp.id,
            notes: `سداد ${existing.title} (${existing.periodLabel})`,
          });

          linkedExpenseId = exp.id;
          linkedSafeId = safe.id;
        }

        const totalPaid = Number(
          Math.min(existing.amount, Number(existing.paidAmount || 0) + settleAmount).toFixed(2)
        );
        const nextStatus = totalPaid >= existing.amount ? 'PAID' : 'PARTIAL';

        const [row] = await tx
          .update(governmentTaxInsurance)
          .set({
            paidAmount: totalPaid,
            paidDate,
            status: nextStatus,
            safeId: linkedSafeId,
            expenseId: linkedExpenseId,
            updatedAt: new Date(),
          })
          .where(eq(governmentTaxInsurance.id, id))
          .returning();

        return row;
      });

      await logAudit({
        userId: auth.dbUser!.id,
        action: 'SETTLE_GOVERNMENT_TAX_INSURANCE',
        entity: 'GovernmentTaxInsurance',
        entityId: id,
        oldData: existing,
        newData: updated,
      });

      return NextResponse.json({ record: updated });
    }

    const nextAmount = body?.amount !== undefined ? parseMoney(body.amount, existing.amount) : existing.amount;
    const nextPaid =
      body?.paidAmount !== undefined
        ? Math.min(nextAmount, parseMoney(body.paidAmount, existing.paidAmount))
        : existing.paidAmount;
    const nextStatus =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const [updated] = await db
      .update(governmentTaxInsurance)
      .set({
        title: body?.title !== undefined ? cleanText(body.title, 200) || existing.title : existing.title,
        recordType:
          body?.recordType !== undefined && ALLOWED_TYPES.has(String(body.recordType))
            ? String(body.recordType)
            : existing.recordType,
        periodLabel:
          body?.periodLabel !== undefined
            ? cleanText(body.periodLabel, 60) || existing.periodLabel
            : existing.periodLabel,
        authorityName:
          body?.authorityName !== undefined
            ? cleanText(body.authorityName, 160)
            : existing.authorityName,
        referenceNumber:
          body?.referenceNumber !== undefined
            ? cleanText(body.referenceNumber, 120)
            : existing.referenceNumber,
        dueDate: body?.dueDate !== undefined ? cleanDateIso(body.dueDate) || existing.dueDate : existing.dueDate,
        paidDate:
          nextStatus === 'PAID'
            ? cleanDateIso(body?.paidDate) || existing.paidDate || new Date().toISOString().slice(0, 10)
            : body?.paidDate !== undefined
            ? cleanDateIso(body.paidDate)
            : existing.paidDate,
        employeeCount:
          body?.employeeCount !== undefined
            ? parseNonNegInt(body.employeeCount, existing.employeeCount)
            : existing.employeeCount,
        employeeShare:
          body?.employeeShare !== undefined
            ? parseMoney(body.employeeShare, existing.employeeShare)
            : existing.employeeShare,
        employerShare:
          body?.employerShare !== undefined
            ? parseMoney(body.employerShare, existing.employerShare)
            : existing.employerShare,
        amount: nextAmount,
        paidAmount: nextStatus === 'PAID' && body?.paidAmount === undefined ? nextAmount : nextPaid,
        status: nextStatus,
        notes: body?.notes !== undefined ? cleanText(body.notes, 1000) : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(governmentTaxInsurance.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_GOVERNMENT_TAX_INSURANCE',
      entity: 'GovernmentTaxInsurance',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ record: updated });
  } catch (error: any) {
    if (error?.message === 'SAFE_NOT_FOUND') {
      return NextResponse.json({ error: 'الخزينة المختارة غير موجودة أو غير نشطة' }, { status: 400 });
    }
    console.error('PATCH /api/government/taxes-insurance error:', error);
    return NextResponse.json({ error: 'تعذر تحديث سجل الضرائب والتأمينات' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireGovernmentAuth(req, 'taxes-insurance', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = cleanText(searchParams.get('id'), 100);
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentTaxInsurance)
      .where(eq(governmentTaxInsurance.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    await db.delete(governmentTaxInsurance).where(eq(governmentTaxInsurance.id, id));

    await Promise.all([
      logAudit({
        userId: auth.dbUser!.id,
        action: 'DELETE_GOVERNMENT_TAX_INSURANCE',
        entity: 'GovernmentTaxInsurance',
        entityId: id,
        oldData: existing,
      }),
      logDeletion({
        userId: auth.dbUser!.id,
        entity: 'GovernmentTaxInsurance',
        entityId: id,
        snapshot: existing,
        reason: 'حذف سجل ضرائب أو تأمينات',
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/government/taxes-insurance error:', error);
    return NextResponse.json({ error: 'تعذر حذف السجل' }, { status: 500 });
  }
}
