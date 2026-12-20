export interface DoctorShiftSlot {
  id: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  roomId: string | null;
  roomName: string;
  maxPatients: number;
  notes: string;
  isActive: boolean;
}

export const SCHEDULE_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function sanitizeWorkSchedule(raw: unknown): DoctorShiftSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any, idx: number) => {
      const dayNum = Number(item.dayOfWeek);
      const safeDay =
        Number.isInteger(dayNum) && dayNum >= 0 && dayNum <= 6 ? dayNum : 6;
      const startTime =
        typeof item.startTime === 'string' && SCHEDULE_TIME_RE.test(item.startTime.trim())
          ? item.startTime.trim()
          : '10:00';
      const endTime =
        typeof item.endTime === 'string' && SCHEDULE_TIME_RE.test(item.endTime.trim())
          ? item.endTime.trim()
          : '14:00';
      return {
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `slot-${safeDay}-${idx}`,
        dayOfWeek: safeDay,
        startTime,
        endTime,
        roomId:
          typeof item.roomId === 'string' && item.roomId.trim()
            ? item.roomId.trim()
            : null,
        roomName:
          typeof item.roomName === 'string' ? item.roomName.trim().slice(0, 80) : '',
        maxPatients: Math.max(
          1,
          Math.min(200, Math.floor(Number(item.maxPatients || 15)))
        ),
        notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 200) : '',
        isActive: item.isActive === undefined ? true : Boolean(item.isActive),
      };
    });
}
