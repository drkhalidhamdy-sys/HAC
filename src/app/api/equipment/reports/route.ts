import { NextResponse } from 'next/server';
import { db } from '@/db/index.ts';
import {
  equipmentContracts,
  equipmentDevices,
  equipmentMaintenanceSchedules,
  equipmentRentals,
  equipmentTickets,
  equipmentVendors,
  equipmentWarranties,
} from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'reports', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [devices, vendors, contracts, warranties, schedules, tickets, rentals] =
      await Promise.all([
        db.select().from(equipmentDevices),
        db.select().from(equipmentVendors),
        db.select().from(equipmentContracts),
        db.select().from(equipmentWarranties),
        db.select().from(equipmentMaintenanceSchedules),
        db.select().from(equipmentTickets),
        db.select().from(equipmentRentals),
      ]);

    const activeDevices = devices.filter((d) => d.isActive);
    const operationalCount = activeDevices.filter((d) => d.status === 'ACTIVE').length;
    const maintenanceCount = activeDevices.filter((d) => d.status === 'MAINTENANCE').length;
    const outOfServiceCount = activeDevices.filter(
      (d) => d.status === 'OUT_OF_SERVICE'
    ).length;

    const totalAssetValue = activeDevices.reduce(
      (s, d) => s + Number(d.purchaseCost ?? 0),
      0
    );
    const totalContractsCost = contracts
      .filter((c) => c.status === 'ACTIVE' || c.status === 'EXPIRING')
      .reduce((s, c) => s + Number(c.annualCost ?? 0), 0);
    const totalRepairCost = tickets.reduce((s, t) => s + Number(t.repairCost ?? 0), 0);
    const totalPreventiveCost = schedules
      .filter((s) => s.status === 'COMPLETED')
      .reduce((sum, s) => sum + Number(s.cost ?? 0), 0);

    const openTickets = tickets.filter(
      (t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS' || t.status === 'WAITING_PARTS'
    ).length;
    const resolvedTickets = tickets.filter(
      (t) => t.status === 'RESOLVED' || t.status === 'CLOSED'
    ).length;

    const totalDowntimeHours = tickets.reduce(
      (s, t) => s + Number(t.downtimeHours ?? 0),
      0
    );

    const completedSchedules = schedules.filter((s) => s.status === 'COMPLETED').length;
    const scheduleCompliancePct =
      schedules.length > 0 ? Math.round((completedSchedules / schedules.length) * 100) : 100;

    const operationalRatePct =
      activeDevices.length > 0
        ? Math.round((operationalCount / activeDevices.length) * 100)
        : 100;

    const outboundRentalRevenue = rentals
      .filter((r) => r.direction === 'OUTBOUND' && r.status !== 'CANCELLED')
      .reduce((s, r) => s + Number(r.totalAmount ?? 0), 0);
    const inboundRentalCost = rentals
      .filter((r) => r.direction === 'INBOUND' && r.status !== 'CANCELLED')
      .reduce((s, r) => s + Number(r.totalAmount ?? 0), 0);

    // التكاليف حسب الجهاز
    const costByDeviceMap = new Map<
      string,
      { name: string; repairCost: number; preventiveCost: number; contractCost: number; tickets: number }
    >();

    for (const dev of activeDevices) {
      costByDeviceMap.set(dev.name, {
        name: dev.name,
        repairCost: 0,
        preventiveCost: 0,
        contractCost: 0,
        tickets: 0,
      });
    }
    for (const t of tickets) {
      const entry = costByDeviceMap.get(t.deviceName) ?? {
        name: t.deviceName,
        repairCost: 0,
        preventiveCost: 0,
        contractCost: 0,
        tickets: 0,
      };
      entry.repairCost += Number(t.repairCost ?? 0);
      entry.tickets += 1;
      costByDeviceMap.set(t.deviceName, entry);
    }
    for (const s of schedules) {
      if (s.status !== 'COMPLETED') continue;
      const entry = costByDeviceMap.get(s.deviceName) ?? {
        name: s.deviceName,
        repairCost: 0,
        preventiveCost: 0,
        contractCost: 0,
        tickets: 0,
      };
      entry.preventiveCost += Number(s.cost ?? 0);
      costByDeviceMap.set(s.deviceName, entry);
    }
    for (const c of contracts) {
      if (c.status === 'CANCELLED') continue;
      const entry = costByDeviceMap.get(c.deviceName) ?? {
        name: c.deviceName,
        repairCost: 0,
        preventiveCost: 0,
        contractCost: 0,
        tickets: 0,
      };
      entry.contractCost += Number(c.annualCost ?? 0);
      costByDeviceMap.set(c.deviceName, entry);
    }

    const deviceCosts = Array.from(costByDeviceMap.values())
      .map((item) => ({
        ...item,
        totalCost: item.repairCost + item.preventiveCost + item.contractCost,
      }))
      .sort((a, b) => b.totalCost - a.totalCost);

    // توزيع الأجهزة حسب الفئة
    const categoryMap = new Map<string, { category: string; count: number; value: number }>();
    for (const dev of activeDevices) {
      const cat = dev.category || 'أجهزة طبية عامة';
      const prev = categoryMap.get(cat) ?? { category: cat, count: 0, value: 0 };
      prev.count += 1;
      prev.value += Number(dev.purchaseCost ?? 0);
      categoryMap.set(cat, prev);
    }
    const categories = Array.from(categoryMap.values()).sort((a, b) => b.value - a.value);

    const todayStr = new Date().toISOString().slice(0, 10);
    const soon = new Date();
    soon.setDate(soon.getDate() + 30);
    const soonStr = soon.toISOString().slice(0, 10);

    const expiringWarranties = warranties.filter(
      (w) => w.warrantyEndDate >= todayStr && w.warrantyEndDate <= soonStr
    ).length;
    const expiringContracts = contracts.filter(
      (c) =>
        c.status !== 'CANCELLED' &&
        c.endDate >= todayStr &&
        c.endDate <= soonStr
    ).length;

    return NextResponse.json({
      kpis: {
        totalDevices: activeDevices.length,
        operationalCount,
        maintenanceCount,
        outOfServiceCount,
        operationalRatePct,
        totalAssetValue,
        totalContractsCost,
        totalRepairCost,
        totalPreventiveCost,
        totalMaintenanceSpend: totalContractsCost + totalRepairCost + totalPreventiveCost,
        activeVendors: vendors.filter((v) => v.isActive).length,
        openTickets,
        resolvedTickets,
        totalDowntimeHours,
        scheduleCompliancePct,
        outboundRentalRevenue,
        inboundRentalCost,
        expiringWarranties,
        expiringContracts,
      },
      deviceCosts,
      categories,
    });
  } catch (error) {
    console.error('GET /api/equipment/reports error:', error);
    return NextResponse.json({ error: 'تعذر تحميل تقارير الأجهزة والصيانة' }, { status: 500 });
  }
}
