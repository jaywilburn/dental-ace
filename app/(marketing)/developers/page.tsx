import type { Metadata } from "next";
import { Fragment } from "react";
import { CodeBlock } from "@/components/developers/code-block";
import { PageHero } from "@/components/marketing/page-hero";
import {
  API_BASE_URL,
  API_ERROR_HELP,
  API_GUIDE,
  API_HELP,
  API_OPERATIONS,
  openApiDocument,
  resolveSchema,
  SIGN_IN_ERROR_HELP,
  type GuideSection,
  type Operation,
  type OperationId,
  type Schema,
} from "@/lib/api/openapi";
import { API_ERRORS, SIGN_IN_ERRORS } from "@/lib/api/respond";

/*
  Reference for the provider certificate API, drawn from the OpenAPI document
  (lib/api/openapi.ts), so change the wording there. Unlisted on purpose: AADB
  has not approved the API yet, so nothing links here and search engines are told
  to skip it. It has no "try it" form, because that would put an API secret in a
  web page, and a live one could issue a real certificate.
*/

export const metadata: Metadata = {
  title: "Certificate API",
  description: openApiDocument.info.summary,
  robots: { index: false, follow: false },
};

const OPERATION_IDS = Object.keys(API_OPERATIONS) as OperationId[];

const ANCHORS: Record<OperationId, string> = {
  signIn: "sign-in",
  getCourse: "fetch-course",
  submitQuiz: "submit-answers",
  getCertificate: "fetch-certificate",
};

const operationOf = (id: OperationId): Operation => {
  const { path, method } = API_OPERATIONS[id];
  return openApiDocument.paths[path]![method]!;
};

const contents: { href: string; label: string }[][] = [
  [API_GUIDE.flow, API_GUIDE.start, API_GUIDE.quiz].map((s) => ({ href: `#${s.id}`, label: s.title })),
  OPERATION_IDS.map((id) => ({ href: `#${ANCHORS[id]}`, label: operationOf(id).summary })),
  [
    ...[API_GUIDE.retries, API_GUIDE.test].map((s) => ({ href: `#${s.id}`, label: s.title })),
    { href: "#errors", label: "Errors" },
    { href: `#${API_GUIDE.limits.id}`, label: API_GUIDE.limits.title },
  ],
];

const link =
  "rounded-sm font-medium text-ace-dark underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ace";

/** Plain text in which `code` is marked up, as in the OpenAPI document. */
function Text({ children }: { children: string }) {
  return children.split("`").map((part, i) =>
    i % 2 ? (
      <code key={i} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.88em] text-navy [overflow-wrap:anywhere]">
        {part}
      </code>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Json({ label, value }: { label: string; value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <CodeBlock label={label} text={text}>
      {text.split(/("[^"\n]+")(?=:)/).map((part, i) =>
        i % 2 ? (
          <span key={i} className="text-ace-light">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </CodeBlock>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="text-balance font-serif text-[28px] font-bold leading-tight text-navy">{children}</h2>;
}

function Guide({ section }: { section: GuideSection }) {
  const List = section.ordered ? "ol" : "ul";
  return (
    <section id={section.id} className="scroll-mt-24">
      <Heading>{section.title}</Heading>
      {section.text ? (
        <p className="mt-3 max-w-[68ch] text-pretty leading-relaxed text-text-mid">
          <Text>{section.text}</Text>
        </p>
      ) : null}
      <List
        className={`mt-4 max-w-[68ch] space-y-2.5 pl-5 leading-relaxed text-text-mid marker:text-ace-dark ${
          section.ordered ? "list-decimal marker:font-semibold" : "list-disc"
        }`}
      >
        {section.list.map((item) => (
          <li key={item} className="text-pretty pl-1">
            <Text>{item}</Text>
          </li>
        ))}
      </List>
    </section>
  );
}

// --- Fields ---

type Field = { name: string; type: string; required: boolean; description?: string };

// Longer lists are described in words instead.
const MAX_LISTED = 8;

function typeText(schema: Schema): string {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  const types = [schema.type ?? "object"].flat();
  if (types[0] === "array") return `list of ${typeText(schema.items!)}${schema.items!.type === "object" ? "s" : ""}`;
  const base = schema.format === "date-time" ? "date and time" : (schema.format ?? types[0]!);
  const limit = schema.maxLength ? `, up to ${schema.maxLength} characters` : "";
  return `${base}${types.includes("null") ? " or null" : ""}${limit}`;
}

/** Nested fields by their full name, such as student.email and answers[].answer. */
function fieldsOf(schema: Schema, prefix = ""): Field[] {
  return Object.entries(schema.properties ?? {}).flatMap(([key, field]) => {
    const name = prefix + key;
    const choices = field.enum && field.enum.length <= MAX_LISTED ? `One of ${field.enum.map((v) => `\`${v}\``).join(", ")}.` : null;
    return [
      {
        name,
        type: typeText(field),
        required: schema.required?.includes(key) ?? false,
        description: [field.description, choices].filter(Boolean).join(" ") || undefined,
      },
      ...fieldsOf(field, `${name}.`),
      ...(field.items ? fieldsOf(field.items, `${name}[].`) : []),
    ];
  });
}

function Fields({ title, fields, showOptional }: { title: string; fields: Field[]; showOptional?: string }) {
  return (
    <div>
      <h3 className="text-[15px] font-semibold text-navy">{title}</h3>
      <dl className="mt-2 divide-y divide-border border-y border-border">
        {fields.map((field) => (
          <div key={field.name} className="py-3">
            <dt className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <code className="font-mono text-[13px] font-medium text-navy [overflow-wrap:anywhere]">{field.name}</code>
              <span className="text-[13px] text-text-muted">{field.type}</span>
              {showOptional && !field.required ? (
                <span className="text-[13px] font-medium text-ace-dark">{showOptional}</span>
              ) : null}
            </dt>
            {field.description ? (
              <dd className="mt-1 max-w-[62ch] text-pretty text-sm leading-relaxed text-text-mid">
                <Text>{field.description}</Text>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </div>
  );
}

// --- Calls ---

function Call({ id }: { id: OperationId }) {
  const operation = operationOf(id);
  const { method, path } = API_OPERATIONS[id];
  const request = operation.requestBody?.content["application/json"];
  const sample = operation["x-codeSamples"][0]!;
  const answers = Object.entries(operation.responses);
  // A new certificate (201) before the other answers (200).
  const successes = answers
    .filter(([status]) => status < "400")
    .map(([status, response]) => ({ status, response, content: response.content["application/json"] }))
    .reverse();
  const errors = answers
    .filter(([status]) => status >= "400")
    .flatMap(([, response]) => Object.keys(response.content["application/json"].examples ?? {}));

  return (
    <section id={ANCHORS[id]} className="scroll-mt-24 border-t border-border pt-12">
      <Heading>{operation.summary}</Heading>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5 font-mono text-[15px] text-navy">
        <span className="font-semibold uppercase text-ace-dark">{method}</span>
        <span className="[overflow-wrap:anywhere]">{path}</span>
      </p>
      <div className="mt-5 grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-8">
          <p className="max-w-[68ch] text-pretty leading-relaxed text-text-mid">
            <Text>{operation.description}</Text>
          </p>
          {operation.parameters ? (
            <Fields
              title="In the address"
              fields={operation.parameters.map((p) => ({
                name: p.name,
                type: typeText(p.schema),
                required: true,
                description: p.description,
              }))}
            />
          ) : null}
          {request ? (
            <Fields title="What you send" fields={fieldsOf(resolveSchema(request.schema))} showOptional="Optional" />
          ) : null}
          {successes.flatMap(({ status, content }) =>
            // The 200 to a submission is either of two shapes. Passed is the 201.
            (content.schema.oneOf?.slice(0, 1) ?? [content.schema]).map((schema) => (
              <Fields
                key={status}
                title={id === "submitQuiz" ? (status === "201" ? "What you get: passed" : "What you get: not passed") : "What you get"}
                fields={fieldsOf(resolveSchema(schema))}
                showOptional="Not always present"
              />
            )),
          )}
          <p className="text-sm leading-relaxed text-text-mid">
            <span className="font-semibold text-navy">Errors: </span>
            {errors.map((code, i) => (
              <Fragment key={code}>
                {i > 0 ? ", " : null}
                <a href={`#${id === "signIn" ? "sign-in-error" : "error"}-${code}`} className={`${link} font-mono text-[13px]`}>
                  {code}
                </a>
              </Fragment>
            ))}
          </p>
        </div>
        <div className="min-w-0 space-y-4">
          <CodeBlock label="Request" text={sample.source}>
            {sample.source}
          </CodeBlock>
          {successes.flatMap(({ status, response, content }) =>
            content.examples
              ? Object.entries(content.examples).map(([key, example]) => (
                  <Json key={key} label={`${status}: ${example.summary}`} value={example.value} />
                ))
              : [<Json key={status} label={`${status}: ${response.description}`} value={content.example} />],
          )}
        </div>
      </div>
    </section>
  );
}

// --- Errors ---

type ErrorRow = { code: string; status: number; meaning: string; action: string };

const signInErrors: ErrorRow[] = Object.entries(SIGN_IN_ERROR_HELP).map(([code, help]) => ({
  code,
  status: SIGN_IN_ERRORS[code as keyof typeof SIGN_IN_ERRORS],
  ...help,
}));
const callErrors: ErrorRow[] = Object.entries(API_ERROR_HELP)
  .map(([code, help]) => ({ code, status: API_ERRORS[code as keyof typeof API_ERRORS][0], ...help }))
  .sort((a, b) => a.status - b.status);

function ErrorList({ title, idPrefix, rows }: { title: string; idPrefix: string; rows: ErrorRow[] }) {
  return (
    <div>
      <h3 className="text-[15px] font-semibold text-navy">{title}</h3>
      <dl className="mt-2 divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <div
            key={row.code}
            id={`${idPrefix}-${row.code}`}
            className="grid scroll-mt-24 gap-x-8 gap-y-1 py-3.5 target:bg-ace-bg md:grid-cols-[250px_minmax(0,1fr)]"
          >
            <dt className="flex items-baseline gap-3 font-mono text-[13px] text-navy">
              <span className="text-text-muted">{row.status}</span>
              <span className="font-medium">{row.code}</span>
            </dt>
            <dd className="max-w-[68ch] text-pretty text-sm leading-relaxed text-text-mid">
              <Text>{`${row.meaning} ${row.action}`}</Text>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Errors() {
  const invalid = operationOf("submitQuiz").responses["422"]!.content["application/json"].examples!.invalid_request!;
  return (
    <section id="errors" className="scroll-mt-24 border-t border-border pt-12">
      <Heading>Errors</Heading>
      <p className="mt-3 max-w-[68ch] text-pretty leading-relaxed text-text-mid">
        <Text>
          Use `code` in your program, because the wording of messages may change. Sign-in errors are shorter, as OAuth
          requires. A wrong address or method returns `404` or `405` without JSON.
        </Text>
      </p>
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        <Json label="An error from a signed-in call" value={invalid.value} />
        <Json label="An error from sign-in" value={{ error: "invalid_client" }} />
      </div>
      <div className="mt-10 space-y-10">
        <ErrorList title="All calls except sign-in" idPrefix="error" rows={callErrors} />
        <ErrorList title="Sign-in" idPrefix="sign-in-error" rows={signInErrors} />
      </div>
    </section>
  );
}

// --- Page ---

function Contents() {
  return (
    <div className="space-y-4">
      {contents.map((group, i) => (
        <ul key={i} className="space-y-0.5">
          {group.map((item) => (
            <li key={item.href}>
              <a
                href={item.href}
                className="block rounded-md px-2.5 py-1.5 text-sm text-text-mid hover:bg-surface hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ace"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

export default function DevelopersPage() {
  return (
    <>
      <PageHero
        eyebrow="For CE providers"
        title={
          <>
            Dental<span className="text-ace-light">ACE</span> Certificate API
          </>
        }
        sub="Your students take the course quiz on your website and get their official AADB certificate there."
      />
      <div className="mx-auto max-w-[1280px] px-5 py-12 md:px-10 lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-14 lg:py-16">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-24">
            <Contents />
          </div>
        </nav>
        <details className="mb-10 rounded-xl border border-border px-4 py-3 lg:hidden">
          <summary className="cursor-pointer rounded-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ace">
            On this page
          </summary>
          <nav aria-label="On this page" className="mt-3">
            <Contents />
          </nav>
        </details>

        <div className="min-w-0 space-y-14">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy">Base address</p>
              <p className="mt-1 font-mono text-[15px] text-navy [font-variant-ligatures:none] [overflow-wrap:anywhere]">{API_BASE_URL}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <a
                href="/developers/openapi.json"
                download="dentalace-openapi-v1.json"
                className="rounded-lg bg-navy px-4 py-2.5 font-semibold text-white hover:bg-navy/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ace focus-visible:ring-offset-2"
              >
                Download the OpenAPI file
              </a>
              <a href="/samples/api-sample-certificate.pdf" className={link}>
                See a sample certificate
              </a>
            </div>
          </div>

          <Guide section={API_GUIDE.flow} />
          <Guide section={API_GUIDE.start} />
          <Guide section={API_GUIDE.quiz} />
          {OPERATION_IDS.map((id) => (
            <Call key={id} id={id} />
          ))}
          <div className="border-t border-border pt-12">
            <Guide section={API_GUIDE.retries} />
          </div>
          <Guide section={API_GUIDE.test} />
          <Errors />
          <Guide section={API_GUIDE.limits} />
          <p className="max-w-[68ch] rounded-xl bg-surface p-5 text-pretty leading-relaxed text-text-mid">
            <Text>{API_HELP}</Text>
          </p>
        </div>
      </div>
    </>
  );
}
