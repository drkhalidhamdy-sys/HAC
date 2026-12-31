import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { crmSupportTickets, patients, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import {
  canAccessCrm,
  PRIORITY_OPTIONS,
  SUPPORT_CATEGORIES,
  SUPPORT_CHANNELS,
  SUPPORT_STATUSES,
} from '@/lib/crm';

const VALID_CHANNELS = new Set<string>(SUPPORT_CHANNELS.map((c) => c.id));
const VALID_CATEGORIES = new Set<string>(SUPPORT_CATEGORIES.map((c) => c.id));
const VALID_PRIORITIES = new Set<string>(PRIORITY_OPTIONS.map((p) => p.id));
const VALID_STATUSES = new Set<string>(SUPPORT_STATUSES.map((s) => s.id));

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'support', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض تذاكر خدمة العملاء' },
      { status: 403 }
    );
  }

  try {
    const [ticketRows, staffRows, patientRows] = await Promise.all([
      db
        .select()
        .from(crmSupportTickets)
        .orderBy(desc(crmSupportTickets.createdAt)),
      db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.fullName)),
      db
        .select({
          id: patients.id,
          fullName: patients.fullName,
          phone: patients.phone,
        })
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(200),
    ]);

    const staffMap = new Map(staffRows.map((u) => [u.id, u.fullName]));

    const tickets = ticketRows.map((t) => ({
      ...t,
      assignedToName: t.assignedToId ? staffMap.get(t.assignedToId) || null : null,
    }));

    return NextResponse.json({
      tickets,
      staff: staffRows,
      patients: patientRows,
    });
  } catch (error) {
    console.error('GET /api/crm/support error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل تذاكر خدمة العملاء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'support', 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية فتح تذكرة خدمة عملاء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body?.patientId || '').trim() || null;
    const customerName = String(body?.customerName || '').trim();
    const customerPhone = String(body?.customerPhone || '').trim();
    const channel = VALID_CHANNELS.has(String(body?.channel || ''))
      ? String(body.channel)
      : 'WHATSAPP';
    const category = VALID_CATEGORIES.has(String(body?.category || ''))
      ? String(body.category)
      : 'INQUIRY';
    const subject = String(body?.subject || '').trim();
    const details = String(body?.details || '').trim() || null;
    const priority = VALID_PRIORITIES.has(String(body?.priority || ''))
      ? String(body.priority)
      : 'MEDIUM';
    const assignedToId = String(body?.assignedToId || '').trim() || auth.dbUser.id;

    if (customerName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم العميل أو المريض' },
        { status: 400 }
      );
    }
    if (customerPhone.length < 7) {
      return NextResponse.json(
        { error: 'يرجى إدخال رقم هاتف صحيح' },
        { status: 400 }
      );
    }
    if (subject.length < 3) {
      return NextResponse.json(
        { error: 'يرجى إدخال موضوع التذكرة أو الاستفسار' },
        { status: 400 }
      );
    }

    const ticketNumber = `CS-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    const [created] = await db
      .insert(crmSupportTickets)
      .values({
        ticketNumber,
        patientId,
        customerName,
        customerPhone,
        channel,
        category,
        subject,
        details,
        priority,
        status: 'OPEN',
        assignedToId,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_CRM_SUPPORT_TICKET',
      entity: 'CRM_SUPPORT_TICKET',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ success: true, ticket: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/crm/support error:', error);
    return NextResponse.json(
      { error: 'تعذر إنشاء تذكرة خدمة العملاء' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'support', 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تحديث تذاكر خدمة العملاء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف التذكرة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmSupportTickets)
      .where(eq(crmSupportTickets.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'التذكرة غير موجودة' }, { status: 404 });
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (body?.status !== undefined && VALID_STATUSES.has(String(body.status))) {
      updates.status = String(body.status);
      if (body.status === 'RESOLVED' || body.status === 'CLOSED') {
        updates.resolvedAt = new Date();
      } else {
        updates.resolvedAt = null;
      }
    }
    if (body?.priority !== undefined && VALID_PRIORITIES.has(String(body.priority))) {
      updates.priority = String(body.priority);
    }
    if (body?.assignedToId !== undefined) {
      updates.assignedToId = String(body.assignedToId || '').trim() || null;
    }
    if (body?.lastResponse !== undefined) {
      updates.lastResponse = String(body.lastResponse || '').trim() || null;
    }
    if (body?.subject !== undefined) {
      const subject = String(body.subject).trim();
      if (subject.length >= 3) updates.subject = subject;
    }
    if (body?.details !== undefined) {
      updates.details = String(body.details || '').trim() || null;
    }

    const [updated] = await db
      .update(crmSupportTickets)
      .set(updates)
      .where(eq(crmSupportTickets.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_CRM_SUPPORT_TICKET',
      entity: 'CRM_SUPPORT_TICKET',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ success: true, ticket: updated });
  } catch (error) {
    console.error('PATCH /api/crm/support error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث التذكرة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'support', 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف تذاكر خدمة العملاء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف التذكرة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmSupportTickets)
      .where(eq(crmSupportTickets.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'التذكرة غير موجودة' }, { status: 404 });
    }

    await db.delete(crmSupportTickets).where(eq(crmSupportTickets.id, id));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE_CRM_SUPPORT_TICKET',
      entity: 'CRM_SUPPORT_TICKET',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/crm/support error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف التذكرة' },
      { status: 500 }
    );
  }
}
