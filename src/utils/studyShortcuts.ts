import type { BankQuestion } from "../types/questionBank";
import { getPracticeClock, type PracticeDraft } from "./questionPractice";
import { isEditableShortcutTarget } from "./quickCapture";

export function isStudyShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const target = event.target;
  if (!(target instanceof Element)) return true;
  if (isEditableShortcutTarget(target)) return false;
  return !((event.key === "Enter" || event.key === " ") &&
    target.closest("button:not(:disabled), a, summary, [role='button']:not([aria-disabled='true'])"));
}

export function questionOptionShortcut(key: string, optionCount: number): string | undefined {
  const letter = /^[1-4]$/.test(key) ? "ABCD"[Number(key) - 1] : key.toUpperCase();
  return /^[A-D]$/.test(letter) && letter.charCodeAt(0) - 65 < optionCount ? letter : undefined;
}

type ShortcutSession = Pick<PracticeDraft, "checkedIds" | "startedAt" | "examEndAt" | "timeLimitSec" |
  "mode" | "instantFeedback"> & { submitted: boolean };

export function getPracticeShortcut(key: string, repeat: boolean, session: ShortcutSession,
  question: Pick<BankQuestion, "id" | "type" | "options">, now: number,
) {
  if (key === "ArrowLeft" || key === "ArrowRight") {
    return { kind: "move", direction: key === "ArrowLeft" ? -1 : 1 } as const;
  }
  if (repeat || (!session.submitted && getPracticeClock(session, now).expired)) return;
  const checked = Boolean(session.checkedIds[question.id]);
  if (key === "Enter") {
    return !session.submitted && !checked && session.mode !== "mock_exam" &&
      (question.type === "short" || session.instantFeedback)
      ? { kind: "check" } as const : { kind: "move", direction: 1 } as const;
  }
  if (key.toLowerCase() === "m" && (checked || session.submitted)) return { kind: "mistake" } as const;
  if (session.submitted) return;
  if (key.toLowerCase() === "f") return { kind: "flag" } as const;
  if (!checked && question.type !== "short") {
    const option = questionOptionShortcut(key, question.options?.length ?? 0);
    if (option) return { kind: "option", option } as const;
  }
}
