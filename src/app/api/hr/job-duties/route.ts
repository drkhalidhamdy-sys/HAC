import { NextResponse } from 'next/server';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { centerSettings, departments, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  DEFAULT_HR_DEPARTMENTS,
  type JobDescriptionRecord,
  sanitizeJobDescriptions,
  sanitizeJobDuties,
  sanitizeJobPositions,
} from '@/lib/job-duties';

async function loadTemplatesRow() {
  const [row] = await db
    .select()
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  const templates =
    row?.printTemplates &&
    typeof row.printTemplates === 'object' &&
    !Array.isArray(row.printTemplates)
      ? (row.printTemplates as Record<string, unknown>)
      : {};

  return { row, templates };
}

async function saveJobDescriptions(
  existingRow: typeof centerSettings.$inferSelect | undefined,
  existingTemplates: Record<string, unknown>,
  nextList: JobDescriptionRecord[]
) {
  const nextTemplates = {
    ...existingTemplates,
    hrJobDescriptions: nextList,
  };

  if (existingRow) {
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
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [{ templates }, deptRows, userRows] = await Promise.all([
      loadTemplatesRow(),
      db.select().from(departments).orderBy(desc(departments.createdAt)),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          department: users.department,
          jobTitle: users.jobTitle,
          role: users.role,
          isActive: users.isActive,
        })
        .from(users)
        .orderBy(asc(users.fullName)),
    ]);

    const jobDescriptions = sanitizeJobDescriptions(templates.hrJobDescriptions);
    const jobPositions = sanitizeJobPositions(templates.hrJobPositions);

    const deptSet = new Set<string>();
    if (deptRows.length > 0) {
      for (const d of deptRows) {
        if (d.name?.trim()) deptSet.add(d.name.trim());
      }
    } else {
      for (const name of DEFAULT_HR_DEPARTMENTS) deptSet.add(name);
    }
    for (const pos of jobPositions) {
      if (pos.departmentName?.trim()) deptSet.add(pos.departmentName.trim());
    }
    for (const u of userRows) {
      if (u.department?.trim()) deptSet.add(u.department.trim());
    }
    for (const jd of jobDescriptions) {
      if (jd.departmentName?.trim()) deptSet.add(jd.departmentName.trim());
    }

    return NextResponse.json({
      jobDescriptions,
      jobPositions,
      departments: Array.from(deptSet),
      employees: userRows,
      currentUserId: auth.dbUser.id,
    });
  } catch (error) {
    console.error('GET /api/hr/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل المهام والتوصيفات الوظيفية' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const departmentName = String(body?.departmentName || '').trim();
    const jobTitle = String(body?.jobTitle || '').trim();
    const summary = String(body?.summary || '').trim();
    const responsibilities = String(body?.responsibilities || '').trim();
    const duties = sanitizeJobDuties(body?.duties);
    const assignedEmployeeIds: string[] = Array.isArray(body?.assignedEmployeeIds)
      ? Array.from(
          new Set(
            body.assignedEmployeeIds
              .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x: string) => x.trim())
          )
        )
      : [];
    const syncEmployeeProfiles = Boolean(body?.syncEmployeeProfiles);
    const directManagerId =
      typeof body?.directManagerId === 'string'
        ? body.directManagerId.trim()
        : '';

    if (!departmentName || !jobTitle) {
      return NextResponse.json(
        { error: 'يرجى تحديد القسم وإدخال المسمى الوظيفي' },
        { status: 400 }
      );
    }

    if (!directManagerId) {
      return NextResponse.json(
        { error: 'اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)' },
        { status: 400 }
      );
    }

    const [managerRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, directManagerId))
      .limit(1);

    if (!managerRow) {
      return NextResponse.json(
        { error: 'المدير المباشر المحدد غير موجود' },
        { status: 400 }
      );
    }

    if (!summary && duties.length === 0) {
      return NextResponse.json(
        { error: 'يرجى كتابة التوصيف الوظيفي أو إضافة مهمة وظيفية واحدة على الأقل' },
        { status: 400 }
      );
    }

    const { row, templates } = await loadTemplatesRow();
    const jobPositions = sanitizeJobPositions(templates.hrJobPositions);
    const isRegisteredJob = jobPositions.some(
      (p) => p.departmentName === departmentName && p.title === jobTitle
    );
    if (!isRegisteredJob) {
      return NextResponse.json(
        {
          error:
            'يجب اختيار الوظيفة من القائمة المسجلة مسبقاً في شاشة الأقسام والوظائف',
        },
        { status: 400 }
      );
    }

    const existingList = sanitizeJobDescriptions(templates.hrJobDescriptions);

    const nowIso = new Date().toISOString();
    const created: JobDescriptionRecord = {
      id: crypto.randomUUID(),
      departmentName,
      jobTitle,
      summary,
      responsibilities,
      duties,
      assignedEmployeeIds,
      directManagerId: managerRow.id,
      createdBy: auth.dbUser.fullName || auth.dbUser.email || 'الموارد البشرية',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextList = [created, ...existingList];
    await saveJobDescriptions(row, templates, nextList);

    if (syncEmployeeProfiles && assignedEmployeeIds.length > 0) {
      await db
        .update(users)
        .set({
          department: departmentName,
          jobTitle,
          updatedAt: new Date(),
        })
        .where(inArray(users.id, assignedEmployeeIds));
    }

    revalidatePath('/dashboard/hr/job-duties');
    revalidatePath('/dashboard/workspace');
    revalidatePath('/dashboard/workspace/my-tasks');

    return NextResponse.json({ success: true, jobDescription: created });
  } catch (error) {
    console.error('POST /api/hr/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ التوصيف الوظيفي' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    const departmentName = String(body?.departmentName || '').trim();
    const jobTitle = String(body?.jobTitle || '').trim();
    const summary = String(body?.summary || '').trim();
    const responsibilities = String(body?.responsibilities || '').trim();
    const duties = sanitizeJobDuties(body?.duties);
    const assignedEmployeeIds: string[] = Array.isArray(body?.assignedEmployeeIds)
      ? Array.from(
          new Set(
            body.assignedEmployeeIds
              .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x: string) => x.trim())
          )
        )
      : [];
    const syncEmployeeProfiles = Boolean(body?.syncEmployeeProfiles);
    const directManagerId =
      typeof body?.directManagerId === 'string'
        ? body.directManagerId.trim()
        : '';

    if (!id || !departmentName || !jobTitle) {
      return NextResponse.json(
        { error: 'بيانات التعديل غير مكتملة (المعرف، القسم، والمسمى الوظيفي مطلوبة)' },
        { status: 400 }
      );
    }

    if (!directManagerId) {
      return NextResponse.json(
        { error: 'اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)' },
        { status: 400 }
      );
    }

    const [managerRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, directManagerId))
      .limit(1);

    if (!managerRow) {
      return NextResponse.json(
        { error: 'المدير المباشر المحدد غير موجود' },
        { status: 400 }
      );
    }

    const { row, templates } = await loadTemplatesRow();
    const jobPositions = sanitizeJobPositions(templates.hrJobPositions);
    const existingList = sanitizeJobDescriptions(templates.hrJobDescriptions);
    const target = existingList.find((item) => item.id === id);

    if (!target) {
      return NextResponse.json(
        { error: 'التوصيف الوظيفي غير موجود' },
        { status: 404 }
      );
    }

    const isUnchangedLegacy =
      target.departmentName === departmentName && target.jobTitle === jobTitle;
    const isRegisteredJob = jobPositions.some(
      (p) => p.departmentName === departmentName && p.title === jobTitle
    );
    if (!isRegisteredJob && !isUnchangedLegacy) {
      return NextResponse.json(
        {
          error:
            'يجب اختيار الوظيفة من القائمة المسجلة مسبقاً في شاشة الأقسام والوظائف',
        },
        { status: 400 }
      );
    }

    const updated: JobDescriptionRecord = {
      ...target,
      departmentName,
      jobTitle,
      summary,
      responsibilities,
      duties,
      assignedEmployeeIds,
      directManagerId: managerRow.id,
      updatedAt: new Date().toISOString(),
    };

    const nextList = existingList.map((item) => (item.id === id ? updated : item));
    await saveJobDescriptions(row, templates, nextList);

    if (syncEmployeeProfiles && assignedEmployeeIds.length > 0) {
      await db
        .update(users)
        .set({
          department: departmentName,
          jobTitle,
          updatedAt: new Date(),
        })
        .where(inArray(users.id, assignedEmployeeIds));
    }

    revalidatePath('/dashboard/hr/job-duties');
    revalidatePath('/dashboard/workspace');
    revalidatePath('/dashboard/workspace/my-tasks');

    return NextResponse.json({ success: true, jobDescription: updated });
  } catch (error) {
    console.error('PUT /api/hr/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث التوصيف الوظيفي' },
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
      return NextResponse.json({ error: 'معرف التوصيف مطلوب' }, { status: 400 });
    }

    const { row, templates } = await loadTemplatesRow();
    const existingList = sanitizeJobDescriptions(templates.hrJobDescriptions);
    const nextList = existingList.filter((item) => item.id !== id);
    await saveJobDescriptions(row, templates, nextList);

    revalidatePath('/dashboard/hr/job-duties');
    revalidatePath('/dashboard/workspace');
    revalidatePath('/dashboard/workspace/my-tasks');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/hr/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف التوصيف الوظيفي' },
      { status: 500 }
    );
  }
}
