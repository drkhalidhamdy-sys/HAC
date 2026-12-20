import { buildDoctorReports } from "@/lib/doctor-reports";
import DoctorReportsClient from "@/app/dashboard/doctors/reports/DoctorReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsDoctorsPage() {
  let initialData = {
    rows: [],
    specialties: [],
    totals: {
      doctorsCount: 0,
      totalAppointments: 0,
      completedAppointments: 0,
      invoicesCount: 0,
      grossRevenue: 0,
      collectedRevenue: 0,
      doctorEarnings: 0,
      doctorPaid: 0,
      doctorBalance: 0,
      centerShare: 0,
    },
  } as Awaited<ReturnType<typeof buildDoctorReports>>;

  try {
    initialData = await buildDoctorReports();
  } catch (error) {
    console.error("ReportsDoctorsPage query error:", error);
  }

  return <DoctorReportsClient initialData={JSON.parse(JSON.stringify(initialData))} />;
}
