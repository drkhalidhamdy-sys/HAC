import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  type AnnouncementSeverity,
  type CenterAnnouncement,
  resolveAnnouncementTargetLabel,
  sanitizeAnnouncements,
} from '@/lib/announcements';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [row] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const templates =
      row?.printTemplates &&
      typeof row.printTemplates === 'object' &&
      !Array.isArray(row.printTemplates)
        ? (row.printTemplates as Record<string, unknown>)
        : {};

    const announcements = sanitizeAnnouncements(templates.centerAnnouncements);
    return NextResponse.json({ announcements });
  } catch (error) {
    console.error('GET /api/management/announcements error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب التعميمات الإدارية' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const reqBody = await req.json();
    const title = String(reqBody?.title || '').trim();
    const body = String(reqBody?.body || '').trim();
    const targetModuleId = String(reqBody?.targetModuleId || 'all').trim();
    const severity: AnnouncementSeverity =
      reqBody?.severity === 'urgent' || reqBody?.severity === 'warning'
        ? reqBody.severity
        : 'info';

    if (!title || !body) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان التعميم ونص الرسالة' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const existingTemplates =
      existing?.printTemplates &&
      typeof existing.printTemplates === 'object' &&
      !Array.isArray(existing.printTemplates)
        ? (existing.printTemplates as Record<string, unknown>)
        : {};

    const prevList = sanitizeAnnouncements(existingTemplates.centerAnnouncements);

    const created: CenterAnnouncement = {
      id: crypto.randomUUID(),
      title,
      body,
      targetModuleId,
      targetLabel: resolveAnnouncementTargetLabel(targetModuleId),
      severity,
      createdBy: auth.dbUser.fullName || auth.dbUser.email || 'الإدارة',
      createdAt: new Date().toISOString(),
    };

    const nextTemplates = {
      ...existingTemplates,
      centerAnnouncements: [created, ...prevList].slice(0, 100),
    };

    if (existing) {
      await db
        .update(centerSettings)
        .set({ printTemplates: nextTemplates, updatedAt: new Date() })
        .where(eq(centerSettings.id, 'default'));
    } else {
      await db.insert(centerSettings).values({
        id: 'default',
        centerName: 'المركز الطبي المتكامل',
        printTemplates: nextTemplates,
      });
    }

    revalidatePath('/dashboard/management/announcements');
    revalidatePath('/dashboard/management/notifications');
    revalidatePath('/dashboard/workspace/notifications');
    if (targetModuleId !== 'all') {
      revalidatePath(`/dashboard/${targetModuleId}/notifications`);
    }

    return NextResponse.json({ success: true, announcement: created });
  } catch (error) {
    console.error('POST /api/management/announcements error:', error);
    return NextResponse.json(
      { error: 'تعذر نشر التعميم الإداري' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json(
        { error: 'معرف التعميم مطلوب' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    if (existing) {
      const existingTemplates =
        existing.printTemplates &&
        typeof existing.printTemplates === 'object' &&
        !Array.isArray(existing.printTemplates)
          ? (existing.printTemplates as Record<string, unknown>)
          : {};

      const nextList = sanitizeAnnouncements(
        existingTemplates.centerAnnouncements
      ).filter((item) => item.id !== id);

      await db
        .update(centerSettings)
        .set({
          printTemplates: {
            ...existingTemplates,
            centerAnnouncements: nextList,
          },
          updatedAt: new Date(),
        })
        .where(eq(centerSettings.id, 'default'));
    }

    revalidatePath('/dashboard/management/announcements');
    revalidatePath('/dashboard/management/notifications');
    revalidatePath('/dashboard/workspace/notifications');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/management/announcements error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف التعميم' },
      { status: 500 }
    );
  }
}
