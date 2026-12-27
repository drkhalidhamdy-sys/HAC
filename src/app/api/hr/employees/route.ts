import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, desc, eq, ne } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { db } from '@/db/index.ts';
import { departments, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';

const ALLOWED_ROLES = [
  'SUPER_ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'ACCOUNTANT',
  'DOCTOR',
  'NURSE',
  'STOREKEEPER',
  'HR_OFFICER',
];

function resolveValidRole(rawRole: string) {
  if (!rawRole) return 'RECEPTIONIST';
  if (ALLOWED_ROLES.includes(rawRole)) return rawRole;
  const upper = rawRole.toUpperCase();
  if (ALLOWED_ROLES.includes(upper)) return upper;

  const map: Record<string, string> = {
    'مدير': 'MANAGER',
    'محاسب': 'ACCOUNTANT',
    'استقبال': 'RECEPTIONIST',
    'طبيب': 'DOCTOR',
    'ممرض': 'NURSE',
    'تمريض': 'NURSE',
    'مخزن': 'STOREKEEPER',
  };
  for (const [arKey, role] of Object.entries(map)) {
    if (rawRole.includes(arKey)) return role;
  }
  return 'RECEPTIONIST';
}

function sanitizeEmployee(u: typeof users.$inferSelect) {
  const { passwordHash: _passwordHash, ...safe } = u;
  return { ...safe, name: u.fullName };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const list = await db.select().from(users).orderBy(desc(users.createdAt));
    return NextResponse.json(list.map(sanitizeEmployee));
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'تعذر جلب الموظفين' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = String(body.name || body.fullName || '').trim();
    const phone = String(body.phone || '').trim();
    const jobTitle = String(body.jobTitle || body.role || '').trim();
    let department = String(body.department || '').trim();
    if (!department && body.departmentId) {
      const [dept] = await db
        .select()
        .from(departments)
        .where(eq(departments.id, String(body.departmentId)))
        .limit(1);
      department = dept?.name || String(body.departmentId);
    }
    const baseSalary = Number(body.baseSalary ?? body.salary ?? 0);
    const rawRole = String(body.role || 'RECEPTIONIST').trim();
    const email = String(body.email || '').trim() || `emp_${Date.now()}@medical-center.local`;
    const biometricIdRaw = String(body.biometricId || '').trim().slice(0, 40);
    if (biometricIdRaw && !/^[A-Za-z0-9_-]+$/.test(biometricIdRaw)) {
      return NextResponse.json(
        { error: 'رقم البصمة يجب أن يحتوي على أرقام أو حروف إنجليزية فقط' },
        { status: 400 }
      );
    }
    const biometricId = biometricIdRaw ? biometricIdRaw.replace(/^0+(?=\d)/, '') : null;

    if (!name) {
      return NextResponse.json({ error: 'يرجى إدخال اسم الموظف بالكامل' }, { status: 400 });
    }
    if (!department) {
      return NextResponse.json({ error: 'يرجى اختيار القسم الذي يعمل به الموظف' }, { status: 400 });
    }
    if (!Number.isFinite(baseSalary) || baseSalary < 0) {
      return NextResponse.json({ error: 'يرجى إدخال راتب أساسي صالح' }, { status: 400 });
    }

    if (biometricId) {
      const [conflict] = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.biometricId, biometricId))
        .limit(1);
      if (conflict) {
        return NextResponse.json(
          { error: `رقم البصمة (${biometricId}) مستخدم بالفعل للموظف: ${conflict.fullName}` },
          { status: 409 }
        );
      }
    }

    const hashedPassword = await bcrypt.hash('123456', 10);
    let validRole = resolveValidRole(rawRole);
    if (validRole === 'SUPER_ADMIN' && auth.dbUser.role !== 'SUPER_ADMIN') {
      validRole = 'MANAGER';
    }

    const [created] = await db
      .insert(users)
      .values({
        username: `${name}_${Date.now()}`,
        email,
        passwordHash: hashedPassword,
        fullName: name,
        phone: phone || null,
        role: validRole,
        jobTitle: jobTitle || rawRole,
        department,
        biometricId,
        baseSalary,
        isActive: true,
      })
      .returning();

    revalidatePath('/dashboard/hr/employees');
    revalidatePath('/dashboard/hr/payroll');
    revalidatePath('/dashboard/hr/attendance');

    return NextResponse.json({ success: true, employee: sanitizeEmployee(created) });
  } catch (err: any) {
    console.error('Create employee error:', err);
    return NextResponse.json({ error: err?.message || 'حدث خطأ أثناء حفظ بيانات الموظف' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const dbUser = auth.dbUser;
  if (dbUser.role !== 'SUPER_ADMIN') {
    const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
    const allowed = Boolean(eff.subModules['hr:employees']?.edit);
    if (!allowed) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تعديل بيانات الموظفين' },
        { status: 403 }
      );
    }
  }

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const name = String(body?.name ?? body?.fullName ?? '').trim();
    const phone = String(body?.phone ?? '').trim().slice(0, 40);
    const jobTitle = String(body?.jobTitle ?? '').trim().slice(0, 120);
    let department = String(body?.department ?? '').trim().slice(0, 120);

    if (!department && body?.departmentId) {
      const [dept] = await db
        .select()
        .from(departments)
        .where(eq(departments.id, String(body.departmentId)))
        .limit(1);
      department = dept?.name || String(body.departmentId);
    }

    if (!id) {
      return NextResponse.json({ error: 'معرف الموظف مطلوب' }, { status: 400 });
    }
    if (!name || name.length > 160) {
      return NextResponse.json({ error: 'يرجى إدخال اسم الموظف بالكامل بشكل صحيح' }, { status: 400 });
    }

    const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'الموظف غير موجود بالنظام' }, { status: 404 });
    }

    const baseSalary =
      body?.baseSalary !== undefined && body?.baseSalary !== ''
        ? Number(body.baseSalary)
        : body?.salary !== undefined && body?.salary !== ''
          ? Number(body.salary)
          : Number(existing.baseSalary ?? 0);

    if (!Number.isFinite(baseSalary) || baseSalary < 0) {
      return NextResponse.json({ error: 'الراتب الأساسي يجب أن يكون رقماً موجباً' }, { status: 400 });
    }

    const biometricIdRaw =
      body?.biometricId !== undefined
        ? String(body.biometricId ?? '').trim().slice(0, 40)
        : existing.biometricId || '';
    if (biometricIdRaw && !/^[A-Za-z0-9_-]+$/.test(biometricIdRaw)) {
      return NextResponse.json(
        { error: 'رقم البصمة يجب أن يحتوي على أرقام أو حروف إنجليزية فقط' },
        { status: 400 }
      );
    }
    const biometricId = biometricIdRaw ? biometricIdRaw.replace(/^0+(?=\d)/, '') : null;

    if (biometricId) {
      const [conflict] = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(and(eq(users.biometricId, biometricId), ne(users.id, id)))
        .limit(1);
      if (conflict) {
        return NextResponse.json(
          { error: `رقم البصمة (${biometricId}) مستخدم بالفعل للموظف: ${conflict.fullName}` },
          { status: 409 }
        );
      }
    }

    const nextEmail =
      body?.email !== undefined && String(body.email).trim()
        ? String(body.email).trim().slice(0, 180)
        : existing.email;

    if (nextEmail && nextEmail !== existing.email) {
      const [emailConflict] = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(and(eq(users.email, nextEmail), ne(users.id, id)))
        .limit(1);
      if (emailConflict) {
        return NextResponse.json(
          { error: `البريد الإلكتروني مستخدم بالفعل للموظف: ${emailConflict.fullName}` },
          { status: 409 }
        );
      }
    }

    const requestedRole = body?.role ? resolveValidRole(String(body.role).trim()) : existing.role;
    let nextRole = requestedRole;
    let nextIsActive =
      body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive !== false;

    // Prevent non-SUPER_ADMIN from elevating to or modifying a SUPER_ADMIN role/status
    if (dbUser.role !== 'SUPER_ADMIN') {
      if (existing.role === 'SUPER_ADMIN') {
        nextRole = existing.role;
        nextIsActive = existing.isActive !== false;
      } else if (nextRole === 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'لا يمكن منح صلاحية المدير العام إلا بواسطة المدير العام' },
          { status: 403 }
        );
      }
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: name,
        phone: phone || null,
        email: nextEmail,
        department: department || existing.department,
        jobTitle: jobTitle || existing.jobTitle,
        role: nextRole,
        biometricId,
        baseSalary,
        isActive: nextIsActive,
      })
      .where(eq(users.id, id))
      .returning();

    await logAudit({
      userId: dbUser.id,
      action: 'UPDATE_EMPLOYEE',
      entity: 'User',
      entityId: updated.id,
      oldData: sanitizeEmployee(existing),
      newData: sanitizeEmployee(updated),
    });

    revalidatePath('/dashboard/hr/employees');
    revalidatePath(`/dashboard/hr/employees/${updated.id}`);
    revalidatePath('/dashboard/hr/payroll');
    revalidatePath('/dashboard/hr/attendance');
    revalidatePath('/dashboard/hr/shifts');
    revalidatePath('/dashboard/hr');
    revalidatePath('/dashboard/settings/users-roles');

    return NextResponse.json({ success: true, employee: sanitizeEmployee(updated) });
  } catch (err: unknown) {
    console.error('Update employee error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تعديل بيانات الموظف' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرف الموظف مطلوب' }, { status: 400 });
    }
    await db.delete(users).where(eq(users.id, id));
    revalidatePath('/dashboard/hr/employees');
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'تعذر حذف الموظف' }, { status: 500 });
  }
}
