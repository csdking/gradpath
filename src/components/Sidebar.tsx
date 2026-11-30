import {
  BookMarked,
  BookOpen,
  Bot,
  CalendarDays,
  ClipboardList,
  Compass,
  Database,
  Edit3,
  FolderKanban,
  GraduationCap,
  HardDriveDownload,
  LayoutDashboard,
  Monitor,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sun,
  Target,
  Timer,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { formatClock, type PomodoroController } from "../hooks/usePomodoro";
import type { ExamTarget, ThemeMode } from "../types/study";
import { UniversityLogo } from "./UniversityLogo";

export type NavTab =
  | "dashboard"
  | "profile"
  | "overview"
  | "subjects"
  | "materials"
  | "bank"
  | "mistakes"
  | "schedule";

export interface ActiveGoalSummary {
  universityId: string;
  name: string;
  shortName: string;
  logoUrl?: string;
  badgeColor: string;
  majorLabel: string;
}

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  recommendationCount: number;
  universityCount: number;
  subjectCount: number;
  materialCount: number;
  questionBankCount: number;
  dueMistakeCount: number;
  pendingTaskCount: number;
  examTarget: ExamTarget;
  onChangeExamTarget: (next: ExamTarget) => void;
  activeGoalSummary?: ActiveGoalSummary | null;
  aiEnabled: boolean;
  themeMode: ThemeMode;
  pomodoro: PomodoroController;
  isTauri: boolean;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onOpenCommandPalette: () => void;
  onOpenTargetAcquire: () => void;
  onOpenGoalUniversity: (universityId: string) => void;
  onOpenAiConfig: () => void;
  onOpenBackupModal: () => void;
  onRequestResetSeed: () => void;
}

const PRESET_EXAM_TARGETS: ExamTarget[] = [
  { label: "2027 考研", date: "2026-12-19" },
  { label: "2028 考研", date: "2027-12-18" },
];

function calcDaysLeft(targetDateStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(`${targetDateStr}T00:00:00`).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - today) / (1000 * 60 * 60 * 24)));
}

export function Sidebar({
  activeTab,
  onSelectTab,
  recommendationCount,
  universityCount,
  subjectCount,
  materialCount,
  questionBankCount,
  dueMistakeCount,
  pendingTaskCount,
  examTarget,
  onChangeExamTarget,
  activeGoalSummary,
  aiEnabled,
  themeMode,
  pomodoro,
  isTauri,
  onChangeThemeMode,
  onOpenCommandPalette,
  onOpenTargetAcquire,
  onOpenGoalUniversity,
  onOpenAiConfig,
  onOpenBackupModal,
  onRequestResetSeed,
}: SidebarProps) {
  const [editingTarget, setEditingTarget] = useState(false);
  const [draftLabel, setDraftLabel] = useState(examTarget.label);
  const [draftDate, setDraftDate] = useState(examTarget.date);

  const daysLeft = calcDaysLeft(examTarget.date);

  const handleTogglePreset = () => {
    const currIdx = PRESET_EXAM_TARGETS.findIndex(
      (p) => p.label === examTarget.label && p.date === examTarget.date,
    );
    const next =
      currIdx >= 0
        ? PRESET_EXAM_TARGETS[(currIdx + 1) % PRESET_EXAM_TARGETS.length]
        : PRESET_EXAM_TARGETS[0];
    onChangeExamTarget(next);
  };

  const handleSaveCustomTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftDate) return;
    onChangeExamTarget({
      label: draftLabel.trim() || "考研初试",
      date: draftDate,
    });
    setEditingTarget(false);
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof Compass;
    badge?: number;
  }> = [
    {
      id: "dashboard",
      label: "备考总览",
      icon: LayoutDashboard,
    },
    {
      id: "profile",
      label: "我的信息",
      icon: UserRound,
      badge: recommendationCount > 0 ? recommendationCount : undefined,
    },
    {
      id: "overview",
      label: "院校总览",
      icon: Compass,
      badge: universityCount,
    },
    {
      id: "subjects",
      label: "考试科目",
      icon: BookOpen,
      badge: subjectCount,
    },
    {
      id: "materials",
      label: "学习资料",
      icon: FolderKanban,
      badge: materialCount,
    },
    {
      id: "bank",
      label: "刷题题库",
      icon: ClipboardList,
      badge: questionBankCount,
    },
    {
      id: "mistakes",
      label: "错题与真题",
      icon: BookMarked,
      badge: dueMistakeCount > 0 ? dueMistakeCount : undefined,
    },
    {
      id: "schedule",
      label: "复习日程",
      icon: CalendarDays,
      badge: pendingTaskCount,
    },
  ];

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white">
      {/* 品牌标识 */}
      <div className="flex items-center gap-3 px-5 pt-5 pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200">
          <GraduationCap className="h-5 w-5" />
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-base font-bold tracking-tight text-slate-900">研路</span>
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600">
              v0.1
            </span>
          </div>
          <p className="text-xs text-slate-400">GradPath · 考研信息工作台</p>
        </div>
      </div>

      {/* 全局搜索 / 命令入口 */}
      <div className="px-4 pb-3">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-500 transition hover:border-indigo-300 hover:bg-white hover:text-slate-700"
        >
          <span className="flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            全局搜索 / 命令...
          </span>
          <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 ring-1 ring-slate-200">
            {typeof navigator !== "undefined" &&
            /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
              ? "⌘K"
              : "Ctrl+K"}
          </kbd>
        </button>
      </div>

      {/* 考研倒计时卡片（支持持久化与自定义日期） */}
      <div className="mx-4 mb-4 rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-4 text-white shadow-md shadow-indigo-100">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-medium text-indigo-100">
            距 {examTarget.label} 初试
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleTogglePreset}
              className="rounded-md bg-white/15 px-1.5 py-0.5 text-[11px] font-medium text-white transition hover:bg-white/25"
              title="切换预设考研年份"
            >
              切换年份
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftLabel(examTarget.label);
                setDraftDate(examTarget.date);
                setEditingTarget((v) => !v);
              }}
              className="rounded-md bg-white/15 p-1 text-white transition hover:bg-white/25"
              title="自定义目标日期"
            >
              <Edit3 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {editingTarget ? (
          <form onSubmit={handleSaveCustomTarget} className="mt-2.5 space-y-1.5">
            <input
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              placeholder="如 2028 考研"
              className="w-full rounded-lg bg-white/20 px-2 py-1 text-xs text-white placeholder:text-indigo-200 focus:outline-none"
            />
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="w-full rounded-lg bg-white/20 px-2 py-1 text-xs text-white focus:outline-none"
            />
            <div className="flex justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setEditingTarget(false)}
                className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-700"
              >
                保存
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-bold tracking-tight">{daysLeft}</span>
              <span className="text-xs text-indigo-100">天</span>
            </div>
            <div className="mt-1.5 text-[11px] text-indigo-100/90">
              目标初试日期：{examTarget.date}
            </div>
          </>
        )}
      </div>

      {/* 当前主目标快速卡片 */}
      <div className="mx-4 mb-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase">
            <Target className="h-3 w-3 text-indigo-500" />
            当前主目标
          </span>
          <button
            type="button"
            onClick={onOpenTargetAcquire}
            className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            换目标/获取
          </button>
        </div>
        {activeGoalSummary ? (
          <button
            type="button"
            onClick={() => onOpenGoalUniversity(activeGoalSummary.universityId)}
            className="mt-1.5 flex w-full items-center gap-2 text-left transition hover:opacity-85"
          >
            <UniversityLogo
              name={activeGoalSummary.name}
              shortName={activeGoalSummary.shortName}
              logoUrl={activeGoalSummary.logoUrl}
              badgeColor={activeGoalSummary.badgeColor}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold text-slate-900">
                {activeGoalSummary.name}
              </div>
              <div className="truncate text-[11px] text-slate-500">
                {activeGoalSummary.majorLabel}
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenTargetAcquire}
            className="mt-1.5 w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-center text-[11px] font-medium text-indigo-600 hover:bg-white"
          >
            + 设定意向院校与专业
          </button>
        )}
      </div>

      {/* 导航菜单 */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        <div className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          核心模块
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${active ? "text-indigo-600" : "text-slate-400"}`} />
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {/* 跨页迷你番茄钟提示条 */}
        {pomodoro.isDirty && activeTab !== "schedule" && (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/80 p-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => onSelectTab("schedule")}
                className="flex items-center gap-1.5 text-left text-xs font-semibold text-indigo-800 hover:text-indigo-600"
              >
                <Timer className="h-3.5 w-3.5 text-indigo-600" />
                <span>专注 · {pomodoro.focusSubject}</span>
              </button>
              <button
                type="button"
                onClick={pomodoro.toggleRunning}
                className="rounded-lg bg-indigo-600 p-1 text-white hover:bg-indigo-700"
                title={pomodoro.running ? "暂停" : "继续"}
              >
                {pomodoro.running ? (
                  <Pause className="h-3 w-3" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("schedule")}
              className="mt-1 block w-full text-left font-mono text-lg font-bold text-indigo-900"
            >
              {formatClock(pomodoro.secondsLeft)}
            </button>
          </div>
        )}
      </nav>

      {/* 底部数据与主题工具栏 */}
      <div className="border-t border-slate-100 p-4">
        {/* 外观主题切换 */}
        <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {[
            { key: "light", label: "浅色", icon: Sun },
            { key: "dark", label: "深色", icon: Moon },
            { key: "system", label: "系统", icon: Monitor },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = themeMode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onChangeThemeMode(opt.key as ThemeMode)}
                className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-semibold transition ${
                  active
                    ? "bg-white text-indigo-600 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="h-3 w-3" />
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenAiConfig}
          className="mb-2 flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-1.5">
            <Bot className="h-3.5 w-3.5 text-indigo-600" />
            AI 服务设置
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              aiEnabled
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {aiEnabled ? "已接入" : "本地引擎"}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenBackupModal}
          className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <HardDriveDownload className="h-3.5 w-3.5 text-indigo-600" />
          备份与恢复 (JSON)
        </button>

        <button
          type="button"
          onClick={onRequestResetSeed}
          className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          恢复默认示范数据
        </button>

        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-emerald-600" />
            {isTauri ? "SQLite 本地库" : "浏览器预览存储"}
          </span>
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
        </div>
      </div>
    </aside>
  );
}
