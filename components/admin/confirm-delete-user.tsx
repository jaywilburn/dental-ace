"use client";

import { useRef, useState } from "react";
import { deleteAccount } from "@/lib/admin/users";

/*
  Hard-delete confirmation. Mirrors ConfirmSuspendUser (native <dialog> via
  showModal for focus-trap + ESC + top-layer backdrop). Because deletion is
  irreversible and frees the email for re-signup, the submit stays disabled
  until the admin types the exact account email. The guard in evaluateDeletable
  already ensures only clean accounts reach this dialog; the typing is friction,
  not a second guard. Copy is em-dash-free per brand rules.
*/
export function ConfirmDeleteUser({ userId, email }: { userId: string; email: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [confirmText, setConfirmText] = useState("");
  const armed = confirmText.trim().toLowerCase() === email.toLowerCase();

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="btn btn-critical"
      >
        Delete account
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setConfirmText("")}
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current?.close();
        }}
        aria-labelledby="confirm-delete-title"
        className="m-auto w-[min(92vw,480px)] rounded-lg border border-border bg-white p-0 shadow-lg backdrop:bg-navy/60"
      >
        <div className="border-b border-border px-5 py-4">
          <h2 id="confirm-delete-title" className="panel-heading text-balance" style={{ marginBottom: 0 }}>
            Delete this account permanently?
          </h2>
        </div>
        <div className="stack px-5 py-4" style={{ gap: 12 }}>
          <p className="row-meta text-pretty" style={{ color: "var(--ink-body)" }}>
            <strong className="cell-strong">{email}</strong> and its
            profile, licenses, and CE records will be permanently removed, and
            the login will be deleted so the same email can sign up again. This
            cannot be undone.
          </p>
          <label className="field-label">
            Type the account email to confirm
            <input
              id="confirm-delete-email"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={email}
              autoComplete="off"
            />
          </label>
        </div>
        <div className="row-actions justify-end border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="btn"
          >
            Cancel
          </button>
          <form action={deleteAccount}>
            <input type="hidden" name="userId" value={userId} />
            <button
              type="submit"
              disabled={!armed}
              className="btn btn-critical"
            >
              Delete permanently
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
