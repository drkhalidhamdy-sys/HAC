import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { buildDoctorReports } from '@/lib/doctor-reports';

function canViewDoctorReports(dbUser: { role: string; permissions: unknown }): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(
    eff.subModules['doctors:reports']?.view ||
      eff.subModules['reports:doctors']?.view
  );
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canViewDoctorReports(auth.dbUser)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الاطلاع على تقارير الأطباء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const specialtyId = searchParams.get('specialtyId');

    const payload = await buildDoctorReports({ from, to, specialtyId });
    return NextResponse.json(payload);
  } catch (error: any) {
    console.error('GET /api/doctors/reports error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحميل تقارير الأطباء' },
      { status: 500 }
    );
  }
}
