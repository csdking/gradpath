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
import { useEffect, useMemo, useRef, useState } from "react";
import { generateId } from "../db/storage";
import { addDaysStr, getTodayStr } from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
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
  type ExamTarget,
  type FocusStats,
  type ScheduleTask,
  type SubjectCategory,
  type SubjectItem,
  type TaskPriority,
} from "../types/study";
import {
  AMBIENT_NOISE_PRESETS,
  getAmbientState,
  setAmbientVolume,
  startAmbientNoise,
  stopAmbientNoise,
  type AmbientNoiseId,
} from "../utils/ambientNoise";
import { DailyPlannerPanel } from "./DailyPlannerPanel";
import { ScheduleCalendarPanel } from "./ScheduleCalendarPanel";

interface ScheduleViewProps {
  tasks: ScheduleTask[];
  dailyBlocks: DailyTimeBlock[];
  subjects: SubjectItem[];
  aiConfig: AiConfig;
  activeGoalInfo?: string;
  examTarget?: ExamTarget;
  milestones: ExamMilestone[];
  focusStats: FocusStats;
  pomodoro: PomodoroController;
  onChangeTasks: (next: ScheduleTask[], toastMsg?: string) => void;
  onChangeDailyBlocks: (next: DailyTimeBlock[], toastMsg?: string) => void;
  onChangeMilestones: (next: ExamMilestone[], toastMsg?: string) => void;
  onOpenAiConfig: () => void;
  onStartBlockFocus: (category: SubjectCategory, durationMinutes: number) => void;
}

const PRIORITY_META: Record<TaskPriority, { label: string; cls: string }> = {
  high: { label: "高优", cls: "bg-rose-50 text-rose-700 border border-rose-200" },
  medium: { label: "常规", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  low: { label: "补充", cls: "bg-slate-100 text-slate-600" },
};

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

function diffDaysFromToday(dateStr: string): number {
  const today = new Date(`${getTodayStr()}T00:00:00`).getTime();
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

export function ScheduleView({
  tasks,
  dailyBlocks,
  subjects,
  aiConfig,
  activeGoalInfo,
  examTarget,
  milestones,
  focusStats,
  pomodoro,
  onChangeTasks,
  onChangeDailyBlocks,
  onChangeMilestones,
  onOpenAiConfig,
  onStartBlockFocus,
}: ScheduleViewProps) {
  const today = getTodayStr();
  const [plannerMode, setPlannerMode] = useState<
    "timeline" | "week" | "month" | "tasks"
  >("timeline");
  const [selectedDate, setSelectedDate] = useState(today);
  const [taskFilter, setTaskFilter] = useState<"today" | "pending" | "completed">("today");

  // 快速新建任务表单状态（支持选日期）
  const [newTitle, setNewTitle] = useState("");
  const [newSubject, setNewSubject] = useState<SubjectCategory | "通用">("数学");
  const [newDate, setNewDate] = useState(today);
  const [newMinutes, setNewMinutes] = useState("45");
  const [newPriority, setNewPriority] = useState<TaskPriority>("high");

  const [editingTask, setEditingTask] = useState<ScheduleTask | null>(null);
  const [milestoneModal, setMilestoneModal] = useState<{
    open: boolean;
    editing?: ExamMilestone;
  }>({ open: false });

  // 离线白噪音自习室状态
  const [noiseState, setNoiseState] = useState(() => getAmbientState());
  const [syncNoiseWithPomodoro, setSyncNoiseWithPomodoro] = useState(true);
  const [noiseNotice, setNoiseNotice] = useState<string | null>(null);
  const prevPomodoroRunningRef = useRef(pomodoro.running);

  useEffect(() => {
    const prevRunning = prevPomodoroRunningRef.current;
    prevPomodoroRunningRef.current = pomodoro.running;
    if (!syncNoiseWithPomodoro || prevRunning === pomodoro.running) return;

    if (pomodoro.running) {
      const res = startAmbientNoise(noiseState.preset, noiseState.volume);
      setNoiseState(getAmbientState());
      if (!res.ok && res.reason) setNoiseNotice(res.reason);
    } else {
      stopAmbientNoise();
      setNoiseState(getAmbientState());
    }
  }, [pomodoro.running, syncNoiseWithPomodoro, noiseState.preset, noiseState.volume]);

  const handleToggleNoise = () => {
    setNoiseNotice(null);
    if (noiseState.playing) {
      stopAmbientNoise();
      setNoiseState(getAmbientState());
      return;
    }
    const res = startAmbientNoise(noiseState.preset, noiseState.volume);
    setNoiseState(getAmbientState());
    if (!res.ok && res.reason) {
      setNoiseNotice(res.reason);
    }
  };

  const handleSelectNoisePreset = (preset: AmbientNoiseId) => {
    setNoiseNotice(null);
    if (noiseState.playing) {
      const res = startAmbientNoise(preset, noiseState.volume);
      setNoiseState(getAmbientState());
      if (!res.ok && res.reason) setNoiseNotice(res.reason);
    } else {
      setNoiseState((prev) => ({ ...prev, preset }));
    }
  };

  const handleVolumeChange = (vol: number) => {
    setAmbientVolume(vol);
    setNoiseState((prev) => ({ ...prev, volume: vol }));
  };

  // 阶段倒推周规划状态与方案计算
  const [weeklyPlanOpen, setWeeklyPlanOpen] = useState(false);

  const stageWeeklyPlan = useMemo(() => {
    const daysLeft = examTarget?.date
      ? Math.max(0, diffDaysFromToday(examTarget.date))
      : 120;
    const phaseMeta =
      daysLeft > 180
        ? {
            name: "基础夯实期",
            badgeCls: "bg-sky-50 text-sky-700 border border-sky-200",
            focus: "通读教材讲义 + 搭建框架体系 + 高频词汇第一轮",
            mathHint: "精刷基础例题，建立核心概念笔记本",
            englishHint: "每日核心词汇 40 词 + 长难句结构拆分",
            majorHint: "通读目标专业课指定书目并整理章节大纲",
            politicsHint: "本周可暂轻投入，仅浏览马原基本框架",
          }
        : daysLeft > 90
          ? {
              name: "暑期强化期",
              badgeCls: "bg-indigo-50 text-indigo-700 border border-indigo-200",
              focus: "题型专题训练 + 重难点二刷 + 建立跨章串联",
              mathHint: "专题强化 60 分钟/天 + 错题原因归类",
              englishHint: "精读近十年阅读真题（每日 2 篇全精翻）",
              majorHint: "二轮巩固高频考点章节，开始背诵核心名词",
              politicsHint: "每日 30 分钟选择题强化（马原与史纲）",
            }
          : daysLeft > 30
            ? {
                name: "真题攻坚期",
                badgeCls: "bg-amber-50 text-amber-800 border border-amber-200",
                focus: "近十年套卷限时模拟 + 错题回溯 + 作文/主观题动笔",
                mathHint: "本周完成 2 套真题限时测 + 复盘卡壳题",
                englishHint: "大小作文模板打磨 + 完形/新题型专项保分",
                majorHint: "近五年真题模拟作答 + 整理大题答题采分点",
                politicsHint: "政治多选题查漏补缺 + 时政热点梳理",
              }
            : {
                name: "考前冲刺期",
                badgeCls: "bg-rose-50 text-rose-700 border border-rose-200",
                focus: "全真踩点模考 + 押题背诵 + 艾宾浩斯到期错题清零",
                mathHint: "保持手感，每日限时选填快刷 + 错题本复盘",
                englishHint: "考前作文模板默写踩点 + 高频词保温",
                majorHint: "专业课全卷 3 小时全真演练 + 核心简答背诵",
                politicsHint: "背诵分析题核心语料 + 二刷错题库选择题",
              };

    const pickSub = (cat: SubjectCategory, fallbackName: string) =>
      subjects.find((s) => s.category === cat)?.name || fallbackName;

    const suggestions: Array<{
      title: string;
      subjectCategory: SubjectCategory | "通用";
      date: string;
      estimatedMinutes: number;
      priority: TaskPriority;
    }> = [
      {
        title: `[${phaseMeta.name}] ${pickSub("数学", "数学")}：${phaseMeta.mathHint}`,
        subjectCategory: "数学",
        date: addDaysStr(0),
        estimatedMinutes: 60,
        priority: "high",
      },
      {
        title: `[${phaseMeta.name}] ${pickSub("英语", "英语")}：${phaseMeta.englishHint}`,
        subjectCategory: "英语",
        date: addDaysStr(1),
        estimatedMinutes: 45,
        priority: "high",
      },
      {
        title: `[${phaseMeta.name}] ${pickSub("专业课", "专业课")}：${phaseMeta.majorHint}`,
        subjectCategory: "专业课",
        date: addDaysStr(2),
        estimatedMinutes: 75,
        priority: "high",
      },
      {
        title: `[${phaseMeta.name}] ${pickSub("政治", "政治")}：${phaseMeta.politicsHint}`,
        subjectCategory: "政治",
        date: addDaysStr(3),
        estimatedMinutes: 35,
        priority: "medium",
      },
      {
        title: `[${phaseMeta.name}] 本周复盘：翻卡清零到期错题并总结薄弱点`,
        subjectCategory: "通用",
        date: addDaysStr(4),
        estimatedMinutes: 40,
        priority: "medium",
      },
    ];

    return { daysLeft, phaseMeta, suggestions };
  }, [examTarget?.date, subjects]);

  const handleGenerateWeeklyPlanTasks = () => {
    const existingKeys = new Set(tasks.map((t) => `${t.date}__${t.title.trim()}`));
    const toCreate: ScheduleTask[] = [];
    for (const sug of stageWeeklyPlan.suggestions) {
      const key = `${sug.date}__${sug.title.trim()}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      toCreate.push({
        id: generateId("task"),
        title: sug.title,
        subjectCategory: sug.subjectCategory,
        date: sug.date,
        estimatedMinutes: sug.estimatedMinutes,
        priority: sug.priority,
        completed: false,
        note: `由「${stageWeeklyPlan.phaseMeta.name}」阶段倒推自动生成`,
      });
    }
    if (toCreate.length === 0) {
      onChangeTasks(tasks, "本周阶段建议任务已全部在清单中，无需重复生成");
      return;
    }
    onChangeTasks(
      [...toCreate, ...tasks],
      `已按「${stageWeeklyPlan.phaseMeta.name}」生成 ${toCreate.length} 条本周任务（已切至待办可打卡）`,
    );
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

  const nextUpcomingMilestone = useMemo(
    () =>
      sortedMilestones.find((m) => !m.completed && diffDaysFromToday(m.date) >= 0) ?? null,
    [sortedMilestones],
  );

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const task: ScheduleTask = {
      id: generateId("task"),
      title: newTitle.trim(),
      subjectCategory: newSubject,
      date: newDate || today,
      estimatedMinutes: Math.max(5, Number.parseInt(newMinutes, 10) || 30),
      priority: newPriority,
      completed: false,
      note: "",
    };
    setNewTitle("");
    onChangeTasks([task, ...tasks], "已添加到复习清单");
  };

  const handleSaveTask = (updated: ScheduleTask) => {
    setEditingTask(null);
    onChangeTasks(
      tasks.map((t) => (t.id === updated.id ? updated : t)),
      "已更新复习任务",
    );
  };

  const handleToggleTask = (id: string) => {
    const next = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    onChangeTasks(next);
  };

  const handleDeleteTask = (id: string) => {
    onChangeTasks(
      tasks.filter((t) => t.id !== id),
      "已移除任务",
    );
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
            规划每日各科刷题待办、记录番茄专注时长（切页不断连），并把控全年考研关键时间节点
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex shrink-0 flex-nowrap items-center overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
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
            <span className={`rounded-full px-2.5 py-0.5 font-bold ${stageWeeklyPlan.phaseMeta.badgeCls}`}>
              {stageWeeklyPlan.phaseMeta.name}（距初试 {stageWeeklyPlan.daysLeft} 天）
            </span>
            <span className="font-medium text-slate-700">
              本周重心：{stageWeeklyPlan.phaseMeta.focus}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWeeklyPlanOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {weeklyPlanOpen ? "收起周计划预览" : "查看 5 项建议"}
              {weeklyPlanOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleGenerateWeeklyPlanTasks}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              一键生成本周阶段任务
            </button>
          </div>
        </div>

        {weeklyPlanOpen && (
          <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-3">
            {stageWeeklyPlan.suggestions.map((sug) => (
              <div
                key={`${sug.date}-${sug.title}`}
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
            onPickDateForTimeline={(dateStr) => {
              setSelectedDate(dateStr);
              setPlannerMode("timeline");
            }}
          />
        </div>
      ) : (
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左侧主面板 */}
        {plannerMode === "timeline" ? (
          <div className="lg:col-span-7">
            <DailyPlannerPanel
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              dailyBlocks={dailyBlocks}
              subjects={subjects}
              tasks={tasks}
              aiConfig={aiConfig}
              activeGoalInfo={activeGoalInfo}
              onChangeDailyBlocks={onChangeDailyBlocks}
              onOpenAiConfig={onOpenAiConfig}
              onStartBlockFocus={onStartBlockFocus}
            />
          </div>
        ) : (
        <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-7">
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
              <select
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value as SubjectCategory | "通用")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                {[...SUBJECT_CATEGORIES, "通用"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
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
                const pMeta = PRIORITY_META[t.priority];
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
                        onClick={() => handleToggleTask(t.id)}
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
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-5">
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
            <div className="mt-5 rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-center text-white">
              <div className="text-xs font-medium text-indigo-200">
                {pomodoro.running
                  ? `正在专注 · ${pomodoro.focusSubject}`
                  : `${pomodoro.currentPreset.label} · 准备就绪`}
              </div>
              <div className="mt-2 font-mono text-5xl font-bold tracking-wider">
                {formatClock(pomodoro.secondsLeft)}
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-indigo-400 transition-all"
                  style={{ width: `${pomodoro.elapsedPct}%` }}
                />
              </div>

              <div className="mt-5 flex items-center justify-center gap-2.5">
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
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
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
                  次（{Math.round(focusStats.totalMinutes / 60)}h）
                </span>
              </div>
            </div>
          </div>
        </div>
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
                {diffDaysFromToday(nextUpcomingMilestone.date)} 天）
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
            const diff = diffDaysFromToday(ms.date);
            const diffText =
              diff > 0 ? `还有 ${diff} 天` : diff === 0 ? "就是今天" : `已过 ${Math.abs(diff)} 天`;
            return (
              <div
                key={ms.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  ms.completed
                    ? "border-slate-100 bg-slate-50/70"
                    : diff >= 0 && diff <= 21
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
                        : diff >= 0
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

      {editingTask && (
        <TaskEditModal
          initial={editingTask}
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
            );
          }}
        />
      )}
    </div>
  );
}

function TaskEditModal({
  initial,
  onClose,
  onSave,
}: {
  initial: ScheduleTask;
  onClose: () => void;
  onSave: (task: ScheduleTask) => void;
}) {
  useModalEscape(onClose);
  const [title, setTitle] = useState(initial.title);
  const [subjectCategory, setSubjectCategory] = useState<SubjectCategory | "通用">(
    initial.subjectCategory,
  );
  const [date, setDate] = useState(initial.date);
  const [estimatedMinutes, setEstimatedMinutes] = useState(String(initial.estimatedMinutes));
  const [priority, setPriority] = useState<TaskPriority>(initial.priority);
  const [note, setNote] = useState(initial.note);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      ...initial,
      title: title.trim(),
      subjectCategory,
      date: date || getTodayStr(),
      estimatedMinutes: Math.max(5, Number.parseInt(estimatedMinutes, 10) || 30),
      priority,
      note: note.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">编辑复习任务</h3>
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
              <select
                value={subjectCategory}
                onChange={(e) =>
                  setSubjectCategory(e.target.value as SubjectCategory | "通用")
                }
                className={inputCls}
              >
                {[...SUBJECT_CATEGORIES, "通用"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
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
              保存修改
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
  useModalEscape(onClose);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(initial?.date ?? getTodayStr());
  const [category, setCategory] = useState<ExamMilestone["category"]>(
    initial?.category ?? "复习里程碑",
  );
  const [note, setNote] = useState(initial?.note ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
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
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">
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
