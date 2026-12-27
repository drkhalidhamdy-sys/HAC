import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, doctors, services, specialties } from '@/db/schema.ts';
import {
  DEFAULT_CENTER_PROFILE,
  DEFAULT_NUMBERING_TAX,
  DEFAULT_WEBSITE_CONFIG,
  extractUnifiedSettings,
} from '@/lib/center-settings';
import ClinicWebsiteClient, {
  type PublicDoctor,
  type PublicService,
  type PublicSpecialty,
} from '@/components/website/ClinicWebsiteClient';

export const dynamic = 'force-dynamic';

const DAY_LABELS_AR: Record<string, string> = {
  sat: 'السبت',
  saturday: 'السبت',
  sun: 'الأحد',
  sunday: 'الأحد',
  mon: 'الإثنين',
  monday: 'الإثنين',
  tue: 'الثلاثاء',
  tuesday: 'الثلاثاء',
  wed: 'الأربعاء',
  wednesday: 'الأربعاء',
  thu: 'الخميس',
  thursday: 'الخميس',
  fri: 'الجمعة',
  friday: 'الجمعة',
};

function summarizeWorkSchedule(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '';
  const obj = raw as Record<string, unknown>;
  const activeDays: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const label = DAY_LABELS_AR[k.toLowerCase()];
    if (!label) continue;
    if (v === true) {
      activeDays.push(label);
    } else if (v && typeof v === 'object') {
      const rec = v as Record<string, unknown>;
      if (rec.enabled === true || rec.active === true || rec.isWorking === true) {
        activeDays.push(label);
      }
    }
  }
  if (activeDays.length === 0) return '';
  if (activeDays.length <= 3) return activeDays.join('، ');
  return `${activeDays.slice(0, 3).join('، ')} +${activeDays.length - 3}`;
}

export async function generateMetadata(): Promise<Metadata> {
  try {
    const [row] = await db
      .select({ centerName: centerSettings.centerName })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    const name = row?.centerName?.trim() || DEFAULT_CENTER_PROFILE.centerName;
    return {
      title: `${name} | رعاية طبية تخصصية وحجز مواعيد أونلاين`,
      description: `الموقع الرسمي لـ ${name} — استعرض التخصصات والأطباء والخدمات الطبية واحجز موعدك مباشرة أونلاين.`,
    };
  } catch {
    return {
      title: DEFAULT_CENTER_PROFILE.centerName,
      description: 'رعاية طبية تخصصية وحجز مواعيد أونلاين',
    };
  }
}

export default async function HomePage() {
  let profile = DEFAULT_CENTER_PROFILE;
  let website = DEFAULT_WEBSITE_CONFIG;
  let currencyCode = DEFAULT_NUMBERING_TAX.currency;
  let publicSpecialties: PublicSpecialty[] = [];
  let publicDoctors: PublicDoctor[] = [];
  let publicServices: PublicService[] = [];

  try {
    const [[settingsRow], specRows, docRows, svcRows] = await Promise.all([
      db
        .select()
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
      db
        .select({
          id: specialties.id,
          name: specialties.name,
          description: specialties.description,
          isDental: specialties.isDental,
        })
        .from(specialties)
        .where(eq(specialties.isActive, true))
        .orderBy(asc(specialties.name)),
      // Strictly public doctor fields only (no phone, licenseNumber, or userId)
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
          workSchedule: doctors.workSchedule,
        })
        .from(doctors)
        .where(eq(doctors.isActive, true))
        .orderBy(asc(doctors.fullName)),
      db
        .select({
          id: services.id,
          name: services.name,
          price: services.price,
          specialtyId: services.specialtyId,
        })
        .from(services)
        .where(eq(services.isActive, true))
        .orderBy(asc(services.name)),
    ]);

    const unified = extractUnifiedSettings(settingsRow);
    profile = unified.profile;
    website = unified.website;
    currencyCode = unified.numbering.currency;

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));

    publicSpecialties = specRows.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description || '',
      isDental: Boolean(s.isDental),
    }));

    publicDoctors = docRows.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      specialtyId: d.specialtyId,
      specialtyName: specMap.get(d.specialtyId) || 'تخصص طبي',
      scheduleSummary: summarizeWorkSchedule(d.workSchedule),
    }));

    publicServices = svcRows.map((s) => ({
      id: s.id,
      name: s.name,
      price: Number(s.price || 0),
      specialtyId: s.specialtyId,
      specialtyName: specMap.get(s.specialtyId) || 'خدمات طبية',
    }));
  } catch (error) {
    console.error('HomePage public data load error:', error);
  }

  return (
    <ClinicWebsiteClient
      profile={profile}
      website={website}
      currencyCode={currencyCode}
      specialties={publicSpecialties}
      doctors={publicDoctors}
      services={publicServices}
    />
  );
}
