# CLAUDE.md — DentalACE One

Project memory for Claude Code. Load this at the start of every session.

---

## Project Identity

- **Platform:** DentalACE One — **one platform**, one account per user, on one codebase for the American Association of Dental Boards.
- **Features (not separate products):** DentalACE (accreditation), ProTrack (licensee CE dashboard), Verify (state-board random audits) — gated by per-user entitlements on the `users` row (see Access model below).
- **Domain:** `dentalace.org`.
- **Current phase:** Phase 1 — DentalACE (Phase 0 scaffolding complete; Week 2 auth + portals up next). **Phase 2 (ProTrack) is being pulled forward in parallel at the client's request** — its tables, the `/protrack` area, and the full free+Pro feature now exist ahead of the original Weeks 9–16 slot. The platform now runs on the **unified entitlement access model** (see below), not the original per-role portals.
- **Repo:** `github.com/jaywilburn/dental-ace` (private; transfers to client at launch).
- **Installed versions:** Next.js 16.2.6, React 19.2.4, Tailwind v4, Prisma 6+, @supabase/ssr.
- **See also:** [`AGENTS.md`](./AGENTS.md) — auto-generated reminder that Next 16 has breaking changes from training data; check `node_modules/next/dist/docs/` when conventions feel uncertain.
- **Timeline:** 24-week, 3-phase build. Weeks 1–8 DentalACE → 9–16 ProTrack → 17–24 Verify.
- **Source of truth (scope/pricing/schema):** [`logic/aadb-master-sow-v1.1.html`](./logic/aadb-master-sow-v1.1.html)
- **Platform framing:** [`PRD.md`](./PRD.md)
- **Phase 1 detail:** [`PRD-phase-1-dental-ace.md`](./PRD-phase-1-dental-ace.md)

---

## Stack — Confirmed Deviations from the SOW

The SOW (v1.1, May 2026) is the contract document, but three stack choices were updated when the PRDs were drafted. **These are intentional. Do not "fix" the code back to the SOW.**

| SOW says | We use | Why |
|----------|--------|-----|
| Next.js 14 | **Next.js 16+ (App Router only)** | No `middleware.ts`, no `pages/`. Route protection lives in server-component portal layouts. |
| NextAuth.js v5 | **Supabase Auth** | Native RLS integration; one fewer service. Access via per-feature entitlement columns on `users` (mirrored to JWT claims), not a single role. |
| AWS S3 (two buckets) | **Supabase Storage (two buckets)** | Drops the AWS account. Same two-bucket split: `certificates` + `uploads`. Private; signed URLs only. |
| A rejected application needs a **new credit** to resubmit | **Resubmitting after a decision is free** | Client decision 2026-07-29, after a reviewer rejected a complete event because the review UI hid it. Charging again for our own defect was untenable. Gated by `creditChargedAt`; the rejection email copy was rewritten to match. Flag to AADB as a documented deviation. |
| Quiz allows **1 retake** (2 attempts) | **3 attempts** (2 retakes), limit shown before the quiz | Client request December 2026 (attendees were confused and only learned the limit after failing). Still limited so a 5-question, 3-to-pass quiz cannot be guessed. Flag to AADB as a documented deviation. |
| Fixed 75/25 revenue split (CE Exchange / AADB) via Stripe Connect | **75/25 (John Stamper Media / AADB), 75% of the gross charge, all platform revenue** | Recipient changed from CE Exchange to John Stamper Media; same 75/25 economics. Confirmed by client 2026-08-05 (an interim 70/30 note from 2026-08-04 was a miscommunication, corrected same week). Covers company SKUs AND ProTrack Pro subscriptions; AADB keeps the master account and absorbs Stripe processing fees out of its 25%. Flag to AADB as a documented deviation. |
| Public API for third-party integrations comes in **v1.1** | **Provider certificate API built now** (`/api/v1`, one provider first: AROMS) | AROMS wants its students to take the quiz and get the certificate on its own website. Approved by Jay 2026-12-31. AADB's approval and the billing for this work are still open. Flag to AADB as a documented deviation. |

Everything else from the SOW stands: Prisma + Postgres, Stripe + Stripe Connect, Resend, Vercel, Puppeteer + `@sparticuz/chromium`, qrcode, ShadCN + Tailwind themed.

---

## Brand Rules

The SOW pre-dates the brand refresh. **The landing-page handoff (`logic/dentalace-landing-page-handoff.md`) is the brand source of truth.** Internal table/column names, enums, and code identifiers can keep their original short forms (CUSTOMER, REVIEWER, BOARD, etc.) but everything user-facing follows these rules:

- **Platform vs feature naming (important):** the **full platform is `DentalACE One`** and the **accreditation feature is `DentalACE`** (one word, no "One"). Use `DentalACE One` everywhere the whole platform/suite is meant (logo/top-left brand mark, page-title suffix, "the complete platform" copy); use `DentalACE` when referring specifically to the accreditation product alongside ProTrack and Verify. Never "AADB Platform Suite" (the old working title).
- **Product names:**
  - **DentalACE** (one word, "ACE" always uppercase and gold). Never "Dental ACE" (spaced), "DentalAce", or "Dental Ace." (Superseded the earlier spaced "Dental ACE" form on 2026-06-02 at the client's request.) The platform adds the suffix: **DentalACE One**.
  - **ProTrack** (one word, capital P and T). Never "Dental Track" or "Pro Track."
  - **Verify** (initial capital). Never "Dental Audit."
- **No em dashes (`—`)** in user-facing copy. Use commas, parentheses, or restructure the sentence. Page titles, button labels, marketing copy, in-app strings, email templates: all em-dash-free.
- **Brand mark rendering:** "Dental" in white on dark / navy on light. "ACE" in gold (`--ace` token).
- **Operator framing (client feedback, 2026-06-09):** DentalACE One is **operated by the American Association of Dental Boards (AADB)**. Never "Powered by CE Exchange" and never "Dental Exchange, Inc. d/b/a CE Exchange" in user-facing copy, including the footer copyright and Privacy Policy §1. (Superseded the earlier "An AADB Program · Powered by CE Exchange" tagline.)
- **No "Free Forever"** anywhere in user-facing copy. ProTrack has a Free plan and a paid Pro plan ($7/mo or $67/yr, `lib/billing/pro-plans.ts`); call the free tier "Free".
- **VerifyIQ** (one word, capital V + IQ) is the compliance-intelligence layer of DentalACE One, built for **DSOs / dental groups only** (team-wide CE visibility). It is **not** a state-board product (Verify is the separate board-facing product), so keep all VerifyIQ copy free of state-board / population-analytics / licensee framing. (Superseded the earlier "both audiences" positioning on 2026-07-01 at the client's request.) Priced $499/mo or $5,000/yr. As of July 2026 it is pre-launch (no product build): the home teaser (`components/landing/verifyiq-section.tsx`), the dedicated page (`app/(marketing)/verifyiq/page.tsx`), the `/verifyiq/contact` waitlist, and the pricing card are marketing-only, driving to the early-access list. Accent is blue (`--ver`) on the dedicated page.
- **No emojis** in marketing/landing copy (client feedback, 2026-06-09). Status glyphs (✓ ⚠ ✗ arrows) in app UI are fine.
- **Public email:** `info@dentalace.org`.
- **Product accent colors:** DentalACE = gold (`--ace`), ProTrack = teal (`--pro`), Verify = blue (`--ver`). Use these only when product-color semantics matter (landing page, marketing). Internal app UI defaults to `--ace` for primary accent regardless of product.

---

## Architecture Rules

These rules are how we avoid context drift. If you violate one, the user will tell you to add a new rule below — do it immediately.

### Routing & auth
- **Never create a `middleware.ts` file.** Next 16 doesn't use it. Route protection goes in each feature area's `layout.tsx` (e.g. `app/company/layout.tsx`) as a server component that reads the session and redirects when the required entitlement is missing.
- **Public URLs:** `/login` (unified sign-in), `/signup` (public sign-up → account + ProTrack Free), `/signup/board` (Verify self-register for state boards), `/home` (post-login hub), `/company` (DentalACE), `/reviewer` (staff), `/admin` (staff), `/attend/[token]` (public attendee), `/protrack` (ProTrack), `/board` (Verify portal — board users), `/verify` and `/verify/contact` (public cert lookup + sales lead), `/api/v1/*` (provider certificate API, called by a provider's server with a token from `/api/v1/auth/token`), `/developers` (its reference page, unlisted).
- **Never use the Pages Router.** The whole app is App Router under `app/`.
- **Supabase SSR cookie refresh** happens inside feature-area layouts via `supabase.auth.getUser()`, not in `middleware.ts`. The server client's `setAll` swallows errors inside RSC reads; refresh writes only succeed in server actions and route handlers.
- **404 pages exist at two levels, and a UUID route param is validated before any lookup.** `app/not-found.tsx` (full page, prebuilt static, no session or database read) catches every unmatched URL. Each console area (`admin`, `reviewer`, `company`, `board`, `protrack/(app)`) has its own `not-found.tsx` rendering `ConsoleNotFound`, so a page that calls `notFound()` keeps the sidebar. **Any page with a UUID param must run `if (!z.guid().safeParse(id).success) notFound();` before touching Prisma**: a malformed id makes Prisma throw, and the visitor gets Next's error screen instead of the 404 (five pages and the two event-wizard loaders, `getInlineSession` and `getSessionApp`, shipped without it until 2026-12-18; `/reviewer/aproved` was enough to trigger it). The rotating jokes live in `lib/not-found/one-liners.ts`, picked in the browser so the page stays static. Its test bans the platform's own record vocabulary (CE, hours, credits, accredited, audit and so on), because "This page earned 0.0 CE hours" reads as a fact to a board user who has just looked up a licensee. **Error pages follow the same split:** `app/error.tsx` (full page), an `error.tsx` per console area rendering `ConsoleError` (sidebar kept), and `app/global-error.tsx` for a crash in the root layout. They show Next's error `digest` as a reference code (`lib/error-page/reference.ts`) and never the error message, carry one fixed line and no rotating jokes (an error can land mid-task), and "Try again" calls `unstable_retry`, which re-fetches. The ways out are plain `<a>` links, not `<Link>`: Next clears an error boundary only when the path changes, so a soft link to the page that crashed does nothing. A screen with its own deeper `error.tsx` keeps it, because its copy can say what is safe. Nothing alerts AADB or the developers when a page crashes yet; the reference code only helps once someone reports it.

### Access model (implemented)
DentalACE One is **one platform**; features are gated by **per-user entitlements on the `users` row**, not by a single role. The session cookie carries only `{ userId }`; `getCurrentUser()` (`lib/auth/session.ts`) loads the entitlements:

| Column | Values | Grants |
|--------|--------|--------|
| `staff_role` | `NONE`/`REVIEWER`/`ADMIN` | `/reviewer`, `/admin` (admin-provisioned; ADMIN is a superset) |
| `company_id` | FK → companies | DentalACE (`/company`); the company holds prepaid credits/billing |
| `protrack_tier` | `FREE`/`PRO` | ProTrack (`/protrack`); every account is `FREE`, `PRO` is the upgrade |
| `verify_access` | boolean | Verify (`/board` portal); self-registered at `/signup/board` — first claim for a state requires a `.gov` email, subsequent admins for an already-claimed state must be granted access manually (admin invite UI is a follow-up; today via direct DB grant or `pnpm seed:verify`) |

- **Guards** (`lib/auth/session.ts`): `requireUser()` (any account → ProTrack floor), `requireDentalAce()` (`company_id`), `requireStaff("REVIEWER"|"ADMIN")`, `requireVerify()`; ProTrack Pro pages use `requireProtrackPro()` (`lib/protrack/require-pro.ts`). A missing entitlement redirects to `/home`, never `/403`.
- **One public sign-up** (`/signup` → `/api/auth/register`) creates an account + ProTrack Free (license fields optional). Login lands on the **`/home` hub**, which shows the account's available features. ATTENDEE stays a public token flow (no account).
- **Email verification is required.** Sign-up creates the account **unverified** (no Supabase email confirm, `users.email_verified_at` null) and mints **no session** — it emails a 24h HMAC-signed link (`lib/auth/verification-token.ts`, `emails/verify-email.tsx`). `/api/auth/verify-email?token=` marks it verified, mirrors `email_confirm` to Supabase, runs the now-safe ACE certificate backfill (`syncIssuedCertsForLicensee`), then redirects to `/login` — it does **not** mint a session (auto-sign-in from a GET link is a login-CSRF / session-fixation vector). The user signs in normally. An unverified account can never harvest CE history by email (see the SECURITY note in `lib/protrack/ace-sync.ts`). `/api/auth/signin` blocks unverified accounts; `/api/auth/resend-verification` re-sends.
- **Password links name their account, and every sign-in code has a message.** `/set-password` (admin invite, 24h) and `/reset-password` (forgot password, 1h) both render `components/entry/password-link-form.tsx`, which checks the link on load (`lib/auth/password-link.ts`) and shows the account's email in a read-only `username` field: it tells the person which address to sign in with, and a password manager cannot save the new password without it. Both routes then redirect with `passwordSavedRedirect`, so `/login` confirms and prefills that address. **Any code a route sends to `/login` (`?error=`, `?set=`, `?reset=`) must have text in `lib/auth/login-messages.ts`**, and any field that can show a password as text must go through `PasswordInput`, which switches off capitalise, autocorrect and spellcheck. (2026-12-17: a reviewer set a password and was rejected at sign-in 8 seconds later. `/login?set=1` showed nothing, nothing named his email, which had been changed since the account was created, and a throttled sign-in reloaded blank.)
- **Outbound email links use `appBaseUrl()` (`lib/app-url.ts`), pinned to `NEXT_PUBLIC_APP_URL`, never the request `Host`** — prevents host-header injection from pointing verification links at an attacker domain. In dev the link is logged as `[verify-email:DEV_LINK]`.
- **There is no `Role` enum and no `licensees` table.** ProTrack profile (`first_name`/`last_name`/`protrack_tier`/`pro_expires_at`/`reminder_settings`) lives on `users`; ProTrack child tables (`user_licenses`, `ce_certificates`, `pro_subscriptions`) keep a `licensee_id` column that FKs to `users.id`.
- **RLS:** `current_user_role()` (`sql-migrations/0008`) derives `'ADMIN'`/`'REVIEWER'`/`'CUSTOMER'` from `staff_role` + company presence, so the Phase-1 + ProTrack policies keep working unchanged. The access-token hook emits `staff_role`/`company_id`/`protrack_tier`/`verify_access` into the JWT.

### Database
- **Prisma** for application reads/writes.
- **Supabase RLS policies** are the access-control *floor* — even if a route handler is wrong, RLS must enforce company-data isolation.
- **Money in cents** — integer columns, never floats.
- **All credit/balance decrements** run inside a transaction with a row-level lock on the relevant `companies` row.
- Phase 2/3 tables don't exist yet. Don't reference them in Phase 1 code. Don't create them ahead of schedule.
- **Courses are retired, never deleted.** `accredited_courses.retired_at` (set only by the admin Retire control, `lib/admin/course-retire.ts`, audited as `COURSE_RETIRED`) hides a course from every company-facing list (My Courses, dashboard count, event attach picker, expiry reminders), from the Certificate Log and its CSV export (`buildCertWhere` keeps event certs via `OR [{courseId: null}, {course: {retiredAt: null}}]`), and closes the attendee link exactly like an expiry (`isCourseClosed`, re-checked under the company lock at issue). Its issued certificates stay valid: **never filter ProTrack (`ace-sync`) or public Verify (`lib/verify/lookup.ts`) by `retiredAt`.** Retiring takes the course's passed certs out of `total_certs_issued` but never touches `cert_balance`, `issued_certificates` or `ce_certificates`. Any new company-facing course query must add `retiredAt: null`. (First use 2026-10-27: ACE-LEG-00023 / legacy DA245, imported under Limitless on Demand, which said it is not theirs.)
- **Attendee attempts are reset, never deleted.** An attendee gets **3 attempts** (the original plus two retakes) per course or event (`MAX_ATTEMPTS`, `lib/attend/lockout.ts`), is told the limit before the quiz, then sees "No attempts remaining" pointing them to AADB (info@dentalace.org), never to the provider or host. AADB is emailed on every lockout (`lib/attend/lockout-notify.ts`). Admins give a locked-out attendee fresh attempts at `/admin/attempts` (`lib/admin/attempt-reset.ts`, audited `ATTENDEE_ATTEMPTS_RESET`), which stamps their failed rows' `issued_certificates.attempt_reset_at` under the company lock and refuses anyone who already passed. **Every prior-attempt query must filter `attemptResetAt: null`**, and the stamp is never set on a passed row. (The one exception on purpose: the passed-row lookup in `recordCourseAttempt`, where a pass counts whatever its stamp.) Hosts cannot reset; they ask AADB. (First need 2026-12-08: two UpLevel Partners attendees locked out of ACE-EVT-2026-00025. Those two were cleared by deleting their 4 failed rows before this control existed; the snapshot is in `.scratch/2026-12-08-uplevel-attempt-reset.json`.)
- **Duplicate legacy certificates are superseded, never deleted.** The old system sometimes issued an attendee the same course two or three times, and the import kept every copy under its own legacy number (27 companies, about 1,170 extra rows as of 2026-12-08). `scripts/supersede-duplicate-legacy-certs.ts` (`pnpm fix:legacy-duplicate-certs --company=...`, dry run by default, then `--rehearse`, then `--apply`) stamps `issued_certificates.superseded_at` + `superseded_by_id` on every copy but the earliest. It only acts when every copy in the group is a legacy import, and it deletes the hidden copies' ProTrack `ce_certificates` rows, lowers `total_certs_issued` and `certs_issued_count`, never touches `cert_balance`, and audits `LEGACY_CERTS_SUPERSEDED`. **The Certificate Log (`buildCertWhere`), both ProTrack sync paths (`ace-sync.ts`, `ace-sync-core.ts`) and the course-retire count filter `supersededAt: null`; any new company-facing or ProTrack-feeding issued-cert query must too.** Public Verify (`lib/verify/lookup.ts`) deliberately does not, so an attendee's old legacy number still verifies. Same name under a different email is reported, never auto-hidden. (First use: Airway Circle, 8 rows, client ticket 2026-12-08.)
- **Legacy certificates have no PDF until one is generated.** The import brought over about 4,800 course certificates with `cert_pdf_url` null, so those attendees had nothing to download and providers had no link. Admins generate one at `/admin/certificates` (search by email, name, legacy number or id), and `scripts/regenerate-certificates.ts` (`pnpm fix:regenerate-certs --certs=... --reason=...`, dry run by default, then `--test-to=`, then `--apply`) does the same for a list. Both go through `lib/certificates/regenerate.ts`, which renders, stores **before** emailing, then sets `cert_pdf_url` and writes `CERTIFICATE_REGENERATED` in one transaction, so the audit row says whether the email really went. **Email goes only to the record's `attendee_email`**, because the ProTrack claim link in it is safe only in that inbox. The PDF prints the certificate's UUID, not the legacy number, because `/verify` looks AADB-issued certificates up by UUID. The admin page handles course and event certificates (an event prints the hours and sessions stored on the certificate); the script is course-only. Superseded copies and failed attempts are refused. The script skips certificates that already have a PDF, so a re-run never emails twice. (First use: five Airway Circle students, client email 2026-12-09.)
- **A typo on an issued certificate is corrected in place, never by a retake.** A passed attendee cannot retake, and a second attempt under another email would use another certificate and leave a wrong record that still verifies. Admins use "Correct details" at `/admin/certificates` (`lib/certificates/correct.ts`) for the attendee name, license number and license type. The change and its `CERTIFICATE_DETAILS_CORRECTED` audit row (from/to per field) commit first, then `regenerateCertificate` replaces the PDF and emails it, so a failed PDF or email is finished with Regenerate PDF. **`attendee_email` is deliberately not editable there**, because it decides who receives the signed ProTrack claim link. Providers cannot edit certificates. (First need: client message 2026-12-24, wrong license number.)
- **A zero cert balance must never fail silently.** Until 2026-12 a company at 0 showed attendees "Certificates unavailable", wrote no row and emailed no one, so students were turned away for months unseen (Airway Circle; 22 legacy companies started at 0 because the July balance reconcile was never filled in). Now both attendee pages call `recordBlockedVisitNow` in `after()`, which alerts the account holders + AADB at most once per company per UTC day (`notification_log` kind `cert_link_blocked`), and show `CertWaitlistForm`, which stores the student in `cert_waitlist_entries` (admins only; never read it from company-facing code). **Every path that raises `cert_balance` must email the waitlist:** the Stripe and mock webhooks and the admin grant call `notifyCertWaitlistNow`, and the lifecycle cron sweeps the rest (the reconcile script, SQL). Each student is claimed (`notified_at`) before the send and released on failure, so concurrent triggers never double-send. The admin dashboard lists every zero-balance company with live links (`lib/admin/blocked-links.ts`).
- **Balance emails fire when a certificate issue crosses the line, not only at the next cron.** Both issue transactions (`issueCertificateTx`, `issueEventCertificateTx`) return `balanceAlert` (`balanceCrossing`, `lib/notifications/lifecycle.ts`): `low` when that certificate lands the balance exactly on `cert_alert_threshold`, `exhausted` when it was the last. The submit action queues `queueBalanceCrossingAlert` after the commit, and the daily cron only repeats it every 7 days (`lib/notifications/balance-alerts.ts`, one sender for both). **Any new path that issues a certificate must queue the alert the same way**, and any new balance email must go through that sender so the cooldown sees it. Every balance email goes to the provider's account holders. **AADB is copied on one of them only, the instant crossing to zero** (`signupNotificationRecipients`, which falls back to info@dentalace.org, so never read `AADB_ADMIN_EMAIL` directly); the weekly repeats never copy AADB (client decision 2026-12-18: with about 40 companies sitting at zero, a copy of every repeat would bury the alerts that matter), so a zero-balance provider with no account holder gets no weekly reminder. (Before 2026-12-18 the cron was the only trigger and read the unset env var: Pearl, Inc. got its first low-balance email at 11:00 UTC and was turning students away by 12:02, and 24 zero-balance companies with no account holder emailed nobody.)
- **Admins can add already-approved courses** at `/admin/companies/[id]/courses/new` (`lib/admin/course-add.ts`), for courses accredited outside the review queue. They get the legacy stub `application_data` (`source: "admin-added"`), take no credit, send no email, and are audited as `COURSE_ADDED`. The course ID is admin-entered free text, but **the `ACE-YYYY-` prefix is reserved**: `nextCourseIdNumber` string-sorts that series, so a hand-typed `ACE-2026-9` would make the next reviewer approval collide on the unique index. Unfinished forms live in **`admin_course_drafts`, admins only**. Never read that table from company-facing code. Never store an admin draft as a DRAFT `course_applications` row either, because `ensureDraft` would let the provider resume it. "Edit details" (`lib/admin/course-details.ts`) changes hours, subject, format and approval date. Hours cascade to ProTrack `ce_certificates.hours`, because course certs read hours live from the application. (First use: DA236 for Emme Sanders RDH, 2026-10-29.)
- **Providers can issue course certificates from their own website through `/api/v1`, under the same rules as our attendee page.** A credential (created and revoked under "API access" on `/admin/companies/[id]`) signs in for a one-hour token, then fetches a course's quiz, submits a student's answers and fetches certificates (`lib/api/`). The page and the API both grade, count attempts and issue through `recordCourseAttempt` (`lib/attend/course-attempt.ts`), under the company lock: **never add a second issuing path.** The company comes only from the credential, which every call loads again, so revoking works at once; never read a company from the request. **`quiz_version` must stay an HMAC**: a quiz has only 256 possible answer keys, so a plain hash would let anyone work out the answers. A repeated `attempt_id` returns the recorded outcome and never counts twice, but **a repeated failure never returns `questions`**, because the quiz may have been edited since and the row does not say which version was answered. **A TEST caller must never reach a write** (or read a real certificate): `submitCertificate` answers it before `recordCourseAttempt`, and `"test": true` is added only in `withApiCaller` (sign-in adds its own), so a new route must go through that wrapper. The email for an API certificate, resends included, carries no `/attend` link (`api_credential_id` marks the row), because that student must not be sent to our quiz page. **Every email lookup on issued certificates must use `emailIs`** (`lib/attend/email-match.ts`): Prisma sends a plain case-insensitive `equals` as ILIKE, where `_` matches any character, so `jane_doe@` also finds `janexdoe@`. Older callers that still need changing: `lib/attend/event-actions.ts`, `lib/admin/attempt-reset.ts`, `lib/admin/locked-attendees.ts`, `lib/protrack/ace-sync.ts`, and the scripts `correct-attendee-email-typos.ts`, `import-new-companies.ts` and `provision-legacy-accounts.ts` (`lib/protrack/ace-sync-core.ts` has the same flaw the other way round, finding the user by the certificate's email). **`GET /api/v1/certificates/{id}` creates a missing PDF without emailing it**, and `fix:regenerate-certs` then skips that certificate because it has a PDF (unless run with `--include-existing`), so its student is never emailed. Check a provider for legacy certificates without a PDF before giving it API access. `api_credentials` has RLS on with **no policies on purpose**, because it holds secret hashes; do not add one. The provider's guide is `docs/api/certificates-v1.md`, and the OpenAPI description is `lib/api/openapi.ts`, which draws the `/developers` page, its download and the copy on file (`docs/api/openapi-v1.json`, written by `pnpm build:api-docs`, never by hand): **a new error code, field or limit must be added to both.** `lib/api/openapi.test.ts` runs the real routes against it. **`/developers` is unlisted (noindex, no links from the site) until AADB approves the API, names no provider, and must never get a "try it" form**, because that would put an API secret in a web page and a live one could issue a real certificate. The lock and retry rules are proven by `pnpm test:integration`, which needs a local throwaway Postgres (setup in `test/integration/course-attempt.itest.ts`) and refuses any other host. (First provider: AROMS.)

### File storage
- **Supabase Storage** with two private buckets: `certificates` and `uploads`.
- **Never expose the service-role key client-side.** Client uploads use server-issued signed-upload URLs. Reads use short-lived signed download URLs.

### Stripe
- **Catalog is the single source of truth at `lib/billing/catalog.ts`** (June 2026 client pricing sheet; supersedes the earlier 10-SKU table and the SOW's 14-SKU table). Course applications are **volume-tiered by quantity** via the `app_course` SKU (`APP_COURSE_TIERS`: $99 / $95 / $90 / $85 per course); the webhook multiplies the per-unit grant by the clamped quantity and always recomputes the amount server-side. Expedited stays the fixed `app_1_exp` SKU. 7 cert bundles (50–1,500). ProTrack Pro plans live separately in `lib/billing/pro-plans.ts` ($7/mo, $67/yr).
- **Idempotency** — every webhook handler dedupes on `event.id`, persisted as `billing_transactions.stripeEventId` (unique). `INSERT ... ON CONFLICT DO NOTHING` is the idempotency check; the balance increment only runs if the insert succeeded.
- **Mock mode** — when `STRIPE_SECRET_KEY` is absent (or `STRIPE_MOCK_MODE=true`), `lib/billing/checkout-mode.ts` reports mock mode. The Buy pages route to `/dev/stripe-mock-checkout`, which POSTs to `/api/dev/mock-stripe-webhook`. Both routes call into the same `handleCheckoutCompleted` in `lib/billing/webhook-core.ts` that the real `/api/webhooks/stripe` will. When a real Stripe account lands, only env vars + the session-creation function change.
- **Local testing (real mode)** — `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.
- **Live webhook destination must be `https://www.dentalace.org/api/webhooks/stripe`** (the canonical serving domain). The apex `dentalace.org` 308-redirects to `www`, and Stripe never follows redirects, so an apex-pointed endpoint fails every delivery while checkout still succeeds (shipped broken 2026-06-30, caught 2026-07-13). When changing the endpoint, **update the URL in place** — deleting/recreating rotates the signing secret and invalidates `STRIPE_WEBHOOK_SECRET` on Vercel.
- **Stripe Connect revenue share** — AADB is the master account (payouts go to AADB's bank). **75% of every gross charge transfers to John Stamper Media's connected account**; AADB keeps 25% and absorbs Stripe processing fees. Applies to ALL platform revenue: one-time company SKUs and ProTrack Pro subscriptions. (Supersedes the SOW's CE Exchange recipient; confirmed 2026-08-05.) Implementation: `lib/billing/revshare.ts` + the real webhook route. Transfers are created only by the real webhook (never mock mode), pinned to their charge via `source_transaction`, deduped by listing `transfer_group` (session/invoice id) — deliberately **no Stripe idempotency keys** (Stripe caches error responses per key for 24h, which would wedge retries). Subscription revenue is captured via `invoice.payment_succeeded` (initial + renewals), never in the subscription-mode checkout branch (that would double-count). Requires `STRIPE_CONNECT_REVSHARE_ACCOUNT_ID` (unset = fulfill but skip + warn) and `invoice.payment_succeeded` enabled on the Dashboard webhook endpoint (update in place). **Refunds need a manual transfer reversal** in the Dashboard — there is no in-app refund flow.
- **Admin balance overrides are symmetric and self-describing.** Both balances (`applicationCredits`, `certBalance`) adjust in either direction through `lib/admin/billing-overrides.ts`, validated against the balance read **under the company row lock** and floored at zero. Every write records `ADMIN_OVERRIDE_APP_CREDITS` or `ADMIN_OVERRIDE_CERTS` so the ledger says which balance moved; bare `ADMIN_OVERRIDE` is legacy-only and must never be written again. **Each adjustment also writes a `COMPANY_BALANCE_ADJUSTED` audit row in the same transaction**, so money movement is visible in `/admin/audit` and not only on the company page. The duplication is intentional: `billing_transactions` answers "what is this company's billing history", the audit log answers "what have admins done". (Shipped one-way on the credits side: on 2026-07-29 an admin granted 155 application credits meaning to grant certificates, and neither the panel nor the ledger could undo or even identify it. 28 of 36 rows carry the ambiguous type and are deliberately **not** backfilled, because nothing in the data says which balance they touched.)

### Events (multi-session Live Event)
- **Created at `/company/events/new`** (no eligibility gate; the events list always offers "+ New Event"). Two qualifier answers — coverage (`FULL`/`SELECTIVE`) + reuse (`EVENT_ONLY`/`PER_COURSE`) — derive one of four `EventType`s via `deriveEventType` (`lib/forms/event/schemas.ts`):
  - `FULL_EVENT_QUIZ` (Opt 1): full attendance, event-level accreditation. Each session is a full course application captured inline (`sessions/[sessionAppId]/…` sub-wizard = real `CourseApplication` rows), plus a 5-question event quiz.
  - `FULL_PER_COURSE` (Opt 2): full attendance; attaches existing approved courses to the event.
  - `SELECTIVE_INLINE` (Opt 3): selective attendance, event-level accreditation. Each session is a full course application stored **inline** in `event_sessions.course_info` (JSONB) via the per-session mini-wizard (`inline-sessions/[sessionId]/{course,creator,presenters,question}`), plus one MC question in `event_sessions.question`. **No `CourseApplication` rows.** (Before July 2026 this collected an event-level application once; that was replaced by per-session full applications at the client's request. `eventData.eventApplication` + `eventStep1Schema`/`EVENT_OUTLINE_MAX` remain read-only for the two legacy approved events.)
  - `SELECTIVE_PER_COURSE` (Opt 4): selective attendance; attaches existing approved courses.
- **Billing:** event-only types (`FULL_EVENT_QUIZ`, `SELECTIVE_INLINE`) charge **one application credit per event** at submit (company-row lock), regardless of session count, via `eventCreditCost()` in `lib/forms/event/schemas.ts`; per-course types are free (their courses were already paid). `eventCreditCost` is the single source of truth, read by both `submitEvent` and the review page's quote. (Between 2026-06-30 and 2026-07-29 submit charged one credit *per session* while the qualifier screen promised "accredited as a single application"; an 8-session event was billed 8 credits for one Event ID. Never reintroduce per-session event billing.)
- **Model detection keys on data shape, not the enum:** pending `CourseApplication` session rows present ⇒ full-course; absent on a `SELECTIVE_INLINE` event ⇒ lightweight inline. `approveEvent`, the attendee flow, and both detail pages branch on this, so **never create `CourseApplication` rows for `SELECTIVE_INLINE`** (a stale row would misclassify the event).
- **Resubmit is free, and `creditChargedAt` is the only gate.** Set the first time a submission line takes its credit, stamped inside the same transaction as the decrement, and **never cleared** (not by a staff reopen, not by a company revise). Submit charges iff it is null. Only stamp when the cost is non-zero, or a free per-course event could be rejected, switched to an event-only type and resubmitted as a paid type for nothing.
- **`ensureEventDraft` must never implicitly resume a `submittedAt != null` draft.** A revision is a DRAFT whose credit is already settled; if "+ New Event" could pick it up, a provider could build an entirely different event on a paid row and submit it free. Revisions are reachable only by explicit `?eventId=`. Two implicit candidates redirect to the list rather than silently opening the wrong one.
- **Thread `?eventId=` LAST on every wizard redirect.** `lib/events/event-actions.test.ts` asserts redirect URLs with unanchored regexes that keep matching only while `eventId` is the final query parameter.
- **Two verbs for undoing a decision, and they are not interchangeable.** Staff **reopen** (`lib/reviewer/reopen-actions.ts`) means "the decision was wrong": REJECTED -> PENDING, straight back in the queue, audited as `REVIEW_REOPENED`. Company **revise** (`lib/company/resubmit-actions.ts`) means "the submission needs work": REJECTED -> DRAFT so the wizard reopens. Reopen is REJECTED-only; an APPROVED event holds a unique Event ID, a live attendee link and possibly issued certificates, so undoing an approval is a separate revoke feature, not this one.
- **Approval is a committee vote: 3 REVIEWERs, admins never vote.** A course application or event is accredited only when `REQUIRED_APPROVALS` (3, `lib/reviewer/committee-rules.ts`) distinct `staff_role = REVIEWER` users have approved it. Each Approve writes a `review_approvals` row plus a `REVIEW_APPROVAL_RECORDED` audit row (`lib/reviewer/committee.ts`), under the advisory locks and then the item's row lock, so two concurrent "third" votes cannot both accredit. Only the third vote runs the accreditation, assets and provider email. `canVote` gates approve **and** reject; ADMINs see the tally read-only. **One rejection decides** and voids the round (`voided_at`) in the same transaction, so a reopened or revised item starts at 0 of 3. **Never count voided approvals, never delete them, and any new path that puts an item back into PENDING must start from a voided round.** AADB process change, decided with the client 2026-12-16 after the AADB president reported that one approver "locks out all other approvers"; items already pending at rollout started at 0 of 3.
- **`reviseEvent` must also flip session `CourseApplication`s PENDING -> DRAFT.** `rejectEvent` never touched them, and `submitEvent`'s full-course branch only moves DRAFT rows, so a FULL_EVENT_QUIZ revise throws "A session was already submitted" without it.
- **Reviewer detail pages show the whole submission without a click.** Session applications render `open` by default (`?expand=collapsed` is the opt-out), and org/contact comes from `eventOrgFields`, which coerces field by field rather than schema-parsing so one malformed email cannot blank the section. A reviewer rejected a complete 8-session event on 2026-07-29 because neither was true.
- **Attendance codes and event surveys are per-company features, admin-toggled on `/admin/companies/[id]`** (`companies.attendance_codes_enabled`, `companies.survey_enabled`, both default off; AADB only as of 2026-10-16; every toggle writes `COMPANY_FEATURE_CHANGED`). The `CODE` session question (`{type:"CODE", question, code}`, matched by `normalizeAttendanceCode`) is **SELECTIVE_INLINE-only** and must never enter the shared `quizQuestionSchema`, so single-course `/attend/[token]` and `AccreditedCourse.quizQuestions` keep rejecting it; `strip()` must never ship `code` to the attendee. The survey lives in `events.survey` (not `eventData`): it is not accreditation content, is editable in any non-DRAFT status by the company or an admin (admin edits audited as `EVENT_SURVEY_UPDATED`), and answers are snapshotted into `issued_certificates.survey_responses` so exports survive question edits. The survey is validated after the attempt decision (a certified or locked-out attendee gets their real status) but before scoring or any row write, so a bad survey never costs an attempt; the form posts `surveyVersion()` of the survey it rendered and a mismatch asks for a reload before answers are checked. The CSV export (`lib/events/survey-export-response.ts`) loads every attempt of each attendee who answered, so a pass without answers still reports as passed. **Survey-first + No CE path (client 2026-10-17):** with an active survey the attendee link starts with the survey, then a built-in "Do you need CE credit for this event?" step (`deriveStages` in `lib/attend/event-stages.ts`; events without a survey keep the exact certificate flow). Yes continues to the certificate flow and submits the answers with it as above; No asks for name + email only and calls `submitEventSurveyOnly` (`lib/attend/event-survey-actions.ts`), which writes one `event_survey_responses` row (server-only table, RLS on with no policies, emails lowercased) and never touches certificates, cert credits, attempts or lockout. It has its OWN rate-limit bucket (same 5 per 10 min, key suffixed `:survey`, `lib/attend/event-rate-limit.ts`) so No-CE traffic never spends the certificate budget, checks approved + unexpired (no cert-balance check), stores nothing when every answer is skipped (still returns `recorded`, like the certificate path), and a stale or switched-off survey returns `SURVEY_STALE_MESSAGE`. With an active survey the page renders even when certificates are unavailable (no cert balance, or no certificate form): `ceAvailable=false` skips the CE question and goes survey -> contact; without a survey those cases still block. **A No-CE row is public and unverified, so it must never replace or fill a certificate attendee's answers:** the export reports certificate attendees from certificate rows only (passed wins, answers from their latest answered attempt) and survey-only respondents as SEPARATE "No CE requested" rows (latest per email among survey-only rows, even if that email also has an attempt); counts are distinct cert-respondent emails plus distinct survey-only emails (`normalizeEmailKey` in `lib/events/survey-export.ts`).
- An event holds its sessions via `event_sessions` and carries an `attendee_link_token` for the combined certificate at `/attend/event/[token]`. The combined-certificate PDF renderer lives at `lib/pdf/event-certificate.ts`; the public attendee form only ever exposes each session's step1 slice (objectives/outline/format), never creator/presenter data or answers.

### UI
- **ShadCN + Tailwind, always heavily customized.** Default ShadCN look is never shipped. Theme matches the navy/gold AADB brand from the prototypes.
- Mobile-first for any page an attendee will see (the public attendee form at `/attend/[token]` is the most critical).
- **Tailwind v4** — design tokens live in `app/globals.css` inside `@theme inline { … }`. ShadCN-compatible aliases (`--color-primary`, etc.) are already set, so any `npx shadcn add <component>` works without overwriting the AADB theme. **Don't run `shadcn init`** — it would clobber globals.css. Just `shadcn add` individual components when needed.
- The `cn()` helper lives at `lib/utils.ts` (clsx + tailwind-merge).

### Code quality
- **TypeScript strict mode.** `npx tsc --noEmit` must be clean before any commit.
- **Zod validation** on every API route boundary and every server action that accepts client input.
- **Error boundaries + loading skeletons** for every server-component tree the user sees.
- **Rate limiting** on the attendee form, login, and application submission.

### Email
- Sending domain is `dentalace.org`. SPF + DKIM + DMARC must be live before Week 5 (when certificate emails start firing).
- All emails sent server-side via Resend; from address `noreply@dentalace.org`.
- React Email templates in `emails/`.

---

## Commands

**Package manager: pnpm** (pinned via `packageManager` in `package.json`). Don't `npm install` — the `package-lock.json` is intentionally absent and only `pnpm-lock.yaml` is committed.

```bash
# Dev
pnpm dev                                                             # localhost:3000 (Turbopack)
pnpm build                                                           # production build (must be clean before deploys)
pnpm typecheck                                                       # tsc --noEmit (must be clean before commits)
pnpm lint                                                            # eslint

# Prisma
pnpm exec prisma migrate dev --name <name>                           # add + apply a migration in dev
pnpm exec prisma migrate deploy                                      # apply migrations in CI/prod
pnpm exec prisma studio                                              # browse the DB locally
pnpm exec prisma generate                                            # regenerate the client after schema changes

# Raw-SQL RLS migrations
# Apply files under sql-migrations/ via the Supabase MCP apply_migration tool.
# These are NOT in prisma/migrations because Prisma doesn't manage RLS.

# Stripe (local webhook forwarding)
stripe listen --forward-to localhost:3000/api/webhooks/stripe

# Seed dev users (idempotent)
pnpm seed

# Rewrite docs/api/openapi-v1.json after changing lib/api/openapi.ts
pnpm build:api-docs
```

---

## Dev Test Credentials

Seeded by `pnpm seed` against the live Supabase project. Every account signs in at `/login` and lands on the `/home` hub. **Dev-only. Rotate the admin password before any client demo and before transferring the repo.**

| Account | Email | Password | Entitlement |
|---------|-------|----------|-------------|
| Admin | `jay@wilburncreative.com` | `ChangeMeNow!2026` | `staff_role = ADMIN` (all areas) |
| Admin | `john@dentalace.org` | `test1234` | `staff_role = ADMIN` (all areas) |
| Reviewer | `reviewer@dentalace.org` | `test1234` | `staff_role = REVIEWER` |
| DentalACE | `customer@dentalace.org` | `test1234` | `company_id` → Texas Dental Association |
| ProTrack | `sarah.mitchell@example.com` | `test1234` | `protrack_tier = FREE` |
| Verify | `board@dentalace.org` | `test1234` | `verify_access = true`, `board_id` → Texas |

The DentalACE seed is linked to **Texas Dental Association** (the test company), whose balance the mock-Stripe flow grants and whose applications populate the reviewer queue.

The ProTrack seed (Sarah Mitchell, RDH, TX, license TX-RDH-91043) ships with six CE certificates on a Free plan, tracked against the provisional Texas RDH requirements. Provisional state requirements (TX/CA/FL) are seeded by `pnpm seed`; replace them with John's authoritative 50-state file when it lands.

The Verify seed is created by `pnpm seed:verify` (separate from `pnpm seed`). It upserts the Texas Board row + the board admin user, then creates ~100 in-state licensees with mixed CE compliance for the audit demo. Set `VERIFY_SEED_COUNT=500` in env to ship the larger sample.

If the admin password is rotated in Supabase Auth, update this table.

---

## Working Style

- **Fresh Claude Code session at every phase boundary.** Don't carry Phase 1 context into Phase 2.
- **Always load this file at the start of a session.**
- **When Claude Code makes a mistake**, add a RULE in the "Architecture Rules" section above. Don't just fix the code — fix the floor.
- **No premature work:**
  - Don't create Phase 2 or Phase 3 tables in Phase 1.
  - Don't seed the 50-state CE requirements until John provides the authoritative requirements file (Phase 2).
  - Don't import the legacy ~3K ACE-attendee records until the cleaned CSV is delivered (Phase 2).
  - Don't convert the ProTrack or Verify HTML prototypes until their phases start.
- **Scope creep goes to v1.1**, not into the current phase.

---

## File Layout

```
/                                       # project root
├── app/                                # Next.js App Router
│   ├── login/page.tsx                  # ← Week 2 — unified sign-in for all roles
│   ├── company/...                     # CUSTOMER portal (← Week 2)
│   ├── reviewer/...                    # REVIEWER portal (← Week 2)
│   ├── admin/...                       # ADMIN portal (← Week 2)
│   ├── attend/[token]/page.tsx         # public attendee form (← Weeks 5-6)
│   ├── api/
│   │   ├── webhooks/stripe/route.ts    # ← Weeks 3-4
│   │   └── ...
│   ├── globals.css                     # ✅ AADB theme tokens + ShadCN aliases
│   ├── layout.tsx                      # ✅ Cormorant + DM Sans + JetBrains Mono
│   └── page.tsx                        # 🟡 Phase 0 brand-verification page (temp)
├── components/                         # ← added when first ShadCN component lands
├── emails/                             # React Email templates (← Weeks 5-6)
├── lib/
│   ├── supabase/
│   │   ├── server.ts                   # ✅ SSR client (server components, actions, routes)
│   │   ├── client.ts                   # ✅ Browser client
│   │   └── service-role.ts             # ✅ Server-only; bypasses RLS
│   ├── prisma.ts                       # ← add when first DB call is needed
│   ├── stripe.ts                       # ← Weeks 3-4
│   ├── resend.ts                       # ← Weeks 5-6
│   └── utils.ts                        # ✅ cn() helper (clsx + tailwind-merge)
├── prisma/
│   ├── schema.prisma                   # ✅ 6 Phase 1 tables
│   └── migrations/                     # ← created on first `prisma migrate dev`
├── sql-migrations/                     # raw-SQL migrations (RLS, triggers)
│   └── 0002_phase1_rls_policies.sql    # ✅ Phase 1 RLS policies (apply via MCP)
├── logic/                              # SOW + prototypes (gitignored — local reference only)
├── .mcp.json                           # ✅ project-scoped Supabase MCP
├── .env.example                        # ✅ committed env contract
├── .env.local                          # gitignored, populated locally
├── AGENTS.md                           # Next 16 "this isn't the Next you know" notice (from scaffold)
├── PRD.md                              # ✅ suite-level PRD
├── PRD-phase-1-dental-ace.md           # ✅ Phase 1 detail
└── CLAUDE.md                           # ✅ this file
```

---

## Key Pointers

- **Single source of truth (scope, schema, pricing):** [`logic/aadb-master-sow-v1.1.html`](./logic/aadb-master-sow-v1.1.html) — 794 lines of contract-spec. (Gitignored; only present on the dev machine.)
- **Platform framing:** [`PRD.md`](./PRD.md)
- **Phase 1 detail:** [`PRD-phase-1-dental-ace.md`](./PRD-phase-1-dental-ace.md)
- **Next 16 scaffold notes:** [`AGENTS.md`](./AGENTS.md)
- **Prototypes** (open only when their product's phase starts; gitignored, local only):
  - ACE landing page: `logic/dentalace-landing-page.html`
  - ACE landing handoff: `logic/dentalace-landing-page-handoff.md`
  - Track demo: `logic/dental-track-demo.html`
  - Audit demo: `logic/dental-audit-demo.html`

---

## GitHub

- Repo: **`github.com/jaywilburn/dental-ace`** (private).
- Branch protection on `main`: PR required before merge (enable once a collaborator is added).
- Will transfer to the client's GitHub at launch.

---

## Agent skills

### Issue tracker

Client requests are pasted into the session and persisted as local markdown under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary — the five canonical labels used as-is. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
