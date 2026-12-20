import { NextResponse } from 'next/server';
import { desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { departments } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';

const DEFAULT_DEPARTMENTS = [
  { name: 'الاستقبال وخدمة العملاء', managerName: 'مشرف الاستقبال', description: 'استقبال المرضى وتنظيم المواعيد' },
  { name: 'العيادات والتمريض', managerName: 'رئيس التمريض', description: 'الطاقم الطبي والتمريض بالعيادات' },
  { name: 'الحسابات والخزينة', managerName: 'المدير المالي', description: 'التحصيل والفواتير والمرتبات' },
  { name: 'الصيدلية والمخازن', managerName: 'مسؤول المخزن', description: 'إدارة الأدوية والمستلزمات الطبية' },
  { name: 'الإدارة والشؤون الإدارية', managerName: 'مدير المركز', description: 'الإشراف العام والموارد البشرية' },
];

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    let rows = await db.select().from(departments).orderBy(desc(departments.createdAt));
    if (rows.length === 0) {
      rows = await db.insert(departments).values(DEFAULT_DEPARTMENTS).returning();
    }
    return NextResponse.json(rows);
  } catch (error: any) {
    console.error('Departments GET error:', error);
    return NextResponse.json({ error: error?.message || 'تعذر جلب الأقسام' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ error: 'يرجى إدخال اسم القسم' }, { status: 400 });
    }

    const [created] = await db
      .insert(departments)
      .values({
        name,
        managerName: String(body.managerName || '').trim(),
        description: String(body.description || '').trim(),
      })
      .returning();

    return NextResponse.json({ success: true, department: created });
  } catch (error: any) {
    console.error('Departments POST error:', error);
    return NextResponse.json({ error: error?.message || 'تعذر إضافة القسم' }, { status: 500 });
  }
}
