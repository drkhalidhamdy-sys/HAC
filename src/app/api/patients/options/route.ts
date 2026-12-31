import { NextResponse } from 'next/server';
import { eq, isNotNull } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, patients } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  matchBuiltInSourceId,
  UNSPECIFIED_LEAD_SOURCE_ID,
  UNSPECIFIED_LEAD_SOURCE_LABEL,
} from '@/lib/crm';

interface StoredPatientDropdownOptions {
  customLeadSources: string[];
  customAddresses: string[];
}

function extractObject(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {};
}

function sanitizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const val = String(item || '').trim().slice(0, 120);
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

function extractStoredOptions(
  printTemplates: unknown
): StoredPatientDropdownOptions {
  const root = extractObject(printTemplates);
  const block = extractObject(root.patientDropdownOptions);
  return {
    customLeadSources: sanitizeStringList(block.customLeadSources),
    customAddresses: sanitizeStringList(block.customAddresses),
  };
}

async function buildMergedOptions() {
  const [settingsRow, patientRows] = await Promise.all([
    db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1)
      .then((rows) => rows[0]),
    db
      .select({
        leadSource: patients.leadSource,
        address: patients.address,
      })
      .from(patients)
      .where(isNotNull(patients.id)),
  ]);

  const stored = extractStoredOptions(settingsRow?.printTemplates);

  // Merge built-in lead sources + stored custom lead sources + existing custom values in patients table
  const builtInIds = new Set<string>(LEAD_SOURCES.map((s) => s.id));
  const builtInLabelsLower = new Set<string>(
    LEAD_SOURCES.map((s) => s.label.trim().toLowerCase())
  );

  const customSourceSeen = new Set<string>();
  const customLeadSources: { id: string; label: string; isCustom: boolean }[] = [];

  const addCustomSource = (raw: string | null | undefined) => {
    const val = String(raw || '').trim().slice(0, 120);
    if (!val) return;
    if (
      val === UNSPECIFIED_LEAD_SOURCE_LABEL ||
      val.toUpperCase() === UNSPECIFIED_LEAD_SOURCE_ID
    ) {
      return;
    }
    const matchedBuiltIn = matchBuiltInSourceId(val);
    if (matchedBuiltIn && builtInIds.has(matchedBuiltIn)) return;
    const lower = val.toLowerCase();
    if (builtInLabelsLower.has(lower) || customSourceSeen.has(lower)) return;
    customSourceSeen.add(lower);
    customLeadSources.push({ id: val, label: val, isCustom: true });
  };

  for (const s of stored.customLeadSources) addCustomSource(s);
  for (const row of patientRows) addCustomSource(row.leadSource);

  const leadSources = [
    ...LEAD_SOURCES.map((s) => ({
      id: s.id as string,
      label: s.label as string,
      isCustom: false,
    })),
    ...customLeadSources,
  ];

  // Merge stored custom addresses + existing distinct patient addresses
  const addressSeen = new Set<string>();
  const addresses: string[] = [];

  const addAddress = (raw: string | null | undefined) => {
    const val = String(raw || '').trim().slice(0, 160);
    if (!val) return;
    const lower = val.toLowerCase();
    if (addressSeen.has(lower)) return;
    addressSeen.add(lower);
    addresses.push(val);
  };

  for (const a of stored.customAddresses) addAddress(a);
  for (const row of patientRows) addAddress(row.address);

  return {
    settingsRow,
    stored,
    leadSources,
    addresses,
  };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { leadSources, addresses } = await buildMergedOptions();
    return NextResponse.json({
      success: true,
      leadSources,
      addresses,
    });
  } catch (error) {
    console.error('GET /api/patients/options error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قوائم مصادر المرضى والعناوين' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const field = String(body?.field || '').trim();
    const rawLabel = String(body?.label || '').trim().slice(0, 120);

    if (field !== 'leadSource' && field !== 'address') {
      return NextResponse.json(
        { error: 'نوع القائمة غير صالح' },
        { status: 400 }
      );
    }

    if (rawLabel.length < 2) {
      return NextResponse.json(
        { error: 'يرجى كتابة اسم واضح لا يقل عن حرفين' },
        { status: 400 }
      );
    }

    const { settingsRow, stored } = await buildMergedOptions();

    let selectedId = rawLabel;
    let selectedLabel = rawLabel;

    if (field === 'leadSource') {
      const matchedBuiltIn = matchBuiltInSourceId(rawLabel);
      if (matchedBuiltIn) {
        selectedId = matchedBuiltIn;
        selectedLabel = LEAD_SOURCE_LABELS[matchedBuiltIn] || rawLabel;
      } else {
        const exists = stored.customLeadSources.find(
          (s) => s.toLowerCase() === rawLabel.toLowerCase()
        );
        if (exists) {
          selectedId = exists;
          selectedLabel = exists;
        } else {
          const nextStored: StoredPatientDropdownOptions = {
            ...stored,
            customLeadSources: [...stored.customLeadSources, rawLabel],
          };
          const prevTemplates = extractObject(settingsRow?.printTemplates);
          const nextTemplates = {
            ...prevTemplates,
            patientDropdownOptions: nextStored,
          };

          if (settingsRow) {
            await db
              .update(centerSettings)
              .set({
                printTemplates: nextTemplates,
                updatedAt: new Date(),
              })
              .where(eq(centerSettings.id, 'default'));
          } else {
            await db.insert(centerSettings).values({
              id: 'default',
              centerName: 'المركز الطبي المتكامل',
              printTemplates: nextTemplates,
            });
          }
        }
      }
    } else {
      const exists = stored.customAddresses.find(
        (a) => a.toLowerCase() === rawLabel.toLowerCase()
      );
      if (exists) {
        selectedId = exists;
        selectedLabel = exists;
      } else {
        const nextStored: StoredPatientDropdownOptions = {
          ...stored,
          customAddresses: [...stored.customAddresses, rawLabel],
        };
        const prevTemplates = extractObject(settingsRow?.printTemplates);
        const nextTemplates = {
          ...prevTemplates,
          patientDropdownOptions: nextStored,
        };

        if (settingsRow) {
          await db
            .update(centerSettings)
            .set({
              printTemplates: nextTemplates,
              updatedAt: new Date(),
            })
            .where(eq(centerSettings.id, 'default'));
        } else {
          await db.insert(centerSettings).values({
            id: 'default',
            centerName: 'المركز الطبي المتكامل',
            printTemplates: nextTemplates,
          });
        }
      }
    }

    const refreshed = await buildMergedOptions();
    return NextResponse.json({
      success: true,
      item: { id: selectedId, label: selectedLabel },
      leadSources: refreshed.leadSources,
      addresses: refreshed.addresses,
    });
  } catch (error) {
    console.error('POST /api/patients/options error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ العنصر الجديد في القائمة' },
      { status: 500 }
    );
  }
}
