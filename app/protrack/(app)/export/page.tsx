import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireProtrackPro } from "@/lib/protrack/require-pro";

/*
  Pro-gated audit-ready export. Download PDF hits the export route, which
  streams a board-formatted PDF; the preview frame renders the same report as
  HTML.
*/
export default async function ExportPage() {
  await requireProtrackPro();

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Audit-Ready Export"
        subtitle="A board-formatted CE compliance report listing every certificate."
        action={
          <a href="/api/protrack/export" className="primary-btn">
            Download PDF
          </a>
        }
      />

      <p className="banner">
        Download this whenever your board asks for proof of continuing education. ProTrack tracks your hours; it does
        not certify compliance, so confirm requirements with your state board.
      </p>

      <section className="panel" aria-labelledby="preview-heading" style={{ padding: 0, overflow: "hidden" }}>
        <div className="panel-heading-row" style={{ padding: "18px 24px 0" }}>
          <h2 className="panel-heading" id="preview-heading">Preview</h2>
        </div>
        <iframe
          title="CE compliance report preview"
          src="/api/protrack/export?format=html"
          style={{ display: "block", width: "100%", height: 640, border: 0, borderTop: "1px solid var(--border)" }}
        />
      </section>
    </div>
  );
}
