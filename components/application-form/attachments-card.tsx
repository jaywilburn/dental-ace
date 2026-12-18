import type { AttachmentLink } from "@/lib/forms/application/attachments";

/*
  Read-only list of uploaded application attachments with signed download links.
  Shared by the customer review step and the reviewer detail screen.
*/
export function AttachmentsCard({
  title,
  links,
}: {
  title: string;
  links: AttachmentLink[];
}) {
  return (
    <section className="detail-card">
      <h3 className="detail-card-head">{title}</h3>
      <ul className="attach-list">
        {links.length === 0 ? (
          <li className="attach-row">No files uploaded.</li>
        ) : (
          links.map((link) => (
            <li key={link.label} className="attach-row">
              <span>
                <strong>{link.label}:</strong> {link.filename}
              </span>
              {link.url ? (
                <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-link">
                  Download<span className="sr-only"> {link.label} (opens in a new tab)</span>
                </a>
              ) : (
                <span>Link unavailable</span>
              )}
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
