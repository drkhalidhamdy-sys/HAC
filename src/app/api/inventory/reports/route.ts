import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  inventoryCustody,
  inventoryInvoices,
  inventoryItems,
  inventoryMovements,
  inventoryPurchaseOrders,
  inventorySuppliers,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'reports', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    const movementTypeFilter = searchParams.get('movementType') || 'ALL';
    const itemIdFilter = searchParams.get('itemId') || 'ALL';

    const [items, movements, invoices, custodyRows, suppliers, orders] =
      await Promise.all([
        db.select().from(inventoryItems).where(eq(inventoryItems.isActive, true)),
        db
          .select()
          .from(inventoryMovements)
          .orderBy(desc(inventoryMovements.createdAt))
          .limit(500),
        db
          .select()
          .from(inventoryInvoices)
          .orderBy(desc(inventoryInvoices.invoiceDate)),
        db.select().from(inventoryCustody),
        db.select().from(inventorySuppliers),
        db.select().from(inventoryPurchaseOrders),
      ]);

    const fromDate = fromParam ? new Date(`${fromParam}T00:00:00.000Z`) : null;
    const toDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : null;

    const inDateRange = (dt: Date) => {
      if (fromDate && !Number.isNaN(fromDate.getTime()) && dt < fromDate) return false;
      if (toDate && !Number.isNaN(toDate.getTime()) && dt > toDate) return false;
      return true;
    };

    const filteredMovements = movements.filter((m) => {
      if (!inDateRange(new Date(m.createdAt))) return false;
      if (movementTypeFilter !== 'ALL' && m.movementType !== movementTypeFilter) return false;
      if (itemIdFilter !== 'ALL' && m.itemId !== itemIdFilter) return false;
      return true;
    });

    const filteredInvoices = invoices.filter(
      (inv) => inv.status !== 'CANCELLED' && inDateRange(new Date(inv.invoiceDate))
    );

    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    let totalStockValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let expiringSoonCount = 0;

    const categoryValuation = new Map<
      string,
      { category: string; itemCount: number; totalQty: number; totalValue: number }
    >();

    for (const item of items) {
      const value = Number((item.mainStockQty * item.unitCost).toFixed(2));
      totalStockValue += value;
      if (item.mainStockQty <= 0) outOfStockCount += 1;
      else if (item.mainStockQty <= item.minStockAlert) lowStockCount += 1;

      if (item.expiryDate) {
        const expMs = new Date(item.expiryDate).getTime();
        if (!Number.isNaN(expMs) && expMs <= nowMs + thirtyDaysMs) {
          expiringSoonCount += 1;
        }
      }

      const catKey = item.category || 'غير مصنف';
      const prev = categoryValuation.get(catKey) || {
        category: catKey,
        itemCount: 0,
        totalQty: 0,
        totalValue: 0,
      };
      prev.itemCount += 1;
      prev.totalQty = Number((prev.totalQty + item.mainStockQty).toFixed(2));
      prev.totalValue = Number((prev.totalValue + value).toFixed(2));
      categoryValuation.set(catKey, prev);
    }

    let totalPurchases = 0;
    let totalReturns = 0;
    const supplierTotals = new Map<
      string,
      {
        supplierName: string;
        invoiceCount: number;
        purchases: number;
        returns: number;
        paid: number;
        remaining: number;
      }
    >();

    for (const inv of filteredInvoices) {
      const key = inv.supplierName || 'مورد مباشر';
      const entry = supplierTotals.get(key) || {
        supplierName: key,
        invoiceCount: 0,
        purchases: 0,
        returns: 0,
        paid: 0,
        remaining: 0,
      };
      entry.invoiceCount += 1;
      if (inv.type === 'RETURN') {
        totalReturns += inv.totalAmount;
        entry.returns = Number((entry.returns + inv.totalAmount).toFixed(2));
      } else {
        totalPurchases += inv.totalAmount;
        entry.purchases = Number((entry.purchases + inv.totalAmount).toFixed(2));
        const paid = Number(inv.paidAmount ?? 0);
        const rem = Math.max(0, Number((inv.totalAmount - paid).toFixed(2)));
        entry.paid = Number((entry.paid + paid).toFixed(2));
        entry.remaining = Number((entry.remaining + rem).toFixed(2));
      }
      supplierTotals.set(key, entry);
    }

    const todayStartMs = new Date().setHours(0, 0, 0, 0);
    const dayMs = 24 * 60 * 60 * 1000;

    const unpaidDebts = invoices
      .filter((inv) => inv.status === 'POSTED' && inv.type === 'PURCHASE')
      .map((inv) => {
        const total = Number(inv.totalAmount ?? 0);
        const paid = Number(inv.paidAmount ?? 0);
        const remaining = Math.max(0, Number((total - paid).toFixed(2)));
        const dueMs = inv.dueDate ? new Date(inv.dueDate).getTime() : null;
        const isOverdue =
          remaining > 0.009 &&
          dueMs !== null &&
          !Number.isNaN(dueMs) &&
          dueMs < todayStartMs;
        const overdueDays =
          isOverdue && dueMs !== null
            ? Math.max(1, Math.floor((todayStartMs - dueMs) / dayMs))
            : 0;
        return {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          supplierName: inv.supplierName || 'مورد مباشر',
          invoiceDate: inv.invoiceDate,
          dueDate: inv.dueDate,
          totalAmount: total,
          paidAmount: paid,
          remaining,
          paymentStatus: inv.paymentStatus,
          isOverdue,
          overdueDays,
        };
      })
      .filter((inv) => inv.remaining > 0.009)
      .sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.dueDate && b.dueDate) {
          return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return b.remaining - a.remaining;
      });

    const totalUnpaidDebt = Number(
      unpaidDebts.reduce((sum, d) => sum + d.remaining, 0).toFixed(2)
    );
    const overdueDebts = unpaidDebts.filter((d) => d.isOverdue);
    const overdueDebt = Number(
      overdueDebts.reduce((sum, d) => sum + d.remaining, 0).toFixed(2)
    );

    const consumptionMap = new Map<
      string,
      { itemId: string; itemName: string; outQty: number; inQty: number; outValue: number }
    >();

    for (const m of filteredMovements) {
      const entry = consumptionMap.get(m.itemId) || {
        itemId: m.itemId,
        itemName: m.itemName,
        outQty: 0,
        inQty: 0,
        outValue: 0,
      };
      if (m.quantityDelta < 0) {
        const abs = Math.abs(m.quantityDelta);
        entry.outQty = Number((entry.outQty + abs).toFixed(2));
        entry.outValue = Number((entry.outValue + abs * m.unitCost).toFixed(2));
      } else {
        entry.inQty = Number((entry.inQty + m.quantityDelta).toFixed(2));
      }
      consumptionMap.set(m.itemId, entry);
    }

    const activeCustodyCount = custodyRows.filter((c) => c.status === 'ACTIVE').length;
    const pendingPoCount = orders.filter(
      (o) => o.status === 'PENDING' || o.status === 'APPROVED' || o.status === 'ORDERED'
    ).length;

    return NextResponse.json({
      summary: {
        totalItems: items.length,
        totalStockValue: Number(totalStockValue.toFixed(2)),
        lowStockCount,
        outOfStockCount,
        expiringSoonCount,
        totalPurchases: Number(totalPurchases.toFixed(2)),
        totalReturns: Number(totalReturns.toFixed(2)),
        netPurchases: Number((totalPurchases - totalReturns).toFixed(2)),
        totalUnpaidDebt,
        overdueDebt,
        unpaidInvoicesCount: unpaidDebts.length,
        overdueInvoicesCount: overdueDebts.length,
        activeCustodyCount,
        activeSuppliersCount: suppliers.filter((s) => s.isActive).length,
        pendingPoCount,
      },
      unpaidDebts,
      categoryBreakdown: Array.from(categoryValuation.values()).sort(
        (a, b) => b.totalValue - a.totalValue
      ),
      topConsumed: Array.from(consumptionMap.values())
        .filter((c) => c.outQty > 0)
        .sort((a, b) => b.outQty - a.outQty)
        .slice(0, 15),
      supplierBreakdown: Array.from(supplierTotals.values()).sort(
        (a, b) => b.purchases - a.purchases
      ),
      movements: filteredMovements.slice(0, 200),
      items: items.map((i) => ({ id: i.id, name: i.name, sku: i.sku })),
    });
  } catch (error) {
    console.error('GET /api/inventory/reports error:', error);
    return NextResponse.json(
      { error: 'تعذر تجهيز تقارير المخزن' },
      { status: 500 }
    );
  }
}
