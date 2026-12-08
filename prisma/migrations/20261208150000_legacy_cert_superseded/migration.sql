-- Hide duplicate legacy certificates instead of deleting them
-- (scripts/supersede-duplicate-legacy-certs.ts). The old system re-issued some
-- attendees the same course 2-3 times; every copy was imported with its own
-- legacy number. A superseded row is hidden from the company Certificate Log,
-- the cert counters and ProTrack, but still verifies by its legacy number.
-- Prompted by Airway Circle's Certificate Log (2026-12-08).
--
-- Additive and nullable: safe to apply BEFORE the deploy (the new code filters
-- on superseded_at). Write no LEGACY_CERTS_SUPERSEDED audit row until the
-- deploy is live, or the deployed /admin/audit cannot read it.

-- AlterEnum
ALTER TYPE "AdminAuditAction" ADD VALUE 'LEGACY_CERTS_SUPERSEDED';

-- AlterTable
ALTER TABLE "issued_certificates" ADD COLUMN "superseded_at" TIMESTAMP(3),
ADD COLUMN "superseded_by_id" UUID;

-- AddForeignKey
ALTER TABLE "issued_certificates" ADD CONSTRAINT "issued_certificates_superseded_by_id_fkey" FOREIGN KEY ("superseded_by_id") REFERENCES "issued_certificates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
