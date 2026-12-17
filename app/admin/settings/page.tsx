import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { getLetterSettingsRow } from "@/lib/admin/letter-settings";
import { createSignedUrl } from "@/lib/storage";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { Input } from "@/components/ui/input";
import {
  updateLetterSignatory,
  uploadSignatureImage,
  removeSignatureImage,
} from "@/lib/admin/letter-settings-actions";

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireStaff("ADMIN");
  const { ok, error } = await searchParams;
  const settings = await getLetterSettingsRow();

  let signatureUrl: string | null = null;
  if (settings.signatureImagePath) {
    try {
      signatureUrl = await createSignedUrl("uploads", settings.signatureImagePath, 300);
    } catch {
      signatureUrl = null;
    }
  }

  return (
    <div className="page-wide">
      <PageHeader
        title="Platform Settings"
        subtitle="Approval-letter signatory"
        action={
          <a href="/admin/settings/preview" target="_blank" rel="noopener noreferrer" className="btn">
            Preview sample letter (PDF)
          </a>
        }
      />
      {ok ? (
        <p className="banner banner-ok" role="status">
          Settings saved.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="two-col">
        <section className="panel" aria-labelledby="signatory-heading">
          <h2 className="panel-heading" id="signatory-heading">
            President (approval-letter signatory)
          </h2>
          <form action={updateLetterSignatory}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="presidentName" required>
                  Name
                </FieldLabel>
                <Input
                  id="presidentName"
                  type="text"
                  name="presidentName"
                  defaultValue={settings.presidentName}
                  maxLength={120}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="presidentTitle" required>
                  Title
                </FieldLabel>
                <Input
                  id="presidentTitle"
                  type="text"
                  name="presidentTitle"
                  defaultValue={settings.presidentTitle}
                  maxLength={160}
                  required
                />
              </Field>
              <FormActions divider={false}>
                <Button type="submit">Save signatory</Button>
              </FormActions>
            </FieldGroup>
          </form>
        </section>

        <section className="panel" aria-labelledby="signature-heading" style={{ marginTop: 0 }}>
          <h2 className="panel-heading" id="signature-heading">Signature image</h2>
          <div className="stack">
            {signatureUrl ? (
              <div className="inset" style={{ marginTop: 0 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={signatureUrl}
                  alt="Current signature"
                  style={{
                    height: 64,
                    width: "auto",
                    alignSelf: "flex-start",
                    border: "1px solid var(--border)",
                    borderRadius: 4,
                    background: "#FFFFFF",
                    padding: 4,
                  }}
                />
                <form action={removeSignatureImage}>
                  <Button type="submit" variant="secondary" size="sm">
                    Remove image (use script-font signature)
                  </Button>
                </form>
              </div>
            ) : (
              <p className="field-hint">
                No image uploaded. The president name renders in a script font as the signature.
              </p>
            )}
            <form action={uploadSignatureImage}>
              <FieldGroup>
                <Field>
                  <FileDropzone
                    id="signatureImage"
                    name="signatureImage"
                    accept="image/png,image/jpeg"
                    required
                    title="Upload a new signature"
                    meta="PNG or JPG, under 1 MB"
                    aria-describedby="signatureImage-hint"
                  />
                  <FieldDescription id="signatureImage-hint">Replaces the script-font signature.</FieldDescription>
                </Field>
                <FormActions divider={false}>
                  <Button type="submit">Upload signature</Button>
                </FormActions>
              </FieldGroup>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
