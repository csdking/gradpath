import { getTodayStr } from "../db/studySeed";
import type { DailyTimeBlock, ScheduleTask, StudyState } from "../types/study";

export type ScheduleState = Pick<StudyState, "tasks" | "dailyBlocks">;
export type PlanningUpdate = (state: StudyState) => { state: StudyState; message?: string };
export type BlockId = () => string;
export type TimeRange = { start: number; end: number };
export type WindowPreference = "morning" | "afternoon" | "evening" | "any";

export const DAY_MS = 86_400_000;
export const DAY_WINDOW = { start: 480, end: 1350 };
export const MEALS: TimeRange[] = [{ start: 735, end: 825 }, { start: 1080, end: 1140 }];

// 科目归档后原日程会解除 ID 绑定。仅识别带有完整科目名前缀的系统排程。
export function isArchivedPlan(item: Pick<DailyTimeBlock, "subjectId" | "title" | "subjectCategory">,
  archived: StudyState["archivedExamSubjects"]) {
  return archived?.some(subject => item.subjectId ? item.subjectId === subject.id
    : item.subjectCategory === subject.category && item.title.startsWith(subject.name + " · ")) ?? false;
}

export function earliestStudyMinute(date: string, now = new Date()) {
  if (date !== getTodayStr(now)) return 0;
  return now.getHours() * 60 + (Math.floor(now.getMinutes() / 5) + 1) * 5;
}

export function dateNumber(date: string | undefined): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const value = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(value) && new Date(value).toISOString().startsWith(date) ? value : null;
}

export function shiftPlanningDate(date: string, days: number): string {
  const value = dateNumber(date);
  return value === null ? date : new Date(value + days * DAY_MS).toISOString().slice(0, 10);
}

export function timeToMinutes(time: string): number {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

export function minutesToTime(minutes: number): string {
  const value = Math.max(0, Math.min(1439, Math.round(minutes)));
  return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
}

export function blockRange(block: DailyTimeBlock): TimeRange {
  return { start: timeToMinutes(block.startTime), end: timeToMinutes(block.endTime) };
}

export function blockMinutes(block: DailyTimeBlock): number {
  const { start, end } = blockRange(block);
  return end > start ? end - start : 0;
}

export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.end > a.start && b.end > b.start && a.start < b.end && b.start < a.end;
}

function freeRanges(window: TimeRange, occupied: TimeRange[]): TimeRange[] {
  let cursor = window.start;
  const result: TimeRange[] = [];
  for (const range of occupied.filter((r) => r.start < r.end).sort((a, b) => a.start - b.start)) {
    if (range.end <= cursor || range.start >= window.end) continue;
    if (range.start > cursor) result.push({ start: cursor, end: range.start });
    cursor = Math.max(cursor, range.end);
  }
  if (cursor < window.end) result.push({ start: cursor, end: window.end });
  return result;
}

const PREFERRED_WINDOWS = {
  morning: { start: 0, end: 720 },
  afternoon: { start: 720, end: 1080 },
  evening: { start: 1080, end: 1440 },
};

export function findTimeSlot(
  window: TimeRange, occupied: TimeRange[], duration: number,
  { prefer = "any", nearest }: { prefer?: WindowPreference; nearest?: number } = {},
): TimeRange | undefined {
  if (!(duration > 0) || !(window.end > window.start)) return undefined;
  const gaps = freeRanges(window, occupied);
  if (prefer !== "any") {
    const preferred = PREFERRED_WINDOWS[prefer];
    for (const gap of gaps) {
      const start = Math.max(gap.start, preferred.start);
      if (start + duration <= Math.min(gap.end, preferred.end)) return { start, end: start + duration };
    }
  }
  const starts = gaps.filter((gap) => gap.end - gap.start >= duration).map((gap) =>
    nearest === undefined ? gap.start : Math.max(gap.start, Math.min(nearest, gap.end - duration)));
  if (nearest !== undefined) starts.sort((a, b) => Math.abs(a - nearest) - Math.abs(b - nearest) || a - b);
  const start = starts[0];
  return start === undefined ? undefined : { start, end: start + duration };
}

export function buffered(range: TimeRange, minutes = 10): TimeRange {
  return { start: range.start - minutes, end: range.end + minutes };
}

export function taskMinutes(task: ScheduleTask): number {
  const value = task.estimatedMinutes;
  return Number.isFinite(value) && value > 0 ? Math.max(15, Math.min(180, Math.round(value))) : 45;
}

export function linkedBlocks(blocks: DailyTimeBlock[], taskId: string): DailyTimeBlock[] {
  return blocks.filter((block) => block.linkedTaskId === taskId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

export function clearMissingTaskLinks(blocks: DailyTimeBlock[], tasks: ScheduleTask[]): DailyTimeBlock[] {
  const ids = new Set(tasks.map((task) => task.id));
  let changed = false;
  const next = blocks.map((block) => {
    if (block.linkedTaskId === undefined || (typeof block.linkedTaskId === "string" &&
        block.linkedTaskId.trim() && ids.has(block.linkedTaskId))) return block;
    changed = true;
    const { linkedTaskId: _link, ...unlinked } = block;
    return unlinked;
  });
  return changed ? next : blocks;
}

export function setBlockCompleted<T extends ScheduleState>(state: T, blockId: string, completed?: boolean): T {
  const block = state.dailyBlocks.find((item) => item.id === blockId);
  if (!block || block.completed === completed) return state;
  const dailyBlocks = state.dailyBlocks.map((item) =>
    item.id === blockId ? { ...item, completed: completed ?? !item.completed } : item);
  const tasks = block.linkedTaskId ? state.tasks.map((task) => {
    if (task.id !== block.linkedTaskId) return task;
    const done = dailyBlocks.every((item) => item.linkedTaskId !== task.id || item.completed);
    return task.completed === done ? task : { ...task, completed: done };
  }) : state.tasks;
  return { ...state, dailyBlocks, tasks };
}

export function setTaskCompleted<T extends ScheduleState>(state: T, taskId: string, completed?: boolean): T {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) return state;
  const done = completed ?? !task.completed;
  return {
    ...state,
    tasks: state.tasks.map((item) => item.id === taskId ? { ...item, completed: done } : item),
    dailyBlocks: state.dailyBlocks.map((block) =>
      block.linkedTaskId === taskId && block.completed !== done ? { ...block, completed: done } : block),
  };
}

export function removeScheduleTask<T extends ScheduleState>(state: T, taskId: string): T {
  const tasks = state.tasks.filter((task) => task.id !== taskId);
  return { ...state, tasks, dailyBlocks: clearMissingTaskLinks(state.dailyBlocks, tasks) };
}

export function updateScheduleBlocks<T extends ScheduleState>(state: T, blocks: DailyTimeBlock[]): T {
  if (blocks === state.dailyBlocks) return state;
  const currentByTask = new Map<string, DailyTimeBlock[]>();
  const affected = new Set<string>();
  const nextById = new Map(blocks.map((block) => [block.id, block]));
  for (const block of state.dailyBlocks) {
    const next = nextById.get(block.id);
    if (block.linkedTaskId && (next?.linkedTaskId !== block.linkedTaskId || next.completed !== block.completed)) {
      affected.add(block.linkedTaskId);
    }
  }
  const dailyBlocks = clearMissingTaskLinks(blocks, state.tasks);
  if (!affected.size) return { ...state, dailyBlocks };
  for (const block of dailyBlocks) {
    if (!block.linkedTaskId || !affected.has(block.linkedTaskId)) continue;
    const group = currentByTask.get(block.linkedTaskId) ?? [];
    group.push(block);
    currentByTask.set(block.linkedTaskId, group);
  }
  return { ...state, dailyBlocks, tasks: state.tasks.map((task) => {
    const group = currentByTask.get(task.id);
    if (!affected.has(task.id) || !group?.length) return task;
    const completed = group.every((block) => block.completed);
    return task.completed === completed ? task : { ...task, completed };
  }) };
}

export function scheduleTaskInFirstSlot(state: ScheduleState, taskId: string, today: string, id: BlockId, notBefore = 0) {
  const task = state.tasks.find((item) => item.id === taskId);
  const existing = linkedBlocks(state.dailyBlocks, taskId);
  if (existing.length) return { kind: "existing" as const, block: existing.find((b) => !b.completed) ?? existing[0] };
  if (!task || task.completed) return { kind: "unavailable" as const };
  const date = dateNumber(task.date) !== null && task.date > today ? task.date : today;
  const occupied = [
    ...MEALS,
    ...state.dailyBlocks.filter((block) => block.date === date && blockMinutes(block) > 0).map(blockRange),
  ].map((range) => buffered(range));
  const start = date === today ? Math.max(DAY_WINDOW.start, notBefore) : DAY_WINDOW.start;
  const slot = findTimeSlot({ ...DAY_WINDOW, start }, occupied, taskMinutes(task));
  if (!slot) return { kind: "full" as const, date };
  const block: DailyTimeBlock = {
    id: id(), date, linkedTaskId: task.id, subjectId: task.subjectId,
    startTime: minutesToTime(slot.start), endTime: minutesToTime(slot.end),
    title: task.title, subjectCategory: task.subjectCategory, source: "manual", completed: false, note: task.note,
  };
  return { kind: "created" as const, block };
}
