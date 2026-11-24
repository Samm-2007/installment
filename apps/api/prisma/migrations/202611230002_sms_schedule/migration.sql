ALTER TABLE "Settings"
ADD COLUMN "smsReminderDays" INTEGER[] NOT NULL DEFAULT ARRAY[0]::INTEGER[],
ADD COLUMN "smsOverdueDays" INTEGER[] NOT NULL DEFAULT ARRAY[1,2,3]::INTEGER[],
ADD COLUMN "smsOverdueMode" TEXT NOT NULL DEFAULT 'DAYS',
ADD COLUMN "smsMaxReminders" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "smsMinute" INTEGER NOT NULL DEFAULT 0;
-- Preserve the existing single-day and interval schedules until the administrator changes them.
UPDATE "Settings" SET "smsReminderDays" = ARRAY["smsBeforeDays"], "smsOverdueMode" = 'INTERVAL';
UPDATE "Settings" SET "smsReminderTemplate" = 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما در تاریخ {dueDate} {dueStatus}. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.' WHERE "smsReminderTemplate" = 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما سررسید شده است. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.';
ALTER TABLE "Settings" ALTER COLUMN "smsReminderTemplate" SET DEFAULT 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما در تاریخ {dueDate} {dueStatus}. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.';

CREATE INDEX "SmsMessage_installmentId_kind_idx" ON "SmsMessage"("installmentId", "kind");
