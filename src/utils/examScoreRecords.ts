import { matchExamSubjectFromTitle } from "./examScheme";
import type { MockExamRecord, PastPaperRecord, SubjectCategory, SubjectItem } from "../types/study";

export interface ExamScoreRecord {
  id: string;
  source: "subject_mock" | "bank_exam" | "past_paper";
  subjectId: string | null;
  subjectName: string;
  subjectCode?: string;
  subjectCategory: SubjectCategory;
  date: string;
  score: number;
  fullScore: number;
  title: string;
  durationMin: number;
  note: string;
  localMock?: MockExamRecord;
  pastPaper?: PastPaperRecord;
}

const normalizeTitle = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s/g, "");

export function getPaperScoreSource(paper: PastPaperRecord) {
  if (paper.recordType === "past_paper" || paper.recordType === "bank_exam") return paper.recordType;
  return paper.sourceBankId || /^(模考|整卷)\s*·/.test(paper.paperName) ? "bank_exam" : "past_paper";
}

export function findSubjectInCategory(subjects: SubjectItem[], category: SubjectCategory, subjectId?: string) {
  return subjects.find((subject) => subject.id === subjectId && subject.category === category);
}

function resolvePaperSubject(paper: PastPaperRecord, subjects: SubjectItem[]) {
  const explicit = findSubjectInCategory(subjects, paper.subjectCategory, paper.subjectId);
  if (explicit) return explicit;
  const categorySubjects = subjects.filter((subject) => subject.category === paper.subjectCategory);
  return matchExamSubjectFromTitle(categorySubjects, paper.subjectCategory, paper.paperName, paper.fullScore);
}

export function compareExamScoresNewest(a: ExamScoreRecord, b: ExamScoreRecord) {
  return b.date.localeCompare(a.date)
    || (b.localMock?.recordedAt ?? b.pastPaper?.recordedAt ?? "")
      .localeCompare(a.localMock?.recordedAt ?? a.pastPaper?.recordedAt ?? "");
}

export function aggregateExamScores(subjects: SubjectItem[], papers: PastPaperRecord[]): ExamScoreRecord[] {
  const local = subjects.flatMap((subject) => (subject.mockExams ?? []).map((mock): ExamScoreRecord => ({
    id: `mock:${subject.id}:${mock.id}`,
    source: "subject_mock",
    subjectId: subject.id,
    subjectName: subject.name,
    subjectCode: subject.code,
    subjectCategory: subject.category,
    date: mock.date,
    score: mock.score,
    fullScore: mock.fullScore,
    title: mock.title,
    durationMin: mock.durationMin,
    note: mock.note,
    localMock: mock,
  })));
  const external = papers.map((paper): ExamScoreRecord => {
    const subject = resolvePaperSubject(paper, subjects);
    return {
      id: `paper:${paper.id}`,
      source: getPaperScoreSource(paper),
      subjectId: subject?.id ?? null,
      subjectName: subject?.name ?? paper.subjectCategory,
      subjectCode: subject?.code,
      subjectCategory: subject?.category ?? paper.subjectCategory,
      date: paper.date,
      score: paper.score,
      fullScore: paper.fullScore,
      title: paper.paperName,
      durationMin: paper.durationMin,
      note: paper.note,
      pastPaper: paper,
    };
  }).sort(compareExamScoresNewest);
  const usedPapers = new Set<string>();
  const merge = (mock: ExamScoreRecord, paper: ExamScoreRecord) => {
    usedPapers.add(paper.id);
    return { ...mock, pastPaper: paper.pastPaper };
  };

  const localIdCounts = new Map<string, number>();
  for (const record of local) {
    const id = record.localMock!.id;
    localIdCounts.set(id, (localIdCounts.get(id) ?? 0) + 1);
  }
  // Pair direct record links before using session links.
  const explicitMatches = [
    (mock: MockExamRecord, paper: PastPaperRecord) => mock.sourcePastPaperId === paper.id,
    (mock: MockExamRecord, paper: PastPaperRecord) => paper.sourceMockExamId === mock.id
      && (Boolean(paper.subjectId) || localIdCounts.get(mock.id) === 1),
    (mock: MockExamRecord, paper: PastPaperRecord) => Boolean(mock.sourceSessionId && mock.sourceSessionId === paper.sourceSessionId),
  ];
  let linked = local;
  for (const matches of explicitMatches) {
    linked = linked.map((record) => {
      if (record.pastPaper) return record;
      const mock = record.localMock!;
      const match = external.find((candidate) => {
        const paper = candidate.pastPaper!;
        return !usedPapers.has(candidate.id)
          && paper.subjectCategory === record.subjectCategory
          && (!paper.subjectId || paper.subjectId === record.subjectId)
          && matches(mock, paper);
      });
      return match ? merge(record, match) : record;
    });
  }

  // Old backups have no link. Only pair one-to-one exact matches across stores.
  const fingerprint = (record: ExamScoreRecord) => JSON.stringify([
    record.subjectId, record.date, normalizeTitle(record.title).replace(/^模考·/, ""), record.score,
    record.fullScore, record.durationMin,
  ]);
  const externalBySignature = new Map<string, ExamScoreRecord[]>();
  for (const record of external) {
    const paper = record.pastPaper!;
    if (!record.subjectId || usedPapers.has(record.id) || paper.sourceMockExamId || paper.sourceSessionId) continue;
    const signature = fingerprint(record);
    const matches = externalBySignature.get(signature) ?? [];
    matches.push(record);
    externalBySignature.set(signature, matches);
  }
  const localCounts = new Map<string, number>();
  for (const record of local) {
    const signature = fingerprint(record);
    localCounts.set(signature, (localCounts.get(signature) ?? 0) + 1);
  }
  const merged = linked.map((record) => {
    if (record.pastPaper || record.localMock?.sourcePastPaperId || record.localMock?.sourceSessionId) return record;
    const signature = fingerprint(record);
    const matches = externalBySignature.get(signature);
    return localCounts.get(signature) === 1 && matches?.length === 1 ? merge(record, matches[0]) : record;
  });
  return [...merged, ...external.filter((record) => !usedPapers.has(record.id))].sort(compareExamScoresNewest);
}
