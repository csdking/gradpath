import { findAttempt, wasAnsweredWrong } from "./questionAttempts";
import type { BankQuestion, QuestionAttempt, QuestionBankPack } from "../types/questionBank";

export const PRACTICE_DRAFT_KEY = "gradpath.practice-draft.v1";
const MODES = ["sequential", "random", "unseen", "wrong_only", "second_round", "mock_exam"] as const;
export type PracticeMode = typeof MODES[number];

export function extractChoiceLetters(answer: string): string {
  const normalized = answer.normalize("NFKC").trim().toUpperCase()
    .replace(/^(?:(?:参考|标准)?答案|ANSWER)\s*:\s*/, "");
  if (/^[A-Z]+$/.test(normalized) || /^[A-Z](?:[\s,、/;]+[A-Z])+$/.test(normalized)) {
    return [...new Set(normalized.replace(/[^A-Z]/g, ""))].sort().join("");
  }
  return normalized.match(/^([A-Z])[.、):．：）]/)?.[1] ?? "";
}

export function keepFirstChoice<T extends { correct: boolean }>(choices: T[]): T[] {
  const firstSelected = choices.findIndex((choice) => choice.correct);
  return choices.map((choice, index) =>
    choice.correct && index !== firstSelected ? { ...choice, correct: false } : choice,
  );
}

export interface PracticeDraft {
  examSubjectId?: string;
  examFullScore?: number;
  id: string;
  bankId: string;
  mode: PracticeMode;
  questionIds: string[];
  currentIndex: number;
  instantFeedback: boolean;
  answers: Record<string, string>;
  checkedIds: Record<string, boolean>;
  shortMastered: Record<string, boolean>;
  flaggedIds: Record<string, boolean>;
  notes: Record<string, string>;
  startedAt: number;
  finishedAt?: number;
  examEndAt: number | null;
  timeLimitSec: number | null;
}

export function hasPracticeAnswer(draft: Pick<PracticeDraft, "answers" | "shortMastered">, id: string) {
  return Boolean(draft.answers[id]?.trim()) || typeof draft.shortMastered[id] === "boolean";
}

export function needsShortReview(draft: Pick<PracticeDraft, "answers" | "shortMastered">, question: BankQuestion) {
  return question.type === "short" && draft.shortMastered[question.id] === undefined
    && hasPracticeAnswer(draft, question.id);
}

export function selectPracticeQuestions(
  pack: QuestionBankPack,
  attempts: Record<string, QuestionAttempt>,
  mode: PracticeMode,
  shuffle = mode === "random",
): BankQuestion[] {
  const list = pack.questions.filter((question) => {
    if (mode !== "unseen" && mode !== "wrong_only" && mode !== "second_round") return true;
    const attempt = findAttempt(attempts, pack.id, question.id).item;
    if (mode === "unseen") return !attempt?.attemptCount;
    if (mode === "second_round") return wasAnsweredWrong(attempt);
    return attempt?.bankId === pack.id && attempt.attemptCount > 0 && attempt.isCorrect === false;
  });
  if (shuffle) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  return list;
}

export function getPracticeClock(
  draft: Pick<PracticeDraft, "startedAt" | "examEndAt" | "timeLimitSec">,
  now: number,
) {
  const elapsedSec = Math.max(0, Math.floor((now - draft.startedAt) / 1000));
  return {
    elapsedSec: draft.timeLimitSec === null ? elapsedSec : Math.min(elapsedSec, draft.timeLimitSec),
    remainingSec: draft.examEndAt === null ? null : Math.max(0, Math.ceil((draft.examEndAt - now) / 1000)),
    expired: draft.examEndAt !== null && now >= draft.examEndAt,
  };
}

export function applyPracticeEdit<T extends PracticeDraft>(previous: T, next: T, now: number): T {
  const { currentIndex } = next;
  if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= previous.questionIds.length) return previous;
  if (!getPracticeClock(previous, now).expired) return next;
  return currentIndex === previous.currentIndex ? previous : { ...previous, currentIndex };
}

export function serializePracticeDraft(draft: PracticeDraft): string {
  const { id, bankId, mode, questionIds, currentIndex, instantFeedback, answers,
    checkedIds, shortMastered, flaggedIds, notes, startedAt, finishedAt, examEndAt, timeLimitSec, examSubjectId, examFullScore } = draft;
  return JSON.stringify({ id, bankId, mode, questionIds, currentIndex, instantFeedback, answers,
    checkedIds, shortMastered, flaggedIds, notes, startedAt, finishedAt, examEndAt, timeLimitSec, examSubjectId, examFullScore });
}

function parsePracticeDraft(raw: string): PracticeDraft | null {
  try {
    const value = JSON.parse(raw) as PracticeDraft | null;
    if (!value || typeof value.id !== "string" || !value.id || typeof value.bankId !== "string"
      || !MODES.includes(value.mode) || !Array.isArray(value.questionIds)
      || !value.questionIds.every((id) => typeof id === "string" && id.length > 0)
      || !Number.isInteger(value.currentIndex) || typeof value.instantFeedback !== "boolean"
      || !Number.isFinite(value.startedAt) || value.startedAt < 0) return null;
    if (typeof value.examSubjectId !== "string") delete value.examSubjectId;
    if (typeof value.examFullScore !== "number" || !Number.isFinite(value.examFullScore) || value.examFullScore <= 0) delete value.examFullScore;
    if (value.mode === "mock_exam") {
      if (!value.timeLimitSec || value.timeLimitSec < 0 || !Number.isInteger(value.timeLimitSec)
        || value.examEndAt !== value.startedAt + value.timeLimitSec * 1000) return null;
    } else if (value.examEndAt !== null || value.timeLimitSec !== null) {
      return null;
    }
    if (value.finishedAt !== undefined && (!Number.isFinite(value.finishedAt) || value.finishedAt < value.startedAt
      || (value.examEndAt !== null && value.finishedAt > value.examEndAt))) return null;
    return value;
  } catch {
    return null;
  }
}

export function readPracticeDraft(
  raw: string,
  banks: QuestionBankPack[],
): { draft: PracticeDraft; bank: QuestionBankPack; questions: BankQuestion[] } | null {
  const draft = parsePracticeDraft(raw);
  const bank = banks.find((pack) => pack?.id === draft?.bankId);
  if (!draft || !bank || !Array.isArray(bank.questions)) return null;
  const byId = new Map(bank.questions.filter((question) => typeof question?.id === "string").map((question) => [question.id, question]));
  const indexedIds = [...new Set(draft.questionIds)].filter((id) => byId.has(id));
  if (indexedIds.length === 0) return null;
  const oldIndex = Math.max(0, Math.min(draft.currentIndex, draft.questionIds.length - 1));
  const oldQuestionId = draft.questionIds[oldIndex];
  const currentIndex = indexedIds.includes(oldQuestionId)
    ? indexedIds.indexOf(oldQuestionId)
    : Math.min(indexedIds.length - 1, new Set(draft.questionIds.slice(0, oldIndex).filter((id) => byId.has(id))).size);

  const keep = <T extends string | boolean>(values: Record<string, T>, type: "string" | "boolean") =>
    Object.fromEntries(indexedIds.flatMap((id) => {
      const value = values?.[id];
      return typeof value === type ? [[id, value]] : [];
    }));
  return {
    bank,
    questions: indexedIds.map((id) => byId.get(id)!),
    draft: {
      ...draft,

      questionIds: indexedIds,
      currentIndex,
      answers: keep(draft.answers, "string"),
      checkedIds: keep(draft.checkedIds, "boolean"),
      shortMastered: keep(draft.shortMastered, "boolean"),
      flaggedIds: keep(draft.flaggedIds, "boolean"),
      notes: keep(draft.notes, "string"),
    },
  };
}

export function clearPracticeDraftForBank(storage: Storage, bankId: string) {
  const raw = storage.getItem(PRACTICE_DRAFT_KEY);
  if (raw && parsePracticeDraft(raw)?.bankId === bankId) storage.removeItem(PRACTICE_DRAFT_KEY);
}
