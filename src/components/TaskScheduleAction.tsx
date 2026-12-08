import { CalendarPlus, Link2 } from "lucide-react";
import type { DailyTimeBlock, ScheduleTask } from "../types/study";
import { linkedBlocks } from "../utils/scheduleTimeline";

export function TaskScheduleAction({ task, blocks, referenceDate, onSchedule, onOpen }: {
  task: ScheduleTask;
  blocks: DailyTimeBlock[];
  referenceDate: string;
  onSchedule: (id: string) => void;
  onOpen: (date: string) => void;
}) {
  const links = linkedBlocks(blocks, task.id);
  const buttonClass = "inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100";
  if (links.length) {
    return <div className="flex flex-wrap items-center gap-1">
      {links.map((block) => (
        <button type="button" className={buttonClass} key={block.id}
          onClick={() => onOpen(block.date)} title={block.date + " · " + block.title}>
          <Link2 className="h-3 w-3" />
          {block.date !== referenceDate && block.date + " "}{block.startTime}–{block.endTime}
        </button>
      ))}
    </div>;
  }
  if (task.completed) return null;
  return <button type="button" className={buttonClass} onClick={() => onSchedule(task.id)}>
    <CalendarPlus className="h-3 w-3" /> 排入日程
  </button>;
}

export function LinkedTaskBadge({ block, tasks }: { block: DailyTimeBlock; tasks: ScheduleTask[] }) {
  const task = block.linkedTaskId && tasks.find((item) => item.id === block.linkedTaskId);
  if (!task) return null;
  return <span title={task.title}
    className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
    <Link2 className="h-3 w-3" /> 待办
  </span>;
}
