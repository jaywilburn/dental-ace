import type { DetailRow } from "@/lib/forms/application/detail-rows";
import type { ApplicationDataRead } from "@/lib/forms/application/schemas";

/*
  Read-only presentation for application detail rows + the quiz preview card.
  Shared by the reviewer detail screen and the company-facing read-only view.
  Rows are built by lib/forms/application/detail-rows.ts. Styles are the
  console's detail-card classes in app/portal-ui.css (every caller renders
  inside the console shell).
*/

/** The bare rows grid, for embedding inside expanders/cards without the card chrome. */
export function DetailRowsList({ rows }: { rows: DetailRow[] }) {
  return (
    <dl className="detail-rows">
      {rows.map((row, i) => (
        <div key={i} className={row.full ? "detail-row-full" : undefined}>
          <dt>{row.label}</dt>
          {row.html ? (
            // html rows contain ONLY sanitizeRichText() output (enforced by
            // the row builders in detail-rows.ts).
            <dd dangerouslySetInnerHTML={{ __html: row.value }} />
          ) : (
            <dd className="is-text">{row.value}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export function DetailSection({
  title,
  rows,
}: {
  title: string;
  rows: DetailRow[];
}) {
  return (
    <section className="detail-card">
      <h3 className="detail-card-head">{title}</h3>
      <DetailRowsList rows={rows} />
    </section>
  );
}

export function QuizPreviewCard({
  title,
  quiz,
}: {
  title: string;
  quiz: ApplicationDataRead["quiz"];
}) {
  return (
    <section className="detail-card">
      <h3 className="detail-card-head">{title}</h3>
      <div className="detail-card-body">
        {quiz.length === 0 ? (
          <p className="empty-state" style={{ padding: 0 }}>No questions yet.</p>
        ) : (
          <ol className="quiz-list">
            {quiz.map((q, i) => (
              <li key={i}>
                <p>
                  <strong>
                    Q{i + 1} ({q.type === "TF" ? "True/False" : "Multiple choice"}):
                  </strong>{" "}
                  {q.question}
                </p>
                <p className="quiz-correct" style={{ marginTop: 2 }}>
                  Correct: {q.type === "TF" ? q.correctAnswer : q.options[q.correctIndex]}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
