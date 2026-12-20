import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const activeOnly = searchParams.get('activeOnly') === '1';

    const rows = activeOnly
      ? await db
          .select({
            id: specialties.id,
            name: specialties.name,
            description: specialties.description,
            isActive: specialties.isActive,
          })
          .from(specialties)
          .where(eq(specialties.isActive, true))
          .orderBy(asc(specialties.name))
      : await db
          .select({
            id: specialties.id,
            name: specialties.name,
            description: specialties.description,
            isActive: specialties.isActive,
          })
          .from(specialties)
          .orderBy(asc(specialties.name));

    return NextResponse.json(
      rows.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description || '',
        isActive: Boolean(s.isActive),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/specialties error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب التخصصات الطبية' },
      { status: 500 }
    );
  }
}
