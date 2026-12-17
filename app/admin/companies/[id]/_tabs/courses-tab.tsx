import Link from "next/link";
import { renameCourse } from "@/lib/admin/course-rename";
import { retireCourse } from "@/lib/admin/course-retire";
import { updateCourseDetails } from "@/lib/admin/course-details";
import { draftLabel, isoFromDate, parseDraftValues, todayIso } from "@/lib/admin/course-add-rules";
import { CATEGORIES, COURSE_FORMATS } from "@/lib/forms/application/schemas";
import { RETIRE_REASON_MAX } from "@/lib/admin/course-retire-rules";
import { memberDisplayName } from "@/lib/admin/company-members";
import { quizEditorPath } from "@/lib/admin/course-quiz-status";
import type { CompanyRecord } from "@/lib/admin/company-record";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";

/*
  Courses: every standalone course with its quiz status, plus Rename, Edit
  details and Retire. The forms and their server actions are unchanged from
  the single-page version; only the layout moved. They still open with native
  <details> (this is a server component), and an open one takes the full row.
  Fields use components/ui (app/forms.css) inside the console insets.
*/

function fmt(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function CoursesTab({ record }: { record: CompanyRecord }) {
  const { company, courses, needsQuiz } = record;
  const today = todayIso();

  return (
    <section className="panel" aria-labelledby="courses-heading" id="courses">
      <div className="panel-heading-row">
        <h2 className="panel-heading" id="courses-heading">Courses</h2>
        <Link href={`/admin/companies/${company.id}/courses/new`} className="btn btn-primary">
          Add approved course
        </Link>
      </div>
      <p className="field-hint" style={{ marginTop: -8, marginBottom: 12 }}>
        Attendees can only claim a certificate for a course that has a 5-question certificate quiz.
      </p>

      {needsQuiz > 0 ? (
        <div className="banner banner-warn">
          <strong>
            {needsQuiz} active course{needsQuiz === 1 ? " needs" : "s need"} a certificate quiz.
          </strong>{" "}
          Until a quiz is added, the attendee link and QR code show &ldquo;not configured for certificates.&rdquo; Use
          Add quiz to enter the provider&apos;s 5 questions. The link works as soon as the quiz is saved.
        </div>
      ) : null}

      {company.adminCourseDrafts.length > 0 ? (
        <div className="inset" style={{ marginTop: 0, marginBottom: 18 }}>
          <p className="row-title">
            {company.adminCourseDrafts.length} course draft{company.adminCourseDrafts.length === 1 ? "" : "s"}{" "}
            <span className="row-meta">(only admins can see these)</span>
          </p>
          <ul className="row-list">
            {company.adminCourseDrafts.map((d) => (
              <li key={d.id} className="row-item">
                <div className="row-main">
                  <div style={{ minWidth: 0 }}>
                    <p className="row-title">{draftLabel(parseDraftValues(d.values))}</p>
                    <p className="row-meta">
                      Saved {fmt(d.updatedAt)} by {memberDisplayName(d.updatedBy)}
                    </p>
                  </div>
                  <Link href={`/admin/companies/${company.id}/courses/new?draft=${d.id}`} className="btn">
                    Continue draft
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {courses.length === 0 ? (
        <p className="empty-state">No accredited courses yet.</p>
      ) : (
        <ul className="row-list">
          {courses.map((c) => (
            <li key={c.id} className="row-item">
              <div className="row-main">
                <div style={{ minWidth: 0, flex: "1 1 320px" }}>
                  <p className="row-title">{c.application.courseTitle ?? "Untitled course"}</p>
                  <p className="row-meta">
                    <span className="mono">{c.courseIdNumber}</span>
                    {` · ${c.expired ? "Expired" : "Expires"} ${fmt(c.expiresAt)}`}
                    {` · ${c.certsIssuedCount} certificate${c.certsIssuedCount === 1 ? "" : "s"} issued`}
                  </p>
                </div>
                <div className="row-actions">
                  {c.retiredAt ? (
                    <span className="tag">Retired {fmt(c.retiredAt)}</span>
                  ) : (
                    <>
                      <span className={c.hasQuiz ? "tag tag-medium" : "tag tag-high"}>
                        {c.hasQuiz ? "Quiz ready" : "No quiz"}
                      </span>
                      <Link href={quizEditorPath(c.id)} className={c.hasQuiz ? "btn" : "btn btn-primary"}>
                        {c.hasQuiz ? "Edit quiz" : "Add quiz"}
                      </Link>
                    </>
                  )}
                </div>
              </div>

              {/* Retired courses are read-only here: no rename, quiz or retire. */}
              {c.retired ? null : (
                <div className="row-actions" style={{ marginTop: 10, alignItems: "flex-start" }}>
                  <details className="group open:basis-full">
                    <summary className="btn">
                      <span className="group-open:hidden">Rename</span>
                      <span className="hidden group-open:inline">Cancel rename</span>
                    </summary>
                    <form action={renameCourse} className="inset">
                      <input type="hidden" name="courseId" value={c.id} />
                      <FieldGroup>
                        <Field>
                          <FieldLabel htmlFor={`rename-${c.id}-title`} required>
                            New title
                          </FieldLabel>
                          <Input
                            id={`rename-${c.id}-title`}
                            type="text"
                            name="title"
                            defaultValue={c.application.courseTitle ?? ""}
                            required
                            minLength={3}
                            maxLength={200}
                            aria-describedby={`rename-${c.id}-title-hint`}
                          />
                          <FieldDescription id={`rename-${c.id}-title-hint`}>
                            Updates the title everywhere it appears, including the approval letter and ProTrack
                            records synced from this course. Certificates already downloaded are not reissued. The
                            change is recorded in the audit log.
                          </FieldDescription>
                        </Field>
                        <FormActions divider={false}>
                          <Button type="submit" size="sm">
                            Save title
                          </Button>
                        </FormActions>
                      </FieldGroup>
                    </form>
                  </details>

                  <details className="group open:basis-full">
                    <summary className="btn">
                      <span className="group-open:hidden">Edit details</span>
                      <span className="hidden group-open:inline">Cancel edit</span>
                    </summary>
                    <form action={updateCourseDetails} className="inset">
                      <input type="hidden" name="courseId" value={c.id} />
                      <FieldGroup>
                        <FieldRow>
                          <Field>
                            <FieldLabel htmlFor={`details-${c.id}-ceHours`} required>
                              CE hours
                            </FieldLabel>
                            <Input
                              id={`details-${c.id}-ceHours`}
                              type="number"
                              name="ceHours"
                              inputMode="decimal"
                              min={0.5}
                              max={40}
                              step={0.01}
                              defaultValue={c.application.ceHours === null ? "" : Number(c.application.ceHours)}
                              required
                              className="tabular-nums"
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`details-${c.id}-approvedOn`} required>
                              Approval date
                            </FieldLabel>
                            <Input
                              id={`details-${c.id}-approvedOn`}
                              type="date"
                              name="approvedOn"
                              // A reviewer approval in the US evening is already
                              // tomorrow in UTC; never let max block an unchanged date.
                              max={isoFromDate(c.approvedAt) > today ? isoFromDate(c.approvedAt) : today}
                              defaultValue={isoFromDate(c.approvedAt)}
                              required
                            />
                          </Field>
                        </FieldRow>
                        <FieldRow>
                          <Field>
                            <FieldLabel htmlFor={`details-${c.id}-courseType`} required>
                              Subject
                            </FieldLabel>
                            <NativeSelect
                              id={`details-${c.id}-courseType`}
                              name="courseType"
                              defaultValue={c.subjectOption}
                              required
                            >
                              <option value="" disabled>
                                Choose a subject
                              </option>
                              {CATEGORIES.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </NativeSelect>
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`details-${c.id}-deliveryMethod`} required>
                              Course format
                            </FieldLabel>
                            <NativeSelect
                              id={`details-${c.id}-deliveryMethod`}
                              name="deliveryMethod"
                              defaultValue={c.formatOption}
                              required
                            >
                              <option value="" disabled>
                                Choose a format
                              </option>
                              {COURSE_FORMATS.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </NativeSelect>
                          </Field>
                        </FieldRow>
                        <FieldDescription>
                          Changing the approval date moves the expiry with it (3 years later). New hours show in the
                          Certificate Log, on certificates issued from now on and in ProTrack records synced from this
                          course. Certificates already downloaded are not reissued. The approval letter is regenerated
                          and the change is recorded in the audit log.
                        </FieldDescription>
                        <FormActions divider={false}>
                          <Button type="submit" size="sm">
                            Save details
                          </Button>
                        </FormActions>
                      </FieldGroup>
                    </form>
                  </details>

                  {/* Opening this is the confirm step; the typed reason is required
                      and lands in the audit log. */}
                  <details className="group open:basis-full">
                    <summary className="btn btn-critical">
                      <span className="group-open:hidden">Retire</span>
                      <span className="hidden group-open:inline">Cancel retire</span>
                    </summary>
                    <form action={retireCourse} className="inset inset-critical">
                      <input type="hidden" name="courseId" value={c.id} />
                      <FieldGroup>
                        <div>
                          <p className="row-title">
                            Retire {c.courseIdNumber} from {company.name}?
                          </p>
                          <FieldDescription>
                            The course disappears from this company&apos;s course list, dashboard, event picker and
                            Certificate Log, and its attendee link closes. Certificates already issued for it (
                            <span className="tabular-nums">{c.certsIssuedCount}</span>) stay valid for attendees in
                            ProTrack and Verify. Nothing is deleted and the certificate balance does not change. This
                            cannot be undone from this page.
                          </FieldDescription>
                        </div>
                        <Field>
                          <FieldLabel htmlFor={`retire-${c.id}-reason`} required>
                            Reason
                          </FieldLabel>
                          <Textarea
                            id={`retire-${c.id}-reason`}
                            name="reason"
                            required
                            maxLength={RETIRE_REASON_MAX}
                            rows={2}
                            placeholder="e.g. The company confirmed this course is not theirs"
                          />
                        </Field>
                        <FormActions divider={false}>
                          <Button type="submit" variant="critical" size="sm">
                            Retire course
                          </Button>
                        </FormActions>
                      </FieldGroup>
                    </form>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
