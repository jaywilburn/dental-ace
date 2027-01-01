"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Choice, ChoiceGrid, Input, Textarea } from "@/components/ui/input";
import { API_CREDENTIAL_LABEL_MAX, type CreateCredentialState } from "@/lib/admin/api-credential-rules";
import { createApiCredential, revokeApiCredential } from "@/lib/admin/api-credentials";

/*
  "API access" on the company Settings tab: list, create and revoke the
  credentials a company's website uses to issue certificates.

  A client component because the new secret comes back as action state and must
  stay on screen. The list arrives as props and refreshes around that state, so
  nothing above the state may be keyed on the list. The secret is held in this
  browser tab only: `submit` below does not hand the previous state back to the
  server, and a failed create leaves an earlier secret in place. While a secret
  is on screen, app/portal-ui.css hides the page's own success message, which is
  about an earlier action (data-new-secret).
*/

/** Dates arrive formatted, so server and browser render the same text. */
export type ApiCredentialRow = {
  id: string;
  label: string;
  mode: "LIVE" | "TEST";
  clientId: string;
  secretLast4: string;
  createdOn: string;
  /** null: never used. */
  lastUsedAt: string | null;
  /** null: still active. */
  revokedOn: string | null;
};

const MODE_LABEL = { LIVE: "Live", TEST: "Test" } as const;

type FormState = CreateCredentialState & {
  /** Counts submits; keys the fields so they remount with `values`. */
  attempt: number;
  /** What the admin typed, kept after a failed create. */
  values?: { label: string; mode: string };
};

async function submit(prev: FormState, formData: FormData): Promise<FormState> {
  const attempt = prev.attempt + 1;
  const result = await createApiCredential({}, formData).catch((err): CreateCredentialState => {
    // A redirect, such as to sign-in, also arrives as an error.
    unstable_rethrow(err);
    // Offline, or a tab left open across a deploy. The list on screen is from
    // before the request, so only a reload shows whether it went through.
    return {
      error: `The request failed, but the credential may have been created. ${
        prev.created ? "Copy the secret above, then reload" : "Reload"
      } this page and check the list before you try again.`,
    };
  });
  if (result.created) return { attempt, created: result.created };
  return {
    ...result,
    attempt,
    created: prev.created,
    values: { label: String(formData.get("label") ?? ""), mode: String(formData.get("mode") ?? "") },
  };
}

export function ApiAccessPanel({ companyId, credentials }: { companyId: string; credentials: ApiCredentialRow[] }) {
  const [state, formAction, creating] = useActionState(submit, { attempt: 0 });
  const [target, setTarget] = useState<ApiCredentialRow | null>(null);
  const [revoking, startRevoke] = useTransition();
  const { created } = state;

  function revoke(credential: ApiCredentialRow) {
    setTarget(null);
    const formData = new FormData();
    formData.set("companyId", companyId);
    formData.set("credentialId", credential.id);
    startRevoke(() => revokeApiCredential(formData));
  }

  return (
    <section className="panel" aria-labelledby="api-access-heading" id="api-access">
      <h2 className="panel-heading" id="api-access-heading">API access</h2>
      <p className="field-hint" style={{ marginTop: -8, marginBottom: 12 }}>
        Lets this company&apos;s website issue certificates for its own courses.
      </p>

      {created ? <NewSecret key={created.clientId} created={created} /> : null}

      {credentials.length === 0 ? (
        <p className="empty-state">No credentials yet, so this company has no API access.</p>
      ) : (
        <ul className="row-list">
          {credentials.map((c) => (
            <li key={c.id} className="row-item">
              <div className="row-main">
                <div style={{ minWidth: 0, flex: "1 1 320px" }}>
                  <p className="row-title" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{c.label}</span>
                    <span className={c.mode === "LIVE" && !c.revokedOn ? "tag tag-medium" : "tag"}>
                      {MODE_LABEL[c.mode]}
                    </span>
                    {c.revokedOn ? <span className="tag tag-critical">Revoked</span> : null}
                  </p>
                  <p className="row-meta" style={{ overflowWrap: "anywhere" }}>
                    Client ID <span className="mono">{c.clientId}</span>
                  </p>
                  <p className="row-meta">
                    Secret ends in <span className="mono">{c.secretLast4}</span>
                    {` · Created ${c.createdOn}`}
                    {c.lastUsedAt ? ` · Last used ${c.lastUsedAt}` : " · Never used"}
                    {c.revokedOn ? ` · Revoked ${c.revokedOn}` : ""}
                  </p>
                </div>
                {c.revokedOn ? null : (
                  <Button
                    variant="critical"
                    size="sm"
                    disabled={revoking}
                    aria-label={`Revoke ${c.label} (${MODE_LABEL[c.mode]})`}
                    onClick={() => setTarget(c)}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} className="inset">
        <input type="hidden" name="companyId" value={companyId} />
        <FieldGroup>
          <CredentialFields key={state.attempt} state={state} />
          <FormActions divider={false}>
            <Button type="submit" disabled={creating}>
              {creating ? "Creating..." : "Create credential"}
            </Button>
          </FormActions>
        </FieldGroup>
      </form>

      <ConfirmDialog
        open={target !== null}
        title="Revoke this credential?"
        description={
          <>
            <p>The company&apos;s website will stop issuing certificates immediately.</p>
            {target ? (
              <p style={{ marginTop: 8, overflowWrap: "anywhere" }}>
                <strong>{target.label}</strong> ({MODE_LABEL[target.mode]}), client ID {target.clientId}
              </p>
            ) : null}
            {/* The redirect after a revoke remounts this panel. */}
            {created && target && target.clientId !== created.clientId ? (
              <p style={{ marginTop: 8 }}>
                This also clears the new secret for {created.label} from the page. Copy it first.
              </p>
            ) : null}
          </>
        }
        confirmLabel="Revoke"
        destructive
        onConfirm={() => target && revoke(target)}
        onCancel={() => setTarget(null)}
      />
    </section>
  );
}

/** Remounted on every submit: blank after a create, as typed after a failure. */
function CredentialFields({ state }: { state: FormState }) {
  const { error, field, values } = state;
  const labelError = field === "label" ? error : undefined;
  const modeError = field === "mode" ? error : undefined;
  return (
    <>
      <Field invalid={Boolean(labelError)}>
        <FieldLabel htmlFor="api-credential-label" required>
          Label
        </FieldLabel>
        <Input
          id="api-credential-label"
          name="label"
          defaultValue={values?.label}
          required
          maxLength={API_CREDENTIAL_LABEL_MAX}
          autoComplete="off"
          autoFocus={Boolean(error) && !modeError}
          aria-invalid={labelError ? true : undefined}
          aria-describedby={
            labelError ? "api-credential-label-hint api-credential-label-error" : "api-credential-label-hint"
          }
        />
        <FieldDescription id="api-credential-label-hint">
          Where it will be used, e.g. AROMS website.
        </FieldDescription>
        <FieldError id="api-credential-label-error" errors={[labelError]} />
      </Field>
      <FieldSet aria-describedby={modeError ? "api-credential-mode-error" : undefined}>
        {/* A fieldset's gap does not reach its legend. */}
        <FieldLegend required style={{ marginBottom: 6 }}>
          Mode
        </FieldLegend>
        <ChoiceGrid>
          <Choice
            name="mode"
            value="LIVE"
            required
            defaultChecked={values?.mode === "LIVE"}
            autoFocus={Boolean(modeError)}
            aria-invalid={modeError ? true : undefined}
            description="Issues real certificates and uses the company's balance."
          >
            Live
          </Choice>
          <Choice
            name="mode"
            value="TEST"
            required
            defaultChecked={values?.mode === "TEST"}
            aria-invalid={modeError ? true : undefined}
            description="For the website's developer. Returns samples and issues nothing."
          >
            Test
          </Choice>
        </ChoiceGrid>
        <FieldError id="api-credential-mode-error" errors={[modeError]} />
      </FieldSet>
      {error && !field ? <FieldError role="alert">{error}</FieldError> : null}
    </>
  );
}

function NewSecret({ created }: { created: NonNullable<CreateCredentialState["created"]> }) {
  const noticeRef = useRef<HTMLDivElement>(null);
  const secretRef = useRef<HTMLTextAreaElement>(null);
  const [copyResult, setCopyResult] = useState("");

  // The notice appears above the form that made it; take the admin there.
  useEffect(() => noticeRef.current?.focus(), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(created.secret);
      setCopyResult("Copied.");
    } catch {
      secretRef.current?.select();
      setCopyResult("Could not copy. The secret is selected, so copy it with your keyboard.");
    }
  }

  return (
    <div
      ref={noticeRef}
      data-new-secret
      tabIndex={-1}
      role="group"
      aria-labelledby="api-secret-title"
      aria-describedby="api-secret-note"
      className="banner banner-warn"
    >
      <p id="api-secret-title" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
        Secret for {created.label}
      </p>
      <p id="api-secret-note">Copy this now. It will not be shown again.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "8px 0" }}>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          {/* Not an input, which would cut the secret off on a narrow screen. */}
          <Textarea
            ref={secretRef}
            readOnly
            rows={3}
            style={{
              minHeight: 0,
              resize: "none",
              fieldSizing: "content",
              wordBreak: "break-all",
              fontFamily: "var(--f-mono)",
              fontSize: 13,
              letterSpacing: "0.02em",
            }}
            value={created.secret}
            aria-label={`Secret for ${created.label}`}
            autoComplete="off"
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
        <Button onClick={copy}>Copy secret</Button>
      </div>
      <p style={{ overflowWrap: "anywhere" }}>
        Client ID <span className="mono">{created.clientId}</span>
      </p>
      <p role="status">{copyResult}</p>
    </div>
  );
}
