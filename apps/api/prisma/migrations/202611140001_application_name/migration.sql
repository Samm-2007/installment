ALTER TABLE "Settings" ALTER COLUMN "organization" SET DEFAULT 'دفترچه اقساط';

-- Keep the previous name in immutable history; preserve custom organization names.
WITH previous AS MATERIALIZED (
    SELECT * FROM "Settings" WHERE "organization" = 'دفترچه اقساط مهران' FOR UPDATE
), updated AS (
    UPDATE "Settings" AS settings
    SET "organization" = 'دفترچه اقساط', "updatedAt" = CURRENT_TIMESTAMP
    FROM previous
    WHERE settings."id" = previous."id"
    RETURNING settings.*
), recorded AS (
    INSERT INTO "Audit" ("id", "userId", "action", "targetId", "details")
    SELECT gen_random_uuid()::text, 'SYSTEM', 'SETTINGS_UPDATED', updated."id"::text,
        jsonb_build_object('reason', 'تغییر نام برنامه به دفترچه اقساط',
            'previous', to_jsonb(previous), 'data', to_jsonb(updated))
    FROM updated JOIN previous USING ("id")
)
INSERT INTO "Document" ("id", "kind", "entityType", "entityId", "actorId", "actorName", "reason", "before", "after", "details")
SELECT gen_random_uuid()::text, 'SETTINGS_UPDATED', 'SETTINGS', updated."id"::text,
    'SYSTEM', 'سیستم', 'تغییر نام برنامه به دفترچه اقساط',
    to_jsonb(previous), to_jsonb(updated), jsonb_build_object('migration', '202611140001_application_name')
FROM updated JOIN previous USING ("id");
