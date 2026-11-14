-- DropIndex
DROP INDEX "Installment_loanId_index_key";

-- AlterTable
ALTER TABLE "Approval" ADD COLUMN     "payload" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Installment" ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Loan" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "issuedOn" DATE,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "externalId" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER';

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "settlementApprovalRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "settlementEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "settlementPenaltyWaiverPercent" DECIMAL(8,4) NOT NULL DEFAULT 0,
ADD COLUMN     "settlementRebatePercent" DECIMAL(8,4) NOT NULL DEFAULT 100,
ADD COLUMN     "smsBeforeDays" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "smsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "smsHour" INTEGER NOT NULL DEFAULT 9,
ADD COLUMN     "smsOverdueEveryDays" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN     "smsOverdueTemplate" TEXT NOT NULL DEFAULT '{name} عزیز، مانده قسط {installment} وام {loan} با دیرکرد {amount} ریال است. لطفاً برای پرداخت اقدام کنید. {organization}',
ADD COLUMN     "smsPaymentConfirmation" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "smsPaymentTemplate" TEXT NOT NULL DEFAULT '{name} عزیز، دریافت {amount} ریال بابت وام {loan} با رسید {receipt} ثبت شد. {organization}',
ADD COLUMN     "smsReminderTemplate" TEXT NOT NULL DEFAULT '{name} عزیز، قسط {installment} وام {loan} به مبلغ {amount} ریال در تاریخ {dueDate} سررسید می‌شود. {organization}',
ADD COLUMN     "waiverApprovalRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "waiverEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "waiverMaxPercent" DECIMAL(8,4) NOT NULL DEFAULT 100;

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "loanId" TEXT,
    "memberId" TEXT,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "before" JSONB,
    "after" JSONB,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanRevision" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoanRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DueDateChange" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "effectiveOn" DATE NOT NULL,
    "actorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DueDateChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialAdjustment" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(20,0) NOT NULL,
    "effectiveOn" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "settlementId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "paymentId" TEXT,
    "effectiveOn" DATE NOT NULL,
    "gross" DECIMAL(20,0) NOT NULL,
    "interestRebate" DECIMAL(20,0) NOT NULL,
    "penaltyWaiver" DECIMAL(20,0) NOT NULL,
    "amount" DECIMAL(20,0) NOT NULL,
    "policy" JSONB NOT NULL,
    "actorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "loanId" TEXT,
    "memberId" TEXT,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "bucket" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADING',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "failure" TEXT NOT NULL DEFAULT '',
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "contactType" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "promisedOn" DATE,
    "promisedAmount" DECIMAL(20,0),
    "nextOn" DATE,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "replacesId" TEXT,
    "changeReason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsMessage" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "loanId" TEXT,
    "installmentId" TEXT,
    "phone" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "provider" TEXT NOT NULL,
    "providerId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsAttempt" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "providerId" TEXT,
    "detail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmsAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "sourceBytes" BYTEA NOT NULL,
    "rows" JSONB NOT NULL,
    "mapping" JSONB NOT NULL DEFAULT '{}',
    "mode" TEXT NOT NULL DEFAULT 'SKIP',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "preview" JSONB NOT NULL DEFAULT '{}',
    "result" JSONB NOT NULL DEFAULT '{}',
    "previewDocumentNumber" INTEGER,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Document_number_key" ON "Document"("number");

-- CreateIndex
CREATE INDEX "Document_loanId_createdAt_idx" ON "Document"("loanId", "createdAt");

-- CreateIndex
CREATE INDEX "Document_entityType_entityId_idx" ON "Document"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRevision_loanId_revision_key" ON "LoanRevision"("loanId", "revision");

-- CreateIndex
CREATE INDEX "DueDateChange_loanId_effectiveOn_idx" ON "DueDateChange"("loanId", "effectiveOn");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialAdjustment_idempotencyKey_key" ON "FinancialAdjustment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancialAdjustment_loanId_effectiveOn_idx" ON "FinancialAdjustment"("loanId", "effectiveOn");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_paymentId_key" ON "Settlement"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_objectKey_key" ON "Attachment"("objectKey");

-- CreateIndex
CREATE INDEX "Attachment_entityType_entityId_idx" ON "Attachment"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "FollowUp_replacesId_key" ON "FollowUp"("replacesId");

-- CreateIndex
CREATE INDEX "FollowUp_loanId_createdAt_idx" ON "FollowUp"("loanId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SmsMessage_idempotencyKey_key" ON "SmsMessage"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SmsMessage_status_availableAt_idx" ON "SmsMessage"("status", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_kind_checksum_key" ON "ImportBatch"("kind", "checksum");

-- CreateIndex
CREATE UNIQUE INDEX "Installment_loanId_revision_index_key" ON "Installment"("loanId", "revision", "index");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_externalId_key" ON "Loan"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Member_externalId_key" ON "Member"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_externalId_key" ON "Payment"("externalId");

-- AddForeignKey
ALTER TABLE "LoanRevision" ADD CONSTRAINT "LoanRevision_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DueDateChange" ADD CONSTRAINT "DueDateChange_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DueDateChange" ADD CONSTRAINT "DueDateChange_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAdjustment" ADD CONSTRAINT "FinancialAdjustment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAdjustment" ADD CONSTRAINT "FinancialAdjustment_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAdjustment" ADD CONSTRAINT "FinancialAdjustment_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsAttempt" ADD CONSTRAINT "SmsAttempt_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SmsMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve the business issue date independently from the import/creation timestamp.
UPDATE "Loan" SET "issuedOn" = ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Tehran')::date WHERE "issuedOn" IS NULL;
-- Retain and expose all pre-existing audit history as numbered documents.
INSERT INTO "Document" ("id","kind","entityType","entityId","loanId","actorId","actorName","reason","before","after","details","createdAt")
SELECT 'legacy-' || a."id",a."action",
CASE WHEN a."action" LIKE 'MEMBER%' THEN 'MEMBER' WHEN a."action" LIKE 'LOAN%' THEN 'LOAN' WHEN a."action" LIKE 'PAYMENT%' THEN 'PAYMENT' WHEN a."action" LIKE 'SETTINGS%' THEN 'SETTINGS' ELSE 'SYSTEM' END,
a."targetId",CASE WHEN a."action" LIKE 'LOAN%' THEN a."targetId" ELSE a."details"->>'loanId' END,
a."userId",COALESCE(u."name",'کاربر سامانه'),COALESCE(a."details"->>'reason',''),a."details"->'previous',a."details"->'data',a."details",a."createdAt"
FROM "Audit" a LEFT JOIN "User" u ON u."id"=a."userId" ORDER BY a."createdAt";
CREATE FUNCTION reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Business history is append-only; issue a correcting document instead'; END;
$$;
CREATE TRIGGER document_immutable BEFORE UPDATE OR DELETE ON "Document" FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON "Audit" FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER revision_immutable BEFORE UPDATE OR DELETE ON "LoanRevision" FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER due_change_immutable BEFORE UPDATE OR DELETE ON "DueDateChange" FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER followup_immutable BEFORE UPDATE OR DELETE ON "FollowUp" FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER sms_attempt_immutable BEFORE UPDATE OR DELETE ON "SmsAttempt" FOR EACH ROW EXECUTE FUNCTION reject_history_change();
