import { prisma } from "@/lib/security";
import AttendanceClient from "./AttendanceClient";

export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  let users: any[] = [];
  try {
    users = await (prisma as any).user.findMany();
  } catch {}
  return <AttendanceClient users={JSON.parse(JSON.stringify(users))} />;
}
