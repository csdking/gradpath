import { createDefaultRetestPrepState } from "../db/studySeed";
import type { ExamMilestone, RetestChecklistItem, StudyState } from "../types/study";
import { parseLocalExamDate } from "./examMilestones";

export function restoreRetestChecklist(checklist: RetestChecklistItem[]) {
  const ids = new Set(checklist.map(({ id }) => id));
  const missing = createDefaultRetestPrepState().checklist.filter(({ id }) => !ids.has(id));
  return missing.length ? [...checklist, ...missing] : checklist;
}

export function moveRetestChecklistItem(checklist: RetestChecklistItem[], id: string, direction: -1 | 1) {
  const from = checklist.findIndex((item) => item.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= checklist.length) return checklist;
  const next = [...checklist];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function scheduleRetestChecklist(
  state: StudyState, ids: ReadonlySet<string>, today: string, updatedAt: string,
): StudyState {
  const fresh: ExamMilestone[] = [];
  const milestonesById = new Set(state.milestones.map(({ id }) => id));
  const checklist = state.retestPrep.checklist.map((item) => {
    if (!ids.has(item.id)) return item;
    const linkedMilestoneId = item.linkedMilestoneId ?? `retest-checklist:${item.id}`;
    if (!milestonesById.has(linkedMilestoneId)) {
      milestonesById.add(linkedMilestoneId);
      fresh.push({
        id: linkedMilestoneId,
        title: `[复试] ${item.title}`,
        date: item.dueDate && parseLocalExamDate(item.dueDate) ? item.dueDate : today,
        completed: item.done,
        category: "复习里程碑",
        note: [item.category, item.tip, item.note].filter(Boolean).join(" · "),
      });
    }
    return item.linkedMilestoneId ? item : { ...item, linkedMilestoneId, updatedAt };
  });
  if (!fresh.length && checklist.every((item, index) => item === state.retestPrep.checklist[index])) return state;
  return { ...state, milestones: [...state.milestones, ...fresh], retestPrep: { ...state.retestPrep, checklist } };
}
