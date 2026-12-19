import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useTransientEscape } from "../hooks/useModalEscape";
import { getTodayStr } from "../db/studySeed";
import type {
  DailyTimeBlock,
  ExamMilestone,
  ScheduleTask,
} from "../types/study";
import { timeToMinutes } from "../utils/schedulePlanning";

interface ScheduleCalendarPanelProps {
  mode: "week" | "month";
  selectedDate: string;
  dailyBlocks: DailyTimeBlock[];
  tasks: ScheduleTask[];
  milestones: ExamMilestone[];
  onMoveTask: (id: string, date: string) => void;
  onPickDateForTimeline: (dateStr: string) => void;
}

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateSafe(dateStr: string): Date {
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function getMondayOfWeek(dateStr: string): Date {
  const d = parseDateSafe(dateStr);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function ScheduleCalendarPanel({
  mode,
  selectedDate,
  dailyBlocks,
  tasks,
  milestones,
  onMoveTask,
  onPickDateForTimeline,
}: ScheduleCalendarPanelProps) {
  const today = getTodayStr();
  const [anchorDate, setAnchorDate] = useState(selectedDate || today);

  const [movingId, setMovingId] = useState<string | null>(null);
  const moving = tasks.find((task) => task.id === movingId);
  useTransientEscape(() => setMovingId(null), Boolean(moving) && mode === "week");
  const dragging = useRef<string | null>(null);
  const [dropDate, setDropDate] = useState("");
  const linked = useMemo(() => new Set(dailyBlocks.map((block) => block.linkedTaskId)), [dailyBlocks]);
  const finishMove = (date?: string) => {
    const id = dragging.current ?? movingId;
    if (id && date) onMoveTask(id, date);
    dragging.current = null;
    setMovingId(null);
    setDropDate("");
  };

  // 按日期建立索引提高渲染效率
  const dataByDate = useMemo(() => {
    const blocksMap = new Map<string, DailyTimeBlock[]>();
    const tasksMap = new Map<string, ScheduleTask[]>();
    const msMap = new Map<string, ExamMilestone[]>();

    for (const b of dailyBlocks) {
      const list = blocksMap.get(b.date) ?? [];
      list.push(b);
      blocksMap.set(b.date, list);
    }
    for (const list of blocksMap.values()) {
      list.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    }

    for (const t of tasks) {
      const list = tasksMap.get(t.date) ?? [];
      list.push(t);
      tasksMap.set(t.date, list);
    }

    for (const m of milestones) {
      const list = msMap.get(m.date) ?? [];
      list.push(m);
      msMap.set(m.date, list);
    }

    return { blocksMap, tasksMap, msMap };
  }, [dailyBlocks, tasks, milestones]);

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(anchorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return {
        dateStr: formatDate(d),
        weekday: WEEKDAY_LABELS[i],
        dayNum: d.getDate(),
        monthNum: d.getMonth() + 1,
      };
    });
  }, [anchorDate]);

  const monthCells = useMemo(() => {
    const base = parseDateSafe(anchorDate);
    const year = base.getFullYear();
    const month = base.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1; // 0=Mon
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

    return {
      year,
      month: month + 1,
      cells: Array.from({ length: totalCells }, (_, i) => {
        const d = new Date(year, month, 1 - startWeekday + i);
        return {
          dateStr: formatDate(d),
          dayNum: d.getDate(),
          inCurrentMonth: d.getMonth() === month,
        };
      }),
    };
  }, [anchorDate]);

  const handleShift = (dir: -1 | 1) => {
    const base = parseDateSafe(anchorDate);
    if (mode === "week") {
      base.setDate(base.getDate() + dir * 7);
    } else {
      base.setDate(1);
      base.setMonth(base.getMonth() + dir);
    }
    setAnchorDate(formatDate(base));
  };

  return (
    <div className="study-panel p-4">
      {/* 头部翻页条 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <CalendarDays className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {mode === "week"
                ? `本周学习周视图（${weekDays[0].dateStr} ~ ${weekDays[6].dateStr}）`
                : `${monthCells.year}年${monthCells.month}月 · 考研月历视图`}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === "week" ? "拖动待办改期，或先点待办再点目标日期。已排时间块的待办请在时间轴调整。" : "选择日期可添加时间块、待办或查看时间轴"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleShift(-1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {mode === "week" ? "上一周" : "上个月"}
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(today)}
            className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            {mode === "week" ? "回本周" : "回本月"}
          </button>
          <button
            type="button"
            onClick={() => handleShift(1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {mode === "week" ? "下一周" : "下个月"}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {mode === "week" ? (
        /* 周视图 7 列网格 */
        <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-7">
          {moving && (
            <div className="col-span-full flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
              <span className="min-w-0 flex-1 truncate" role="status">请选择目标日期 · {moving.title}</span>
              <button type="button" className="font-semibold" onClick={() => finishMove()}>取消改期</button>
            </div>
          )}
          {weekDays.map((day) => {
            const dayBlocks = dataByDate.blocksMap.get(day.dateStr) ?? [];
            const dayTasks = dataByDate.tasksMap.get(day.dateStr) ?? [];
            const blockLimit = dayTasks.some((task) => !task.completed) ? 2 : 4;
            const dayMilestones = dataByDate.msMap.get(day.dateStr) ?? [];
            const isToday = day.dateStr === today;
            const isSelected = day.dateStr === selectedDate;
            return (
              <div key={day.dateStr} data-day={day.dateStr}
                onDragOver={(event) => {
                  if (!dragging.current) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropDate(day.dateStr);
                }}
                onDrop={(event) => {
                  if (!dragging.current) return;
                  event.preventDefault();
                  finishMove(day.dateStr);
                }}
                className={`week-day relative flex min-w-0 flex-col rounded-xl border p-2 transition hover:border-indigo-300 md:min-h-[250px] ${
                  dropDate === day.dateStr ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-400" :
                  isToday
                    ? "border-indigo-400 bg-indigo-50/40"
                    : isSelected
                      ? "border-indigo-200 bg-slate-50/80"
                      : "border-slate-200/80 bg-white"
                }`}
              >
                <button type="button" aria-label={moving ? `移至 ${day.dateStr}` : day.dateStr}
                  onClick={() => moving ? finishMove(day.dateStr) : onPickDateForTimeline(day.dateStr)}
                  className="w-full text-left after:absolute after:inset-0 after:rounded-xl">
                  <div className="flex flex-wrap items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <div className="text-[11px] font-medium text-slate-400">
                        {day.weekday}
                      </div>
                      <div className="text-sm font-bold text-slate-900">
                        {day.monthNum}/{day.dayNum}
                      </div>
                    </div>
                    {isToday && (
                      <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        今天
                      </span>
                    )}
                  </div>

                  {/* 里程碑 */}
                  {dayMilestones.map((ms) => (
                    <div
                      key={ms.id}
                      className="mt-2 flex items-start gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                    >
                      <Flag className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="line-clamp-2">{ms.title}</span>
                    </div>
                  ))}

                </button>
                {/* 待办任务 */}
                {dayTasks.length > 0 && (
                  <div className="mt-2 space-y-1 text-[11px] text-slate-500">
                    <div>待办 {dayTasks.filter((task) => task.completed).length}/{dayTasks.length} 项</div>
                    {dayTasks.filter((task) => !task.completed).map((task) => (
                      <button type="button" key={task.id} title={task.title}
                        disabled={linked.has(task.id)} draggable={!linked.has(task.id)}
                        aria-pressed={movingId === task.id}
                        onClick={() => {
                          if (moving && moving.date !== day.dateStr) finishMove(day.dateStr);
                          else setMovingId(movingId === task.id ? null : task.id);
                        }}
                        onDragStart={(event) => {
                          dragging.current = task.id;
                          event.dataTransfer.setData("text/plain", task.title);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => finishMove()}
                        className="week-task relative block w-full rounded-lg bg-indigo-50 p-1.5 text-left text-indigo-700 disabled:bg-slate-100 disabled:text-slate-500">
                        <span className="line-clamp-2 wrap-anywhere font-medium">{task.title}</span>
                        <span className="text-[10px]">{linked.has(task.id) ? "已排 · " : ""}{task.estimatedMinutes} 分钟</span>
                      </button>
                    ))}
                  </div>
                )}
                {/* 时间块列表 */}
                <div className="pointer-events-none mt-2 space-y-1.5">
                    {dayBlocks.slice(0, blockLimit).map((blk) => (
                      <div
                        key={blk.id}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] ${
                          blk.completed
                            ? "border-slate-100 bg-slate-50 text-slate-400 line-through"
                            : "border-slate-200/80 bg-white text-slate-800"
                        }`}
                      >
                        <div className="flex items-center gap-1 font-mono text-[10px] font-semibold text-indigo-600">
                          <Clock className="h-2.5 w-2.5" />
                          {blk.startTime}–{blk.endTime}
                        </div>
                        <div className="mt-0.5 line-clamp-1 font-medium">{blk.title}</div>
                      </div>
                    ))}
                    {dayBlocks.length > blockLimit && (
                      <div className="text-[10px] text-slate-400">
                        +{dayBlocks.length - blockLimit} 个时段...
                      </div>
                    )}
                </div>
                <div className="pointer-events-none mt-auto pt-3 text-right text-[11px] font-semibold text-indigo-600">
                  {moving ? "移到这里" : "日期操作 →"}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* 月历视图 7 列网格 */
        <div className="mt-4">
          <div className="grid grid-cols-7 gap-2 pb-2 text-center text-xs font-semibold text-slate-500">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthCells.cells.map((cell) => {
              const dayBlocks = dataByDate.blocksMap.get(cell.dateStr) ?? [];
              const dayTasks = dataByDate.tasksMap.get(cell.dateStr) ?? [];
              const dayMilestones = dataByDate.msMap.get(cell.dateStr) ?? [];
              const isToday = cell.dateStr === today;
              const isSelected = cell.dateStr === selectedDate;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  aria-label={cell.dateStr}
                  onClick={() => onPickDateForTimeline(cell.dateStr)}
                  className={`flex min-h-[96px] flex-col items-start justify-between rounded-xl border p-2 text-left transition hover:border-indigo-300 ${
                    !cell.inCurrentMonth
                      ? "border-slate-100 bg-slate-50/60 opacity-50"
                      : isToday
                        ? "border-indigo-400 bg-indigo-50/50"
                        : isSelected
                          ? "border-indigo-200 bg-slate-50"
                          : "border-slate-200/80 bg-white"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday
                          ? "bg-indigo-600 text-white"
                          : "text-slate-800"
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayBlocks.length > 0 && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                        {dayBlocks.length} 时段
                      </span>
                    )}
                  </div>

                  <div className="w-full space-y-1">
                    {dayMilestones.slice(0, 1).map((ms) => (
                      <div
                        key={ms.id}
                        className="truncate rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700"
                      >
                        {ms.title}
                      </div>
                    ))}
                    {dayTasks.length > 0 && (
                      <div className="truncate text-[10px] text-slate-500">
                        待办 {dayTasks.filter((t) => t.completed).length}/{dayTasks.length}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
