-- Admin "Generate PDF" for certificates that have none (lib/certificates/regenerate.ts).
-- The legacy import brought over about 4,800 certificates without a PDF, so
-- those attendees had nothing to download. Prompted by Airway Circle students
-- who never received their certificates (client email 2026-12-09).

-- AlterEnum
ALTER TYPE "AdminAuditAction" ADD VALUE 'CERTIFICATE_REGENERATED';
