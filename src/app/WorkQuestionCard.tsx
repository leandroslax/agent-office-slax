import { useState } from 'react';
import type { WorkQuestion } from '../../shared/workbench.ts';
import { useT } from '../i18n/index.ts';

const field = 'w-full rounded-lg border border-ink-600 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-brand-400 disabled:opacity-50';
const button = 'rounded-lg border border-ink-600 px-3 py-2 text-sm text-ink-100 hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-40';

interface Props {
  question: WorkQuestion;
  disabled: boolean;
  /** Receives one answer list per question in the same order. */
  answer: (answers: string[][]) => void;
  reject: () => void;
}

/** Shared OpenCode question card (work chat + real agent conversation). */
export function WorkQuestionCard({ question, disabled, answer, reject }: Props) {
  const t = useT();
  const [answers, setAnswers] = useState<string[]>(question.questions.map(() => ''));
  return (
    <form
      className="rounded-xl border border-state-waiting/50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        answer(answers.map((value, index) => (question.questions[index].multiple ? value.split('\n').filter(Boolean) : [value])));
      }}
    >
      {question.questions.map((q, questionIndex) => (
        <div key={questionIndex} className="mb-3">
          <label className="text-sm font-medium" htmlFor={question.id + questionIndex}>
            {q.question}
          </label>
          <div className="my-2 flex flex-wrap gap-1">
            {q.options?.map((option) => (
              <button
                key={option.label}
                type="button"
                className={`${button} text-xs`}
                title={option.description}
                onClick={() =>
                  setAnswers((old) =>
                    old.map((value, i) =>
                      i === questionIndex ? (q.multiple && value ? `${value}\n${option.label}` : option.label) : value,
                    ),
                  )
                }
              >
                {option.label}
              </button>
            ))}
          </div>
          <textarea
            id={question.id + questionIndex}
            className={field}
            required
            maxLength={2000}
            value={answers[questionIndex] ?? ''}
            onChange={(event) =>
              setAnswers((old) => old.map((value, i) => (i === questionIndex ? event.target.value : value)))
            }
            placeholder={q.multiple ? t('work.question.onePerLine') : ''}
          />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={disabled}>
          {t('work.question.answer')}
        </button>
        <button type="button" className={button} disabled={disabled} onClick={reject}>
          {t('work.question.reject')}
        </button>
      </div>
    </form>
  );
}
