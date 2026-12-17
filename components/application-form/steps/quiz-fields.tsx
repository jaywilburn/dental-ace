import { FieldError } from "@/components/application-form/field-errors";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Choice, ChoiceGrid, Input, Radio } from "@/components/ui/input";
import type {
  ApplicationData,
  QuizQuestion,
} from "@/lib/forms/application/schemas";
import type { FieldErrors } from "@/lib/forms/field-errors";

/*
  Quiz builder fields (application "Step 4" data). Q1/Q2 True/False; Q3-Q5
  4-option multiple choice with one correct answer. Includes the rules banner.
  Shared by the standalone wizard and the inline event-session sub-wizard.

  Error keys are q{n}_question / q{n}_option_{j} / q{n}_correct, mapped from Zod
  paths like ["quiz", 2, "options", 1] by lib/forms/field-errors.ts.
*/
export function QuizFields({
  draft,
  errors = {},
}: {
  draft: Partial<ApplicationData>;
  errors?: FieldErrors;
}) {
  const quiz = draft.quiz ?? defaultQuiz();
  return (
    <>
      <div className="rounded-[4px] border border-ver/40 bg-ver-bg px-4 py-3 text-[13px] text-ver-dark">
        <p className="mb-1 font-semibold">Quiz rules</p>
        <p className="leading-relaxed">
          Q1 and Q2 must be True/False. Q3, Q4, and Q5 must be 4-answer multiple
          choice with exactly one correct answer marked. Pass threshold: 3 of 5
          correct. 2 retakes allowed (3 attempts in total).
        </p>
      </div>
      {/* Quiz-level refinements (the TF/MC ordering rules) belong to no field. */}
      <FieldError messages={errors.quiz} />

      {[0, 1].map((i) => {
        const q = quiz[i];
        const isTF = q && q.type === "TF";
        const correct: "True" | "False" =
          isTF && q.correctAnswer === "False" ? "False" : "True";
        const n = i + 1;
        return (
          <QuestionCard key={`tf${i}`} title={`Question ${n}`} kind="True/False">
            <Field>
              <FieldLabel htmlFor={`q${n}_question`} required>
                Question text
              </FieldLabel>
              <Input
                id={`q${n}_question`}
                name={`q${n}_question`}
                defaultValue={q?.question ?? ""}
                required
                minLength={5}
                maxLength={500}
                aria-invalid={errors[`q${n}_question`] ? true : undefined}
              />
              <FieldError messages={errors[`q${n}_question`]} />
            </Field>
            <FieldSet>
              <FieldLegend required>Correct answer</FieldLegend>
              <ChoiceGrid>
                {(["True", "False"] as const).map((v) => (
                  <Choice
                    key={v}
                    name={`q${n}_correct`}
                    value={v}
                    defaultChecked={correct === v}
                  >
                    {v}
                  </Choice>
                ))}
              </ChoiceGrid>
              <FieldError messages={errors[`q${n}_correct`]} />
            </FieldSet>
          </QuestionCard>
        );
      })}

      {[2, 3, 4].map((i) => {
        const q = quiz[i];
        const isMC = q && q.type === "MC";
        const options: string[] = isMC ? q.options : ["", "", "", ""];
        const correctIdx = isMC ? q.correctIndex : 0;
        const n = i + 1;
        return (
          <QuestionCard key={`mc${i}`} title={`Question ${n}`} kind="Multiple choice">
            <Field>
              <FieldLabel htmlFor={`q${n}_question`} required>
                Question text
              </FieldLabel>
              <Input
                id={`q${n}_question`}
                name={`q${n}_question`}
                defaultValue={q?.question ?? ""}
                required
                minLength={5}
                maxLength={500}
                aria-invalid={errors[`q${n}_question`] ? true : undefined}
              />
              <FieldError messages={errors[`q${n}_question`]} />
            </Field>
            <FieldSet>
              <FieldLegend required>Answers (select the correct one)</FieldLegend>
              <ChoiceGrid>
                {[0, 1, 2, 3].map((opt) => (
                  <label key={opt} data-slot="choice" data-has-input="">
                    <Radio
                      name={`q${n}_correct`}
                      value={opt}
                      defaultChecked={correctIdx === opt}
                      aria-label={`Answer ${opt + 1} is correct`}
                    />
                    <Input
                      type="text"
                      id={`q${n}_option_${opt}`}
                      name={`q${n}_option_${opt}`}
                      defaultValue={options[opt] ?? ""}
                      placeholder={`Answer ${opt + 1}`}
                      aria-label={`Question ${n}, answer ${opt + 1}`}
                      required
                      minLength={1}
                      maxLength={200}
                      aria-invalid={errors[`q${n}_option_${opt}`] ? true : undefined}
                    />
                  </label>
                ))}
              </ChoiceGrid>
              {[0, 1, 2, 3].map((opt) => (
                <FieldError
                  key={`err${opt}`}
                  messages={errors[`q${n}_option_${opt}`]}
                />
              ))}
              <FieldError messages={errors[`q${n}_correct`]} />
            </FieldSet>
          </QuestionCard>
        );
      })}
    </>
  );
}

function QuestionCard({
  title,
  kind,
  children,
}: {
  title: string;
  kind: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[4px] border border-[var(--f-border)] bg-white">
      <h3 className="flex items-baseline gap-2 border-b border-[var(--f-rule)] px-4 py-2.5 text-[13.5px] font-semibold text-[var(--f-ink)]">
        {title}
        <span className="text-[12px] font-normal text-[var(--f-hint)]">{kind}</span>
      </h3>
      <div data-slot="field-group" className="p-4">
        {children}
      </div>
    </section>
  );
}

export function defaultQuiz(): QuizQuestion[] {
  return [
    { type: "TF", question: "", correctAnswer: "True" },
    { type: "TF", question: "", correctAnswer: "True" },
    { type: "MC", question: "", options: ["", "", "", ""], correctIndex: 0 },
    { type: "MC", question: "", options: ["", "", "", ""], correctIndex: 0 },
    { type: "MC", question: "", options: ["", "", "", ""], correctIndex: 0 },
  ];
}
