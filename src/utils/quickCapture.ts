import type { MistakeItem, SubjectCategory, SubjectItem } from "../types/study";
import { calcNextReviewDate } from "../db/studySeed";

type ShortcutEvent = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" |
  "repeat" | "defaultPrevented" | "isComposing" | "keyCode">;

export function isEditableShortcutTarget(target: EventTarget | null): boolean {
  return target instanceof Element && (
    (target instanceof HTMLElement && target.isContentEditable) || Boolean(target.closest(
      "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox'], [role='listbox']",
    ))
  );
}

function isCaptureChord(event: ShortcutEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.repeat &&
    !event.defaultPrevented && !event.isComposing && event.keyCode !== 229;
}

export function isQuickCaptureShortcut(event: ShortcutEvent, editing: boolean, modalOpen: boolean): boolean {
  return isCaptureChord(event) && event.shiftKey && event.key.toLowerCase() === "m" && !editing && !modalOpen;
}

export function isQuickCaptureSaveShortcut(event: ShortcutEvent): boolean {
  return isCaptureChord(event) && !event.shiftKey && event.key === "Enter";
}

export function captureSubject(
  subjects: readonly Pick<SubjectItem, "id" | "category">[],
  focus?: { category: SubjectCategory; subjectId?: string },
): SubjectCategory {
  const bound = subjects.find(({ id }) => id === focus?.subjectId);
  return bound?.category ?? focus?.category ?? subjects[0]?.category ?? "其他";
}

export interface QuickCaptureDraft {
  cardType: "mistake" | "memorize";
  subjectCategory: SubjectCategory;
  question: string;
  analysis: string;
}

export function buildQuickCaptureCard(
  draft: QuickCaptureDraft, id: string, today: string, updatedAt: string, imageDataUrl?: string,
): MistakeItem {
  const question = draft.question.trim();
  const analysis = draft.analysis.trim();
  if (!question || !analysis) throw new Error("请填写题干和答案／解析");
  const memorize = draft.cardType === "memorize";
  return {
    ...draft, id, question, analysis, imageDataUrl,
    chapter: memorize ? "背诵" : "待整理",
    source: "快速记录",
    note: "",
    reasonTags: memorize ? [] : ["概念不清"],
    reviewStage: 0,
    reviewCount: 0,
    mastery: "unmastered",
    createdAt: today,
    nextReviewDate: calcNextReviewDate(0, today),
    updatedAt,
  };
}
