import type { StudyState, SubjectItem } from "../types/study";
import { examSubjectKey } from "./examScheme";
import { getRetestSchemeKey, getRetestSchemeScores, saveRetestSchemeScores } from "./examScoreLedger";
import { resolveRetestContext } from "./retestAdvisor";

export function applySubjectChanges(state: StudyState, subjects: SubjectItem[], archive = state.archivedExamSubjects ?? []): StudyState {
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const removed = state.subjects.filter((subject) => !byId.has(subject.id));
  const archived = new Map(archive.filter((subject) => !byId.has(subject.id)).map((subject) => [subject.id, subject]));
  for (const subject of removed) archived.set(subject.id, subject);

  const rebind = <T extends { subjectId?: string; subjectCategory: string }>(item: T): T => {
    if (!item.subjectId) return item;
    const subject = byId.get(item.subjectId);
    return subject ? { ...item, subjectCategory: subject.category } : { ...item, subjectId: undefined };
  };

  let { retestPrep } = state;
  if (!state.activeGoal) {
    const schemeFor = (items: SubjectItem[]) =>
      resolveRetestContext(items, state.userProfile.targetMajorQuery, retestPrep.disciplineKey).scheme;
    const prior = schemeFor(state.subjects);
    const next = schemeFor(subjects);
    const priorKey = getRetestSchemeKey(prior);
    const nextKey = getRetestSchemeKey(next);
    if (priorKey !== nextKey) {
      const priorScores = getRetestSchemeScores(retestPrep, prior);
      const saved = retestPrep.scoresByScheme?.[nextKey] ?? {};
      const migrated: Record<string, number | null> = {};
      for (const paper of next) {
        const key = examSubjectKey(paper);
        if (saved[key] === null || (Number.isFinite(saved[key]) && saved[key]! >= 0 && saved[key]! <= paper.fullScore)) continue;
        const oldPaper = prior.find((old) => paper.id ? old.id === paper.id : examSubjectKey(old) === key);
        if (!oldPaper) continue;
        const value = priorScores[examSubjectKey(oldPaper)];
        // Keep out-of-range scores on the previous scheme, without silently scaling them.
        migrated[key] = value != null && value <= paper.fullScore && value >= 0 ? value : null;
      }
      if (Object.keys(migrated).length) retestPrep = saveRetestSchemeScores(retestPrep, next, migrated);
    }
  }

  return {
    ...state, subjects, retestPrep, archivedExamSubjects: [...archived.values()],
    tasks: state.tasks.map(rebind),
    dailyBlocks: state.dailyBlocks.map(rebind),
    pastPapers: state.pastPapers.map(rebind),
    questionBanks: state.questionBanks.map((bank) =>
      bank.examSubjectId && !byId.has(bank.examSubjectId) ? { ...bank, examSubjectId: undefined } : bank),
  };
}
