-- Admin "Reset attempts" for locked-out attendees (lib/admin/attempt-reset.ts).
-- A reset stamps the attendee's failed issued_certificates rows instead of
-- deleting them; the lockout count (lib/attend/actions.ts, event-actions.ts)
-- ignores stamped rows. Prompted by two UpLevel Partners attendees locked out
-- of ACE-EVT-2026-00025 (2026-12-08).

-- AlterEnum
ALTER TYPE "AdminAuditAction" ADD VALUE 'ATTENDEE_ATTEMPTS_RESET';

-- AlterTable
ALTER TABLE "issued_certificates" ADD COLUMN "attempt_reset_at" TIMESTAMP(3);
