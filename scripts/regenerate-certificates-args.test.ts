import { describe, it, expect } from "vitest";
import { parseRegenerateArgs } from "./regenerate-certificates-args";

const ID = "ad88dfce-4081-45cd-a773-44a37de4a097";

describe("parseRegenerateArgs", () => {
  it("defaults to a dry run over the listed certificates", () => {
    expect(parseRegenerateArgs([`--certs=${ID}, legacy-da151-00142`, "--reason=Never received"])).toEqual({
      ok: true,
      args: {
        refs: [{ kind: "id", value: ID }, { kind: "legacy", value: "LEGACY-DA151-00142" }],
        reason: "Never received",
        mode: "dry",
        includeExisting: false,
      },
    });
  });

  it("sends previews with --test-to", () => {
    const parsed = parseRegenerateArgs([`--certs=${ID}`, "--reason=r", "--test-to=jay@example.com"]);
    expect(parsed).toMatchObject({ ok: true, args: { mode: "test", testTo: "jay@example.com" } });
  });

  it("writes and emails with --apply", () => {
    const parsed = parseRegenerateArgs([`--certs=${ID}`, "--reason=r", "--apply", "--include-existing"]);
    expect(parsed).toMatchObject({ ok: true, args: { mode: "apply", includeExisting: true } });
  });

  it("refuses --apply together with --test-to", () => {
    expect(parseRegenerateArgs([`--certs=${ID}`, "--reason=r", "--apply", "--test-to=a@b.co"])).toEqual({
      ok: false,
      error: "Use --test-to or --apply, not both.",
    });
  });

  it("requires certificates and a reason", () => {
    expect(parseRegenerateArgs(["--reason=r"])).toEqual({ ok: false, error: "Pass --certs=<id or legacy number>,..." });
    expect(parseRegenerateArgs([`--certs=${ID}`])).toEqual({ ok: false, error: "Pass --reason=\"...\" for the audit log." });
  });

  it("rejects something that is neither a UUID nor a legacy number", () => {
    expect(parseRegenerateArgs(["--certs=Elisha", "--reason=r"])).toEqual({
      ok: false,
      error: '"Elisha" is not a certificate id or legacy number.',
    });
  });

  it("rejects an unknown flag, so a typo cannot silently become a dry run", () => {
    expect(parseRegenerateArgs([`--certs=${ID}`, "--reason=r", "--aply"])).toEqual({
      ok: false,
      error: "Unknown argument: --aply",
    });
  });
});
