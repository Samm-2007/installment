-- Keep customized message texts and reminder schedules unchanged.
UPDATE "Settings" SET "smsBeforeDays" = 0
WHERE "smsBeforeDays" = 3 AND "smsReminderTemplate" = '{name} عزیز، قسط {installment} وام {loan} به مبلغ {amount} ریال در تاریخ {dueDate} سررسید می‌شود. {organization}';
UPDATE "Settings" SET "smsReminderTemplate" = 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما سررسید شده است. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.'
WHERE "smsReminderTemplate" = '{name} عزیز، قسط {installment} وام {loan} به مبلغ {amount} ریال در تاریخ {dueDate} سررسید می‌شود. {organization}';
UPDATE "Settings" SET "smsOverdueTemplate" = 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما سررسید شده است. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.'
WHERE "smsOverdueTemplate" = '{name} عزیز، مانده قسط {installment} وام {loan} با دیرکرد {amount} ریال است. لطفاً برای پرداخت اقدام کنید. {organization}';
ALTER TABLE "Settings" ALTER COLUMN "smsBeforeDays" SET DEFAULT 0,
ALTER COLUMN "smsReminderTemplate" SET DEFAULT 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما سررسید شده است. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.',
ALTER COLUMN "smsOverdueTemplate" SET DEFAULT 'مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره {installment} شما سررسید شده است. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.';
