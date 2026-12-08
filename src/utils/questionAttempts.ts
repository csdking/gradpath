import type { QuestionAttempt, QuestionBankPack, QuestionRoundRecord } from "../types/questionBank";
import { isDay, isInstant } from "./recordDates";

export const ROUND_HISTORY_LIMIT = 10;

export function mergeRoundHistory(...histories: (QuestionRoundRecord[] | undefined)[]): QuestionRoundRecord[] {
  const byTime = new Map<number, QuestionRoundRecord>();
  for (const history of histories) {
    if (!Array.isArray(history)) continue;
    for (const row of history) {
      if (!row || !Number.isInteger(row.round) || row.round <= 0 ||
        typeof row.isCorrect !== "boolean" || !isInstant(row.answeredAt)) continue;
      const time = Date.parse(row.answeredAt);
      if (!byTime.has(time)) byTime.set(time, row);
    }
  }
  return [...byTime.entries()].sort(([a], [b]) => a - b).slice(-ROUND_HISTORY_LIMIT).map(([, row]) => row);
}

export function wasAnsweredWrong(attempt?: QuestionAttempt) {
  return !!attempt && (attempt.wrongCount > 0 ||
    (attempt.attemptCount > 0 && !attempt.isCorrect) ||
    (Array.isArray(attempt.roundHistory) && attempt.roundHistory.some((row) => row?.isCorrect === false)));
}

export function visibleQuestionRounds(attempt?: QuestionAttempt): QuestionRoundRecord[] {
  if (!attempt || attempt.attemptCount < 1) return [];
  if (attempt.roundHistory?.length) return mergeRoundHistory(attempt.roundHistory);
  if (attempt.lastAnsweredAt || (!isInstant(attempt.updatedAt) && !isDay(attempt.updatedAt))) return [];
  return [{ round: attempt.attemptCount, isCorrect: attempt.isCorrect, answeredAt: attempt.updatedAt }];
}

export function indexBankQuestions(banks: QuestionBankPack[]): Map<string, Set<string>> {
  return new Map(banks.map((bank) => [bank.id, new Set(bank.questions.map((question) => question.id))]));
}

export function attemptKey(bankId: string, questionId: string): string {
  const escape = (id: string) => id.replace(/%/g, "%25").replace(/:/g, "%3A");
  return `${escape(bankId)}::${escape(questionId)}`;
}

export function findAttempt(attempts: Record<string, QuestionAttempt>, bankId: string, questionId: string) {
  const matches = (attempt?: QuestionAttempt) => attempt?.bankId === bankId && attempt.questionId === questionId;
  const composite = attemptKey(bankId, questionId);
  if (matches(attempts[composite])) return { key: composite, item: attempts[composite] };
  const legacy = Object.prototype.hasOwnProperty.call(attempts, questionId) ? attempts[questionId] : undefined;
  if (legacy && matches(legacy)) return { key: questionId, item: legacy };
  return { key: legacy || questionId.includes("::") || questionId === "__proto__" ? composite : questionId, item: undefined };
}
