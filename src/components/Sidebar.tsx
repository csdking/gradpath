import {
  Award,
  BookMarked,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Compass,
  Database,
  FolderKanban,
  Globe,
  GraduationCap,
  LayoutDashboard,
  Library,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  UserRound,
} from "lucide-react";
import { formatClock, type PomodoroController } from "../hooks/usePomodoro";

export type NavTab =
  | "dashboard"
  | "profile"
  | "overview"
  | "directory"
  | "subjects"
  | "materials"
  | "search"
  | "bank"
  | "mistakes"
  | "schedule"
  | "retest";

export interface ActiveGoalSummary {
  universityId: string;
  name: string;
  shortName: string;
  logoUrl?: string;
  badgeColor: string;
  majorLabel: string;
}

interface SidebarProps {
  collapsed: boolean;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  recommendationCount: number;
  universityCount: number;
  subjectCount: number;
  materialCount: number;
  questionBankCount: number;
  dueMistakeCount: number;
  pendingTaskCount: number;
  pomodoro: PomodoroController;
  isTauri: boolean;
  appVersion?: string;
  hasAppUpdate?: boolean;
  onOpenUpdateModal?: () => void;
  onRequestResetSeed: () => void;
  onRequestLoadDemo?: () => void;
}

interface NavGroup {
  title: string;
  items: Array<{
    id: NavTab;
    label: string;
    icon: typeof Compass;
    badge?: number;
  }>;
}

export function Sidebar({
  collapsed,
  activeTab,
  onSelectTab,
  recommendationCount,
  universityCount,
  subjectCount,
  materialCount,
  questionBankCount,
  dueMistakeCount,
  pendingTaskCount,
  pomodoro,
  isTauri,
  appVersion,
  hasAppUpdate = false,
  onOpenUpdateModal,
  onRequestResetSeed,
  onRequestLoadDemo,
}: SidebarProps) {
  const navGroups: NavGroup[] = [
    {
      title: "备考中心",
      items: [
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
          id: "schedule",
          label: "复习日程",
          icon: CalendarDays,
          badge: pendingTaskCount > 0 ? pendingTaskCount : undefined,
        },
      ],
    },
    {
      title: "院校与择校",
      items: [
        {
          id: "overview",
          label: "院校总览",
          icon: Compass,
          badge: universityCount,
        },
        {
          id: "directory",
          label: "院校基础资料",
          icon: Library,
        },
        {
          id: "retest",
          label: "复试与调剂",
          icon: Award,
        },
      ],
    },
    {
      title: "复习与实战",
      items: [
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
          id: "search",
          label: "资料搜索",
          icon: Globe,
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
      ],
    },
  ];

  return (
    <aside
      className={`flex h-screen shrink-0 flex-col border-r border-slate-200/80 bg-white transition-[width] duration-200 ${
        collapsed ? "w-[68px]" : "w-56"
      }`}
    >
      {/* 品牌标识（与顶栏 h-14 等高对齐） */}
      <div
        className={`flex h-14 shrink-0 items-center border-b border-slate-100 ${
          collapsed ? "justify-center px-2" : "gap-2.5 px-4"
        }`}
      >
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200"
          title="研路 GradPath"
        >
          <GraduationCap className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-slate-900">研路</span>
              <button
                type="button"
                onClick={onOpenUpdateModal}
                title={hasAppUpdate ? "发现新版本，点击查看更新详情" : "点击检查软件更新"}
                className={`relative inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                  hasAppUpdate
                    ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                    : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                }`}
              >
                <span>v{appVersion || "0.1.0"}</span>
                {hasAppUpdate && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                )}
              </button>
            </div>
            <p className="truncate text-[11px] text-slate-400">GradPath 工作台</p>
          </div>
        )}
      </div>

      {/* 分组导航菜单（常规桌面屏一屏直达，无需滚动） */}
      <nav className="flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                {group.title}
              </div>
            ) : (
              <div className="mx-2 my-1 h-px bg-slate-100 first:hidden" />
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={
                    collapsed
                      ? `${item.label}${item.badge !== undefined ? ` (${item.badge})` : ""}`
                      : undefined
                  }
                  className={`relative flex w-full items-center rounded-xl text-[13px] font-medium transition ${
                    collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                  } ${
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span className={`flex items-center ${collapsed ? "" : "min-w-0 gap-2.5"}`}>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-indigo-600" : "text-slate-400"
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {!collapsed && item.badge !== undefined && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                        active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}

                  {collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                        active ? "bg-indigo-600" : "bg-indigo-400"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        ))}

        {/* 跨页迷你番茄钟提示条 */}
        {pomodoro.isDirty && activeTab !== "schedule" && (
          collapsed ? (
            <button
              type="button"
              onClick={() => onSelectTab("schedule")}
              title={`专注中（${pomodoro.focusSubject}）：${formatClock(pomodoro.secondsLeft)}，点击前往日程`}
              className="mt-2 flex w-full flex-col items-center gap-0.5 rounded-xl border border-indigo-200 bg-indigo-50 py-2 text-indigo-700 hover:bg-indigo-100"
            >
              <Timer className="h-3.5 w-3.5 text-indigo-600" />
              <span className="font-mono text-[10px] font-bold leading-none">
                {formatClock(pomodoro.secondsLeft)}
              </span>
            </button>
          ) : (
            <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onSelectTab("schedule")}
                  className="flex items-center gap-1.5 text-left text-xs font-semibold text-indigo-800 hover:text-indigo-600"
                >
                  <Timer className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="truncate">专注 · {pomodoro.focusSubject}</span>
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
                className="mt-1 block w-full text-left font-mono text-base font-bold text-indigo-900"
              >
                {formatClock(pomodoro.secondsLeft)}
              </button>
            </div>
          )
        )}
      </nav>

      {/* 极简底部数据与重置栏 */}
      <div className="border-t border-slate-100 p-2.5">
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            {onRequestLoadDemo && (
              <button
                type="button"
                onClick={onRequestLoadDemo}
                title="加载 408 完整示范数据"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-indigo-600 transition hover:bg-indigo-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onRequestResetSeed}
              title="清空个人数据并重新引导"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <div
              title={isTauri ? "SQLite 本地库已连接" : "浏览器预览存储已连接"}
              className="flex h-7 w-8 items-center justify-center rounded-lg bg-slate-50 text-emerald-600"
            >
              <Database className="h-3.5 w-3.5" />
            </div>
          </div>
        ) : (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={onRequestResetSeed}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                清空引导
              </button>
              {onRequestLoadDemo && (
                <button
                  type="button"
                  onClick={onRequestLoadDemo}
                  className="rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-50"
                >
                  加载示范
                </button>
              )}
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-emerald-600" />
                {isTauri ? "SQLite 本地库" : "浏览器预览存储"}
              </span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
