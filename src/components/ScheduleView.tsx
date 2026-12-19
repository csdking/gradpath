import { calcDaysUntilExam } from "../utils/examMilestones";
import {
  Bell,
  BellOff,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Edit3,
  Flag,
  Flame,
  Headphones,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import { isTopModal, useCaptureEscape, useModalEscape } from "../hooks/useModalEscape";
import {
  formatClock,
  POMODORO_PRESETS,
  type PomodoroController,
} from "../hooks/usePomodoro";
import {
  SUBJECT_CATEGORIES,
  type AiConfig,
  type DailyTimeBlock,
  type ExamMilestone,
  type FocusStats,
  type ScheduleTask,
  type SubjectCategory,
  type SubjectItem,
  type TaskPriority,
} from "../types/study";
import { AMBIENT_NOISE_PRESETS } from "../utils/ambientNoise";
import type { usePomodoroNoise } from "../hooks/usePomodoroNoise";
import { DailyPlannerPanel, TimeBlockFormModal } from "./DailyPlannerPanel";
import { ScheduleCalendarPanel } from "./ScheduleCalendarPanel";
import { TaskScheduleAction } from "./TaskScheduleAction";
import { ScheduleSubjectSelect } from "./ScheduleSubjectSelect";
import { movePendingTask, spreadOverdue, buildPlanningContext, buildWeeklyTasks, editLinkedScheduleTask, removeScheduleTask, updateScheduleBlocks, type PlanningData, type PlanningUpdate } from "../utils/schedulePlanning";

interface ScheduleViewProps {
  tasks: ScheduleTask[];
  dailyBlocks: DailyTimeBlock[];
  aiConfig: AiConfig;
  activeGoalInfo?: string;
  milestones: ExamMilestone[];
  focusStats: FocusStats;
  pomodoro: PomodoroController;
  ambientNoise: ReturnType<typeof usePomodoroNoise>;
  desktopOpen?: boolean;
  onToggleDesktop?: () => void;
  planningData: PlanningData;
  scheduleNavigation?: { date: string; focusTimer?: boolean };
  onConsumeScheduleNavigation: (request: { date: string; focusTimer?: boolean }) => void;
  onPomodoroCardVisible: (visible: boolean) => void;
  onUpdatePlanning: (update: PlanningUpdate) => void;
  onToggleBlock: (id: string) => void;
  onToggleTask: (id: string) => void;
  onScheduleTask: (id: string) => void;
  onOpenScheduleDate: (date: string) => void;
  onChangeMilestones: (next: ExamMilestone[], toastMsg?: string, editedId?: string) => void;
  onOpenAiConfig: () => void;
  onStartBlockFocus: (block: DailyTimeBlock) => void;
}

const PRIORITY_META: Record<TaskPriority, { label: string; cls: string }> = {
  high: { label: "高优", cls: "bg-rose-50 text-rose-700 border border-rose-200" },
  medium: { label: "常规", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  low: { label: "补充", cls: "bg-slate-100 text-slate-600" },
};

const TASK_CATEGORIES = [...SUBJECT_CATEGORIES, "通用"] as const;

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function ScheduleView({
  tasks,
  dailyBlocks,
  aiConfig,
  activeGoalInfo,
  milestones,
  focusStats,
  pomodoro,
  ambientNoise,
  desktopOpen,
  onToggleDesktop,
  planningData,
  scheduleNavigation,
  onConsumeScheduleNavigation,
  onPomodoroCardVisible,
  onUpdatePlanning,
  onToggleBlock,
  onToggleTask,
  onScheduleTask,
  onOpenScheduleDate,
  onChangeMilestones,
  onOpenAiConfig,
  onStartBlockFocus,
}: ScheduleViewProps) {
  const today = getTodayStr();
  const [plannerMode, setPlannerMode] = useState<
    "timeline" | "week" | "month" | "tasks"
  >("timeline");
  const [selectedDate, setSelectedDate] = useState(scheduleNavigation?.date ?? today);
  const timerCard = useRef<HTMLDivElement>(null);
  const timerOnToday = plannerMode === "timeline" && selectedDate === today;
  useLayoutEffect(() => {
    if (!scheduleNavigation) return;
    if (plannerMode !== "timeline" || selectedDate !== scheduleNavigation.date) {
      setSelectedDate(scheduleNavigation.date);
      setPlannerMode("timeline");
      return;
    }
    if (scheduleNavigation.focusTimer) {
      timerCard.current?.focus({ preventScroll: true });
      timerCard.current?.scrollIntoView({ block: "center" });
    }
    onConsumeScheduleNavigation(scheduleNavigation);
  }, [onConsumeScheduleNavigation, plannerMode, scheduleNavigation, selectedDate]);

  useLayoutEffect(() => {
    const card = timerCard.current;
    if (!timerOnToday || !card) return;
    const observer = new IntersectionObserver(([entry]) => {
      onPomodoroCardVisible(entry.isIntersecting && entry.intersectionRatio >= 0.65);
    }, { threshold: [0, 0.65] });
    observer.observe(card);
    return () => {
      observer.disconnect();
      onPomodoroCardVisible(false);
    };
  }, [onPomodoroCardVisible, timerOnToday]);

  const [calendarDate, setCalendarDate] = useState<string | null>(null);
  const [calendarBlockDate, setCalendarBlockDate] = useState<string | null>(null);
  const [calendarTask, setCalendarTask] = useState<ScheduleTask | null>(null);
  const calendarChooser = useRef<HTMLDivElement>(null);
  useCaptureEscape(() => setCalendarDate(null), calendarChooser, Boolean(calendarDate));
  const [taskFilter, setTaskFilter] = useState<"today" | "pending" | "completed">("today");

  // 快速新建任务表单状态（支持选日期）
  const [newTitle, setNewTitle] = useState("");
  const [newSubject, setNewSubject] = useState<Pick<ScheduleTask, "subjectCategory" | "subjectId">>({
    subjectCategory: "通用",
  });
  const [newDate, setNewDate] = useState(today);
  const [newMinutes, setNewMinutes] = useState("45");
  const [newPriority, setNewPriority] = useState<TaskPriority>("high");

  const [editingTask, setEditingTask] = useState<ScheduleTask | null>(null);
  const [milestoneModal, setMilestoneModal] = useState<{
    open: boolean;
    editing?: ExamMilestone;
  }>({ open: false });

  const {
    noiseState,
    syncNoiseWithPomodoro,
    setSyncNoiseWithPomodoro,
    noiseNotice,
    handleToggleNoise,
    handleSelectNoisePreset,
    handleVolumeChange,
  } = ambientNoise;

  // 阶段倒推周规划状态与方案计算
  const [weeklyPlanOpen, setWeeklyPlanOpen] = useState(false);

  const planning = useMemo(() => buildPlanningContext(planningData, today), [planningData, today]);
  const [spreadOpen, setSpreadOpen] = useState(false);
  const spread = useMemo(() => spreadOverdue(planning, dailyBlocks), [planning, dailyBlocks]);
  const suggestions = useMemo(() => {
    let index = 0;
    return buildWeeklyTasks(planning, tasks, () => String(++index));
  }, [planning, tasks]);

  const showPendingTasks = () => {
    setPlannerMode("tasks");
    setTaskFilter("pending");
  };

  const handleGenerateWeeklyPlanTasks = () => {
    showPendingTasks();
    onUpdatePlanning((state) => {
      const current = buildPlanningContext(state, today);
      const created = buildWeeklyTasks(current, state.tasks, () => generateId("task"));
      const message = created.length
        ? `已生成 ${created.length} 条本周待办${current.overdueTasks.length ? `，另有 ${current.overdueTasks.length} 条逾期可顺延` : ""}`
        : current.bySubject.length || current.dueMistakes.length
          ? "本周建议已在待办清单中" : "添加考试科目后即可生成本周任务";
      return { state: created.length ? { ...state, tasks: [...created, ...state.tasks] } : state, message };
    });
  };

  const applySpread = () => {
    const dates = new Map(spread.flatMap((day) => day.tasks.map((task) => [task.id, day.date] as const)));
    setSpreadOpen(false);
    showPendingTasks();
    onUpdatePlanning((state) => {
      const linked = new Set(state.dailyBlocks.map((block) => block.linkedTaskId));
      let count = 0;
      const tasks = state.tasks.map((task) => {
        const date = dates.get(task.id);
        if (!date || task.completed || task.date >= today || linked.has(task.id)) return task;
        count++;
        return { ...task, date };
      });
      return { state: { ...state, tasks }, message: `已分摊 ${count} 条逾期待办` };
    });
  };

  const handleRescheduleOverdue = () => {
    setSpreadOpen(false);
    showPendingTasks();
    onUpdatePlanning((state) => {
      const overdue = buildPlanningContext(state, today).overdueTasks;
      const ids = new Set(overdue.map((task) => task.id));
      return {
        state: overdue.length ? { ...state, tasks: state.tasks.map((task) =>
          ids.has(task.id) ? { ...task, date: today } : task) } : state,
        message: overdue.length ? `已将 ${overdue.length} 条逾期待办顺延至今天` : "当前没有逾期待办",
      };
    });
  };

  const todayStats = useMemo(() => {
    const todayTasks = tasks.filter((t) => t.date === today);
    const doneCount = todayTasks.filter((t) => t.completed).length;
    const totalEstMin = todayTasks.reduce((acc, t) => acc + t.estimatedMinutes, 0);
    return {
      total: todayTasks.length,
      doneCount,
      totalEstMin,
    };
  }, [tasks, today]);

  const visibleTasks = useMemo(() => {
    const priorityRank: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
    return tasks
      .filter((t) => {
        if (taskFilter === "today") return t.date === today;
        if (taskFilter === "pending") return !t.completed;
        return t.completed;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
  }, [tasks, taskFilter, today]);

  const sortedMilestones = useMemo(
    () => [...milestones].sort((a, b) => a.date.localeCompare(b.date)),
    [milestones],
  );

  const nextUpcomingMilestone = sortedMilestones.find(
    (m) => !m.completed && (calcDaysUntilExam(m.date) ?? -1) >= 0,
  );

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const task: ScheduleTask = {
      id: generateId("task"),
      title: newTitle.trim(),
      ...newSubject,
      date: newDate || today,
      estimatedMinutes: Math.max(5, Number.parseInt(newMinutes, 10) || 45),
      priority: newPriority,
      completed: false,
      note: "",
    };
    setNewTitle("");
    onUpdatePlanning((state) => ({ state: { ...state, tasks: [task, ...state.tasks] }, message: "已添加到复习清单" }));
  };

  const handleSaveTask = (updated: ScheduleTask) => {
    setEditingTask(null);
    onUpdatePlanning((state) => ({
      state: editLinkedScheduleTask(state, updated),
      message: "已更新复习任务",
    }));
  };

  const handleDeleteTask = (id: string) => {
    onUpdatePlanning((state) => ({ state: removeScheduleTask(state, id), message: "已移除任务" }));
  };

  const handleToggleMilestone = (id: string) => {
    const next = milestones.map((m) =>
      m.id === id ? { ...m, completed: !m.completed } : m,
    );
    onChangeMilestones(next);
  };

  const handleDeleteMilestone = (id: string) => {
    onChangeMilestones(
      milestones.filter((m) => m.id !== id),
      "已删除时间节点",
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            复习日程与专注计时
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            安排今日复习，跟踪全年关键节点。切换页面时，专注计时会继续。
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex max-w-full flex-nowrap items-center overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            {[
              { key: "timeline", label: "每日安排表" },
              { key: "week", label: "周视图" },
              { key: "month", label: "月历视图" },
              { key: "tasks", label: "待办清单" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setPlannerMode(tab.key as typeof plannerMode)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  plannerMode === tab.key
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-2 text-xs font-medium text-indigo-800">
            <CalendarCheck2 className="h-4 w-4 text-indigo-600" />
            <span>
              今日待办完成：{todayStats.doneCount}/{todayStats.total} 项
            </span>
          </div>
        </div>
      </div>

      {/* 阶段倒推周规划建议卡 */}
      <div className="mt-4 rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-bold text-indigo-700">
              {planning.daysLeft === 0 ? "已到初试日期，备考下一届请修改顶栏年份"
                : `${planning.stage}阶段 · ${planning.daysLeft === null ? "待设初试日期" : `距初试 ${planning.daysLeft} 天`}`}
            </span>
            <span className="font-medium text-slate-700">
              薄弱科目 {planning.weakSubjects.slice(0, 2).map((entry) => entry.subject.name).join("、") || "暂无"}
            </span>
            <span className="text-slate-600">到期错题 {planning.dueMistakes.length} 道</span>
            <span className="text-slate-600">逾期待办 {planning.overdueTasks.length} 条</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {spread.length > 0 && (
              <button type="button" aria-expanded={spreadOpen} onClick={() => setSpreadOpen(!spreadOpen)}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                {spreadOpen ? "收起分摊预览" : "分摊逾期待办"}
              </button>
            )}
            {planning.overdueTasks.length > 0 && (
              <button type="button" onClick={handleRescheduleOverdue}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                逾期待办顺延至今天
              </button>
            )}
            <button
              type="button"
              onClick={() => setWeeklyPlanOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {weeklyPlanOpen ? "收起周计划预览" : `查看 ${suggestions.length} 项建议`}
              {weeklyPlanOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleGenerateWeeklyPlanTasks}
              disabled={planning.daysLeft === 0}
              className="disabled:opacity-50 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              一键生成本周阶段任务
            </button>
          </div>
        </div>

        {spreadOpen && spread.length > 0 && (
          <section aria-label="逾期分摊预览" className="mt-3 rounded-2xl bg-indigo-50 p-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>按优先级分配到今天起三天内负担较轻的日期。跳过初试当天及以后、已绑定时间块的任务。</p>
              <button type="button" onClick={applySpread} className="rounded-xl bg-indigo-600 px-3 py-2 font-semibold text-white">确认分摊</button>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {spread.map((day) => (
                <div key={day.date} className="rounded-xl bg-white p-3">
                  <strong>{day.date.slice(5)} · 新增 {day.tasks.length} 项</strong>
                  <p className="mt-1 text-slate-500">含原安排约 {day.minutes} 分钟</p>
                  <ul className="mt-2 max-h-32 list-inside list-disc overflow-auto">
                    {day.tasks.map((task) => <li key={task.id}>{task.title}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
        {planning.milestones.length > 0 && (
          <p className="mt-2 text-xs text-slate-600">
            临近里程碑 · {planning.milestones.slice(0, 3).map((item) => `${item.date} ${item.title}`).join(" · ")}
          </p>
        )}
        {weeklyPlanOpen && (
          <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((sug) => (
              <div
                key={sug.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold text-indigo-700">{sug.subjectCategory}</span>
                  <span>
                    {sug.date} · {sug.estimatedMinutes} 分钟
                  </span>
                </div>
                <div className="mt-1 font-medium text-slate-800">{sug.title}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 上半区：周/月日历全宽展示，每日时间轴/待办清单与番茄钟左右分栏 */}
      {plannerMode === "week" || plannerMode === "month" ? (
        <div className="mt-5">
          <ScheduleCalendarPanel
            mode={plannerMode}
            selectedDate={selectedDate}
            dailyBlocks={dailyBlocks}
            tasks={tasks}
            milestones={milestones}
            onPickDateForTimeline={setCalendarDate}
            onMoveTask={(id, date) => onUpdatePlanning((state) => {
              const next = movePendingTask(state, id, date);
              return { state: next, message: next === state ? "待办未改期" : `已移至 ${date}` };
            })}
          />
        </div>
      ) : (
      <div className={`mt-5 grid grid-cols-1 gap-5 ${timerOnToday ? "lg:grid-cols-12" : ""}`}>
        {/* 左侧主面板 */}
        {plannerMode === "timeline" ? (
          <div className={timerOnToday ? "lg:col-span-7" : undefined}>
            <DailyPlannerPanel
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              dailyBlocks={dailyBlocks}
              tasks={tasks}
              aiConfig={aiConfig}
              activeGoalInfo={activeGoalInfo}
              planningData={planningData}
              onUpdatePlanning={onUpdatePlanning}
              onToggleBlock={onToggleBlock}
              onOpenAiConfig={onOpenAiConfig}
              onStartBlockFocus={onStartBlockFocus}
            />
          </div>
        ) : (
        <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">每日复习待办清单</h2>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {[
                { key: "today", label: "今日任务" },
                { key: "pending", label: "全部未完成" },
                { key: "completed", label: "已完成" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTaskFilter(tab.key as typeof taskFilter)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    taskFilter === tab.key
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* 快速添加任务栏（两行自适应，窄屏下输入不被挤压截断） */}
          <form
            onSubmit={handleAddTask}
            className="mt-4 space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
          >
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="输入复习任务（如：刷完2024年数二选择题）"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <ScheduleSubjectSelect categories={TASK_CATEGORIES} subjects={planningData.subjects}
                value={newSubject} onChange={setNewSubject}
                className="max-w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700" />
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
                title="计划日期"
              />
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={newMinutes}
                  onChange={(e) => setNewMinutes(e.target.value)}
                  className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
                  title="预计耗时(分钟)"
                />
                <span className="text-[11px] text-slate-500">分钟</span>
              </div>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
              >
                <option value="high">高优</option>
                <option value="medium">常规</option>
                <option value="low">补充</option>
              </select>
              <button
                type="submit"
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                添加
              </button>
            </div>
          </form>

          {/* 任务列表 */}
          <div className="mt-4 flex-1 space-y-2.5">
            {visibleTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
                当前分组下暂无任务，可在上方输入框快速新建。
              </div>
            ) : (
              visibleTasks.map((t) => {
                const pMeta = PRIORITY_META[t.priority] ?? PRIORITY_META.medium;
                return (
                  <div
                    key={t.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                      t.completed
                        ? "border-slate-100 bg-slate-50/50 opacity-75"
                        : "border-slate-200/80 bg-white hover:border-indigo-200"
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleTask(t.id)}
                        className="mt-0.5 shrink-0 text-indigo-600 transition hover:scale-110"
                        title={t.completed ? "标为未完成" : "标为已完成"}
                      >
                        {t.completed ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        ) : (
                          <Circle className="h-5 w-5 text-slate-300 hover:text-indigo-500" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium ${
                            t.completed ? "text-slate-400 line-through" : "text-slate-900"
                          }`}
                        >
                          {t.title}
                        </div>
                        {t.note && (
                          <div className="mt-0.5 text-xs text-slate-500">{t.note}</div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {t.subjectCategory}
                          </span>
                          <span className={`rounded px-2 py-0.5 font-medium ${pMeta.cls}`}>
                            {pMeta.label}
                          </span>
                          <span className="text-slate-400">
                            {t.date} · 预计 {t.estimatedMinutes} 分钟
                          </span>
                          <TaskScheduleAction task={t} blocks={dailyBlocks} referenceDate={today}
                            onSchedule={onScheduleTask} onOpen={onOpenScheduleDate} />
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingTask(t)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                        title="编辑任务"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(t.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除任务"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
        )}

        {/* 右侧番茄专注钟（使用全局状态，切页不中断） */}
        {timerOnToday && <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">考研番茄专注钟</h2>
              </div>
              <select
                value={pomodoro.focusSubject}
                onChange={(e) =>
                  pomodoro.setFocusSubject(e.target.value as SubjectCategory)
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {SUBJECT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    专注：{c}
                  </option>
                ))}
              </select>
            </div>

            {onToggleDesktop && <button type="button" onClick={onToggleDesktop} aria-pressed={desktopOpen}
              className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
              {desktopOpen ? "关闭悬浮番茄钟" : "打开桌面悬浮番茄钟"}
            </button>}

            {/* 预设档位 */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              {POMODORO_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => pomodoro.selectPreset(p.key)}
                  className={`rounded-xl py-2 text-xs font-semibold transition ${
                    pomodoro.presetKey === p.key
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* 大号倒计时展示区 */}
            <div ref={timerCard} tabIndex={-1} aria-label="完整番茄钟"
              data-running={pomodoro.running}
              className="focus-clock mt-5 rounded-2xl px-4 py-6 text-center text-white">
              <div className="text-xs font-medium text-indigo-200">
                {pomodoro.running
                  ? `正在专注 · ${pomodoro.focusSubject}`
                  : `${pomodoro.currentPreset.label} · ${pomodoro.isDirty ? "已暂停" : "准备就绪"}`}
              </div>
              {pomodoro.binding && <div className="mt-1 truncate text-sm" title={pomodoro.binding.title}>
                时间块 · {pomodoro.binding.title}
              </div>}
              <div className="mt-2 font-mono text-5xl font-bold tracking-wider">
                {formatClock(pomodoro.secondsLeft)}
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-indigo-400 transition-all"
                  style={{ width: `${pomodoro.elapsedPct}%` }}
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={pomodoro.toggleRunning}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
                >
                  {pomodoro.running ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      暂停
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      开始专注
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={pomodoro.reset}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  重置
                </button>
                {pomodoro.currentPreset.key !== "break5" && (
                  <button
                    type="button"
                    onClick={pomodoro.recordNow}
                    className="rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/30"
                    title="直接记入一次专注时长"
                  >
                    +记入一次
                  </button>
                )}
              </div>

              {/* 到点提醒开关（铃声 + 桌面通知） */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/20 bg-white/10 px-2 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={pomodoro.toggleSound}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                      pomodoro.soundEnabled
                        ? "bg-indigo-600 text-white hover:bg-indigo-700"
                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {pomodoro.soundEnabled ? (
                      <Volume2 className="h-3 w-3" />
                    ) : (
                      <VolumeX className="h-3 w-3" />
                    )}
                    到点铃声：{pomodoro.soundEnabled ? "开" : "关"}
                  </button>
                  <button
                    type="button"
                    onClick={pomodoro.testChime}
                    title="试听番茄钟完成提示音"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
                  >
                    试听
                  </button>
                </div>
                <button
                  type="button"
                  onClick={pomodoro.toggleDesktopNotify}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                    pomodoro.desktopNotifyEnabled
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {pomodoro.desktopNotifyEnabled ? (
                    <Bell className="h-3 w-3" />
                  ) : (
                    <BellOff className="h-3 w-3" />
                  )}
                  桌面通知：{pomodoro.desktopNotifyEnabled ? "开" : "关"}
                </button>
              </div>
            </div>

            {/* 离线白噪音自习室 */}
            <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Headphones className="h-3.5 w-3.5 text-indigo-600" />
                  <span>离线白噪音自习室</span>
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    零外链合成
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleNoise}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    noiseState.playing
                      ? "bg-indigo-600 text-white hover:bg-indigo-700"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {noiseState.playing ? (
                    <>
                      <Volume2 className="h-3 w-3" />
                      播放中（静音）
                    </>
                  ) : (
                    <>
                      <VolumeX className="h-3 w-3" />
                      开启环境音
                    </>
                  )}
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {AMBIENT_NOISE_PRESETS.map((p) => {
                  const selected = noiseState.preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={p.desc}
                      onClick={() => handleSelectNoisePreset(p.id)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                        selected
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
                <label className="flex items-center gap-2">
                  <span>音量</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(noiseState.volume * 100)}
                    onChange={(e) =>
                      handleVolumeChange(Number.parseInt(e.target.value, 10) / 100)
                    }
                    className="h-1.5 w-24 cursor-pointer accent-indigo-600"
                  />
                  <span className="w-7 font-mono text-[10px] text-slate-500">
                    {Math.round(noiseState.volume * 100)}%
                  </span>
                </label>

                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={syncNoiseWithPomodoro}
                    onChange={(e) => setSyncNoiseWithPomodoro(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-indigo-600"
                  />
                  <span>随番茄钟自动启停</span>
                </label>
              </div>

              {noiseNotice && (
                <div className="mt-2 text-[11px] text-amber-700">{noiseNotice}</div>
              )}
            </div>
          </div>

          {/* 专注累计统计 */}
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
            <div className="rounded-xl bg-amber-50/70 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                <Flame className="h-3.5 w-3.5" />
                今日已专注
              </div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {focusStats.todayMinutes}
                <span className="ml-1 text-xs font-normal text-slate-500">分钟</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">累计完成番茄</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {focusStats.totalSessions}
                <span className="ml-1 text-xs font-normal text-slate-500">
                  次（{focusStats.totalMinutes} 分钟）
                </span>
              </div>
            </div>
          </div>
        </div>}
      </div>
      )}

      {/* 下方：考研全年关键时间轴 */}
      <section className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">考研全年关键时间轴</h2>
            {nextUpcomingMilestone && (
              <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-xs font-semibold text-indigo-700">
                下一节点：{nextUpcomingMilestone.title}（还有{" "}
                {calcDaysUntilExam(nextUpcomingMilestone.date)} 天）
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMilestoneModal({ open: true })}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            新增时间节点
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {sortedMilestones.map((ms) => {
            const diff = calcDaysUntilExam(ms.date);
            const diffText =
              diff === null ? "日期无效" : diff > 0 ? `还有 ${diff} 天` : diff === 0 ? "就是今天" : `已过 ${Math.abs(diff)} 天`;
            return (
              <div
                key={ms.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  ms.completed
                    ? "border-slate-100 bg-slate-50/70"
                    : diff !== null && diff >= 0 && diff <= 21
                      ? "border-indigo-200 bg-indigo-50/40"
                      : "border-slate-200/80 bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {ms.date}
                    </span>
                    <div className="flex items-center gap-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          ms.category === "官方节点"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {ms.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMilestoneModal({ open: true, editing: ms })}
                        className="rounded p-0.5 text-slate-300 hover:text-indigo-600"
                        title="编辑节点"
                      >
                        <Edit3 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMilestone(ms.id)}
                        className="rounded p-0.5 text-slate-300 hover:text-rose-600"
                        title="删除节点"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <h3
                    className={`mt-2 text-sm font-bold ${
                      ms.completed ? "text-slate-400 line-through" : "text-slate-900"
                    }`}
                  >
                    {ms.title}
                  </h3>
                  {ms.note && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{ms.note}</p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                  <span
                    className={`font-semibold ${
                      ms.completed
                        ? "text-emerald-600"
                        : diff !== null && diff >= 0
                          ? "text-indigo-700"
                          : "text-slate-400"
                    }`}
                  >
                    {ms.completed ? "已完成" : diffText}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleMilestone(ms.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600"
                  >
                    {ms.completed ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        取消完成
                      </>
                    ) : (
                      <>
                        <Circle className="h-3.5 w-3.5" />
                        标记完成
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {calendarDate && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"
          onClick={() => setCalendarDate(null)}>
          <div ref={calendarChooser} data-capture-escape role="dialog" aria-modal="true" aria-label="日期快捷操作"
            onClick={(event) => event.stopPropagation()} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5">
            <h3 className="font-bold">{calendarDate}</h3>
            <div className="grid gap-2">
              <button type="button" autoFocus className="rounded-xl bg-indigo-50 p-2 text-sm font-medium text-indigo-700"
                onClick={() => { setCalendarBlockDate(calendarDate); setCalendarDate(null); }}>为该日添加时间块</button>
              <button type="button" className="rounded-xl bg-indigo-50 p-2 text-sm font-medium text-indigo-700"
                onClick={() => {
                  setCalendarTask({ id: generateId("task"), title: "", subjectCategory: "通用", date: calendarDate,
                    estimatedMinutes: 45, priority: "high", completed: false, note: "" });
                  setCalendarDate(null);
                }}>为该日添加待办</button>
              <button type="button" className="rounded-xl border border-slate-200 p-2 text-sm"
                onClick={() => { setSelectedDate(calendarDate); setPlannerMode("timeline"); setCalendarDate(null); }}>查看当天时间轴</button>
              <button type="button" className="rounded-xl border border-slate-200 p-2 text-sm"
                onClick={() => setCalendarDate(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
      {calendarBlockDate && <TimeBlockFormModal defaultDate={calendarBlockDate} existingBlocks={dailyBlocks}
        subjects={planningData.subjects} onClose={() => setCalendarBlockDate(null)} onSave={(block) => {
          setCalendarBlockDate(null);
          onUpdatePlanning((state) => ({ state: updateScheduleBlocks(state, [...state.dailyBlocks, block]), message: "已添加时间块" }));
        }} />}
      {calendarTask && <TaskEditModal initial={calendarTask} creating subjects={planningData.subjects}
        onClose={() => setCalendarTask(null)} onSave={(task) => {
          setCalendarTask(null);
          onUpdatePlanning((state) => ({ state: { ...state, tasks: [task, ...state.tasks] }, message: "已添加到复习清单" }));
        }} />}

      {editingTask && (
        <TaskEditModal
          initial={editingTask}
          subjects={planningData.subjects}
          onClose={() => setEditingTask(null)}
          onSave={handleSaveTask}
        />
      )}

      {milestoneModal.open && (
        <MilestoneModal
          initial={milestoneModal.editing}
          onClose={() => setMilestoneModal({ open: false })}
          onSave={(ms) => {
            const exists = milestones.some((item) => item.id === ms.id);
            const next = exists
              ? milestones.map((item) => (item.id === ms.id ? ms : item))
              : [...milestones, ms];
            setMilestoneModal({ open: false });
            onChangeMilestones(
              next,
              exists ? `已更新节点「${ms.title}」` : `已添加时间节点「${ms.title}」`,
              exists ? ms.id : undefined,
            );
          }}
        />
      )}
    </div>
  );
}

function TaskEditModal({
  initial,
  creating = false,
  subjects,
  onClose,
  onSave,
}: {
  initial: ScheduleTask;
  creating?: boolean;
  subjects: SubjectItem[];
  onClose: () => void;
  onSave: (task: ScheduleTask) => void;
}) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const submitted = useRef(false);
  const [title, setTitle] = useState(initial.title);
  const [subject, setSubject] = useState<Pick<ScheduleTask, "subjectCategory" | "subjectId">>({
    subjectCategory: initial.subjectCategory, subjectId: initial.subjectId,
  });
  const [date, setDate] = useState(initial.date);
  const [estimatedMinutes, setEstimatedMinutes] = useState(String(initial.estimatedMinutes));
  const [priority, setPriority] = useState<TaskPriority>(initial.priority);
  const [note, setNote] = useState(initial.note);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitted.current || !isTopModal(layer)) return;
    if (!title.trim()) return;
    submitted.current = true;
    onSave({
      ...initial,
      title: title.trim(),
      subjectCategory: subject.subjectCategory,
      subjectId: subject.subjectId,
      date: date || getTodayStr(),
      estimatedMinutes: Math.max(5, Number.parseInt(estimatedMinutes, 10) || 45),
      priority,
      note: note.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-labelledby="task-form-title"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 id="task-form-title" className="text-base font-bold text-slate-900">{creating ? "添加复习任务" : "编辑复习任务"}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5 px-6 py-5">
          <div>
            <label className="text-xs font-medium text-slate-700">任务内容 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">所属科目</label>
              <ScheduleSubjectSelect categories={TASK_CATEGORIES} subjects={subjects}
                value={subject} onChange={setSubject} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">计划日期</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">预计耗时（分钟）</label>
              <input
                type="number"
                min={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">优先级</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputCls}
              >
                <option value="high">高优</option>
                <option value="medium">常规</option>
                <option value="low">补充</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">任务备注</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {creating ? "确认添加" : "保存修改"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MilestoneModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: ExamMilestone;
  onClose: () => void;
  onSave: (ms: ExamMilestone) => void;
}) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const submitted = useRef(false);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(initial?.date ?? getTodayStr());
  const [category, setCategory] = useState<ExamMilestone["category"]>(
    initial?.category ?? "复习里程碑",
  );
  const [note, setNote] = useState(initial?.note ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitted.current || !isTopModal(layer)) return;
    if (!title.trim() || !date) return;
    submitted.current = true;
    onSave({
      id: initial?.id ?? generateId("ms"),
      title: title.trim(),
      date,
      category,
      completed: initial?.completed ?? false,
      note: note.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-labelledby="milestone-form-title"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 id="milestone-form-title" className="text-base font-bold text-slate-900">
            {initial ? "编辑考研时间节点" : "新增考研时间节点"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5 px-6 py-5">
          <div>
            <label className="text-xs font-medium text-slate-700">节点名称 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：二轮全真模考验收"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">日期 *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">类型</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExamMilestone["category"])}
                className={inputCls}
              >
                <option value="复习里程碑">复习里程碑</option>
                <option value="官方节点">官方节点</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">说明备注</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：重点检验做题速度..."
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存节点
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
