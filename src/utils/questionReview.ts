import { attemptKey, findAttempt, indexBankQuestions, mergeRoundHistory } from "./questionAttempts";
import { isInstant } from "./recordDates";
import { calcNextReviewDate, EBBINGHAUS_INTERVALS } from "../db/studySeed";
import type { QuestionAttempt, QuestionBankPack } from "../types/questionBank";
import type { MistakeItem, MistakeMastery, MistakeReasonTag, StudyState } from "../types/study";
import { findOriginalBankQuestion, mistakeReviewBankDescription } from "./mistakeReviewBank";

export function updateQuestionBanks(state: StudyState, questionBanks: QuestionBankPack[]): StudyState {
  const ids = indexBankQuestions(questionBanks);
  const questionAttempts = Object.fromEntries(Object.entries(state.questionAttempts).filter(([, attempt]) =>
    ids.get(attempt.bankId)?.has(attempt.questionId)));
  return { ...state, questionBanks, questionAttempts };
}

function compareAttemptDates(first: string, second: string) {
  const firstTime = Date.parse(first);
  const secondTime = Date.parse(second);
  return Number.isFinite(firstTime) && Number.isFinite(secondTime)
    ? firstTime - secondTime : first.localeCompare(second);
}

export function applyQuestionAttempts(state: StudyState, attempts: QuestionAttempt[], today: string): StudyState {
  const questionAttempts = { ...state.questionAttempts };
  const mistakeCards = state.mistakes.filter((mistake) => mistake.cardType !== "memorize");
  const originals = new Map(mistakeCards.map((mistake) => [
    mistake.id, findOriginalBankQuestion(mistake, state.questionBanks),
  ]));
  const latestDerived = new Map<string, string>();
  for (const bank of state.questionBanks) {
    for (const question of bank.questions) {
      if (!question.sourceMistakeId) continue;
      const prior = findAttempt(state.questionAttempts, bank.id, question.id).item;
      if (prior?.bankId !== bank.id || prior.questionId !== question.id) continue;
      const latest = latestDerived.get(question.sourceMistakeId);
      if (latest === undefined || compareAttemptDates(prior.updatedAt, latest) > 0) {
        latestDerived.set(question.sourceMistakeId, prior.updatedAt);
      }
    }
  }
  const reviewed = new Map<string, QuestionAttempt>();
  const submissions = attempts.flatMap((attempt) => {
    const question = state.questionBanks.find((bank) => bank.id === attempt.bankId)
      ?.questions.find((item) => item.id === attempt.questionId);
    return question?.practiceSource ? [attempt, { ...attempt, ...question.practiceSource }] : [attempt];
  });
  let changed = false;
  for (const attempt of submissions) {
    const bank = state.questionBanks.find((item) => item.id === attempt.bankId);
    const question = bank?.questions.find((item) => item.id === attempt.questionId);
    if (!bank || !question || !isInstant(attempt.updatedAt)) continue;
    const { key, item: prior } = findAttempt(questionAttempts, bank.id, question.id);
    if (prior && compareAttemptDates(attempt.updatedAt, prior.updatedAt) <= 0) continue;
    const attemptCount = (prior?.attemptCount ?? 0) + 1;
    const history = mergeRoundHistory(prior?.roundHistory);
    const round = history.reduce((next, row) => Math.max(next, row.round + 1), attemptCount);
    const roundHistory = mergeRoundHistory(history, [{
      round, isCorrect: attempt.isCorrect, answeredAt: attempt.updatedAt,
    }]);
    questionAttempts[key] = {
      ...attempt, attemptCount, roundHistory, lastAnsweredAt: attempt.updatedAt,
      wrongCount: (prior?.wrongCount ?? 0) + Number(!attempt.isCorrect),
    };
    changed = true;
    for (const mistake of mistakeCards) {
      const origin = originals.get(mistake.id);
      const derived = question.sourceMistakeId === mistake.id;
      if (!derived && (question.sourceMistakeId || origin?.bankId !== bank.id || origin.question.id !== question.id)) continue;

      const lastDerived = latestDerived.get(mistake.id);
      if (lastDerived !== undefined && compareAttemptDates(attempt.updatedAt, lastDerived) <= 0) continue;
      const original = origin && findAttempt(questionAttempts, origin.bankId, origin.question.id);
      const originalAttempt = original?.item;
      if (derived && original && originalAttempt) {
        if (compareAttemptDates(attempt.updatedAt, originalAttempt.updatedAt) <= 0) continue;
        questionAttempts[original.key] = {
          ...originalAttempt, isCorrect: attempt.isCorrect, updatedAt: attempt.updatedAt,
          lastAnsweredAt: originalAttempt.lastAnsweredAt ?? originalAttempt.updatedAt,
        };
      }
      if (derived) latestDerived.set(mistake.id, attempt.updatedAt);
      const earlier = reviewed.get(mistake.id);
      if (!earlier || compareAttemptDates(attempt.updatedAt, earlier.updatedAt) > 0) {
        reviewed.set(mistake.id, attempt);
      }
    }
  }
  if (!changed) return state;
  const mistakes = state.mistakes.map((mistake): MistakeItem => {
    const attempt = reviewed.get(mistake.id);
    if (!attempt || (attempt.isCorrect && mistake.mastery === "mastered")) return mistake;
    const correct = attempt.isCorrect;
    const reviewStage = correct ? Math.min(EBBINGHAUS_INTERVALS.length - 1, (mistake.reviewStage || 0) + 1) : 0;
    return {
      ...mistake, reviewStage, mastery: correct ? (reviewStage >= 4 ? "mastered" : "reviewing") : "unmastered",
      reviewCount: (mistake.reviewCount || 0) + 1,
      lastReviewedAt: today, updatedAt: attempt.updatedAt,
      masteredAt: correct && reviewStage >= 4 ? attempt.updatedAt : undefined,
      nextReviewDate: correct ? calcNextReviewDate(reviewStage, today) : today,
    };
  });
  return { ...state, questionAttempts, mistakes };
}

export function updateMistakes(state: StudyState, mistakes: MistakeItem[], updatedAt: string): StudyState {
  const byId = new Map(mistakes.map((mistake) => [mistake.id, mistake]));
  const mistakeCards = state.mistakes.filter((mistake) => mistake.cardType !== "memorize");
  const removed = new Set(mistakeCards.filter((mistake) => {
    const next = byId.get(mistake.id);
    return !next || next.cardType === "memorize";
  }).map((mistake) => mistake.id));
  const retired = mistakeCards.filter((mistake) => !byId.has(mistake.id) ||
    (byId.get(mistake.id)?.cardType !== "memorize" && mistake.mastery !== "mastered" &&
      byId.get(mistake.id)?.mastery === "mastered"));
  if (!retired.length && !removed.size) return { ...state, mistakes };

  const retiredIds = new Set(retired.map((mistake) => mistake.id));
  const origins = new Set(retired.flatMap((mistake) => {
    const origin = findOriginalBankQuestion(mistake, state.questionBanks);
    return origin ? [JSON.stringify([origin.bankId, origin.question.id])] : [];
  }));
  const questionAttempts = { ...state.questionAttempts };
  for (const bank of state.questionBanks) {
    for (const question of bank.questions) {
      const { key, item: attempt } = findAttempt(questionAttempts, bank.id, question.id);
      if (attempt?.bankId !== bank.id || attempt.questionId !== question.id) continue;
      const linked = question.sourceMistakeId
        ? retiredIds.has(question.sourceMistakeId)
        : origins.has(JSON.stringify([bank.id, question.id]));
      if (linked && compareAttemptDates(updatedAt, attempt.updatedAt) >= 0) {
        questionAttempts[key] = { ...attempt, isCorrect: true, updatedAt,
          lastAnsweredAt: attempt.lastAnsweredAt ?? attempt.updatedAt };
      }
    }
  }
  const next = { ...state, mistakes, questionAttempts };
  if (!removed.size) return next;

  return updateQuestionBanks(next, state.questionBanks.map((bank) => {
    const questions = bank.questions.filter((question) => !question.sourceMistakeId || !removed.has(question.sourceMistakeId));
    if (questions.length === bank.questions.length) return bank;
    const description = bank.description === mistakeReviewBankDescription(bank.questions.length)
      ? mistakeReviewBankDescription(questions.length) : bank.description;
    return { ...bank, questions, description };
  }));
}

type MistakeBatchAction = { kind: "master" } | { kind: "delete" } |
  { kind: "reason"; reason: MistakeReasonTag } | { kind: "knowledge"; point: string };

export function editMistakeBatch(
  items: MistakeItem[], ids: ReadonlySet<string>, action: MistakeBatchAction, today: string, updatedAt: string,
): MistakeItem[] {
  if (action.kind === "delete") return items.filter(({ id }) => !ids.has(id));
  return items.map((item) => {
    if (!ids.has(item.id)) return item;
    if (action.kind === "master" && item.mastery !== "mastered") {
      return { ...item, mastery: "mastered", nextReviewDate: calcNextReviewDate(5, today), updatedAt,
        masteredAt: updatedAt, lastProgressAt: item.cardType === "memorize" ? updatedAt : item.lastProgressAt };
    }
    if (action.kind === "reason" && item.cardType !== "memorize" && !item.reasonTags.includes(action.reason)) {
      return { ...item, reasonTags: [...item.reasonTags, action.reason], updatedAt };
    }
    if (action.kind === "knowledge" && action.point.trim() && !item.knowledgePoints?.includes(action.point.trim())) {
      return { ...item, knowledgePoints: [...(item.knowledgePoints ?? []), action.point.trim()], updatedAt };
    }
    return item;
  });
}

export function getMistakeMasteredAt(previous: MistakeItem, mastery: MistakeMastery, updatedAt: string) {
  if (mastery !== "mastered") return undefined;
  return previous.mastery === "mastered" ? previous.masteredAt : updatedAt;
}

export interface MistakeReviewUndo {
  previous: MistakeItem;
  applied: MistakeItem;
  attempts: { key: string; previous?: QuestionAttempt; applied: QuestionAttempt }[];
}

export function applyMistakeReview(state: StudyState, previous: MistakeItem, applied: MistakeItem, updatedAt: string) {
  if (state.mistakes.find(({ id }) => id === previous.id) !== previous) return null;
  const next = updateMistakes(state, state.mistakes.map((item) => item === previous ? applied : item), updatedAt);
  const undo: MistakeReviewUndo = {
    previous,
    applied,
    attempts: next.questionAttempts === state.questionAttempts ? [] : Object.entries(next.questionAttempts).flatMap(([key, attempt]) => {
      const prior = state.questionAttempts[key];
      return prior !== attempt ? [{ key, previous: prior, applied: attempt }] : [];
    }),
  };
  return { state: next, undo };
}

export function undoMistakeReview(state: StudyState, undo: MistakeReviewUndo): StudyState {
  if (state.mistakes.find(({ id }) => id === undo.applied.id) !== undo.applied) return state;
  let questionAttempts = state.questionAttempts;
  for (const { key, previous, applied } of undo.attempts) {
    if (questionAttempts[key] !== applied) continue;
    if (questionAttempts === state.questionAttempts) questionAttempts = { ...questionAttempts };
    if (previous) questionAttempts[key] = previous;
    else delete questionAttempts[key];
  }
  return {
    ...state, questionAttempts,
    mistakes: state.mistakes.map((item) => item === undo.applied ? undo.previous : item),
  };
}

export function buildQuestionAccuracy(
  banks: QuestionBankPack[], attempts: Record<string, QuestionAttempt>, mistakes: MistakeItem[] = [],
) {
  const categories = ["政治", "英语", "数学", "专业课", "通用", "其他"] as const;
  const mistakesById = new Map(mistakes.filter((mistake) => mistake.cardType !== "memorize").map((mistake) => [mistake.id, mistake]));
  const originals = new Map<string, typeof categories[number]>();
  for (const bank of banks) {
    const cat = categories.find((category) => category === bank.subjectCategory) ?? "其他";
    for (const question of bank.questions) {
      if (!question.sourceMistakeId && !question.practiceSource) originals.set(attemptKey(bank.id, question.id), cat);
    }
  }
  const questions = new Map<string, { cat: string; attempt?: QuestionAttempt }>();
  for (const bank of banks) {
    const cat = categories.find((category) => category === bank.subjectCategory) ?? "其他";
    for (const question of bank.questions) {
      const mistake = question.sourceMistakeId && mistakesById.get(question.sourceMistakeId);
      const source = question.practiceSource;
      const practiceKey = source && attemptKey(source.bankId, source.questionId);
      const mistakeKey = mistake && mistake.sourceBankId && mistake.sourceQuestionId
        ? attemptKey(mistake.sourceBankId, mistake.sourceQuestionId) : undefined;
      const originalKey = practiceKey && originals.has(practiceKey) ? practiceKey : mistakeKey;
      const originalCategory = originalKey ? originals.get(originalKey) : undefined;
      const key = originalCategory && originalKey ? originalKey : attemptKey(bank.id, question.id);
      const candidate = findAttempt(attempts, bank.id, question.id).item;
      const attempt = candidate?.bankId === bank.id && candidate.questionId === question.id && candidate.attemptCount > 0
        ? candidate : undefined;
      const existing = questions.get(key);
      if (!existing || (attempt && (!existing.attempt || compareAttemptDates(attempt.updatedAt, existing.attempt.updatedAt) >= 0))) {
        questions.set(key, { cat: originalCategory ?? cat, attempt });
      }
    }
  }
  return categories.map((cat) => {
    const rows = [...questions.values()].filter((item) => item.cat === cat);
    const attempted = rows.filter((item) => item.attempt).length;
    const correct = rows.filter((item) => item.attempt?.isCorrect).length;
    return { cat, totalQuestions: rows.length, attempted, correct,
      accuracy: attempted ? Math.round(correct / attempted * 100) : null,
      coveragePct: rows.length ? Math.round(attempted / rows.length * 100) : 0 };
  });
}
