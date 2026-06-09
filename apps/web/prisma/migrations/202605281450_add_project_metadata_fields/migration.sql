ALTER TABLE "Project" ADD COLUMN "description" TEXT;
ALTER TABLE "Project" ADD COLUMN "coverUrl" TEXT;
ALTER TABLE "Project" ADD COLUMN "tagsJson" TEXT;

UPDATE "Project"
SET "tagsJson" = '[]'
WHERE "tagsJson" IS NULL;
