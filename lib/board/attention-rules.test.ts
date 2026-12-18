import { describe, it, expect } from "vitest";
import { boardAttentionItems, CHIP_LIMIT, type BoardAttentionInput } from "@/lib/board/attention-rules";

function input(over: Partial<BoardAttentionInput> = {}): BoardAttentionInput {
  return { overdue: [], dueSoon: [], needsNotice: [], activeAudits: [], ...over };
}

const lic = (i: number) => ({ deficiencyId: `d${i}`, name: `Person ${i}`, licenseNumber: `TX-${i}` });

describe("boardAttentionItems", () => {
  it("is empty when nothing needs attention", () => {
    expect(boardAttentionItems(input())).toEqual([]);
  });

  it("orders overdue, due soon, needs notice, active audits", () => {
    const items = boardAttentionItems(
      input({
        activeAudits: [{ id: "b1", batchCode: "TX-2026-01", name: "Q1", count: 10 }],
        needsNotice: [{ id: "b1", batchCode: "TX-2026-01", name: "Q1", count: 2 }],
        dueSoon: [lic(1)],
        overdue: [lic(2)],
      }),
    );
    expect(items.map((i) => i.key)).toEqual(["overdue", "due-soon", "needs-notice", "active-audits"]);
    expect(items.map((i) => i.severity)).toEqual(["critical", "high", "high", "medium"]);
  });

  it("links licensee chips to the licensee page by license number and caps them", () => {
    const refs = Array.from({ length: CHIP_LIMIT + 3 }, (_, i) => lic(i));
    const [item] = boardAttentionItems(input({ overdue: refs }));
    expect(item.title).toBe(`${CHIP_LIMIT + 3} deficiencies are past the response deadline`);
    expect(item.chips).toHaveLength(CHIP_LIMIT);
    expect(item.chips?.[0]).toMatchObject({ label: "Person 0", meta: "TX-0", href: "/board/licensees/TX-0" });
  });

  it("encodes license numbers in links", () => {
    const [item] = boardAttentionItems(
      input({ dueSoon: [{ deficiencyId: "d", name: "A", licenseNumber: "RDH 12/3" }] }),
    );
    expect(item.chips?.[0].href).toBe("/board/licensees/RDH%2012%2F3");
  });

  it("sends notices for the first batch and lists batches only when there are several", () => {
    const one = boardAttentionItems(
      input({ needsNotice: [{ id: "b1", batchCode: "TX-1", name: "Q1", count: 1 }] }),
    )[0];
    expect(one.title).toBe("1 licensee has not been sent a deficiency notice");
    expect(one.href).toBe("/board/notices/send?batch=b1");
    expect(one.chips).toBeUndefined();

    const many = boardAttentionItems(
      input({
        needsNotice: [
          { id: "b1", batchCode: "TX-1", name: "Q1", count: 3 },
          { id: "b2", batchCode: "TX-2", name: "Q2", count: 2 },
        ],
      }),
    )[0];
    expect(many.title).toBe("5 licensees have not been sent a deficiency notice");
    expect(many.detail).toMatch(/^In 2 audits/);
    expect(many.chips?.map((c) => c.href)).toEqual([
      "/board/notices/send?batch=b1",
      "/board/notices/send?batch=b2",
    ]);
  });

  it("opens a single active audit directly", () => {
    const [item] = boardAttentionItems(
      input({ activeAudits: [{ id: "b9", batchCode: "TX-9", name: "Q9", count: 4 }] }),
    );
    expect(item).toMatchObject({ title: "1 audit is still active", href: "/board/audits/b9", actionLabel: "Open audit" });
  });

  it("contains no em dashes in any copy", () => {
    const items = boardAttentionItems(
      input({
        overdue: [lic(1)],
        dueSoon: [lic(2)],
        needsNotice: [{ id: "b", batchCode: "B", name: "N", count: 1 }],
        activeAudits: [{ id: "b", batchCode: "B", name: "N", count: 1 }],
      }),
    );
    for (const i of items) expect(`${i.title} ${i.detail ?? ""} ${i.actionLabel}`).not.toContain("—");
  });
});
