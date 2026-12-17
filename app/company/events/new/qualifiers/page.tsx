import { redirect } from "next/navigation";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { FormErrorBanner, FormNav } from "@/components/application-form/form-controls";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { Choice, ChoiceGrid } from "@/components/ui/input";
import { requireDentalAce } from "@/lib/auth/session";
import { ensureEventDraft, getEventDraft, saveQualifiers } from "@/lib/events/event-actions";

/*
  Event wizard, Step 2: the two qualifier questions. Their combination picks one
  of four event types and routes the next step (quiz / inline sessions / attach
  courses). See lib/forms/event/schemas.ts deriveEventType. Controls are
  components/ui (app/forms.css).
*/
export default async function EventQualifiersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; detail?: string; eventId?: string }>;
}) {
  await requireDentalAce();
  const { error, detail, eventId: eventIdParam } = await searchParams;
  const idQ = eventIdParam ? `?eventId=${eventIdParam}` : "";
  const eventId = await ensureEventDraft(eventIdParam);
  const draft = await getEventDraft(eventId);
  if (!draft?.name) redirect("/company/events/new");
  const coverage = draft?.data.coverage;
  const reuse = draft?.data.reuse;

  return (
    <>
      <PageHeader title="New Event" subtitle="Step 2 of 4: Event Type" />
      {error === "validation" ? <FormErrorBanner detail={detail} /> : null}
      <form action={saveQualifiers} className="space-y-5">
        <input type="hidden" name="eventId" value={eventId} />

        <section className="rounded-[4px] border border-[var(--f-border)] bg-white p-5">
          <FieldSet aria-describedby="coverage-hint">
            <FieldLegend>Attendance</FieldLegend>
            <FieldDescription id="coverage-hint" className="mb-2">
              Will every attendee attend all sessions (and receive the full CE for
              the event), or will attendees choose which sessions they attend (and
              receive hours only for those)?
            </FieldDescription>
            <ChoiceGrid>
              <Choice
                name="coverage"
                value="FULL"
                defaultChecked={coverage !== "SELECTIVE"}
                description="One certificate covering the full event hours."
              >
                Everyone attends every session.
              </Choice>
              <Choice
                name="coverage"
                value="SELECTIVE"
                defaultChecked={coverage === "SELECTIVE"}
                description="The certificate reflects only the sessions they attended."
              >
                Attendees select individual sessions.
              </Choice>
            </ChoiceGrid>
          </FieldSet>
        </section>

        <section className="rounded-[4px] border border-[var(--f-border)] bg-white p-5">
          <FieldSet aria-describedby="reuse-hint">
            <FieldLegend>Post-event reuse</FieldLegend>
            <FieldDescription id="reuse-hint" className="mb-2">
              Will you offer any of these sessions as separate courses after the
              event, or is this the only time they will be offered?
            </FieldDescription>
            <ChoiceGrid>
              <Choice
                name="reuse"
                value="EVENT_ONLY"
                defaultChecked={reuse !== "PER_COURSE"}
                description="The event is accredited as a single application (you list the sessions inside it) and uses one application credit."
              >
                Only this time.
              </Choice>
              <Choice
                name="reuse"
                value="PER_COURSE"
                defaultChecked={reuse === "PER_COURSE"}
                description="Each session is accredited as its own course and attached to the event, so the event itself uses no credits."
              >
                Reoffered individually later.
              </Choice>
            </ChoiceGrid>
          </FieldSet>
        </section>

        <FormNav back={{ href: `/company/events/new${idQ}`, label: "Back" }} nextLabel="Next" />
      </form>
    </>
  );
}
