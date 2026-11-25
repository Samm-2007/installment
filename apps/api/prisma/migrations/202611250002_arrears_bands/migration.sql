-- Apply the fixed 60/180/540-day classification to existing and new settings.
ALTER TABLE "Settings" ALTER COLUMN "overdueDays" SET DEFAULT 180,
ALTER COLUMN "doubtfulDays" SET DEFAULT 540;
UPDATE "Settings" SET "overdueDays" = 180, "doubtfulDays" = 540, "updatedAt" = CURRENT_TIMESTAMP;
