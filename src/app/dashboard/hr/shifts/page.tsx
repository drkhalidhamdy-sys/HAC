import { loadHrSchedulesPayload } from '@/lib/hr-schedules-server';
import HrShiftsClient from './HrShiftsClient';

export const dynamic = 'force-dynamic';

export default async function HrShiftsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string; dept?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const payload = await loadHrSchedulesPayload();

  return (
    <HrShiftsClient
      initialDepartments={JSON.parse(JSON.stringify(payload.departments))}
      initialStaff={JSON.parse(JSON.stringify(payload.staff))}
      initialShifts={JSON.parse(JSON.stringify(payload.shifts))}
      initialDoctors={JSON.parse(JSON.stringify(payload.doctors))}
      initialRooms={JSON.parse(JSON.stringify(payload.rooms))}
      initialTab={params?.tab === 'doctors' ? 'doctors' : undefined}
      initialDeptId={typeof params?.dept === 'string' ? params.dept : undefined}
    />
  );
}
