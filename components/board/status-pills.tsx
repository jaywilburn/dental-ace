import type { BatchStatus, ComplianceStatus, DeficiencyStatus } from "@prisma/client";

/*
  Status pills for the Verify board portal (app/portal-ui.css .status-*).
  One place for the label and color of each audit, compliance and deficiency
  state, so every board page reads them the same way.
*/

const BATCH: Record<BatchStatus, { label: string; cls: string }> = {
  ACTIVE: { label: "Active", cls: "status-active" },
  CLOSED: { label: "Closed", cls: "status-closed" },
};

const COMPLIANCE: Record<ComplianceStatus, { label: string; cls: string }> = {
  COMPLIANT: { label: "Compliant", cls: "status-ok" },
  IN_PROGRESS: { label: "In progress", cls: "status-review" },
  DEFICIENT: { label: "Deficient", cls: "status-critical" },
  NO_UPLOAD: { label: "No upload", cls: "status-muted" },
};

const DEFICIENCY: Record<DeficiencyStatus, { label: string; cls: string }> = {
  PENDING: { label: "Pending", cls: "status-review" },
  ESCALATED: { label: "Escalated", cls: "status-critical" },
  RESOLVED: { label: "Resolved", cls: "status-ok" },
};

export function BatchStatusPill({ status }: { status: BatchStatus }) {
  const s = BATCH[status];
  return <span className={`status-pill ${s.cls}`}>{s.label}</span>;
}

export function ComplianceStatusPill({ status }: { status: ComplianceStatus }) {
  const s = COMPLIANCE[status];
  return <span className={`status-pill ${s.cls}`}>{s.label}</span>;
}

export function DeficiencyStatusPill({ status }: { status: DeficiencyStatus }) {
  const s = DEFICIENCY[status];
  return <span className={`status-pill ${s.cls}`}>{s.label}</span>;
}

export const COMPLIANCE_LABEL: Record<ComplianceStatus, string> = {
  COMPLIANT: COMPLIANCE.COMPLIANT.label,
  IN_PROGRESS: COMPLIANCE.IN_PROGRESS.label,
  DEFICIENT: COMPLIANCE.DEFICIENT.label,
  NO_UPLOAD: COMPLIANCE.NO_UPLOAD.label,
};

export const DEFICIENCY_LABEL: Record<DeficiencyStatus, string> = {
  PENDING: DEFICIENCY.PENDING.label,
  ESCALATED: DEFICIENCY.ESCALATED.label,
  RESOLVED: DEFICIENCY.RESOLVED.label,
};
