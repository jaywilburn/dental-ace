-- AlterEnum
ALTER TYPE "AdminAuditAction" ADD VALUE 'REVIEW_APPROVAL_RECORDED';

-- CreateTable
CREATE TABLE "review_approvals" (
    "id" UUID NOT NULL,
    "course_application_id" UUID,
    "event_id" UUID,
    "reviewer_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMP(3),

    CONSTRAINT "review_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "review_approvals_course_application_id_voided_at_idx" ON "review_approvals"("course_application_id", "voided_at");

-- CreateIndex
CREATE INDEX "review_approvals_event_id_voided_at_idx" ON "review_approvals"("event_id", "voided_at");

-- AddForeignKey
ALTER TABLE "review_approvals" ADD CONSTRAINT "review_approvals_course_application_id_fkey" FOREIGN KEY ("course_application_id") REFERENCES "course_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_approvals" ADD CONSTRAINT "review_approvals_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_approvals" ADD CONSTRAINT "review_approvals_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Exactly one subject per approval: a standalone course application or an event.
ALTER TABLE "review_approvals" ADD CONSTRAINT "review_approvals_one_subject_chk"
  CHECK (("course_application_id" IS NULL) <> ("event_id" IS NULL));

-- One live approval per reviewer per item. A rejection voids the round
-- (voided_at), after which the same reviewer may approve again.
CREATE UNIQUE INDEX "review_approvals_app_reviewer_live_key"
  ON "review_approvals"("course_application_id", "reviewer_id")
  WHERE "voided_at" IS NULL AND "course_application_id" IS NOT NULL;

CREATE UNIQUE INDEX "review_approvals_event_reviewer_live_key"
  ON "review_approvals"("event_id", "reviewer_id")
  WHERE "voided_at" IS NULL AND "event_id" IS NOT NULL;
