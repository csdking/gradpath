import type { StudyState, SubjectCategory } from "../types/study";
import { dateNumber, setBlockCompleted, shiftPlanningDate } from "./scheduleTimeline";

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

export function focusCalendar(today: string, history: StudyState["focusHistory"], stats: StudyState["focusStats"]) {
  const minutesOn = (date: string) => Math.max(history[date] ?? 0, stats.todayDate === date ? stats.todayMinutes : 0);
  const days = Array.from({ length: 84 }, (_, i) => {
    const date = shiftPlanningDate(today, i - 83);
    return { date, minutes: minutesOn(date) };
  });
  // A streak ending yesterday still counts until today is over.
  let streak = 0;
  const end = minutesOn(today) > 0 ? today : shiftPlanningDate(today, -1);
  if (dateNumber(end) !== null) {
    while (minutesOn(shiftPlanningDate(end, -streak)) > 0) streak++;
  }
  const last7DaysMin = days.slice(-7).reduce((sum, day) => sum + day.minutes, 0);
  return { days, streak, last7DaysMin };
}
