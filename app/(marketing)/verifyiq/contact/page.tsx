import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { submitMarketingLead } from "@/lib/leads/actions";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";

/*
  /verifyiq/contact — early-access waitlist / inquiry form for VerifyIQ. VerifyIQ
  is pre-launch and built for DSOs and dental groups only (not state boards), so
  this captures interest from group / practice leads.

  Submits to the submitMarketingLead server action (source VERIFYIQ), which
  validates + stores the lead, emails an ops notification, and redirects back
  here with ?sent=1 or ?error=1. No em dashes (brand rule). The fields sit in a
  white card, so they use the light components/ui design (app/forms.css).
*/

export const metadata: Metadata = {
  title: "Join the VerifyIQ early-access list",
  description:
    "VerifyIQ is coming soon. Tell us about your dental group and we will reach out the moment early access opens.",
};

export default async function VerifyIQContactPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;

  return (
    <section className="bg-navy px-4 py-16 md:py-20">
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-5 flex flex-col items-center text-center text-white">
          <BrandMark tag="AADB" product="ver" size="lg" />
          <span className="mt-3 rounded-full bg-ver px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[1.5px] text-white">
            Coming soon
          </span>
          <h1 className="mt-3 text-balance font-serif text-2xl font-bold">
            Join the VerifyIQ early-access list
          </h1>
          <p className="mt-1 max-w-sm text-pretty text-[12px] text-white/55">
            Tell us a little about your group and we will reach out the moment
            early access opens.
          </p>
        </div>

        {sent ? (
          <div className="mb-4 rounded-md border border-ver/40 bg-ver/10 px-4 py-3 text-center text-[12px] text-white">
            <p className="font-semibold">Thanks, you are on the list.</p>
            <p className="mt-0.5 text-white/70">
              We will be in touch the moment early access opens.
            </p>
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
            <input type="hidden" name="source" value="VERIFYIQ" />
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
                  <Input id="title" name="title" maxLength={200} placeholder="Compliance Director" />
                </Field>
              </FieldRow>

              <Field>
                <FieldLabel htmlFor="organization" required>
                  Dental group or practice
                </FieldLabel>
                <Input
                  id="organization"
                  name="organization"
                  required
                  maxLength={200}
                  placeholder="Bright Smiles Dental Group"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="email" required>
                  Email
                </FieldLabel>
                <Input id="email" name="email" type="email" required maxLength={200} />
              </Field>

              <Field>
                <FieldLabel htmlFor="message">Anything you would like us to know?</FieldLabel>
                <Textarea
                  id="message"
                  name="message"
                  rows={4}
                  maxLength={2000}
                  placeholder="How many providers, which states, and what you are hoping VerifyIQ can help with."
                />
              </Field>
            </FieldGroup>

            {/* VerifyIQ keeps its blue product accent on the submit button. */}
            <FormActions>
              <Button
                type="submit"
                className="w-full !border-ver !bg-ver hover:!border-ver-dark hover:!bg-ver-dark"
              >
                Join the list
              </Button>
            </FormActions>
          </form>
        </div>

        <p className="mt-4 text-center text-[12px] text-white/55">
          Looking for the live product?{" "}
          <Link
            href="/verifyiq"
            className="font-semibold text-ace-light hover:underline"
          >
            Learn more about VerifyIQ
          </Link>
        </p>
      </div>
    </section>
  );
}
