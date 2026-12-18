import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { EntitlementBadges } from "@/components/admin/entitlement-badges";
import { ConfirmSuspendUser } from "@/components/admin/confirm-suspend-user";
import { ConfirmDeleteUser } from "@/components/admin/confirm-delete-user";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { evaluateDeletable } from "@/lib/admin/deletion-rules";
import { gatherDeletionFacts } from "@/lib/admin/deletion";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import {
  updateProfile,
  setStaffRole,
  linkCompany,
  unlinkCompany,
  setProtrackTier,
  setVerifyAccess,
  unsuspendAccount,
  markEmailVerified,
  resendVerification,
  sendSetPasswordLink,
} from "@/lib/admin/users";

const OK_MESSAGES: Record<string, string> = {
  profile: "Profile updated.",
  role: "Staff role updated.",
  company: "DentalACE access updated.",
  protrack: "ProTrack tier updated.",
  verify: "Verify access updated.",
  suspended: "Account suspended.",
  unsuspended: "Account reinstated.",
  verified: "Email marked verified.",
  resent: "Verification email sent.",
  setpw: "Set-password link sent.",
};

function fmtDate(d: Date | null, empty = "Not set"): string {
  if (!d) return empty;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const admin = await requireStaff("ADMIN");
  const { id } = await params;
  const { ok, error } = await searchParams;

  // The id is a UUID column; a malformed one (a typo, a truncated link) makes
  // Prisma throw instead of reaching notFound(). Send it to the 404 instead.
  if (!z.guid().safeParse(id).success) notFound();

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true, email: true, firstName: true, lastName: true,
      staffRole: true, companyId: true, protrackTier: true, proExpiresAt: true,
      verifyAccess: true, boardId: true, emailVerifiedAt: true, disabledAt: true,
      createdAt: true, lastLogin: true,
      company: { select: { id: true, name: true } },
      board: { select: { id: true, state: true, name: true } },
      subscription: { select: { status: true, currentPeriodEnd: true } },
      _count: {
        select: {
          licenses: true, certificates: true, reviewedApplications: true,
          initiatedAuditBatches: true, sentNotices: true,
        },
      },
    },
  });
  if (!user) notFound();

  const [companies, boards] = await Promise.all([
    prisma.company.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.board.findMany({ orderBy: { state: "asc" }, select: { id: true, state: true, name: true } }),
  ]);

  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  const proExpiresValue = user.proExpiresAt ? user.proExpiresAt.toISOString().slice(0, 10) : "";

  // Ownership summary for the suspend dialog (reassign-first reminder).
  const owned: string[] = [];
  if (user._count.reviewedApplications) owned.push(`${user._count.reviewedApplications} reviewed application(s)`);
  if (user._count.initiatedAuditBatches) owned.push(`${user._count.initiatedAuditBatches} audit batch(es)`);
  if (user._count.sentNotices) owned.push(`${user._count.sentNotices} sent notice(s)`);
  const ownershipSummary = owned.join(", ");

  // Danger-zone eligibility: same rule the deleteAccount action enforces.
  const deletion = evaluateDeletable(await gatherDeletionFacts(user.id, admin.id));

  return (
    <div className="page-wide">
      <PageHeader
        title={fullName}
        subtitle={user.email}
        action={
          <Link href="/admin/users" className="btn">
            All users
          </Link>
        }
      />

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 18 }}>
        <EntitlementBadges user={user} />
        {user.disabledAt ? (
          <span className="tag tag-critical">Suspended {fmtDate(user.disabledAt)}</span>
        ) : null}
      </div>

      {ok ? (
        <p className="banner banner-ok" role="status">
          {OK_MESSAGES[ok] ?? "Done."}
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="detail-stack">
        {user.disabledAt ? (
          <div
            className="banner banner-error"
            role="status"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}
          >
            <span>This account is suspended and cannot sign in.</span>
            <form action={unsuspendAccount}>
              <input type="hidden" name="userId" value={user.id} />
              <Button type="submit" size="sm">
                Reinstate
              </Button>
            </form>
          </div>
        ) : null}

        <div className="two-col">
          {/* Profile */}
          <section className="panel" aria-labelledby="profile-heading">
            <h2 className="panel-heading" id="profile-heading">Profile</h2>
            <form action={updateProfile}>
              <input type="hidden" name="userId" value={user.id} />
              <FieldGroup>
                <FieldRow>
                  <Field>
                    <FieldLabel htmlFor="firstName" required>
                      First name
                    </FieldLabel>
                    <Input id="firstName" name="firstName" defaultValue={user.firstName ?? ""} required />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="lastName" required>
                      Last name
                    </FieldLabel>
                    <Input id="lastName" name="lastName" defaultValue={user.lastName ?? ""} required />
                  </Field>
                </FieldRow>
                <Field>
                  <FieldLabel htmlFor="email" required>
                    Email (login)
                  </FieldLabel>
                  <Input id="email" name="email" type="email" defaultValue={user.email} required />
                </Field>
                <FormActions divider={false}>
                  <Button type="submit">Save profile</Button>
                </FormActions>
              </FieldGroup>
            </form>
          </section>

          {/* Account actions */}
          <section className="panel" aria-labelledby="actions-heading" style={{ marginTop: 0 }}>
            <h2 className="panel-heading" id="actions-heading">Account actions</h2>
            <div className="stack">
              <div>
                {user.emailVerifiedAt ? (
                  <span className="tag tag-medium">Email verified {fmtDate(user.emailVerifiedAt)}</span>
                ) : (
                  <span className="tag tag-high">Email not verified</span>
                )}
              </div>
              <div className="row-actions">
                {!user.emailVerifiedAt ? (
                  <>
                    <form action={markEmailVerified}>
                      <input type="hidden" name="userId" value={user.id} />
                      <Button type="submit" variant="secondary" size="sm">
                        Mark email verified
                      </Button>
                    </form>
                    <form action={resendVerification}>
                      <input type="hidden" name="userId" value={user.id} />
                      <Button type="submit" variant="secondary" size="sm">
                        Resend verification
                      </Button>
                    </form>
                  </>
                ) : null}
                <form action={sendSetPasswordLink}>
                  <input type="hidden" name="userId" value={user.id} />
                  <Button type="submit" variant="secondary" size="sm">
                    Send set-password link
                  </Button>
                </form>
                {!user.disabledAt ? (
                  <ConfirmSuspendUser userId={user.id} email={user.email} ownershipSummary={ownershipSummary} />
                ) : null}
              </div>
            </div>
          </section>
        </div>

        {/* Entitlements */}
        <section className="panel" aria-labelledby="entitlements-heading">
          <h2 className="panel-heading" id="entitlements-heading">Entitlements (visibility)</h2>
          <p className="field-hint" style={{ marginTop: -8, marginBottom: 16, maxWidth: "62ch" }}>
            These control which features the account sees on its home hub. Access changes apply on the user&apos;s
            next sign-in.
          </p>
          <div className="two-col">
            {/* Staff role */}
            <form action={setStaffRole} className="inset" style={{ marginTop: 0 }}>
              <input type="hidden" name="userId" value={user.id} />
              <FieldGroup>
                <p className="row-title">Staff role</p>
                <Field>
                  <FieldLabel htmlFor="staffRole">Role</FieldLabel>
                  <SelectField
                    id="staffRole"
                    name="staffRole"
                    defaultValue={user.staffRole}
                    aria-describedby="staffRole-hint"
                    options={[
                      { value: "NONE", label: "None (no staff access)" },
                      { value: "REVIEWER", label: "Reviewer" },
                      { value: "ADMIN", label: "Admin" },
                    ]}
                  />
                  <FieldDescription id="staffRole-hint">
                    Admin unlocks /admin + /reviewer. Reviewer unlocks /reviewer.
                  </FieldDescription>
                </Field>
                <FormActions divider={false}>
                  <Button type="submit">Save role</Button>
                </FormActions>
              </FieldGroup>
            </form>

            {/* DentalACE company */}
            <div className="inset" style={{ marginTop: 0 }}>
              <p className="row-title">DentalACE company</p>
              {user.company ? (
                <form action={unlinkCompany} className="row-main">
                  <input type="hidden" name="userId" value={user.id} />
                  <p className="row-meta">
                    Linked to <strong className="cell-strong">{user.company.name}</strong>
                  </p>
                  <Button type="submit" variant="secondary" size="sm">
                    Unlink
                  </Button>
                </form>
              ) : (
                <form action={linkCompany}>
                  <input type="hidden" name="userId" value={user.id} />
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="link-companyId" required>
                        Company
                      </FieldLabel>
                      <SelectField
                        id="link-companyId"
                        name="companyId"
                        required
                        defaultValue=""
                        placeholder="Select a company…"
                        options={companies.map((c) => ({ value: c.id, label: c.name }))}
                      />
                    </Field>
                    <FormActions divider={false}>
                      <Button type="submit">Link company</Button>
                    </FormActions>
                  </FieldGroup>
                </form>
              )}
              <FieldDescription>The company holds prepaid credits and billing.</FieldDescription>
            </div>

            {/* ProTrack */}
            <form action={setProtrackTier} className="inset" style={{ marginTop: 0 }}>
              <input type="hidden" name="userId" value={user.id} />
              <FieldGroup>
                <p className="row-title">ProTrack tier</p>
                <FieldRow>
                  <Field>
                    <FieldLabel htmlFor="protrackTier">Tier</FieldLabel>
                    <SelectField
                      id="protrackTier"
                      name="protrackTier"
                      defaultValue={user.protrackTier}
                      options={[
                        { value: "FREE", label: "Free" },
                        { value: "PRO", label: "Pro" },
                      ]}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="proExpiresAt">Pro expires</FieldLabel>
                    <Input id="proExpiresAt" type="date" name="proExpiresAt" defaultValue={proExpiresValue} />
                  </Field>
                </FieldRow>
                <FieldDescription>
                  Manual grant for comps/support. It does not create a Stripe subscription, the two can diverge.
                  {user.subscription ? ` Stripe: ${user.subscription.status}.` : ""}
                </FieldDescription>
                <FormActions divider={false}>
                  <Button type="submit">Save ProTrack</Button>
                </FormActions>
              </FieldGroup>
            </form>

            {/* Verify */}
            <form action={setVerifyAccess} className="inset" style={{ marginTop: 0 }}>
              <input type="hidden" name="userId" value={user.id} />
              <FieldGroup>
                <p className="row-title">Verify access</p>
                <FieldRow>
                  <Field>
                    <FieldLabel htmlFor="verifyAccess">Access</FieldLabel>
                    <SelectField
                      id="verifyAccess"
                      name="verifyAccess"
                      defaultValue={user.verifyAccess ? "true" : "false"}
                      options={[
                        { value: "false", label: "No access" },
                        { value: "true", label: "Granted" },
                      ]}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="boardId">State board</FieldLabel>
                    <SelectField
                      id="boardId"
                      name="boardId"
                      defaultValue={user.boardId ?? ""}
                      options={[
                        { value: "", label: "No board" },
                        ...boards.map((b) => ({ value: b.id, label: `${b.state}: ${b.name}` })),
                      ]}
                    />
                  </Field>
                </FieldRow>
                <FieldDescription>Grants the /board portal for a state board.</FieldDescription>
                <FormActions divider={false}>
                  <Button type="submit">Save Verify</Button>
                </FormActions>
              </FieldGroup>
            </form>
          </div>
        </section>

        {/* Ownership & activity */}
        <section className="panel" aria-labelledby="activity-heading">
          <h2 className="panel-heading" id="activity-heading">Ownership &amp; activity</h2>
          <dl className="fact-grid">
            <Fact label="DentalACE company" value={user.company?.name ?? "None"} />
            <Fact label="Verify board" value={user.board ? `${user.board.state}: ${user.board.name}` : "None"} />
            <Fact label="ProTrack licenses" value={String(user._count.licenses)} />
            <Fact label="CE certificates" value={String(user._count.certificates)} />
            <Fact label="Reviewed applications" value={String(user._count.reviewedApplications)} />
            <Fact label="Initiated audit batches" value={String(user._count.initiatedAuditBatches)} />
            <Fact label="Sent notices" value={String(user._count.sentNotices)} />
            <Fact label="Last login" value={fmtDate(user.lastLogin, "Never")} />
            <Fact label="Created" value={fmtDate(user.createdAt)} />
            <Fact label="Email verified" value={fmtDate(user.emailVerifiedAt, "Not verified")} />
            <Fact label="Suspended" value={fmtDate(user.disabledAt, "No")} />
          </dl>
        </section>

        {/* Danger zone */}
        <section className="panel" aria-labelledby="danger-heading">
          <h2 className="panel-heading" id="danger-heading">Danger zone</h2>
          <div className="inset inset-critical" style={{ marginTop: 0 }}>
            <p className="row-title">Delete account</p>
            <p className="field-hint" style={{ maxWidth: "62ch" }}>
              Permanently delete this account and free its email for re-signup. Use this to reset test accounts.
              Accounts with real records are protected, suspend those instead.
            </p>
            {deletion.deletable ? (
              <div>
                <ConfirmDeleteUser userId={user.id} email={user.email} />
              </div>
            ) : (
              <div className="row-actions">
                <Button variant="critical" size="sm" disabled>
                  Delete account
                </Button>
                <span className="row-meta">{deletion.reason}</span>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
