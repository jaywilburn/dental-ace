import Link from "next/link";
import { redirect } from "next/navigation";
import { DeficiencyStatus, NoticeType } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { sendNotices } from "@/lib/board/notices/send";
import { licenseTypeShort } from "@/lib/protrack/reference";
import { parseStoredSettings } from "@/lib/board/settings/schema";
import { Button, ButtonLink, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldRow } from "@/components/ui/field";
import { Checkbox, Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

/*
  /board/notices/send: deficiency notice composer for one audit (?batch=<id>).

  Loads every PENDING deficiency in that audit with no INITIAL notice yet,
  lets the board confirm recipients and the response deadline, then posts to
  the sendNotices server action (lib/board/notices/send.ts). Field names are
  unchanged. The 30-day follow-up and 7-day final warning go out
  automatically; the type picker allows a manual catch-up send.
*/

function defaultDeadline(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function NoticesComposerPage({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string; error?: string }>;
}) {
  const { board } = await requireBoard();
  const { batch: batchId, error } = await searchParams;

  // The composer always works on one audit; without one, pick an audit first.
  if (!batchId) redirect("/board/notices");

  const batch = await prisma.auditBatch.findFirst({
    where: { id: batchId, boardId: board.id },
    select: { id: true, batchCode: true, name: true },
  });
  if (!batch) redirect("/board/notices");

  const deficiencies = await prisma.deficiency.findMany({
    where: {
      batchId: batch.id,
      status: DeficiencyStatus.PENDING,
      notices: { none: { noticeType: NoticeType.INITIAL } },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      missingHours: true,
      userLicense: {
        select: {
          licenseNumber: true,
          licenseType: true,
          user: { select: { email: true, firstName: true, lastName: true } },
        },
      },
    },
  });
  const responseDays = parseStoredSettings(board.settings).deficiencyResponseDays;

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Send deficiency notices"
        subtitle={
          <span className="record-meta" style={{ marginTop: 0 }}>
            <span className="mono">{batch.batchCode}</span>
            <span>{batch.name}</span>
          </span>
        }
      />

      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      {deficiencies.length === 0 ? (
        <section className="panel">
          <p className="empty-state">
            <strong>Everyone in this audit has been notified.</strong> Every pending deficiency already has its
            initial notice. Follow-ups and final warnings go out automatically.{" "}
            <Link href={`/board/audits/${batch.id}`} className="text-link">
              Back to the audit
            </Link>
          </p>
        </section>
      ) : (
        <form action={sendNotices}>
          <input type="hidden" name="batchId" value={batch.id} />

          <section className="panel" aria-labelledby="notice-settings-heading">
            <h2 className="panel-heading" id="notice-settings-heading">Notice</h2>
            <FieldRow>
              <Field>
                <FieldLabel htmlFor="notice-noticeType">Notice type</FieldLabel>
                <SelectField
                  id="notice-noticeType"
                  name="noticeType"
                  defaultValue="INITIAL"
                  aria-describedby="notice-noticeType-hint"
                  options={[
                    { value: "INITIAL", label: "Initial notice" },
                    { value: "FOLLOWUP_30D", label: "30-day follow-up" },
                    { value: "FINAL_7D", label: "7-day final warning" },
                  ]}
                />
                <FieldDescription id="notice-noticeType-hint">
                  Follow-ups and final warnings are sent automatically. Choose one here only to catch up by hand.
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="notice-deadlineAt">Response deadline</FieldLabel>
                <Input
                  id="notice-deadlineAt"
                  type="date"
                  name="deadlineAt"
                  defaultValue={defaultDeadline(responseDays)}
                  aria-describedby="notice-deadlineAt-hint"
                />
                <FieldDescription id="notice-deadlineAt-hint">
                  Set by the initial notice ({responseDays} days by default). Follow-ups keep the original deadline.
                </FieldDescription>
              </Field>
            </FieldRow>
          </section>

          <section className="panel" aria-labelledby="recipients-heading" style={{ padding: 0, overflow: "hidden" }}>
            <div className="panel-heading-row" style={{ padding: "18px 24px 0" }}>
              <h2 className="panel-heading" id="recipients-heading">
                Recipients ({deficiencies.length})
              </h2>
              <span className="field-hint">All are selected. Untick anyone who should not get a notice now.</span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>
                      <span className="sr-only">Include</span>
                    </th>
                    <th>License</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Type</th>
                    <th className="num">Missing hours</th>
                  </tr>
                </thead>
                <tbody>
                  {deficiencies.map((d) => {
                    const u = d.userLicense.user;
                    const name = u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.email;
                    return (
                      <tr key={d.id}>
                        <td>
                          <Checkbox
                            name="deficiencyIds"
                            value={d.id}
                            defaultChecked
                            aria-label={`Send a notice to ${name}`}
                          />
                        </td>
                        <td className="batch-code">{d.userLicense.licenseNumber}</td>
                        <td className="company-name">{name}</td>
                        <td>{u.email}</td>
                        <td>{licenseTypeShort(d.userLicense.licenseType)}</td>
                        <td className="num">{Number(d.missingHours).toFixed(1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <FormActions align="between">
            <ButtonLink href={`/board/audits/${batch.id}`}>Cancel</ButtonLink>
            <Button type="submit">Send notices</Button>
          </FormActions>
        </form>
      )}
    </div>
  );
}
