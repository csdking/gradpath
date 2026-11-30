import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Edit3,
  Layers,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { generateId } from "../db/storage";
import { addDaysStr, getTodayStr } from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
import {
  SUBJECT_CATEGORIES,
  type AiConfig,
  type DailyBlockSource,
  type DailyTimeBlock,
  type ScheduleTask,
  type SubjectCategory,
  type SubjectItem,
} from "../types/study";
import { timeToMinutes } from "../utils/aiClient";
import { AiScheduleModal } from "./AiScheduleModal";

interface DailyPlannerPanelProps {
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  dailyBlocks: DailyTimeBlock[];
  subjects: SubjectItem[];
  tasks: ScheduleTask[];
  aiConfig: AiConfig;
  activeGoalInfo?: string;
  onChangeDailyBlocks: (next: DailyTimeBlock[], toastMsg?: string) => void;
  onOpenAiConfig: () => void;
  onStartBlockFocus: (category: SubjectCategory, durationMinutes: number) => void;
}

const CATEGORY_COLOR: Record<SubjectCategory | "通用" | "休息", { bar: string; badge: string }> = {
  政治: { bar: "bg-rose-500", badge: "bg-rose-50 text-rose-700" },
  英语: { bar: "bg-sky-500", badge: "bg-sky-50 text-sky-700" },
  数学: { bar: "bg-indigo-600", badge: "bg-indigo-50 text-indigo-700" },
  专业课: { bar: "bg-emerald-600", badge: "bg-emerald-50 text-emerald-700" },
  其他: { bar: "bg-violet-500", badge: "bg-violet-50 text-violet-700" },
  通用: { bar: "bg-slate-400", badge: "bg-slate-100 text-slate-700" },
  休息: { bar: "bg-amber-400", badge: "bg-amber-50 text-amber-700" },
};

const SOURCE_BADGE: Record<DailyBlockSource, { label: string; cls: string }> = {
  manual: { label: "手动", cls: "bg-slate-100 text-slate-600" },
  ai: { label: "AI 规划", cls: "bg-indigo-50 text-indigo-700" },
  template: { label: "模板", cls: "bg-emerald-50 text-emerald-700" },
};

interface TemplateSpec {
  id: string;
  label: string;
  desc: string;
  items: Array<{
    startTime: string;
    endTime: string;
    title: string;
    subjectCategory: SubjectCategory | "通用" | "休息";
    note: string;
  }>;
}

const DAILY_TEMPLATES: TemplateSpec[] = [
  {
    id: "full-day",
    label: "全天脱产备考（10小时黄金节律）",
    desc: "早英语 + 上午数学 + 下午专业课 + 晚间政治/复盘",
    items: [
      { startTime: "08:00", endTime: "09:00", title: "考研核心词汇 + 英语长难句精翻", subjectCategory: "英语", note: "晨间黄金记忆" },
      { startTime: "09:10", endTime: "11:50", title: "数学专项刷题与大题推导训练", subjectCategory: "数学", note: "上午整块运算训练" },
      { startTime: "14:00", endTime: "16:40", title: "专业课核心章节精讲与综合题训练", subjectCategory: "专业课", note: "重点标记错题" },
      { startTime: "16:55", endTime: "18:00", title: "英语阅读真题 / 作文模板打磨", subjectCategory: "英语", note: "控制做题节奏" },
      { startTime: "19:30", endTime: "20:50", title: "政治选择题刷题 + 原理背诵", subjectCategory: "政治", note: "整理错题选项" },
      { startTime: "21:00", endTime: "22:00", title: "当日复盘与明日待办规划", subjectCategory: "通用", note: "汇总错题归档" },
    ],
  },
  {
    id: "campus-evening",
    label: "在校有课 / 实习高效版",
    desc: "避开白天整段课程，聚焦早晚黄金碎片时间",
    items: [
      { startTime: "07:30", endTime: "08:30", title: "早读背词 + 政治核心考点速记", subjectCategory: "英语", note: "课前 1 小时效率最高" },
      { startTime: "12:30", endTime: "13:15", title: "午间阅读 1 篇精翻（防困）", subjectCategory: "英语", note: "午休前轻量保持手感" },
      { startTime: "18:45", endTime: "20:45", title: "数学 / 专业课高优核心大题专练", subjectCategory: "数学", note: "晚间黄金整块时段" },
      { startTime: "21:00", endTime: "22:30", title: "专业课知识梳理与错题复盘", subjectCategory: "专业课", note: "睡前回顾关键公式/概念" },
    ],
  },
  {
    id: "mock-day",
    label: "周末全真模考冲刺日",
    desc: "严格对齐考研初试作息（上午 8:30 / 下午 14:00）",
    items: [
      { startTime: "08:30", endTime: "11:30", title: "全真模拟（政治 / 数学，严格计时3小时）", subjectCategory: "数学", note: "还原考场答题卡与时间分配" },
      { startTime: "14:00", endTime: "17:00", title: "全真模拟（英语 / 专业课，严格计时3小时）", subjectCategory: "专业课", note: "训练下午抗疲劳能力" },
      { startTime: "19:00", endTime: "21:30", title: "全卷批改、分数折算与错因深度复盘", subjectCategory: "通用", note: "同步登记至模考成绩台账" },
    ],
  },
];

function shiftDate(dateStr: string, delta: number): string {
  const base = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(base.getTime())) return addDaysStr(delta);
  base.setDate(base.getDate() + delta);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function DailyPlannerPanel({
  selectedDate: controlledDate,
  onSelectDate,
  dailyBlocks,
  subjects,
  tasks,
  aiConfig,
  activeGoalInfo,
  onChangeDailyBlocks,
  onOpenAiConfig,
  onStartBlockFocus,
}: DailyPlannerPanelProps) {
  const today = getTodayStr();
  const [internalDate, setInternalDate] = useState(today);
  const selectedDate = controlledDate ?? internalDate;
  const setSelectedDate = onSelectDate ?? setInternalDate;
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [blockModal, setBlockModal] = useState<{
    open: boolean;
    editing?: DailyTimeBlock;
  }>({ open: false });

  const dayBlocks = useMemo(
    () =>
      dailyBlocks
        .filter((b) => b.date === selectedDate)
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)),
    [dailyBlocks, selectedDate],
  );

  // 检测时间段重叠冲突
  const conflictIds = useMemo(() => {
    const ids = new Set<string>();
    for (let i = 0; i < dayBlocks.length - 1; i++) {
      const curr = dayBlocks[i];
      const next = dayBlocks[i + 1];
      if (timeToMinutes(curr.endTime) > timeToMinutes(next.startTime)) {
        ids.add(curr.id);
        ids.add(next.id);
      }
    }
    return ids;
  }, [dayBlocks]);

  const dayStats = useMemo(() => {
    const completed = dayBlocks.filter((b) => b.completed).length;
    const totalMinutes = dayBlocks.reduce(
      (acc, b) => acc + Math.max(0, timeToMinutes(b.endTime) - timeToMinutes(b.startTime)),
      0,
    );
    return {
      total: dayBlocks.length,
      completed,
      hoursText: `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`,
    };
  }, [dayBlocks]);

  const handleToggleBlock = (id: string) => {
    onChangeDailyBlocks(
      dailyBlocks.map((b) => (b.id === id ? { ...b, completed: !b.completed } : b)),
    );
  };

  const handleDeleteBlock = (id: string) => {
    onChangeDailyBlocks(
      dailyBlocks.filter((b) => b.id !== id),
      "已删除时间块",
    );
  };

  const handleSaveBlock = (saved: DailyTimeBlock) => {
    setBlockModal({ open: false });
    const exists = dailyBlocks.some((b) => b.id === saved.id);
    const next = exists
      ? dailyBlocks.map((b) => (b.id === saved.id ? saved : b))
      : [...dailyBlocks, saved];
    onChangeDailyBlocks(next, exists ? "已更新时段安排" : "已添加时间块");
  };

  const handleApplyTemplate = (tpl: TemplateSpec) => {
    setTemplateMenuOpen(false);
    const completedToday = dailyBlocks.filter(
      (b) => b.date === selectedDate && b.completed,
    );
    const others = dailyBlocks.filter((b) => b.date !== selectedDate);
    const generated: DailyTimeBlock[] = tpl.items.map((item) => ({
      id: generateId("blk"),
      date: selectedDate,
      startTime: item.startTime,
      endTime: item.endTime,
      title: item.title,
      subjectCategory: item.subjectCategory,
      completed: false,
      source: "template",
      note: item.note,
    }));
    onChangeDailyBlocks(
      [...others, ...completedToday, ...generated],
      `已套用「${tpl.label}」（保留已完成时段）`,
    );
  };

  const handleCopyPreviousDay = () => {
    setTemplateMenuOpen(false);
    const prevDate = shiftDate(selectedDate, -1);
    const prevBlocks = dailyBlocks.filter((b) => b.date === prevDate);
    if (prevBlocks.length === 0) {
      onChangeDailyBlocks(dailyBlocks, `${prevDate} 暂无排期可复制`);
      return;
    }
    const others = dailyBlocks.filter((b) => b.date !== selectedDate);
    const completedToday = dailyBlocks.filter(
      (b) => b.date === selectedDate && b.completed,
    );
    const copied = prevBlocks.map((b) => ({
      ...b,
      id: generateId("blk"),
      date: selectedDate,
      completed: false,
    }));
    onChangeDailyBlocks(
      [...others, ...completedToday, ...copied],
      `已复制 ${prevDate} 的 ${copied.length} 条排期`,
    );
  };

  const handleApplyAiBlocks = (
    newBlocks: DailyTimeBlock[],
    mode: "replace_uncompleted" | "append",
  ) => {
    const targetDate = newBlocks[0]?.date ?? selectedDate;
    setSelectedDate(targetDate);
    if (mode === "append") {
      onChangeDailyBlocks([...dailyBlocks, ...newBlocks], `已追加 ${newBlocks.length} 个 AI 排程时间块`);
      return;
    }
    const others = dailyBlocks.filter((b) => b.date !== targetDate);
    const completedOnTarget = dailyBlocks.filter(
      (b) => b.date === targetDate && b.completed,
    );
    onChangeDailyBlocks(
      [...others, ...completedOnTarget, ...newBlocks],
      `已更新 ${targetDate} 的 AI 智能安排（${newBlocks.length} 个时段）`,
    );
  };

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
      {/* 顶部日期切换与核心操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">每日安排表（时间轴）</h2>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
              {dayStats.completed}/{dayStats.total} 已完成 · 共 {dayStats.hoursText}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            支持自行排时段、套用考研作息模板或由 AI 智能规划，点击「专注」直连番茄钟
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 日期切换 */}
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
              title="前一天"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || today)}
              className="bg-transparent px-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
            />
            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                回今天
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
              title="后一天"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* AI 智能安排按钮 */}
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI 智能安排
          </button>

          {/* 套用模板下拉 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setTemplateMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Layers className="h-3.5 w-3.5 text-slate-500" />
              套用模板
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>

            {templateMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                {DAILY_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyTemplate(tpl)}
                    className="w-full rounded-xl px-3 py-2 text-left transition hover:bg-indigo-50/70"
                  >
                    <div className="text-xs font-semibold text-slate-900">{tpl.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{tpl.desc}</div>
                  </button>
                ))}
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={handleCopyPreviousDay}
                  className="w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
                >
                  复制前一天（{shiftDate(selectedDate, -1)}）全部排期
                </button>
              </div>
            )}
          </div>

          {/* 手动添加按钮 */}
          <button
            type="button"
            onClick={() => setBlockModal({ open: true })}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            手动添加
          </button>
        </div>
      </div>

      {/* 时间冲突警告 */}
      {conflictIds.size > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            检测到当日存在 <strong>时间重叠</strong> 的安排段（已标记提示），建议微调起止时间或重新使用 AI 整理排程。
          </span>
        </div>
      )}

      {/* 时间轴主体 */}
      <div className="mt-4 space-y-2.5">
        {dayBlocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center">
            <Bot className="h-7 w-7 text-indigo-400" />
            <div className="mt-2 text-sm font-semibold text-slate-800">
              {selectedDate} 暂未排定时间表
            </div>
            <p className="mt-1 text-xs text-slate-500">
              你可以手动添加时间块，或者点击上方「AI 智能安排」一键生成合理作息
            </p>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAiModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                让 AI 帮我排今天
              </button>
              <button
                type="button"
                onClick={() => setBlockModal({ open: true })}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                自己手动添加
              </button>
            </div>
          </div>
        ) : (
          dayBlocks.map((blk) => {
            const durMin = Math.max(
              0,
              timeToMinutes(blk.endTime) - timeToMinutes(blk.startTime),
            );
            const colorMeta = CATEGORY_COLOR[blk.subjectCategory] ?? CATEGORY_COLOR["通用"];
            const srcMeta = SOURCE_BADGE[blk.source] ?? SOURCE_BADGE.manual;
            const hasConflict = conflictIds.has(blk.id);
            const focusCat: SubjectCategory =
              blk.subjectCategory === "通用" || blk.subjectCategory === "休息"
                ? "专业课"
                : blk.subjectCategory;

            return (
              <div
                key={blk.id}
                className={`group flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition ${
                  blk.completed
                    ? "border-slate-200/70 bg-slate-50/70 opacity-75"
                    : hasConflict
                      ? "border-amber-300 bg-amber-50/30"
                      : "border-slate-200/80 bg-white hover:border-indigo-200"
                }`}
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-start gap-3">
                  {/* 完成勾选 */}
                  <button
                    type="button"
                    onClick={() => handleToggleBlock(blk.id)}
                    className="mt-0.5 shrink-0"
                    title={blk.completed ? "标为未完成" : "标为已完成"}
                  >
                    {blk.completed ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    ) : (
                      <Circle className="h-5 w-5 text-slate-300 hover:text-indigo-500" />
                    )}
                  </button>

                  {/* 时间栏 */}
                  <div className="w-24 shrink-0">
                    <div className="flex items-center gap-1 font-mono text-xs font-bold text-slate-900">
                      <Clock className="h-3 w-3 text-slate-400" />
                      <span>
                        {blk.startTime}–{blk.endTime}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{durMin} 分钟</div>
                  </div>

                  {/* 学科色条 */}
                  <div className={`mt-0.5 hidden h-8 w-1 shrink-0 rounded-full sm:block ${colorMeta.bar}`} />

                  {/* 内容与标签 */}
                  <div className="min-w-[180px] flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${colorMeta.badge}`}
                      >
                        {blk.subjectCategory}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${srcMeta.cls}`}
                      >
                        {srcMeta.label}
                      </span>
                      {hasConflict && (
                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          时段冲突
                        </span>
                      )}
                      <span
                        className={`text-sm font-semibold ${
                          blk.completed ? "text-slate-400 line-through" : "text-slate-900"
                        }`}
                      >
                        {blk.title}
                      </span>
                    </div>
                    {blk.note && (
                      <p className="mt-0.5 truncate text-xs text-slate-500">{blk.note}</p>
                    )}
                  </div>
                </div>

                {/* 右侧操作 */}
                <div className="flex shrink-0 items-center gap-1">
                  {!blk.completed && blk.subjectCategory !== "休息" && (
                    <button
                      type="button"
                      onClick={() => onStartBlockFocus(focusCat, durMin)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                      title={`启动「${focusCat}」番茄专注`}
                    >
                      <Play className="h-3 w-3" />
                      专注
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBlockModal({ open: true, editing: blk })}
                    className="rounded-lg p-1.5 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-700"
                    title="编辑时段"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBlock(blk.id)}
                    className="rounded-lg p-1.5 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                    title="删除时段"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 手动添加/编辑时间块弹窗 */}
      {blockModal.open && (
        <TimeBlockFormModal
          defaultDate={selectedDate}
          initial={blockModal.editing}
          existingBlocks={dayBlocks}
          onClose={() => setBlockModal({ open: false })}
          onSave={handleSaveBlock}
        />
      )}

      {/* AI 排程弹窗 */}
      {aiModalOpen && (
        <AiScheduleModal
          targetDate={selectedDate}
          aiConfig={aiConfig}
          subjects={subjects}
          tasks={tasks}
          existingBlocksOnDate={dailyBlocks}
          activeGoalInfo={activeGoalInfo}
          onOpenAiConfig={onOpenAiConfig}
          onApplyBlocks={handleApplyAiBlocks}
          onClose={() => setAiModalOpen(false)}
        />
      )}
    </div>
  );
}

interface TimeBlockFormModalProps {
  defaultDate: string;
  initial?: DailyTimeBlock;
  existingBlocks: DailyTimeBlock[];
  onClose: () => void;
  onSave: (block: DailyTimeBlock) => void;
}

const formInputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

function TimeBlockFormModal({
  defaultDate,
  initial,
  existingBlocks,
  onClose,
  onSave,
}: TimeBlockFormModalProps) {
  useModalEscape(onClose);

  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [startTime, setStartTime] = useState(initial?.startTime ?? "09:00");
  const [endTime, setEndTime] = useState(initial?.endTime ?? "10:30");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [subjectCategory, setSubjectCategory] = useState<
    SubjectCategory | "通用" | "休息"
  >(initial?.subjectCategory ?? "数学");
  const [note, setNote] = useState(initial?.note ?? "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const overlapBlock = useMemo(() => {
    const s = timeToMinutes(startTime);
    const e = timeToMinutes(endTime);
    if (e <= s) return null;
    return (
      existingBlocks.find((b) => {
        if (initial && b.id === initial.id) return false;
        if (b.date !== date) return false;
        const bs = timeToMinutes(b.startTime);
        const be = timeToMinutes(b.endTime);
        return s < be && e > bs;
      }) ?? null
    );
  }, [date, startTime, endTime, existingBlocks, initial]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("请填写该时间段的学习内容。");
      return;
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setErrorMsg("结束时间必须晚于开始时间。");
      return;
    }
    setErrorMsg(null);
    onSave({
      id: initial?.id ?? generateId("blk"),
      date,
      startTime,
      endTime,
      title: title.trim(),
      subjectCategory,
      completed: initial?.completed ?? false,
      source: initial?.source ?? "manual",
      note: note.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-bold text-slate-900">
            {initial ? "编辑时间块" : "手动添加每日安排时段"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 px-5 py-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="text-xs font-semibold text-slate-700">日期</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={formInputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">开始时间</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={formInputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">结束时间</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={formInputCls}
              />
            </div>
          </div>

          {overlapBlock && (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                与已有「{overlapBlock.startTime}–{overlapBlock.endTime} {overlapBlock.title}」时间重叠
              </span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="text-xs font-semibold text-slate-700">安排内容 *</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：408 数据结构树与图专项"
                className={formInputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">所属分类</label>
              <select
                value={subjectCategory}
                onChange={(e) =>
                  setSubjectCategory(
                    e.target.value as SubjectCategory | "通用" | "休息",
                  )
                }
                className={formInputCls}
              >
                {[...SUBJECT_CATEGORIES, "通用", "休息"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">备注 / 执行要点</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="可选：说明目标题量或复习方法"
              className={formInputCls}
            />
          </div>

          {errorMsg && <p className="text-xs font-medium text-rose-600">{errorMsg}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存时间块
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
