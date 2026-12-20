import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import {
  checkRevenueExpensesViewPermission,
  loadRevenueExpensesData,
} from '@/lib/revenue-expenses-server';

// Strictly Read-Only Endpoint — No POST / PUT / PATCH / DELETE mutations allowed
export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkRevenueExpensesViewPermission(auth.dbUser)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الاطلاع على كشف الإيرادات والمصروفات' },
      { status: 403 }
    );
  }

  try {
    const data = await loadRevenueExpensesData();
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('GET /api/invoices/revenue-expenses error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل كشف الإيرادات والمصروفات' },
      { status: 500 }
    );
  }
}
