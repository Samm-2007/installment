import { digits } from "@mehran/domain";
import { fail, num, text } from "./service";
export function operationalSettings(b: any, previous: any) {
  const boolean = (k: string) => {
    const v = b[k] ?? previous[k];
    if (typeof v !== "boolean") fail("تنظیم " + k + " معتبر نیست");
    return v;
  };
  const percent = (k: string) => num(b[k] ?? String(previous[k]), 0, 100);
  const template = (k: string) => {
    const value = text(b[k] ?? previous[k], 1000, true);
    for (const m of value.matchAll(/\{(\w+)\}/g))
      if (
        ![
          "name",
          "loan",
          "installment",
          "amount",
          "dueDate",
          "lateDays",
          "receipt",
          "organization",
          "dueStatus",
        ].includes(m[1])
      )
        fail("متغیر قالب پیامک ناشناخته است: " + m[1]);
    return value;
  };
  const days = (key: string, min: number, max: number) => {
    const input = b[key] ?? previous[key];
    const values = typeof input === "string"
      ? digits(input).split(/[,،\s]+/).filter(Boolean).map(Number)
      : input;
    if (!Array.isArray(values) || values.length > 60 ||
      values.some((v) => typeof v !== "number" || !Number.isInteger(v) || v < min || v > max))
      fail("روزهای زمان‌بندی پیامک معتبر نیست؛ حداکثر ۶۰ روز مجزا وارد کنید");
    return [...new Set<number>(values)].sort((a, b) => a - b);
  };
  const smsReminderDays = b.smsReminderDays === undefined && b.smsBeforeDays !== undefined
    ? [num(b.smsBeforeDays, 0, 60, true)]
    : days("smsReminderDays", 0, 60);
  const smsOverdueMode = b.smsOverdueMode ?? previous.smsOverdueMode;
  if (!["DAYS", "INTERVAL"].includes(smsOverdueMode)) fail("روش زمان‌بندی دیرکرد معتبر نیست");
  return {
    waiverEnabled: boolean("waiverEnabled"),
    waiverMaxPercent: percent("waiverMaxPercent"),
    waiverApprovalRequired: boolean("waiverApprovalRequired"),
    settlementEnabled: boolean("settlementEnabled"),
    settlementRebatePercent: percent("settlementRebatePercent"),
    settlementPenaltyWaiverPercent: percent("settlementPenaltyWaiverPercent"),
    settlementApprovalRequired: boolean("settlementApprovalRequired"),
    smsEnabled: boolean("smsEnabled"),
    smsAutomaticReminders: boolean("smsAutomaticReminders"),
    smsBeforeDays: smsReminderDays[0] ?? 0,
    smsReminderDays,
    smsOverdueDays: days("smsOverdueDays", 1, 3650),
    smsOverdueMode,
    smsMaxReminders: num(b.smsMaxReminders ?? previous.smsMaxReminders, 0, 1000, true),
    smsMinute: num(b.smsMinute ?? previous.smsMinute, 0, 59, true),
    smsOverdueEveryDays: num(
      b.smsOverdueEveryDays ?? previous.smsOverdueEveryDays,
      1,
      365,
      true,
    ),
    smsHour: num(b.smsHour ?? previous.smsHour, 0, 23, true),
    smsPaymentConfirmation: boolean("smsPaymentConfirmation"),
    smsReminderTemplate: template("smsReminderTemplate"),
    smsOverdueTemplate: template("smsOverdueTemplate"),
    smsPaymentTemplate: template("smsPaymentTemplate"),
  };
}
