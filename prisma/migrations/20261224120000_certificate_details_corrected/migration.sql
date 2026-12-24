-- Admin "Correct details" on an issued certificate (lib/certificates/correct.ts):
-- the attendee name, license number or license type. Prompted by an attendee who
-- entered the wrong license number and, having passed, could not retake the
-- course (client message 2026-12-24).

-- AlterEnum
ALTER TYPE "AdminAuditAction" ADD VALUE 'CERTIFICATE_DETAILS_CORRECTED';
