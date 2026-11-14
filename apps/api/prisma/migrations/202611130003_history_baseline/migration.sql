-- Capture the exact existing schedule for loans created before versioned revisions.
INSERT INTO "LoanRevision" ("id","loanId","revision","actorId","reason","before","after","createdAt")
SELECT 'baseline-' || l."id",l."id",l."revision",'SYSTEM','ثبت نسخه مبنای اطلاعات موجود','{}'::jsonb,
jsonb_build_object('principal',l."principal"::text,'annualRate',l."annualRate"::text,'count',l."count",'firstDue',l."firstDue",'issuedOn',l."issuedOn",'interestMethod',l."interestMethod",'penaltyRate',l."penaltyRate"::text,'penaltyMode',l."penaltyMode",'graceDays',l."graceDays",'rows',COALESCE((SELECT jsonb_agg(jsonb_build_object('index',i."index",'dueDate',i."dueDate",'principal',i."principal"::text,'interest',i."interest"::text,'amount',i."amount"::text) ORDER BY i."index") FROM "Installment" i WHERE i."loanId"=l."id" AND i."revision"=l."revision"),'[]'::jsonb)),now()
FROM "Loan" l WHERE NOT EXISTS(SELECT 1 FROM "LoanRevision" r WHERE r."loanId"=l."id" AND r."revision"=l."revision");
INSERT INTO "Document" ("id","kind","entityType","entityId","loanId","memberId","actorId","actorName","reason","before","after","details","createdAt")
SELECT 'baseline-doc-' || r."id",'LOAN_BASELINE','LOAN',r."loanId",r."loanId",l."memberId",'SYSTEM','سیستم','ثبت نسخه مبنای اطلاعات موجود',r."before",r."after",'{}'::jsonb,now()
FROM "LoanRevision" r JOIN "Loan" l ON l."id"=r."loanId" WHERE r."id" LIKE 'baseline-%';
