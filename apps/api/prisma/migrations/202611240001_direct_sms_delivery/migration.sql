ALTER TABLE "SmsMessage"
ADD COLUMN "deliveryStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
ADD COLUMN "providerStatus" INTEGER,
ADD COLUMN "deliveryCheckedAt" TIMESTAMP(3);
CREATE INDEX "SmsMessage_provider_status_deliveryStatus_idx" ON "SmsMessage"("provider", "status", "deliveryStatus");
