import type { QuestionAttempt } from "../types/questionBank";
import type { WorkspaceData } from "../types/study";
import { attemptKey, indexBankQuestions, mergeRoundHistory, wasAnsweredWrong } from "./questionAttempts";
import { mergeMentorTracking, normalizeAdjustmentSlots } from "./retestTracking";

function timestamp(item: object): number {
  const times = ["updatedAt", "recordedAt", "lastReviewedAt"].map((key) => {
    const value = Reflect.get(item, key);
    // Restrict parsing to ISO dates so the comparison is independent of browser locale.
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)
      ? Date.parse(value) : Number.NaN;
  });
  return Math.max(-Infinity, ...times.filter(Number.isFinite));
}

function latest<T extends object>(local: T, remote: T): T {
  return timestamp(remote) > timestamp(local) ? remote : local;
}

function union<T extends { id: string }>(local: readonly T[], remote: readonly T[], combine = latest<T>): T[] {
  const byId = new Map<string, T>();
  for (const item of local) {
    const prior = byId.get(item.id);
    byId.set(item.id, prior ? latest(prior, item) : item);
  }
  for (const item of remote) {
    const prior = byId.get(item.id);
    byId.set(item.id, prior ? combine(prior, item) : item);
  }
  return [...byId.values()];
}

function maxValues(local: Record<string, number> = {}, remote: Record<string, number> = {}): Record<string, number> {
  return Object.fromEntries([...new Set([...Object.keys(local), ...Object.keys(remote)])].sort().map((key) => [
    key, Math.max(Object.prototype.hasOwnProperty.call(local, key) ? local[key] : 0,
      Object.prototype.hasOwnProperty.call(remote, key) ? remote[key] : 0),
  ]));
}

function* allAttempts(workspace: WorkspaceData) {
  const questions = indexBankQuestions(workspace.questionBanks);
  for (const [key, attempt] of Object.entries(workspace.questionAttempts)) {
    if (attempt.bankId && attempt.questionId) {
      yield attempt;
      continue;
    }
    const questionId = attempt.questionId || key;
    const banks = [...questions].filter(([bankId, ids]) => (!attempt.bankId || bankId === attempt.bankId) && ids.has(questionId));
    if (banks.length === 1) yield { ...attempt, bankId: banks[0][0], questionId };
  }
}

/** Keep local ordering and settings. Remote additions append in their source order.
 * Equal or missing timestamps favor the local record. No deletion history is inferred. */
export function mergeWorkspaces(local: WorkspaceData, remote: WorkspaceData): WorkspaceData {
  const questionBanks = union(local.questionBanks, remote.questionBanks, (a, b) => {
    const winner = latest(a, b);
    const other = winner === a ? b : a;
    return { ...winner, questions: union(winner.questions, other.questions) };
  });
  const validQuestions = indexBankQuestions(questionBanks);
  const attempts = new Map<string, QuestionAttempt>();
  for (const row of [...allAttempts(local), ...allAttempts(remote)]) {
    if (!validQuestions.get(row.bankId)?.has(row.questionId)) continue;
    const key = attemptKey(row.bankId, row.questionId);
    const previous = attempts.get(key);
    const winner = previous ? latest(previous, row) : row;
    const history = mergeRoundHistory(winner.roundHistory, winner === row ? previous?.roundHistory : row.roundHistory);
    const wasWrong = wasAnsweredWrong(previous) || wasAnsweredWrong(row);
    attempts.set(key, {
      ...winner,
      attemptCount: Math.max(winner.attemptCount ?? 0, history.length),
      wrongCount: Math.max(winner.wrongCount ?? 0, Number(wasWrong)),
      ...(history.length ? { roundHistory: history } : {}),
    });
  }
  const mergedSubjects = union(
    [...local.subjects.map((subject) => ({ id: subject.id, subject, archived: false })),
      ...(local.archivedExamSubjects ?? []).map((subject) => ({ id: subject.id, subject, archived: true }))],
    [...remote.subjects.map((subject) => ({ id: subject.id, subject, archived: false })),
      ...(remote.archivedExamSubjects ?? []).map((subject) => ({ id: subject.id, subject, archived: true }))],
    (a, b) => {
      const winner = latest(a.subject, b.subject) === a.subject ? a : b;
      const other = winner === a ? b : a;
      return {
        ...winner,
        subject: {
          ...winner.subject,
          topics: union(winner.subject.topics, other.subject.topics),
          mockExams: union(winner.subject.mockExams, other.subject.mockExams),
        },
      };
    },
  );
  const focusHistory = maxValues(
    maxValues(local.focusHistory, local.focusStats.todayDate ? { [local.focusStats.todayDate]: local.focusStats.todayMinutes } : {}),
    maxValues(remote.focusHistory, remote.focusStats.todayDate ? { [remote.focusStats.todayDate]: remote.focusStats.todayMinutes } : {}),
  );
  const todayDate = [local.focusStats.todayDate, remote.focusStats.todayDate].sort()[1];
  return {
    ...local,
    universities: union(local.universities, remote.universities, (a, b) => {
      const winner = latest(a, b);
      const other = winner === a ? b : a;
      return { ...winner, majors: union(winner.majors, other.majors, (major, alternate) => ({
        ...major, stats: union(major.stats, alternate.stats),
      })) };
    }),
    subjects: mergedSubjects.filter((row) => !row.archived).map((row) => row.subject),
    archivedExamSubjects: mergedSubjects.filter((row) => row.archived).map((row) => row.subject),
    tasks: union(local.tasks, remote.tasks),
    dailyBlocks: union(local.dailyBlocks, remote.dailyBlocks),
    schedulePreferences: local.schedulePreferences ?? remote.schedulePreferences,
    retestPrep: {
      ...local.retestPrep,
      checklist: union(local.retestPrep.checklist, remote.retestPrep.checklist),
      ...mergeMentorTracking(local.retestPrep, remote.retestPrep),
      adjustmentSlots: normalizeAdjustmentSlots([...(local.retestPrep.adjustmentSlots ?? []), ...(remote.retestPrep.adjustmentSlots ?? [])]),
    },
    mistakes: union(local.mistakes, remote.mistakes),
    questionBanks,
    pastPapers: union(local.pastPapers, remote.pastPapers),
    materials: union(local.materials, remote.materials),
    milestones: union(local.milestones, remote.milestones),
    questionAttempts: Object.fromEntries(attempts),
    focusHistory,
    focusMinutesBySubject: maxValues(local.focusMinutesBySubject, remote.focusMinutesBySubject),
    focusStats: {
      todayDate,
      todayMinutes: focusHistory[todayDate] ?? 0,
      totalMinutes: Math.max(local.focusStats.totalMinutes, remote.focusStats.totalMinutes,
        Object.values(focusHistory).reduce((sum, minutes) => sum + minutes, 0)),
      totalSessions: Math.max(local.focusStats.totalSessions, remote.focusStats.totalSessions),
    },
  };
}
