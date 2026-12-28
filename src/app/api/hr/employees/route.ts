import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { db } from '@/db/index.ts';
import { departments, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  canManageUsers,
  getDefaultPermissionsForRole,
  resolveEffectivePermissions,
  sanitizePermissions,
  VALID_ROLE_IDS,
} from '@/lib/permissions';
import { getEffectiveRoleTemplate } from '@/lib/role-templates';
import { logAudit } from '@/lib/security';

function resolveValidRole(rawRole: string) {
  if (!rawRole) return 'EMPLOYEE';
  if (VALID_ROLE_IDS.has(rawRole)) return rawRole;
  const upper = rawRole.toUpperCase();
  if (VALID_ROLE_IDS.has(upper)) return upper;

  const map: Record<string, string> = {
    'مدير': 'MANAGER',
    'محاسب': 'ACCOUNTANT',
    'استقبال': 'RECEPTIONIST',
    'طبيب': 'DOCTOR',
    'ممرض': 'NURSE',
    'تمريض': 'NURSE',
    'مخزن': 'STOREKEEPER',
    'موارد بشرية': 'HR_OFFICER',
    'مساحتي': 'EMPLOYEE',
    'موظف جديد': 'EMPLOYEE',
  };
  for (const [arKey, role] of Object.entries(map)) {
    if (rawRole.includes(arKey)) return role;
  }
  return 'EMPLOYEE';
}

function sanitizeEmployee(u: typeof users.$inferSelect) {
  const { passwordHash: _passwordHash, ...safe } = u;
  return {
    ...safe,
    name: u.fullName,
    permissions: resolveEffectivePermissions(u.role, u.permissions),
  };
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
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const dbUser = auth.dbUser;
  if (dbUser.role !== 'SUPER_ADMIN') {
    const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
    if (!eff.subModules['hr:employees']?.create) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية إضافة موظفين جدد' },
        { status: 403 }
      );
    }
  }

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
    const rawRole = String(body.role || 'EMPLOYEE').trim();
    const email = String(body.email || '').trim().toLowerCase() || `emp_${Date.now()}@medical-center.local`;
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

    const canEditRoles = canManageUsers(dbUser.role, dbUser.permissions, 'edit');
    let validRole = canEditRoles ? resolveValidRole(rawRole) : 'EMPLOYEE';
    if (validRole === 'SUPER_ADMIN' && dbUser.role !== 'SUPER_ADMIN') {
      validRole = 'MANAGER';
    }

    const initialPermissions =
      canEditRoles && body.permissions !== undefined
        ? sanitizePermissions(body.permissions, validRole)
        : await getEffectiveRoleTemplate(validRole);

    const hashedPassword = await bcrypt.hash('123456', 10);

    const [created] = await db
      .insert(users)
      .values({
        username: `emp_${Date.now()}`,
        email,
        passwordHash: hashedPassword,
        fullName: name,
        phone: phone || null,
        role: validRole,
        permissions: initialPermissions,
        jobTitle: jobTitle || rawRole,
        department,
        biometricId,
        baseSalary,
        isActive: true,
      })
      .returning();

    await logAudit({
      userId: dbUser.id,
      action: 'CREATE_EMPLOYEE',
      entity: 'User',
      entityId: created.id,
      newData: sanitizeEmployee(created),
    });

    revalidatePath('/dashboard/hr/employees');
    revalidatePath('/dashboard/hr/payroll');
    revalidatePath('/dashboard/hr/attendance');
    revalidatePath('/dashboard/settings/users-roles');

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

    const canEditRoles = canManageUsers(dbUser.role, dbUser.permissions, 'edit');
    const requestedRole = body?.role ? resolveValidRole(String(body.role).trim()) : existing.role;
    const roleChanged = requestedRole !== existing.role;
    const permissionsRequested =
      body?.permissions !== undefined || body?.resetToRoleDefaults === true;

    if ((roleChanged || permissionsRequested) && !canEditRoles) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تعديل دور أو صلاحيات المستخدمين' },
        { status: 403 }
      );
    }

    let nextRole = canEditRoles ? requestedRole : existing.role;
    let nextIsActive =
      body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive !== false;

    // Prevent self-deactivation
    if (existing.id === dbUser.id && !nextIsActive) {
      return NextResponse.json(
        { error: 'لا يمكنك تعطيل حسابك الشخصي أثناء تسجيل الدخول' },
        { status: 400 }
      );
    }

    // Prevent non-SUPER_ADMIN from elevating to or modifying a SUPER_ADMIN role/status/permissions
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

    // Prevent removing or deactivating the last active SUPER_ADMIN
    if (existing.role === 'SUPER_ADMIN' && (nextRole !== 'SUPER_ADMIN' || !nextIsActive)) {
      const activeAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`${users.role} = 'SUPER_ADMIN' AND ${users.isActive} = true`);
      if (activeAdmins.length <= 1) {
        return NextResponse.json(
          { error: 'لا يمكن تعطيل أو تغيير دور آخر مدير نظام عام نشط في النظام' },
          { status: 400 }
        );
      }
    }

    // Synchronize users.permissions with role changes and custom permission selections
    let nextPermissions = existing.permissions;
    if (canEditRoles && !(existing.role === 'SUPER_ADMIN' && dbUser.role !== 'SUPER_ADMIN')) {
      if (nextRole === 'SUPER_ADMIN') {
        nextPermissions = getDefaultPermissionsForRole('SUPER_ADMIN');
      } else if (body?.resetToRoleDefaults === true) {
        nextPermissions = await getEffectiveRoleTemplate(nextRole);
      } else if (body?.permissions !== undefined) {
        nextPermissions = sanitizePermissions(body.permissions, nextRole);
      } else if (nextRole !== existing.role) {
        nextPermissions = await getEffectiveRoleTemplate(nextRole);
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
        permissions: nextPermissions,
        biometricId,
        baseSalary,
        isActive: nextIsActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    await logAudit({
      userId: dbUser.id,
      action: roleChanged || permissionsRequested ? 'UPDATE_EMPLOYEE_PERMISSIONS' : 'UPDATE_EMPLOYEE',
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
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const dbUser = auth.dbUser;
  if (dbUser.role !== 'SUPER_ADMIN') {
    const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
    if (!eff.subModules['hr:employees']?.delete) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية حذف الموظفين' },
        { status: 403 }
      );
    }
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرف الموظف مطلوب' }, { status: 400 });
    }
    if (id === dbUser.id) {
      return NextResponse.json(
        { error: 'لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول' },
        { status: 400 }
      );
    }

    const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target) {
      return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 });
    }
    if (target.role === 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'لا يمكن حذف حساب مدير النظام العام من هذه الشاشة' },
        { status: 403 }
      );
    }

    await db.delete(users).where(eq(users.id, id));
    revalidatePath('/dashboard/hr/employees');
    revalidatePath('/dashboard/settings/users-roles');
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'تعذر حذف الموظف' }, { status: 500 });
  }
}
