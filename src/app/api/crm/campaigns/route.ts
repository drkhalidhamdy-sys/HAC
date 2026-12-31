import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { crmCampaigns, crmLeads, specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import {
  CAMPAIGN_CHANNELS,
  CAMPAIGN_STATUSES,
  canAccessCrm,
} from '@/lib/crm';

const VALID_CHANNELS = new Set<string>(CAMPAIGN_CHANNELS.map((c) => c.id));
const VALID_STATUSES = new Set<string>(CAMPAIGN_STATUSES.map((s) => s.id));

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'campaigns', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الحملات الإعلانية' },
      { status: 403 }
    );
  }

  try {
    const [campaignRows, leadRows, specRows] = await Promise.all([
      db.select().from(crmCampaigns).orderBy(desc(crmCampaigns.createdAt)),
      db
        .select({
          campaignId: crmLeads.campaignId,
          status: crmLeads.status,
        })
        .from(crmLeads),
      db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .where(eq(specialties.isActive, true))
        .orderBy(asc(specialties.name)),
    ]);

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const leadStats = new Map<string, { total: number; converted: number }>();
    for (const l of leadRows) {
      if (!l.campaignId) continue;
      const cur = leadStats.get(l.campaignId) || { total: 0, converted: 0 };
      cur.total += 1;
      if (l.status === 'CONVERTED' || l.status === 'BOOKED') {
        cur.converted += 1;
      }
      leadStats.set(l.campaignId, cur);
    }

    const campaigns = campaignRows.map((c) => {
      const stats = leadStats.get(c.id) || { total: 0, converted: 0 };
      const spent = Number(c.spent || 0);
      return {
        ...c,
        specialtyName: c.specialtyId ? specMap.get(c.specialtyId) || null : null,
        leadsCount: stats.total,
        convertedCount: stats.converted,
        costPerLead:
          stats.total > 0 ? Math.round((spent / stats.total) * 100) / 100 : 0,
      };
    });

    return NextResponse.json({ campaigns, specialties: specRows });
  } catch (error) {
    console.error('GET /api/crm/campaigns error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل الحملات الإعلانية' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'campaigns', 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إنشاء حملة إعلانية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = String(body?.name || '').trim();
    const channel = VALID_CHANNELS.has(String(body?.channel || ''))
      ? String(body.channel)
      : 'FACEBOOK';
    const status = VALID_STATUSES.has(String(body?.status || ''))
      ? String(body.status)
      : 'ACTIVE';
    const budget = Math.max(0, Number(body?.budget || 0) || 0);
    const spent = Math.max(0, Number(body?.spent || 0) || 0);
    const targetLeads = Math.max(0, Math.round(Number(body?.targetLeads || 0) || 0));
    const startDate = String(body?.startDate || '').trim() || null;
    const endDate = String(body?.endDate || '').trim() || null;
    const specialtyId = String(body?.specialtyId || '').trim() || null;
    const targetAudience = String(body?.targetAudience || '').trim() || null;
    const notes = String(body?.notes || '').trim() || null;

    if (name.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الحملة الإعلانية' },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(crmCampaigns)
      .values({
        name,
        channel,
        status,
        budget,
        spent,
        targetLeads,
        startDate,
        endDate,
        specialtyId,
        targetAudience,
        notes,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_CRM_CAMPAIGN',
      entity: 'CRM_CAMPAIGN',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ success: true, campaign: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/crm/campaigns error:', error);
    return NextResponse.json(
      { error: 'تعذر إنشاء الحملة الإعلانية' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'campaigns', 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الحملات الإعلانية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف الحملة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmCampaigns)
      .where(eq(crmCampaigns.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'الحملة غير موجودة' }, { status: 404 });
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (body?.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2) {
        return NextResponse.json({ error: 'اسم الحملة قصير جداً' }, { status: 400 });
      }
      updates.name = name;
    }
    if (body?.channel !== undefined && VALID_CHANNELS.has(String(body.channel))) {
      updates.channel = String(body.channel);
    }
    if (body?.status !== undefined && VALID_STATUSES.has(String(body.status))) {
      updates.status = String(body.status);
    }
    if (body?.budget !== undefined) updates.budget = Math.max(0, Number(body.budget || 0) || 0);
    if (body?.spent !== undefined) updates.spent = Math.max(0, Number(body.spent || 0) || 0);
    if (body?.targetLeads !== undefined) {
      updates.targetLeads = Math.max(0, Math.round(Number(body.targetLeads || 0) || 0));
    }
    if (body?.startDate !== undefined) updates.startDate = String(body.startDate || '').trim() || null;
    if (body?.endDate !== undefined) updates.endDate = String(body.endDate || '').trim() || null;
    if (body?.specialtyId !== undefined) updates.specialtyId = String(body.specialtyId || '').trim() || null;
    if (body?.targetAudience !== undefined) {
      updates.targetAudience = String(body.targetAudience || '').trim() || null;
    }
    if (body?.notes !== undefined) updates.notes = String(body.notes || '').trim() || null;

    const [updated] = await db
      .update(crmCampaigns)
      .set(updates)
      .where(eq(crmCampaigns.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_CRM_CAMPAIGN',
      entity: 'CRM_CAMPAIGN',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ success: true, campaign: updated });
  } catch (error) {
    console.error('PATCH /api/crm/campaigns error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث الحملة الإعلانية' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'campaigns', 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الحملات الإعلانية' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف الحملة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmCampaigns)
      .where(eq(crmCampaigns.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'الحملة غير موجودة' }, { status: 404 });
    }

    // Detach any leads linked to this campaign before deleting
    await db
      .update(crmLeads)
      .set({ campaignId: null })
      .where(eq(crmLeads.campaignId, id));

    await db.delete(crmCampaigns).where(eq(crmCampaigns.id, id));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE_CRM_CAMPAIGN',
      entity: 'CRM_CAMPAIGN',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/crm/campaigns error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف الحملة الإعلانية' },
      { status: 500 }
    );
  }
}
