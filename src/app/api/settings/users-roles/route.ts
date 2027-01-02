import { NextResponse } from 'next/server';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { auditLogs, departments, safes, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hashLocalPassword } from '@/lib/local-auth';
import { logAudit, logDeletion } from '@/lib/security';
import {
  VALID_ROLE_IDS,
  canManageUsers,
  getDefaultPermissionsForRole,
  resolveEffectivePermissions,
  sanitizePermissions,
} from '@/lib/permissions';
import {
  arePermissionsEqual,
  clampPermissionsToActor,
  getAllRoleTemplates,
  getEffectiveRoleTemplate,
  isEditableRoleId,
  resetCustomRoleTemplate,
  saveCustomRoleTemplate,
} from '@/lib/role-templates';
import {
  getOnboardingState,
  isValidLoginMethod,
  linkGoogleUserToEmployee,
  listUnlinkedEmployees,
  rankEmployeesForApplicant,
  setLoginMethodPolicy,
  setRequireNewUserApproval,
  updatePendingAccessRequestStatus,
} from '@/lib/user-onboarding';
import { normalizeSystemSignature } from '@/lib/user-signature';

interface SafeUserDto {
  id: string;
  uid: string | null;
  username: string | null;
  email: string | null;
  fullName: string;
  systemSignature: string | null;
  phone: string | null;
  role: string;
  jobTitle: string | null;
  department: string | null;
  isActive: boolean;
  hasLocalPassword: boolean;
  hasLoggedIn: boolean;
  lastLoginAt: string | null;
  hasCustomPermissions: boolean;
  permissions: ReturnType<typeof resolveEffectivePermissions>;
  createdAt: string;
  updatedAt: string;
}

function toSafeUserDto(
  row: typeof users.$inferSelect,
  loginMeta?: { hasLoggedIn?: boolean; lastLoginAt?: string | null }
): SafeUserDto {
  return {
    id: row.id,
    uid: row.uid ?? null,
    username: row.username ?? null,
    email: row.email ?? null,
    fullName: row.fullName,
    systemSignature: row.systemSignature ?? null,
    phone: row.phone ?? null,
    role: row.role,
    jobTitle: row.jobTitle ?? null,
    department: row.department ?? null,
    isActive: row.isActive,
    hasLocalPassword: Boolean(row.passwordHash && row.passwordHash.startsWith('$2')),
    hasLoggedIn: Boolean(row.uid || loginMeta?.hasLoggedIn),
    lastLoginAt: loginMeta?.lastLoginAt ?? null,
    hasCustomPermissions: Boolean(row.permissions),
    permissions: resolveEffectivePermissions(row.role, row.permissions),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

    const actor = auth.dbUser;
    if (!canManageUsers(actor.role, actor.permissions, 'view')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية الاطلاع على إدارة المستخدمين والصلاحيات' },
        { status: 403 }
      );
    }

    const [
      userRows,
      deptRows,
      safeRows,
      onboardingState,
      unlinkedEmployees,
      activityRows,
      baseRoleTemplates,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(departments).orderBy(departments.name),
      db
        .select({
          id: safes.id,
          name: safes.name,
          type: safes.type,
          isActive: safes.isActive,
          isLinkedToAccounts: safes.isLinkedToAccounts,
        })
        .from(safes)
        .orderBy(asc(safes.createdAt), asc(safes.name)),
      getOnboardingState(),
      listUnlinkedEmployees({ includeSuperAdmin: actor.role === 'SUPER_ADMIN' }),
      db
        .select({
          userId: auditLogs.userId,
          lastActivityAt: sql<string>`max(${auditLogs.createdAt})`,
        })
        .from(auditLogs)
        .groupBy(auditLogs.userId)
        .catch(() => []),
      getAllRoleTemplates(),
    ]);

    const roleUserCounts = new Map<string, number>();
    for (const u of userRows) {
      roleUserCounts.set(u.role, (roleUserCounts.get(u.role) || 0) + 1);
    }

    const roleTemplates = Object.fromEntries(
      Object.entries(baseRoleTemplates).map(([roleId, entry]) => [
        roleId,
        {
          ...entry,
          userCount: roleUserCounts.get(roleId) || 0,
        },
      ])
    );

    const activityByUserId = new Map<string, string | null>();
    for (const row of activityRows) {
      if (row.userId) {
        activityByUserId.set(
          row.userId,
          row.lastActivityAt ? new Date(row.lastActivityAt).toISOString() : null
        );
      }
    }

    const linkedUidSet = new Set(
      userRows.map((u) => u.uid).filter((uid): uid is string => Boolean(uid))
    );

    const enrichedRequests = onboardingState.pendingRequests
      .filter((reqItem) => !linkedUidSet.has(reqItem.uid))
      .map((reqItem) => {
        const ranked = rankEmployeesForApplicant(
          { displayName: reqItem.displayName, email: reqItem.email },
          unlinkedEmployees
        );
        const topMatches = ranked.filter((e) => e.matchScore >= 40).slice(0, 3);
        return {
          ...reqItem,
          suggestedEmployeeId: topMatches[0]?.id ?? null,
          suggestedEmployees: topMatches.map((e) => ({
            id: e.id,
            fullName: e.fullName,
            department: e.department,
            jobTitle: e.jobTitle,
            role: e.role,
            matchScore: e.matchScore,
          })),
        };
      });

    return NextResponse.json({
      currentUserId: actor.id,
      currentUserRole: actor.role,
      users: userRows.map((u) =>
        toSafeUserDto(u, {
          hasLoggedIn:
            Boolean(u.uid) || u.id === actor.id || activityByUserId.has(u.id),
          lastLoginAt: activityByUserId.get(u.id) ?? null,
        })
      ),
      departments: deptRows.map((d) => ({ id: d.id, name: d.name })),
      safes: safeRows,
      requireNewUserApproval: onboardingState.requireNewUserApproval,
      loginMethod: onboardingState.loginMethod,
      pendingRequests: enrichedRequests,
      unlinkedEmployees,
      roleTemplates,
    });
  } catch (error) {
    console.error('GET /api/settings/users-roles error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قائمة المستخدمين والصلاحيات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

    const actor = auth.dbUser;
    if (!canManageUsers(actor.role, actor.permissions, 'create')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية إضافة مستخدمين جدد' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const systemSignature = normalizeSystemSignature(body.systemSignature);
    const username =
      typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
    const department =
      typeof body.department === 'string' ? body.department.trim().slice(0, 120) : '';
    const jobTitle =
      typeof body.jobTitle === 'string' ? body.jobTitle.trim().slice(0, 120) : '';
    const role = typeof body.role === 'string' ? body.role.trim() : 'RECEPTIONIST';

    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ error: 'يرجى إدخال اسم المستخدم بالكامل' }, { status: 400 });
    }

    if (username && !/^[a-z0-9._-]{3,40}$/.test(username)) {
      return NextResponse.json(
        { error: 'اسم المستخدم المحلي يجب أن يكون بالإنجليزية (3 إلى 40 حرفاً بدون مسافات)' },
        { status: 400 }
      );
    }

    if (!email && !username) {
      return NextResponse.json(
        { error: 'يرجى إدخال البريد الإلكتروني أو اسم مستخدم محلي على الأقل' },
        { status: 400 }
      );
    }

    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { error: 'صيغة البريد الإلكتروني غير صحيحة' },
        { status: 400 }
      );
    }

    if (rawPassword && rawPassword.length < 8) {
      return NextResponse.json(
        { error: 'كلمة المرور المحلية يجب أن لا تقل عن 8 أحرف' },
        { status: 400 }
      );
    }

    if (!VALID_ROLE_IDS.has(role)) {
      return NextResponse.json({ error: 'الدور الوظيفي المختار غير صالح' }, { status: 400 });
    }

    if (role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'فقط مدير النظام العام يمكنه منح صلاحية مدير النظام العام' },
        { status: 403 }
      );
    }

    if (email) {
      const [duplicate] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (duplicate) {
        return NextResponse.json(
          { error: 'يوجد مستخدم مسجل بهذا البريد الإلكتروني بالفعل' },
          { status: 409 }
        );
      }
    }

    if (username) {
      const [dupUsername] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(coalesce(${users.username}, '')) = ${username}`)
        .limit(1);

      if (dupUsername) {
        return NextResponse.json(
          { error: 'اسم المستخدم المحلي مستخدم بالفعل لحساب آخر' },
          { status: 409 }
        );
      }
    }

    const sanitizedPermissions = body.permissions
      ? sanitizePermissions(body.permissions, role)
      : await getEffectiveRoleTemplate(role);

    const passwordHash = rawPassword ? await hashLocalPassword(rawPassword) : '';

    const [created] = await db
      .insert(users)
      .values({
        fullName: fullName.slice(0, 120),
        systemSignature,
        username: username || null,
        email: email || `${username}@clinic.local`,
        phone: phone || null,
        department: department || null,
        jobTitle: jobTitle || null,
        role,
        passwordHash,
        permissions: sanitizedPermissions,
        isActive: body.isActive === false ? false : true,
      })
      .returning();

    await logAudit({
      userId: actor.id,
      action: 'CREATE_USER',
      entity: 'users',
      entityId: created.id,
      newData: {
        fullName: created.fullName,
        systemSignature: created.systemSignature,
        email: created.email,
        role: created.role,
        department: created.department,
        isActive: created.isActive,
      },
    });

    revalidatePath('/dashboard/settings/users-roles');
    revalidatePath('/dashboard/hr/employees');

    return NextResponse.json({ user: toSafeUserDto(created) }, { status: 201 });
  } catch (error) {
    console.error('POST /api/settings/users-roles error:', error);
    return NextResponse.json(
      { error: 'تعذر إنشاء حساب المستخدم الجديد' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

    const actor = auth.dbUser;
    if (!canManageUsers(actor.role, actor.permissions, 'edit')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تعديل المستخدمين والصلاحيات' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const patchAction = typeof body?.action === 'string' ? body.action.trim() : '';

    // Action 1: Toggle "Require admin approval for new users"
    if (patchAction === 'toggle_approval') {
      const enabled = Boolean(body?.requireNewUserApproval);
      const saved = await setRequireNewUserApproval(enabled);
      await logAudit({
        userId: actor.id,
        action: 'TOGGLE_NEW_USER_APPROVAL',
        entity: 'center_settings',
        entityId: 'default',
        newData: { requireNewUserApproval: saved },
      });
      revalidatePath('/dashboard/settings/users-roles');
      return NextResponse.json({ success: true, requireNewUserApproval: saved });
    }

    // Action 1A: Update allowed login methods (GOOGLE_ONLY | LOCAL_ONLY | BOTH)
    if (patchAction === 'update_login_method') {
      const requestedMethod =
        typeof body?.loginMethod === 'string' ? body.loginMethod.trim().toUpperCase() : '';
      if (!isValidLoginMethod(requestedMethod)) {
        return NextResponse.json(
          { error: 'طريقة تسجيل الدخول المختارة غير صالحة' },
          { status: 400 }
        );
      }

      // Admin lockout safeguards before restricting authentication methods
      if (requestedMethod === 'LOCAL_ONLY') {
        const activeAdmins = await db
          .select({
            id: users.id,
            passwordHash: users.passwordHash,
            username: users.username,
            email: users.email,
          })
          .from(users)
          .where(and(eq(users.role, 'SUPER_ADMIN'), eq(users.isActive, true)));

        const hasLocalAdmin = activeAdmins.some(
          (a) =>
            Boolean(a.passwordHash && a.passwordHash.startsWith('$2')) &&
            Boolean((a.username && a.username.trim()) || (a.email && a.email.trim()))
        );

        if (!hasLocalAdmin) {
          return NextResponse.json(
            {
              error:
                'لا يمكن التبديل إلى (محلي فقط) قبل تعيين كلمة مرور محلية لحساب مدير نظام نشط واحد على الأقل لتجنب إغلاق الدخول على النظام.',
            },
            { status: 400 }
          );
        }
      } else if (requestedMethod === 'GOOGLE_ONLY') {
        const activeAdmins = await db
          .select({
            id: users.id,
            uid: users.uid,
            email: users.email,
          })
          .from(users)
          .where(and(eq(users.role, 'SUPER_ADMIN'), eq(users.isActive, true)));

        const hasGoogleAdmin = activeAdmins.some((a) => {
          const email = (a.email || '').trim().toLowerCase();
          return Boolean(a.uid) || (Boolean(email) && !email.endsWith('.local'));
        });

        if (!hasGoogleAdmin) {
          return NextResponse.json(
            {
              error:
                'لا يمكن التبديل إلى (جوجل فقط) لعدم وجود حساب مدير نظام نشط مرتبط ببريد إلكتروني صالح لـ Google.',
            },
            { status: 400 }
          );
        }
      }

      const saved = await setLoginMethodPolicy(requestedMethod);
      await logAudit({
        userId: actor.id,
        action: 'UPDATE_LOGIN_METHOD',
        entity: 'center_settings',
        entityId: 'default',
        newData: { loginMethod: saved },
      });
      revalidatePath('/dashboard/settings/users-roles');
      return NextResponse.json({ success: true, loginMethod: saved });
    }

    // Action 1B: Save global permission template for a job role (and optionally bulk-apply)
    if (patchAction === 'save_role_template') {
      const targetRole = typeof body?.role === 'string' ? body.role.trim() : '';
      if (targetRole === 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'لا يمكن تعديل قالب صلاحيات مدير النظام العام' },
          { status: 403 }
        );
      }
      if (!isEditableRoleId(targetRole)) {
        return NextResponse.json(
          { error: 'الدور الوظيفي المحدد غير صالح' },
          { status: 400 }
        );
      }
      if (!body?.permissions || typeof body.permissions !== 'object' || Array.isArray(body.permissions)) {
        return NextResponse.json(
          { error: 'بيانات مصفوفة الصلاحيات غير صالحة' },
          { status: 400 }
        );
      }

      const rawApplyMode = typeof body?.applyMode === 'string' ? body.applyMode.trim() : 'all';
      const applyMode: 'all' | 'non_custom' | 'new_only' =
        rawApplyMode === 'non_custom' || rawApplyMode === 'new_only' ? rawApplyMode : 'all';

      const previousTemplate = await getEffectiveRoleTemplate(targetRole);
      const builtInDefault = getDefaultPermissionsForRole(targetRole);
      const sanitizedRequested = sanitizePermissions(body.permissions, targetRole);
      const safeTemplate = clampPermissionsToActor(
        sanitizedRequested,
        actor.role,
        actor.permissions,
        targetRole
      );

      const { saved } = await saveCustomRoleTemplate(targetRole, safeTemplate);

      let affectedUsersCount = 0;
      let skippedSelf = false;

      if (applyMode !== 'new_only') {
        const roleUsers = await db
          .select({
            id: users.id,
            role: users.role,
            permissions: users.permissions,
          })
          .from(users)
          .where(and(eq(users.role, targetRole), ne(users.role, 'SUPER_ADMIN')));

        const targetIds: string[] = [];
        for (const u of roleUsers) {
          if (u.id === actor.id) {
            skippedSelf = true;
            continue;
          }
          if (applyMode === 'all') {
            targetIds.push(u.id);
          } else {
            const effective = resolveEffectivePermissions(u.role, u.permissions);
            const isDefaultOrPrev =
              !u.permissions ||
              arePermissionsEqual(effective, previousTemplate) ||
              arePermissionsEqual(effective, builtInDefault);
            if (isDefaultOrPrev) {
              targetIds.push(u.id);
            }
          }
        }

        if (targetIds.length > 0) {
          await db
            .update(users)
            .set({
              permissions: saved,
              updatedAt: new Date(),
            })
            .where(and(inArray(users.id, targetIds), eq(users.role, targetRole)));
          affectedUsersCount = targetIds.length;
        }
      }

      await logAudit({
        userId: actor.id,
        action: 'UPDATE_ROLE_TEMPLATE',
        entity: 'center_settings',
        entityId: `role:${targetRole}`,
        newData: {
          role: targetRole,
          applyMode,
          affectedUsersCount,
          skippedSelf,
        },
      });

      revalidatePath('/dashboard/settings/users-roles');
      revalidatePath('/dashboard/hr/employees');

      const [freshTemplates, allRoleRows] = await Promise.all([
        getAllRoleTemplates(),
        db.select({ role: users.role }).from(users),
      ]);
      const counts = new Map<string, number>();
      for (const r of allRoleRows) {
        counts.set(r.role, (counts.get(r.role) || 0) + 1);
      }
      const roleTemplatesWithCounts = Object.fromEntries(
        Object.entries(freshTemplates).map(([rId, entry]) => [
          rId,
          { ...entry, userCount: counts.get(rId) || 0 },
        ])
      );

      return NextResponse.json({
        success: true,
        role: targetRole,
        applyMode,
        affectedUsersCount,
        skippedSelf,
        roleTemplates: roleTemplatesWithCounts,
      });
    }

    // Action 1C: Reset a job role template back to the system built-in default
    if (patchAction === 'reset_role_template') {
      const targetRole = typeof body?.role === 'string' ? body.role.trim() : '';
      if (targetRole === 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'لا يمكن إعادة تعيين قالب صلاحيات مدير النظام العام' },
          { status: 403 }
        );
      }
      if (!isEditableRoleId(targetRole)) {
        return NextResponse.json(
          { error: 'الدور الوظيفي المحدد غير صالح' },
          { status: 400 }
        );
      }

      const rawApplyMode = typeof body?.applyMode === 'string' ? body.applyMode.trim() : 'all';
      const applyMode: 'all' | 'non_custom' | 'new_only' =
        rawApplyMode === 'non_custom' || rawApplyMode === 'new_only' ? rawApplyMode : 'all';

      const previousTemplate = await getEffectiveRoleTemplate(targetRole);
      const builtInDefault = await resetCustomRoleTemplate(targetRole);
      const safeDefaultToApply = clampPermissionsToActor(
        builtInDefault,
        actor.role,
        actor.permissions,
        targetRole
      );

      let affectedUsersCount = 0;
      let skippedSelf = false;

      if (applyMode !== 'new_only') {
        const roleUsers = await db
          .select({
            id: users.id,
            role: users.role,
            permissions: users.permissions,
          })
          .from(users)
          .where(and(eq(users.role, targetRole), ne(users.role, 'SUPER_ADMIN')));

        const targetIds: string[] = [];
        for (const u of roleUsers) {
          if (u.id === actor.id) {
            skippedSelf = true;
            continue;
          }
          if (applyMode === 'all') {
            targetIds.push(u.id);
          } else {
            const effective = resolveEffectivePermissions(u.role, u.permissions);
            const isDefaultOrPrev =
              !u.permissions ||
              arePermissionsEqual(effective, previousTemplate) ||
              arePermissionsEqual(effective, builtInDefault);
            if (isDefaultOrPrev) {
              targetIds.push(u.id);
            }
          }
        }

        if (targetIds.length > 0) {
          await db
            .update(users)
            .set({
              permissions: safeDefaultToApply,
              updatedAt: new Date(),
            })
            .where(and(inArray(users.id, targetIds), eq(users.role, targetRole)));
          affectedUsersCount = targetIds.length;
        }
      }

      await logAudit({
        userId: actor.id,
        action: 'RESET_ROLE_TEMPLATE',
        entity: 'center_settings',
        entityId: `role:${targetRole}`,
        newData: {
          role: targetRole,
          applyMode,
          affectedUsersCount,
          skippedSelf,
        },
      });

      revalidatePath('/dashboard/settings/users-roles');
      revalidatePath('/dashboard/hr/employees');

      const [freshTemplates, allRoleRows] = await Promise.all([
        getAllRoleTemplates(),
        db.select({ role: users.role }).from(users),
      ]);
      const counts = new Map<string, number>();
      for (const r of allRoleRows) {
        counts.set(r.role, (counts.get(r.role) || 0) + 1);
      }
      const roleTemplatesWithCounts = Object.fromEntries(
        Object.entries(freshTemplates).map(([rId, entry]) => [
          rId,
          { ...entry, userCount: counts.get(rId) || 0 },
        ])
      );

      return NextResponse.json({
        success: true,
        role: targetRole,
        applyMode,
        affectedUsersCount,
        skippedSelf,
        roleTemplates: roleTemplatesWithCounts,
      });
    }

    // Action 2: Approve a pending access request (link to existing employee OR create new user)
    if (patchAction === 'approve_request') {
      const reqUid = typeof body?.uid === 'string' ? body.uid.trim() : '';
      if (!reqUid) {
        return NextResponse.json({ error: 'معرّف طلب الدخول مطلوب' }, { status: 400 });
      }
      const state = await getOnboardingState();
      const pending = state.pendingRequests.find((r) => r.uid === reqUid);
      if (!pending) {
        return NextResponse.json({ error: 'طلب الدخول غير موجود أو تمت معالجته بالفعل' }, { status: 404 });
      }

      const employeeId =
        typeof body?.employeeId === 'string' ? body.employeeId.trim() : '';

      if (employeeId) {
        const linkedRes = await linkGoogleUserToEmployee({
          uid: pending.uid,
          email: pending.email,
          employeeId,
          allowSuperAdmin: actor.role === 'SUPER_ADMIN',
        });
        if ('error' in linkedRes && linkedRes.error) {
          return NextResponse.json(
            { error: linkedRes.error },
            { status: linkedRes.status || 400 }
          );
        }
        const linked = linkedRes.user!;
        await logAudit({
          userId: actor.id,
          action: 'APPROVE_AND_LINK_USER',
          entity: 'users',
          entityId: linked.id,
          newData: {
            fullName: linked.fullName,
            email: linked.email,
            role: linked.role,
          },
        });
        revalidatePath('/dashboard/settings/users-roles');
        revalidatePath('/dashboard/hr/employees');
        return NextResponse.json({
          success: true,
          mode: 'linked',
          user: toSafeUserDto(linked),
        });
      }

      // Create new standalone user from the request
      const assignedRole =
        typeof body?.role === 'string' && VALID_ROLE_IDS.has(body.role.trim())
          ? body.role.trim()
          : 'RECEPTIONIST';
      if (assignedRole === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'فقط مدير النظام العام يمكنه منح صلاحية مدير النظام العام' },
          { status: 403 }
        );
      }

      const fullName =
        typeof body?.fullName === 'string' && body.fullName.trim().length >= 2
          ? body.fullName.trim().slice(0, 120)
          : pending.displayName;
      const department =
        typeof body?.department === 'string' && body.department.trim()
          ? body.department.trim().slice(0, 120)
          : null;

      const [dupEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${pending.email}`)
        .limit(1);
      if (dupEmail) {
        return NextResponse.json(
          { error: 'يوجد مستخدم مسجل بهذا البريد الإلكتروني بالفعل؛ يمكنك ربط الطلب به.' },
          { status: 409 }
        );
      }

      const [created] = await db
        .insert(users)
        .values({
          uid: pending.uid,
          username: pending.uid,
          email: pending.email,
          fullName,
          department,
          role: assignedRole,
          passwordHash: '',
          permissions: await getEffectiveRoleTemplate(assignedRole),
          isActive: true,
        })
        .returning();

      await updatePendingAccessRequestStatus(pending.uid, 'REMOVE');

      await logAudit({
        userId: actor.id,
        action: 'APPROVE_NEW_USER',
        entity: 'users',
        entityId: created.id,
        newData: {
          fullName: created.fullName,
          email: created.email,
          role: created.role,
        },
      });

      revalidatePath('/dashboard/settings/users-roles');
      revalidatePath('/dashboard/hr/employees');
      return NextResponse.json({
        success: true,
        mode: 'created',
        user: toSafeUserDto(created),
      });
    }

    // Action 3: Reject or dismiss a pending access request
    if (patchAction === 'reject_request') {
      const reqUid = typeof body?.uid === 'string' ? body.uid.trim() : '';
      if (!reqUid) {
        return NextResponse.json({ error: 'معرّف طلب الدخول مطلوب' }, { status: 400 });
      }
      const mode = body?.remove === true ? 'REMOVE' : 'REJECT';
      const targetReq = await updatePendingAccessRequestStatus(reqUid, mode);
      if (!targetReq) {
        return NextResponse.json({ error: 'طلب الدخول غير موجود' }, { status: 404 });
      }
      await logAudit({
        userId: actor.id,
        action: mode === 'REMOVE' ? 'REMOVE_USER_ACCESS_REQUEST' : 'REJECT_USER_ACCESS_REQUEST',
        entity: 'center_settings',
        entityId: reqUid,
        newData: { email: targetReq.email, displayName: targetReq.displayName },
      });
      revalidatePath('/dashboard/settings/users-roles');
      return NextResponse.json({ success: true });
    }

    const targetId = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!targetId) {
      return NextResponse.json({ error: 'معرّف المستخدم مطلوب' }, { status: 400 });
    }

    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: 'المستخدم غير موجود' }, { status: 404 });
    }

    // Non-SUPER_ADMIN cannot modify a SUPER_ADMIN account
    if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'لا يمكن تعديل حساب مدير النظام العام إلا بواسطة مدير نظام عام' },
        { status: 403 }
      );
    }

    const nextRole =
      typeof body.role === 'string' && body.role.trim()
        ? body.role.trim()
        : target.role;

    if (!VALID_ROLE_IDS.has(nextRole)) {
      return NextResponse.json({ error: 'الدور الوظيفي المختار غير صالح' }, { status: 400 });
    }

    if (nextRole === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'فقط مدير النظام العام يمكنه الترقية لصلاحية مدير النظام العام' },
        { status: 403 }
      );
    }

    const nextIsActive =
      typeof body.isActive === 'boolean' ? body.isActive : target.isActive;

    // Prevent self-deactivation
    if (target.id === actor.id && !nextIsActive) {
      return NextResponse.json(
        { error: 'لا يمكنك تعطيل حسابك الشخصي أثناء تسجيل الدخول' },
        { status: 400 }
      );
    }

    // Prevent removing or deactivating the last active SUPER_ADMIN
    if (target.role === 'SUPER_ADMIN' && (nextRole !== 'SUPER_ADMIN' || !nextIsActive)) {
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

    const nextFullName =
      typeof body.fullName === 'string' && body.fullName.trim().length >= 2
        ? body.fullName.trim().slice(0, 120)
        : target.fullName;

    const nextSystemSignature =
      body.systemSignature !== undefined
        ? normalizeSystemSignature(body.systemSignature)
        : target.systemSignature;

    const nextPhone =
      typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : target.phone;

    const nextDepartment =
      typeof body.department === 'string'
        ? body.department.trim().slice(0, 120) || null
        : target.department;

    const nextJobTitle =
      typeof body.jobTitle === 'string'
        ? body.jobTitle.trim().slice(0, 120) || null
        : target.jobTitle;

    let nextEmail = target.email;
    if (typeof body.email === 'string' && body.email.trim()) {
      const normalized = body.email.trim().toLowerCase();
      if (!isValidEmail(normalized)) {
        return NextResponse.json({ error: 'صيغة البريد الإلكتروني غير صحيحة' }, { status: 400 });
      }
      if (normalized !== (target.email || '').toLowerCase()) {
        const [dup] = await db
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${normalized}`)
          .limit(1);
        if (dup && dup.id !== target.id) {
          return NextResponse.json(
            { error: 'البريد الإلكتروني مستخدم بالفعل لحساب آخر' },
            { status: 409 }
          );
        }
      }
      nextEmail = normalized;
    }

    let nextUsername = target.username;
    if (typeof body.username === 'string') {
      const normalizedU = body.username.trim().toLowerCase();
      if (normalizedU) {
        if (!/^[a-z0-9._-]{3,40}$/.test(normalizedU)) {
          return NextResponse.json(
            { error: 'اسم المستخدم المحلي يجب أن يكون بالإنجليزية (3 إلى 40 حرفاً بدون مسافات)' },
            { status: 400 }
          );
        }
        if (normalizedU !== (target.username || '').toLowerCase()) {
          const [dupU] = await db
            .select({ id: users.id })
            .from(users)
            .where(sql`lower(coalesce(${users.username}, '')) = ${normalizedU}`)
            .limit(1);
          if (dupU && dupU.id !== target.id) {
            return NextResponse.json(
              { error: 'اسم المستخدم المحلي مستخدم بالفعل لحساب آخر' },
              { status: 409 }
            );
          }
        }
        nextUsername = normalizedU;
      } else {
        nextUsername = null;
      }
    }

    let nextPasswordHash = target.passwordHash;
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 8) {
        return NextResponse.json(
          { error: 'كلمة المرور المحلية يجب أن لا تقل عن 8 أحرف' },
          { status: 400 }
        );
      }
      nextPasswordHash = await hashLocalPassword(body.password);
    }

    let nextPermissions = target.permissions;
    if (nextRole === 'SUPER_ADMIN') {
      nextPermissions = getDefaultPermissionsForRole('SUPER_ADMIN');
    } else if (body.resetToRoleDefaults === true) {
      nextPermissions = await getEffectiveRoleTemplate(nextRole);
    } else if (body.permissions !== undefined) {
      const sanitizedReq = sanitizePermissions(body.permissions, nextRole);
      nextPermissions = clampPermissionsToActor(
        sanitizedReq,
        actor.role,
        actor.permissions,
        nextRole
      );
    } else if (nextRole !== target.role) {
      nextPermissions = await getEffectiveRoleTemplate(nextRole);
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: nextFullName,
        systemSignature: nextSystemSignature,
        username: nextUsername,
        email: nextEmail,
        phone: nextPhone,
        department: nextDepartment,
        jobTitle: nextJobTitle,
        role: nextRole,
        isActive: nextIsActive,
        passwordHash: nextPasswordHash,
        permissions: nextPermissions,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning();

    await logAudit({
      userId: actor.id,
      action: 'UPDATE_USER_PERMISSIONS',
      entity: 'users',
      entityId: updated.id,
      oldData: {
        role: target.role,
        isActive: target.isActive,
        department: target.department,
        jobTitle: target.jobTitle,
        systemSignature: target.systemSignature,
      },
      newData: {
        role: updated.role,
        isActive: updated.isActive,
        department: updated.department,
        jobTitle: updated.jobTitle,
        systemSignature: updated.systemSignature,
      },
    });

    revalidatePath('/dashboard/settings/users-roles');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/hr/employees');
    revalidatePath(`/dashboard/hr/employees/${updated.id}`);

    const [latestActivity] = await db
      .select({ lastActivityAt: sql<string>`max(${auditLogs.createdAt})` })
      .from(auditLogs)
      .where(eq(auditLogs.userId, updated.id))
      .catch(() => []);

    return NextResponse.json({
      user: toSafeUserDto(updated, {
        hasLoggedIn:
          Boolean(updated.uid) ||
          updated.id === actor.id ||
          Boolean(latestActivity?.lastActivityAt),
        lastLoginAt: latestActivity?.lastActivityAt
          ? new Date(latestActivity.lastActivityAt).toISOString()
          : null,
      }),
    });
  } catch (error) {
    console.error('PATCH /api/settings/users-roles error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث بيانات المستخدم والصلاحيات' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

    const actor = auth.dbUser;
    if (!canManageUsers(actor.role, actor.permissions, 'delete')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية حذف المستخدمين' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const targetId = (searchParams.get('id') || '').trim();
    if (!targetId) {
      return NextResponse.json({ error: 'معرّف المستخدم مطلوب للحذف' }, { status: 400 });
    }

    if (targetId === actor.id) {
      return NextResponse.json(
        { error: 'لا يمكنك حذف حسابك الشخصي' },
        { status: 400 }
      );
    }

    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: 'المستخدم غير موجود' }, { status: 404 });
    }

    if (target.role === 'SUPER_ADMIN') {
      if (actor.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'لا يمكن حذف مدير النظام العام إلا بواسطة مدير نظام عام' },
          { status: 403 }
        );
      }
      const activeAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`${users.role} = 'SUPER_ADMIN' AND ${users.isActive} = true`);
      if (activeAdmins.length <= 1) {
        return NextResponse.json(
          { error: 'لا يمكن حذف آخر مدير نظام عام نشط في النظام' },
          { status: 400 }
        );
      }
    }

    try {
      await db.delete(users).where(eq(users.id, target.id));
      await logDeletion({
        userId: actor.id,
        entity: 'users',
        entityId: target.id,
        snapshot: {
          fullName: target.fullName,
          email: target.email,
          role: target.role,
          department: target.department,
        },
        reason: 'حذف حساب مستخدم من شاشة المستخدمين والصلاحيات',
      });
      revalidatePath('/dashboard/settings/users-roles');
      revalidatePath('/dashboard/hr/employees');
      return NextResponse.json({ success: true, mode: 'deleted' });
    } catch {
      // User has foreign-key references (audit logs, invoices, safe transactions) -> safely deactivate instead
      await db
        .update(users)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(users.id, target.id));

      await logAudit({
        userId: actor.id,
        action: 'DEACTIVATE_USER',
        entity: 'users',
        entityId: target.id,
        oldData: { isActive: target.isActive },
        newData: { isActive: false, reason: 'linked_records_exist' },
      });

      revalidatePath('/dashboard/settings/users-roles');
      return NextResponse.json({
        success: true,
        mode: 'deactivated',
        message: 'تم تعطيل الحساب بدلاً من حذفه نهائياً لارتباطه بسجلات وعمليات مالية سابقة في النظام',
      });
    }
  } catch (error) {
    console.error('DELETE /api/settings/users-roles error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف حساب المستخدم' },
      { status: 500 }
    );
  }
}
