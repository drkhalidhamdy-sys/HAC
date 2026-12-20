import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  governmentTaxFileProfile,
  governmentTaxFilings,
  invoices,
} from '@/db/schema.ts';
import {
  cleanDateIso,
  cleanText,
  computeDaysUntil,
  parseMoney,
  requireGovernmentAuth,
} from '@/lib/government-auth';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_ETA_STATUSES = new Set(['ACTIVE', 'IN_PROGRESS', 'NOT_REGISTERED']);
const ALLOWED_FILING_TYPES = new Set([
  'VAT_MONTHLY',
  'INCOME_ANNUAL',
  'WITHHOLDING_QUARTERLY',
  'PAYROLL_QUARTERLY',
  'E_INVOICE_BATCH',
]);
const ALLOWED_FILING_STATUSES = new Set(['DRAFT', 'SUBMITTED', 'PAID', 'LATE']);

export async function GET(req: Request) {
  const auth = await requireGovernmentAuth(req, 'tax-file', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [[profileRow], [centerRow], filingRows, invoiceRows] = await Promise.all([
      db.select().from(governmentTaxFileProfile).where(eq(governmentTaxFileProfile.id, 'default')),
      db.select().from(centerSettings).where(eq(centerSettings.id, 'default')),
      db.select().from(governmentTaxFilings).orderBy(desc(governmentTaxFilings.dueDate)),
      db
        .select({
          subtotal: invoices.subtotal,
          tax: invoices.tax,
          totalAmount: invoices.totalAmount,
          status: invoices.status,
          createdAt: invoices.createdAt,
        })
        .from(invoices),
    ]);

    const now = new Date();
    const currentYear = now.getFullYear();
    let ytdInvoicesCount = 0;
    let ytdTaxableSales = 0;
    let ytdTaxCollected = 0;

    for (const inv of invoiceRows) {
      if (inv.status === 'CANCELLED') continue;
      if (new Date(inv.createdAt).getFullYear() === currentYear) {
        ytdInvoicesCount += 1;
        ytdTaxableSales += Number(inv.subtotal || 0);
        ytdTaxCollected += Number(inv.tax || 0);
      }
    }

    const profile = profileRow || {
      id: 'default',
      taxRegistrationNumber: centerRow?.taxNumber || '',
      taxCardNumber: '',
      taxCardIssueDate: null,
      taxCardExpiryDate: null,
      commercialRegisterNumber: '',
      commercialRegisterExpiry: null,
      taxOfficeName: '',
      activityCode: '',
      eInvoiceStatus: 'IN_PROGRESS',
      eReceiptStatus: 'IN_PROGRESS',
      etaRegistrationDate: null,
      accountantName: '',
      accountantPhone: '',
      notes: '',
    };

    const filings = filingRows.map((f) => {
      const daysUntilDue = computeDaysUntil(f.dueDate);
      const effectiveStatus =
        f.status === 'SUBMITTED' || f.status === 'PAID'
          ? f.status
          : daysUntilDue !== null && daysUntilDue < 0
          ? 'LATE'
          : f.status;
      return {
        ...f,
        daysUntilDue,
        effectiveStatus,
      };
    });

    return NextResponse.json({
      profile,
      filings,
      invoiceTaxSummary: {
        year: currentYear,
        ytdInvoicesCount,
        ytdTaxableSales: Number(ytdTaxableSales.toFixed(2)),
        ytdTaxCollected: Number(ytdTaxCollected.toFixed(2)),
        defaultTaxRate: Number(centerRow?.defaultTaxRate || 0),
        centerName: centerRow?.centerName || '',
      },
    });
  } catch (error) {
    console.error('GET /api/government/tax-file error:', error);
    return NextResponse.json({ error: 'تعذر جلب بيانات الملف الضريبي' }, { status: 500 });
  }
}

// PUT: Save/Update the center's Tax File Profile (and sync taxNumber to centerSettings)
export async function PUT(req: Request) {
  const auth = await requireGovernmentAuth(req, 'tax-file', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const taxRegistrationNumber = cleanText(body?.taxRegistrationNumber, 80);
    const eInvoiceStatus = ALLOWED_ETA_STATUSES.has(String(body?.eInvoiceStatus))
      ? String(body.eInvoiceStatus)
      : 'IN_PROGRESS';
    const eReceiptStatus = ALLOWED_ETA_STATUSES.has(String(body?.eReceiptStatus))
      ? String(body.eReceiptStatus)
      : 'IN_PROGRESS';

    const payload = {
      id: 'default',
      taxRegistrationNumber,
      taxCardNumber: cleanText(body?.taxCardNumber, 80),
      taxCardIssueDate: cleanDateIso(body?.taxCardIssueDate),
      taxCardExpiryDate: cleanDateIso(body?.taxCardExpiryDate),
      commercialRegisterNumber: cleanText(body?.commercialRegisterNumber, 80),
      commercialRegisterExpiry: cleanDateIso(body?.commercialRegisterExpiry),
      taxOfficeName: cleanText(body?.taxOfficeName, 160),
      activityCode: cleanText(body?.activityCode, 60),
      eInvoiceStatus,
      eReceiptStatus,
      etaRegistrationDate: cleanDateIso(body?.etaRegistrationDate),
      accountantName: cleanText(body?.accountantName, 160),
      accountantPhone: cleanText(body?.accountantPhone, 50),
      notes: cleanText(body?.notes, 1000),
      updatedAt: new Date(),
    };

    const [existing] = await db
      .select()
      .from(governmentTaxFileProfile)
      .where(eq(governmentTaxFileProfile.id, 'default'));

    let saved;
    if (existing) {
      const [row] = await db
        .update(governmentTaxFileProfile)
        .set(payload)
        .where(eq(governmentTaxFileProfile.id, 'default'))
        .returning();
      saved = row;
    } else {
      const [row] = await db.insert(governmentTaxFileProfile).values(payload).returning();
      saved = row;
    }

    // Sync tax registration number to center_settings when provided
    if (taxRegistrationNumber) {
      await db
        .update(centerSettings)
        .set({ taxNumber: taxRegistrationNumber, updatedAt: new Date() })
        .where(eq(centerSettings.id, 'default'));
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_TAX_FILE_PROFILE',
      entity: 'GovernmentTaxFileProfile',
      entityId: 'default',
      oldData: existing || null,
      newData: saved,
    });

    return NextResponse.json({ profile: saved });
  } catch (error) {
    console.error('PUT /api/government/tax-file error:', error);
    return NextResponse.json({ error: 'تعذر حفظ بيانات البطاقة والملف الضريبي' }, { status: 500 });
  }
}

// POST: Create a new tax filing record
export async function POST(req: Request) {
  const auth = await requireGovernmentAuth(req, 'tax-file', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const periodLabel = cleanText(body?.periodLabel, 80);
    const dueDate = cleanDateIso(body?.dueDate);
    if (!periodLabel || !dueDate) {
      return NextResponse.json(
        { error: 'الفترة الضريبية وتاريخ استحقاق الإقرار مطلوبان' },
        { status: 400 }
      );
    }

    const filingType = ALLOWED_FILING_TYPES.has(String(body?.filingType))
      ? String(body.filingType)
      : 'VAT_MONTHLY';
    const status = ALLOWED_FILING_STATUSES.has(String(body?.status))
      ? String(body.status)
      : 'DRAFT';

    const [created] = await db
      .insert(governmentTaxFilings)
      .values({
        filingType,
        periodLabel,
        filingDate:
          cleanDateIso(body?.filingDate) ||
          (status === 'SUBMITTED' || status === 'PAID' ? new Date().toISOString().slice(0, 10) : null),
        dueDate,
        taxableAmount: parseMoney(body?.taxableAmount, 0),
        taxDueAmount: parseMoney(body?.taxDueAmount, 0),
        submissionRef: cleanText(body?.submissionRef, 120),
        status,
        notes: cleanText(body?.notes, 1000),
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_TAX_FILING',
      entity: 'GovernmentTaxFiling',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ filing: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/government/tax-file error:', error);
    return NextResponse.json({ error: 'تعذر حفظ الإقرار الضريبي' }, { status: 500 });
  }
}

// PATCH: Update a tax filing record
export async function PATCH(req: Request) {
  const auth = await requireGovernmentAuth(req, 'tax-file', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = cleanText(body?.id, 100);
    if (!id) return NextResponse.json({ error: 'معرّف الإقرار مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentTaxFilings)
      .where(eq(governmentTaxFilings.id, id));
    if (!existing) return NextResponse.json({ error: 'الإقرار غير موجود' }, { status: 404 });

    const nextStatus =
      body?.status !== undefined && ALLOWED_FILING_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const [updated] = await db
      .update(governmentTaxFilings)
      .set({
        filingType:
          body?.filingType !== undefined && ALLOWED_FILING_TYPES.has(String(body.filingType))
            ? String(body.filingType)
            : existing.filingType,
        periodLabel:
          body?.periodLabel !== undefined
            ? cleanText(body.periodLabel, 80) || existing.periodLabel
            : existing.periodLabel,
        dueDate:
          body?.dueDate !== undefined ? cleanDateIso(body.dueDate) || existing.dueDate : existing.dueDate,
        filingDate:
          body?.filingDate !== undefined
            ? cleanDateIso(body.filingDate)
            : (nextStatus === 'SUBMITTED' || nextStatus === 'PAID') && !existing.filingDate
            ? new Date().toISOString().slice(0, 10)
            : existing.filingDate,
        taxableAmount:
          body?.taxableAmount !== undefined
            ? parseMoney(body.taxableAmount, existing.taxableAmount)
            : existing.taxableAmount,
        taxDueAmount:
          body?.taxDueAmount !== undefined
            ? parseMoney(body.taxDueAmount, existing.taxDueAmount)
            : existing.taxDueAmount,
        submissionRef:
          body?.submissionRef !== undefined
            ? cleanText(body.submissionRef, 120)
            : existing.submissionRef,
        status: nextStatus,
        notes: body?.notes !== undefined ? cleanText(body.notes, 1000) : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(governmentTaxFilings.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_TAX_FILING',
      entity: 'GovernmentTaxFiling',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ filing: updated });
  } catch (error) {
    console.error('PATCH /api/government/tax-file error:', error);
    return NextResponse.json({ error: 'تعذر تحديث الإقرار الضريبي' }, { status: 500 });
  }
}

// DELETE: Delete a tax filing record
export async function DELETE(req: Request) {
  const auth = await requireGovernmentAuth(req, 'tax-file', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = cleanText(searchParams.get('id'), 100);
    if (!id) return NextResponse.json({ error: 'معرّف الإقرار مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentTaxFilings)
      .where(eq(governmentTaxFilings.id, id));
    if (!existing) return NextResponse.json({ error: 'الإقرار غير موجود' }, { status: 404 });

    await db.delete(governmentTaxFilings).where(eq(governmentTaxFilings.id, id));

    await Promise.all([
      logAudit({
        userId: auth.dbUser!.id,
        action: 'DELETE_TAX_FILING',
        entity: 'GovernmentTaxFiling',
        entityId: id,
        oldData: existing,
      }),
      logDeletion({
        userId: auth.dbUser!.id,
        entity: 'GovernmentTaxFiling',
        entityId: id,
        snapshot: existing,
        reason: 'حذف إقرار ضريبي من الملف الضريبي',
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/government/tax-file error:', error);
    return NextResponse.json({ error: 'تعذر حذف الإقرار الضريبي' }, { status: 500 });
  }
}
