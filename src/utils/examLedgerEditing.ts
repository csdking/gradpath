import { examSubjectLabel } from "./examScheme";
import type { MockExamRecord, PastPaperRecord, StudyState, SubjectCategory, SubjectItem } from "../types/study";
import { aggregateExamScores, type ExamScoreRecord } from "./examScoreLedger";

export type LedgerEntryType = "mock" | "past_paper" | "bank_exam";

export type LedgerRequest = { create?: "mock" | "past_paper"; recordId?: string };

export const LEDGER_ENTRY_LABELS: Record<LedgerEntryType, string> = {
  mock: "模考",
  past_paper: "真题",
  bank_exam: "题库整卷",
};

export interface LedgerDraft {
  type: LedgerEntryType;
  subjectId: string | null;
  category: SubjectCategory;
  title: string;
  date: string;
  score: number;
  fullScore: number;
  durationMin: number;
  note: string;
}

type LedgerState = Pick<StudyState, "subjects" | "archivedExamSubjects" | "pastPapers">;

export function getLedgerDefaults(subject: Pick<SubjectItem, "code" | "name" | "fullScore">, type: LedgerEntryType) {
  return {
    title: `${examSubjectLabel(subject)} · ${LEDGER_ENTRY_LABELS[type]}`,
    fullScore: subject.fullScore,
  };
}

export function ledgerType(record: ExamScoreRecord): LedgerEntryType {
  return record.source === "subject_mock" ? "mock" : record.source;
}

function findEntry(state: LedgerState, key: string) {
  const record = aggregateExamScores([...state.subjects, ...(state.archivedExamSubjects ?? [])], state.pastPapers)
    .find(({ id }) => id === key);
  if (!record) throw new Error("这条成绩已变更，请关闭表单后重新打开");
  return record;
}

function removeEntry<T extends LedgerState>(state: T, record: ExamScoreRecord): T {
  const { localMock, pastPaper, subjectId } = record;
  const removeMock = (subject: SubjectItem) => subject.id === subjectId
    ? { ...subject, mockExams: (subject.mockExams ?? []).filter(({ id }) => id !== localMock?.id) }
    : subject;
  return {
    ...state,
    subjects: localMock ? state.subjects.map(removeMock) : state.subjects,
    ...(localMock && state.archivedExamSubjects && { archivedExamSubjects: state.archivedExamSubjects.map(removeMock) }),
    pastPapers: pastPaper ? state.pastPapers.filter(({ id }) => id !== pastPaper.id) : state.pastPapers,
  };
}

export function deleteLedgerEntry<T extends LedgerState>(state: T, key: string): T {
  return removeEntry(state, findEntry(state, key));
}

export function saveLedgerEntry<T extends LedgerState>(
  state: T, draft: LedgerDraft, identity: { key?: string; id: string; recordedAt: string },
): T {
  const previous = identity.key ? findEntry(state, identity.key) : undefined;
  const activeSubject = state.subjects.find(({ id }) => id === draft.subjectId);
  const archivedSubject = previous?.subjectId === draft.subjectId
    ? state.archivedExamSubjects?.find(({ id }) => id === draft.subjectId) : undefined;
  const subject = activeSubject ?? archivedSubject;
  if (draft.subjectId && !subject) throw new Error("所选科目已变更，请重新选择");
  if (draft.type === "mock" && !subject) throw new Error("请为模考成绩选择实际科目");
  if (!draft.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)
    || !Number.isFinite(draft.fullScore) || draft.fullScore <= 0
    || !Number.isFinite(draft.score) || draft.score < 0 || draft.score > draft.fullScore
    || !Number.isFinite(draft.durationMin) || draft.durationMin < 0) throw new Error("成绩、用时或日期无效");
  const next = previous ? removeEntry(state, previous) : state;
  const oldPaper = previous?.pastPaper;
  const oldMock = previous?.localMock;
  const originalId = oldMock?.id ?? oldPaper?.id;
  const common = {
    id: originalId ?? identity.id,
    recordedAt: (draft.type === "mock" ? oldMock?.recordedAt ?? oldPaper?.recordedAt : oldPaper?.recordedAt ?? oldMock?.recordedAt)
      ?? identity.recordedAt,
    sourceSessionId: oldPaper?.sourceSessionId ?? oldMock?.sourceSessionId,
    sourceBankId: oldPaper?.sourceBankId ?? oldMock?.sourceBankId,
    date: draft.date,
    score: draft.score,
    fullScore: draft.fullScore,
    durationMin: draft.durationMin,
    note: draft.note,
  };

  if (draft.type === "mock") {
    const mock: MockExamRecord = { ...common, title: draft.title };
    const store = activeSubject ? "subjects" : "archivedExamSubjects";
    const items = next[store] ?? [];
    if (items.find(({ id }) => id === subject?.id)?.mockExams?.some(({ id }) => id === mock.id)) {
      throw new Error("目标科目已有相同编号的成绩");
    }
    return {
      ...next,
      [store]: items.map((item) => item.id === subject?.id
        ? { ...item, mockExams: [mock, ...(item.mockExams ?? [])] }
        : item),
    };
  }

  const paper: PastPaperRecord = {
    ...common,
    recordType: draft.type,
    subjectId: subject?.id,
    subjectCategory: subject?.category ?? draft.category,
    paperName: draft.title,
    year: oldPaper?.year ?? Number(draft.date.slice(0, 4)),
    round: oldPaper?.round ?? "一刷",
    mistakeCount: oldPaper?.mistakeCount ?? 0,
  };
  if (next.pastPapers.some(({ id }) => id === paper.id)) throw new Error("台账已有相同编号的成绩");
  return { ...next, pastPapers: [paper, ...next.pastPapers] };
}
