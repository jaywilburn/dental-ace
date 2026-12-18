import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { submitMarketingLead } from "@/lib/leads/actions";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";

/*
  /verify/contact — sales/inquiry form for state boards considering Verify.
  Not a registration: boards self-register at /signup/board (gated by .gov).
  This is for boards that want a guided walkthrough or special accommodation.

  Submits to the submitMarketingLead server action (source VERIFY), which
  validates + stores the lead, emails an ops notification, and redirects back
  here with ?sent=1 or ?error=1. No em dashes (brand rule). The fields sit in a
  white card, so they use the light components/ui design (app/forms.css).
*/

export default async function VerifyContactPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-navy px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="mb-5 flex flex-col items-center text-center text-white">
          <BrandMark tag="AADB" product="ver" size="lg" />
          <h1 className="mt-3 font-serif text-2xl font-bold text-balance">
            Talk to the Verify team
          </h1>
          <p className="mt-1 max-w-sm text-[12px] text-white/55 text-pretty">
            Already a state board? Self-register at{" "}
            <Link
              href="/signup/board"
              className="font-semibold text-ace-light hover:underline"
            >
              /signup/board
            </Link>
            . Otherwise, tell us a bit and we&apos;ll be in touch.
          </p>
        </div>

        {sent ? (
          <div className="mb-4 rounded-md border border-ver/40 bg-ver/10 px-4 py-3 text-center text-[12px] text-white">
            <p className="font-semibold">Thanks, we have your inquiry.</p>
            <p className="mt-0.5 text-white/70">The Verify team will be in touch shortly.</p>
          </div>
        ) : null}
        {error ? (
          <div className="mb-4 rounded-md border border-red-400/50 bg-red-500/10 px-4 py-3 text-center text-[12px] text-white">
            <p className="font-semibold">We could not send that just now.</p>
            <p className="mt-0.5 text-white/70">
              Please check your details and try again in a moment.
            </p>
          </div>
        ) : null}

        <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <form action={submitMarketingLead} className="relative">
            <input type="hidden" name="source" value="VERIFY" />
            {/* Honeypot: hidden from humans; a bot that fills it gets a silent no-op. */}
            <div
              aria-hidden="true"
              className="absolute left-[-9999px] top-[-9999px] h-0 w-0 overflow-hidden"
            >
              <label htmlFor="company_url">Leave this field empty</label>
              <input
                id="company_url"
                name="company_url"
                type="text"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>

            <FieldGroup>
              <FieldRow>
                <Field>
                  <FieldLabel htmlFor="contactName" required>
                    Your name
                  </FieldLabel>
                  <Input id="contactName" name="contactName" maxLength={200} required />
                </Field>
                <Field>
                  <FieldLabel htmlFor="title">Title</FieldLabel>
                  <Input id="title" name="title" maxLength={200} placeholder="Board Administrator" />
                </Field>
              </FieldRow>

              <Field>
                <FieldLabel htmlFor="organization" required>
                  Board / organization
                </FieldLabel>
                <Input
                  id="organization"
                  name="organization"
                  required
                  maxLength={200}
                  placeholder="State Board of Dental Examiners"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="email" required>
                  Email
                </FieldLabel>
                <Input id="email" name="email" type="email" required maxLength={200} />
              </Field>

              <Field>
                <FieldLabel htmlFor="message">What would you like to discuss?</FieldLabel>
                <Textarea
                  id="message"
                  name="message"
                  rows={4}
                  maxLength={2000}
                  placeholder="A walkthrough, a custom audit cycle, or anything else."
                />
              </Field>
            </FieldGroup>

            {/* Verify keeps its blue product accent on the submit button. */}
            <FormActions>
              <Button type="submit" className="w-full !bg-ver !border-ver hover:!bg-ver/90">
                Send inquiry
              </Button>
            </FormActions>
          </form>
        </div>

        <p className="mt-4 text-center text-[12px] text-white/55">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-ace-light hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
