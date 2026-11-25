-- Automatic reminders require explicit opt-in; manual SMS remains controlled by smsEnabled.
ALTER TABLE "Settings" ADD COLUMN "smsAutomaticReminders" BOOLEAN NOT NULL DEFAULT false;
