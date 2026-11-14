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
        ].includes(m[1])
      )
        fail("متغیر قالب پیامک ناشناخته است: " + m[1]);
    return value;
  };
  return {
    waiverEnabled: boolean("waiverEnabled"),
    waiverMaxPercent: percent("waiverMaxPercent"),
    waiverApprovalRequired: boolean("waiverApprovalRequired"),
    settlementEnabled: boolean("settlementEnabled"),
    settlementRebatePercent: percent("settlementRebatePercent"),
    settlementPenaltyWaiverPercent: percent("settlementPenaltyWaiverPercent"),
    settlementApprovalRequired: boolean("settlementApprovalRequired"),
    smsEnabled: boolean("smsEnabled"),
    smsBeforeDays: num(b.smsBeforeDays ?? previous.smsBeforeDays, 0, 60, true),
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
