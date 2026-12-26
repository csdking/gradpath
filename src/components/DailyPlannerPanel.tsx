import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Edit3,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import { isTopModal, useModalEscape } from "../hooks/useModalEscape";
import {
  SUBJECT_CATEGORIES,
  type AiConfig,
  type DailyBlockSource,
  type DailyTimeBlock,
  type ScheduleTask,
  type SubjectCategory,
  type SubjectItem,
} from "../types/study";
import { applyDailySchedulePreview, type DailyScheduleRequest } from "../utils/aiClient";
import { blockMinutes, blockRange, buildDailyTemplate, buildPlanningContext, copyPreviousSchedule, DAILY_TEMPLATES,
  overlaps, replaceWithNearestBlocks, shiftPlanningDate, swapAdjacentTimeBlocks, timeToMinutes, updateScheduleBlocks,
  type DailyTemplate, type PlanningData, type PlanningUpdate } from "../utils/schedulePlanning";
import { LinkedTaskBadge } from "./TaskScheduleAction";
import { ScheduleSubjectSelect } from "./ScheduleSubjectSelect";

const BLOCK_CATEGORIES = [...SUBJECT_CATEGORIES, "通用", "休息"] as const;
import { AiScheduleModal } from "./AiScheduleModal";

interface DailyPlannerPanelProps {
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  dailyBlocks: DailyTimeBlock[];
  tasks: ScheduleTask[];
  aiConfig: AiConfig;
  activeGoalInfo?: string;
  planningData: PlanningData;
  onUpdatePlanning: (update: PlanningUpdate) => void;
  onToggleBlock: (id: string) => void;
  onOpenAiConfig: () => void;
  onStartBlockFocus: (block: DailyTimeBlock) => void;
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

export function DailyPlannerPanel({
  selectedDate: controlledDate,
  onSelectDate,
  dailyBlocks,
  tasks,
  aiConfig,
  activeGoalInfo,
  planningData,
  onUpdatePlanning,
  onToggleBlock,
  onOpenAiConfig,
  onStartBlockFocus,
}: DailyPlannerPanelProps) {
  const today = getTodayStr();
  const [internalDate, setInternalDate] = useState(today);
  const selectedDate = controlledDate ?? internalDate;
  const setSelectedDate = onSelectDate ?? setInternalDate;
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
    for (const [index, block] of dayBlocks.entries()) {
      for (const other of dayBlocks.slice(index + 1)) {
        if (!overlaps(blockRange(block), blockRange(other))) continue;
        ids.add(block.id);
        ids.add(other.id);
      }
    }
    return ids;
  }, [dayBlocks]);

  const dayStats = useMemo(() => {
    const completed = dayBlocks.filter((b) => b.completed).length;
    const totalMinutes = dayBlocks.reduce(
      (acc, b) => acc + blockMinutes(b),
      0,
    );
    return {
      total: dayBlocks.length,
      completed,
      hoursText: `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`,
    };
  }, [dayBlocks]);

  const handleDeleteBlock = (id: string) => {
    onUpdatePlanning((state) => ({
      state: updateScheduleBlocks(state, state.dailyBlocks.filter((block) => block.id !== id)),
      message: "已删除时间块",
    }));
  };

  const handleSaveBlock = (saved: DailyTimeBlock) => {
    const isEdit = Boolean(blockModal.editing);
    setBlockModal({ open: false });
    onUpdatePlanning((state) => {
      const existing = state.dailyBlocks.find((block) => block.id === saved.id);
      if (isEdit && !existing) return { state, message: "这个时间块已删除" };
      const blocks = existing ? state.dailyBlocks.map((block) => block.id === saved.id
        ? { ...saved, completed: block.completed, linkedTaskId: block.linkedTaskId } : block) : [...state.dailyBlocks, saved];
      return { state: updateScheduleBlocks(state, blocks), message: existing ? "已更新时段安排" : "已添加时间块" };
    });
  };

  const [deferred, setDeferred] = useState<{ today: string; template: DailyTemplate } | null>(null);
  const handleApplyTemplate = (template: DailyTemplate, tomorrow = false) => {
    const date = tomorrow ? shiftPlanningDate(today, 1) : selectedDate;
    if (tomorrow) setSelectedDate(date);
    const prefix = generateId("blk");
    onUpdatePlanning((state) => {
      let nextId = 0;
      const context = buildPlanningContext(state, date);
      const candidates = buildDailyTemplate(context, template, () => `${prefix}-${++nextId}`);
      const result = replaceWithNearestBlocks(state.dailyBlocks, date, candidates, undefined, tomorrow ? "append" : "replace_uncompleted");
      setDeferred(date === today && candidates.length && !result.added ? { today, template } : null);
      if (!result.added) {
        return { state, message: candidates.length ? "剩余时间不足，未调整现有日程" : "请先设置考试科目，再套用模板" };
      }
      const label = DAILY_TEMPLATES.find((item) => item.id === template)?.label;
      return {
        state: updateScheduleBlocks(state, result.blocks),
        message: `「${label}」已安排 ${result.added} 个时段${result.skipped ? `，空档不足跳过 ${result.skipped} 个` : ""}`,
      };
    });
  };

  const handleCopyPreviousDay = () => {
    const previous = shiftPlanningDate(selectedDate, -1);
    const prefix = generateId("blk");
    onUpdatePlanning((state) => {
      let nextId = 0;
      const result = copyPreviousSchedule(state.dailyBlocks, selectedDate, () => `${prefix}-${++nextId}`);
      return {
        state: updateScheduleBlocks(state, result.blocks),
        message: result.added || result.skipped
          ? `已复制 ${result.added} 个时段${result.skipped ? `，空档不足跳过 ${result.skipped} 个` : ""}`
          : `${previous} 暂无排期可复制`,
      };
    });
  };

  const handleApplyAiBlocks = (newBlocks: DailyTimeBlock[], request: DailyScheduleRequest) => {
    setSelectedDate(request.date);
    onUpdatePlanning((state) => {
      const result = applyDailySchedulePreview(state, newBlocks, request);
      return {
        state: updateScheduleBlocks(state, result.blocks),
        message: result.added ? `已应用 ${result.added} 个时段${result.skipped ? `，当前排期或任务有变动，跳过 ${result.skipped} 个` : ""}`
          : "当前排期或待办已变化，方案暂无可应用的时段",
      };
    });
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
          {/* 添加时间块按钮 */}
          <button
            type="button"
            onClick={() => setBlockModal({ open: true })}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            添加时间块
          </button>
          <button type="button" onClick={handleCopyPreviousDay}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            复制前一天
          </button>

          {/* 智能排程按钮 */}
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
            智能排程
          </button>

        </div>
      </div>

      <div className="mt-3 flex">
          {/* 日期切换 */}
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate(shiftPlanningDate(selectedDate, -1))}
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
              onClick={() => setSelectedDate(shiftPlanningDate(selectedDate, 1))}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
              title="后一天"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

      </div>

      {deferred?.today === today && selectedDate === today && (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">
          今日剩余时间不足，已保留原日程。明天只填补空档。
          <button type="button" className="font-semibold underline" onClick={() => handleApplyTemplate(deferred.template, true)}>
            改排明天（{shiftPlanningDate(today, 1)}）
          </button>
          <button type="button" onClick={() => setDeferred(null)}>取消</button>
        </div>
      )}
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
              添加时间块，或使用「智能排程」生成当天作息。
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
                自己添加时间块
              </button>
            </div>
          </div>
        ) : (
          dayBlocks.map((blk, index) => {
            const durMin = blockMinutes(blk);
            const colorMeta = CATEGORY_COLOR[blk.subjectCategory] ?? CATEGORY_COLOR["通用"];
            const srcMeta = SOURCE_BADGE[blk.source] ?? SOURCE_BADGE.manual;
            const hasConflict = conflictIds.has(blk.id);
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
                    onClick={() => onToggleBlock(blk.id)}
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
                      <LinkedTaskBadge block={blk} tasks={tasks} />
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
                      onClick={() => onStartBlockFocus(blk)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                      title={`启动「${blk.title}」番茄专注`}
                    >
                      <Play className="h-3 w-3" />
                      专注
                    </button>
                  )}
                  {!blk.completed && ([-1, 1] as const).map((direction) => {
                    const label = direction === -1 ? "上移时间块" : "下移时间块";
                    const neighbor = dayBlocks[index + direction];
                    return <button key={direction} type="button" disabled={!neighbor || neighbor.completed}
                      aria-label={label} title={label} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      onClick={() => onUpdatePlanning((state) => {
                        const next = swapAdjacentTimeBlocks(state.dailyBlocks, blk.id, direction);
                        return { state: updateScheduleBlocks(state, next),
                          message: next === state.dailyBlocks ? "相邻时段有冲突或已完成" : "已调整时间块顺序" };
                      })}>
                      {direction === -1 ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                    </button>;
                  })}
                  <button
                    type="button"
                    onClick={() => setBlockModal({ open: true, editing: blk })}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                    title="编辑时段"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBlock(blk.id)}
                    className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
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

      {/* 添加时间块/编辑时间块弹窗 */}
      {blockModal.open && (
        <TimeBlockFormModal
          defaultDate={selectedDate}
          initial={blockModal.editing}
          existingBlocks={dailyBlocks}
          subjects={planningData.subjects}
          onClose={() => setBlockModal({ open: false })}
          onSave={handleSaveBlock}
        />
      )}

      {/* AI 排程弹窗 */}
      {aiModalOpen && (
        <AiScheduleModal
          targetDate={selectedDate}
          aiConfig={aiConfig}
          planningData={planningData}
          activeGoalInfo={activeGoalInfo}
          onOpenAiConfig={onOpenAiConfig}
          onSavePreferences={(schedulePreferences) => onUpdatePlanning((state) => ({
            state: { ...state, schedulePreferences },
          }))}
          onApplyBlocks={handleApplyAiBlocks}
          onApplyTemplate={handleApplyTemplate}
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
  subjects: SubjectItem[];
  onClose: () => void;
  onSave: (block: DailyTimeBlock) => void;
}

const formInputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function TimeBlockFormModal({
  defaultDate,
  initial,
  existingBlocks,
  subjects,
  onClose,
  onSave,
}: TimeBlockFormModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const submitted = useRef(false);

  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [startTime, setStartTime] = useState(initial?.startTime ?? "09:00");
  const [endTime, setEndTime] = useState(initial?.endTime ?? "10:30");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [subject, setSubject] = useState<Pick<DailyTimeBlock, "subjectCategory" | "subjectId">>({
    subjectCategory: initial?.subjectCategory ?? "通用", subjectId: initial?.subjectId,
  });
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
    if (submitted.current || !isTopModal(layer)) return;
    if (!title.trim()) {
      setErrorMsg("请填写该时间段的学习内容。");
      return;
    }
    if (!(timeToMinutes(endTime) > timeToMinutes(startTime))) {
      setErrorMsg("结束时间必须晚于开始时间。");
      return;
    }
    setErrorMsg(null);
    submitted.current = true;
    onSave({
      id: initial?.id ?? generateId("blk"),
      date: date || defaultDate,
      startTime,
      endTime,
      title: title.trim(),
      linkedTaskId: initial?.linkedTaskId,
      ...subject,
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
      <div ref={layer} role="dialog" aria-modal="true" aria-labelledby="time-block-form-title"
        className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 id="time-block-form-title" className="text-base font-bold text-slate-900">
            {initial ? "编辑时间块" : "添加时间块每日安排时段"}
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
                required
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
              <ScheduleSubjectSelect categories={BLOCK_CATEGORIES} subjects={subjects}
                value={subject} onChange={setSubject} className={formInputCls} />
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
