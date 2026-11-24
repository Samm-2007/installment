import { dayDiff, localDate } from "@mehran/domain";

export type SmsSchedule = {
  smsReminderDays: number[];
  smsOverdueDays: number[];
  smsOverdueMode: string;
  smsOverdueEveryDays: number;
  smsMaxReminders: number;
  smsHour: number;
  smsMinute: number;
};

export function scheduleKind(
  settings: SmsSchedule,
  row: { dueDate: string; remaining: string },
  date: string,
): "REMINDER" | "OVERDUE" | null {
  if (row.remaining === "0") return null;
  // Reminder days are calendar days from the installment due date, independent of penalty grace.
  const days = dayDiff(date, row.dueDate);
  if (days <= 0 && settings.smsReminderDays.includes(-days)) return "REMINDER";
  if (days > 0 && (settings.smsOverdueMode === "DAYS"
    ? settings.smsOverdueDays.includes(days)
    : days % settings.smsOverdueEveryDays === 0)) return "OVERDUE";
  return null;
}

export function scheduleClock(now: Date, settings: SmsSchedule) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")!.value);
  const minute = Number(parts.find((p) => p.type === "minute")!.value);
  return { date: localDate(now), ready: hour * 60 + minute >= Math.min(21 * 60 + 59, Math.max(7 * 60, settings.smsHour * 60 + settings.smsMinute)) };
}
