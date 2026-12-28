import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { hrFaceTemplates, users } from '@/db/schema.ts';
import { requireHrAuth } from '@/lib/hr-auth';
import {
  sanitizeFaceImageDataUrl,
  validateDescriptorList,
} from '@/lib/face-recognition-server';

export async function GET(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const employeeId = (searchParams.get('employeeId') || '').trim();
    const includeDescriptors = searchParams.get('includeDescriptors') === '1';

    if (employeeId) {
      const [row] = await db
        .select({
          id: hrFaceTemplates.id,
          employeeId: hrFaceTemplates.employeeId,
          sampleCount: hrFaceTemplates.sampleCount,
          thumbnailDataUrl: hrFaceTemplates.thumbnailDataUrl,
          enrolledAt: hrFaceTemplates.enrolledAt,
          updatedAt: hrFaceTemplates.updatedAt,
          descriptors: hrFaceTemplates.descriptors,
        })
        .from(hrFaceTemplates)
        .where(eq(hrFaceTemplates.employeeId, employeeId))
        .limit(1);

      if (!row) {
        return NextResponse.json({ enrolled: false, template: null });
      }

      return NextResponse.json({
        enrolled: true,
        template: {
          id: row.id,
          employeeId: row.employeeId,
          sampleCount: row.sampleCount,
          thumbnailDataUrl: row.thumbnailDataUrl,
          enrolledAt: row.enrolledAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          ...(includeDescriptors ? { descriptors: row.descriptors } : {}),
        },
      });
    }

    const [staffRows, templateRows] = await Promise.all([
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          department: users.department,
          jobTitle: users.jobTitle,
          role: users.role,
          biometricId: users.biometricId,
          isActive: users.isActive,
        })
        .from(users)
        .orderBy(users.fullName),
      db.select().from(hrFaceTemplates),
    ]);

    const tplMap = new Map(templateRows.map((t) => [t.employeeId, t]));

    const employees = staffRows
      .filter((u) => u.isActive !== false)
      .map((u) => {
        const tpl = tplMap.get(u.id);
        return {
          employeeId: u.id,
          fullName: u.fullName,
          department: u.department || 'عام',
          jobTitle: u.jobTitle || u.role || 'موظف',
          biometricId: u.biometricId || '',
          enrolled: Boolean(tpl),
          sampleCount: tpl?.sampleCount ?? 0,
          thumbnailDataUrl: tpl?.thumbnailDataUrl ?? null,
          enrolledAt: tpl?.enrolledAt ? tpl.enrolledAt.toISOString() : null,
          updatedAt: tpl?.updatedAt ? tpl.updatedAt.toISOString() : null,
          ...(includeDescriptors && tpl ? { descriptors: tpl.descriptors } : {}),
        };
      });

    return NextResponse.json({
      employees,
      enrolledCount: employees.filter((e) => e.enrolled).length,
      totalCount: employees.length,
    });
  } catch (error) {
    console.error('GET /api/hr/biometric/face/templates error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات بصمات الوجه للموظفين' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const employeeId =
      typeof body?.employeeId === 'string' ? body.employeeId.trim() : '';

    if (!employeeId) {
      return NextResponse.json({ error: 'معرّف الموظف مطلوب' }, { status: 400 });
    }

    const descriptors = validateDescriptorList(body?.descriptors);
    if (!descriptors) {
      return NextResponse.json(
        { error: 'بيانات بصمة الوجه غير مكتملة أو غير صالحة — يرجى إعادة الالتقاط' },
        { status: 400 }
      );
    }

    const thumbnailDataUrl = sanitizeFaceImageDataUrl(body?.thumbnailDataUrl);

    const [employee] = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, employeeId))
      .limit(1);

    if (!employee) {
      return NextResponse.json({ error: 'الموظف غير موجود بالنظام' }, { status: 404 });
    }

    const now = new Date();
    await db
      .insert(hrFaceTemplates)
      .values({
        employeeId,
        descriptors,
        sampleCount: descriptors.length,
        thumbnailDataUrl,
        enrolledById: auth.dbUser.id,
        enrolledAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: hrFaceTemplates.employeeId,
        set: {
          descriptors,
          sampleCount: descriptors.length,
          thumbnailDataUrl,
          enrolledById: auth.dbUser.id,
          updatedAt: now,
        },
      });

    revalidatePath('/dashboard/hr/attendance');
    revalidatePath(`/dashboard/hr/employees/${employeeId}`);

    return NextResponse.json({
      success: true,
      employeeId,
      employeeName: employee.fullName,
      sampleCount: descriptors.length,
      thumbnailDataUrl,
      updatedAt: now.toISOString(),
    });
  } catch (error) {
    console.error('POST /api/hr/biometric/face/templates error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ بصمة الوجه للموظف' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const employeeId = (searchParams.get('employeeId') || '').trim();
    if (!employeeId) {
      return NextResponse.json({ error: 'معرّف الموظف مطلوب' }, { status: 400 });
    }

    await db
      .delete(hrFaceTemplates)
      .where(eq(hrFaceTemplates.employeeId, employeeId));

    revalidatePath('/dashboard/hr/attendance');
    revalidatePath(`/dashboard/hr/employees/${employeeId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/hr/biometric/face/templates error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف بصمة الوجه للموظف' },
      { status: 500 }
    );
  }
}
