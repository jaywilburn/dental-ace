import type { Schema } from "@/lib/api/openapi";

/*
  How /developers puts the fields of an OpenAPI schema into words. Apart from the
  page so that openapi.test.ts can check it. Give these a schema without $refs
  (resolveSchema).
*/

export type Field = { name: string; type: string; required: boolean; description?: string };

// Longer lists are described in words instead.
const MAX_LISTED = 8;

export function typeText(schema: Schema): string {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  const types = [schema.type ?? "object"].flat();
  if (types[0] === "array") {
    const { minItems = 0, maxItems } = schema;
    const count = maxItems === undefined ? "" : `${minItems === maxItems ? maxItems : `${minItems} to ${maxItems}`} `;
    return `list of ${count}${typeText(schema.items!)}s`;
  }
  const base = schema.format === "date-time" ? "date and time" : (schema.format ?? types[0]!);
  const { minLength = 0, maxLength } = schema;
  // A minimum of 1 only means "not empty".
  const limit = maxLength ? `, ${minLength > 1 ? `${minLength} to` : "up to"} ${maxLength} characters` : "";
  return `${base}${types.includes("null") ? " or null" : ""}${limit}`;
}

/** Nested fields by their full name, such as student.email and answers[].answer. */
export function fieldsOf(schema: Schema, prefix = ""): Field[] {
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
