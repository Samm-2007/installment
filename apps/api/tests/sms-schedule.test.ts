import { expect, test } from "bun:test";
import { scheduleClock, scheduleKind, type SmsSchedule } from "../src/sms-schedule";

const settings: SmsSchedule = {
  smsReminderDays: [5, 3, 1, 0], smsOverdueDays: [1, 2, 3, 7],
  smsOverdueMode: "DAYS", smsOverdueEveryDays: 7, smsMaxReminders: 6,
  smsHour: 9, smsMinute: 30,
};
const row = { dueDate: "2026-11-23", remaining: "1000" };

test("selected days before, on and after due date are distinct", () => {
  for (const date of ["2026-11-18", "2026-11-20", "2026-11-22", "2026-11-23"])
    expect(scheduleKind(settings, row, date)).toBe("REMINDER");
  for (const date of ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-30"])
    expect(scheduleKind(settings, row, date)).toBe("OVERDUE");
  for (const date of ["2026-11-19", "2026-11-21", "2026-11-27"])
    expect(scheduleKind(settings, row, date)).toBeNull();
});
test("settled installments and disabled day lists do not produce reminders", () => {
  expect(scheduleKind(settings, { ...row, remaining: "0" }, "2026-11-24")).toBeNull();
  expect(scheduleKind({ ...settings, smsReminderDays: [], smsOverdueDays: [] }, row, "2026-11-24")).toBeNull();
  expect(scheduleKind({ ...settings, smsReminderDays: [] }, row, "2026-11-23")).toBeNull();
});
test("legacy interval schedule remains available", () => {
  const interval = { ...settings, smsOverdueMode: "INTERVAL" };
  expect(scheduleKind(interval, row, "2026-11-24")).toBeNull();
  expect(scheduleKind(interval, row, "2026-11-30")).toBe("OVERDUE");
});
test("schedule respects Tehran date, hour and minute", () => {
  expect(scheduleClock(new Date("2026-11-23T05:59:00Z"), settings)).toEqual({ date: "2026-11-23", ready: false });
  expect(scheduleClock(new Date("2026-11-23T06:00:00Z"), settings)).toEqual({ date: "2026-11-23", ready: true });
  expect(scheduleClock(new Date("2026-11-23T21:00:00Z"), settings)).toEqual({ date: "2026-11-24", ready: false });
});
