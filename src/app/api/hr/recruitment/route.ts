import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { departments, hrJobApplications, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';
import { getJobPositionsList } from '@/app/dashboard/hr/departments/actions';
import {
  sanitizeExternalUrl,
  VALID_APPLICATION_SOURCES,
  VALID_APPLICATION_STATUSES,
  VALID_INTERVIEW_TYPES,
  VALID_RECOMMENDATIONS,
  type ApplicationSource,
  type InterviewRecommendation,
  type InterviewType,
  type JobApplicationRecord,
  type JobApplicationStatus,
} from '@/lib/recruitment';

function serializeApplication(
  row: typeof hrJobApplications.$inferSelect
): JobApplicationRecord {
  return {
    id: row.id,
    applicationNumber: row.applicationNumber,
    applicantName: row.applicantName,
    phone: row.phone,
    email: row.email || null,
    city: row.city || null,
    departmentName: row.departmentName,
    jobTitle: row.jobTitle,
    experienceYears: Number(row.experienceYears || 0),
    qualification: row.qualification || null,
    expectedSalary:
      row.expectedSalary !== null && row.expectedSalary !== undefined
        ? Number(row.expectedSalary)
        : null,
    source: (VALID_APPLICATION_SOURCES.has(row.source as ApplicationSource)
      ? row.source
      : 'DIRECT') as ApplicationSource,
    cvUrl: sanitizeExternalUrl(row.cvUrl),
    status: (VALID_APPLICATION_STATUSES.has(row.status as JobApplicationStatus)
      ? row.status
      : 'NEW') as JobApplicationStatus,
    interviewDate: row.interviewDate ? row.interviewDate.toISOString() : null,
    interviewType: (VALID_INTERVIEW_TYPES.has(
      row.interviewType as InterviewType
    )
      ? row.interviewType
      : 'IN_PERSON') as InterviewType,
    interviewerId: row.interviewerId || null,
    interviewerName: row.interviewerName || null,
    interviewLocation: row.interviewLocation || null,
    interviewScore:
      row.interviewScore !== null && row.interviewScore !== undefined
        ? Number(row.interviewScore)
        : null,
    interviewRecommendation:
      row.interviewRecommendation &&
      VALID_RECOMMENDATIONS.has(
        row.interviewRecommendation as InterviewRecommendation
      )
        ? (row.interviewRecommendation as InterviewRecommendation)
        : null,
    interviewNotes: row.interviewNotes || null,
    notes: row.notes || null,
    createdById: row.createdById || null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseOptionalDate(raw: unknown): { date: Date | null; error?: string } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { date: null };
  }
  const d = new Date(String(raw).trim());
  if (Number.isNaN(d.getTime())) {
    return { date: null, error: 'صيغة تاريخ وموعد المقابلة غير صالحة' };
  }
  return { date: d };
}

function parseOptionalNumber(
  raw: unknown,
  min: number,
  max: number,
  fieldLabel: string
): { value: number | null; error?: string } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { value: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    return {
      value: null,
      error: `قيمة ${fieldLabel} يجب أن تكون بين ${min} و ${max}`,
    };
  }
  return { value: num };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !hasPermission(
      auth.dbUser.role,
      auth.dbUser.permissions,
      'hr',
      'recruitment',
      'view'
    )
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض طلبات العمل والمقابلات' },
      { status: 403 }
    );
  }

  try {
    const [appRows, deptRows, jobPositions, staffRows] = await Promise.all([
      db
        .select()
        .from(hrJobApplications)
        .orderBy(desc(hrJobApplications.createdAt)),
      db.select().from(departments).orderBy(desc(departments.createdAt)),
      getJobPositionsList(),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          department: users.department,
          jobTitle: users.jobTitle,
          isActive: users.isActive,
        })
        .from(users),
    ]);

    return NextResponse.json({
      applications: appRows.map(serializeApplication),
      departments: deptRows.map((d) => ({
        id: d.id,
        name: d.name,
        managerName: d.managerName || '',
      })),
      jobPositions,
      interviewers: staffRows
        .filter((s) => s.isActive !== false)
        .map((s) => ({
          id: s.id,
          fullName: s.fullName,
          department: s.department || '',
          jobTitle: s.jobTitle || '',
        })),
    });
  } catch (error) {
    console.error('GET /api/hr/recruitment error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات طلبات العمل والمقابلات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !hasPermission(
      auth.dbUser.role,
      auth.dbUser.permissions,
      'hr',
      'recruitment',
      'create'
    )
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة طلبات عمل جديدة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const applicantName = String(body?.applicantName || '').trim();
    const phone = String(body?.phone || '').trim();
    const departmentName = String(body?.departmentName || '').trim();
    const jobTitle = String(body?.jobTitle || '').trim();

    if (applicantName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المتقدم (حرفان على الأقل)' },
        { status: 400 }
      );
    }
    if (phone.length < 6) {
      return NextResponse.json(
        { error: 'يرجى إدخال رقم هاتف صحيح للمتقدم' },
        { status: 400 }
      );
    }
    if (!departmentName) {
      return NextResponse.json(
        { error: 'يرجى اختيار القسم المستهدف' },
        { status: 400 }
      );
    }
    if (!jobTitle) {
      return NextResponse.json(
        { error: 'يرجى إدخال أو اختيار الوظيفة المتقدم لها' },
        { status: 400 }
      );
    }

    const rawCvUrl = typeof body?.cvUrl === 'string' ? body.cvUrl.trim() : '';
    const cvUrl = rawCvUrl ? sanitizeExternalUrl(rawCvUrl) : null;
    if (rawCvUrl && !cvUrl) {
      return NextResponse.json(
        { error: 'رابط السيرة الذاتية يجب أن يبدأ بـ http:// أو https://' },
        { status: 400 }
      );
    }

    const expParsed = parseOptionalNumber(
      body?.experienceYears ?? 0,
      0,
      60,
      'سنوات الخبرة'
    );
    if (expParsed.error) {
      return NextResponse.json({ error: expParsed.error }, { status: 400 });
    }

    const salaryParsed = parseOptionalNumber(
      body?.expectedSalary,
      0,
      10000000,
      'الراتب المتوقع'
    );
    if (salaryParsed.error) {
      return NextResponse.json({ error: salaryParsed.error }, { status: 400 });
    }

    const interviewDateParsed = parseOptionalDate(body?.interviewDate);
    if (interviewDateParsed.error) {
      return NextResponse.json(
        { error: interviewDateParsed.error },
        { status: 400 }
      );
    }

    const rawSource = String(body?.source || 'DIRECT').trim();
    const source: ApplicationSource = VALID_APPLICATION_SOURCES.has(
      rawSource as ApplicationSource
    )
      ? (rawSource as ApplicationSource)
      : 'DIRECT';

    const rawInterviewType = String(body?.interviewType || 'IN_PERSON').trim();
    const interviewType: InterviewType = VALID_INTERVIEW_TYPES.has(
      rawInterviewType as InterviewType
    )
      ? (rawInterviewType as InterviewType)
      : 'IN_PERSON';

    const rawStatus = String(body?.status || '').trim();
    let status: JobApplicationStatus = VALID_APPLICATION_STATUSES.has(
      rawStatus as JobApplicationStatus
    )
      ? (rawStatus as JobApplicationStatus)
      : interviewDateParsed.date
        ? 'INTERVIEW_SCHEDULED'
        : 'NEW';

    if (interviewDateParsed.date && status === 'NEW') {
      status = 'INTERVIEW_SCHEDULED';
    }

    const interviewerIdRaw =
      typeof body?.interviewerId === 'string' ? body.interviewerId.trim() : '';
    let interviewerId: string | null = null;
    let interviewerName: string | null =
      typeof body?.interviewerName === 'string' && body.interviewerName.trim()
        ? body.interviewerName.trim().slice(0, 120)
        : null;

    if (interviewerIdRaw) {
      const [foundUser] = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.id, interviewerIdRaw))
        .limit(1);
      if (foundUser) {
        interviewerId = foundUser.id;
        interviewerName = foundUser.fullName;
      }
    }

    const [cntRow] = await db
      .select({ total: count() })
      .from(hrJobApplications);
    const nextNum = Number(cntRow?.total ?? 0) + 1;
    const applicationNumber = `JOB-${String(nextNum).padStart(5, '0')}`;

    const [created] = await db
      .insert(hrJobApplications)
      .values({
        applicationNumber,
        applicantName: applicantName.slice(0, 140),
        phone: phone.slice(0, 40),
        email:
          typeof body?.email === 'string' && body.email.trim()
            ? body.email.trim().slice(0, 140)
            : null,
        city:
          typeof body?.city === 'string' && body.city.trim()
            ? body.city.trim().slice(0, 100)
            : null,
        departmentName: departmentName.slice(0, 120),
        jobTitle: jobTitle.slice(0, 120),
        experienceYears: Math.round(expParsed.value ?? 0),
        qualification:
          typeof body?.qualification === 'string' && body.qualification.trim()
            ? body.qualification.trim().slice(0, 160)
            : null,
        expectedSalary: salaryParsed.value,
        source,
        cvUrl,
        status,
        interviewDate: interviewDateParsed.date,
        interviewType,
        interviewerId,
        interviewerName,
        interviewLocation:
          typeof body?.interviewLocation === 'string' &&
          body.interviewLocation.trim()
            ? body.interviewLocation.trim().slice(0, 160)
            : null,
        notes:
          typeof body?.notes === 'string' && body.notes.trim()
            ? body.notes.trim().slice(0, 1500)
            : null,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE',
      entity: 'HR_JOB_APPLICATION',
      entityId: created.id,
      newData: {
        applicationNumber: created.applicationNumber,
        applicantName: created.applicantName,
        departmentName: created.departmentName,
        jobTitle: created.jobTitle,
        status: created.status,
      },
    });

    revalidatePath('/dashboard/hr/recruitment');
    revalidatePath('/dashboard/hr/departments');

    return NextResponse.json({
      success: true,
      application: serializeApplication(created),
    });
  } catch (error) {
    console.error('POST /api/hr/recruitment error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ طلب التوظيف الجديد' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !hasPermission(
      auth.dbUser.role,
      auth.dbUser.permissions,
      'hr',
      'recruitment',
      'edit'
    )
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل طلبات العمل والمقابلات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json(
        { error: 'معرّف الطلب مطلوب للتحديث' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(hrJobApplications)
      .where(eq(hrJobApplications.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'طلب التوظيف غير موجود' },
        { status: 404 }
      );
    }

    const updates: Partial<typeof hrJobApplications.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (typeof body?.applicantName === 'string') {
      const val = body.applicantName.trim();
      if (val.length < 2) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم المتقدم (حرفان على الأقل)' },
          { status: 400 }
        );
      }
      updates.applicantName = val.slice(0, 140);
    }

    if (typeof body?.phone === 'string') {
      const val = body.phone.trim();
      if (val.length < 6) {
        return NextResponse.json(
          { error: 'يرجى إدخال رقم هاتف صحيح للمتقدم' },
          { status: 400 }
        );
      }
      updates.phone = val.slice(0, 40);
    }

    if ('email' in body) {
      const val = typeof body.email === 'string' ? body.email.trim() : '';
      updates.email = val ? val.slice(0, 140) : null;
    }

    if ('city' in body) {
      const val = typeof body.city === 'string' ? body.city.trim() : '';
      updates.city = val ? val.slice(0, 100) : null;
    }

    if (typeof body?.departmentName === 'string' && body.departmentName.trim()) {
      updates.departmentName = body.departmentName.trim().slice(0, 120);
    }

    if (typeof body?.jobTitle === 'string' && body.jobTitle.trim()) {
      updates.jobTitle = body.jobTitle.trim().slice(0, 120);
    }

    if ('qualification' in body) {
      const val =
        typeof body.qualification === 'string' ? body.qualification.trim() : '';
      updates.qualification = val ? val.slice(0, 160) : null;
    }

    if ('experienceYears' in body) {
      const expParsed = parseOptionalNumber(
        body.experienceYears,
        0,
        60,
        'سنوات الخبرة'
      );
      if (expParsed.error) {
        return NextResponse.json({ error: expParsed.error }, { status: 400 });
      }
      updates.experienceYears = Math.round(expParsed.value ?? 0);
    }

    if ('expectedSalary' in body) {
      const salaryParsed = parseOptionalNumber(
        body.expectedSalary,
        0,
        10000000,
        'الراتب المتوقع'
      );
      if (salaryParsed.error) {
        return NextResponse.json(
          { error: salaryParsed.error },
          { status: 400 }
        );
      }
      updates.expectedSalary = salaryParsed.value;
    }

    if ('source' in body) {
      const rawSource = String(body.source || '').trim();
      if (VALID_APPLICATION_SOURCES.has(rawSource as ApplicationSource)) {
        updates.source = rawSource;
      }
    }

    if ('cvUrl' in body) {
      const rawCvUrl = typeof body.cvUrl === 'string' ? body.cvUrl.trim() : '';
      const cvUrl = rawCvUrl ? sanitizeExternalUrl(rawCvUrl) : null;
      if (rawCvUrl && !cvUrl) {
        return NextResponse.json(
          { error: 'رابط السيرة الذاتية يجب أن يبدأ بـ http:// أو https://' },
          { status: 400 }
        );
      }
      updates.cvUrl = cvUrl;
    }

    if ('interviewDate' in body) {
      const parsed = parseOptionalDate(body.interviewDate);
      if (parsed.error) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      updates.interviewDate = parsed.date;
    }

    if ('interviewType' in body) {
      const rawType = String(body.interviewType || '').trim();
      if (VALID_INTERVIEW_TYPES.has(rawType as InterviewType)) {
        updates.interviewType = rawType;
      }
    }

    if ('interviewerId' in body) {
      const rawId =
        typeof body.interviewerId === 'string' ? body.interviewerId.trim() : '';
      if (!rawId) {
        updates.interviewerId = null;
        if ('interviewerName' in body) {
          const nameVal =
            typeof body.interviewerName === 'string'
              ? body.interviewerName.trim()
              : '';
          updates.interviewerName = nameVal ? nameVal.slice(0, 120) : null;
        } else {
          updates.interviewerName = null;
        }
      } else {
        const [foundUser] = await db
          .select({ id: users.id, fullName: users.fullName })
          .from(users)
          .where(eq(users.id, rawId))
          .limit(1);
        if (foundUser) {
          updates.interviewerId = foundUser.id;
          updates.interviewerName = foundUser.fullName;
        }
      }
    } else if ('interviewerName' in body) {
      const val =
        typeof body.interviewerName === 'string'
          ? body.interviewerName.trim()
          : '';
      updates.interviewerName = val ? val.slice(0, 120) : null;
    }

    if ('interviewLocation' in body) {
      const val =
        typeof body.interviewLocation === 'string'
          ? body.interviewLocation.trim()
          : '';
      updates.interviewLocation = val ? val.slice(0, 160) : null;
    }

    if ('interviewScore' in body) {
      const scoreParsed = parseOptionalNumber(
        body.interviewScore,
        0,
        100,
        'درجة تقييم المقابلة'
      );
      if (scoreParsed.error) {
        return NextResponse.json({ error: scoreParsed.error }, { status: 400 });
      }
      updates.interviewScore =
        scoreParsed.value !== null ? Math.round(scoreParsed.value) : null;
    }

    if ('interviewRecommendation' in body) {
      const rawRec =
        typeof body.interviewRecommendation === 'string'
          ? body.interviewRecommendation.trim()
          : '';
      if (!rawRec) {
        updates.interviewRecommendation = null;
      } else if (
        VALID_RECOMMENDATIONS.has(rawRec as InterviewRecommendation)
      ) {
        updates.interviewRecommendation = rawRec;
      } else {
        return NextResponse.json(
          { error: 'قيمة توصية المقابلة غير صالحة' },
          { status: 400 }
        );
      }
    }

    if ('interviewNotes' in body) {
      const val =
        typeof body.interviewNotes === 'string'
          ? body.interviewNotes.trim()
          : '';
      updates.interviewNotes = val ? val.slice(0, 2000) : null;
    }

    if ('notes' in body) {
      const val = typeof body.notes === 'string' ? body.notes.trim() : '';
      updates.notes = val ? val.slice(0, 1500) : null;
    }

    if ('status' in body && body.status) {
      const rawStatus = String(body.status).trim();
      if (!VALID_APPLICATION_STATUSES.has(rawStatus as JobApplicationStatus)) {
        return NextResponse.json(
          { error: 'حالة طلب التوظيف غير صالحة' },
          { status: 400 }
        );
      }
      updates.status = rawStatus;
    } else {
      // Smart stage progression if caller didn't override status explicitly
      if (
        updates.interviewDate &&
        (existing.status === 'NEW' || existing.status === 'SCREENING')
      ) {
        updates.status = 'INTERVIEW_SCHEDULED';
      }
      if (
        (updates.interviewScore !== undefined &&
          updates.interviewScore !== null) ||
        updates.interviewRecommendation
      ) {
        if (
          existing.status === 'NEW' ||
          existing.status === 'SCREENING' ||
          existing.status === 'INTERVIEW_SCHEDULED'
        ) {
          updates.status = 'INTERVIEWED';
        }
      }
    }

    const [updated] = await db
      .update(hrJobApplications)
      .set(updates)
      .where(eq(hrJobApplications.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE',
      entity: 'HR_JOB_APPLICATION',
      entityId: updated.id,
      oldData: {
        status: existing.status,
        interviewDate: existing.interviewDate,
        interviewScore: existing.interviewScore,
      },
      newData: {
        status: updated.status,
        interviewDate: updated.interviewDate,
        interviewScore: updated.interviewScore,
        interviewRecommendation: updated.interviewRecommendation,
      },
    });

    revalidatePath('/dashboard/hr/recruitment');

    return NextResponse.json({
      success: true,
      application: serializeApplication(updated),
    });
  } catch (error) {
    console.error('PATCH /api/hr/recruitment error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث بيانات طلب العمل والمقابلة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !hasPermission(
      auth.dbUser.role,
      auth.dbUser.permissions,
      'hr',
      'recruitment',
      'delete'
    )
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف طلبات العمل' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json(
        { error: 'معرّف الطلب مطلوب للحذف' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(hrJobApplications)
      .where(eq(hrJobApplications.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'طلب التوظيف غير موجود' },
        { status: 404 }
      );
    }

    await db.delete(hrJobApplications).where(eq(hrJobApplications.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'HR_JOB_APPLICATION',
      entityId: existing.id,
      snapshot: existing,
      reason: `حذف طلب التوظيف ${existing.applicationNumber} (${existing.applicantName})`,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE',
      entity: 'HR_JOB_APPLICATION',
      entityId: existing.id,
      oldData: {
        applicationNumber: existing.applicationNumber,
        applicantName: existing.applicantName,
        jobTitle: existing.jobTitle,
      },
    });

    revalidatePath('/dashboard/hr/recruitment');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/hr/recruitment error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف طلب التوظيف' },
      { status: 500 }
    );
  }
}
