import { examSubjectName } from "./examScheme";
import {
  blockMinutes, blockRange, buffered, earliestStudyMinute, dateNumber, DAY_MS, DAY_WINDOW, findTimeSlot, MEALS, minutesToTime,
  overlaps, shiftPlanningDate, taskMinutes, timeToMinutes,
  type BlockId, type ScheduleState, type TimeRange, type WindowPreference,
} from "./scheduleTimeline";
export {
  blockMinutes, blockRange, buffered, earliestStudyMinute, clearMissingTaskLinks, findTimeSlot, linkedBlocks, minutesToTime, overlaps,
  removeScheduleTask, scheduleTaskInFirstSlot, setBlockCompleted, setTaskCompleted, shiftPlanningDate, taskMinutes,
  timeToMinutes, updateScheduleBlocks, type PlanningUpdate, type TimeRange, type WindowPreference,
} from "./scheduleTimeline";
import { findAttempt } from "./questionAttempts";
import { EBBINGHAUS_INTERVALS } from "../db/studySeed";
import type { DailyStudyHours, DailyTimeBlock, MistakeItem, ScheduleTask, StudyStage, StudyState, SubjectCategory, SubjectItem } from "../types/study";
import { aggregateExamScores } from "./examScoreLedger";

export type ScheduleApplyMode = "replace_uncompleted" | "append";
export type PlanningStage = "基础" | "强化" | "提升" | "冲刺";
export type PlanningData = Pick<StudyState, "subjects" | "tasks"> & Partial<Pick<StudyState,
  "archivedExamSubjects" | "dailyBlocks" | "examTarget" | "milestones" | "mistakes" | "materials" | "pastPapers" |
  "questionBanks" | "questionAttempts" | "focusMinutesBySubject" | "userProfile" | "schedulePreferences">>;
const PRIORITY = { high: 0, medium: 1, low: 2 };

function compareTaskPriority(a: ScheduleTask, b: ScheduleTask) {
  return (PRIORITY[a.priority] ?? 1) - (PRIORITY[b.priority] ?? 1) || a.date.localeCompare(b.date);
}

export function getPlanningStage(examDate: string | undefined, date: string) {
  const exam = dateNumber(examDate);
  const target = dateNumber(date);
  const daysLeft = exam === null || target === null ? null : Math.max(0, (exam - target) / DAY_MS);
  const stage: PlanningStage = daysLeft === null ? "强化" :
    daysLeft > 180 ? "基础" : daysLeft > 90 ? "强化" : daysLeft > 30 ? "提升" : "冲刺";
  return { daysLeft, stage };
}

export function getNewSubjectStage(examDate: string | undefined, date: string): StudyStage {
  const { stage } = getPlanningStage(examDate, date);
  return stage === "提升" ? "真题" : stage;
}

export function swapAdjacentTimeBlocks(blocks: DailyTimeBlock[], id: string, direction: -1 | 1): DailyTimeBlock[] {
  const block = blocks.find((item) => item.id === id);
  if (!block || block.completed) return blocks;
  const day = blocks.filter((item) => item.date === block.date)
    .sort((left, right) => blockRange(left).start - blockRange(right).start);
  const neighbor = day[day.indexOf(block) + direction];
  if (!neighbor || neighbor.completed) return blocks;
  const first = direction === 1 ? block : neighbor;
  const second = direction === 1 ? neighbor : block;
  const left = blockRange(first);
  const right = blockRange(second);
  if (left.end <= left.start || right.end <= right.start || left.end > right.start ||
    ![left.start, left.end, right.start, right.end].every(Number.isFinite)) return blocks;
  const secondNew = { start: left.start, end: left.start + (right.end - right.start) };
  const firstNew = { start: right.end - (left.end - left.start), end: right.end };
  if (day.some((item) => item !== first && item !== second &&
    (overlaps(blockRange(item), firstNew) || overlaps(blockRange(item), secondNew)))) return blocks;
  return blocks.map((item) => {
    const range = item === first ? firstNew : item === second ? secondNew : undefined;
    return range ? { ...item, startTime: minutesToTime(range.start), endTime: minutesToTime(range.end) } : item;
  });
}

function mistakeDueDate(mistake: MistakeItem): string | undefined {
  if (dateNumber(mistake.nextReviewDate) !== null) return mistake.nextReviewDate;
  const reviewed = mistake.updatedAt?.slice(0, 10) || mistake.createdAt?.slice(0, 10);
  if (dateNumber(reviewed) === null) return undefined;
  const stage = Number.isFinite(mistake.reviewStage) ? Math.floor(mistake.reviewStage) : 0;
  const days = EBBINGHAUS_INTERVALS[Math.max(0, Math.min(EBBINGHAUS_INTERVALS.length - 1, stage))];
  return shiftPlanningDate(reviewed, days);
}

export function resolvePlanningSubject(
  subjects: SubjectItem[], category: string, subjectId?: string, detail?: string,
): SubjectItem | undefined {
  const candidates = subjects.filter((subject) => subject.category === category);
  const explicit = subjects.find((subject) => subject.id === subjectId);
  if (explicit) return explicit;
  if (candidates.length === 1) return candidates[0];
  if (!detail?.trim()) return undefined;
  const matches = candidates.filter((subject) =>
    (subject.code && detail.includes(subject.code)) || detail.includes(subject.name) ||
    subject.topics.some((topic) => topic.title === detail));
  return matches.length === 1 ? matches[0] : undefined;
}

export function buildPlanningContext(data: PlanningData, date: string) {
  const { subjects, tasks, dailyBlocks = [], materials = [], mistakes = [], milestones = [],
    pastPapers = [], questionBanks = [], questionAttempts = {}, focusMinutesBySubject = {} } = data;
  const { daysLeft, stage } = getPlanningStage(data.examTarget?.date, date);
  const dueMistakes = mistakes.filter((mistake) => {
    const due = mistakeDueDate(mistake);
    return mistake.mastery !== "mastered" && due !== undefined && due <= date;
  });
  const dueByCategory: Partial<Record<SubjectCategory, number>> = {};
  const dueByReason: Record<string, number> = {};
  for (const mistake of dueMistakes) {
    dueByCategory[mistake.subjectCategory] = (dueByCategory[mistake.subjectCategory] ?? 0) + 1;
    for (const reason of new Set(mistake.reasonTags ?? [])) dueByReason[reason] = (dueByReason[reason] ?? 0) + 1;
  }
  const scheduledTaskIds = new Set(dailyBlocks.map((block) => block.linkedTaskId));
  const days = Array.from({ length: 8 }, (_, index) => {
    const day = shiftPlanningDate(date, index);
    const blocks = dailyBlocks.filter((block) => block.date === day);
    const dayTasks = tasks.filter((task) => task.date === day);
    return { date: day, blockMinutes: blocks.reduce((total, block) => total + blockMinutes(block), 0),
      taskCount: dayTasks.length, pendingTaskCount: dayTasks.filter((task) => !task.completed).length,
      unscheduledTaskMinutes: dayTasks.filter((task) => !task.completed && !scheduledTaskIds.has(task.id))
        .reduce((total, task) => total + taskMinutes(task), 0) };
  });
  const completedToday = dailyBlocks.filter((block) => block.date === date && block.completed);
  const categoryCompletedMinutes: Partial<Record<SubjectCategory, number>> = {};
  for (const block of completedToday) {
    const category = block.subjectCategory;
    if (category !== "通用" && category !== "休息") {
      categoryCompletedMinutes[category] = (categoryCompletedMinutes[category] ?? 0) + blockMinutes(block);
    }
  }
  const scores = aggregateExamScores(subjects, pastPapers);
  const bySubject = subjects.map((subject) => {
    const belongs = (category: string, subjectId?: string, detail?: string) =>
      resolvePlanningSubject(subjects, category, subjectId, detail)?.id === subject.id;
    const topics = subject.topics;
    const mastered = topics.filter((topic) => topic.status === "mastered").length;
    const inProgress = topics.filter((topic) => topic.status === "in_progress").length;
    const todo = topics.filter((topic) => topic.status === "todo").length;
    const masteryRate = topics.length ? mastered / topics.length : null;
    const nextTopic = topics.find((topic) => topic.status === "in_progress") ?? topics.find((topic) => topic.status === "todo");
    const latest = scores.find((score) => score.subjectId === subject.id && score.date <= date &&
      Number.isFinite(score.score) && Number.isFinite(score.fullScore) &&
      score.score >= 0 && score.score <= score.fullScore && score.fullScore > 0);
    const actualScore = latest ? Math.round(latest.score / latest.fullScore * subject.fullScore * 10) / 10 : null;
    const scoreGap = actualScore === null ? null : Math.round((subject.targetScore - actualScore) * 10) / 10;
    const completedMinutes = completedToday.filter((block) =>
      belongs(block.subjectCategory, block.subjectId, block.title)).reduce((sum, block) => sum + blockMinutes(block), 0);
    const inProgressMaterials = materials.filter((item) => item.status === "学习中" &&
      belongs(item.subjectCategory, undefined, item.title));
    let questionCount = 0;
    let attempted = 0;
    let correct = 0;
    for (const bank of questionBanks) {
      for (const question of bank.questions) {
        if (!belongs(question.subjectCategory, bank.examSubjectId, question.chapter + " " + bank.title) &&
            !(bank.examSubjectId === undefined && belongs(question.subjectCategory, undefined, question.chapter))) continue;
        questionCount += 1;
        const attempt = findAttempt(questionAttempts, bank.id, question.id).item;
        if (attempt?.bankId !== bank.id || attempt.attemptCount <= 0) continue;
        attempted += 1;
        correct += Number(attempt.isCorrect);
      }
    }
    const accuracy = attempted ? correct / attempted : null;
    const subjectDue = dueMistakes.filter((mistake) => {
      const bank = questionBanks.find((item) => item.id === mistake.sourceBankId);
      return belongs(mistake.subjectCategory, bank?.examSubjectId, mistake.chapter);
    });
    const weakness = Math.max(0, scoreGap ?? 0) / Math.max(1, subject.fullScore) * 100
      + (masteryRate === null ? 0 : (1 - masteryRate) * 20)
      + (accuracy === null ? 0 : (1 - accuracy) * 15) + Math.min(15, subjectDue.length * 3);
    return { subject, mastered, inProgress, todo, masteryRate, nextTopic, maintain: masteryRate === 1,
      actualScore, scoreGap, latestScoreDate: latest?.date, completedMinutes, inProgressMaterials,
      questionCount, attempted, unpracticed: questionCount - attempted, accuracy,
      dueMistakes: subjectDue.length, weakness,
      focusMinutes: subjects.filter((item) => item.category === subject.category).length === 1
        ? focusMinutesBySubject[subject.category] ?? 0 : null };
  });
  const weakSubjects = bySubject.filter(entry => entry.weakness > 0 && (
    entry.mastered + entry.inProgress > 0 || entry.dueMistakes > 0 || (entry.scoreGap ?? 0) > 0 ||
    (entry.accuracy !== null && entry.accuracy < 1)
  )).sort((a, b) => b.weakness - a.weakness);
  const overdueTasks = tasks.filter((task) => !task.completed && dateNumber(task.date) !== null && task.date < date)
    .sort(compareTaskPriority);
  return {
    date, examTarget: data.examTarget, daysLeft, stage, days,
    milestones: milestones.filter((item) => !item.completed && !item.done &&
      dateNumber(item.date) !== null && item.date >= date && item.date <= shiftPlanningDate(date, 14))
      .sort((a, b) => a.date.localeCompare(b.date)),
    bySubject, weakSubjects, dueMistakes, dueByCategory, dueByReason, overdueTasks,
    completedToday, categoryCompletedMinutes, focusMinutesBySubject,
    inProgressMaterials: materials.filter((item) => item.status === "学习中"),
  };
}

export type PlanningContext = ReturnType<typeof buildPlanningContext>;

export function retainedScheduleBlocks(blocks: DailyTimeBlock[], date: string, mode: ScheduleApplyMode, baseline = blocks) {
  const replaceable = new Set(baseline.filter((block) => block.date === date && !block.completed));
  return blocks.filter((block) =>
    mode === "append" || block.date !== date || block.completed || !replaceable.has(block));
}

export function eligibleSchedulingTasks(tasks: ScheduleTask[], date: string, retained: DailyTimeBlock[]) {
  const linked = new Set(retained.map((block) => block.linkedTaskId));
  const available = tasks.filter((task) => !task.completed && !linked.has(task.id));
  return [
    ...available.filter((task) => task.date === date).sort(compareTaskPriority),
    ...available.filter((task) => dateNumber(task.date) !== null && task.date < date).sort(compareTaskPriority).slice(0, 3),
  ];
}

export interface ScheduleConstraints {
  window: TimeRange;
  occupied: TimeRange[];
}

export function validateScheduleBlocks(
  candidates: DailyTimeBlock[], date: string, retained: DailyTimeBlock[], tasks: ScheduleTask[],
  constraints: ScheduleConstraints,
) {
  if (dateNumber(date) === null) return [];
  const knownTasks = new Set(eligibleSchedulingTasks(tasks, date, retained).map((task) => task.id));
  const occupied = [...constraints.occupied, ...retained.filter((block) => block.date === date).map(blockRange)];
  const ids = new Set(retained.map((block) => block.id));
  const keys = new Set(retained.filter((block) => block.date === date).map(scheduleBlockKey));
  const accepted: DailyTimeBlock[] = [];
  for (const block of candidates) {
    const range = blockRange(block);
    const key = scheduleBlockKey(block);
    if (block.date !== date || block.completed || !block.title.trim() ||
        !(range.start >= constraints.window.start && range.end <= constraints.window.end && range.start < range.end) ||
        ids.has(block.id) || keys.has(key) || occupied.some((other) => overlaps(range, other)) ||
        (block.linkedTaskId && !knownTasks.has(block.linkedTaskId))) continue;
    ids.add(block.id);
    keys.add(key);
    occupied.push(range);
    if (block.linkedTaskId) knownTasks.delete(block.linkedTaskId);
    accepted.push(block);
  }
  return accepted;
}

export function scheduleBlockKey(block: Pick<DailyTimeBlock, "linkedTaskId" | "subjectId" | "subjectCategory" | "title">) {
  return block.linkedTaskId ? "task:" + block.linkedTaskId :
    [block.subjectId ?? block.subjectCategory, block.title.trim()].join("\u0000");
}

export function applyGeneratedSchedule(
  state: ScheduleState, date: string, blocks: DailyTimeBlock[], mode: ScheduleApplyMode,
  constraints: ScheduleConstraints, baseline: DailyTimeBlock[],
) {
  const retained = retainedScheduleBlocks(state.dailyBlocks, date, mode, baseline);
  const accepted = validateScheduleBlocks(blocks, date, retained, state.tasks, constraints);
  return {
    blocks: accepted.length ? [...retained, ...accepted] : state.dailyBlocks,
    added: accepted.length, skipped: blocks.length - accepted.length,
  };
}

export type DailyTemplate = "intensive" | "balanced" | "light";
export const DAILY_TEMPLATES: { id: DailyTemplate; label: string; desc: string }[] = [
  { id: "intensive", label: "高效冲刺", desc: "长时段攻克各科重点" },
  { id: "balanced", label: "稳健均衡", desc: "各科推进下一章节" },
  { id: "light", label: "轻载恢复", desc: "短时段保持各科手感" },
];

export function subjectStudyTitle(entry: PlanningContext["bySubject"][number]) {
  return examSubjectName(entry.subject) + " · " + (entry.nextTopic?.title ?? (entry.maintain ? "保温巩固" : "梳理考试章节"));
}

export function preferredSubjectWindow(subject: SubjectItem): WindowPreference {
  if (subject.code === "199" || subject.category === "数学" || subject.category === "英语") return "morning";
  return subject.category === "政治" ? "evening" : "afternoon";
}

export function buildDailyTemplate(context: PlanningContext, template: DailyTemplate, id: BlockId): DailyTimeBlock[] {
  const seeds = { morning: 480, afternoon: 840, evening: 1150, any: 480 };
  const minutes = { intensive: 90, balanced: 60, light: 30 }[template];
  return [...context.bySubject].sort((a, b) =>
    Number(b.subject.fullScore > 150) - Number(a.subject.fullScore > 150) || b.weakness - a.weakness)
    .map((entry) => {
      const preferred = preferredSubjectWindow(entry.subject);
      const duration = minutes + (entry.subject.fullScore >= 150 && template !== "light" ? 15 : 0);
      const start = seeds[preferred];
      seeds[preferred] += duration + 10;
      return { id: id(), date: context.date, startTime: minutesToTime(start), endTime: minutesToTime(start + duration),
        title: subjectStudyTitle(entry), subjectId: entry.subject.id, subjectCategory: entry.subject.category,
        source: "template", completed: false, note: entry.nextTopic?.note || "" };
    });
}

export function replaceWithNearestBlocks(existing: DailyTimeBlock[], date: string, candidates: DailyTimeBlock[], notBefore = earliestStudyMinute(date), mode: ScheduleApplyMode = "replace_uncompleted") {
  const retained = retainedScheduleBlocks(existing, date, mode);
  const completed = retained.filter((block) => block.date === date);
  const occupied = [...MEALS, ...completed.map(blockRange)].map((range) => buffered(range));
  const accepted: DailyTimeBlock[] = [];
  for (const block of candidates) {
    const duration = blockMinutes(block);
    if (!duration) continue;
    const slot = findTimeSlot({ ...DAY_WINDOW, start: Math.max(DAY_WINDOW.start, notBefore) }, occupied, duration, { nearest: timeToMinutes(block.startTime) });
    if (!slot) continue;
    occupied.push(buffered(slot));
    // A copy represents another study session, independent of the original task.
    const { linkedTaskId: _link, ...copy } = block;
    accepted.push({ ...copy, date, startTime: minutesToTime(slot.start), endTime: minutesToTime(slot.end), completed: false });
  }
  return {
    blocks: accepted.length ? [...retained, ...accepted] : existing,
    added: accepted.length, skipped: candidates.length - accepted.length,
  };
}

export function copyPreviousSchedule(blocks: DailyTimeBlock[], date: string, id: BlockId) {
  const previous = shiftPlanningDate(date, -1);
  const copies = blocks.filter((block) => block.date === previous)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((block) => ({ ...block, id: id(), source: "template" as const }));
  return replaceWithNearestBlocks(blocks, date, copies);
}

export function buildWeeklyTasks(context: PlanningContext, tasks: ScheduleTask[], id: BlockId, notBefore = earliestStudyMinute(context.date)): ScheduleTask[] {
  if (context.daysLeft === 0) return [];
  const loads = context.days.slice(0, Math.min(7, context.daysLeft ?? 7)).map((day) => ({
    date: day.date,
    minutes: day.blockMinutes + day.unscheduledTaskMinutes + day.taskCount * 10,
  }));
  const endDate = loads[loads.length - 1].date;
  const existing = tasks.filter((task) => task.date >= context.date && task.date <= endDate);
  const keyFor = (task: Pick<ScheduleTask, "title" | "subjectId" | "subjectCategory">) =>
    [task.subjectId ?? task.subjectCategory, task.title.trim()].join("\u0000");
  const keys = new Set(existing.map(keyFor));
  const result: ScheduleTask[] = [];
  const add = (task: Omit<ScheduleTask, "id" | "date" | "completed">) => {
    const key = keyFor(task);
    if (keys.has(key) || existing.some((item) => !item.subjectId && item.subjectCategory === task.subjectCategory &&
        item.title.trim() === task.title)) return;
    keys.add(key);
    const day = loads.filter(item => item.date !== context.date || notBefore + task.estimatedMinutes <= DAY_WINDOW.end)
      .sort((a, b) => a.minutes - b.minutes || a.date.localeCompare(b.date))[0];
    if (!day) return;
    day.minutes += task.estimatedMinutes + 10;
    result.push({ ...task, id: id(), date: day.date, completed: false });
  };
  const orderedSubjects = context.stage === "基础"
    ? [...context.bySubject].sort((a, b) => Number(a.subject.category === "政治") - Number(b.subject.category === "政治"))
    : context.bySubject;
  for (const entry of orderedSubjects) {
    add({ title: subjectStudyTitle(entry), subjectId: entry.subject.id, subjectCategory: entry.subject.category,
      estimatedMinutes: entry.subject.fullScore >= 150 ? 65 : 45,
      priority: entry.maintain ? "low" : "medium", note: entry.nextTopic?.note || context.stage + "阶段复习" });
  }
  for (const entry of context.weakSubjects.slice(0, 2)) {
    add({ title: examSubjectName(entry.subject) + " · 薄弱项强化", subjectId: entry.subject.id, subjectCategory: entry.subject.category,
      estimatedMinutes: 45, priority: "high", note: entry.scoreGap !== null && entry.scoreGap > 0
        ? "最近折算分距目标 " + entry.scoreGap + " 分" : entry.nextTopic?.title ?? "回顾未掌握考点" });
  }
  if (context.dueMistakes.length) {
    add({ title: "本周到期错题复盘", subjectCategory: "通用", estimatedMinutes: Math.min(60, Math.max(20, context.dueMistakes.length * 5)),
      priority: "high", note: context.dueMistakes.length + " 道已到期未攻克错题" });
  }
  return result;
}

export function recommendScheduleIntensity(hours?: DailyStudyHours | number) {
  if (hours === "lt3" || hours === "3to5" || (typeof hours === "number" && hours <= 5)) return "light";
  if (hours === "gte10" || (typeof hours === "number" && hours >= 10)) return "intensive";
  return "balanced";
}

export function editLinkedScheduleTask<T extends ScheduleState>(state: T, updated: ScheduleTask): T {
  const existing = state.tasks.find((task) => task.id === updated.id);
  if (!existing) return state;
  const { title, subjectId, subjectCategory, note } = updated;
  return {
    ...state,
    tasks: state.tasks.map((task) => task.id === updated.id ? { ...updated, completed: task.completed } : task),
    dailyBlocks: state.dailyBlocks.map((block) => block.linkedTaskId === updated.id
      ? { ...block, title, subjectId, subjectCategory, note } : block),
  };
}

// Only move unbound tasks. Moving a linked time block needs a separate conflict check.
export function movePendingTask<T extends ScheduleState>(state: T, id: string, date: string): T {
  const task = state.tasks.find((item) => item.id === id);
  if (!task || task.completed || task.date === date || dateNumber(date) === null ||
      state.dailyBlocks.some((block) => block.linkedTaskId === id)) return state;
  return { ...state, tasks: state.tasks.map((item) => item.id === id ? { ...item, date } : item) };
}

export function spreadOverdue(planning: ReturnType<typeof buildPlanningContext>, blocks: DailyTimeBlock[]) {
  const linked = new Set(blocks.map((block) => block.linkedTaskId));
  const days = planning.days.slice(0, Math.min(3, planning.daysLeft ?? 3)).map((day) => ({
    date: day.date,
    minutes: day.blockMinutes + day.unscheduledTaskMinutes,
    tasks: [] as ScheduleTask[],
  }));
  if (!days.length) return days;
  for (const task of planning.overdueTasks) {
    if (linked.has(task.id)) continue;
    const day = days.reduce((a, b) => b.minutes < a.minutes ? b : a);
    day.tasks.push(task);
    day.minutes += taskMinutes(task);
  }
  return days.filter((day) => day.tasks.length);
}
