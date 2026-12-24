# Correct details on an issued certificate

Approved by Jay, 2026-12-24.

**Why.** An attendee typed the wrong license number. A passed attendee cannot retake the course, and nothing in the
admin area could edit an issued certificate.

**Goal.** An AADB admin fixes the license number, license type or attendee name at `/admin/certificates`. The record,
the stored PDF and the attendee's emailed copy all change together, for course and event certificates.

**Not in scope.** The attendee email (it decides who can claim the certificate in ProTrack), state of licensure (not
printed), hours, dates and sessions. Providers cannot edit certificates.

**Approaches.**
1. Correct the existing certificate and reissue its PDF. **Chosen**: no credit used, one record, same certificate ID.
2. Reset the attendee so they can retake. Rejected: uses a second certificate and leaves a wrong duplicate that verifies.
3. Let providers edit. Rejected: these are AADB's official records.

**How.** `lib/certificates/correct.ts` locks the row, saves the change with a `CERTIFICATE_DETAILS_CORRECTED` audit row
(from/to per field) in one transaction, then calls `regenerateCertificate` for the PDF and email. If the PDF or email
fails, the record is already right and Regenerate PDF finishes the job, so Regenerate now supports events too.

**Migration.** `20261224120000_certificate_details_corrected` adds one enum value. Until it is applied, a correction
fails and saves nothing.
