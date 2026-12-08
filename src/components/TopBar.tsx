import { calcDaysUntilExam, cycleExamTarget, editExamTargetDate, editExamTargetLabel, parseLocalExamDate, recentExamTargets } from "../utils/examMilestones";
import {
  Bot,
  CalendarClock,
  Edit3,
  HelpCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Search,
  Settings2,
  Target,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTransientEscape } from "../hooks/useModalEscape";
import type { ExamTarget } from "../types/study";
import type { ActiveGoalSummary, NavTab } from "./Sidebar";
import { UniversityLogo } from "./UniversityLogo";

interface TopBarProps {
  activeTab: NavTab;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  examTarget: ExamTarget;
  onChangeExamTarget: (next: ExamTarget) => void;
  activeGoalSummary?: ActiveGoalSummary | null;
  aiEnabled: boolean;
  guideIncomplete: boolean;
  settingsNotice?: string;
  onOpenSettings: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  onOpenCommandPalette: () => void;
  onOpenQuickCapture: () => void;
  onOpenBeginnerGuide: () => void;
  onOpenTargetAcquire: () => void;
  onOpenGoalUniversity: (universityId: string) => void;
  onNavigateProfile: () => void;
}

const NAV_TAB_TITLES: Record<NavTab, string> = {
  dashboard: "备考总览",
  profile: "我的信息",
  overview: "院校与择校",
  directory: "院校与择校",
  subjects: "考试科目",
  materials: "学习资料",
  search: "资料搜索",
  bank: "刷题题库",
  mistakes: "错题与翻卡",
  schedule: "复习日程",
  retest: "复试与调剂",
};

export function TopBar({
  activeTab,
  sidebarCollapsed,
  onToggleSidebar,
  examTarget,
  onChangeExamTarget,
  activeGoalSummary,
  aiEnabled,
  guideIncomplete,
  settingsNotice,
  onOpenSettings,
  copilotOpen,
  onToggleCopilot,
  onOpenCommandPalette,
  onOpenQuickCapture,
  onOpenBeginnerGuide,
  onOpenTargetAcquire,
  onOpenGoalUniversity,
  onNavigateProfile,
}: TopBarProps) {
  const [countdownPopoverOpen, setCountdownPopoverOpen] = useState(false);
  const [draft, setDraft] = useState(examTarget);
  const { label: draftLabel, date: draftDate } = draft;
  const choices = recentExamTargets();
  useEffect(() => {
    setDraft({ label: examTarget.label, date: examTarget.date });
  }, [examTarget.label, examTarget.date]);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const daysLeft = calcDaysUntilExam(examTarget.date);
  const countdown = daysLeft === null ? "日期无效" : `${Math.max(0, daysLeft)} 天`;
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

  useTransientEscape(() => setCountdownPopoverOpen(false), countdownPopoverOpen);

  // 点击外部关闭倒计时配置气泡
  useEffect(() => {
    if (!countdownPopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setCountdownPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [countdownPopoverOpen]);

  const handleTogglePreset = () => {
    setDraft((current) => cycleExamTarget(current, choices));
  };

  const handleSaveCustomTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parseLocalExamDate(draftDate)) return;
    onChangeExamTarget({
      label: draftLabel.trim() || editExamTargetDate({ label: "", date: "" }, draftDate).label,
      date: draftDate,
    });
    setCountdownPopoverOpen(false);
  };

  return (
    <header className="@container sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 backdrop-blur-sm lg:px-5">
      {/* 左侧：折叠开关 + 模块标识 + 倒计时胶囊 + 主目标胶囊 */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          title={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        <span
          className={`shrink-0 whitespace-nowrap text-xs font-semibold text-slate-500 ${
            sidebarCollapsed ? "hidden @[480px]:inline" : "hidden @[640px]:inline"
          }`}
        >
          {NAV_TAB_TITLES[activeTab]}
        </span>

        {/* 考研倒计时胶囊及下拉修改框 */}
        <div ref={popoverRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setDraft(examTarget);
              setCountdownPopoverOpen((v) => !v);
            }}
            aria-label={`修改初试倒计时：距 ${examTarget.label} ${countdown}`}
            title={`距 ${examTarget.label} 初试（${examTarget.date}），点击切换年份或自定义`}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1 text-xs font-semibold text-white shadow-xs transition hover:brightness-105"
          >
            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-indigo-100" />
            <span className="hidden @[760px]:inline">{examTarget.label}</span>
            <span className="font-bold">{countdown}</span>
            <Edit3 className="h-3 w-3 shrink-0 text-indigo-200" />
          </button>

          {countdownPopoverOpen && (
            <div className="absolute top-full left-0 z-40 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">初试倒计时设置</div>
                  <div className="text-[11px] text-slate-500">当前目标日：{examTarget.date}</div>
                </div>
                <button
                  type="button"
                  onClick={handleTogglePreset}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  切换年份
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {choices.map((choice) => (
                  <button key={choice.date} type="button" aria-pressed={draftLabel === choice.label}
                    onClick={() => setDraft(choice)}
                    className="rounded-full border border-indigo-200 px-2 py-1 text-[11px] text-indigo-700 aria-pressed:bg-indigo-100">
                    {choice.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">届次日期为规划默认，可按官方公告调整。</p>
              <form onSubmit={handleSaveCustomTarget} className="mt-3 space-y-2">
                <div>
                  <label htmlFor="exam-target-label" className="mb-1 block text-[11px] font-medium text-slate-600">
                    年份 / 标签
                  </label>
                  <input
                    id="exam-target-label"
                    value={draftLabel}
                    onChange={(e) => setDraft(editExamTargetLabel(draft, e.target.value))}
                    placeholder="如 2028 考研"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="exam-target-date" className="mb-1 block text-[11px] font-medium text-slate-600">
                    初试第一天日期
                  </label>
                  <input
                    id="exam-target-date"
                    type="date"
                    required
                    value={draftDate}
                    onChange={(e) => setDraft(editExamTargetDate(draft, e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setCountdownPopoverOpen(false)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                  >
                    保存
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* 当前主目标胶囊 */}
        {activeGoalSummary ? (
          <div className="hidden min-w-0 max-w-full shrink items-center gap-1.5 overflow-hidden rounded-full border border-slate-200/80 bg-slate-50 py-0.5 pr-1 pl-1.5 @[520px]:flex">
            <button
              type="button"
              onClick={() => onOpenGoalUniversity(activeGoalSummary.universityId)}
              title={`查看主目标院校：${activeGoalSummary.name} · ${activeGoalSummary.majorLabel}`}
              className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-left transition hover:opacity-80"
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-md">
                <span className="scale-[0.56]">
                  <UniversityLogo
                    name={activeGoalSummary.name}
                    shortName={activeGoalSummary.shortName}
                    logoUrl={activeGoalSummary.logoUrl}
                    badgeColor={activeGoalSummary.badgeColor}
                    size="sm"
                  />
                </span>
              </span>
              <span className="min-w-0 max-w-[160px] truncate whitespace-nowrap text-xs font-semibold text-slate-800 @[1080px]:max-w-[220px] @[1260px]:max-w-[280px]">
                {activeGoalSummary.shortName || activeGoalSummary.name} · {activeGoalSummary.majorLabel}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenTargetAcquire}
              title="更换目标院校 / 专业"
              className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              换目标
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onNavigateProfile}
            title="前往「我的信息」设定目标院校"
            className="hidden min-w-0 max-w-full items-center gap-1 truncate whitespace-nowrap rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 @[520px]:inline-flex"
          >
            <Target className="h-3.5 w-3.5 shrink-0" />
            <span>+ 设定主目标</span>
          </button>
        )}
      </div>

      {/* 全局操作 */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" onClick={onOpenQuickCapture} aria-label="快速记录错题或背诵卡"
          aria-keyshortcuts="Control+Shift+M Meta+Shift+M" title="快速记录（Ctrl / ⌘ + Shift + M）"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs text-slate-600 hover:bg-white">
          <PenLine size={15} /><span className="hidden @[1120px]:inline">快记</span>
        </button>
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="全局搜索或命令面板"
          title="全局搜索 / 命令面板（Ctrl/Cmd + K）"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/90 bg-slate-50 px-2 text-xs text-slate-600 transition hover:border-indigo-300 hover:bg-white hover:text-slate-900 @[1120px]:px-2.5"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="hidden @[1120px]:inline">搜索 / 命令</span>
          <kbd className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 ring-1 ring-slate-200 @[560px]:inline">
            {isMac ? "⌘K" : "Ctrl+K"}
          </kbd>
        </button>

        {guideIncomplete && (
        <button
          type="button"
          onClick={onOpenBeginnerGuide}
          aria-label="打开考研新手村与全年路线图"
          title="考研新手村 · 5 分钟扫盲与全年路线图"
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 @[700px]:px-2.5"
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden @[700px]:inline">新手村</span>
        </button>
        )}
        <button
          type="button"
          data-settings-trigger
          onClick={onOpenSettings}
          aria-label={settingsNotice ? `设置，${settingsNotice}` : "设置"}
          title={settingsNotice || "设置"}
          className="relative inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50"
        >
          <Settings2 className="h-4 w-4" />
          <span className="hidden @[700px]:inline">设置</span>
          {settingsNotice && <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />}
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          aria-pressed={copilotOpen}
          aria-label="打开或收起研路 AI 副驾"
          title="研路 AI 副驾（快捷键 Ctrl/Cmd + J）：问功能、搜题库、今日诊断"
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold transition @[620px]:px-3 ${
            copilotOpen
              ? "bg-indigo-700 text-white ring-2 ring-indigo-300"
              : "bg-indigo-600 text-white hover:bg-indigo-700"
          }`}
        >
          <Bot className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden @[620px]:inline">AI 副驾</span>
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              aiEnabled ? "bg-emerald-300" : "bg-amber-300"
            }`}
          />
        </button>
      </div>
    </header>
  );
}
