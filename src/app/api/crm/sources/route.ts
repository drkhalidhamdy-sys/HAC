import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, crmCampaigns, crmLeads, invoices, patients } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  canAccessCrm,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  normalizeSourceKey,
  UNSPECIFIED_LEAD_SOURCE_ID,
  UNSPECIFIED_LEAD_SOURCE_LABEL,
} from '@/lib/crm';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'sources', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض تحليل مصادر المرضى' },
      { status: 403 }
    );
  }

  try {
    const [patientRows, leadRows, invoiceRows, campaignRows, settingsRow] = await Promise.all([
      db
        .select({
          id: patients.id,
          leadSource: patients.leadSource,
          createdAt: patients.createdAt,
        })
        .from(patients),
      db
        .select({
          id: crmLeads.id,
          source: crmLeads.source,
          status: crmLeads.status,
          campaignId: crmLeads.campaignId,
          estimatedValue: crmLeads.estimatedValue,
          createdAt: crmLeads.createdAt,
        })
        .from(crmLeads),
      db
        .select({
          patientId: invoices.patientId,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
        })
        .from(invoices),
      db.select().from(crmCampaigns).orderBy(desc(crmCampaigns.createdAt)),
      db
        .select({ printTemplates: centerSettings.printTemplates })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1)
        .then((rows) => rows[0]),
    ]);

    const revenueByPatient = new Map<string, number>();
    for (const inv of invoiceRows) {
      if (inv.status === 'CANCELLED') continue;
      revenueByPatient.set(
        inv.patientId,
        (revenueByPatient.get(inv.patientId) || 0) + Number(inv.paidAmount || 0)
      );
    }

    const bucketMap = new Map<
      string,
      {
        sourceId: string;
        label: string;
        patientsCount: number;
        leadsCount: number;
        convertedLeadsCount: number;
        revenue: number;
      }
    >();

    for (const src of LEAD_SOURCES) {
      bucketMap.set(src.id, {
        sourceId: src.id,
        label: src.label,
        patientsCount: 0,
        leadsCount: 0,
        convertedLeadsCount: 0,
        revenue: 0,
      });
    }

    // Also include saved custom patient lead sources so they appear immediately in Marketing
    const rawTemplates =
      settingsRow?.printTemplates &&
      typeof settingsRow.printTemplates === 'object' &&
      !Array.isArray(settingsRow.printTemplates)
        ? (settingsRow.printTemplates as Record<string, unknown>)
        : {};
    const dropdownOpts =
      rawTemplates.patientDropdownOptions &&
      typeof rawTemplates.patientDropdownOptions === 'object' &&
      !Array.isArray(rawTemplates.patientDropdownOptions)
        ? (rawTemplates.patientDropdownOptions as Record<string, unknown>)
        : {};
    const customSources = Array.isArray(dropdownOpts.customLeadSources)
      ? dropdownOpts.customLeadSources
      : [];
    for (const item of customSources) {
      const label = String(item || '').trim().slice(0, 120);
      if (!label) continue;
      const key = normalizeSourceKey(label, {
        emptyAsUnspecified: true,
        preserveCustom: true,
      });
      if (key !== UNSPECIFIED_LEAD_SOURCE_ID && !bucketMap.has(key)) {
        bucketMap.set(key, {
          sourceId: key,
          label: LEAD_SOURCE_LABELS[key] || label,
          patientsCount: 0,
          leadsCount: 0,
          convertedLeadsCount: 0,
          revenue: 0,
        });
      }
    }

    let patientsWithSource = 0;
    let totalPatientRevenue = 0;
    for (const pat of patientRows) {
      const rev = revenueByPatient.get(pat.id) || 0;
      totalPatientRevenue += rev;
      const key = normalizeSourceKey(pat.leadSource, {
        emptyAsUnspecified: true,
        preserveCustom: true,
      });
      if (key !== UNSPECIFIED_LEAD_SOURCE_ID) {
        patientsWithSource += 1;
      }
      const entry = bucketMap.get(key) || {
        sourceId: key,
        label:
          key === UNSPECIFIED_LEAD_SOURCE_ID
            ? UNSPECIFIED_LEAD_SOURCE_LABEL
            : LEAD_SOURCE_LABELS[key] || key,
        patientsCount: 0,
        leadsCount: 0,
        convertedLeadsCount: 0,
        revenue: 0,
      };
      entry.patientsCount += 1;
      entry.revenue += rev;
      bucketMap.set(key, entry);
    }

    let convertedLeadsTotal = 0;
    const leadsByCampaign = new Map<string, { total: number; converted: number }>();
    for (const lead of leadRows) {
      const key = normalizeSourceKey(lead.source, { preserveCustom: true });
      const entry = bucketMap.get(key) || {
        sourceId: key,
        label: LEAD_SOURCE_LABELS[key] || key,
        patientsCount: 0,
        leadsCount: 0,
        convertedLeadsCount: 0,
        revenue: 0,
      };
      entry.leadsCount += 1;
      if (lead.status === 'CONVERTED' || lead.status === 'BOOKED') {
        entry.convertedLeadsCount += 1;
        convertedLeadsTotal += 1;
      }
      bucketMap.set(key, entry);

      if (lead.campaignId) {
        const c = leadsByCampaign.get(lead.campaignId) || {
          total: 0,
          converted: 0,
        };
        c.total += 1;
        if (lead.status === 'CONVERTED' || lead.status === 'BOOKED') {
          c.converted += 1;
        }
        leadsByCampaign.set(lead.campaignId, c);
      }
    }

    const totalReach = Math.max(1, patientRows.length + leadRows.length);
    const channels = Array.from(bucketMap.values())
      .map((item) => ({
        ...item,
        totalContacts: item.patientsCount + item.leadsCount,
        sharePercent: Math.round(
          ((item.patientsCount + item.leadsCount) / totalReach) * 100
        ),
        conversionRate:
          item.leadsCount > 0
            ? Math.round((item.convertedLeadsCount / item.leadsCount) * 100)
            : 0,
      }))
      .sort((a, b) => b.totalContacts - a.totalContacts);

    const topCampaigns = campaignRows.slice(0, 6).map((c) => {
      const stats = leadsByCampaign.get(c.id) || { total: 0, converted: 0 };
      const cpl = stats.total > 0 ? Number(c.spent || 0) / stats.total : 0;
      return {
        id: c.id,
        name: c.name,
        channel: c.channel,
        status: c.status,
        budget: Number(c.budget || 0),
        spent: Number(c.spent || 0),
        leadsCount: stats.total,
        convertedCount: stats.converted,
        costPerLead: Math.round(cpl * 100) / 100,
      };
    });

    return NextResponse.json({
      summary: {
        totalPatients: patientRows.length,
        patientsWithSource,
        totalLeads: leadRows.length,
        convertedLeadsTotal,
        overallConversionRate:
          leadRows.length > 0
            ? Math.round((convertedLeadsTotal / leadRows.length) * 100)
            : 0,
        totalPatientRevenue: Math.round(totalPatientRevenue * 100) / 100,
        topSourceLabel: channels[0]?.totalContacts ? channels[0].label : 'غير محدد بعد',
      },
      channels,
      topCampaigns,
    });
  } catch (error) {
    console.error('GET /api/crm/sources error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل تحليل مصادر المرضى' },
      { status: 500 }
    );
  }
}
