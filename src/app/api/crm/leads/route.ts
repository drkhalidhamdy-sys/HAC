import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  crmCampaigns,
  crmLeads,
  patients,
  specialties,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import {
  canAccessCrm,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  normalizeSourceKey,
} from '@/lib/crm';

const VALID_SOURCES = new Set<string>(LEAD_SOURCES.map((s) => s.id));
const VALID_STATUSES = new Set<string>(LEAD_STATUSES.map((s) => s.id));
const VALID_PRIORITIES = new Set<string>(['HIGH', 'MEDIUM', 'LOW']);

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'leads', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض العملاء المحتملين' },
      { status: 403 }
    );
  }

  try {
    const [leadRows, specRows, campaignRows, staffRows] = await Promise.all([
      db.select().from(crmLeads).orderBy(desc(crmLeads.createdAt)),
      db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .where(eq(specialties.isActive, true))
        .orderBy(asc(specialties.name)),
      db
        .select({ id: crmCampaigns.id, name: crmCampaigns.name })
        .from(crmCampaigns)
        .orderBy(desc(crmCampaigns.createdAt)),
      db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.fullName)),
    ]);

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const campMap = new Map(campaignRows.map((c) => [c.id, c.name]));
    const staffMap = new Map(staffRows.map((u) => [u.id, u.fullName]));

    const leads = leadRows.map((l) => ({
      ...l,
      specialtyName: l.interestedSpecialtyId
        ? specMap.get(l.interestedSpecialtyId) || null
        : null,
      campaignName: l.campaignId ? campMap.get(l.campaignId) || null : null,
      assignedToName: l.assignedToId ? staffMap.get(l.assignedToId) || null : null,
    }));

    return NextResponse.json({
      leads,
      specialties: specRows,
      campaigns: campaignRows,
      staff: staffRows,
    });
  } catch (error) {
    console.error('GET /api/crm/leads error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قائمة العملاء المحتملين' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'leads', 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة عميل محتمل' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const fullName = String(body?.fullName || '').trim();
    const phone = String(body?.phone || '').trim();
    const email = String(body?.email || '').trim() || null;
    const source = VALID_SOURCES.has(String(body?.source || ''))
      ? String(body.source)
      : 'FACEBOOK';
    const status = VALID_STATUSES.has(String(body?.status || ''))
      ? String(body.status)
      : 'NEW';
    const priority = VALID_PRIORITIES.has(String(body?.priority || ''))
      ? String(body.priority)
      : 'MEDIUM';
    const campaignId = String(body?.campaignId || '').trim() || null;
    const interestedSpecialtyId =
      String(body?.interestedSpecialtyId || '').trim() || null;
    const assignedToId = String(body?.assignedToId || '').trim() || null;
    const followUpDate = String(body?.followUpDate || '').trim() || null;
    const estimatedValue = Math.max(0, Number(body?.estimatedValue || 0) || 0);
    const notes = String(body?.notes || '').trim() || null;

    if (fullName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم العميل المحتمل (حرفين على الأقل)' },
        { status: 400 }
      );
    }
    if (phone.length < 7) {
      return NextResponse.json(
        { error: 'يرجى إدخال رقم هاتف صحيح' },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(crmLeads)
      .values({
        fullName,
        phone,
        email,
        source,
        campaignId,
        interestedSpecialtyId,
        status,
        priority,
        assignedToId,
        followUpDate,
        estimatedValue,
        notes,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_CRM_LEAD',
      entity: 'CRM_LEAD',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ success: true, lead: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/crm/leads error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ العميل المحتمل' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'leads', 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل بيانات العملاء المحتملين' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف العميل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmLeads)
      .where(eq(crmLeads.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'العميل المحتمل غير موجود' },
        { status: 404 }
      );
    }

    // One-click conversion from Lead to Patient file
    if (body?.action === 'CONVERT_TO_PATIENT') {
      let patientId = existing.convertedPatientId;

      if (!patientId) {
        const [existingPatient] = await db
          .select({ id: patients.id, fileNumber: patients.fileNumber })
          .from(patients)
          .where(eq(patients.phone, existing.phone))
          .limit(1);

        const normalizedLeadSource =
          normalizeSourceKey(existing.source, { emptyAsUnspecified: true }) !==
          'UNSPECIFIED'
            ? normalizeSourceKey(existing.source)
            : null;

        if (existingPatient) {
          patientId = existingPatient.id;
          if (normalizedLeadSource) {
            const [fullExisting] = await db
              .select({ leadSource: patients.leadSource })
              .from(patients)
              .where(eq(patients.id, existingPatient.id))
              .limit(1);
            if (!fullExisting?.leadSource) {
              await db
                .update(patients)
                .set({ leadSource: normalizedLeadSource })
                .where(eq(patients.id, existingPatient.id));
            }
          }
        } else {
          const suffix = Math.floor(100000 + Math.random() * 900000);
          const [newPatient] = await db
            .insert(patients)
            .values({
              fileNumber: `P-${new Date().getFullYear()}-${suffix}`,
              fullName: existing.fullName,
              phone: existing.phone,
              leadSource: normalizedLeadSource,
            })
            .returning();
          patientId = newPatient.id;
        }
      }

      const [updated] = await db
        .update(crmLeads)
        .set({
          status: 'CONVERTED',
          convertedPatientId: patientId,
          updatedAt: new Date(),
        })
        .where(eq(crmLeads.id, id))
        .returning();

      await logAudit({
        userId: auth.dbUser.id,
        action: 'CONVERT_CRM_LEAD',
        entity: 'CRM_LEAD',
        entityId: id,
        oldData: existing,
        newData: updated,
      });

      return NextResponse.json({
        success: true,
        lead: updated,
        patientId,
      });
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (body?.fullName !== undefined) {
      const fullName = String(body.fullName).trim();
      if (fullName.length < 2) {
        return NextResponse.json({ error: 'اسم العميل قصير جداً' }, { status: 400 });
      }
      updates.fullName = fullName;
    }
    if (body?.phone !== undefined) {
      const phone = String(body.phone).trim();
      if (phone.length < 7) {
        return NextResponse.json({ error: 'رقم الهاتف غير صالح' }, { status: 400 });
      }
      updates.phone = phone;
    }
    if (body?.email !== undefined) updates.email = String(body.email || '').trim() || null;
    if (body?.source !== undefined && VALID_SOURCES.has(String(body.source))) {
      updates.source = String(body.source);
    }
    if (body?.status !== undefined && VALID_STATUSES.has(String(body.status))) {
      updates.status = String(body.status);
    }
    if (body?.priority !== undefined && VALID_PRIORITIES.has(String(body.priority))) {
      updates.priority = String(body.priority);
    }
    if (body?.campaignId !== undefined) {
      updates.campaignId = String(body.campaignId || '').trim() || null;
    }
    if (body?.interestedSpecialtyId !== undefined) {
      updates.interestedSpecialtyId =
        String(body.interestedSpecialtyId || '').trim() || null;
    }
    if (body?.assignedToId !== undefined) {
      updates.assignedToId = String(body.assignedToId || '').trim() || null;
    }
    if (body?.followUpDate !== undefined) {
      updates.followUpDate = String(body.followUpDate || '').trim() || null;
    }
    if (body?.estimatedValue !== undefined) {
      updates.estimatedValue = Math.max(0, Number(body.estimatedValue || 0) || 0);
    }
    if (body?.notes !== undefined) updates.notes = String(body.notes || '').trim() || null;

    const [updated] = await db
      .update(crmLeads)
      .set(updates)
      .where(eq(crmLeads.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_CRM_LEAD',
      entity: 'CRM_LEAD',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ success: true, lead: updated });
  } catch (error) {
    console.error('PATCH /api/crm/leads error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث بيانات العميل المحتمل' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'leads', 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف العملاء المحتملين' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف العميل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmLeads)
      .where(eq(crmLeads.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    await db.delete(crmLeads).where(eq(crmLeads.id, id));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE_CRM_LEAD',
      entity: 'CRM_LEAD',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/crm/leads error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف العميل المحتمل' },
      { status: 500 }
    );
  }
}
