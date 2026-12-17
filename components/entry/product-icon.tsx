/*
  Product icons from the approved Juice hub design, drawn at the panel's
  larger size. Review Queue reuses the Verify shield, as in the design.
*/
export type ProductKey = "protrack" | "dentalace" | "verify" | "review" | "admin";

export function ProductIcon({ product }: { product: ProductKey }) {
  switch (product) {
    case "protrack":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#0D9488" />
          <circle cx="12" cy="12" r="6.5" stroke="#FFFFFF" strokeWidth="1.6" strokeDasharray="2 2.4" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2.8" fill="#0D9488" stroke="#FFFFFF" strokeWidth="1.2" />
        </svg>
      );
    case "dentalace":
      return (
        <span className="entry-panel-tile">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 4L14 12L5 20H10.5L19.5 12L10.5 4H5Z" fill="#C8971A" />
          </svg>
        </span>
      );
    case "verify":
    case "review":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3L4 6.5V12C4 16.8 7.4 20.6 12 22C16.6 20.6 20 16.8 20 12V6.5L12 3Z" fill="#FFFFFF" stroke="#2B6CB0" strokeWidth="2" />
          <line x1="9" y1="10" x2="15" y2="10" stroke="#2B6CB0" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="9" y1="14" x2="13" y2="14" stroke="#2B6CB0" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "admin":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
}
