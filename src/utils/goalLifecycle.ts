import type { StudyState } from "../types/study";
import type { University } from "../types/university";

export function reconcileActiveGoal(state: StudyState, universities: University[]): StudyState {
  const goal = state.activeGoal;
  const university = universities.find((item) => item.id === goal?.universityId);
  if (goal && university?.majors.some((major) => major.id === goal.majorId)) return state;

  const milestones = state.milestones.filter((item) =>
    item.id !== "goal-syllabus" && item.id !== "goal-retest" && !item.title.startsWith("【目标同步】"));
  return !goal && milestones.length === state.milestones.length ? state : { ...state, activeGoal: null, milestones };
}
