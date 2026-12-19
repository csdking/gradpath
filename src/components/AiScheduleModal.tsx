import { DEFAULT_SCHEDULE_PREFERENCES, isSchedulePreferences } from "../utils/studyPreferences";
import { earliestStudyMinute, recommendScheduleIntensity } from "../utils/schedulePlanning";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useModalEscape } from "../hooks/useModalEscape";
import type {
  AiConfig,
  DailyTimeBlock,
  SchedulePreferences,
} from "../types/study";
import { generateDailySchedule, type ScheduleIntensity, type DailyScheduleRequest } from "../utils/aiClient";
import { isAiReady } from "../utils/aiConfig";

import { DAILY_TEMPLATES, type DailyTemplate, type PlanningData, type ScheduleApplyMode } from "../utils/schedulePlanning";
import { errorMessage } from "../utils/errorMessage";

interface AiScheduleModalProps {
  targetDate: string;
  aiConfig: AiConfig;
  planningData: PlanningData;
  activeGoalInfo?: string;
  onOpenAiConfig: () => void;
  onSavePreferences: (preferences: SchedulePreferences) => void;
  onApplyBlocks: (
    blocks: DailyTimeBlock[],
    request: DailyScheduleRequest,
  ) => void;
  onApplyTemplate: (template: DailyTemplate) => void;
  onClose: () => void;
}

const QUICK_NOTES = [
  "下午 14:00-16:00 有专业课，其他时间优先复习外语",
  "今天重点复习专业课薄弱章节，复盘真题",
  "晚上参加模拟测试，白天轻量保持各科手感",
];

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function AiScheduleModal({
  targetDate,
  aiConfig,
  planningData,
  activeGoalInfo,
  onOpenAiConfig,
  onSavePreferences,
  onApplyBlocks,
  onApplyTemplate,
  onClose,
}: AiScheduleModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);

  const [tab, setTab] = useState<"templates" | "smart">("templates");
  const [date, setDate] = useState(targetDate);
  const [preferences, setPreferences] = useState(() => planningData.schedulePreferences ?? DEFAULT_SCHEDULE_PREFERENCES);
  const { wakeTime, sleepTime, lunchStart, lunchEnd } = preferences;
  const intensity = preferences.intensity ?? recommendScheduleIntensity(planningData.userProfile?.dailyHours);
  const [userNote, setUserNote] = useState("");
  const [applyMode, setApplyMode] = useState<ScheduleApplyMode>("replace_uncompleted");
  const [previewRequest, setPreviewRequest] = useState<DailyScheduleRequest>();
  const activeRequest = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => {
    activeRequest.current?.abort();
    activeRequest.current = null;
  }, []);

  const [generating, setGenerating] = useState(false);
  const [previewBlocks, setPreviewBlocks] = useState<DailyTimeBlock[] | null>(null);
  const [rationale, setRationale] = useState("");
  const [engineUsed, setEngineUsed] = useState<"local" | "ai">("local");
  const [warningMsg, setWarningMsg] = useState<string | undefined>(undefined);

  const aiReady = useMemo(() => isAiReady(aiConfig), [aiConfig]);

  const changePreferences = (change: Partial<SchedulePreferences>) => {
    const next = { ...preferences, ...change };
    activeRequest.current?.abort();
    activeRequest.current = null;
    setGenerating(false);
    setPreviewBlocks(null);
    setPreferences(next);
    if (isSchedulePreferences(next)) {
      onSavePreferences(next);
      setWarningMsg(undefined);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeRequest.current) return;
    if (!isSchedulePreferences(preferences)) {
      setWarningMsg("请检查作息先后顺序，并在起床和休息之间预留至少一小时。");
      return;
    }
    onSavePreferences({ ...preferences, intensity });
    const token = new AbortController();
    activeRequest.current = token;
    const request: DailyScheduleRequest = {
      ...planningData,
      notBefore: earliestStudyMinute(date),
      date, wakeTime, sleepTime, lunchBreakStart: lunchStart, lunchBreakEnd: lunchEnd,
      intensity, userNote, activeGoalInfo, applyMode,
    };
    setGenerating(true);
    setPreviewBlocks(null);
    setWarningMsg(undefined);
    try {
      const result = await generateDailySchedule(request, aiConfig, token.signal);
      if (activeRequest.current !== token) return;
      setPreviewRequest(request);
      setPreviewBlocks(result.blocks);
      setRationale(result.rationale);
      setEngineUsed(result.engine);
      setWarningMsg(result.warning);
    } catch (error) {
      if (activeRequest.current === token) setWarningMsg(errorMessage("排程生成失败", error));
    } finally {
      if (activeRequest.current === token) {
        activeRequest.current = null;
        setGenerating(false);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="智能排程"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">智能排程</h3>
              <p className="text-xs text-slate-500">
                {activeGoalInfo
                  ? `结合主目标「${activeGoalInfo}」权重与你的作息动态规划`
                  : "结合你当前的科目章节进度与当天待办动态规划"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="智能排程方式" className="flex flex-wrap gap-2 border-b border-slate-100 px-6 py-2">
          <button type="button" aria-pressed={tab === "templates"} onClick={() => setTab("templates")}
            className="rounded-lg px-3 py-2 text-xs font-semibold aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
            经典作息模板
          </button>
          <button type="button" aria-pressed={tab === "smart"} onClick={() => setTab("smart")}
            className="rounded-lg px-3 py-2 text-xs font-semibold aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
            AI / 本地智能排程
          </button>
        </nav>
        {tab === "templates" && (
          <div className="space-y-2 overflow-y-auto p-6">
            <p className="text-xs text-slate-600">{targetDate} · 套用后会重新安排未完成时段，已完成时间块会保留。</p>
            {DAILY_TEMPLATES.map(({ id, label, desc }) => (
              <button key={id} type="button" disabled={!planningData.subjects.length}
                onClick={() => { onApplyTemplate(id); onClose(); }}
                className="block w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-indigo-50 disabled:opacity-50">
                <strong className="block text-sm">{label}</strong>
                <span className="text-xs text-slate-500">{desc}</span>
              </button>
            ))}
            {!planningData.subjects.length && <p className="text-xs text-slate-500">请先设置考试科目。</p>}
          </div>
        )}
        <div hidden={tab !== "smart"} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* 引擎条 */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <Bot className={`h-4 w-4 ${aiReady ? "text-indigo-600" : "text-slate-400"}`} />
              <span>
                排程引擎：
                {aiReady ? (
                  <strong className="text-indigo-700">
                    {aiConfig.providerLabel} ({aiConfig.model})
                  </strong>
                ) : (
                  <strong>内置本地智能排程引擎（零配置可用）</strong>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAiConfig}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Settings2 className="h-3 w-3 text-indigo-600" />
              {aiReady ? "AI 设置" : "接入大模型 API"}
            </button>
          </div>

          <form onSubmit={handleGenerate} onChange={() => setPreviewBlocks(null)}>
            <fieldset disabled={generating} className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="col-span-2 sm:col-span-1">
                <label className="text-[11px] font-semibold text-slate-600">排程日期</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="schedule-wake" className="text-[11px] font-semibold text-slate-600">起床学习</label>
                <input
                  id="schedule-wake"
                  type="time"
                  required
                  value={wakeTime}
                  onChange={(e) => changePreferences({ wakeTime: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="schedule-sleep" className="text-[11px] font-semibold text-slate-600">晚上结束</label>
                <input
                  id="schedule-sleep"
                  type="time"
                  required
                  value={sleepTime}
                  onChange={(e) => changePreferences({ sleepTime: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="schedule-lunch-start" className="text-[11px] font-semibold text-slate-600">午休开始</label>
                <input
                  id="schedule-lunch-start"
                  type="time"
                  required
                  value={lunchStart}
                  onChange={(e) => changePreferences({ lunchStart: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="schedule-lunch-end" className="text-[11px] font-semibold text-slate-600">午休结束</label>
                <input
                  id="schedule-lunch-end"
                  type="time"
                  required
                  value={lunchEnd}
                  onChange={(e) => changePreferences({ lunchEnd: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              应用方式
              <select className={inputCls + " !mt-0 !w-auto"} value={applyMode}
                onChange={(event) => setApplyMode(event.target.value as ScheduleApplyMode)}>
                <option value="replace_uncompleted">替换未完成时段</option>
                <option value="append">追加到现有安排</option>
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">学习节奏：</span>
              {[
                { key: "balanced", label: "均衡高效" },
                { key: "intensive", label: "高强冲刺" },
                { key: "light", label: "轻量调整" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => changePreferences({ intensity: opt.key as ScheduleIntensity })}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    intensity === opt.key
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">
                个性要求与占用时段（如课程时间、当天想重点突击的科目）
              </label>
              <textarea
                rows={2}
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                placeholder="例如：下午 14:00-16:00 有课，上午想集中练数学，晚上留 1 小时给政治..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_NOTES.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setUserNote(sample);
                      setPreviewBlocks(null);
                    }}
                    className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    + {sample}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
                )}
                {generating
                  ? "正在排程..."
                  : previewBlocks
                    ? "重新生成方案"
                    : "生成当天排程方案"}
              </button>
            </div>
            </fieldset>
          </form>

          {/* 预览结果区 */}
          {warningMsg && !previewBlocks && <p role="alert" className="text-xs text-amber-800">{warningMsg}</p>}
          {previewBlocks && previewRequest && (
            <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                  <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                  <span>
                    已生成 {previewBlocks.length} 个时间块（
                    {engineUsed === "ai" ? "大模型排程" : "本地智能排程"}）
                  </span>
                </div>
                <span className="text-[11px] text-indigo-700">{rationale}</span>
              </div>

              {warningMsg && (
                <div className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>{warningMsg}</span>
                </div>
              )}

              <div className="space-y-2">
                {previewBlocks.map((blk) => (
                  <div
                    key={blk.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono font-semibold text-indigo-700">
                        <Clock className="h-3 w-3" />
                        {blk.startTime}–{blk.endTime}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {blk.subjectCategory}
                      </span>
                      <span className="truncate font-medium text-slate-900">
                        {blk.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewBlocks((prev) =>
                          prev ? prev.filter((item) => item.id !== blk.id) : prev,
                        )
                      }
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="剔除此时间块"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={previewBlocks.length === 0 || generating}
                  onClick={() => {
                    onApplyBlocks(previewBlocks, previewRequest);
                    onClose();
                  }}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                >
                  {previewRequest.applyMode === "append" ? "追加到当天现有安排" : "替换未完成安排（保留已完成）"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
