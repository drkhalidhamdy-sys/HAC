import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctors,
  expenseCategories,
  expenses,
  inventoryDoctorDisbursements,
  safes,
  safeTransactions,
  specialExpenseTypes,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  canViewDoctorFinancialDetails,
  canViewSafeBalance,
  hasExplicitSafePermissions,
  hasPermission,
  hasSafePermission,
  resolveEffectivePermissions,
} from '@/lib/permissions';
import { fetchSpecialExpensesContext } from '@/lib/special-expenses';
import { checkDateLockStatus } from '@/lib/period-lock';
import { logAudit, logDeletion } from '@/lib/security';
import { isStoreSupplyTransferExpense } from '@/lib/inventory-types';
import {
  generateNextExpenseVoucherNo,
  normalizeLegacyExpenseVouchers,
} from '@/lib/expense-voucher';

const DEFAULT_EXPENSE_CATEGORIES = [
  'مستلزمات طبية وخامات',
  'كهرباء ومياه ومرافق',
  'إيجار وصيانة',
  'رواتب وأجور',
  'تسويق وإعلانات',
  'مصروفات نثرية وتشغيلية',
];

function hasExpensesAccess(
  role: string,
  permissions: unknown,
  action: 'view' | 'create' | 'edit' | 'delete' = 'view'
) {
  return hasPermission(role, permissions, 'invoices', 'expenses', action);
}

async function ensureDefaultCategories() {
  const existing = await db
    .select()
    .from(expenseCategories)
    .orderBy(asc(expenseCategories.name));

  if (existing.length > 0) return existing;

  return db
    .insert(expenseCategories)
    .values(
      DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
        name,
        parentId: null,
        isActive: true,
      }))
    )
    .returning();
}

async function ensureDefaultSafe() {
  const existingSafes = await db
    .select()
    .from(safes)
    .orderBy(asc(safes.name));

  if (existingSafes.length > 0) return existingSafes;

  const [created] = await db
    .insert(safes)
    .values({
      name: 'الخزينة الرئيسية',
      currentBalance: 0,
      isActive: true,
    })
    .returning();

  return [created];
}

async function findOrCreateCategory(name: string) {
  const [existing] = await db
    .select()
    .from(expenseCategories)
    .where(eq(expenseCategories.name, name))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(expenseCategories)
    .values({ name, parentId: null, isActive: true })
    .returning();
  return created;
}

async function fetchExpensesList(
  categories: { id: string; name: string; parentId: string | null }[]
) {
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const rows = await db
    .select({
      id: expenses.id,
      voucherNo: expenses.voucherNo,
      categoryId: expenses.categoryId,
      categoryName: expenseCategories.name,
      categoryParentId: expenseCategories.parentId,
      safeId: expenses.safeId,
      safeName: safes.name,
      amount: expenses.amount,
      description: expenses.description,
      expenseDate: expenses.expenseDate,
      isRetroactive: expenses.isRetroactive,
      retroactiveRequestId: expenses.retroactiveRequestId,
      recordedById: expenses.recordedById,
      recordedByName: users.fullName,
      recordedBySignature: users.systemSignature,
      createdAt: expenses.createdAt,
    })
    .from(expenses)
    .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
    .leftJoin(safes, eq(expenses.safeId, safes.id))
    .leftJoin(users, eq(expenses.recordedById, users.id))
    .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt))
    .limit(200);

  return rows.map((row) => {
    const parentCat = row.categoryParentId
      ? catMap.get(row.categoryParentId)
      : null;
    return {
      ...row,
      recordedByName:
        row.recordedBySignature?.trim() || row.recordedByName || null,
      mainCategoryId: parentCat ? parentCat.id : row.categoryId,
      mainCategoryName: parentCat
        ? parentCat.name
        : row.categoryName || 'مصروف عام',
      subCategoryId: parentCat ? row.categoryId : null,
      subCategoryName: parentCat ? row.categoryName : null,
    };
  });
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض سجل المصروفات' },
      { status: 403 }
    );
  }

  try {
    await normalizeLegacyExpenseVouchers();
    const [categories, safeRows, specialCtx] = await Promise.all([
      ensureDefaultCategories(),
      ensureDefaultSafe(),
      fetchSpecialExpensesContext(),
    ]);
    const expenseRows = await fetchExpensesList(categories);
    const actorEff = resolveEffectivePermissions(
      auth.dbUser.role,
      auth.dbUser.permissions
    );
    const visibleSafes =
      auth.dbUser.role === 'SUPER_ADMIN' || !hasExplicitSafePermissions(actorEff)
        ? safeRows
        : safeRows.filter((s) =>
            hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, s.id, 'view')
          );

    const allowSafeBalance = canViewSafeBalance(
      auth.dbUser.role,
      auth.dbUser.permissions
    );
    const allowDoctorFinance = canViewDoctorFinancialDetails(
      auth.dbUser.role,
      auth.dbUser.permissions
    );

    const sanitizedSafes = allowSafeBalance
      ? visibleSafes
      : visibleSafes.map((s) => ({ ...s, currentBalance: null }));

    const sanitizedDoctors = allowDoctorFinance
      ? specialCtx.doctors
      : specialCtx.doctors.map((d) => ({
          id: d.id,
          fullName: d.fullName,
          commissionRate: 0,
          totalRevenue: 0,
          doctorEarnedShare: 0,
          totalDoctorExpensesShare: 0,
          totalPaidOut: 0,
          netBalanceDue: 0,
        }));

    return NextResponse.json({
      expenses: expenseRows,
      categories,
      safes: sanitizedSafes,
      specialExpenses: specialCtx.specialExpenses,
      employees: specialCtx.employees,
      doctors: sanitizedDoctors,
      canViewSafeBalance: allowSafeBalance,
      canViewDoctorFinancialDetails: allowDoctorFinance,
    });
  } catch (error) {
    console.error('GET /api/finance/expenses error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل سجل المصروفات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تسجيل المصروفات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const amount = Number(body?.amount || 0);
    const descriptionInput =
      typeof body?.description === 'string' ? body.description.trim() : '';
    const safeId =
      typeof body?.safeId === 'string' && body.safeId.trim()
        ? body.safeId.trim()
        : null;
    const categoryIdInput =
      typeof body?.categoryId === 'string' && body.categoryId.trim()
        ? body.categoryId.trim()
        : '';
    const subCategoryIdInput =
      typeof body?.subCategoryId === 'string' && body.subCategoryId.trim()
        ? body.subCategoryId.trim()
        : '';
    const categoryNameInput =
      typeof body?.categoryName === 'string' && body.categoryName.trim()
        ? body.categoryName.trim()
        : '';
    const specialExpenseId =
      typeof body?.specialExpenseId === 'string' && body.specialExpenseId.trim()
        ? body.specialExpenseId.trim()
        : '';
    const doctorIdInput =
      typeof body?.doctorId === 'string' && body.doctorId.trim()
        ? body.doctorId.trim()
        : '';
    const employeeIdInput =
      typeof body?.employeeId === 'string' && body.employeeId.trim()
        ? body.employeeId.trim()
        : '';
    const employeeNameInput =
      typeof body?.employeeName === 'string' && body.employeeName.trim()
        ? body.employeeName.trim()
        : '';
    const expenseDateInput =
      typeof body?.expenseDate === 'string' && body.expenseDate.trim()
        ? new Date(body.expenseDate)
        : new Date();

    if (!(amount > 0) || !Number.isFinite(amount)) {
      return NextResponse.json(
        { error: 'يرجى إدخال مبلغ صحيح أكبر من الصفر' },
        { status: 400 }
      );
    }
    if (Number.isNaN(expenseDateInput.getTime())) {
      return NextResponse.json(
        { error: 'تاريخ المصروف غير صالح' },
        { status: 400 }
      );
    }

    // Enforce Accounting Period Lock & Daily Safe Closing Lock
    const lockCheck = await checkDateLockStatus({
      targetDate: expenseDateInput,
      safeId,
    });
    if (lockCheck.isLocked) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE',
        entity: 'expenses',
        entityId: safeId || 'no-safe',
        newData: {
          amount,
          targetDate: lockCheck.targetYmd,
          lockSource: lockCheck.lockSource,
          lockedUntilDate: lockCheck.lockedUntilDate,
          description: descriptionInput,
        },
      });
      return NextResponse.json(
        {
          error: lockCheck.lockReason,
          code: 'PERIOD_LOCKED',
          lockedUntilDate: lockCheck.lockedUntilDate,
        },
        { status: 423 }
      );
    }

    let resolvedCategoryId = '';
    let resolvedCategoryLabel = categoryNameInput;
    let finalDescription = descriptionInput;

    if (specialExpenseId) {
      const [specialType] = await db
        .select()
        .from(specialExpenseTypes)
        .where(eq(specialExpenseTypes.id, specialExpenseId))
        .limit(1);

      if (!specialType || !specialType.isActive) {
        return NextResponse.json(
          { error: 'المصروف الخاص المختار غير موجود أو غير نشط' },
          { status: 400 }
        );
      }

      if (specialType.kind === 'EMPLOYEE_ADVANCE') {
        let resolvedEmployeeName = employeeNameInput;
        if (employeeIdInput) {
          const [emp] = await db
            .select({ id: users.id, fullName: users.fullName })
            .from(users)
            .where(eq(users.id, employeeIdInput))
            .limit(1);
          if (!emp) {
            return NextResponse.json(
              { error: 'الموظف المختار غير موجود في النظام' },
              { status: 400 }
            );
          }
          resolvedEmployeeName = emp.fullName;
        }
        if (!resolvedEmployeeName) {
          return NextResponse.json(
            { error: 'يرجى اختيار الموظف لصرف السلفة' },
            { status: 400 }
          );
        }

        const cat = await findOrCreateCategory('الرواتب والسلف والمكافآت');
        resolvedCategoryId = cat.id;
        resolvedCategoryLabel = cat.name;
        finalDescription = `[HR_ADVANCE:${resolvedEmployeeName}] سلفة موظف: ${resolvedEmployeeName}${
          descriptionInput ? ` - ${descriptionInput}` : ''
        }`;
      } else if (specialType.kind === 'DOCTOR_PAYOUT') {
        if (!doctorIdInput) {
          return NextResponse.json(
            { error: 'يرجى اختيار الطبيب لصرف مستحقاته' },
            { status: 400 }
          );
        }
        const [doc] = await db
          .select({ id: doctors.id, fullName: doctors.fullName })
          .from(doctors)
          .where(eq(doctors.id, doctorIdInput))
          .limit(1);
        if (!doc) {
          return NextResponse.json(
            { error: 'الطبيب المختار غير موجود في النظام' },
            { status: 400 }
          );
        }

        const cat = await findOrCreateCategory('دفعات ومستحقات أطباء');
        resolvedCategoryId = cat.id;
        resolvedCategoryLabel = cat.name;
        finalDescription = `[DOC_PAYOUT:${doc.id}] صرف مستحقات د. ${doc.fullName}${
          descriptionInput ? ` - ${descriptionInput}` : ''
        }`;
      } else {
        // SHARED_SPLIT: مصروف خاص مشترك بنسبة بين المركز والطبيب
        if (!doctorIdInput) {
          return NextResponse.json(
            { error: 'يرجى اختيار الطبيب المرتبط بهذا المصروف الخاص' },
            { status: 400 }
          );
        }
        const [doc] = await db
          .select({ id: doctors.id, fullName: doctors.fullName })
          .from(doctors)
          .where(eq(doctors.id, doctorIdInput))
          .limit(1);
        if (!doc) {
          return NextResponse.json(
            { error: 'الطبيب المختار غير موجود في النظام' },
            { status: 400 }
          );
        }

        const overrideCenterPct =
          body?.centerSharePercent !== undefined && body?.centerSharePercent !== null
            ? Number(body.centerSharePercent)
            : Number(specialType.centerSharePercent ?? 50);

        const centerPct = Number(
          Math.min(100, Math.max(0, Number.isFinite(overrideCenterPct) ? overrideCenterPct : 50)).toFixed(2)
        );
        const centerAmount = Number(((amount * centerPct) / 100).toFixed(2));
        const doctorAmount = Number((amount - centerAmount).toFixed(2));

        const cat = await findOrCreateCategory(specialType.name);
        resolvedCategoryId = cat.id;
        resolvedCategoryLabel = cat.name;
        finalDescription = `[DOC_EXP:${doc.id}|CENTER:${centerAmount}|DOC:${doctorAmount}|PCT:${centerPct}%] ${
          specialType.name
        } - د. ${doc.fullName}${descriptionInput ? ` (${descriptionInput})` : ''}`;
      }
    } else {
      if (!descriptionInput) {
        return NextResponse.json(
          { error: 'يرجى كتابة بيان / سبب المصروف' },
          { status: 400 }
        );
      }

      const preferredCategoryId = subCategoryIdInput || categoryIdInput;
      resolvedCategoryId = preferredCategoryId;

      if (resolvedCategoryId && resolvedCategoryId !== '__new__') {
        const [foundCat] = await db
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.id, resolvedCategoryId))
          .limit(1);
        if (!foundCat) {
          resolvedCategoryId = '';
        } else {
          resolvedCategoryLabel = foundCat.name;
          if (foundCat.parentId) {
            const [parentCat] = await db
              .select()
              .from(expenseCategories)
              .where(eq(expenseCategories.id, foundCat.parentId))
              .limit(1);
            if (parentCat) {
              resolvedCategoryLabel = `${parentCat.name} / ${foundCat.name}`;
            }
          }
        }
      }

      if (!resolvedCategoryId || resolvedCategoryId === '__new__') {
        const targetName = resolvedCategoryLabel || 'مصروفات نثرية وتشغيلية';
        const cat = await findOrCreateCategory(targetName);
        resolvedCategoryId = cat.id;
        resolvedCategoryLabel = cat.name;
      }
    }

    if (safeId && auth.dbUser.role !== 'SUPER_ADMIN') {
      const actorEff = resolveEffectivePermissions(
        auth.dbUser.role,
        auth.dbUser.permissions
      );
      if (hasExplicitSafePermissions(actorEff)) {
        const canSpendFromSafe =
          hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'create') ||
          hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'edit');
        if (!canSpendFromSafe) {
          return NextResponse.json(
            { error: 'ليس لديك صلاحية الصرف من هذه الخزنة' },
            { status: 403 }
          );
        }
      }
    }

    const created = await db.transaction(async (tx) => {
      if (safeId) {
        const [safe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, safeId))
          .limit(1);
        if (!safe) {
          throw new Error('الخزينة المختارة غير موجودة');
        }
        if (!safe.isActive) {
          throw new Error('لا يمكن الصرف من خزينة مغلقة حالياً');
        }

        const before = Number(safe.currentBalance ?? 0);
        const after = Number((before - amount).toFixed(2));

        await tx
          .update(safes)
          .set({ currentBalance: after })
          .where(eq(safes.id, safe.id));

        await tx.insert(safeTransactions).values({
          safeId: safe.id,
          userId: auth.dbUser.id,
          type: 'EXPENSE',
          amount,
          balanceBefore: before,
          balanceAfter: after,
          notes: `[مصروف: ${resolvedCategoryLabel}] ${finalDescription}`,
        });
      }

      const voucherNo = await generateNextExpenseVoucherNo(tx);
      const [expenseRow] = await tx
        .insert(expenses)
        .values({
          voucherNo,
          categoryId: resolvedCategoryId,
          safeId,
          amount,
          description: finalDescription,
          expenseDate: expenseDateInput,
          isRetroactive: lockCheck.isBackdated,
          recordedById: auth.dbUser.id,
        })
        .returning();

      return expenseRow;
    });

    if (lockCheck.isBackdated) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'BACKDATED_EXPENSE_CREATE',
        entity: 'expenses',
        entityId: created.id,
        newData: {
          voucherNo: created.voucherNo,
          amount: created.amount,
          effectiveDate: lockCheck.targetYmd,
          recordedDate: lockCheck.todayYmd,
          safeId: created.safeId,
          description: created.description,
          isRetroactive: true,
        },
      });
    }

    revalidatePath('/dashboard/invoices/expenses');
    revalidatePath('/dashboard/invoices/revenue-expenses');
    revalidatePath('/dashboard/invoices/period-lock');
    revalidatePath('/dashboard/invoices/doctor-expenses');
    revalidatePath('/dashboard/invoices/daily-report');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/hr/payroll');
    revalidatePath('/dashboard/hr');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/finance');
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true, expense: created }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/finance/expenses error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'تعذر تسجيل المصروف' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف المصروفات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف المصروف مطلوب' }, { status: 400 });
    }

    const [expPreview] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.id, id))
      .limit(1);

    if (!expPreview) {
      return NextResponse.json({ error: 'سند المصروف غير موجود' }, { status: 404 });
    }

    const [linkedDisbursement] = await db
      .select({
        id: inventoryDoctorDisbursements.id,
        voucherNumber: inventoryDoctorDisbursements.voucherNumber,
      })
      .from(inventoryDoctorDisbursements)
      .where(eq(inventoryDoctorDisbursements.centerExpenseId, expPreview.id))
      .limit(1);

    if (linkedDisbursement || isStoreSupplyTransferExpense(expPreview.description)) {
      return NextResponse.json(
        {
          error: linkedDisbursement
            ? `هذا المصروف مرتبط تلقائياً بفاتورة صرف مستلزمات الطبيب (${linkedDisbursement.voucherNumber}) وتوريد قيمتها لخزينة المخزن؛ لإلغائه يرجى إلغاء فاتورة الصرف الأصلية من شاشة «صرف مستلزمات للأطباء» ليتم تسوية الخزينتين والمخزون تلقائياً.`
            : 'هذا المصروف مرتبط بتوريد مستلزمات لخزينة المخزن؛ يرجى إلغاء فاتورة صرف المستلزمات الأصلية من قسم المخزن.',
        },
        { status: 400 }
      );
    }

    const deleteLockCheck = await checkDateLockStatus({
      targetDate: expPreview.expenseDate,
      safeId: expPreview.safeId,
    });
    if (deleteLockCheck.isLocked) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE',
        entity: 'expenses',
        entityId: expPreview.id,
        oldData: {
          voucherNo: expPreview.voucherNo,
          amount: expPreview.amount,
          expenseDate: deleteLockCheck.targetYmd,
        },
        newData: {
          lockSource: deleteLockCheck.lockSource,
          lockedUntilDate: deleteLockCheck.lockedUntilDate,
        },
      });
      return NextResponse.json(
        {
          error:
            'لا يمكن حذف مصروف ضمن فترة مقفلة منعاً للتعديل الصامت؛ يرجى رفع طلب «تسوية / عكس مصروف» بأثر رجعي لاعتماد المدير العام.',
          code: 'PERIOD_LOCKED',
          lockedUntilDate: deleteLockCheck.lockedUntilDate,
        },
        { status: 423 }
      );
    }

    await db.transaction(async (tx) => {
      const [exp] = await tx
        .select()
        .from(expenses)
        .where(eq(expenses.id, id))
        .limit(1);

      if (!exp) {
        throw new Error('سند المصروف غير موجود');
      }

      if (exp.safeId && Number(exp.amount) > 0) {
        const [safe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, exp.safeId))
          .limit(1);

        if (safe) {
          const amt = Number(exp.amount);
          const before = Number(safe.currentBalance ?? 0);
          const after = Number((before + amt).toFixed(2));

          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, safe.id));

          await tx.insert(safeTransactions).values({
            safeId: safe.id,
            userId: auth.dbUser.id,
            type: 'INCOME',
            amount: amt,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: exp.id,
            notes: `[إلغاء مصروف ${exp.voucherNo}] ${exp.description || ''}`.trim(),
          });
        }
      }

      await tx.delete(expenses).where(eq(expenses.id, id));
    });

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'expenses',
      entityId: expPreview.id,
      snapshot: expPreview,
      reason: 'إلغاء وحذف سند مصروف من فترة مفتوحة',
    });

    revalidatePath('/dashboard/invoices/expenses');
    revalidatePath('/dashboard/invoices/revenue-expenses');
    revalidatePath('/dashboard/invoices/period-lock');
    revalidatePath('/dashboard/invoices/doctor-expenses');
    revalidatePath('/dashboard/invoices/daily-report');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/hr/payroll');
    revalidatePath('/dashboard/hr');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/finance');
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('DELETE /api/finance/expenses error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'تعذر إلغاء سند المصروف' },
      { status: 500 }
    );
  }
}
