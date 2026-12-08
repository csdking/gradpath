import type { StudyState, SubjectCategory } from "../types/study";
import { setBlockCompleted } from "./scheduleTimeline";

export interface FocusBlockBinding {
  blockId: string;
  title: string;
  subjectId?: string;
}

export function claimCompletedPomodoro<T extends { endAt: number }>(
  active: { current: T | null }, session: T, now: number,
): boolean {
  if (active.current !== session || getPomodoroSecondsLeft(session.endAt, now) !== 0) return false;
  active.current = null;
  return true;
}

export function getPomodoroSecondsLeft(endAt: number, now: number): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000));
}

export function addFocusSession(
  state: StudyState,
  minutes: number,
  subject: SubjectCategory,
  today: string,
): StudyState {
  const focus = state.focusStats;
  const baseToday = focus.todayDate === today ? focus.todayMinutes : 0;
  const subjectMinutes = state.focusMinutesBySubject ?? {};
  return {
    ...state,
    focusStats: {
      todayDate: today,
      todayMinutes: baseToday + minutes,
      totalSessions: focus.totalSessions + 1,
      totalMinutes: focus.totalMinutes + minutes,
    },
    focusHistory: {
      ...state.focusHistory,
      [today]: Math.max(state.focusHistory[today] ?? 0, baseToday) + minutes,
    },
    focusMinutesBySubject: {
      ...subjectMinutes,
      [subject]: (subjectMinutes[subject] ?? 0) + minutes,
    },
  };
}

export function finishFocusSession(
  state: StudyState, minutes: number, subject: SubjectCategory, today: string, binding?: FocusBlockBinding,
) {
  const recorded = addFocusSession(state, minutes, subject, today);
  const subjectAvailable = !binding?.subjectId || recorded.subjects.some((item) => item.id === binding.subjectId);
  const block = binding && subjectAvailable && recorded.dailyBlocks.find((item) => item.id === binding.blockId && !item.completed);
  if (!block) return { state: recorded, checked: [] };
  const next = setBlockCompleted(recorded, block.id, true);
  const task = next.tasks.find((item) => item.id === block.linkedTaskId && item.completed);
  const wasDone = recorded.tasks.some((item) => item.id === block.linkedTaskId && item.completed);
  return { state: next, checked: task && !wasDone ? [block.title, task.title] : [block.title] };
}
