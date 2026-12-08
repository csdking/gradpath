import { examSubjectKey, legacyExamScheme, normalizeExamName, sameExamSubject, type ExamSubject } from "./examScheme";
import type { RetestPrepState, SubjectCategory, SubjectItem } from "../types/study";
import { compareExamScoresNewest, type ExamScoreRecord } from "./examScoreRecords";

export { aggregateExamScores, getPaperScoreSource, findSubjectInCategory, type ExamScoreRecord } from "./examScoreRecords";
export const EXAM_SCORE_ESTIMATE_FACTOR = 0.9;

export function buildExamScoreTrend(subjects: SubjectItem[], records: ExamScoreRecord[]) {
  const subjectIds = new Set(subjects.map((subject) => subject.id));
  const byDay = new Map<string, ExamScoreRecord[]>();
  for (const record of [...records].sort(compareExamScoresNewest)) {
    if (!record.subjectId || !subjectIds.has(record.subjectId)
      || !Number.isFinite(record.fullScore) || record.fullScore <= 0 || !Number.isFinite(record.score)) continue;
    const day = record.date.slice(0, 10);
    const rows = byDay.get(day) ?? [];
    rows.push(record);
    byDay.set(day, rows);
  }
  const latest = new Map<string, ExamScoreRecord>();
  return [...byDay.keys()].sort().map((date) => {
    // The ledger sorts newest first. Update oldest first within each day.
    for (const record of byDay.get(date)!.slice().reverse()) latest.set(record.subjectId!, record);
    let actualTotal = 0;
    const estimates: { subjectId: string; subjectName: string; score: number }[] = [];
    for (const subject of subjects) {
      const record = latest.get(subject.id);
      if (record) {
        actualTotal += subject.fullScore > 0 && subject.fullScore !== record.fullScore
          ? Math.round(record.score / record.fullScore * subject.fullScore)
          : record.score;
      }
      else estimates.push({
        subjectId: subject.id,
        subjectName: subject.name,
        score: Math.round(subject.targetScore * EXAM_SCORE_ESTIMATE_FACTOR),
      });
    }
    return {
      date,
      actualTotal,
      projectedTotal: actualTotal + estimates.reduce((sum, item) => sum + item.score, 0),
      coveredSubjects: latest.size,
      estimates,
    };
  });
}

export function latestRetestExamScores(records: ExamScoreRecord[]): { politics: number | null; english: number | null; math: number | null; major: number | null; count: number } | null;
export function latestRetestExamScores(records: ExamScoreRecord[], scheme: ExamSubject[]): { scores: Record<string, number>; count: number } | null;
export function latestRetestExamScores(records: ExamScoreRecord[], scheme?: ExamSubject[]) {
  const sorted = [...records].sort(compareExamScoresNewest);
  if (scheme) {
    const scores: Record<string, number> = {};
    for (const record of sorted) {
      if (!Number.isFinite(record.fullScore) || record.fullScore <= 0
        || !Number.isFinite(record.score) || record.score < 0 || record.score > record.fullScore) continue;
      const matches = scheme.filter((paper) => (
        /^[5-9]\d{2}$/.test(paper.code) && paper.code === record.subjectCode
        && normalizeExamName(paper.name) === normalizeExamName(record.subjectName)
      ) || sameExamSubject(paper, {
        id: record.subjectId ?? undefined,
        code: record.subjectCode ?? "",
        name: record.subjectName,
        category: record.subjectCategory,
        fullScore: record.fullScore,
      }));
      const titleMatches = scheme.filter((paper) => {
        const code: string[] = record.title.normalize("NFKC").match(/(?<![a-z0-9])\d{3}(?![a-z0-9])/gi) ?? [];
        const selfSet = /^[5-9]\d{2}$/.test(paper.code);
        const name = normalizeExamName(paper.name);
        return /^\d{3}$/.test(paper.code) && code.includes(paper.code)
          && (!selfSet || (name.length > 1 && normalizeExamName(record.title).includes(name)));
      });
      const categoryMatches = scheme.filter((paper) => paper.category === record.subjectCategory);
      const compatible = categoryMatches[0];
      const genericPaper = record.subjectName === record.subjectCategory && !record.subjectCode && !record.subjectId && !record.pastPaper?.subjectId;
      const paper = matches.length === 1 ? matches[0]
        : titleMatches.length === 1 && !record.subjectCode ? titleMatches[0]
        : matches.length === 0 && titleMatches.length === 0 && genericPaper && categoryMatches.length === 1
          && !(/^[5-9]\d{2}$/.test(compatible.code) && /(?<!\d)[1-9]\d{2}(?!\d)/.test(record.title))
          && (compatible.fullScore <= 150 || compatible.fullScore === record.fullScore) ? compatible : undefined;
      if (!paper) continue;
      const key = examSubjectKey(paper);
      scores[key] ??= Math.round(record.score / record.fullScore * paper.fullScore);
    }
    const count = Object.keys(scores).length;
    return count ? { scores, count } : null;
  }

  const pick = (category: SubjectCategory, fullScore: number) => {
    const record = sorted.find((row) => row.subjectCategory === category && row.fullScore > 0 && Number.isFinite(row.score));
    return record ? Math.round((record.score / record.fullScore) * fullScore) : null;
  };
  const scores = {
    politics: pick("政治", 100),
    english: pick("英语", 100),
    math: pick("数学", 150),
    major: pick("专业课", 150),
  };
  const count = Object.values(scores).filter((score) => score !== null).length;
  return count ? { ...scores, count } : null;
}

const legacyFields = ["politicsScore", "englishScore", "pro1Score", "pro2Score"] as const;

export function getRetestSchemeKey(scheme: ExamSubject[]) {
  return JSON.stringify(scheme.map((paper) => [examSubjectKey(paper), paper.fullScore]));
}

export function getRetestSchemeScores(state: RetestPrepState, scheme: ExamSubject[]) {
  const saved = state.scoresByScheme?.[getRetestSchemeKey(scheme)];
  if (saved) return saved;
  const isLegacyFour = scheme.length === 4
    && scheme.every((paper, index) => paper.fullScore === legacyExamScheme[index].fullScore);
  return Object.fromEntries(scheme.map((paper, index) => {
    let value: number | null = null;
    if (isLegacyFour) value = state[legacyFields[index]];
    else if (paper.category === "政治") value = state.politicsScore;
    else if (paper.category === "英语") value = state.englishScore;
    else if (paper.fullScore === 300 && state.pro2Score !== null && (state.pro1Score === null || state.pro2Score > 150)) value = state.pro2Score;
    return [examSubjectKey(paper), value != null && value <= paper.fullScore && value >= 0 ? value : null];
  }));
}

export function saveRetestSchemeScores(state: RetestPrepState, scheme: ExamSubject[], updates: Record<string, number | null>): RetestPrepState {
  return {
    ...state,
    scoresByScheme: {
      ...state.scoresByScheme,
      [getRetestSchemeKey(scheme)]: { ...getRetestSchemeScores(state, scheme), ...updates },
    },
  };
}

export function getRetestScoreRows(state: RetestPrepState, scheme: ExamSubject[]) {
  const scores = getRetestSchemeScores(state, scheme);
  return scheme.map((paper) => ({ ...paper, score: scores[examSubjectKey(paper)] ?? null }));
}

export function saveRetestScoreSource(state: RetestPrepState, scheme: ExamSubject[],
  updates: Record<string, number | null>, estimated: boolean) {
  const key = getRetestSchemeKey(scheme);
  const marked = new Set(state.estimatedScoresByScheme?.[key] ?? []);
  for (const [paper, value] of Object.entries(updates)) {
    if (estimated && value !== null) marked.add(paper);
    else marked.delete(paper);
  }
  return {
    ...saveRetestSchemeScores(state, scheme, updates),
    estimatedScoresByScheme: { ...state.estimatedScoresByScheme, [key]: [...marked] },
  };
}

export function getConfirmedRetestScoreRows(state: RetestPrepState, scheme: ExamSubject[]) {
  const keys = state.estimatedScoresByScheme?.[getRetestSchemeKey(scheme)];
  const estimated = new Set(Array.isArray(keys) ? keys : []);
  return getRetestScoreRows(state, scheme).map((paper) => ({
    ...paper, score: paper.score !== null && Number.isFinite(paper.score) && paper.score >= 0 &&
      paper.score <= paper.fullScore && !estimated.has(examSubjectKey(paper)) ? paper.score : null,
  }));
}

export function summarizeRetestScores(scores: { score: number | null; fullScore: number }[]) {
  let totalScore = 0;
  let entered = 0;
  for (const { score, fullScore } of scores) {
    if (score === null || !Number.isFinite(score) || score < 0 || score > fullScore) continue;
    totalScore += score;
    entered++;
  }
  return { totalScore, allEntered: scores.length > 0 && entered === scores.length };
}
