"use client";

import { useRef } from "react";
import { suspendAccount } from "@/lib/admin/users";

/*
  Suspend confirmation. Uses the native <dialog> via showModal() (focus-trap,
  ESC, top-layer backdrop, no z-index, no hand-rolled focus). Suspension is the
  terminal lifecycle state (we never hard-delete), so the dialog reminds the
  admin to reassign any pending work first and echoes the ownership summary.

  suspendAccount is a server action imported straight into this client component
  and used as the <form action>.
*/

export function ConfirmSuspendUser({
  userId,
  email,
  ownershipSummary,
}: {
  userId: string;
  email: string;
  ownershipSummary: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="btn btn-critical"
      >
        Suspend account
      </button>

      <dialog
        ref={dialogRef}
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current?.close();
        }}
        aria-labelledby="confirm-suspend-title"
        className="m-auto w-[min(92vw,480px)] rounded-lg border border-border bg-white p-0 shadow-lg backdrop:bg-navy/60"
      >
        <div className="border-b border-border px-5 py-4">
          <h2 id="confirm-suspend-title" className="panel-heading text-balance" style={{ marginBottom: 0 }}>
            Suspend this account?
          </h2>
        </div>
        <div className="stack px-5 py-4" style={{ gap: 12 }}>
          <p className="row-meta text-pretty" style={{ color: "var(--ink-body)" }}>
            <strong className="cell-strong">{email}</strong> will be
            blocked from signing in immediately and bounced from any active
            session. This is reversible, you can reinstate them at any time.
          </p>
          {ownershipSummary ? (
            <div className="banner banner-warn" style={{ marginBottom: 0 }}>
              <strong style={{ fontWeight: 600 }}>Reassign pending work first:</strong>{" "}
              {ownershipSummary}
            </div>
          ) : null}
        </div>
        <div className="row-actions justify-end border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="btn"
          >
            Cancel
          </button>
          <form action={suspendAccount}>
            <input type="hidden" name="userId" value={userId} />
            <button
              type="submit"
              className="btn btn-critical"
            >
              Suspend
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
